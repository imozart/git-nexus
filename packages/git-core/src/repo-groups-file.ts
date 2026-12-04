// Exportar e importar grupos (#307): o arquivo e o casamento com os repositórios desta máquina, sem disco nem Git.
// O arquivo NÃO leva caminho absoluto nem credencial: cada repositório vai pelo caminho dentro de uma pasta raiz e pelos endereços dos remotos, limpos.
import { tm } from './messages.js';
import { MAX_REPO_GROUPS, cutName, type RepoGroups } from './repo-groups.js';

export const GROUPS_FILE_VERSION = 1;
export const MAX_GROUPS_FILE = 4_000_000;
const MAX_REPOS = 2000;
const MAX_REMOTES = 10;

export interface GroupsFileRepo {
  name: string;
  /** Caminho dentro da pasta raiz, com `/`. Falta se o repositório está fora dela. */
  path?: string;
  /** `host/dono/projeto`, com o `origin` primeiro. */
  remotes: string[];
}

export interface GroupsFile {
  app: 'gitnexus';
  kind: 'repo-groups';
  version: number;
  repos: GroupsFileRepo[];
  /** Os números são posições em `repos`. */
  groups: { name: string; repos: number[] }[];
  favorites: number[];
}

/** Um repositório desta máquina, do catálogo ou achado na pasta raiz. */
export interface LocalRepo {
  name: string;
  path: string;
  remotes: string[];
  /** Já está no catálogo. */
  known: boolean;
}

export type GroupsMatchHow = 'remote' | 'path';

/** O que será exportado, para a pessoa conferir antes. */
export interface GroupsExport {
  file: GroupsFile;
  /** A pasta raiz usada (a sugerida, se nenhuma foi escolhida). Vazia: os repositórios não têm uma pasta em comum. */
  root: string;
  /** Sem caminho e sem remoto: em outra máquina só dá para escolher à mão. */
  lost: string[];
}

export interface GroupsImportPlan {
  file: GroupsFile;
  locals: LocalRepo[];
  /** Para cada repositório do arquivo, o caminho do que casou aqui. */
  matches: ({ path: string; how: GroupsMatchHow } | null)[];
}

/** Sem as barras do fim. É um laço porque a regex `/\/+$/` fica lenta num texto com muitas barras, e o arquivo pode vir de outra pessoa. */
function noEndSlash(s: string): string {
  let n = s.length;
  while (n > 0 && s[n - 1] === '/') n--;
  return s.slice(0, n);
}

/** O endereço de um remoto em forma de chave (`host/dono/projeto`): https, ssh e scp dão a mesma. Sem usuário, senha, porta nem parâmetros. Pasta local não serve. */
export function remoteKey(raw: string): string | null {
  const url = raw.trim();
  let host = '';
  let path = '';
  const full = /^(?:https?|ssh|git|git\+ssh):\/\/(?:[^@/\s]*@)?(\[[^\]]+\]|[^/:\s]+)(?::\d+)?\/([^?#\s]+)/i.exec(url);
  if (full) [, host, path] = full as unknown as [string, string, string];
  else if (!url.includes('://') && !/^[a-z]:[\\/]/i.test(url)) {
    const scp = /^(?:[^@/\s]+@)?([^:/\\\s]{2,}):([^?#\s]+)$/.exec(url);
    if (scp) [, host, path] = scp as unknown as [string, string, string];
  }
  const clean = noEndSlash(path.replace(/^\/+/, '')).replace(/\.git$/i, '');
  return host && clean ? `${host}/${clean}`.toLowerCase() : null;
}

const norm = (p: string): string => noEndSlash(p.replace(/\\/g, '/'));

/** A pasta mais funda que contém todos. Vazia se não há uma (unidades diferentes, por exemplo). */
export function commonRoot(paths: readonly string[]): string {
  if (!paths.length) return '';
  const parents = paths.map((p) => norm(p).split('/').slice(0, -1));
  let n = 0;
  while (parents.every((s) => n < s.length && s[n]!.toLowerCase() === parents[0]![n]!.toLowerCase())) n++;
  const root = parents[0]!.slice(0, n).join('/');
  return /^\/*$|^[a-z]:$|^\/\/[^/]+$/i.test(root) ? '' : paths[0]!.slice(0, root.length);
}

/** O caminho dentro da raiz, com `/`; `null` se está fora dela (ou é ela mesma). */
export function pathInside(root: string, path: string): string | null {
  const r = norm(root);
  const p = norm(path);
  return root && p.length > r.length + 1 && p.slice(0, r.length + 1).toLowerCase() === `${r}/`.toLowerCase() ? p.slice(r.length + 1) : null;
}

/** `root` nulo: usa a pasta em comum dos repositórios exportados. */
export function buildGroupsFile(d: RepoGroups, catalog: readonly { id: string; name: string; path: string }[], remotes: Readonly<Record<string, string[]>>, root: string | null): GroupsExport {
  const used = new Set([...d.favorites, ...d.groups.flatMap((g) => g.repoIds)]);
  const list = catalog.filter((r) => used.has(r.id));
  const base = root ?? commonRoot(list.map((r) => r.path));
  const at = new Map(list.map((r, i) => [r.id, i]));
  const places = (ids: readonly string[]): number[] => ids.flatMap((i) => at.get(i) ?? []);
  const repos = list.map((r): GroupsFileRepo => {
    const path = pathInside(base, r.path);
    return { name: r.name, ...(path ? { path } : {}), remotes: (remotes[r.id] ?? []).slice(0, MAX_REMOTES) };
  });
  return {
    file: { app: 'gitnexus', kind: 'repo-groups', version: GROUPS_FILE_VERSION, repos, groups: d.groups.map((g) => ({ name: g.name, repos: places(g.repoIds) })), favorites: places(d.favorites) },
    root: base,
    lost: repos.filter((r) => !r.path && !r.remotes.length).map((r) => r.name),
  };
}

const text = (v: unknown, max: number): string => (typeof v === 'string' ? v.trim().slice(0, max) : '');

/** Lê o arquivo. O que não presta é descartado; um arquivo de outra coisa ou de uma versão mais nova é recusado. */
export function parseGroupsFile(raw: string): GroupsFile {
  let o: Partial<GroupsFile> | null;
  try {
    o = raw.length > MAX_GROUPS_FILE ? null : (JSON.parse(raw.replace(/^﻿/, '')) as Partial<GroupsFile> | null);
  } catch {
    o = null;
  }
  if (!o || typeof o !== 'object' || o.app !== 'gitnexus' || o.kind !== 'repo-groups' || typeof o.version !== 'number' || !Array.isArray(o.repos) || !Array.isArray(o.groups)) throw new Error(tm('groups.err.notGroupsFile'));
  if (o.version > GROUPS_FILE_VERSION) throw new Error(tm('groups.err.newerFile'));
  const repos = (o.repos as Partial<GroupsFileRepo>[]).slice(0, MAX_REPOS).map((r): GroupsFileRepo => {
    const path = norm(text(r?.path, 1000));
    return { name: text(r?.name, 200) || '?', ...(path ? { path } : {}), remotes: Array.isArray(r?.remotes) ? r.remotes.map((x) => text(x, 500).toLowerCase()).filter(Boolean).slice(0, MAX_REMOTES) : [] };
  });
  const places = (v: unknown): number[] => (Array.isArray(v) ? [...new Set(v.filter((n): n is number => Number.isInteger(n) && n >= 0 && n < repos.length))] : []);
  const groups: GroupsFile['groups'] = [];
  for (const g of (o.groups as Partial<GroupsFile['groups'][number]>[]).slice(0, MAX_REPO_GROUPS)) {
    // corta por caracteres visíveis: um emoji no fim do nome não fica pela metade
    const name = cutName(text(g?.name, 1000).replace(/\s+/g, ' ')).trim();
    if (name) groups.push({ name, repos: places(g.repos) });
  }
  return { app: 'gitnexus', kind: 'repo-groups', version: GROUPS_FILE_VERSION, repos, groups, favorites: places(o.favorites) };
}

/**
 * Casa os repositórios do arquivo com os desta máquina. Cada um daqui serve a um só de lá, e só quando não há dúvida: com dois candidatos iguais a pessoa escolhe.
 * Vários clones (ou worktrees) do mesmo remoto se separam pelo caminho e depois pelo nome. Um remoto diferente nunca casa só pelo caminho.
 */
export function matchGroupsFile(file: GroupsFile, locals: readonly LocalRepo[], root: string): GroupsImportPlan['matches'] {
  const out: GroupsImportPlan['matches'] = file.repos.map(() => null);
  const used = new Set<LocalRepo>();
  const low = (s: string): string => s.toLowerCase();
  const inside = new Map(locals.map((l) => [l, low(pathInside(root, l.path) ?? '')]));
  const origin = (r: GroupsFileRepo, l: LocalRepo): boolean => !!r.remotes[0] && r.remotes[0] === l.remotes[0];
  const shared = (r: GroupsFileRepo, l: LocalRepo): boolean => r.remotes.some((x) => l.remotes.includes(x));
  const samePath = (r: GroupsFileRepo, l: LocalRepo): boolean => !!r.path && low(r.path) === inside.get(l);
  const sameName = (r: GroupsFileRepo, l: LocalRepo): boolean => low(r.name) === low(l.name);
  const noRemote = (r: GroupsFileRepo, l: LocalRepo): boolean => !r.remotes.length || !l.remotes.length;
  const steps: [GroupsMatchHow, (r: GroupsFileRepo, l: LocalRepo) => boolean][] = [
    ['remote', (r, l) => origin(r, l) && samePath(r, l)],
    ['remote', (r, l) => origin(r, l) && sameName(r, l)],
    ['remote', origin],
    ['remote', (r, l) => shared(r, l) && samePath(r, l)],
    ['remote', (r, l) => shared(r, l) && sameName(r, l)],
    ['remote', shared],
    ['path', (r, l) => samePath(r, l) && noRemote(r, l)],
  ];
  for (const [how, fits] of steps) {
    const wants = new Map<LocalRepo, number[]>();
    file.repos.forEach((r, i) => {
      if (out[i]) return;
      const found = locals.filter((l) => !used.has(l) && fits(r, l));
      if (found.length === 1) wants.set(found[0]!, [...(wants.get(found[0]!) ?? []), i]);
    });
    for (const [l, who] of wants) {
      if (who.length !== 1) continue; // dois do arquivo querem o mesmo daqui
      out[who[0]!] = { path: l.path, how };
      used.add(l);
    }
  }
  return out;
}
