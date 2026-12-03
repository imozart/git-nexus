// Arrastar repositórios na tela inicial (#307): o que muda ao soltar numa seção. Sem Vue nem DOM, para testar.
import type { RepoGroupAction, RepositoryMeta } from '@git-nexus/git-core/pure';
import type { HomeSection } from './home-core';

export const REPO_DRAG_TYPE = 'application/x-gitnexus-repos';

/** O que está sendo arrastado: os repositórios e, se saíram de um grupo, qual. */
export interface RepoDrag {
  ids: string[];
  from?: string;
}

/** Lê o que veio no arraste, só com repositórios do catálogo. Devolve null se não serve. */
export function readDrag(raw: string | undefined, catalog: readonly Pick<RepositoryMeta, 'id'>[]): RepoDrag | null {
  try {
    const o = JSON.parse(raw ?? '') as Partial<RepoDrag> | null;
    const known = new Set(catalog.map((r) => r.id));
    const ids = Array.isArray(o?.ids) ? [...new Set(o.ids)].filter((i) => known.has(i)) : [];
    return ids.length ? { ids, ...(typeof o?.from === 'string' ? { from: o.from } : {}) } : null;
  } catch {
    return null;
  }
}

/**
 * As mudanças ao soltar em `to`, ou null se ali não faz nada. De um grupo para outro MOVE (`keep`: fica nos dois). Em "Sem grupo" tira do grupo de origem.
 * Em "Favoritos" só marca a estrela: o repositório continua nos grupos dele.
 */
export function dropAction(d: RepoDrag, to: Pick<HomeSection, 'kind' | 'group' | 'repos'>, keep: boolean): RepoGroupAction[] | null {
  if (to.kind === 'favorites') {
    const have = new Set(to.repos.map((r) => r.id));
    const add = d.ids.filter((i) => !have.has(i));
    return add.length ? add.map((repoId) => ({ type: 'favorite', repoId, on: true })) : null;
  }
  if (to.kind === 'ungrouped') return d.from && !keep ? [{ type: 'transfer', repoIds: d.ids, from: d.from }] : null;
  if (to.kind !== 'group' || !to.group || to.group.id === d.from) return null;
  return [{ type: 'transfer', repoIds: d.ids, to: to.group.id, ...(d.from && !keep ? { from: d.from } : {}) }];
}
