// Tela inicial (#286): ordenar e filtrar a lista de repositórios, e lembrar a escolha (sem Vue, para testar).
import type { HealthBrief, RepoFamilies, RepoGroups, RepoSummary, RepositoryMeta } from '@git-nexus/git-core/pure';

/** Estado de um repositório na lista: o resumo, ou o erro de quem não pôde ser lido, ou nada ainda (carregando). */
export type HomeSummary = RepoSummary | { error: string } | undefined;
export type HomeSummaries = Record<string, HomeSummary>;
/** A última medida da saúde de cada repositório (#310). Quem não está aqui nunca foi analisado, e a tela diz isso. */
export type HomeHealth = Record<string, HealthBrief>;

export type HomeSort = 'opened' | 'name' | 'branch' | 'changes' | 'behind' | 'activity' | 'size' | 'gain';
export type HomeDir = 'asc' | 'desc';
export type HomeDensity = 'comfortable' | 'compact' | 'table';
export type HomeFilter = 'pending' | 'behind' | 'no-upstream' | 'conflict' | 'optimize';

/** O que a lateral escolhe (#410): tudo, por grupo, só os favoritos, os abertos por último ou a saúde dos repositórios. */
export type HomeView = 'all' | 'groups' | 'favorites' | 'recent' | 'health';
export const HOME_VIEWS: HomeView[] = ['all', 'groups', 'favorites', 'recent', 'health'];
/** Quantos repositórios "Abertos recentemente" mostra. */
export const RECENT_MAX = 10;

export const HOME_SORTS: HomeSort[] = ['opened', 'name', 'branch', 'changes', 'behind', 'activity', 'size', 'gain'];
export const HOME_DENSITIES: HomeDensity[] = ['comfortable', 'compact', 'table'];
export const HOME_FILTERS: HomeFilter[] = ['pending', 'behind', 'no-upstream', 'conflict', 'optimize'];

/** A direção natural de cada ordenação: nomes de A a Z; o resto, o maior (ou mais recente) primeiro. */
export const defaultDir = (s: HomeSort): HomeDir => (s === 'name' || s === 'branch' ? 'asc' : 'desc');

const ok = (s: HomeSummary): s is RepoSummary => !!s && !('error' in s);
const isDirty = (s: RepoSummary) => s.staged + s.unstaged + s.conflicted > 0;
export const changesOf = (s: RepoSummary) => s.staged + s.unstaged + s.untracked;

/** Precisa de atenção: sem resumo ainda (ou com erro), alterações locais, commits para enviar/receber ou a branch remota apagada. */
export function needsAttention(s: HomeSummary): boolean {
  return !ok(s) || isDirty(s) || s.untracked > 0 || s.ahead > 0 || s.behind > 0 || s.gone;
}

/** O repositório passa neste filtro? Os filtros que dependem do resumo (todos menos "pendências") excluem quem ainda não o tem. */
export function matchesFilter(f: HomeFilter, s: HomeSummary, h?: HealthBrief): boolean {
  switch (f) {
    case 'pending':
      return needsAttention(s);
    case 'behind':
      return ok(s) && s.behind > 0;
    case 'no-upstream':
      return ok(s) && !s.upstream && !s.detached;
    case 'conflict':
      return ok(s) && s.conflicted > 0;
    case 'optimize':
      return !!h?.reasons.length;
  }
}

/** O texto da busca acha o repositório pelo nome, pelo caminho ou pela branch atual. */
function matchesQuery(r: RepositoryMeta, s: HomeSummary, q: string): boolean {
  return !q || r.name.toLowerCase().includes(q) || r.path.toLowerCase().includes(q) || (ok(s) && s.branch.toLowerCase().includes(q));
}

/** Busca por nome, caminho ou branch, mais os filtros ligados (todos precisam valer: "atrás do remoto" E "com conflito"). */
export function filterRepos(repos: RepositoryMeta[], sums: HomeSummaries, filters: readonly HomeFilter[], query: string, health: HomeHealth = {}): RepositoryMeta[] {
  const q = query.trim().toLowerCase();
  return repos.filter((r) => matchesQuery(r, sums[r.id], q) && filters.every((f) => matchesFilter(f, sums[r.id], health[r.id])));
}

/** Quantos repositórios cada filtro mostraria sozinho (com a busca valendo): é a contagem do chip (#410). */
export function filterCounts(repos: readonly RepositoryMeta[], sums: HomeSummaries, query: string, health: HomeHealth = {}): Record<HomeFilter, number> {
  const q = query.trim().toLowerCase();
  const out = Object.fromEntries(HOME_FILTERS.map((f) => [f, 0])) as Record<HomeFilter, number>;
  for (const r of repos) {
    if (!matchesQuery(r, sums[r.id], q)) continue;
    for (const f of HOME_FILTERS) if (matchesFilter(f, sums[r.id], health[r.id])) out[f]++;
  }
  return out;
}

/** O texto do campo de busca é um caminho (C:\…, \\servidor\…, /…, ~/…): a tela oferece "Adicionar" em vez de só filtrar. */
export const looksLikePath = (q: string): boolean => /^(?:[a-z]:[\\/]|\\\\|\/|~[\\/])/i.test(q.trim());

/** Dá para atualizar sem risco: tem upstream, está atrás e não à frente, sem HEAD solto e com a árvore limpa (o mesmo de "Atualizar seguros"). */
export function safeToPull(s: HomeSummary): boolean {
  return ok(s) && !!s.upstream && !s.detached && s.behind > 0 && s.ahead === 0 && !isDirty(s);
}

/** Quando o repositório teve atividade: a data do último commit (0 se ainda não se sabe). */
const activityOf = (s: HomeSummary): number => (ok(s) ? (s.lastCommit?.date ?? 0) : 0);

/** Worktrees do mesmo repositório dividem o `.git`: vale a medida mais nova entre eles. */
export function familyHealth(health: HomeHealth, families: RepoFamilies): HomeHealth {
  const newest = new Map<string, HealthBrief>();
  for (const [id, h] of Object.entries(health)) {
    const key = families[id]?.key;
    if (key && h.at > (newest.get(key)?.at ?? -1)) newest.set(key, h);
  }
  const out = { ...health };
  for (const [id, f] of Object.entries(families)) {
    const h = newest.get(f.key);
    if (h) out[id] = h;
  }
  return out;
}
/** Quanto há para ganhar: quem o app recomenda otimizar vem antes; entre eles, quem tem mais objetos soltos (em bytes). */
const gainOf = (h: HealthBrief): number => (h.reasons.length ? 2 ** 50 : 0) + h.looseBytes;

/**
 * Ordena sem alterar a lista recebida. O que ainda não tem dado (resumo carregando ou com erro) vai sempre para o fim, em qualquer direção,
 * para a lista não "pular" enquanto os resumos chegam em lotes; empate desempata pelo nome, para a ordem ser estável.
 */
export function sortRepos(repos: RepositoryMeta[], sums: HomeSummaries, sort: HomeSort, dir: HomeDir, health: HomeHealth = {}): RepositoryMeta[] {
  const sign = dir === 'asc' ? 1 : -1;
  const byName = (a: RepositoryMeta, b: RepositoryMeta) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }) || a.path.localeCompare(b.path);
  const num = (r: RepositoryMeta): number | null => {
    const s = sums[r.id];
    const h = health[r.id];
    switch (sort) {
      case 'size':
        return h ? h.gitBytes : null;
      case 'gain':
        return h ? gainOf(h) : null;
      case 'opened':
        return r.lastOpenedAt;
      case 'changes':
        return ok(s) ? changesOf(s) : null;
      case 'behind':
        return ok(s) ? s.behind : null;
      case 'activity':
        return ok(s) && s.lastCommit ? s.lastCommit.date : null;
      default:
        return 0;
    }
  };
  const text = (r: RepositoryMeta): string | null => {
    if (sort === 'name') return r.name;
    const s = sums[r.id];
    return ok(s) ? s.branch.toLowerCase() : null;
  };
  return [...repos].sort((a, b) => {
    if (sort === 'name' || sort === 'branch') {
      const x = text(a);
      const y = text(b);
      if (x === null || y === null) return x === y ? byName(a, b) : x === null ? 1 : -1;
      return sign * x.localeCompare(y, undefined, { sensitivity: 'base' }) || byName(a, b);
    }
    const x = num(a);
    const y = num(b);
    if (x === null || y === null) return x === y ? byName(a, b) : x === null ? 1 : -1;
    return sign * (x - y) || byName(a, b);
  });
}

/** Ao clicar no cabeçalho de uma coluna: a mesma coluna inverte a direção; outra coluna começa na direção natural dela. */
export function nextSort(cur: { sort: HomeSort; dir: HomeDir }, clicked: HomeSort): { sort: HomeSort; dir: HomeDir } {
  return cur.sort === clicked ? { sort: clicked, dir: cur.dir === 'asc' ? 'desc' : 'asc' } : { sort: clicked, dir: defaultDir(clicked) };
}

/** Uma parte da lista. `group` só existe nas seções de grupo. */
export interface HomeSection {
  /** `fav`, `rest`, `none` (sem grupo) ou `g:<id>`: é a chave do que está recolhido. */
  key: string;
  kind: 'favorites' | 'rest' | 'group' | 'ungrouped';
  group?: { id: string; name: string; index: number };
  repos: RepositoryMeta[];
}

/**
 * Divide a lista (já filtrada e ordenada) em seções. Os favoritos vêm primeiro. Na visão de grupos um repositório aparece em cada grupo em que está, e o
 * que não está em grupo nenhum vai para "Sem grupo". Com busca ou filtro ligado (`hideEmpty`), um grupo sem resultado some.
 */
export function homeSections(list: RepositoryMeta[], data: RepoGroups, view: HomeView, hideEmpty: boolean, focus: string | null = null): HomeSection[] {
  if (view === 'recent') {
    // os abertos por último, do mais recente para trás (a ordem escolhida não vale aqui: é o que a visão promete)
    const recent = list.filter((r) => r.lastOpenedAt > 0).sort((a, b) => b.lastOpenedAt - a.lastOpenedAt).slice(0, RECENT_MAX);
    return recent.length ? [{ key: 'recent', kind: 'rest', repos: recent }] : [];
  }
  if (view === 'health') return list.length ? [{ key: 'rest', kind: 'rest', repos: list }] : [];
  // um grupo escolhido na lateral: só ele, mesmo vazio (é onde a pessoa solta o que arrasta)
  const one = view === 'groups' && focus ? data.groups.findIndex((g) => g.id === focus) : -1;
  if (one >= 0) {
    const g = data.groups[one]!;
    const inside = new Set(g.repoIds);
    return [{ key: `g:${g.id}`, kind: 'group', group: { id: g.id, name: g.name, index: one }, repos: list.filter((r) => inside.has(r.id)) }];
  }
  const favs = new Set(data.favorites);
  const pinned = list.filter((r) => favs.has(r.id));
  const favorites: HomeSection = { key: 'fav', kind: 'favorites', repos: pinned };
  if (view === 'favorites') return pinned.length ? [favorites] : [];
  const out: HomeSection[] = pinned.length ? [favorites] : [];
  if (view === 'all') {
    const rest = list.filter((r) => !favs.has(r.id));
    return rest.length ? [...out, { key: 'rest', kind: 'rest', repos: rest }] : out;
  }
  const grouped = new Set<string>();
  data.groups.forEach((g, index) => {
    const inside = new Set(g.repoIds);
    const repos = list.filter((r) => inside.has(r.id));
    for (const r of repos) grouped.add(r.id);
    if (repos.length || !hideEmpty) out.push({ key: `g:${g.id}`, kind: 'group', group: { id: g.id, name: g.name, index }, repos });
  });
  const none = list.filter((r) => !grouped.has(r.id) && !favs.has(r.id));
  if (none.length) out.push({ key: 'none', kind: 'ungrouped', repos: none });
  return out;
}

/** Um cartão da lista. */
export interface HomeRow {
  repo: RepositoryMeta;
  /** Só no cartão que representa vários worktrees: todos eles (ele vem primeiro). */
  members?: RepositoryMeta[];
  family?: string;
  /** Os outros estão à mostra, logo abaixo. */
  open?: boolean;
  /** É um dos que estão à mostra. */
  child?: boolean;
}

/** Os cartões de uma seção: worktrees do mesmo repositório viram um só, no lugar do primeiro. Quem representa é a pasta principal, se estiver na seção. */
export function homeRows(repos: readonly RepositoryMeta[], families: RepoFamilies, opened: readonly string[]): HomeRow[] {
  const groups = new Map<string, RepositoryMeta[]>();
  for (const r of repos) {
    const key = families[r.id]?.key;
    if (key) groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  const done = new Set<string>();
  return repos.flatMap((r): HomeRow[] => {
    const key = families[r.id]?.key;
    const all = key ? groups.get(key)! : [];
    if (!key || all.length < 2) return [{ repo: r }];
    if (done.has(key)) return [];
    done.add(key);
    const lead = all.find((x) => families[x.id]!.main) ?? r;
    const others = all.filter((x) => x !== lead);
    const open = opened.includes(key);
    return [{ repo: lead, members: [lead, ...others], family: key, open }, ...(open ? others.map((repo) => ({ repo, child: true })) : [])];
  });
}

/** Em quem uma ação do cartão vale (estrela, grupos, selecionar, arrastar): num cartão fechado, em todos os worktrees dele. */
export const rowTargets = (row: HomeRow): RepositoryMeta[] => (row.members && !row.open ? row.members : [row.repo]);

/** Quantos cartões a lista inteira ocupa (para reservar o espaço enquanto carrega). */
export const cardCount = (repos: readonly RepositoryMeta[], families: RepoFamilies): number => new Set(repos.map((r) => families[r.id]?.key ?? r.id)).size;

/** O resumo de uma seção: quantos repositórios, quantos com alterações e quantos atrás do remoto. */
export function sectionTotals(repos: RepositoryMeta[], sums: HomeSummaries): { total: number; changed: number; behind: number } {
  let changed = 0;
  let behind = 0;
  for (const r of repos) {
    const s = sums[r.id];
    if (!ok(s)) continue;
    if (changesOf(s) || s.conflicted) changed++;
    if (s.behind > 0) behind++;
  }
  return { total: repos.length, changed, behind };
}

export interface HomePrefs {
  sort: HomeSort;
  dir: HomeDir;
  density: HomeDensity;
  filters: HomeFilter[];
  view: HomeView;
  /** Seções recolhidas (a chave delas). */
  collapsed: string[];
  /** Repositórios cujos worktrees estão à mostra (a chave da família). */
  opened: string[];
}

export const DEFAULT_HOME_PREFS: HomePrefs = { sort: 'opened', dir: 'desc', density: 'comfortable', filters: [], view: 'all', collapsed: [], opened: [] };

const keys = (v: unknown): string[] => (Array.isArray(v) ? v.filter((k): k is string => typeof k === 'string' && k.length < 100).slice(0, 100) : []);

/** Lê o que está salvo (JSON): valor desconhecido ou torto volta ao padrão, campo por campo, nunca quebra. */
export function parseHomePrefs(raw: string | null | undefined): HomePrefs {
  let o: Partial<Record<keyof HomePrefs, unknown>> = {};
  try {
    const v: unknown = raw ? JSON.parse(raw) : {};
    if (v && typeof v === 'object') o = v as typeof o;
  } catch {
    /* salvo corrompido: usa o padrão */
  }
  const sort = HOME_SORTS.find((s) => s === o.sort) ?? DEFAULT_HOME_PREFS.sort;
  return {
    sort,
    dir: o.dir === 'asc' || o.dir === 'desc' ? o.dir : defaultDir(sort),
    density: HOME_DENSITIES.find((d) => d === o.density) ?? DEFAULT_HOME_PREFS.density,
    filters: Array.isArray(o.filters) ? HOME_FILTERS.filter((f) => (o.filters as unknown[]).includes(f)) : [],
    view: HOME_VIEWS.find((v) => v === o.view) ?? DEFAULT_HOME_PREFS.view,
    collapsed: keys(o.collapsed),
    opened: keys(o.opened),
  };
}

/** Uma linha da tela de saúde (#410): o tamanho, o que se observou e a sugestão. Sem medida: "não analisado". */
export interface HealthRow {
  repo: RepositoryMeta;
  brief: HealthBrief | null;
  /** `optimize`: vale otimizar (objetos soltos ou pacotes demais); `ok`: saudável; `none`: nunca analisado. */
  suggestion: 'optimize' | 'ok' | 'none';
}

/** Os números do topo e as linhas da tela de saúde: as maiores primeiro, os nunca analisados no fim. */
export function healthOverview(repos: readonly RepositoryMeta[], health: HomeHealth): { total: number; loose: number; measured: number; optimize: number; healthy: number; rows: HealthRow[] } {
  let total = 0;
  let loose = 0;
  let measured = 0;
  let optimize = 0;
  const rows: HealthRow[] = repos.map((repo) => {
    const brief = health[repo.id] ?? null;
    if (!brief) return { repo, brief, suggestion: 'none' };
    measured++;
    total += brief.gitBytes;
    loose += brief.looseBytes;
    if (brief.reasons.length) optimize++;
    return { repo, brief, suggestion: brief.reasons.length ? 'optimize' : 'ok' };
  });
  rows.sort((a, b) => (b.brief?.gitBytes ?? -1) - (a.brief?.gitBytes ?? -1) || a.repo.name.localeCompare(b.repo.name));
  return { total, loose, measured, optimize, healthy: measured - optimize, rows };
}
