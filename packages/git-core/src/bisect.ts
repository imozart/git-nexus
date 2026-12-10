// Bisect guiado (issue #303): achar o commit que introduziu um defeito com o próprio `git bisect`. O estado mora no Git (`BISECT_LOG`, `refs/bisect/*`),
// então uma bissecção começada no terminal aparece aqui, e fechar o app no meio não perde nada. O app acrescenta:
// - recusar começar com alterações (ou guardá-las num stash, devolvido ao encerrar; a marca fica em `gitnexus-bisect.json`, na pasta do Git);
// - "Desfazer a última marca", refazendo o log sem ela (o `git bisect replay` lê `HEAD` na hora e esquece de onde se começou: os dois são corrigidos);
// - a bissecção automática conduzida passo a passo (como o `git bisect run`: 0 bom, 125 pular, 1–127 ruim, ≥ 128 para), com limite de tempo por
//   passo, Parar e a saída de cada passo para a tela.
import { spawn, type ChildProcess } from 'node:child_process';
import { readFile, rm, writeFile, mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { redactSecrets } from './git-command.js';
import { tm } from './messages.js';
import { operationInProgress } from './operations.js';
import { runGit } from './runner.js';
import type { BisectCommit, BisectRunState, BisectStartInput, BisectState } from './types/ipc.js';
import { canonicalPath, worktreeAppPath } from './worktrees.js';
import { parseWslPath } from './wsl.js';

const MARKER = 'gitnexus-bisect.json';
const MAX_RUN_OUTPUT = 200_000;
const FS = '\x1f';

const appPath = (repoPath: string, p: string): string => (p.startsWith('/') && parseWslPath(repoPath) ? worktreeAppPath(repoPath, p) : resolve(repoPath, p));
/** Um arquivo da pasta do Git DESTE worktree (a bissecção é por worktree). */
async function gitFile(repoPath: string, name: string): Promise<string> {
  return (await gitFiles(repoPath, [name]))[0]!;
}
/** Vários de uma vez, num processo só (cada `git` a mais custa caro no Windows, e o estado é relido a cada marca). */
async function gitFiles(repoPath: string, names: string[]): Promise<string[]> {
  const r = await runGit(repoPath, ['rev-parse', ...names.flatMap((n) => ['--git-path', n])]);
  const lines = r.stdout.replace(/\r/g, '').split('\n');
  return names.map((_, i) => appPath(repoPath, (lines[i] ?? '').trim()));
}

const readText = (p: string): Promise<string | null> => readFile(p, 'utf8').catch(() => null);

interface Marker {
  stash: string | null;
}
async function readMarker(repoPath: string): Promise<Marker | null> {
  return parseMarker(await readText(await gitFile(repoPath, MARKER)));
}
function parseMarker(t: string | null): Marker | null {
  if (t === null) return null;
  try {
    const m = JSON.parse(t) as Partial<Marker>;
    return { stash: typeof m.stash === 'string' && /^[0-9a-f]{40,64}$/.test(m.stash) ? m.stash : null };
  } catch {
    return null;
  }
}

async function commitsInfo(repoPath: string, hashes: string[]): Promise<BisectCommit[]> {
  if (!hashes.length) return [];
  const r = await runGit(repoPath, ['log', '--no-walk=unsorted', `--format=%H${FS}%h${FS}%an${FS}%aI${FS}%s`, ...hashes], { check: false });
  return r.stdout
    .split('\n')
    .filter(Boolean)
    .map((l) => {
      const [hash = '', short = '', author = '', date = '', subject = ''] = l.split(FS);
      return { hash, short, author, date, subject };
    });
}

/** O culpado num processo só: dados, mensagem inteira e arquivos (o \x1e separa a mensagem da lista de arquivos). */
async function culpritInfo(repoPath: string, hash: string): Promise<BisectState['culprit']> {
  const r = await runGit(repoPath, ['show', '--no-renames', '--name-only', `--format=%H${FS}%h${FS}%an${FS}%aI${FS}%s${FS}%B\x1e`, hash], { check: false });
  if (r.code !== 0) return null;
  const at = r.stdout.indexOf('\x1e');
  if (at < 0) return null;
  const [h = '', short = '', author = '', date = '', subject = '', ...body] = r.stdout.slice(0, at).split(FS);
  const files = r.stdout.slice(at + 1).split('\n').map((l) => l.trim()).filter(Boolean);
  return { hash: h, short, author, date, subject, message: body.join(FS).trim(), files };
}

/** As palavras de uma linha do log, com as aspas simples do Git (`'a b'`, `'\''`). */
export function splitBisectArgs(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let quoted = false;
  let has = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i]!;
    if (quoted) {
      if (c === "'") quoted = false;
      else cur += c;
    } else if (c === "'") {
      quoted = true;
      has = true;
    } else if (c === '\\' && i + 1 < line.length) {
      cur += line[++i];
      has = true;
    } else if (c === ' ' || c === '\t') {
      if (has || cur) out.push(cur);
      cur = '';
      has = false;
    } else {
      cur += c;
    }
  }
  if (has || cur) out.push(cur);
  return out;
}

const sq = (s: string): string => `'${s.replace(/'/g, `'\\''`)}'`;

/**
 * O log sem a última marca, pronto para o `git bisect replay`: as revisões do `start` viram os hashes dos comentários que o Git escreve antes dele
 * (o `replay` resolveria `HEAD` agora, no meio da bissecção). `null`: não há marca para desfazer, ou o log não tem a forma esperada.
 */
export function logWithoutLastMark(log: string, terms: { bad: string; good: string }): string | null {
  const lines = log.replace(/\r/g, '').split('\n');
  const startAt = lines.findIndex((l) => l.startsWith('git bisect start'));
  if (startAt < 0) return null;
  const isMark = (l: string) => new RegExp(`^git bisect (${[terms.bad, terms.good, 'skip', 'bad', 'good', 'new', 'old'].map((t) => t.replace(/[^\w-]/g, '')).join('|')})\\b`).test(l);
  let last = -1;
  for (let i = lines.length - 1; i > startAt; i--)
    if (isMark(lines[i]!)) {
      last = i;
      break;
    }
  if (last < 0) return null;
  // as revisões iniciais, na ordem: o ruim (se houver) e os bons, dos comentários "# bad: [hash]" / "# good: [hash]" antes do start
  const initial: string[] = [];
  for (let i = 0; i < startAt; i++) {
    const m = /^# [\w-]+: \[([0-9a-f]{40,64})\]/.exec(lines[i]!);
    if (m) initial.push(m[1]!);
  }
  const args = splitBisectArgs(lines[startAt]!).slice(3);
  const dash = args.indexOf('--');
  const revs = (dash < 0 ? args : args.slice(0, dash)).filter((a) => !a.startsWith('--'));
  if (revs.length !== initial.length) return null;
  let k = 0;
  const fixed = args.map((a, i) => ((dash < 0 || i < dash) && !a.startsWith('--') ? initial[k++]! : a));
  const start = `git bisect start ${fixed.map(sq).join(' ')}`;
  const keep = lines.filter((l, i) => i !== last && !l.startsWith('#') && l.trim() !== '' && i !== startAt);
  const marks = keep.filter((l) => l.startsWith('git bisect '));
  return [start, ...marks].join('\n') + '\n';
}

// --- execução automática (uma por repositório) -----------------------------------------------------------------------------------------------------------------------
interface Runner {
  state: BisectRunState;
  child: ChildProcess | null;
  stop: boolean;
}
const runners = new Map<string, Runner>();
/** A mesma pasta por qualquer caminho (o curto 8.3 do Windows, o longo, com barra no fim): a execução é achada por qualquer um deles. */
const runKey = (repoPath: string): string => canonicalPath(repoPath).toLowerCase();

function snapshot(repoPath: string): BisectRunState | null {
  const r = runners.get(runKey(repoPath));
  return r ? { ...r.state, steps: [...r.state.steps] } : null;
}

export async function getBisectState(repoPath: string): Promise<BisectState> {
  const empty: BisectState = {
    active: false, original: '', terms: { bad: 'bad', good: 'good' }, bad: null, good: [], skipped: [], current: null, remaining: 0, steps: 0,
    culprit: null, ambiguous: [], stashed: false, log: '', undoable: 0, run: snapshot(repoPath),
  };
  // os arquivos da bissecção num processo só; o log é o próprio BISECT_LOG (o que `git bisect log` imprime)
  const files = await gitFiles(repoPath, ['BISECT_START', 'BISECT_TERMS', 'BISECT_NAMES', 'BISECT_FIRST_PARENT', 'BISECT_LOG', MARKER]);
  const [start, termsText, namesText, firstParent, logText, markerText] = await Promise.all(files.map(readText));
  if (start === null || start === undefined) return empty;
  const [refs, headInfo] = await Promise.all([
    runGit(repoPath, ['for-each-ref', '--format=%(objectname) %(refname)', 'refs/bisect/'], { check: false }),
    commitsInfo(repoPath, ['HEAD']),
  ]);
  const marker = parseMarker(markerText ?? null);
  const [badTerm = 'bad', goodTerm = 'good'] = (termsText ?? '').split('\n').map((s) => s.trim()).filter(Boolean);
  let bad: string | null = null;
  const good: string[] = [];
  const skipped: string[] = [];
  for (const l of refs.stdout.split('\n')) {
    const [sha = '', ref = ''] = l.trim().split(' ');
    if (!sha) continue;
    if (ref === `refs/bisect/${badTerm}`) bad = sha;
    else if (ref.startsWith(`refs/bisect/${goodTerm}-`)) good.push(sha);
    else if (ref.startsWith('refs/bisect/skip-')) skipped.push(sha);
  }
  const log = (logText ?? '').replace(/\r\n/g, '\n');
  const st: BisectState = {
    ...empty,
    active: true,
    original: start.trim(),
    terms: { bad: badTerm, good: goodTerm },
    bad,
    good,
    skipped,
    stashed: !!marker?.stash,
    log,
    undoable: logWithoutLastMark(log, { bad: badTerm, good: goodTerm }) !== null ? countMarks(log) : 0,
  };
  st.current = headInfo[0] ?? null;
  if (bad && good.length) {
    const names = splitBisectArgs((namesText ?? '').trim());
    const args = ['rev-list', ...(firstParent !== null ? ['--first-parent'] : []), bad, '--not', ...good, ...(names.length ? ['--', ...names] : [])];
    const cands = (await runGit(repoPath, args, { check: false })).stdout.split('\n').filter(Boolean);
    if (!cands.includes(bad)) cands.unshift(bad); // com caminhos, o ruim pode não tocar neles; continua sendo candidato
    const skip = new Set(skipped);
    const left = cands.filter((c) => !skip.has(c));
    st.remaining = left.length;
    st.steps = left.length > 1 ? Math.ceil(Math.log2(left.length)) : 0;
    if (left.length === 1 && left[0] === bad) {
      if (cands.length === 1) {
        st.culprit = await culpritInfo(repoPath, bad);
      } else st.ambiguous = await commitsInfo(repoPath, cands);
    }
  }
  return st;
}

function countMarks(log: string): number {
  const lines = log.split('\n');
  const at = lines.findIndex((l) => l.startsWith('git bisect start'));
  return at < 0 ? 0 : lines.slice(at + 1).filter((l) => l.startsWith('git bisect ')).length;
}

/** Revisão vinda da tela, já como hash de commit (nada que comece com "-" vira opção do Git). */
async function commitOf(repoPath: string, rev: string): Promise<string> {
  const r = String(rev ?? '').trim();
  if (!r || r.startsWith('-') || /[\s\0]/.test(r)) throw new Error(tm('bisect.badRev', { rev: r }));
  const v = await runGit(repoPath, ['rev-parse', '--verify', '-q', `${r}^{commit}`], { check: false });
  if (v.code !== 0) throw new Error(tm('bisect.badRev', { rev: r }));
  return v.stdout.trim();
}

const lastLines = (s: string): string =>
  s
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(-3)
    .join('\n');

export async function startBisect(repoPath: string, input: BisectStartInput): Promise<BisectState> {
  if ((await getBisectState(repoPath)).active) throw new Error(tm('bisect.already'));
  const op = await operationInProgress(repoPath);
  if (op) throw new Error(tm('bisect.otherOp', { op }));
  const goods = (Array.isArray(input?.good) ? input.good : []).filter((g) => String(g ?? '').trim());
  if (!goods.length) throw new Error(tm('bisect.needGood'));
  const bad = await commitOf(repoPath, input.bad || 'HEAD');
  const goodShas = [];
  for (const g of goods) {
    // "há N dias": o último commit da linha do ruim antes daquela data
    const days = /^before:(\d{1,5})$/.exec(String(g).trim());
    if (days) {
      // a data exata em segundos (o "N.days.ago" do Git, com N grande, cai antes de 1970 e deixa de filtrar)
      const until = Math.floor(Date.now() / 1000) - Number(days[1]) * 86_400;
      const r = until > 0 ? await runGit(repoPath, ['rev-list', '-1', `--before=${until}`, bad], { check: false }) : null;
      const sha = r?.stdout.trim() ?? '';
      if (!sha) throw new Error(tm('bisect.noneBefore', { n: Number(days[1]) }));
      goodShas.push(sha);
    } else goodShas.push(await commitOf(repoPath, g));
  }
  if (goodShas.includes(bad)) throw new Error(tm('bisect.sameRev'));
  const dirty = (await runGit(repoPath, ['status', '--porcelain', '--untracked-files=no'])).stdout.trim() !== '';
  let stash: string | null = null;
  if (dirty) {
    if (input.stash !== true) throw new Error(tm('bisect.dirty'));
    await runGit(repoPath, ['stash', 'push', '-m', tm('bisect.stashMessage')]);
    stash = (await runGit(repoPath, ['rev-parse', 'refs/stash'])).stdout.trim();
  }
  const r = await runGit(repoPath, ['bisect', 'start', bad, ...goodShas], { check: false });
  if (r.code !== 0) {
    if (stash) await popStash(repoPath, stash);
    throw new Error(lastLines(r.stderr || r.stdout) || tm('bisect.startFailed'));
  }
  if (stash) await writeFile(await gitFile(repoPath, MARKER), JSON.stringify({ stash }), 'utf8');
  return getBisectState(repoPath);
}

export async function markBisect(repoPath: string, verdict: 'good' | 'bad' | 'skip'): Promise<BisectState> {
  const st = await getBisectState(repoPath);
  if (!st.active) throw new Error(tm('bisect.notActive'));
  if (st.run?.running) throw new Error(tm('bisect.running'));
  const word = verdict === 'good' ? st.terms.good : verdict === 'bad' ? st.terms.bad : verdict === 'skip' ? 'skip' : null;
  if (!word) throw new Error(tm('bisect.badVerdict'));
  const r = await runGit(repoPath, ['bisect', word], { check: false });
  const after = await getBisectState(repoPath);
  // só sobrando pulados o Git sai com erro, mas é um resultado (a lista ambígua), não uma falha
  if (r.code !== 0 && !after.culprit && !after.ambiguous.length) throw new Error(lastLines(r.stderr || r.stdout) || tm('bisect.markFailed'));
  return after;
}

export async function undoBisect(repoPath: string): Promise<BisectState> {
  const st = await getBisectState(repoPath);
  if (!st.active) throw new Error(tm('bisect.notActive'));
  if (st.run?.running) throw new Error(tm('bisect.running'));
  const replay = logWithoutLastMark(st.log, st.terms);
  if (!replay) throw new Error(tm('bisect.nothingToUndo'));
  const startFile = await gitFile(repoPath, 'BISECT_START');
  const original = await readText(startFile);
  const dir = await mkdtemp(join(tmpdir(), 'gitnexus-bisect-'));
  try {
    const file = join(dir, 'log');
    await writeFile(file, replay, 'utf8');
    // no WSL o git roda dentro da distro: o arquivo vai pela entrada padrão
    const wsl = parseWslPath(repoPath);
    const r = wsl
      ? await runGit(repoPath, ['bisect', 'replay', '/dev/stdin'], { check: false, stdin: replay })
      : await runGit(repoPath, ['bisect', 'replay', file], { check: false });
    // o replay grava como origem o HEAD de agora (um commit do meio da bissecção): volta a origem de verdade
    if (original !== null) await writeFile(startFile, original, 'utf8');
    if (r.code !== 0) throw new Error(lastLines(r.stderr || r.stdout) || tm('bisect.undoFailed'));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
  return getBisectState(repoPath);
}

/** Devolve o stash do app (achado pelo hash, onde quer que esteja na lista). Aviso em texto quando não voltou limpo. */
async function popStash(repoPath: string, sha: string): Promise<string | null> {
  const list = await runGit(repoPath, ['stash', 'list', '--format=%H'], { check: false });
  const i = list.stdout.split('\n').map((s) => s.trim()).indexOf(sha);
  if (i < 0) return tm('bisect.stashGone');
  const r = await runGit(repoPath, ['stash', 'pop', '--index', `stash@{${i}}`], { check: false });
  if (r.code === 0) return null;
  const plain = await runGit(repoPath, ['stash', 'pop', `stash@{${i}}`], { check: false });
  return plain.code === 0 ? null : tm('bisect.stashConflict');
}

export async function resetBisect(repoPath: string): Promise<{ warning: string | null }> {
  await stopBisectRun(repoPath);
  const marker = await readMarker(repoPath);
  const r = await runGit(repoPath, ['bisect', 'reset'], { check: false });
  if (r.code !== 0) throw new Error(lastLines(r.stderr || r.stdout) || tm('bisect.resetFailed'));
  let warning: string | null = null;
  if (marker?.stash) warning = await popStash(repoPath, marker.stash);
  await rm(await gitFile(repoPath, MARKER), { force: true });
  runners.delete(runKey(repoPath));
  return { warning };
}

// --- bissecção automática ------------------------------------------------------------------------------------------------------------------------------------------------

function killTree(child: ChildProcess): void {
  if (!child.pid) return;
  if (process.platform === 'win32') spawn('taskkill', ['/pid', String(child.pid), '/t', '/f'], { windowsHide: true, stdio: 'ignore' }).on('error', () => child.kill());
  else {
    try {
      process.kill(-child.pid, 'SIGKILL');
    } catch {
      child.kill('SIGKILL');
    }
  }
}

/** Roda o comando da pessoa (no shell do sistema; no WSL, no `sh` da distro) na pasta do repositório, com limite de tempo. */
function runStep(repoPath: string, run: Runner, command: string, timeoutMs: number): Promise<{ code: number; timedOut: boolean; error?: string }> {
  return new Promise((done) => {
    const wsl = process.platform === 'win32' ? parseWslPath(repoPath) : null;
    const child = wsl
      ? spawn('wsl.exe', ['-d', wsl.distro, '--cd', wsl.linuxPath, '--exec', 'sh', '-c', command], { windowsHide: true })
      : spawn(command, { cwd: repoPath, shell: true, windowsHide: true, detached: process.platform !== 'win32', env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } });
    run.child = child;
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      killTree(child);
    }, timeoutMs);
    const add = (d: Buffer) => {
      const s = run.state;
      s.output = redactSecrets(s.output + d.toString('utf8').replace(/\r\n?/g, '\n'));
      if (s.output.length > MAX_RUN_OUTPUT) s.output = '…\n' + s.output.slice(-MAX_RUN_OUTPUT);
    };
    child.stdout?.on('data', add);
    child.stderr?.on('data', add);
    child.stdin?.end();
    child.on('error', (e) => {
      clearTimeout(timer);
      run.child = null;
      done({ code: -1, timedOut, error: e.message });
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      run.child = null;
      done({ code: code ?? -1, timedOut });
    });
  });
}

/** O que o código de saída quer dizer (igual ao `git bisect run`). */
export function bisectVerdict(code: number): 'good' | 'bad' | 'skip' | 'stop' {
  if (code === 0) return 'good';
  if (code === 125) return 'skip';
  if (code >= 1 && code < 128) return 'bad';
  return 'stop';
}

async function loop(repoPath: string, run: Runner): Promise<void> {
  const s = run.state;
  try {
    for (;;) {
      if (run.stop) {
        s.stopped = 'user';
        break;
      }
      const st = await getBisectState(repoPath);
      if (!st.active || st.culprit || st.ambiguous.length || !st.current) break;
      s.output += `${s.output ? '\n' : ''}$ ${s.command}    # ${st.current.short} ${st.current.subject}\n`;
      const t0 = Date.now();
      const r = await runStep(repoPath, run, s.command, s.timeout * 1000);
      const ms = Date.now() - t0;
      if (run.stop) {
        s.steps.push({ hash: st.current.hash, code: r.code, verdict: 'stop', ms });
        s.stopped = 'user';
        break;
      }
      if (r.timedOut) {
        s.steps.push({ hash: st.current.hash, code: r.code, verdict: 'stop', ms });
        s.stopped = 'timeout';
        break;
      }
      if (r.error) {
        s.steps.push({ hash: st.current.hash, code: r.code, verdict: 'stop', ms });
        s.stopped = 'error';
        s.error = r.error;
        break;
      }
      const verdict = bisectVerdict(r.code);
      s.steps.push({ hash: st.current.hash, code: r.code, verdict, ms });
      if (verdict === 'stop') {
        s.stopped = 'code';
        break;
      }
      const word = verdict === 'good' ? st.terms.good : verdict === 'bad' ? st.terms.bad : 'skip';
      const m = await runGit(repoPath, ['bisect', word], { check: false });
      if (m.code !== 0) {
        const after = await getBisectState(repoPath);
        if (after.culprit || after.ambiguous.length) break; // terminou com só pulados sobrando: é o resultado
        s.stopped = 'error';
        s.error = lastLines(m.stderr || m.stdout);
        break;
      }
    }
  } catch (e) {
    s.stopped = 'error';
    s.error = e instanceof Error ? e.message : String(e);
  } finally {
    s.running = false;
    run.child = null;
  }
}

export async function startBisectRun(repoPath: string, command: string, timeoutSec: number): Promise<void> {
  const cmd = String(command ?? '').trim();
  if (!cmd) throw new Error(tm('bisect.needCommand'));
  if (cmd.length > 2000 || /[\r\n\0]/.test(cmd)) throw new Error(tm('bisect.badCommand'));
  const st = await getBisectState(repoPath);
  if (!st.active) throw new Error(tm('bisect.notActive'));
  if (st.run?.running) throw new Error(tm('bisect.running'));
  if (st.culprit || st.ambiguous.length) throw new Error(tm('bisect.finished'));
  const t = Number(timeoutSec);
  const timeout = Number.isFinite(t) ? Math.min(3600, Math.max(5, Math.round(t))) : 300;
  const run: Runner = { state: { running: true, command: cmd, timeout, output: '', steps: [] }, child: null, stop: false };
  runners.set(runKey(repoPath), run);
  void loop(repoPath, run);
}

export async function stopBisectRun(repoPath: string): Promise<void> {
  const run = runners.get(runKey(repoPath));
  if (!run?.state.running) return;
  run.stop = true;
  if (run.child) killTree(run.child);
}

/** Espera a bissecção automática terminar (testes). */
export async function waitBisectRun(repoPath: string, timeoutMs = 120_000): Promise<BisectRunState | null> {
  const t0 = Date.now();
  while (runners.get(runKey(repoPath))?.state.running && Date.now() - t0 < timeoutMs) await new Promise((r) => setTimeout(r, 50));
  return snapshot(repoPath);
}
