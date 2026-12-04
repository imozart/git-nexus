// Arrastar repositórios na tela inicial (#307, #385): o que muda ao soltar numa seção, sobre outro cartão ou em "Novo grupo". Sem Vue nem DOM, para testar.
import type { RepoGroupAction, RepositoryMeta } from '@git-nexus/git-core/pure';
import type { HomeSection } from './home-core';

export const REPO_DRAG_TYPE = 'application/x-gitnexus-repos';
/** Arrastar o título de um grupo: o id do grupo. */
export const GROUP_DRAG_TYPE = 'application/x-gitnexus-group';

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

/**
 * Soltar sobre outro cartão cria um grupo só onde os repositórios estão soltos ("Todos" e "Sem grupo"), como pastas no celular.
 * Dentro de um grupo ou dos Favoritos, soltar sobre um cartão é o mesmo que soltar na seção.
 */
export const cardMakesGroup = (kind: HomeSection['kind']): boolean => kind === 'rest' || kind === 'ungrouped';

/** Um lugar onde dá para soltar, pelo teclado: uma seção, um cartão (cria um grupo com ele) ou a área "Novo grupo". */
export type DropTarget = { kind: 'section'; key: string } | { kind: 'card'; key: string; name: string; ids: string[] } | { kind: 'new'; key: 'new' };

/** Os destinos na ordem da tela, só os que fazem algo; "Novo grupo" por último. `cards`: os cartões à mostra de cada seção. */
export function dropTargets(d: RepoDrag, list: readonly { section: HomeSection; cards: readonly { id: string; name: string; ids: string[] }[] }[]): DropTarget[] {
  const out: DropTarget[] = [];
  for (const { section, cards } of list) {
    if (dropAction(d, section, false)) out.push({ kind: 'section', key: section.key });
    if (cardMakesGroup(section.kind)) for (const c of cards) if (newGroupAction(d, '', false, c.ids)) out.push({ kind: 'card', key: `card:${c.id}`, name: c.name, ids: c.ids });
  }
  out.push({ kind: 'new', key: 'new' });
  return out;
}

/** Arrastar o grupo `id` e soltar antes (ou depois) do grupo `target`: a posição final, ou null se nada muda. */
export function groupMoveIndex(order: readonly string[], id: string, target: string, after: boolean): number | null {
  const from = order.indexOf(id);
  const at = order.indexOf(target);
  if (from < 0 || at < 0 || id === target) return null;
  let to = after ? at + 1 : at;
  if (from < to) to--;
  return to === from ? null : to;
}

/** Um grupo novo, chamado `name`, com o que foi arrastado e mais `target` (os repositórios do cartão de baixo). Sai do grupo de origem, a não ser com Ctrl. */
export function newGroupAction(d: RepoDrag, name: string, keep: boolean, target: readonly string[] = []): RepoGroupAction | null {
  if (target.some((i) => d.ids.includes(i))) return null;
  return { type: 'create', name, repoIds: [...d.ids, ...target], ...(d.from && !keep ? { from: d.from } : {}) };
}
