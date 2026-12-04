// Ações em lote (#308): o plano de um repositório (só lê) e a execução dele. O que o plano mostra é o que roda: os mesmos argumentos, na mesma ordem.
// Nunca usa --force nem reescreve história; um repositório com alterações, com operação em andamento ou sem a branch fica de fora.
import { access } from 'node:fs/promises';
import { remoteEnv, type AskpassSession } from './askpass.js';
import { classifyRemoteFailure } from './askpass-pure.js';
import { BATCH_QUERIES, MAX_QUERY_COUNT, type BatchAction, type BatchPlan } from './batch-pure.js';
import { explain, isSafeRef } from './branches.js';
import { formatGitCommand, redactSecrets } from './git-command.js';
import { OPTIMIZE_ARGS, parseCountObjects } from './health.js';
import { tm } from './messages.js';
import { operationInProgress } from './operations.js';
import { parseSummary } from './repo-status.js';
import { runGit } from './runner.js';

const MAX_OUTPUT = 4000;
/** A saída de uma consulta: o começo importa mais que o fim. */
const MAX_QUERY_OUTPUT = 20_000;

interface Plan extends BatchPlan {
  args: string[][];
  /** O que dizer se tudo der certo. */
  done: string;
  /** O que não pode existir no servidor: conferido lá, na hora de rodar. */
  fresh?: { remote: string; ref: string };
}
const skip = (text: string): Plan => ({ run: false, text, commands: [], args: [], done: '' });
const go = (text: string, done: string, ...args: string[][]): Plan => ({ run: true, text, done, args, commands: args.map(formatGitCommand) });
/** A mesma coisa, mais o envio de `ref` para o remoto. */
function goPublish(text: string, done: string, remote: string, ref: string, flags: string[], ...before: string[][]): Plan {
  return { ...go(text, done, ...before, ['push', ...flags, remote, `${ref}:${ref}`]), publishes: remote, fresh: { remote, ref } };
}

const MAX_MESSAGE = 5000;
// a lista de caracteres não aceita os que o Git usa para navegar (@{…}, ^, ~): aqui só vale um NOME de branch ou de tag
const isName = (s: string): boolean => isSafeRef(s) && !/[@^~{}#]|\.\.|\.lock$|\/\/|\/$|^\/|\.$/.test(s);

/** Os campos da ação servem de argumento para o Git? Recusa antes de tocar em qualquer repositório. */
export async function checkBatchAction(a: BatchAction): Promise<void> {
  const branch = (v: unknown): void => {
    if (typeof v !== 'string' || !v.trim()) throw new Error(tm('batch.err.noBranch'));
    if (!isName(v)) throw new Error(tm('batch.err.badBranch', { name: v }));
  };
  const tag = (v: unknown): void => {
    if (typeof v !== 'string' || !v.trim()) throw new Error(tm('batch.err.noTag'));
    if (!isName(v)) throw new Error(tm('batch.err.badTag', { name: v }));
  };
  switch (a?.type) {
    case 'fetch':
    case 'pull':
    case 'analyze':
    case 'optimize':
      return;
    case 'switch':
      return branch(a.branch);
    case 'branch':
      branch(a.branch);
      if (a.base !== '') branch(a.base);
      return;
    case 'tag':
      tag(a.tag);
      if (typeof a.message !== 'string' || !a.message.trim()) throw new Error(tm('batch.err.noMessage'));
      if (a.message.length > MAX_MESSAGE || a.message.includes('\0')) throw new Error(tm('batch.err.badMessage', { max: MAX_MESSAGE }));
      return;
    case 'pushTag':
      return tag(a.tag);
    case 'query':
      // lista fechada: o nome vem dela e o resto é um número. Nenhum texto da pessoa chega ao Git
      if (!BATCH_QUERIES.includes(a.query)) throw new Error(tm('batch.err.query'));
      if (!Number.isInteger(a.count) || a.count < 1 || a.count > MAX_QUERY_COUNT) throw new Error(tm('batch.err.count', { max: MAX_QUERY_COUNT }));
      return;
    default:
      throw new Error(tm('batch.err.action'));
  }
}

/** O commit de uma referência, ou vazio. */
async function commitOf(path: string, ref: string): Promise<string> {
  const r = await runGit(path, ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`], { check: false });
  return r.code === 0 ? r.stdout.trim() : '';
}
/** Para onde publicar: o `origin`, ou o único remoto. Com vários e sem `origin`, não adivinha. */
async function publishTo(path: string): Promise<{ remote: string } | { why: string }> {
  const names = (await runGit(path, ['remote'], { check: false })).stdout.split('\n').map((l) => l.trim()).filter(Boolean);
  if (!names.length) return { why: tm('batch.skip.noRemote') };
  const remote = names.includes('origin') ? 'origin' : names[0]!;
  return names.length > 1 && remote !== 'origin' ? { why: tm('batch.skip.whichRemote', { remotes: names.join(', ') }) } : { remote };
}

async function planBranch(path: string, a: Extract<BatchAction, { type: 'branch' }>, current: string): Promise<Plan> {
  const name = a.branch;
  const from = await commitOf(path, a.base || 'HEAD');
  if (!from) return skip(a.base ? tm('batch.skip.noBase', { name: a.base }) : tm('batch.skip.noCommits'));
  const to = a.publish ? await publishTo(path) : null;
  if (to && 'why' in to) return skip(to.why);
  const refs = (await runGit(path, ['for-each-ref', '--format=%(refname)', `refs/heads/${name}`, `refs/remotes/*/${name}`], { check: false })).stdout.split('\n').filter(Boolean);
  if (refs.some((x) => x.startsWith('refs/remotes/') && x.endsWith(`/${name}`))) return skip(tm('batch.skip.onServer', { name }));
  const ref = `refs/heads/${name}`;
  if (refs.includes(ref)) {
    // um envio que falhou antes: a branch já está aqui, no mesmo commit. Repetir só publica
    if (!to || (await commitOf(path, ref)) !== from) return skip(tm('batch.skip.exists', { name }));
    return goPublish(tm('batch.plan.pushBranch', { name, remote: to.remote }), tm('batch.done.pushed', { name, remote: to.remote }), to.remote, ref, ['--set-upstream']);
  }
  const create = ['switch', '--no-track', '-c', name, a.base || 'HEAD'];
  const base = a.base || current || tm('batch.detached');
  if (!to) return go(tm('batch.plan.branch', { name, base }), tm('batch.done.created', { name }), create);
  return goPublish(tm('batch.plan.branchPush', { name, base, remote: to.remote }), tm('batch.done.createdPushed', { name, remote: to.remote }), to.remote, ref, ['--set-upstream'], create);
}

async function planTag(path: string, a: Extract<BatchAction, { type: 'tag' }>): Promise<Plan> {
  const head = await commitOf(path, 'HEAD');
  if (!head) return skip(tm('batch.skip.noCommits'));
  const to = a.publish ? await publishTo(path) : null;
  if (to && 'why' in to) return skip(to.why);
  const ref = `refs/tags/${a.tag}`;
  const at = await commitOf(path, ref);
  const values = { name: a.tag, commit: head.slice(0, 7) };
  if (at) {
    if (!to || at !== head) return skip(tm('batch.skip.exists', { name: a.tag }));
    return goPublish(tm('batch.plan.pushTag', { name: a.tag, remote: to.remote }), tm('batch.done.pushed', { name: a.tag, remote: to.remote }), to.remote, ref, []);
  }
  const create = ['tag', '-a', a.tag, '-m', a.message.trim(), head];
  if (!to) return go(tm('batch.plan.tag', values), tm('batch.done.created', { name: a.tag }), create);
  return goPublish(tm('batch.plan.tagPush', { ...values, remote: to.remote }), tm('batch.done.createdPushed', { name: a.tag, remote: to.remote }), to.remote, ref, [], create);
}

async function planPushTag(path: string, name: string): Promise<Plan> {
  const ref = `refs/tags/${name}`;
  if ((await runGit(path, ['show-ref', '--verify', '--quiet', ref], { check: false })).code !== 0) return skip(tm('batch.skip.noTag', { name }));
  const to = await publishTo(path);
  if ('why' in to) return skip(to.why);
  return goPublish(tm('batch.plan.pushTag', { name, remote: to.remote }), tm('batch.done.pushed', { name, remote: to.remote }), to.remote, ref, []);
}

async function planSwitch(path: string, branch: string, current: string): Promise<Plan> {
  if (current === branch) return skip(tm('batch.skip.already', { name: branch }));
  const r = await runGit(path, ['for-each-ref', '--format=%(refname)%09%(worktreepath)', `refs/heads/${branch}`, `refs/remotes/*/${branch}`], { check: false });
  const refs = new Map(r.stdout.split('\n').filter(Boolean).map((l) => l.split('\t') as [string, string]));
  const from = current || tm('batch.detached');
  if (refs.has(`refs/heads/${branch}`)) {
    const other = refs.get(`refs/heads/${branch}`);
    if (other) return skip(tm('batch.skip.inUse', { name: branch, path: other }));
    return go(tm('batch.plan.switch', { from, to: branch }), tm('batch.done.switch', { name: branch }), ['switch', branch]);
  }
  const remotes = [...refs.keys()].filter((x) => x.startsWith('refs/remotes/') && x.endsWith(`/${branch}`)).map((x) => x.slice('refs/remotes/'.length, -branch.length - 1));
  if (!remotes.length) return skip(tm('batch.skip.noBranch', { name: branch }));
  const remote = remotes.includes('origin') ? 'origin' : remotes[0]!;
  if (remotes.length > 1 && remote !== 'origin') return skip(tm('batch.skip.manyRemotes', { name: branch, remotes: remotes.join(', ') }));
  return go(tm('batch.plan.track', { from, to: branch, remote: `${remote}/${branch}` }), tm('batch.done.switch', { name: branch }), ['switch', '--track', `${remote}/${branch}`]);
}

const QUERY_ARGS: Record<Extract<BatchAction, { type: 'query' }>['query'], (n: number) => string[]> = {
  status: () => ['status', '--short', '--branch'],
  log: (n) => ['log', '-n', String(n), '--no-color', '--no-show-signature', '--decorate=short', '--format=%h %ad %an: %s%d', '--date=short'],
  branches: () => ['branch', '--no-color', '-vv'],
  describe: () => ['describe', '--tags', '--always', '--dirty'],
};
async function planQuery(path: string, a: Extract<BatchAction, { type: 'query' }>): Promise<Plan> {
  if ((a.query === 'log' || a.query === 'describe') && !(await commitOf(path, 'HEAD'))) return skip(tm('batch.skip.noCommits'));
  return go(tm('batch.plan.query'), tm('batch.done.query'), QUERY_ARGS[a.query](a.count));
}

async function planOptimize(path: string): Promise<Plan> {
  const h = parseCountObjects((await runGit(path, ['count-objects', '-v'], { check: false })).stdout);
  if (!h.loose && h.packs <= 1) return skip(tm('batch.skip.compact'));
  return go(tm('batch.plan.optimize', { loose: h.loose, packs: h.packs }), '', OPTIMIZE_ARGS);
}

async function plan(path: string, a: BatchAction): Promise<Plan> {
  if (!(await access(path).then(() => true, () => false))) return skip(tm('batch.skip.unavailable'));
  const status = await runGit(path, ['status', '--porcelain=v2', '--branch', '-z'], { check: false });
  if (status.code !== 0) return skip(tm('batch.skip.notRepo'));
  if (a.type === 'fetch') {
    const remotes = await runGit(path, ['remote'], { check: false });
    return remotes.stdout.trim() ? go(tm('batch.plan.fetch'), tm('batch.done.fetch'), ['fetch', '--all', '--prune']) : skip(tm('batch.skip.noRemote'));
  }
  if (a.type === 'pushTag') return planPushTag(path, a.tag);
  if (a.type === 'query') return planQuery(path, a);
  if (a.type === 'analyze') return go(tm('batch.plan.analyze'), '');
  const s = parseSummary(status.stdout);
  if (await operationInProgress(path)) return skip(tm('batch.skip.busy'));
  // a tag marca um commit: alterações pendentes não entram nela nem são tocadas
  if (a.type === 'tag') return planTag(path, a);
  // compactar não toca nos arquivos: alterações pendentes ficam como estão
  if (a.type === 'optimize') return planOptimize(path);
  if (s.conflicted) return skip(tm('batch.skip.conflicts'));
  if (s.staged + s.unstaged) return skip(tm('batch.skip.dirty'));
  if (a.type === 'switch') return planSwitch(path, a.branch, s.detached ? '' : s.branch);
  if (a.type === 'branch') return planBranch(path, a, s.detached ? '' : s.branch);
  if (s.detached) return skip(tm('batch.skip.detached'));
  if (!s.upstream || s.gone) return skip(tm('batch.skip.noUpstream'));
  if (s.ahead && s.behind) return skip(tm('batch.skip.diverged'));
  return go(s.behind ? tm('batch.plan.pull', { n: s.behind }) : tm('batch.plan.pullCheck'), tm('batch.done.pull'), ['pull', '--ff-only']);
}

/** O que este repositório vai fazer. Não altera nada. */
export async function planBatch(path: string, a: BatchAction): Promise<BatchPlan> {
  const { run, text, commands, publishes } = await plan(path, a);
  return { run, text, commands, ...(publishes ? { publishes } : {}) };
}

/** Sem códigos de cor: a pessoa pode ter `color.ui=always`. */
// eslint-disable-next-line no-control-regex
const plain = (s: string): string => s.replace(/\x1b\[[0-9;]*[A-Za-z]/g, '');

export interface BatchOutcome {
  state: 'ok' | 'skipped' | 'failed';
  text: string;
  commands: string[];
  output?: string;
}

/** Confere de novo (o repositório pode ter mudado desde a prévia) e roda. Com `session`, uma credencial é pedida à pessoa uma vez por lote; sem ela, falha e diz. */
export async function runBatchOne(path: string, a: Exclude<BatchAction, { type: 'analyze' | 'optimize' }>, session?: AskpassSession): Promise<BatchOutcome> {
  const p = await plan(path, a);
  if (!p.run) return { state: 'skipped', text: p.text, commands: [] };
  const commands: string[] = [];
  let output = '';
  const git = async (args: string[]): Promise<{ ok: boolean; out: string; stdout: string }> => {
    commands.push(formatGitCommand(args));
    const cred = session?.command();
    let good = true;
    try {
      const r = await runGit(path, args, { check: false, env: cred ? { GIT_TERMINAL_PROMPT: '0', ...cred.env } : remoteEnv(true) });
      const out = redactSecrets(`${r.stderr}\n${r.stdout}`.trim());
      good = r.code === 0 || classifyRemoteFailure(out) !== 'auth';
      output = a.type === 'query' ? plain(out).slice(0, MAX_QUERY_OUTPUT) : `${output}${output && out ? '\n' : ''}${out}`.slice(-MAX_OUTPUT);
      return { ok: r.code === 0, out, stdout: r.stdout };
    } finally {
      cred?.end(good);
    }
  };
  if (p.fresh) {
    // pergunta ao servidor ANTES de criar qualquer coisa: um nome que já existe lá fica de fora, e sem resposta nada é feito
    const seen = await git(['ls-remote', p.fresh.remote, p.fresh.ref]);
    if (!seen.ok) return { state: 'failed', text: explain(seen.out, tm('batch.err.failed')), commands, output };
    if (seen.stdout.trim()) return { state: 'skipped', text: tm('batch.skip.onServer', { name: p.fresh.ref.replace(/^refs\/(heads|tags)\//, '') }), commands };
  }
  for (const [i, args] of p.args.entries()) {
    const r = await git(args);
    if (r.ok) continue;
    const error = explain(r.out, tm('batch.err.failed'));
    return { state: 'failed', text: i > 0 ? tm('batch.err.notPublished', { error }) : error, commands, output };
  }
  const same = a.type === 'pull' && /Already up[ -]to[ -]date/i.test(output);
  return { state: 'ok', text: same ? tm('batch.done.same') : p.done, commands, ...(output ? { output } : {}) };
}
