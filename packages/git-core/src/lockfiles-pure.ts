// Lockfiles em conflito (issue #304): reconhecer o arquivo, o manifesto e o gerenciador, e montar o comando que REGENERA o lockfile. Puro (sem Node):
// a tela usa para mostrar o comando antes de rodar, e o núcleo (`lockfiles.ts`) para rodar.
//
// Lockfile é gerado: resolvido linha a linha, ele sai válido na sintaxe e inconsistente com o manifesto. O caminho certo é resolver primeiro o manifesto e
// depois deixar o próprio gerenciador refazer o lockfile, partindo de um dos lados. Nenhum comando daqui roda script de instalação.

import type { LockManager } from './types/ipc.js';

export interface LockfileKind {
  /** Nome do arquivo (sem pasta). */
  lockfile: string;
  manager: LockManager;
  /** O manifesto que o lockfile segue, na mesma pasta. */
  manifest: string;
  /** O executável. */
  bin: string;
}

/** Os lockfiles conhecidos. O nome do arquivo decide o gerenciador (cada um tem o seu). */
export const LOCKFILES: readonly LockfileKind[] = [
  { lockfile: 'pnpm-lock.yaml', manager: 'pnpm', manifest: 'package.json', bin: 'pnpm' },
  { lockfile: 'package-lock.json', manager: 'npm', manifest: 'package.json', bin: 'npm' },
  { lockfile: 'npm-shrinkwrap.json', manager: 'npm', manifest: 'package.json', bin: 'npm' },
  { lockfile: 'yarn.lock', manager: 'yarn', manifest: 'package.json', bin: 'yarn' },
  { lockfile: 'composer.lock', manager: 'composer', manifest: 'composer.json', bin: 'composer' },
  { lockfile: 'Cargo.lock', manager: 'cargo', manifest: 'Cargo.toml', bin: 'cargo' },
  { lockfile: 'poetry.lock', manager: 'poetry', manifest: 'pyproject.toml', bin: 'poetry' },
  { lockfile: 'Gemfile.lock', manager: 'bundler', manifest: 'Gemfile', bin: 'bundle' },
];

const baseName = (path: string): string => path.replace(/\\/g, '/').split('/').pop() ?? path;
const dirName = (path: string): string => {
  const p = path.replace(/\\/g, '/');
  const i = p.lastIndexOf('/');
  return i < 0 ? '' : p.slice(0, i);
};

export interface LockfileMatch extends LockfileKind {
  /** Caminho do lockfile no repositório (com `/`). */
  path: string;
  /** Caminho do manifesto no repositório (com `/`). */
  manifestPath: string;
  /** Pasta (no repositório) onde o comando roda: a do lockfile. `''` é a raiz. */
  dir: string;
}

/** O arquivo é um lockfile conhecido? */
export function detectLockfile(path: string): LockfileMatch | null {
  const name = baseName(path);
  const kind = LOCKFILES.find((k) => k.lockfile === name);
  if (!kind) return null;
  const dir = dirName(path.replace(/\\/g, '/'));
  return { ...kind, path: path.replace(/\\/g, '/'), dir, manifestPath: dir ? `${dir}/${kind.manifest}` : kind.manifest };
}

/** O gerenciador e a versão pedidos pelo campo `packageManager` do package.json (`pnpm@12.18.0+sha…`). `null` se não há ou não se lê. */
export function declaredManager(packageJson: string): { name: string; version: string; major: number } | null {
  let raw: unknown;
  try {
    raw = JSON.parse(packageJson);
  } catch {
    return null;
  }
  const pm = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>).packageManager : undefined;
  if (typeof pm !== 'string') return null;
  const m = /^(npm|pnpm|yarn)@(\d+)(\.\d+){0,2}/.exec(pm.trim());
  if (!m) return null;
  return { name: m[1]!, version: m[0].slice(m[1]!.length + 1), major: Number(m[2]) };
}

/** A versão principal na saída de `<gerenciador> --version` (`10.9.2`, `Composer version 2.7.1`, `cargo 1.80.0 (…)`). */
export function parseMajor(versionOutput: string): number | null {
  // dígitos limitados e entrada curta: a saída vem de um programa de fora (sem expressão que fique lenta com muitos dígitos)
  const m = /(\d{1,6})\.\d{1,6}/.exec(versionOutput.slice(0, 200));
  return m ? Number(m[1]) : null;
}

/**
 * Os argumentos que regeneram SÓ o lockfile, sem rodar scripts e, quando o gerenciador deixa, preferindo o cache (sem rede quando o cache cobre).
 * O yarn 1 não tem "só o lockfile": ele também instala (sem scripts); o yarn 2+ usa `--mode update-lockfile`.
 */
export function regenerateArgs(manager: LockManager, major: number | null): string[] {
  switch (manager) {
    case 'pnpm':
      return ['install', '--lockfile-only', '--ignore-scripts', '--prefer-offline'];
    case 'npm':
      return ['install', '--package-lock-only', '--ignore-scripts', '--prefer-offline', '--no-audit', '--no-fund'];
    case 'yarn':
      return major !== null && major >= 2 ? ['install', '--mode', 'update-lockfile'] : ['install', '--ignore-scripts', '--prefer-offline', '--non-interactive'];
    case 'composer':
      return ['update', '--lock', '--no-install', '--no-scripts', '--no-plugins', '--no-interaction'];
    case 'cargo':
      return ['update', '--workspace'];
    case 'poetry':
      return ['lock', '--no-interaction'];
    case 'bundler':
      return ['lock'];
  }
}

/** O comando como a pessoa o leria (e copiaria para rodar no terminal). */
export const formatCommand = (bin: string, args: readonly string[]): string => [bin, ...args].map((a) => (/[\s"'\\]/.test(a) ? `"${a.replace(/[\\"]/g, '\\$&')}"` : a)).join(' ');

/** Variáveis de ambiente que NÃO vão para o gerenciador: credenciais de registro, tokens de CI e afins (o comando só lê o que é público ou o cache). */
const SECRET_ENV = /(TOKEN|SECRET|PASSWORD|PASSWD|PASSPHRASE|CREDENTIAL|API_?KEY|PRIVATE_?KEY|AUTH)/i;

/** O ambiente do comando: o do processo sem segredos, e com os scripts desligados também por variável (para o que o argumento não cobre). */
export function cleanEnv(env: Record<string, string | undefined>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(env)) if (v !== undefined && !SECRET_ENV.test(k)) out[k] = v;
  out.npm_config_ignore_scripts = 'true';
  out.YARN_ENABLE_SCRIPTS = 'false';
  out.COMPOSER_NO_INTERACTION = '1';
  out.COREPACK_ENABLE_DOWNLOAD_PROMPT = '0';
  // sem CI=1: o pnpm e o yarn tratam CI como "lockfile congelado", o contrário do que se quer aqui
  delete out.CI;
  return out;
}
