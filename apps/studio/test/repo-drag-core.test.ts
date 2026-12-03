import { describe, expect, it } from 'vitest';
import type { RepositoryMeta } from '@git-nexus/git-core/pure';
import { dropAction, readDrag } from '../src/entrypoints/renderer/repo-drag-core';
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

describe('readDrag', () => {
  const catalog = [repo('a'), repo('b')];
  it('aceita só o que está no catálogo, sem repetir', () => expect(readDrag('{"ids":["a","a","z"],"from":"x"}', catalog)).toEqual({ ids: ['a'], from: 'x' }));
  it.each([undefined, '', '{', 'null', '3', '{"ids":"a"}', '{"ids":["z"]}'])('recusa %j', (raw) => expect(readDrag(raw, catalog)).toBeNull());
});
