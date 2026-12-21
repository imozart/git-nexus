// Saúde do repositório (#310): tamanhos, objetos soltos e pacotes, e a otimização. Só roda quando a pessoa pede; tudo pode ser parado.
// Otimizar só COMPACTA: não apaga nenhum objeto, nenhum registro de "desfazer" e não reescreve a história.
import { lstat, readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import type { HealthInfo, HealthReason } from './health-pure.js';
import { tm } from './messages.js';
import { operationInProgress } from './operations.js';
import { runGit, type GitResult } from './runner.js';
import { commonGitDir } from './worktree-family.js';

export const HEALTH_TIMEOUT_MS = 60_000;
/** Procurar os arquivos grandes lê a história inteira: em repositórios enormes leva minutos. */
export const BIG_FILES_TIMEOUT_MS = 10 * 60_000;
/** A partir daqui vale a pena otimizar (o Git, sozinho, só age com 6.700 soltos ou 50 pacotes). */
export const LOOSE_LIMIT = 2000;
export const LOOSE_BYTES_LIMIT = 20 * 1024 * 1024;
export const PACKS_LIMIT = 20;

/** Parou porque a pessoa pediu ou porque passou do tempo (`timeout`). */
export class HealthStopped extends Error {
  constructor(message: string, readonly timeout = false) {
    super(message);
  }
}

/** A saída de `git count-objects -v`: os tamanhos vêm em KiB. */
export function parseCountObjects(text: string): Pick<HealthInfo, 'loose' | 'looseBytes' | 'packed' | 'packs' | 'packBytes' | 'garbageBytes'> {
  const n = (key: string): number => {
    const line = text.split('\n').find((l) => l.startsWith(`${key}: `));
    return Number(line?.slice(key.length + 2).trim()) || 0;
  };
  return { loose: n('count'), looseBytes: n('size') * 1024, packed: n('in-pack'), packs: n('packs'), packBytes: n('size-pack') * 1024, garbageBytes: n('size-garbage') * 1024 };
}

export function healthReasons(h: Pick<HealthInfo, 'loose' | 'looseBytes' | 'packs' | 'garbageBytes'>): HealthReason[] {
  const out: HealthReason[] = [];
  if (h.loose >= LOOSE_LIMIT || h.looseBytes >= LOOSE_BYTES_LIMIT) out.push('loose');
  if (h.packs >= PACKS_LIMIT) out.push('packs');
  return out;
}

export const checkStopped = (signal: AbortSignal): void => {
  if (!signal.aborted) return;
  const timeout = signal.reason === 'timeout';
  throw new HealthStopped(timeout ? tm('health.err.timeout') : tm('health.err.stopped'), timeout);
};

/** Quanto um arquivo ocupa no disco, pelo que o sistema informa (em muitos discos um arquivo pequeno gasta um bloco inteiro). */
const onDisk = (s: { size: number; blocks?: number }): number => (s.blocks ? s.blocks * 512 : s.size);

/** Quanto uma pasta ocupa no disco, sem seguir atalhos. Um arquivo que some no meio não conta. */
async function folderBytes(dir: string, signal: AbortSignal): Promise<number> {
  let total = 0;
  const todo = [dir];
  while (todo.length) {
    checkStopped(signal);
    const here = todo.pop()!;
    const entries = await readdir(here, { withFileTypes: true }).catch(() => []);
    const sizes = await Promise.all(
      entries.map(async (e) => {
        const p = join(here, e.name);
        if (e.isDirectory()) todo.push(p);
        return e.isFile() ? lstat(p).then(onDisk, () => 0) : 0;
      }),
    );
    for (const s of sizes) total += s;
  }
  return total;
}

async function gitDirOf(repoPath: string): Promise<string> {
  const c = await commonGitDir(repoPath);
  if (c) return c.dir;
  const r = await runGit(repoPath, ['rev-parse', '--path-format=absolute', '--git-common-dir']);
  return r.stdout.trim();
}

/** Mede o repositório. Só lê. Para com `signal` (o motivo `timeout` diz que passou do tempo). */
export async function analyzeHealth(repoPath: string, signal: AbortSignal): Promise<HealthInfo> {
  const git = async (args: string[], check = true): Promise<GitResult> => {
    const r = await runGit(repoPath, args, { check, signal });
    checkStopped(signal);
    return r;
  };
  checkStopped(signal);
  const dir = await gitDirOf(repoPath);
  const hasHead = (await git(['rev-parse', '--verify', '--quiet', 'HEAD^{commit}'], false)).code === 0;
  const [count, commits, tree, gitBytes] = await Promise.all([
    git(['count-objects', '-v']),
    hasHead ? git(['rev-list', '--count', '--all']) : null,
    hasHead ? git(['ls-tree', '-r', '--format=%(objectsize)', 'HEAD']) : null,
    folderBytes(dir, signal),
  ]);
  const sizes = (tree?.stdout ?? '').split('\n').filter(Boolean);
  const base = parseCountObjects(count.stdout);
  return {
    at: Date.now(),
    gitBytes,
    ...base,
    commits: Number(commits?.stdout.trim()) || 0,
    files: sizes.length,
    filesBytes: sizes.reduce((n, s) => n + (Number(s) || 0), 0),
    reasons: healthReasons(base),
  };
}

/** Nada expira: nem objetos, nem os registros de "desfazer" (reflog), nem worktrees, nem conflitos já resolvidos. */
const KEEP = ['gc.reflogExpire=never', 'gc.reflogExpireUnreachable=never', 'gc.worktreePruneExpire=never', 'gc.rerereResolved=never', 'gc.rerereUnresolved=never'];
export const OPTIMIZE_ARGS = [...KEEP.flatMap((k) => ['-c', k]), 'gc', '--no-prune'];

/** As pastas em que o `git gc` (e o que ele chama: pack-refs, repack, commit-graph, multi-pack-index) deixa um `.lock` enquanto trabalha. */
const GC_LOCK_DIRS = ['', 'objects/info', 'objects/info/commit-graphs', 'objects/pack'];
export const GC_LOCK_WAIT_MS = 5000;

/** Os `.lock` que o `git gc` cria, ainda presentes. */
export async function gcLocks(dir: string): Promise<string[]> {
  const found: string[] = [];
  for (const sub of GC_LOCK_DIRS) {
    try {
      for (const f of await readdir(join(dir, sub))) if (f.endsWith('.lock')) found.push(sub ? `${sub}/${f}` : f);
    } catch {
      /* a pasta não existe */
    }
  }
  return found;
}

/**
 * Espera os `.lock` do `git gc` sumirem (até `ms`). Parar mata o `git gc` e os filhos dele, que apagam os próprios `.lock` ao sair; até lá,
 * outro comando do Git no repositório recusa ("Another git process seems to be running"). No macOS isso levou mais que meio segundo (#317).
 */
export async function waitGcLocks(dir: string, ms = GC_LOCK_WAIT_MS): Promise<boolean> {
  const end = Date.now() + ms;
  for (;;) {
    if (!(await gcLocks(dir)).length) return true;
    if (Date.now() >= end) return false;
    await new Promise((r) => setTimeout(r, 100));
  }
}

const LOCKED = /another git process seems to be running|unable to create '.*\.lock'|\.lock': file exists/i;

/**
 * Os `.lock` que só o `git gc` cria (e o que ele chama): o `packed-refs`, o registro do gc e os de `objects/`. Nunca o `index.lock` nem o `HEAD.lock`,
 * que um `git commit` aberto no editor segura por minutos.
 */
const ownGcLock = (rel: string): boolean => rel === 'packed-refs.lock' || rel === 'gc.log.lock' || rel.startsWith('objects/');

/**
 * Parar no Windows encerra o `git gc` à força (`taskkill /F`): se isso acontece enquanto ele segura um `.lock`, o arquivo fica para sempre e o
 * repositório recusa o próximo comando (#317; a CI do Windows pegou). Os `.lock` próprios do gc que apareceram depois que ele começou e
 * continuam lá depois da espera são dele: saem.
 */
async function clearStaleGcLocks(dir: string, before: Set<string>, seen: string[]): Promise<void> {
  const left = new Set(await gcLocks(dir));
  for (const rel of seen) if (left.has(rel) && !before.has(rel) && ownGcLock(rel)) await rm(join(dir, rel), { force: true });
}

/** Compacta com `git gc`, sem apagar nada. Devolve quanto o `.git` ocupava antes e quanto ocupa agora. */
export async function optimizeRepo(repoPath: string, signal: AbortSignal): Promise<{ before: number; after: number }> {
  checkStopped(signal);
  if (await operationInProgress(repoPath)) throw new Error(tm('health.err.busy'));
  const dir = await gitDirOf(repoPath);
  const before = await folderBytes(dir, signal);
  const gc = () => runGit(repoPath, OPTIMIZE_ARGS, { check: false, signal, killTree: true });
  const prior = new Set(await gcLocks(dir));
  let r = await gc();
  // parou: só devolve depois que o Git terminou de limpar, para a próxima ação no repositório não esbarrar num `.lock` dele; o que ele não
  // conseguiu limpar (encerrado à força) sai aqui
  if (signal.aborted) {
    const seen = await gcLocks(dir);
    if (!(await waitGcLocks(dir))) await clearStaleGcLocks(dir, prior, seen);
  }
  checkStopped(signal);
  // um `.lock` de uma otimização parada logo antes ainda está sendo limpo: espera sumir e tenta de novo, uma vez
  if (r.code !== 0 && LOCKED.test(r.stderr) && (await waitGcLocks(dir))) {
    checkStopped(signal);
    r = await gc();
    checkStopped(signal);
  }
  if (r.code !== 0) throw new Error(/gc is already running/i.test(r.stderr) ? tm('health.err.running') : r.stderr.trim().split('\n').at(-1) || tm('health.err.failed'));
  return { before, after: await folderBytes(dir, new AbortController().signal) };
}
