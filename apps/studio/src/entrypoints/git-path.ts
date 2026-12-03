// O executável do Git escolhido pela pessoa (Configurações > Git). Fica num arquivo do processo principal e só entra por uma janela do sistema: a interface e um arquivo
// de configurações importado não conseguem trocar o programa que o app executa.
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { isAbsolute } from 'node:path';
import type { Exec } from './git-detect';
import { isOutdated, parseGitVersion } from '../shared/git-install';

/** O caminho guardado, ou `undefined`. */
export function readGitPath(file: string): string | undefined {
  try {
    const v = JSON.parse(readFileSync(file, 'utf8')) as { path?: unknown } | null;
    return typeof v?.path === 'string' && isAbsolute(v.path) ? v.path : undefined;
  } catch {
    return undefined;
  }
}
export function writeGitPath(file: string, path: string | undefined): void {
  if (path === undefined) rmSync(file, { force: true });
  else writeFileSync(file, JSON.stringify({ path }, null, 2) + '\n', 'utf8');
}

export type GitPathCheck = { ok: true; version: string } | { ok: false; reason: 'notGit' } | { ok: false; reason: 'tooOld'; version: string };
/** O arquivo escolhido responde a `--version` como um Git aceito? */
export async function checkGitPath(path: string, exec: Exec, min: string | null): Promise<GitPathCheck> {
  if (!isAbsolute(path) || /\.(cmd|bat)$/i.test(path)) return { ok: false, reason: 'notGit' };
  const r = await exec(path, ['--version']);
  const version = r.code === 0 ? parseGitVersion(r.output) : null;
  if (!version) return { ok: false, reason: 'notGit' };
  return isOutdated(version, min) ? { ok: false, reason: 'tooOld', version } : { ok: true, version };
}
