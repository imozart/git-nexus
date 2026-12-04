// Grupos e favoritos do catálogo (#307): o modelo e as mudanças, sem disco nem interface. Um repositório pode estar em mais de um grupo; apagar um grupo
// nunca tira repositórios do catálogo. Quem guarda é o worker (repo-groups.json, na pasta de dados).
import { tm } from './messages.js';

export interface RepoGroup {
  id: string;
  name: string;
  /** Ids do catálogo, na ordem em que entraram. */
  repoIds: string[];
}

export interface RepoGroups {
  version: 1;
  favorites: string[];
  /** Na ordem em que aparecem na tela. */
  groups: RepoGroup[];
}

/** Um conjunto salvo da pesquisa em vários repositórios, de antes dos grupos. */
export interface OldRepoSet {
  name: string;
  ids: string[];
}

export type RepoGroupAction =
  | { type: 'favorite'; repoId: string; on: boolean }
  /** `from`: os repositórios saem deste grupo, na mesma gravação (arrastar de um grupo e soltar sobre outro cartão). */
  | { type: 'create'; name: string; repoIds?: string[]; from?: string }
  | { type: 'rename'; id: string; name: string }
  | { type: 'delete'; id: string }
  | { type: 'move'; id: string; by: -1 | 1 }
  /** Põe o grupo na posição `index` (contada depois de tirá-lo de onde está): arrastar o título. */
  | { type: 'moveTo'; id: string; index: number }
  | { type: 'assign'; id: string; repoIds: string[]; on: boolean }
  /** Troca o conteúdo do grupo. */
  | { type: 'replace'; id: string; repoIds: string[] }
  /** Os conjuntos salvos da pesquisa viram grupos (os que cabem). Repetir não cria de novo. */
  | { type: 'importSets'; sets: OldRepoSet[] }
  /** Junta grupos importados aos que existem (pelo nome) e soma os favoritos. Tudo ou nada. */
  | { type: 'merge'; groups: { name: string; repoIds: string[] }[]; favorites: string[] }
  /** Tira de `from` e põe em `to`, numa mudança só. Sem `from` só põe; sem `to` só tira. */
  | { type: 'transfer'; repoIds: string[]; from?: string; to?: string }
  /** Desfazer: volta a `data`, só se o que está guardado ainda é `expect` (nada mudou depois). */
  | { type: 'restore'; data: RepoGroups; expect: RepoGroups };

export const REPO_GROUPS_VERSION = 1;
export const MAX_REPO_GROUPS = 50;
export const MAX_GROUP_NAME = 60;
const MAX_IDS = 2000;

export const emptyRepoGroups = (): RepoGroups => ({ version: REPO_GROUPS_VERSION, favorites: [], groups: [] });

let segmenter: Intl.Segmenter | null | undefined;
/** Os caracteres que a pessoa vê: um emoji feito de várias partes (👨‍👩‍👧, 🏳️‍🌈, 👍🏽) conta como um. */
function visible(s: string): string[] {
  if (segmenter === undefined) segmenter = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;
  return segmenter ? Array.from(segmenter.segment(s), (x) => x.segment) : Array.from(s);
}
/** Quantos caracteres visíveis o nome tem. */
export const nameLength = (s: string): number => visible(s).length;
/** O nome com no máximo `max` caracteres visíveis: cortar nunca parte um emoji ao meio. */
export function cutName(s: string, max = MAX_GROUP_NAME): string {
  const parts = visible(s);
  return parts.length > max ? parts.slice(0, Math.max(0, max)).join('') : s;
}

const ids = (v: unknown): string[] => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string' && x !== ''))].slice(0, MAX_IDS) : []);
const same = (a: string, b: string): boolean => a.toLocaleLowerCase() === b.toLocaleLowerCase();

/** O que está guardado. Campo torto é descartado, nunca quebra. `newer`: o arquivo é de uma versão mais nova do app (não pode ser regravado por esta). */
export function parseRepoGroups(raw: unknown): { data: RepoGroups; newer: boolean } {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const data = emptyRepoGroups();
  data.favorites = ids(o.favorites);
  for (const g of Array.isArray(o.groups) ? (o.groups as Partial<RepoGroup>[]) : []) {
    const name = typeof g?.name === 'string' ? cutName(g.name.trim()).trim() : '';
    if (!name || typeof g.id !== 'string' || !g.id || data.groups.some((x) => x.id === g.id || same(x.name, name))) continue;
    if (data.groups.length >= MAX_REPO_GROUPS) break;
    data.groups.push({ id: g.id, name, repoIds: ids(g.repoIds) });
  }
  return { data, newer: typeof o.version === 'number' && o.version > REPO_GROUPS_VERSION };
}

/** O nome limpo, ou o erro que a pessoa vê. `except`: o próprio grupo, ao renomear. */
function cleanName(d: RepoGroups, input: unknown, except?: string): string {
  const name = typeof input === 'string' ? input.normalize('NFC').trim().replace(/\s+/g, ' ') : '';
  if (!name) throw new Error(tm('groups.err.noName'));
  if (nameLength(name) > MAX_GROUP_NAME) throw new Error(tm('groups.err.longName', { max: MAX_GROUP_NAME }));
  if (d.groups.some((g) => g.id !== except && same(g.name, name))) throw new Error(tm('groups.err.sameName', { name }));
  return name;
}

/** Um nome que nenhum grupo usa: "Novo grupo", "Novo grupo 2"… */
export function freeGroupName(d: RepoGroups, base: string): string {
  const clean = base.trim().replace(/\s+/g, ' ');
  for (let n = 1; ; n++) {
    const tail = n === 1 ? '' : ` ${n}`;
    const name = cutName(clean, MAX_GROUP_NAME - tail.length).trim() + tail;
    if (!d.groups.some((g) => same(g.name, name))) return name;
  }
}

/** O grupo que corresponde a um conjunto: o que já existe com o mesmo conteúdo, ou um nome livre ("Back", "Back (2)"…). */
function groupForSet(d: RepoGroups, s: OldRepoSet): { found: boolean; name: string } {
  const base = cutName(s.name.trim().replace(/\s+/g, ' '));
  const want = new Set(s.ids);
  for (let n = 1; ; n++) {
    const tail = n === 1 ? '' : ` (${n})`;
    const name = cutName(base, MAX_GROUP_NAME - tail.length).trim() + tail;
    const g = d.groups.find((x) => same(x.name, name));
    if (!g) return { found: false, name };
    if (g.repoIds.length === want.size && g.repoIds.every((x) => want.has(x))) return { found: true, name: g.name };
  }
}

const cleanSets = (v: unknown): OldRepoSet[] => (Array.isArray(v) ? (v as Partial<OldRepoSet>[]).filter((s) => typeof s?.name === 'string' && s.name.trim() !== '').map((s) => ({ name: s.name!, ids: ids(s.ids) })) : []);

/** Os conjuntos que ainda não são grupos (o limite de grupos não deixou). */
export const setsNotInGroups = (d: RepoGroups, sets: OldRepoSet[]): OldRepoSet[] => cleanSets(sets).filter((s) => !groupForSet(d, s).found);

/** Aplica uma mudança e devolve o estado novo (o recebido não muda). `newId` cria o id de cada grupo novo. */
export function applyRepoGroupAction(d: RepoGroups, a: RepoGroupAction, newId: () => string): RepoGroups {
  const at = (id: string): number => {
    const i = d.groups.findIndex((g) => g.id === id);
    if (i < 0) throw new Error(tm('groups.err.gone'));
    return i;
  };
  const edit = (id: string, fn: (g: RepoGroup) => RepoGroup): RepoGroups => {
    const i = at(id);
    return { ...d, groups: d.groups.map((g, k) => (k === i ? fn(g) : g)) };
  };
  switch (a.type) {
    case 'favorite':
      return { ...d, favorites: a.on ? ids([...d.favorites, a.repoId]) : d.favorites.filter((x) => x !== a.repoId) };
    case 'create': {
      if (d.groups.length >= MAX_REPO_GROUPS) throw new Error(tm('groups.err.tooMany', { max: MAX_REPO_GROUPS }));
      const name = cleanName(d, a.name);
      const list = ids(a.repoIds);
      const out = a.from !== undefined ? applyRepoGroupAction(d, { type: 'assign', id: a.from, repoIds: list, on: false }, newId) : d;
      return { ...out, groups: [...out.groups, { id: newId(), name, repoIds: list }] };
    }
    case 'rename': {
      const name = cleanName(d, a.name, a.id);
      return edit(a.id, (g) => ({ ...g, name }));
    }
    case 'delete':
      at(a.id);
      return { ...d, groups: d.groups.filter((g) => g.id !== a.id) };
    case 'move': {
      const i = at(a.id);
      const j = i + (a.by < 0 ? -1 : 1);
      if (j < 0 || j >= d.groups.length) return d;
      const groups = [...d.groups];
      [groups[i], groups[j]] = [groups[j]!, groups[i]!];
      return { ...d, groups };
    }
    case 'moveTo': {
      const i = at(a.id);
      const j = Math.max(0, Math.min(d.groups.length - 1, Math.trunc(Number(a.index) || 0)));
      if (i === j) return d;
      const groups = d.groups.filter((_, k) => k !== i);
      groups.splice(j, 0, d.groups[i]!);
      return { ...d, groups };
    }
    case 'assign': {
      const list = ids(a.repoIds);
      return edit(a.id, (g) => ({ ...g, repoIds: a.on ? ids([...g.repoIds, ...list]) : g.repoIds.filter((x) => !list.includes(x)) }));
    }
    case 'replace':
      return edit(a.id, (g) => ({ ...g, repoIds: ids(a.repoIds) }));
    case 'importSets': {
      const out = { ...d, groups: [...d.groups] };
      for (const s of cleanSets(a.sets)) {
        const g = groupForSet(out, s);
        if (!g.found && out.groups.length < MAX_REPO_GROUPS) out.groups.push({ id: newId(), name: g.name, repoIds: s.ids });
      }
      return out;
    }
    case 'merge': {
      let out: RepoGroups = { ...d, favorites: ids([...d.favorites, ...ids(a.favorites)]) };
      for (const g of a.groups) {
        const have = out.groups.find((x) => same(x.name, g.name));
        out = applyRepoGroupAction(out, have ? { type: 'assign', id: have.id, repoIds: g.repoIds, on: true } : { type: 'create', name: g.name, repoIds: g.repoIds }, newId);
      }
      return out;
    }
    case 'transfer': {
      // confere os dois antes de mudar qualquer um: um grupo que sumiu não pode deixar a mudança pela metade
      if (a.from !== undefined) at(a.from);
      if (a.to !== undefined) at(a.to);
      let out = d;
      if (a.to !== undefined) out = applyRepoGroupAction(out, { type: 'assign', id: a.to, repoIds: a.repoIds, on: true }, newId);
      if (a.from !== undefined && a.from !== a.to) out = applyRepoGroupAction(out, { type: 'assign', id: a.from, repoIds: a.repoIds, on: false }, newId);
      return out;
    }
    case 'restore': {
      const canon = (x: unknown): string => JSON.stringify(parseRepoGroups(x).data);
      if (canon(a.expect) !== canon(d)) throw new Error(tm('groups.err.changed'));
      return parseRepoGroups(a.data).data;
    }
    default:
      throw new Error(tm('groups.err.gone'));
  }
}

/** O repositório saiu do catálogo: sai dos favoritos e dos grupos. */
export function dropFromRepoGroups(d: RepoGroups, repoId: string): RepoGroups {
  return { ...d, favorites: d.favorites.filter((x) => x !== repoId), groups: d.groups.map((g) => ({ ...g, repoIds: g.repoIds.filter((x) => x !== repoId) })) };
}
