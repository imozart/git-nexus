import type { FileEntry } from '@git-nexus/git-core/pure';
import { t, type MessageKey } from './i18n';

export type CheckState = 'checked' | 'partial' | 'unchecked';
export type StatusLetter = 'M' | 'A' | 'D' | 'R' | 'C' | 'T' | '?';

export const isUntracked = (e: FileEntry) => e.x === '?';
/** Tem algo no índice (vai para o próximo commit). */
export const hasStaged = (e: FileEntry) => e.x !== ' ' && e.x !== '?';
const hasWorktree = (e: FileEntry) => e.y !== ' ' && e.y !== '?';

/** checked = tudo incluído no commit · partial = parte no stage, parte pendente · unchecked = pendente. */
export function checkState(e: FileEntry): CheckState {
  if (!hasStaged(e)) return 'unchecked';
  return hasWorktree(e) ? 'partial' : 'checked';
}

export function statusLetter(e: FileEntry): StatusLetter {
  if (isUntracked(e)) return '?';
  const c = hasWorktree(e) && !hasStaged(e) ? e.y : e.x !== ' ' ? e.x : e.y;
  return (['M', 'A', 'D', 'R', 'C', 'T'].includes(c) ? c : 'M') as StatusLetter;
}

const STATUS_KEY: Record<StatusLetter, MessageKey> = {
  M: 'status.M',
  A: 'status.A',
  D: 'status.D',
  R: 'status.R',
  C: 'status.C',
  T: 'status.T',
  '?': 'status.untracked',
};
/** Nome do status no idioma atual (lê o idioma reativo: serve em templates e computed). */
export const statusLabel = (l: StatusLetter): string => t(STATUS_KEY[l]);

export function splitPath(p: string): { name: string; dir: string } {
  const clean = p.replace(/\/$/, '');
  const i = clean.lastIndexOf('/');
  return { name: clean.slice(i + 1) + (p.endsWith('/') ? '/' : ''), dir: i === -1 ? '' : clean.slice(0, i) };
}

const byPath = (a: FileEntry, b: FileEntry) => a.path.localeCompare(b.path, undefined, { sensitivity: 'base' });

export type ChangeGroup = 'staged' | 'unstaged' | 'untracked';
export const CHANGE_GROUPS: ChangeGroup[] = ['staged', 'unstaged', 'untracked'];

/**
 * Os grupos da lista de alterações (#412), pelo que vai no próximo commit: **No commit** (tudo ou parte no stage; a parcial fica aqui, com a marca),
 * **Fora do commit** (o Git já acompanha, nada no stage) e **Novos** (o Git ainda não acompanha). Cada grupo em ordem de caminho.
 */
export function groupEntries(entries: FileEntry[]): Record<ChangeGroup, FileEntry[]> {
  const out: Record<ChangeGroup, FileEntry[]> = { staged: [], unstaged: [], untracked: [] };
  for (const e of entries) out[hasStaged(e) ? 'staged' : isUntracked(e) ? 'untracked' : 'unstaged'].push(e);
  for (const g of CHANGE_GROUPS) out[g].sort(byPath);
  return out;
}
