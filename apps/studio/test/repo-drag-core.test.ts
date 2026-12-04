import { describe, expect, it } from 'vitest';
import type { RepositoryMeta } from '@git-nexus/git-core/pure';
import { cardMakesGroup, dropAction, dropTargets, groupMoveIndex, newGroupAction, readDrag } from '../src/entrypoints/renderer/repo-drag-core';
import type { HomeSection } from '../src/entrypoints/renderer/home-core';

const repo = (id: string) => ({ id }) as RepositoryMeta;
const group = (id: string): HomeSection => ({ key: `g:${id}`, kind: 'group', group: { id, name: id, index: 0 }, repos: [] });
const sec = (kind: HomeSection['kind'], ...ids: string[]): HomeSection => ({ key: kind, kind, repos: ids.map(repo) });

describe('dropAction', () => {
  it('de um grupo para outro move; com Ctrl fica nos dois', () => {
    expect(dropAction({ ids: ['a'], from: 'x' }, group('y'), false)).toEqual([{ type: 'transfer', repoIds: ['a'], to: 'y', from: 'x' }]);
    expect(dropAction({ ids: ['a'], from: 'x' }, group('y'), true)).toEqual([{ type: 'transfer', repoIds: ['a'], to: 'y' }]);
  });
  it('de fora de um grupo só põe', () => expect(dropAction({ ids: ['a', 'b'] }, group('y'), false)).toEqual([{ type: 'transfer', repoIds: ['a', 'b'], to: 'y' }]));
  it('no próprio grupo não faz nada', () => expect(dropAction({ ids: ['a'], from: 'x' }, group('x'), false)).toBeNull());
  it('em "Sem grupo" tira do grupo de origem, e só dele', () => {
    expect(dropAction({ ids: ['a'], from: 'x' }, sec('ungrouped'), false)).toEqual([{ type: 'transfer', repoIds: ['a'], from: 'x' }]);
    expect(dropAction({ ids: ['a'] }, sec('ungrouped'), false)).toBeNull();
    expect(dropAction({ ids: ['a'], from: 'x' }, sec('ungrouped'), true)).toBeNull();
  });
  it('em Favoritos marca a estrela de quem ainda não tem', () => {
    expect(dropAction({ ids: ['a', 'b'], from: 'x' }, sec('favorites', 'a'), false)).toEqual([{ type: 'favorite', repoId: 'b', on: true }]);
    expect(dropAction({ ids: ['a'] }, sec('favorites', 'a'), false)).toBeNull();
  });
  it('em "Outros repositórios" não faz nada', () => expect(dropAction({ ids: ['a'] }, sec('rest'), false)).toBeNull());
});

describe('criar um grupo arrastando (#385)', () => {
  it('sobre outro cartão só onde os repositórios estão soltos', () => {
    expect((['rest', 'ungrouped', 'favorites', 'group'] as const).map(cardMakesGroup)).toEqual([true, true, false, false]);
  });
  it('sobre outro cartão: os dois no grupo novo; de um grupo, sai de lá; com Ctrl fica nos dois', () => {
    expect(newGroupAction({ ids: ['a'] }, 'Novo grupo', false, ['b', 'b2'])).toEqual({ type: 'create', name: 'Novo grupo', repoIds: ['a', 'b', 'b2'] });
    expect(newGroupAction({ ids: ['a'], from: 'x' }, 'N', false, ['b'])).toEqual({ type: 'create', name: 'N', repoIds: ['a', 'b'], from: 'x' });
    expect(newGroupAction({ ids: ['a'], from: 'x' }, 'N', true, ['b'])).toEqual({ type: 'create', name: 'N', repoIds: ['a', 'b'] });
  });
  it('em "Novo grupo": só o que foi arrastado', () => expect(newGroupAction({ ids: ['a', 'c'] }, 'N', false)).toEqual({ type: 'create', name: 'N', repoIds: ['a', 'c'] }));
  it('sobre ele mesmo (ou sobre um dos selecionados que vão junto) não faz nada', () => {
    expect(newGroupAction({ ids: ['a', 'b'] }, 'N', false, ['b'])).toBeNull();
  });
});

describe('arrastar pelo teclado: os destinos (#385)', () => {
  const card = (id: string) => ({ id, name: id, ids: [id] });
  it('na ordem da tela, só os que fazem algo, e "Novo grupo" por último', () => {
    const list = dropTargets({ ids: ['a'], from: 'x' }, [
      { section: sec('favorites', 'f'), cards: [card('f')] },
      { section: group('x'), cards: [card('a'), card('b')] },
      { section: group('y'), cards: [card('c')] },
      { section: sec('ungrouped', 'u', 'v'), cards: [card('u'), card('v')] },
    ]);
    expect(list.map((t) => t.key)).toEqual(['favorites', 'g:y', 'ungrouped', 'card:u', 'card:v', 'new']);
  });
  it('na visão Todos: só os cartões (e nunca ele mesmo)', () => {
    const list = dropTargets({ ids: ['a'] }, [{ section: sec('rest', 'a', 'b'), cards: [card('a'), card('b')] }]);
    expect(list).toEqual([{ kind: 'card', key: 'card:b', name: 'b', ids: ['b'] }, { kind: 'new', key: 'new' }]);
  });
});

describe('mudar a ordem dos grupos: a posição final (#385)', () => {
  const order = ['a', 'b', 'c', 'd'];
  it('antes ou depois do grupo de baixo, contando que ele sai de onde estava', () => {
    expect([groupMoveIndex(order, 'a', 'c', false), groupMoveIndex(order, 'a', 'c', true), groupMoveIndex(order, 'd', 'a', false), groupMoveIndex(order, 'd', 'b', true)]).toEqual([1, 2, 0, 2]);
  });
  it('soltar onde já está, ou sobre ele mesmo, não muda nada', () => {
    expect([groupMoveIndex(order, 'b', 'c', false), groupMoveIndex(order, 'b', 'a', true), groupMoveIndex(order, 'b', 'b', true), groupMoveIndex(order, 'z', 'a', true)]).toEqual([null, null, null, null]);
  });
});

describe('readDrag', () => {
  const catalog = [repo('a'), repo('b')];
  it('aceita só o que está no catálogo, sem repetir', () => expect(readDrag('{"ids":["a","a","z"],"from":"x"}', catalog)).toEqual({ ids: ['a'], from: 'x' }));
  it.each([undefined, '', '{', 'null', '3', '{"ids":"a"}', '{"ids":["z"]}'])('recusa %j', (raw) => expect(readDrag(raw, catalog)).toBeNull());
});
