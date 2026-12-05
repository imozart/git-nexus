// Previsão de conflito (#298), a parte pura: lê a saída do `git merge-tree --write-tree -z` e diz quais arquivos conflitam e de que tipo.
// Sem Git e sem disco: testável com texto.
import type { PreviewConflictFile, PreviewConflictKind } from './types/ipc.js';

/** Um arquivo em conflito na saída do merge-tree: um registro por estágio (1 = base, 2 = nosso, 3 = deles). */
interface StageEntry {
  mode: string;
  sha: string;
  stage: 1 | 2 | 3;
  path: string;
}

/** Uma mensagem do merge-tree: os caminhos envolvidos, o tipo ("CONFLICT (contents)", "Auto-merging") e o texto. */
export interface MergeTreeMessage {
  paths: string[];
  type: string;
  text: string;
}

export interface MergeTreeOutput {
  /** A árvore resultante (existe mesmo com conflito: os arquivos em conflito vão com os marcadores). */
  tree: string;
  entries: StageEntry[];
  messages: MergeTreeMessage[];
}

/**
 * Lê a saída do `git merge-tree --write-tree -z`. Formato (cada item termina em NUL):
 * - a árvore;
 * - os arquivos em conflito, "<modo> <sha> <estágio>\t<caminho>", e um item vazio que fecha a lista;
 * - as mensagens: "<n>", os n caminhos, o tipo e o texto.
 * Sem conflito, a saída é só a árvore.
 */
export function parseMergeTree(out: string): MergeTreeOutput {
  const tok = out.split('\0');
  const tree = (tok[0] ?? '').trim();
  const entries: StageEntry[] = [];
  let i = 1;
  for (; i < tok.length; i++) {
    const t = tok[i]!;
    if (t === '') {
      i++;
      break;
    }
    const m = /^(\d{6}) ([0-9a-f]{40,64}) ([123])\t([\s\S]+)$/.exec(t);
    if (m) entries.push({ mode: m[1]!, sha: m[2]!, stage: Number(m[3]) as 1 | 2 | 3, path: m[4]! });
  }
  const messages: MergeTreeMessage[] = [];
  while (i < tok.length) {
    const n = Number(tok[i]);
    if (!Number.isInteger(n) || n < 0 || i + n + 2 >= tok.length) break;
    const paths = tok.slice(i + 1, i + 1 + n);
    messages.push({ paths, type: tok[i + 1 + n]!, text: (tok[i + 2 + n] ?? '').trim() });
    i += n + 3;
  }
  return { tree, entries, messages };
}

/** O tipo do conflito pelo tipo da mensagem do Git ("CONFLICT (modify/delete)"). `null` quando a mensagem não é de conflito. */
export function kindFromMessage(type: string): PreviewConflictKind | null {
  if (!/^CONFLICT/.test(type)) return null;
  if (/\(contents?\)/.test(type)) return 'content';
  if (/binary/.test(type)) return 'binary';
  if (/submodule/.test(type)) return 'submodule';
  if (/add\/add/.test(type)) return 'both-added';
  if (/modify\/delete/.test(type)) return 'modify-delete';
  if (/rename/.test(type)) return 'rename';
  return 'other';
}

/**
 * A lista de arquivos em conflito, um por caminho, na ordem do Git. O tipo vem da mensagem de conflito do caminho; sem mensagem, dos
 * estágios (sem base: adicionado dos dois lados; falta um lado: alterado de um lado e apagado do outro; senão, conteúdo).
 * Com `-z`, o Git chama o "adicionado dos dois lados" de "CONFLICT (contents)": sem a versão da base, é adicionado dos dois lados.
 */
export function previewFiles(out: MergeTreeOutput): PreviewConflictFile[] {
  const byPath = new Map<string, PreviewConflictFile>();
  for (const e of out.entries) {
    const f = byPath.get(e.path) ?? { path: e.path, kind: 'content' };
    if (e.stage === 1) f.base = e.sha;
    else if (e.stage === 2) f.ours = e.sha;
    else f.theirs = e.sha;
    byPath.set(e.path, f);
  }
  const told = new Map<string, PreviewConflictKind>();
  for (const m of out.messages) {
    const k = kindFromMessage(m.type);
    if (k) for (const p of m.paths) if (!told.has(p)) told.set(p, k);
  }
  for (const f of byPath.values()) {
    const k = told.get(f.path) ?? (!f.base ? 'both-added' : !f.ours || !f.theirs ? 'modify-delete' : 'content');
    f.kind = k === 'content' && !f.base ? 'both-added' : k;
  }
  return [...byPath.values()];
}

/** O Git é antigo demais para a opção pedida (`--write-tree` chegou no 2.38, `--merge-base` no 2.40): o Git sai com 129 e mostra o uso. */
export function isOldGitError(code: number, stderr: string): boolean {
  return code === 129 || /unknown option|usage: git merge-tree/i.test(stderr);
}

/** O merge foi recusado porque os dois lados não têm história em comum. */
export const isUnrelatedError = (stderr: string): boolean => /unrelated histories/i.test(stderr);

/** No máximo tantos commits num cherry-pick previsto (a tela escolhe poucos; isto só barra pedido absurdo). */
export const MAX_PREVIEW_COMMITS = 500;

const rev = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 300 && !v.startsWith('-') && !/[\0\n]/.test(v);

/** Confere o pedido que veio da tela: só passa o que tem o formato certo. Uma revisão nunca começa com "-" (não vira opção do git). */
export function parsePreviewRequest(raw: unknown): import('./types/ipc.js').ConflictPreviewRequest | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (r.op === 'merge' && rev(r.target) && (r.ours === undefined || rev(r.ours))) return { op: 'merge', target: r.target, ...(r.ours ? { ours: r.ours as string } : {}) };
  if (r.op === 'rebase' && rev(r.onto)) return { op: 'rebase', onto: r.onto };
  if (r.op === 'cherry-pick' && Array.isArray(r.commits) && r.commits.length <= MAX_PREVIEW_COMMITS && r.commits.every(rev)) return { op: 'cherry-pick', commits: [...(r.commits as string[])] };
  return null;
}
