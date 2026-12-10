// Worktrees com interface (issue #302): listar com estado, criar (branch existente, nova, destacado ou PR/MR), remover com prévia do que se perde,
// bloquear, mover e podar. Tudo pelo próprio `git worktree`; aqui só se confere antes (caminho, branch em uso, pasta principal) e se traduz o caminho
// entre o formato do Git e o do app (no WSL o Git fala `/home/...` e o app abre `\\wsl$\distro\home\...`).
import { existsSync, readdirSync, realpathSync, statSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { tm } from './messages.js';
import { runGit } from './runner.js';
import type { WorktreeAddInput, WorktreeInfo, WorktreeOverview, WorktreeRemovalPreview } from './types/ipc.js';
import { parseWorktreePorcelain, prRefKind, prRefspec, trimTrailingSeparators } from './worktrees-pure.js';
import { parseWslPath } from './wsl.js';

const MAX_PREVIEW = 300;

/** O começo `\\wsl$\distro` (ou `\\wsl.localhost\distro`) do caminho do repositório, como a pessoa o abriu. */
function wslPrefix(repoPath: string): string | null {
  const w = parseWslPath(repoPath);
  if (!w) return null;
  return repoPath.replace(/\//g, '\\').split('\\').slice(0, 4).join('\\');
}

/** Do formato do Git para o do app: no WSL, `/home/x` vira `\\wsl$\distro\home\x`; no resto, o caminho do sistema (`C:\x`). */
export function worktreeAppPath(repoPath: string, gitPath: string): string {
  const pre = wslPrefix(repoPath);
  if (pre) return gitPath.startsWith('/') ? pre + gitPath.replace(/\//g, '\\') : gitPath;
  return canon(gitPath);
}

/** Do formato do app para o do Git. No WSL, só um caminho da mesma distro serve. `null`: não dá. */
function gitPathOf(repoPath: string, appPath: string): string | null {
  const repoWsl = parseWslPath(repoPath);
  const target = parseWslPath(appPath);
  if (repoWsl) return target && target.distro.toLowerCase() === repoWsl.distro.toLowerCase() ? target.linuxPath : null;
  if (target) return null;
  return canon(appPath);
}

/**
 * O caminho canônico, para comparar: o nome longo no Windows (`IAGO~1` vira `iago.soares`) e sem links. Uma pasta que ainda não existe é resolvida
 * pela parte que existe. Caminhos do WSL ficam como estão (cada consulta ali atravessa a rede da distro).
 */
function canon(p: string): string {
  if (parseWslPath(p)) return trimTrailingSeparators(p.replace(/\//g, '\\'));
  let cur = resolve(p);
  const rest: string[] = [];
  for (let i = 0; i < 64; i++) {
    try {
      return join(realpathSync.native(cur), ...rest);
    } catch {
      const up = dirname(cur);
      if (up === cur) break;
      rest.unshift(basename(cur));
      cur = up;
    }
  }
  return resolve(p);
}
/** O caminho canônico (ver `canon`), para quem precisa reconhecer a mesma pasta por caminhos diferentes. */
export const canonicalPath = canon;
const fold = (p: string): string => (process.platform === 'win32' || p.startsWith('\\\\') ? p.toLowerCase() : p);
const samePath = (a: string, b: string): boolean => fold(canon(a)) === fold(canon(b));
/** `child` fica dentro de `parent` (ou é a mesma pasta)? */
function inside(parent: string, child: string): boolean {
  const [pa, ch] = [fold(canon(parent)), fold(canon(child))];
  if (pa === ch) return true;
  const rel = relative(pa, ch);
  return rel !== '' && !rel.startsWith('..') && !isAbsolute(rel);
}

async function readList(repoPath: string) {
  const r = await runGit(repoPath, ['worktree', 'list', '--porcelain']);
  return parseWorktreePorcelain(r.stdout);
}

async function originUrl(repoPath: string): Promise<string> {
  // o endereço como está escrito (sem o `insteadOf`): é ele que diz o provedor
  const r = await runGit(repoPath, ['config', '--get', 'remote.origin.url'], { check: false });
  return r.code === 0 ? r.stdout.trim() : '';
}

async function changesIn(path: string): Promise<number | null> {
  const r = await runGit(path, ['status', '--porcelain'], { check: false }).catch(() => null);
  if (!r || r.code !== 0) return null;
  return r.stdout.split('\n').filter((l) => l.trim()).length;
}

const folderExists = (p: string): boolean => {
  try {
    return statSync(p).isDirectory();
  } catch {
    return false;
  }
};

export async function listWorktrees(repoPath: string): Promise<WorktreeOverview> {
  const [entries, top, url] = await Promise.all([
    readList(repoPath),
    runGit(repoPath, ['rev-parse', '--show-toplevel'], { check: false }),
    originUrl(repoPath),
  ]);
  const here = top.code === 0 ? worktreeAppPath(repoPath, top.stdout.trim()) : repoPath;
  const heads = [...new Set(entries.map((e) => e.head).filter(Boolean))];
  const subjects = new Map<string, string>();
  if (heads.length) {
    const r = await runGit(repoPath, ['log', '--no-walk=unsorted', '--format=%H%x1f%s', ...heads], { check: false });
    for (const l of r.stdout.split('\n')) {
      const [h, s] = l.split('\x1f');
      if (h && s !== undefined) subjects.set(h, s);
    }
  }
  const items: WorktreeInfo[] = await Promise.all(
    entries.map(async (e, i) => {
      const path = worktreeAppPath(repoPath, e.path);
      // a pasta sumiu: o Git diz `prunable` (o worktree principal nunca); num caminho local, confere também o disco
      const missing = !e.bare && (e.prunable !== null || (!parseWslPath(path) && !folderExists(path)));
      return {
        path,
        head: e.head,
        subject: subjects.get(e.head) ?? '',
        branch: e.branch,
        main: i === 0,
        current: samePath(path, here),
        bare: e.bare,
        locked: e.locked,
        prunable: e.prunable,
        missing,
        changes: missing || e.bare ? null : await changesIn(path),
      };
    }),
  );
  return { items, mainPath: items[0]?.path ?? here, prRefs: prRefKind(url), wsl: !!parseWslPath(repoPath) };
}

/** O motivo da recusa (em texto) ou `null` se a pasta serve para um worktree novo. */
export async function checkWorktreePath(repoPath: string, path: string, list?: WorktreeInfo[]): Promise<string | null> {
  const p = String(path ?? '').trim();
  if (!p) return tm('wt.pathEmpty');
  const wslRepo = !!parseWslPath(repoPath);
  if (wslRepo !== !!parseWslPath(p) || gitPathOf(repoPath, p) === null) return wslRepo ? tm('wt.pathWsl') : tm('wt.pathNotWsl');
  if (!wslRepo && !isAbsolute(p)) return tm('wt.pathRelative');
  if (!wslRepo && process.platform === 'win32' && /[<>"|?*]/.test(p.replace(/^[a-zA-Z]:/, '').replace(/^\\\\\?\\/, ''))) return tm('wt.pathInvalid');
  const items = list ?? (await listWorktrees(repoPath)).items;
  const hit = items.find((w) => inside(w.path, p));
  if (hit) return hit.main ? tm('wt.pathInsideRepo', { path: hit.path }) : tm('wt.pathInsideWorktree', { path: hit.path });
  if (existsSync(p)) {
    let empty = false;
    try {
      empty = statSync(p).isDirectory() && readdirSync(p).length === 0;
    } catch {
      empty = false;
    }
    if (!empty) return tm('wt.pathExists');
  }
  return null;
}

/** Um nome de ref ou de branch vindo da tela não pode virar opção do Git. */
function plainRef(ref: string): string {
  const r = String(ref ?? '').trim();
  if (!r || r.startsWith('-') || /[\s\0]/.test(r)) throw new Error(tm('wt.badRef', { ref: r }));
  return r;
}

async function branchExists(repoPath: string, name: string): Promise<boolean> {
  return (await runGit(repoPath, ['show-ref', '--verify', '--quiet', `refs/heads/${name}`], { check: false })).code === 0;
}

async function validBranchName(repoPath: string, name: string): Promise<string> {
  const n = plainRef(name);
  const r = await runGit(repoPath, ['check-ref-format', '--branch', n], { check: false });
  if (r.code !== 0) throw new Error(tm('wt.badBranch', { name: n }));
  if (await branchExists(repoPath, n)) throw new Error(tm('wt.branchExists', { name: n }));
  return n;
}

/** A última linha útil do erro do Git (sem o "fatal:"). */
const gitFailure = (stderr: string, fallback: string): string =>
  stderr
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .pop()
    ?.replace(/^(fatal|error):\s*/, '') || fallback;

export async function addWorktree(repoPath: string, input: WorktreeAddInput): Promise<string> {
  const ov = await listWorktrees(repoPath);
  const path = String(input?.path ?? '').trim();
  const bad = await checkWorktreePath(repoPath, path, ov.items);
  if (bad) throw new Error(bad);
  const gp = gitPathOf(repoPath, path)!;
  let args: string[];
  switch (input.mode) {
    case 'branch': {
      const b = plainRef(input.ref);
      if (!(await branchExists(repoPath, b))) throw new Error(tm('wt.noBranch', { name: b }));
      const busy = ov.items.find((w) => w.branch === b);
      if (busy) throw new Error(tm('wt.branchBusy', { name: b, path: busy.path }));
      args = ['worktree', 'add', gp, b];
      break;
    }
    case 'new': {
      const nb = await validBranchName(repoPath, input.newBranch ?? '');
      args = ['worktree', 'add', '-b', nb, gp, plainRef(input.ref || 'HEAD')];
      break;
    }
    case 'detach':
      args = ['worktree', 'add', '--detach', gp, plainRef(input.ref || 'HEAD')];
      break;
    case 'pr': {
      if (!ov.prRefs) throw new Error(tm('wt.prNoProvider'));
      const n = Number(input.pr);
      if (!Number.isInteger(n) || n <= 0) throw new Error(tm('wt.prBadNumber'));
      const nb = await validBranchName(repoPath, input.newBranch?.trim() || `pr-${n}`);
      const f = await runGit(repoPath, ['fetch', 'origin', prRefspec(ov.prRefs, n, nb)], { check: false });
      if (f.code !== 0) throw new Error(tm('wt.prFetchFailed', { n, detail: gitFailure(f.stderr, '') }));
      args = ['worktree', 'add', gp, nb];
      break;
    }
    default:
      throw new Error(tm('wt.badMode'));
  }
  const r = await runGit(repoPath, args, { check: false });
  if (r.code !== 0) throw new Error(gitFailure(r.stderr, tm('wt.addFailed')));
  return worktreeAppPath(repoPath, gp);
}

/** O worktree da lista com esta pasta (recusa a que não é worktree deste repositório). */
async function find(repoPath: string, path: string): Promise<WorktreeInfo> {
  const { items } = await listWorktrees(repoPath);
  const w = items.find((x) => samePath(x.path, String(path ?? '')));
  if (!w) throw new Error(tm('wt.unknown', { path: String(path ?? '') }));
  return w;
}

export async function previewWorktreeRemoval(repoPath: string, path: string): Promise<WorktreeRemovalPreview> {
  const w = await find(repoPath, path);
  let changes: string[] = [];
  if (!w.missing && !w.main) {
    const r = await runGit(w.path, ['status', '--porcelain', '--ignored'], { check: false }).catch(() => null);
    changes = (r?.stdout ?? '').split('\n').filter((l) => l.trim());
  }
  return { path: w.path, changes: changes.slice(0, MAX_PREVIEW), truncated: changes.length > MAX_PREVIEW, missing: w.missing, locked: w.locked, main: w.main };
}

export async function removeWorktree(repoPath: string, path: string, force: boolean): Promise<void> {
  const w = await find(repoPath, path);
  if (w.main) throw new Error(tm('wt.mainNoRemove'));
  if (w.locked !== null) throw new Error(tm('wt.lockedNoRemove'));
  if (w.current) throw new Error(tm('wt.currentNoRemove'));
  const r = await runGit(repoPath, ['worktree', 'remove', ...(force === true ? ['--force'] : []), gitPathOf(repoPath, w.path) ?? w.path], { check: false });
  if (r.code !== 0) {
    // sem o force, o Git recusa pasta com alterações: a tela mostra a prévia e pede a confirmação
    if (!force && /modified or untracked|contains modified/i.test(r.stderr)) throw new Error(tm('wt.dirtyNeedsConfirm'));
    throw new Error(gitFailure(r.stderr, tm('wt.removeFailed')));
  }
}

export async function setWorktreeLock(repoPath: string, path: string, locked: boolean, reason?: string): Promise<void> {
  const w = await find(repoPath, path);
  if (w.main) throw new Error(tm('wt.mainNoLock'));
  const gp = gitPathOf(repoPath, w.path) ?? w.path;
  const why = String(reason ?? '').replace(/[\r\n]+/g, ' ').trim();
  const args = locked ? ['worktree', 'lock', ...(why ? ['--reason', why] : []), gp] : ['worktree', 'unlock', gp];
  const r = await runGit(repoPath, args, { check: false });
  if (r.code !== 0) throw new Error(gitFailure(r.stderr, tm('wt.lockFailed')));
}

export async function moveWorktree(repoPath: string, path: string, to: string): Promise<string> {
  const ov = await listWorktrees(repoPath);
  const w = ov.items.find((x) => samePath(x.path, String(path ?? '')));
  if (!w) throw new Error(tm('wt.unknown', { path: String(path ?? '') }));
  if (w.main) throw new Error(tm('wt.mainNoMove'));
  if (w.locked !== null) throw new Error(tm('wt.lockedNoMove'));
  if (w.current) throw new Error(tm('wt.currentNoMove'));
  const bad = await checkWorktreePath(repoPath, to, ov.items);
  if (bad) throw new Error(bad);
  const dest = gitPathOf(repoPath, String(to).trim())!;
  const r = await runGit(repoPath, ['worktree', 'move', gitPathOf(repoPath, w.path) ?? w.path, dest], { check: false });
  if (r.code !== 0) throw new Error(gitFailure(r.stderr, tm('wt.moveFailed')));
  return worktreeAppPath(repoPath, dest);
}

/** Uma linha por entrada ("Removing worktrees/x: motivo"; o Git traduzido escreve outro verbo, por isso conta todas as linhas). */
function pruneLines(out: string): string[] {
  return out
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => (l.startsWith('Removing ') ? l.slice('Removing '.length) : l));
}

export async function previewWorktreePrune(repoPath: string): Promise<string[]> {
  const r = await runGit(repoPath, ['worktree', 'prune', '--dry-run', '--verbose']);
  return pruneLines(`${r.stdout}\n${r.stderr}`);
}

export async function pruneWorktrees(repoPath: string): Promise<number> {
  const r = await runGit(repoPath, ['worktree', 'prune', '--verbose']);
  return pruneLines(`${r.stdout}\n${r.stderr}`).length;
}
