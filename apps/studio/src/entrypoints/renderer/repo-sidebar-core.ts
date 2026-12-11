// Barra lateral do repositório (#411): as listas (Locais, Remotas, Pull requests, Tags, Stashes e Worktrees), o filtro e o que fica lembrado.
// Sem Vue: só monta as seções a partir do que o worker devolve, para a tela e o teste usarem a mesma conta.
import type { BranchList, ChangeRequest, StashEntry, TagInfo, WorktreeInfo } from '@git-nexus/git-core/pure';

export type SidebarSectionId = 'local' | 'remote' | 'prs' | 'tags' | 'stashes' | 'worktrees';
export const SIDEBAR_SECTIONS: SidebarSectionId[] = ['local', 'remote', 'prs', 'tags', 'stashes', 'worktrees'];

export interface SidebarRow {
  /** Único na barra inteira: `<seção>:<chave>`. */
  key: string;
  section: SidebarSectionId;
  label: string;
  /** Texto curto à direita (↑2 ↓1, "atual", a data). */
  hint?: string;
  current?: boolean;
  /** Para as ações: o nome da branch, a tag, o ref do stash, o número do PR ou a pasta do worktree. */
  ref: string;
}

export interface SidebarSection {
  id: SidebarSectionId;
  /** Quantos há (sem o filtro). */
  total: number;
  /** Os que passam no filtro, já cortados pelo limite. */
  rows: SidebarRow[];
  /** Quantos passam no filtro mas ficaram de fora pelo limite ("Mostrar mais N"). */
  hidden: number;
}

export interface SidebarInput {
  branches: BranchList | null;
  /** `null`: o servidor não é conhecido ou não há conta (a seção não aparece). */
  prs: ChangeRequest[] | null;
  tags: TagInfo[];
  stashes: StashEntry[];
  /** Os outros worktrees (o atual não entra). */
  worktrees: WorktreeInfo[];
}

/** Quantas linhas cada seção mostra antes de "Mostrar mais". */
export const SECTION_LIMIT = 30;

const syncHint = (ahead: number, behind: number, gone: boolean): string | undefined =>
  gone ? '!' : [ahead > 0 ? `↑${ahead}` : '', behind > 0 ? `↓${behind}` : ''].filter(Boolean).join(' ') || undefined;

/** O nome da pasta, sem o caminho (o worktree aparece pelo nome da pasta, como no protótipo). */
export function folderName(path: string): string {
  // sem regex com âncora no fim (seria polinomial com muitas barras): corta as barras do fim num laço
  let end = path.length;
  while (end > 0 && (path[end - 1] === '/' || path[end - 1] === '\\')) end--;
  const s = path.slice(0, end);
  return s.slice(Math.max(s.lastIndexOf('/'), s.lastIndexOf('\\')) + 1) || path;
}

/** Todas as linhas, sem filtro nem limite, na ordem da tela. */
export function sidebarRows(input: SidebarInput): Record<SidebarSectionId, SidebarRow[]> {
  const b = input.branches;
  return {
    // a atual primeiro; o resto na ordem do worker (alfabética)
    local: (b?.locals ?? [])
      .slice()
      .sort((x, y) => Number(y.current) - Number(x.current))
      .map((x) => ({ key: `local:${x.name}`, section: 'local', label: x.name, hint: syncHint(x.ahead, x.behind, x.gone), current: x.current, ref: x.name })),
    remote: (b?.remotes ?? []).map((x) => ({ key: `remote:${x.name}`, section: 'remote', label: x.name, ref: x.name })),
    prs: (input.prs ?? []).map((p) => ({ key: `prs:${p.number}`, section: 'prs', label: `#${p.number} ${p.title}`, hint: p.draft ? 'draft' : undefined, ref: String(p.number) })),
    // as mais novas primeiro
    tags: input.tags
      .slice()
      .sort((x, y) => y.date - x.date || x.name.localeCompare(y.name))
      .map((x) => ({ key: `tags:${x.name}`, section: 'tags', label: x.name, ref: x.hash })),
    stashes: input.stashes.map((s) => ({ key: `stashes:${s.ref}`, section: 'stashes', label: s.message, hint: s.branch || undefined, ref: s.ref })),
    worktrees: input.worktrees.map((w) => ({ key: `worktrees:${w.path}`, section: 'worktrees', label: folderName(w.path), hint: w.branch ?? undefined, ref: w.path })),
  };
}

/**
 * As seções da barra: o filtro (sem diferenciar maiúscula, no nome e na dica) vale em todas; `more` são as seções abertas por inteiro.
 * A seção de pull requests só existe com conta (`prs` não nulo); as outras aparecem mesmo vazias, com a contagem 0.
 */
export function sidebarSections(input: SidebarInput, query: string, more: ReadonlySet<SidebarSectionId> = new Set()): SidebarSection[] {
  const all = sidebarRows(input);
  const q = query.trim().toLowerCase();
  const hit = (r: SidebarRow) => !q || r.label.toLowerCase().includes(q) || !!r.hint?.toLowerCase().includes(q);
  return SIDEBAR_SECTIONS.filter((id) => id !== 'prs' || input.prs !== null).map((id) => {
    const found = all[id].filter(hit);
    // com filtro, mostra tudo o que achou: quem procura quer ver o resultado inteiro
    const cut = q || more.has(id) ? found : found.slice(0, SECTION_LIMIT);
    return { id, total: all[id].length, rows: cut, hidden: found.length - cut.length };
  });
}

// ---------------------------------------------------------------- preferências (localStorage)

export interface SidebarPrefs {
  /** Largura em px (aberta). */
  width: number;
  /** Só os ícones. */
  collapsed: boolean;
  /** Seções fechadas (só o título). */
  closed: SidebarSectionId[];
}
export const SIDEBAR_MIN = 180;
export const SIDEBAR_MAX = 420;
export const DEFAULT_SIDEBAR: SidebarPrefs = { width: 232, collapsed: false, closed: [] };

/** Abaixo desta largura da área do repositório (a janela de ~1236 px), a barra fica só com os ícones: o conteúdo precisa do espaço. A preferência guardada não muda. */
export const RAIL_BELOW = 1180;
/** Abaixo desta (a janela de ~956 px), nem os ícones: o espaço é todo do conteúdo, e as branches continuam no seletor do cabeçalho. */
export const HIDE_BELOW = 900;

export const clampWidth = (w: number): number => Math.round(Math.min(SIDEBAR_MAX, Math.max(SIDEBAR_MIN, w)));

/** Lê o que foi guardado, campo a campo: valor estranho volta ao padrão. */
export function parseSidebarPrefs(raw: string | null): SidebarPrefs {
  let o: Record<string, unknown> = {};
  try {
    const v: unknown = raw ? JSON.parse(raw) : {};
    if (v && typeof v === 'object' && !Array.isArray(v)) o = v as Record<string, unknown>;
  } catch {
    /* estragado: padrão */
  }
  const width = typeof o.width === 'number' && Number.isFinite(o.width) ? clampWidth(o.width) : DEFAULT_SIDEBAR.width;
  const collapsed = o.collapsed === true;
  const closed = Array.isArray(o.closed) ? SIDEBAR_SECTIONS.filter((id) => (o.closed as unknown[]).includes(id)) : [];
  return { width, collapsed, closed };
}
