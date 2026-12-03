// Ações em lote (#308): o plano de um repositório (só lê) e a execução dele. O que o plano mostra é o que roda: os mesmos argumentos, na mesma ordem.
// Nunca usa --force nem reescreve história; um repositório com alterações, com operação em andamento ou sem a branch fica de fora.
import { access } from 'node:fs/promises';
import { remoteEnv } from './askpass.js';
import type { BatchAction, BatchPlan } from './batch-pure.js';
import { explain, isSafeRef } from './branches.js';
import { formatGitCommand, redactSecrets } from './git-command.js';
import { tm } from './messages.js';
import { operationInProgress } from './operations.js';
import { parseSummary } from './repo-status.js';
import { runGit } from './runner.js';

const MAX_OUTPUT = 4000;

interface Plan extends BatchPlan {
  args: string[][];
}
const skip = (text: string): Plan => ({ run: false, text, commands: [], args: [] });
const go = (text: string, ...args: string[][]): Plan => ({ run: true, text, args, commands: args.map(formatGitCommand) });

/** O nome serve de argumento e o Git o aceita como branch? */
export async function checkBatchAction(a: BatchAction): Promise<void> {
  if (a?.type === 'fetch' || a?.type === 'pull') return;
  if (a?.type !== 'switch') throw new Error(tm('batch.err.action'));
  if (typeof a.branch !== 'string' || !a.branch.trim()) throw new Error(tm('batch.err.noBranch'));
  // a lista de caracteres não aceita os que o Git usa para navegar (@{…}, ^, ~): aqui só vale um NOME de branch
  if (!isSafeRef(a.branch) || /[@^~{}#]|\.\.|\.lock$|\/\/|\/$|^\/|\.$/.test(a.branch)) throw new Error(tm('batch.err.badBranch', { name: a.branch }));
}

async function planSwitch(path: string, branch: string, current: string): Promise<Plan> {
  if (current === branch) return skip(tm('batch.skip.already', { name: branch }));
  const r = await runGit(path, ['for-each-ref', '--format=%(refname)%09%(worktreepath)', `refs/heads/${branch}`, `refs/remotes/*/${branch}`], { check: false });
  const refs = new Map(r.stdout.split('\n').filter(Boolean).map((l) => l.split('\t') as [string, string]));
  const from = current || tm('batch.detached');
  if (refs.has(`refs/heads/${branch}`)) {
    const other = refs.get(`refs/heads/${branch}`);
    if (other) return skip(tm('batch.skip.inUse', { name: branch, path: other }));
    return go(tm('batch.plan.switch', { from, to: branch }), ['switch', branch]);
  }
  const remotes = [...refs.keys()].filter((x) => x.startsWith('refs/remotes/') && x.endsWith(`/${branch}`)).map((x) => x.slice('refs/remotes/'.length, -branch.length - 1));
  if (!remotes.length) return skip(tm('batch.skip.noBranch', { name: branch }));
  const remote = remotes.includes('origin') ? 'origin' : remotes[0]!;
  if (remotes.length > 1 && remote !== 'origin') return skip(tm('batch.skip.manyRemotes', { name: branch, remotes: remotes.join(', ') }));
  return go(tm('batch.plan.track', { from, to: branch, remote: `${remote}/${branch}` }), ['switch', '--track', `${remote}/${branch}`]);
}

async function plan(path: string, a: BatchAction): Promise<Plan> {
  if (!(await access(path).then(() => true, () => false))) return skip(tm('batch.skip.unavailable'));
  const status = await runGit(path, ['status', '--porcelain=v2', '--branch', '-z'], { check: false });
  if (status.code !== 0) return skip(tm('batch.skip.notRepo'));
  if (a.type === 'fetch') {
    const remotes = await runGit(path, ['remote'], { check: false });
    return remotes.stdout.trim() ? go(tm('batch.plan.fetch'), ['fetch', '--all', '--prune']) : skip(tm('batch.skip.noRemote'));
  }
  const s = parseSummary(status.stdout);
  if (await operationInProgress(path)) return skip(tm('batch.skip.busy'));
  if (s.conflicted) return skip(tm('batch.skip.conflicts'));
  if (s.staged + s.unstaged) return skip(tm('batch.skip.dirty'));
  if (a.type === 'switch') return planSwitch(path, a.branch, s.detached ? '' : s.branch);
  if (s.detached) return skip(tm('batch.skip.detached'));
  if (!s.upstream || s.gone) return skip(tm('batch.skip.noUpstream'));
  if (s.ahead && s.behind) return skip(tm('batch.skip.diverged'));
  return go(s.behind ? tm('batch.plan.pull', { n: s.behind }) : tm('batch.plan.pullCheck'), ['pull', '--ff-only']);
}

/** O que este repositório vai fazer. Não altera nada. */
export async function planBatch(path: string, a: BatchAction): Promise<BatchPlan> {
  const { run, text, commands } = await plan(path, a);
  return { run, text, commands };
}

export interface BatchOutcome {
  state: 'ok' | 'skipped' | 'failed';
  text: string;
  commands: string[];
  output?: string;
}

/** Confere de novo (o repositório pode ter mudado desde a prévia) e roda. Nunca pede credencial: falha e diz. */
export async function runBatchOne(path: string, a: BatchAction): Promise<BatchOutcome> {
  const p = await plan(path, a);
  if (!p.run) return { state: 'skipped', text: p.text, commands: [] };
  const commands: string[] = [];
  let output = '';
  for (const args of p.args) {
    commands.push(formatGitCommand(args));
    const r = await runGit(path, args, { check: false, env: remoteEnv(true) });
    const out = redactSecrets(`${r.stderr}\n${r.stdout}`.trim());
    output = `${output}${output && out ? '\n' : ''}${out}`.slice(-MAX_OUTPUT);
    if (r.code !== 0) return { state: 'failed', text: explain(out, tm('batch.err.failed')), commands, output };
  }
  const same = a.type === 'pull' && /Already up[ -]to[ -]date/i.test(output);
  return { state: 'ok', text: a.type === 'switch' ? tm('batch.done.switch', { name: a.branch }) : a.type === 'fetch' ? tm('batch.done.fetch') : (same ? tm('batch.done.same') : tm('batch.done.pull')), commands, ...(output ? { output } : {}) };
}
