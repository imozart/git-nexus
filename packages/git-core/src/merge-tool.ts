// Mesclador externo: as quatro versões de um arquivo em conflito vão para uma pasta temporária, e o programa trabalha nessa CÓPIA. O repositório só muda quando a
// pessoa clica em "Usar o resultado" (`resolveConflictFile`). Não se espera o programa fechar: vários avisam que fecharam assim que abrem (instância única).
import { randomUUID } from 'node:crypto';
import { mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { hasConflictMarkers } from './conflict-markers.js';
import { getMergeConflicts } from './conflicts.js';
import { decodeText, detectEncodingOf } from './encoding.js';
import { resolveInsideRepo } from './paths.js';
import { runGit } from './runner.js';
import { tm } from './messages.js';
import type { MergeToolFiles, MergeToolResult } from './types/ipc.js';

const PREFIX = 'gitnexus-merge-';
/** Sobras de um app fechado no meio: só depois disto são apagadas (a pessoa pode estar com o mesclador aberto). */
const LEFTOVER_MS = 7 * 24 * 3600 * 1000;

interface Session {
  repoPath: string;
  filePath: string;
  /** O conflito de onde a cópia saiu: se o merge foi abortado e o arquivo conflitou de novo, o resultado velho não serve. */
  conflict: string;
  dir: string;
  merged: string;
  initial: Buffer;
}
const sessions = new Map<string, Session>();

/** `src/app.ts` vira `app.BASE.ts`: o programa mostra o nome e colore pela extensão. Só caracteres comuns (o nome vem do repositório). */
export function mergeFileName(filePath: string, part: string): string {
  const name = filePath.slice(filePath.lastIndexOf('/') + 1).replace(/[^\p{L}\p{N}._-]/gu, '_');
  const dot = name.lastIndexOf('.');
  const ext = dot > 0 ? name.slice(dot).slice(0, 16) : '';
  const stem = (dot > 0 ? name.slice(0, dot) : name).slice(0, 60);
  return `${stem || 'file'}.${part}${ext}`;
}

/** Os estágios do arquivo no índice: mudam quando o conflito é outro. */
const conflictOf = async (repoPath: string, filePath: string): Promise<string> => (await runGit(repoPath, ['ls-files', '--unmerged', '-z', '--', `:(literal)${filePath}`], { check: false })).stdout;

async function sweep(): Promise<void> {
  for (const name of await readdir(tmpdir()).catch(() => [] as string[])) {
    if (!name.startsWith(PREFIX)) continue;
    const p = join(tmpdir(), name);
    const s = await stat(p).catch(() => null);
    if (s?.isDirectory() && Date.now() - s.mtimeMs > LEFTOVER_MS) await rm(p, { recursive: true, force: true }).catch(() => undefined);
  }
}

/** Prepara a cópia. Só para conflito de texto (apagado, binário e afins se resolvem escolhendo um lado). */
export async function prepareMergeTool(repoPath: string, filePath: string): Promise<{ id: string; files: MergeToolFiles }> {
  const abs = resolveInsideRepo(repoPath, filePath);
  const conflict = await conflictOf(repoPath, filePath);
  const block = (await getMergeConflicts(repoPath)).find((b) => b.filePath === filePath);
  if (!block || (block.kind !== 'text' && block.kind !== 'both-added')) throw new Error(tm('mergeTool.notText'));
  const side = async (n: 1 | 2 | 3): Promise<Buffer> => (await runGit(repoPath, ['show', `:${n}:${filePath}`], { check: false })).bytes;
  const [base, ours, theirs, current] = await Promise.all([block.kind === 'both-added' ? Buffer.alloc(0) : side(1), side(2), side(3), readFile(abs).catch(() => null)]);
  await sweep();
  const dir = await mkdtemp(join(tmpdir(), PREFIX)); // só o dono lê (0700)
  try {
    const files: MergeToolFiles = {
      base: join(dir, mergeFileName(filePath, 'BASE')),
      local: join(dir, mergeFileName(filePath, 'LOCAL')),
      remote: join(dir, mergeFileName(filePath, 'REMOTE')),
      merged: join(dir, mergeFileName(filePath, 'RESULT')),
    };
    const initial = current ?? ours;
    await Promise.all([writeFile(files.base, base), writeFile(files.local, ours), writeFile(files.remote, theirs), writeFile(files.merged, initial)]);
    const id = randomUUID();
    sessions.set(id, { repoPath, filePath, conflict, dir, merged: files.merged, initial });
    return { id, files };
  } catch (e) {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
    throw e;
  }
}

/** O que o programa salvou até agora, ou `null` se a cópia não existe mais (o app foi reaberto) ou o conflito mudou. */
export async function readMergeTool(id: string): Promise<MergeToolResult | null> {
  const s = sessions.get(id);
  const bytes = s ? await readFile(s.merged).catch(() => null) : null;
  if (!s || !bytes || (await conflictOf(s.repoPath, s.filePath)) !== s.conflict) return null;
  // a codificação é a do que o programa salvou (ele pode ter trocado para UTF-8); `resolveConflictFile` regrava na do arquivo em conflito
  const { text } = decodeText(bytes, detectEncodingOf(bytes));
  return { text, changed: !bytes.equals(s.initial), unresolved: hasConflictMarkers(text) };
}

/** Apaga a cópia (usada ou descartada). */
export async function closeMergeTool(id: string): Promise<void> {
  const s = sessions.get(id);
  sessions.delete(id);
  if (s) await rm(s.dir, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 }).catch(() => undefined);
}
