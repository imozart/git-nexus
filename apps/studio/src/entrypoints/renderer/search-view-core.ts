// Pesquisa em vários repositórios (#419): a tela da área "Pesquisa". Regras puras, sem Vue nem disco: as preferências guardadas, onde procurar (os
// grupos), a consulta que vai ao worker, as ocorrências agrupadas por arquivo, os arquivos cujo nome casa, os números do resumo e o estado do índice.
import type { HistoryHit, HistoryQuery, RepoGroups, RepositoryMeta, SearchHit, SearchIndexInfo, SearchQuery } from '@git-nexus/git-core/pure';

export type SearchTab = 'code' | 'history' | 'files';
export const SEARCH_TABS: readonly SearchTab[] = ['code', 'history', 'files'];

export interface SearchViewPrefs {
  pattern: string;
  caseSensitive: boolean;
  wholeWord: boolean;
  regex: boolean;
  tab: SearchTab;
  /** Grupos marcados em "Onde procurar"; nenhum = todos os repositórios. */
  groupIds: string[];
  /** Máscaras de arquivo (`*.ts, *.vue`). */
  include: string;
  /** Máscaras a ignorar (`dist/, node_modules/`). */
  exclude: string;
  /** Branch, tag ou commit; vazio = a cópia de trabalho (HEAD atual). */
  revision: string;
}

export const SEARCH_VIEW_KEY = 'gitnexus.searchView';
export const DEFAULT_VIEW_PREFS: SearchViewPrefs = { pattern: '', caseSensitive: false, wholeWord: false, regex: false, tab: 'code', groupIds: [], include: '', exclude: '', revision: '' };

const str = (v: unknown, max: number): string => (typeof v === 'string' ? v.slice(0, max) : '');

/** Lê as preferências guardadas; o que não tiver o formato certo volta ao padrão. */
export function readViewPrefs(raw: unknown): SearchViewPrefs {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ...DEFAULT_VIEW_PREFS, groupIds: [] };
  const r = raw as Record<string, unknown>;
  return {
    pattern: str(r.pattern, 4000),
    caseSensitive: r.caseSensitive === true,
    wholeWord: r.wholeWord === true,
    regex: r.regex === true,
    tab: SEARCH_TABS.includes(r.tab as SearchTab) ? (r.tab as SearchTab) : 'code',
    groupIds: Array.isArray(r.groupIds) ? [...new Set(r.groupIds.filter((x): x is string => typeof x === 'string'))].slice(0, 50) : [],
    include: str(r.include, 500),
    exclude: str(r.exclude, 500),
    revision: str(r.revision, 200).trim(),
  };
}

/** Os repositórios em que a busca roda: os dos grupos marcados (sem repetir, na ordem do catálogo) ou, sem grupo marcado, todos; no máximo `max`. */
export function reposInScope(catalog: readonly RepositoryMeta[], groups: Pick<RepoGroups, 'groups'>, groupIds: readonly string[], max = 200): RepositoryMeta[] {
  const live = groupIds.filter((id) => groups.groups.some((g) => g.id === id));
  if (!live.length) return catalog.slice(0, max);
  const ids = new Set(groups.groups.filter((g) => live.includes(g.id)).flatMap((g) => g.repoIds));
  return catalog.filter((r) => ids.has(r.id)).slice(0, max);
}

/** Quantos repositórios do catálogo cada grupo tem (o número ao lado do nome em "Onde procurar"). */
export function groupCounts(catalog: readonly RepositoryMeta[], groups: Pick<RepoGroups, 'groups'>): Map<string, number> {
  const known = new Set(catalog.map((r) => r.id));
  return new Map(groups.groups.map((g) => [g.id, g.repoIds.filter((id) => known.has(id)).length]));
}

/** As máscaras de "Arquivos" e "Ignorar" juntas, no formato do worker: as de ignorar ganham `!` (uma pasta `dist/` vira `!dist/`). */
export function maskOf(include: string, exclude: string): string {
  const split = (s: string) => s.split(/[,\s]+/).map((x) => x.trim()).filter(Boolean);
  return [...split(include), ...split(exclude).map((x) => (x.startsWith('!') ? x : `!${x}`))].join(', ');
}

/** A busca no código que vai ao worker (cada repositório devolve até `limit` linhas). */
export function codeQuery(p: SearchViewPrefs, limit = 300): SearchQuery {
  const q: SearchQuery = { pattern: p.pattern, regex: p.regex, caseSensitive: p.caseSensitive, wholeWord: p.wholeWord, limit, contextBefore: 0, contextAfter: 0 };
  const mask = maskOf(p.include, p.exclude);
  if (mask) q.include = mask;
  if (p.revision) {
    q.scope = 'revision';
    q.revision = p.revision;
  }
  return q;
}

/** A busca na história (quando o texto entrou ou saiu), com as mesmas opções e máscaras. */
export function historyQuery(p: SearchViewPrefs, limit = 30): HistoryQuery {
  const q: HistoryQuery = { text: p.pattern, mode: 'pickaxe', regex: p.regex, caseSensitive: p.caseSensitive, wholeWord: p.wholeWord, limit };
  const mask = maskOf(p.include, p.exclude);
  if (mask) q.include = mask;
  if (p.revision) {
    q.scope = 'branch';
    q.revision = p.revision;
  }
  return q;
}

/** Um arquivo com ocorrências, de um repositório. */
export interface FileGroup {
  key: string;
  repoId: string;
  repoName: string;
  file: string;
  hits: SearchHit[];
}

/** Junta as linhas por arquivo, na ordem em que os repositórios e os arquivos chegaram; as linhas de cada arquivo em ordem crescente. */
export function groupByFile(batches: ReadonlyArray<{ repo: Pick<RepositoryMeta, 'id' | 'name'>; hits: readonly SearchHit[] }>): FileGroup[] {
  const map = new Map<string, FileGroup>();
  for (const b of batches) {
    for (const h of b.hits) {
      const key = `${b.repo.id}\u0000${h.file}`;
      let g = map.get(key);
      if (!g) map.set(key, (g = { key, repoId: b.repo.id, repoName: b.repo.name, file: h.file, hits: [] }));
      g.hits.push(h);
    }
  }
  for (const g of map.values()) g.hits.sort((a, b) => a.line - b.line);
  return [...map.values()];
}

/** Ocorrências na linha (várias na mesma linha contam todas). */
export const hitCount = (h: Pick<SearchHit, 'ranges'>): number => Math.max(1, h.ranges.length);

/** "4 ocorrências em 3 arquivos de 2 repositórios": os números do resumo. */
export function codeTotals(groups: readonly FileGroup[]): { hits: number; files: number; repos: number } {
  return { hits: groups.reduce((n, g) => n + g.hits.reduce((m, h) => m + hitCount(h), 0), 0), files: groups.length, repos: new Set(groups.map((g) => g.repoId)).size };
}

/** O texto casa com o padrão do jeito que a pesquisa pede (o mesmo Aa / ab / .* do campo). Expressão inválida não casa nada. */
export function textMatcher(p: Pick<SearchViewPrefs, 'pattern' | 'caseSensitive' | 'wholeWord' | 'regex'>): ((s: string) => boolean) | null {
  const raw = p.pattern;
  if (!raw.trim()) return null;
  const body = p.regex ? raw : raw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  try {
    const re = new RegExp(p.wholeWord ? `(?<![\\p{L}\\p{N}_])(?:${body})(?![\\p{L}\\p{N}_])` : body, p.caseSensitive ? 'u' : 'iu');
    return (s) => re.test(s);
  } catch {
    return null;
  }
}

/** Arquivos cujo caminho casa com o texto (a aba Arquivos), os de nome que casa antes dos de pasta que casa; no máximo `max`. */
export function matchFiles(paths: readonly string[], p: Pick<SearchViewPrefs, 'pattern' | 'caseSensitive' | 'wholeWord' | 'regex'>, max = 200): string[] {
  const test = textMatcher(p);
  if (!test) return [];
  const base = (f: string) => f.slice(f.lastIndexOf('/') + 1);
  const byName: string[] = [];
  const byPath: string[] = [];
  for (const f of paths) {
    if (test(base(f))) byName.push(f);
    else if (test(f)) byPath.push(f);
    if (byName.length >= max) break;
  }
  return [...byName, ...byPath].slice(0, max);
}

/** Os commits da história de todos os repositórios, o mais novo primeiro. */
export function mergeHistory(batches: ReadonlyArray<{ repo: Pick<RepositoryMeta, 'id' | 'name'>; hits: readonly HistoryHit[] }>): Array<HistoryHit & { repoId: string; repoName: string }> {
  return batches.flatMap((b) => b.hits.map((h) => ({ ...h, repoId: b.repo.id, repoName: b.repo.name }))).sort((a, b) => b.date - a.date);
}

/** O estado do índice nos repositórios da busca: quantos estão prontos, quantos constroem. */
export function indexSummary(infos: ReadonlyArray<Pick<SearchIndexInfo, 'state'>>): { ready: number; building: number; total: number } {
  return { ready: infos.filter((i) => i.state === 'ready').length, building: infos.filter((i) => i.state === 'building').length, total: infos.length };
}
