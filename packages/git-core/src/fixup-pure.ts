// Commits "fixup!" (issue #300), a parte pura: reconhecer o prefixo, montar a mensagem e prever a ordem que o `git rebase -i --autosquash` vai usar.
// A execução é sempre do próprio Git (fixup.ts); esta simulação serve à prévia e é conferida contra o todo do Git nos testes.
import type { FixupKind } from './types/ipc.js';

export const FIXUP_PREFIXES: Readonly<Record<FixupKind, string>> = { fixup: 'fixup! ', squash: 'squash! ', amend: 'amend! ' };
const KINDS = Object.keys(FIXUP_PREFIXES) as FixupKind[];

/** Tira UM prefixo (`fixup! `, `squash! `, `amend! `) do começo do assunto. */
function skipOne(subject: string): { kind: FixupKind; rest: string } | null {
  for (const kind of KINDS) if (subject.startsWith(FIXUP_PREFIXES[kind])) return { kind, rest: subject.slice(FIXUP_PREFIXES[kind].length) };
  return null;
}

/**
 * `fixup! fixup! assunto` → `{ kind: 'fixup', target: 'assunto' }` (o Git tira todos os prefixos e usa o tipo do primeiro). `null` se não for fixup.
 */
export function parseFixupSubject(subject: string): { kind: FixupKind; target: string } | null {
  const first = skipOne(subject);
  if (!first) return null;
  let rest = first.rest;
  for (let next = skipOne(rest); next; next = skipOne(rest)) rest = next.rest;
  return rest.trim() ? { kind: first.kind, target: rest } : null;
}

export const isFixupSubject = (subject: string): boolean => parseFixupSubject(subject) !== null;

/**
 * A mensagem do commit, como o `git commit --fixup` faria:
 *  - fixup: `fixup! <assunto do alvo>`;
 *  - squash: `squash! <assunto>` e, se houver, o texto a acrescentar à mensagem;
 *  - amend: `amend! <assunto>` e a NOVA mensagem inteira do alvo (o `--fixup=amend:`/`reword:` do Git ≥ 2.32).
 */
export function buildFixupMessage(kind: FixupKind, targetSubject: string, body?: string): string {
  const head = FIXUP_PREFIXES[kind] + targetSubject.trim();
  const text = body?.replace(/\r\n/g, '\n').trim() ?? '';
  return text && kind !== 'fixup' ? `${head}\n\n${text}\n` : `${head}\n`;
}

export interface AutosquashCommit {
  hash: string;
  subject: string;
  /** Corpo da mensagem (sem o assunto): a nova mensagem de um `amend!`. */
  body?: string;
}
export interface AutosquashPreviewItem {
  hash: string;
  subject: string;
  /** Os commits que entram neste, na ordem em que o Git os aplica. */
  folded: Array<{ hash: string; subject: string; kind: FixupKind }>;
  /** A mensagem que fica (o último `amend!` troca a do alvo). */
  newMessage?: string;
}

/**
 * Prevê o todo do `--autosquash` (como `todo_list_rearrange_squash` do Git): para cada commit `fixup!`/`squash!`/`amend!`, o alvo é o commit ANTERIOR
 * cujo assunto é igual ao texto depois dos prefixos; senão, o commit cujo hash começa com esse texto; senão, o primeiro commit anterior cujo assunto começa
 * com ele. Se o alvo também é um fixup, vale o alvo dele. Os fixups entram depois do alvo, na ordem em que aparecem. Fixup sem alvo continua onde está.
 * `commits` vai do mais antigo para o mais novo.
 */
export function planAutosquash(commits: readonly AutosquashCommit[]): { items: AutosquashPreviewItem[]; orphans: AutosquashCommit[] } {
  const bySubject = new Map<string, number>();
  const rootOf: number[] = commits.map((_, i) => i);
  const folded = new Map<number, number[]>();
  const orphans: AutosquashCommit[] = [];
  commits.forEach((c, i) => {
    const fx = parseFixupSubject(c.subject);
    if (fx) {
      let target = bySubject.get(fx.target);
      if (target === undefined && /^[0-9a-f]{4,64}$/i.test(fx.target)) {
        const low = fx.target.toLowerCase();
        const hit = commits.findIndex((x, j) => j < i && x.hash.toLowerCase().startsWith(low));
        if (hit >= 0) target = hit;
      }
      if (target === undefined) {
        const hit = commits.findIndex((x, j) => j < i && x.subject.startsWith(fx.target));
        if (hit >= 0) target = hit;
      }
      if (target !== undefined && target < i) {
        const root = rootOf[target]!;
        rootOf[i] = root;
        folded.set(root, [...(folded.get(root) ?? []), i]);
      } else orphans.push(c);
    }
    if (!bySubject.has(c.subject)) bySubject.set(c.subject, i);
  });
  const items: AutosquashPreviewItem[] = [];
  commits.forEach((c, i) => {
    if (rootOf[i] !== i) return; // entrou em outro
    const parts = (folded.get(i) ?? []).map((j) => ({ hash: commits[j]!.hash, subject: commits[j]!.subject, kind: parseFixupSubject(commits[j]!.subject)!.kind }));
    const lastAmend = [...(folded.get(i) ?? [])].reverse().find((j) => parseFixupSubject(commits[j]!.subject)!.kind === 'amend');
    const newMessage = lastAmend !== undefined ? commits[lastAmend]!.body?.trim() || undefined : undefined;
    items.push({ hash: c.hash, subject: c.subject, folded: parts, ...(newMessage ? { newMessage } : {}) });
  });
  return { items, orphans };
}
