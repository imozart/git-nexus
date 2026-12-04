// Limpar branches mergeadas (#297), com Git de verdade: achar as candidatas (só lê), apagar (o relatório de restauração é gravado antes) e restaurar.
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { remoteEnv } from './askpass.js';
import { DEFAULT_PROTECTED, blockOf, candidate, cleanupReport, type CleanupCandidate, type CleanupReason, type CleanupTarget } from './branch-cleanup-pure.js';
import { isSafeRef } from './branches.js';
import { tm } from './messages.js';
import { runGit } from './runner.js';

export interface CleanupOptions {
  /** A base: `origin/main`, `main`… Sem ela, o app acha a principal (`origin/HEAD`, main, master, develop). */
  base?: string;
  scope: 'local' | 'remote' | 'both';
  /** O remoto das remotas (um por vez). Sem ele: `origin`, ou o único. */
  remote?: string;
  /** Também as que entraram por squash ou rebase (comparando o conteúdo). */
  includeSquashed: boolean;
  /** Padrões a mais para proteger (do `.gitnexus.json` e os que a pessoa escolheu). */
  protected?: readonly string[];
  /** Antes, `git fetch --prune` no remoto: atualiza as remotas e acha as locais cujo upstream sumiu. */
  prune?: boolean;
}

export interface CleanupList {
  base: string;
  remote: string | null;
  /** Todas as branches do escopo, inclusive as que não dá para apagar (a tela mostra o motivo). */
  branches: CleanupCandidate[];
  /** O `fetch --prune` falhou (sem rede, sem senha): a lista é a de antes dele. */
  pruneError?: string;
}

const FS = '\x1f';
const lines = (s: string): string[] => s.split('\n').map((l) => l.trim()).filter(Boolean);
/** Squash: até quantos commits da base são comparados com o conteúdo da branch (base muito à frente fica de fora, em vez de demorar). */
const SQUASH_WINDOW = 2000;

async function remotesOf(repo: string): Promise<string[]> {
  const r = await runGit(repo, ['remote'], { check: false });
  return r.code === 0 ? lines(r.stdout) : [];
}

/** A base: a escolhida, a que o remoto diz ser a principal, ou main, master, develop (remota antes da local). */
async function findBase(repo: string, remote: string | null, wanted?: string): Promise<string> {
  const exists = async (ref: string): Promise<boolean> => (await runGit(repo, ['rev-parse', '--verify', '-q', `${ref}^{commit}`], { check: false })).code === 0;
  if (wanted) {
    if (!isSafeRef(wanted) || !(await exists(wanted))) throw new Error(tm('cleanup.err.noBase', { base: wanted }));
    return wanted;
  }
  if (remote) {
    const head = await runGit(repo, ['symbolic-ref', '-q', '--short', `refs/remotes/${remote}/HEAD`], { check: false });
    if (head.code === 0 && head.stdout.trim()) return head.stdout.trim();
  }
  for (const n of ['main', 'master', 'develop']) for (const ref of remote ? [`${remote}/${n}`, n] : [n]) if (await exists(ref)) return ref;
  throw new Error(tm('cleanup.err.noBase', { base: 'main' }));
}

/** O nome curto da principal do remoto (`main`), para protegê-la. */
async function remoteDefault(repo: string, remote: string | null): Promise<string> {
  if (!remote) return '';
  const r = await runGit(repo, ['symbolic-ref', '-q', '--short', `refs/remotes/${remote}/HEAD`], { check: false });
  const full = r.code === 0 ? r.stdout.trim() : '';
  return full.startsWith(`${remote}/`) ? full.slice(remote.length + 1) : '';
}

/** As branches em uso por outro worktree (e a atual de cada um). */
async function worktreeBranches(repo: string): Promise<Set<string>> {
  const r = await runGit(repo, ['worktree', 'list', '--porcelain'], { check: false });
  const out = new Set<string>();
  for (const l of r.stdout.split('\n')) if (l.startsWith('branch refs/heads/')) out.add(l.slice('branch refs/heads/'.length).trim());
  return out;
}

interface RefRow {
  ref: string;
  sha: string;
  track: string;
  date: number;
  author: string;
  subject: string;
}
async function refsOf(repo: string, pattern: string): Promise<RefRow[]> {
  const fmt = ['%(refname)', '%(objectname)', '%(upstream:track)', '%(committerdate:unix)', '%(authorname)', '%(subject)', '%(symref)'].join(FS);
  const r = await runGit(repo, ['for-each-ref', `--format=${fmt}`, pattern], { check: false });
  return lines(r.stdout)
    .map((l) => l.split(FS))
    .filter((p) => !p[6]) // origin/HEAD é um apontador
    .map(([ref = '', sha = '', track = '', date = '0', author = '', subject = '']) => ({ ref, sha, track, date: Number(date), author, subject }));
}

async function mergedInto(repo: string, base: string, pattern: string): Promise<Set<string>> {
  const r = await runGit(repo, ['for-each-ref', '--merged', base, '--format=%(refname)', pattern], { check: false });
  return new Set(lines(r.stdout));
}

/** O `patch-id` de um diff (vazio: o diff não tem mudança). */
async function patchIds(repo: string, diff: string): Promise<string[]> {
  if (!diff.trim()) return [];
  const r = await runGit(repo, ['patch-id', '--stable'], { check: false, stdin: diff });
  return lines(r.stdout).map((l) => l.split(' ')[0]!);
}

/**
 * A branch já está na base, mas com outros commits (squash ou rebase)? Rebase: todo commit dela tem um igual na base (`git cherry` só com `-`).
 * Squash: a soma das mudanças dela é igual a um commit da base desde onde ela saiu. Só lê: nada é gravado.
 */
async function isEquivalent(repo: string, base: string, ref: string, cache: Map<string, Set<string>>): Promise<boolean> {
  const cherry = await runGit(repo, ['cherry', base, ref], { check: false });
  const marks = lines(cherry.stdout);
  if (cherry.code === 0 && marks.length && marks.every((l) => l.startsWith('-'))) return true;
  const mb = (await runGit(repo, ['merge-base', base, ref], { check: false })).stdout.trim();
  if (!mb) return false;
  const own = await patchIds(repo, (await runGit(repo, ['diff', '--no-color', '--no-ext-diff', mb, ref], { check: false })).stdout);
  if (!own.length) return false; // sem mudança própria: se fosse mergeada, o --merged já teria achado
  let ids = cache.get(mb);
  if (!ids) {
    const log = await runGit(repo, ['log', '-p', '--no-merges', '--no-color', '--no-ext-diff', '-n', String(SQUASH_WINDOW), `${mb}..${base}`], { check: false });
    ids = new Set(await patchIds(repo, log.stdout));
    cache.set(mb, ids);
  }
  return ids.has(own[0]!);
}

/** As branches do escopo, cada uma com o motivo para apagar (ou não) e o que a bloqueia. Só lê, a não ser o `fetch --prune`, se pedido. */
export async function listCleanableBranches(repo: string, opts: CleanupOptions): Promise<CleanupList> {
  const remotes = await remotesOf(repo);
  const remote = opts.remote ? (remotes.includes(opts.remote) ? opts.remote : null) : remotes.includes('origin') ? 'origin' : remotes.length === 1 ? remotes[0]! : null;
  if (opts.remote && !remote) throw new Error(tm('cleanup.err.noRemote', { remote: opts.remote }));
  if (opts.scope !== 'local' && !remote) throw new Error(remotes.length ? tm('cleanup.err.pickRemote') : tm('cleanup.err.noRemotes'));
  let pruneError: string | undefined;
  if (opts.prune && remote) {
    const f = await runGit(repo, ['fetch', '--prune', remote], { check: false, env: remoteEnv() });
    if (f.code !== 0) pruneError = lines(f.stderr).find((l) => /^(fatal|error):/i.test(l))?.replace(/^(fatal|error):\s*/i, '') ?? tm('cleanup.err.prune');
  }
  const base = await findBase(repo, remote, opts.base);
  const [cur, worktrees, defaultName] = await Promise.all([
    runGit(repo, ['symbolic-ref', '-q', '--short', 'HEAD'], { check: false }).then((r) => r.stdout.trim()),
    worktreeBranches(repo),
    remoteDefault(repo, remote),
  ]);
  // a base como nome de branch ("origin/main" protege "main" nas duas listas)
  const baseName = remote && base.startsWith(`${remote}/`) ? base.slice(remote.length + 1) : base;
  const ctx = { current: cur, base: baseName, protected: [...DEFAULT_PROTECTED, ...(opts.protected ?? [])], worktrees, remoteDefault: defaultName };
  const cache = new Map<string, Set<string>>();
  const out: CleanupCandidate[] = [];

  const scan = async (kind: 'local' | 'remote', pattern: string, cut: string): Promise<void> => {
    const [rows, merged] = await Promise.all([refsOf(repo, pattern), mergedInto(repo, base, pattern)]);
    for (const row of rows) {
      const name = row.ref.slice(cut.length);
      if (!name || !isSafeRef(name)) continue;
      const gone = kind === 'local' && /\bgone\b/.test(row.track);
      let reason: CleanupReason | null = merged.has(row.ref) ? 'merged' : null;
      if (!reason && opts.includeSquashed && (await isEquivalent(repo, base, row.ref, cache))) reason = 'equivalent';
      if (!reason && gone) reason = 'gone';
      const unpublished = kind === 'local' ? Number((await runGit(repo, ['rev-list', '--count', row.ref, '--not', '--remotes'], { check: false })).stdout.trim()) || 0 : 0;
      out.push(candidate({ kind, name, ...(kind === 'remote' ? { remote: remote! } : {}), sha: row.sha, subject: row.subject, author: row.author, date: row.date, reason, unpublished, block: blockOf({ kind, name }, ctx) }));
    }
  };
  if (opts.scope !== 'remote') await scan('local', 'refs/heads', 'refs/heads/');
  if (opts.scope !== 'local' && remote) await scan('remote', `refs/remotes/${remote}`, `refs/remotes/${remote}/`);
  return { base, remote, branches: out, ...(pruneError ? { pruneError } : {}) };
}

export type CleanupState = 'deleted' | 'refused' | 'changed' | 'failed' | 'stopped';
export interface CleanupItemResult {
  target: CleanupTarget;
  state: CleanupState;
  message: string;
}
export interface CleanupRun {
  /** Onde o relatório de restauração foi gravado (antes da primeira exclusão). */
  report: string;
  results: CleanupItemResult[];
}

/** Quantas remotas por `git push --delete`. */
const PUSH_BATCH = 20;

/**
 * Apaga as escolhidas. Antes de tudo grava o relatório de restauração em `reportPath`; se não der para gravar, nada é apagado.
 * Locais: `branch -d` (o Git recusa a que não está mergeada) e `-D` só nas "equivalentes" (squash/rebase), que o `-d` não reconhece.
 * Remotas: `push --delete` em lotes, com `--force-with-lease` no SHA da prévia: se alguém mudou a branch no servidor, ela não é apagada.
 */
export async function deleteBranches(
  repo: string,
  targets: readonly CleanupTarget[],
  opts: { reportPath: string; base: string; signal?: AbortSignal; onProgress?: (r: CleanupItemResult, done: number, total: number) => void },
): Promise<CleanupRun> {
  for (const t of targets) if (!isSafeRef(t.name) || !/^[0-9a-f]{40,64}$/.test(t.sha) || (t.kind === 'remote' && !isSafeRef(t.remote ?? ''))) throw new Error(tm('cleanup.err.badTarget', { name: t.name }));
  await mkdir(dirname(opts.reportPath), { recursive: true });
  await writeFile(opts.reportPath, cleanupReport(targets, { repo, base: opts.base, at: new Date() }), 'utf8');

  const results: CleanupItemResult[] = [];
  const done = (r: CleanupItemResult): void => {
    results.push(r);
    opts.onProgress?.(r, results.length, targets.length);
  };
  const stopped = (): boolean => !!opts.signal?.aborted;

  for (const t of targets.filter((x) => x.kind === 'local')) {
    if (stopped()) {
      done({ target: t, state: 'stopped', message: tm('cleanup.state.stopped') });
      continue;
    }
    const now = (await runGit(repo, ['rev-parse', '-q', '--verify', `refs/heads/${t.name}`], { check: false })).stdout.trim();
    if (now !== t.sha) {
      done({ target: t, state: 'changed', message: now ? tm('cleanup.state.changed') : tm('cleanup.state.gone') });
      continue;
    }
    const r = await runGit(repo, ['branch', t.reason === 'equivalent' ? '-D' : '-d', t.name], { check: false });
    const out = (r.stderr + r.stdout).trim();
    if (r.code === 0) done({ target: t, state: 'deleted', message: tm('cleanup.state.deleted') });
    else if (/not fully merged/i.test(out)) done({ target: t, state: 'refused', message: tm('cleanup.state.notMerged') });
    else done({ target: t, state: 'failed', message: lines(out).find((l) => /^(error|fatal):/i.test(l))?.replace(/^(error|fatal):\s*/i, '') ?? out });
  }

  const remoteTargets = targets.filter((x) => x.kind === 'remote');
  for (let i = 0; i < remoteTargets.length; i += PUSH_BATCH) {
    const batch = remoteTargets.slice(i, i + PUSH_BATCH);
    const byRemote = new Map<string, CleanupTarget[]>();
    for (const t of batch) byRemote.set(t.remote!, [...(byRemote.get(t.remote!) ?? []), t]);
    for (const [remote, list] of byRemote) {
      if (stopped()) {
        for (const t of list) done({ target: t, state: 'stopped', message: tm('cleanup.state.stopped') });
        continue;
      }
      const leases = list.map((t) => `--force-with-lease=refs/heads/${t.name}:${t.sha}`);
      const r = await runGit(repo, ['push', '--porcelain', ...leases, remote, '--delete', ...list.map((t) => `refs/heads/${t.name}`)], { check: false, env: remoteEnv() });
      const out = r.stdout + '\n' + r.stderr;
      for (const t of list) done(pushResult(t, out));
    }
  }
  return { report: opts.reportPath, results };
}

/**
 * O resultado de uma branch na saída `--porcelain` do push: `-\t:refs/heads/x\t[deleted]` quando apaga. Quando não apaga, o Git escreve a
 * origem como "(delete)": `!\t(delete):refs/heads/x\t[rejected] (stale info)`.
 */
function pushResult(t: CleanupTarget, out: string): CleanupItemResult {
  const ref = `:refs/heads/${t.name}`;
  const line = out.split('\n').find((l) => (l.split('\t')[1] ?? '').endsWith(ref));
  if (line?.startsWith('-')) return { target: t, state: 'deleted', message: tm('cleanup.state.deleted') };
  const why = line?.split('\t')[2] ?? '';
  if (/stale info|fetch first/i.test(why)) return { target: t, state: 'changed', message: tm('cleanup.state.changedRemote') };
  if (/remote rejected|protected|declined/i.test(why)) return { target: t, state: 'refused', message: tm('cleanup.state.refusedRemote', { why: why.replace(/^\[remote rejected\]\s*/, '').replace(/^\((.*)\)$/, '$1') || '?' }) };
  const err = lines(out).find((l) => /^(fatal|error):/i.test(l))?.replace(/^(fatal|error):\s*/i, '');
  return { target: t, state: 'failed', message: err ?? (why || tm('cleanup.state.failed')) };
}

export interface BranchRestoreResult {
  target: Pick<CleanupTarget, 'kind' | 'name' | 'remote' | 'sha'>;
  ok: boolean;
  message: string;
}

/** Recria as branches apagadas no mesmo SHA. A local que já existe (de novo) não é tocada; a remota só volta se não existir lá. */
export async function restoreBranches(repo: string, targets: readonly Pick<CleanupTarget, 'kind' | 'name' | 'remote' | 'sha'>[]): Promise<BranchRestoreResult[]> {
  const out: BranchRestoreResult[] = [];
  for (const t of targets) {
    if (!isSafeRef(t.name) || !/^[0-9a-f]{40,64}$/.test(t.sha) || (t.kind === 'remote' && !isSafeRef(t.remote ?? ''))) {
      out.push({ target: t, ok: false, message: tm('cleanup.err.badTarget', { name: t.name }) });
      continue;
    }
    const r =
      t.kind === 'local'
        ? await runGit(repo, ['branch', t.name, t.sha], { check: false })
        : // `--force-with-lease=<ref>:` (vazio): só cria; se a branch já existe no servidor, recusa
          await runGit(repo, ['push', '--porcelain', `--force-with-lease=refs/heads/${t.name}:`, t.remote!, `${t.sha}:refs/heads/${t.name}`], { check: false, env: remoteEnv() });
    const text = (r.stderr + r.stdout).trim();
    // no servidor, a branch que já está no mesmo commit volta "em dia" (sem erro): para a pessoa, é o mesmo que "já existe"
    if (r.code === 0 && !/\[up to date\]|Everything up-to-date/i.test(text)) out.push({ target: t, ok: true, message: tm('cleanup.restore.ok') });
    else if (r.code === 0 || /already exists|stale info/i.test(text)) out.push({ target: t, ok: false, message: tm('cleanup.restore.exists') });
    else out.push({ target: t, ok: false, message: lines(text).find((l) => /^(error|fatal):/i.test(l))?.replace(/^(error|fatal):\s*/i, '') ?? text });
  }
  return out;
}
