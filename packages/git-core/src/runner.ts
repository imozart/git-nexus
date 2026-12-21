import { spawn, type ChildProcess } from 'node:child_process';
import { AsyncLocalStorage } from 'node:async_hooks';
import { formatGitCommand, isReadOnlyGit, readOnlyEnv, trimOutput } from './git-command.js';
import type { GitCommandEvent, GitOrigin } from './types/ipc.js';
import { parseWslPath, wslEnvFor, wslFailure } from './wsl.js';

const listeners = new Set<(e: GitCommandEvent) => void>();
/** Quem pediu o comando que está rodando: vale para tudo o que `fn` inicia (inclusive depois de `await`). Fora de `withGitOrigin`, o comando é de segundo plano. */
const origins = new AsyncLocalStorage<GitOrigin>();
export const withGitOrigin = <T>(origin: GitOrigin, fn: () => T): T => origins.run(origin, fn);
let nextEventId = 1;

/** Observa todo comando git executado por `runGit` (a aba "Log" do app). Devolve a função que cancela. */
export function onGitCommand(cb: (e: GitCommandEvent) => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

function emit(repoPath: string, args: string[], startedAt: number, code: number, stdout: string, stderr: string): void {
  if (!listeners.size) return;
  const readOnly = isReadOnlyGit(args);
  const output = trimOutput([stderr, stdout].filter((s) => s.trim()).join('\n'));
  const e: GitCommandEvent = {
    id: nextEventId++,
    origin: origins.getStore() ?? 'background',
    repoPath,
    command: formatGitCommand(args),
    readOnly,
    startedAt,
    durationMs: Date.now() - startedAt,
    code,
    ...(output && (!readOnly || code !== 0) ? { output } : {}),
  };
  for (const l of listeners) {
    try {
      l(e);
    } catch {
      /* um observador com defeito não pode quebrar o git */
    }
  }
}

export interface GitResult {
  /** Saída como texto UTF-8. Para arquivos em outra codificação use `bytes`. */
  stdout: string;
  /** A mesma saída, byte a byte (sem decodificar). */
  bytes: Buffer;
  stderr: string;
  code: number;
  /** O processo foi encerrado por `GitRunOptions.signal`. */
  aborted?: boolean;
}

export interface GitRunOptions {
  stdin?: string | Buffer;
  /** Variáveis extras de ambiente. */
  env?: NodeJS.ProcessEnv;
  /** Lança erro se o exit code != 0 (padrão: true). */
  check?: boolean;
  /** Recebe o stderr à medida que chega (para ler o progresso do git). Não substitui `GitResult.stderr`. */
  onStderr?: (chunk: string) => void;
  /** Recebe o stdout à medida que chega (a busca lê os resultados em lotes). */
  onStdout?: (chunk: Buffer) => void;
  /** Não guarda o stdout em memória (quem usa `onStdout` já o consumiu): `GitResult.stdout` e `bytes` ficam vazios. */
  discardStdout?: boolean;
  /** Encerra o processo do git quando o sinal dispara (a busca nova cancela a anterior): o resultado volta com `aborted` e `code` -1, sem erro. */
  signal?: AbortSignal;
  /** Ao parar, encerra também os processos que o git abriu (um `gc` roda o trabalho pesado num filho). */
  killTree?: boolean;
}

/**
 * Executável do git: o caminho absoluto que o app detectou ou instalou (`GITNEXUS_GIT_PATH`, definido pelo processo principal e herdado
 * pelo worker) ou `git` do PATH. Lido a cada chamada: depois de instalar o Git o worker é reiniciado, mas o valor nunca fica velho.
 */
export const gitBinary = (): string => process.env.GITNEXUS_GIT_PATH || 'git';

export class GitError extends Error {
  constructor(
    message: string,
    readonly result: GitResult,
    readonly args: string[],
  ) {
    super(message);
    this.name = 'GitError';
  }
}

/** Encerra o processo e tudo o que ele abriu. */
function killTree(child: ChildProcess): void {
  if (!child.pid) return;
  if (process.platform === 'win32') {
    spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true }).on('error', () => child.kill());
    return;
  }
  try {
    process.kill(-child.pid, 'SIGTERM');
  } catch {
    child.kill();
  }
}

/**
 * Executa `git` no repositório. Para caminhos `\\wsl$\...` roda o git DENTRO da
 * distro via `wsl.exe`, evitando o protocolo 9P (lento e causa de `index.lock` preso).
 */
export function runGit(repoPath: string, args: string[], opts: GitRunOptions = {}): Promise<GitResult> {
  const wsl = process.platform === 'win32' ? parseWslPath(repoPath) : null;
  const [cmd, cmdArgs, cwd] = wsl
    ? ['wsl.exe', ['-d', wsl.distro, '--cd', wsl.linuxPath, '--exec', 'git', ...args], undefined]
    : [gitBinary(), args, repoPath];

  // o que o app define para o git; no WSL, só chega lá dentro o que estiver no WSLENV
  const own = { GIT_TERMINAL_PROMPT: '0', ...readOnlyEnv(args), ...opts.env };
  // WSL_UTF8: os erros do próprio wsl.exe (distribuição que não existe) vêm em UTF-8, não em UTF-16
  const env = { ...process.env, ...own, ...(wsl ? { WSLENV: wslEnvFor(own, process.env.WSLENV), WSL_UTF8: '1' } : {}) };
  const startedAt = Date.now();
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, cmdArgs, {
      cwd,
      env,
      windowsHide: true,
      // um grupo próprio, para poder encerrar todos de uma vez (no Windows quem faz isso é o taskkill)
      detached: !!opts.killTree && process.platform !== 'win32',
    });
    const out: Buffer[] = [];
    const err: Buffer[] = [];
    child.stdout.on('data', (d: Buffer) => {
      if (!opts.discardStdout) out.push(d);
      if (opts.onStdout) {
        try {
          opts.onStdout(d);
        } catch {
          /* quem observa não pode derrubar o git */
        }
      }
    });
    let aborted = false;
    const onAbort = () => {
      aborted = true;
      if (opts.killTree) killTree(child);
      else child.kill();
      // um filho do git (hook, alias, ssh) pode manter os canais abertos depois que o git morre: sem isso o "close" só vem quando ele terminar
      setTimeout(() => {
        child.stdout.destroy();
        child.stderr.destroy();
      }, 300).unref();
    };
    if (opts.signal?.aborted) onAbort();
    else opts.signal?.addEventListener('abort', onAbort, { once: true });
    child.stderr.on('data', (d: Buffer) => {
      err.push(d);
      if (opts.onStderr) {
        try {
          opts.onStderr(d.toString('utf8'));
        } catch {
          /* quem observa não pode derrubar o git */
        }
      }
    });
    child.on('error', (err) => {
      emit(repoPath, args, startedAt, -1, '', err.message);
      reject(err);
    });
    child.on('close', (code) => {
      opts.signal?.removeEventListener('abort', onAbort);
      const bytes = Buffer.concat(out);
      const result: GitResult = {
        stdout: bytes.toString('utf8'),
        bytes,
        stderr: Buffer.concat(err).toString('utf8'),
        code: aborted ? -1 : (code ?? -1),
        ...(aborted ? { aborted: true } : {}),
      };
      // a falha foi do wsl.exe (git ausente na distribuição, distribuição removida; ele escreve no stdout): a explicação vai para o stderr
      const hint = wsl && result.code !== 0 && !aborted ? wslFailure(`${result.stderr}\n${result.stdout}`, wsl.distro) : null;
      if (hint) result.stderr = `${hint}\n${result.stderr}`;
      emit(repoPath, args, startedAt, result.code, result.stdout, result.stderr);
      if ((opts.check ?? true) && result.code !== 0 && !aborted) {
        reject(new GitError(`git ${args.join(' ')} falhou (${result.code}): ${result.stderr.trim()}`, result, args));
      } else {
        resolve(result);
      }
    });
    // O git pode terminar sem ler tudo o que mandamos (um hook que recusa, um comando que ignora a entrada): escrever num pipe já fechado
    // dá EPIPE no `stdin`. Sem ouvinte, isso era uma exceção não tratada que derrubava o processo (e a suíte de testes no Linux).
    child.stdin.on('error', () => undefined);
    if (opts.stdin !== undefined) child.stdin.end(opts.stdin);
    else child.stdin.end();
  });
}
