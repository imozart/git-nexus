// Pasta temporária para arquivos que o PRÓPRIO git vai ler (uma lista de rebase, as três versões de um conflito, um blob para comparar) (#318).
// Num repositório local é a pasta temporária do sistema. Num repositório WSL2 o git roda dentro da distribuição e não enxerga a pasta temporária do
// Windows: a pasta fica dentro do `.git` do repositório, gravada pelo caminho `\\wsl$` e passada ao git pelo caminho Linux.
import { randomBytes } from 'node:crypto';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runGit } from './runner.js';
import { parseWslPath } from './wsl.js';

export interface GitScratch {
  /** Onde o app grava (caminho do sistema do app). */
  write: string;
  /** Como o git enxerga a mesma pasta (sempre com `/`). */
  git: string;
  /** Apaga a pasta (sem erro se já não existe). */
  done(): Promise<void>;
}

/** O caminho de `file` dentro da pasta, nos dois lados. */
export const scratchFile = (s: GitScratch, file: string): { write: string; git: string } => ({ write: join(s.write, file), git: `${s.git}/${file}` });

export async function gitScratch(repoPath: string, prefix: string): Promise<GitScratch> {
  const wsl = process.platform === 'win32' ? parseWslPath(repoPath) : null;
  let write: string;
  let git: string;
  if (!wsl) {
    write = await mkdtemp(join(tmpdir(), prefix));
    git = write.replace(/\\/g, '/');
  } else {
    const gitDir = (await runGit(repoPath, ['rev-parse', '--absolute-git-dir'])).stdout.trim();
    git = `${gitDir}/${prefix}${randomBytes(6).toString('hex')}`;
    const share = /^[\\/]{2}[^\\/]+[\\/][^\\/]+/.exec(repoPath)![0]; // \\wsl$\Distro ou \\wsl.localhost\Distro, como o repositório foi aberto
    write = share + git.replace(/\//g, '\\');
    await mkdir(write, { recursive: true });
  }
  return { write, git, done: () => rm(write, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 }).catch(() => undefined) };
}
