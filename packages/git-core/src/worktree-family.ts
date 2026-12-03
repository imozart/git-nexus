// Quais pastas do catálogo são o MESMO repositório (worktrees, #307). Só lê arquivos pequenos, sem processo do git: roda a cada abertura da tela inicial.
import { createHash } from 'node:crypto';
import { readFile, realpath, stat } from 'node:fs/promises';
import { isAbsolute, join, resolve } from 'node:path';
import type { RepoFamilies, RepositoryMeta } from './types/ipc.js';
import { parseWslPath } from './wsl.js';

/** Um disco de rede ou uma distro WSL parada não pode segurar a tela. */
const TIMEOUT = 1500;

/** Um caminho escrito pelo git dentro do repositório: relativo a `base`, ou absoluto (num repositório do WSL, absoluto dentro da distro). */
function inRepo(base: string, p: string, repoPath: string): string {
  if (p.startsWith('/') && parseWslPath(repoPath)) return repoPath.replace(/\\/g, '/').split('/').slice(0, 4).join('/') + p;
  return isAbsolute(p) ? p : resolve(base, p);
}

/**
 * A pasta que guarda os commits (a mesma em todos os worktrees) e se esta é a pasta principal. `null` se não der para saber. Um submódulo tem `.git` em
 * arquivo mas não tem `commondir`: é um repositório à parte.
 */
export async function commonGitDir(repoPath: string): Promise<{ dir: string; main: boolean } | null> {
  try {
    const dotGit = join(repoPath, '.git');
    const real = async (p: string): Promise<string> => realpath(p).catch(() => resolve(p));
    if ((await stat(dotGit)).isDirectory()) return { dir: await real(dotGit), main: true };
    const gitDir = /^gitdir:\s*(.+?)\s*$/m.exec(await readFile(dotGit, 'utf8'))?.[1];
    if (!gitDir) return null;
    const dir = inRepo(repoPath, gitDir, repoPath);
    const common = await readFile(join(dir, 'commondir'), 'utf8').catch(() => null);
    return common === null ? { dir: await real(dir), main: true } : { dir: await real(inRepo(dir, common.trim(), repoPath)), main: false };
  } catch {
    return null;
  }
}

/** Só quem divide o repositório com outro do catálogo aparece no resultado. */
export async function repoFamilies(repos: readonly Pick<RepositoryMeta, 'id' | 'path'>[]): Promise<RepoFamilies> {
  const found = await Promise.all(
    repos.map(async (r) => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const late = new Promise<null>((ok) => (timer = setTimeout(() => ok(null), TIMEOUT)));
      const c = await Promise.race([commonGitDir(r.path), late]);
      clearTimeout(timer);
      return c && { id: r.id, main: c.main, key: createHash('sha1').update(process.platform === 'win32' ? c.dir.toLowerCase() : c.dir).digest('hex').slice(0, 16) };
    }),
  );
  const count = new Map<string, number>();
  for (const f of found) if (f) count.set(f.key, (count.get(f.key) ?? 0) + 1);
  const out: RepoFamilies = {};
  for (const f of found) if (f && count.get(f.key)! > 1) out[f.id] = { key: f.key, main: f.main };
  return out;
}
