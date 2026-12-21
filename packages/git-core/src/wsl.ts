export interface WslLocation {
  distro: string;
  /** Caminho POSIX dentro da distro, ex.: /home/user/projeto */
  linuxPath: string;
}

import { tm } from './messages.js';

const WSL_UNC = /^[\\/]{2}(?:wsl\$|wsl\.localhost)[\\/]([^\\/]+)(?:[\\/](.*))?$/i;

/** Reconhece `\\wsl$\Distro\...` e `\\wsl.localhost\Distro\...`. */
export function parseWslPath(path: string): WslLocation | null {
  const m = WSL_UNC.exec(path);
  if (!m) return null;
  const distro = m[1]!;
  const rest = (m[2] ?? '').replace(/\\/g, '/');
  return { distro, linuxPath: '/' + rest };
}

export function isWslPath(path: string): boolean {
  return WSL_UNC.test(path);
}

/** Valor que é um caminho do Windows (`C:\...`, `\\servidor\...`): dentro da distribuição não aponta para nada. */
const WINDOWS_PATH = /^(?:[A-Za-z]:[\\/]|\\\\)/;
/** Variáveis que não podem atravessar: o `PATH` do Windows quebraria o da distribuição. */
const NEVER_FORWARD = new Set(['PATH', 'WSLENV']);

/**
 * O `WSLENV` para um `wsl.exe` que roda o git com as variáveis `env` (#318): o `wsl.exe` só repassa para dentro da distribuição as variáveis
 * listadas nele. Sem isso, o que o app define para o git (`GIT_TERMINAL_PROMPT`, `GIT_OPTIONAL_LOCKS`, `GIT_EDITOR`, `LC_MESSAGES`...) não chega
 * lá. Mantém o que já estava em `current` (do usuário) e deixa de fora o `PATH` e os valores que são caminhos do Windows (ex.: o `GIT_ASKPASS`).
 */
export function wslEnvFor(env: Record<string, string | undefined>, current = ''): string {
  const names = current.split(':').filter(Boolean);
  const have = new Set(names.map((n) => n.split('/')[0]!.toUpperCase()));
  for (const [k, v] of Object.entries(env)) {
    if (v === undefined || NEVER_FORWARD.has(k.toUpperCase()) || have.has(k.toUpperCase()) || WINDOWS_PATH.test(v) || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(k)) continue;
    names.push(k);
    have.add(k.toUpperCase());
  }
  return names.join(':');
}

/**
 * A falha do próprio `wsl.exe` (não do git), em texto que a pessoa entende, ou `null` (#318). O `wsl.exe` só escreve em UTF-8 com
 * `WSL_UTF8=1` (o runner define); o código `WSL_E_…` e o `execvpe(git)` são iguais em qualquer idioma do Windows.
 */
export function wslFailure(stderr: string, distro: string): string | null {
  if (/WSL_E_DISTRO_NOT_FOUND/i.test(stderr)) return tm('wsl.distroMissing', { distro });
  if (/execvpe\(git\) failed/i.test(stderr)) return tm('wsl.gitMissing', { distro });
  return null;
}
