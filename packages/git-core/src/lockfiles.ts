// Regenerar um lockfile em conflito (issue #304) rodando o próprio gerenciador, partindo de um dos lados.
//
// Regras de segurança:
// - o caminho é conferido (`resolveInsideRepo`): o comando roda na pasta do lockfile, sempre DENTRO do repositório;
// - o executável vem do PATH e os argumentos são fixos (nada do que a pessoa digita vira argumento);
// - o ambiente vai sem tokens nem senhas (`cleanEnv`) e com os scripts de instalação desligados;
// - nada é marcado como resolvido aqui: a pessoa vê o comando, a saída e o diff e só então marca (`acceptLockfile`).

import { spawn } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { trimOutput } from './git-command.js';
import { cleanEnv, declaredManager, detectLockfile, formatCommand, parseMajor, regenerateArgs } from './lockfiles-pure.js';
import { resolveInsideRepo } from './paths.js';
import { tm } from './messages.js';
import { runGit } from './runner.js';
import type { LockfilePlan, LockfileRegenResult } from './types/ipc.js';

/** Tempo máximo do gerenciador (resolver dependências pode buscar na rede). */
export const LOCKFILE_TIMEOUT_MS = 5 * 60_000;
const MAX_DIFF = 40_000;

/** O executável no PATH (no Windows, com as extensões do PATHEXT: `npm.cmd`, `pnpm.cmd`…). `null` se não há. */
export function findExecutable(bin: string, env: NodeJS.ProcessEnv = process.env): string | null {
  // no Windows só o que o sistema executa (o `npm` sem extensão ao lado do `npm.cmd` é um script de shell, que o Windows não roda)
  const exts = process.platform === 'win32' ? (env.PATHEXT ?? '.COM;.EXE;.BAT;.CMD').split(';').filter(Boolean).map((e) => e.toLowerCase()) : [''];
  for (const dir of (env.PATH ?? env.Path ?? '').split(delimiter)) {
    if (!dir) continue;
    for (const ext of exts) {
      const full = join(dir, bin + ext);
      try {
        if (existsSync(full) && statSync(full).isFile()) return full;
      } catch {
        /* sem permissão para olhar: segue */
      }
    }
  }
  return null;
}

interface RunResult {
  code: number;
  output: string;
  timedOut: boolean;
}

/** Roda o executável na pasta, com ambiente limpo e tempo máximo. No Windows, `.cmd`/`.bat` precisam do shell (os argumentos são fixos, sem nada da pessoa). */
function runTool(exe: string, args: string[], cwd: string, timeoutMs: number): Promise<RunResult> {
  return new Promise((resolve) => {
    const viaShell = process.platform === 'win32' && /\.(cmd|bat)$/i.test(exe);
    const child = spawn(viaShell ? `"${exe}"` : exe, args, { cwd, env: cleanEnv(process.env), windowsHide: true, shell: viaShell });
    const chunks: Buffer[] = [];
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      if (process.platform === 'win32' && child.pid) spawn('taskkill', ['/pid', String(child.pid), '/t', '/f'], { windowsHide: true });
      else child.kill('SIGKILL');
    }, timeoutMs);
    child.stdout.on('data', (d: Buffer) => chunks.push(d));
    child.stderr.on('data', (d: Buffer) => chunks.push(d));
    child.stdin.end();
    child.on('error', (e) => {
      clearTimeout(timer);
      resolve({ code: -1, output: e.message, timedOut });
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code: timedOut ? -1 : (code ?? -1), output: trimOutput(Buffer.concat(chunks).toString('utf8'), 12_000), timedOut });
    });
  });
}

/** O arquivo está em conflito no índice? */
async function unmerged(repoPath: string, path: string): Promise<boolean> {
  const r = await runGit(repoPath, ['ls-files', '--unmerged', '--', path], { check: false });
  return r.stdout.trim() !== '';
}

const hasMarkers = (text: string): boolean => /^(<{7}|>{7})( |$)/m.test(text);

/** O plano para o lockfile (nada roda além de `--version`). `null` se o arquivo não é um lockfile conhecido. */
export async function getLockfilePlan(repoPath: string, filePath: string, opts: { allowed?: boolean } = {}): Promise<LockfilePlan | null> {
  const match = detectLockfile(filePath);
  if (!match) return null;
  const lockAbs = resolveInsideRepo(repoPath, match.path);
  const manifestAbs = resolveInsideRepo(repoPath, match.manifestPath);
  const manifestText = await readFile(manifestAbs, 'utf8').catch(() => '');
  const manifestPending = (await unmerged(repoPath, match.manifestPath)) || hasMarkers(manifestText);
  const exe = findExecutable(match.bin);
  let version: string | null = null;
  let major: number | null = null;
  if (exe) {
    const v = await runTool(exe, ['--version'], dirname(lockAbs), 20_000);
    if (v.code === 0) {
      version = v.output.split('\n')[0]!.trim() || null;
      major = parseMajor(v.output);
    }
  }
  const declared = match.manifest === 'package.json' ? declaredManager(manifestText) : null;
  const required = declared && declared.name === match.bin && declared.major !== major ? `${declared.name} ${declared.major}` : null;
  return {
    path: match.path,
    manager: match.manager,
    bin: match.bin,
    manifestPath: match.manifestPath,
    manifestPending,
    command: formatCommand(match.bin, regenerateArgs(match.manager, major)),
    dir: match.dir,
    available: !!exe,
    version,
    required,
    blockedByPolicy: opts.allowed === false,
  };
}

/** Conta as linhas `+`/`-` de um diff unificado (sem os cabeçalhos). */
function countDiff(diff: string): { added: number; removed: number } {
  let added = 0;
  let removed = 0;
  for (const l of diff.split('\n')) {
    if (l.startsWith('+++') || l.startsWith('---')) continue;
    if (l.startsWith('+')) added++;
    else if (l.startsWith('-')) removed++;
  }
  return { added, removed };
}

/**
 * Regenera o lockfile: põe no disco o lado de partida (`git checkout --ours|--theirs`), roda o gerenciador na pasta do lockfile e devolve a saída e o
 * diff para o lado de partida. O índice continua em conflito: marcar como resolvido é outra ação (`acceptLockfile`), depois de a pessoa ver o resultado.
 */
export async function regenerateLockfile(
  repoPath: string,
  filePath: string,
  start: 'ours' | 'theirs',
  opts: { allowed?: boolean; timeoutMs?: number } = {},
): Promise<LockfileRegenResult> {
  const plan = await getLockfilePlan(repoPath, filePath, opts);
  if (!plan) throw new Error('not a lockfile');
  const fail = (reason: NonNullable<LockfileRegenResult['reason']>, output = ''): LockfileRegenResult => ({ ok: false, code: -1, command: plan.command, output, diff: '', added: 0, removed: 0, reason });
  if (plan.blockedByPolicy) return fail('policy');
  if (plan.manifestPending) return fail('manifest');
  const exe = findExecutable(plan.bin);
  if (!exe) return fail('missing');
  if (start !== 'ours' && start !== 'theirs') throw new Error('invalid side');
  const lockAbs = resolveInsideRepo(repoPath, plan.path);
  const cwd = dirname(lockAbs);
  // a pasta de trabalho também é conferida: a raiz do repositório (lockfile na raiz) ou uma pasta dentro dele
  const relCwd = relative(resolve(repoPath), cwd);
  if (relCwd.startsWith('..') || isAbsolute(relCwd)) throw new Error(tm('Caminho fora do repositório.', 'Path outside the repository.'));
  await runGit(repoPath, ['checkout', `--${start}`, '--', plan.path]);
  const run = await runTool(exe, regenerateArgs(plan.manager, parseMajor(plan.version ?? '')), cwd, opts.timeoutMs ?? LOCKFILE_TIMEOUT_MS);
  const stage = start === 'ours' ? 2 : 3;
  const diff = await diffAgainstStage(repoPath, plan.path, stage);
  const { added, removed } = countDiff(diff);
  const trimmed = diff.length > MAX_DIFF ? `${diff.slice(0, MAX_DIFF)}\n…` : diff;
  if (run.timedOut) return { ...fail('timeout', run.output), diff: trimmed, added, removed };
  if (run.code !== 0) return { ...fail('failed', run.output), code: run.code, diff: trimmed, added, removed };
  return { ok: true, code: 0, command: plan.command, output: run.output, diff: trimmed, added, removed };
}

/** Diff entre o lado de partida (o estágio do índice) e o arquivo do disco: `git diff --no-index` sobre uma cópia temporária do blob. */
async function diffAgainstStage(repoPath: string, path: string, stage: 2 | 3): Promise<string> {
  const blob = await runGit(repoPath, ['show', `:${stage}:${path}`], { check: false });
  if (blob.code !== 0) return '';
  const dir = await mkdtemp(join(tmpdir(), 'gnlock-'));
  try {
    const before = join(dir, 'antes');
    await writeFile(before, blob.bytes);
    const r = await runGit(repoPath, ['diff', '--no-index', '--no-color', '--unified=2', '--', before, resolveInsideRepo(repoPath, path)], { check: false });
    // o cabeçalho traz o caminho temporário: troca pelos nomes que a pessoa entende
    return r.stdout.split('\n').filter((l) => !/^(diff --git|index |--- |\+\+\+ )/.test(l)).join('\n');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** Marca o lockfile como resolvido (`git add`), só se o arquivo do disco não tem marcador de conflito. */
export async function acceptLockfile(repoPath: string, filePath: string): Promise<boolean> {
  const match = detectLockfile(filePath);
  if (!match) return false;
  const text = await readFile(resolveInsideRepo(repoPath, match.path), 'utf8').catch(() => null);
  if (text === null || hasMarkers(text)) return false;
  await runGit(repoPath, ['add', '--', match.path]);
  return true;
}
