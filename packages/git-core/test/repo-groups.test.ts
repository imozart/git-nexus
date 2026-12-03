import { describe, expect, it } from 'vitest';
import { MAX_GROUP_NAME, MAX_REPO_GROUPS, applyRepoGroupAction, dropFromRepoGroups, emptyRepoGroups, parseRepoGroups, type RepoGroupAction, type RepoGroups } from '../src/index.js';

const run = (d: RepoGroups, ...list: RepoGroupAction[]): RepoGroups => list.reduce((s, a, i) => applyRepoGroupAction(s, a, `g${s.groups.length + i}`), d);
const two = (): RepoGroups => ({ version: 1, favorites: ['a'], groups: [{ id: 'x', name: 'Backend', repoIds: ['a', 'b'] }, { id: 'y', name: 'Front', repoIds: ['c'] }] });

describe('parseRepoGroups', () => {
  it('vazio, torto ou de outro tipo vira um estado vazio', () => {
    for (const v of [undefined, null, 'x', 3, [], { groups: 'x', favorites: 1 }]) expect(parseRepoGroups(v)).toEqual({ data: emptyRepoGroups(), newer: false });
  });
  it('lê o que gravou', () => expect(parseRepoGroups(JSON.parse(JSON.stringify(two()))).data).toEqual(two()));
  it('descarta grupo sem nome, sem id ou com nome repetido, e ids repetidos', () => {
    const d = parseRepoGroups({ version: 1, favorites: ['a', 'a', 1, ''], groups: [{ id: 'x', name: ' Backend ', repoIds: ['a', 'a', 2] }, { id: 'z', name: 'BACKEND', repoIds: [] }, { id: 'w', name: ' ' }, { name: 'sem id' }, null] }).data;
    expect(d).toEqual({ version: 1, favorites: ['a'], groups: [{ id: 'x', name: 'Backend', repoIds: ['a'] }] });
  });
  it('avisa quando o arquivo é de uma versão mais nova', () => expect(parseRepoGroups({ ...two(), version: 2 }).newer).toBe(true));
});

describe('applyRepoGroupAction', () => {
  it('favorita uma vez só e desfavorita', () => {
    const on = run(emptyRepoGroups(), { type: 'favorite', repoId: 'a', on: true }, { type: 'favorite', repoId: 'a', on: true });
    expect(on.favorites).toEqual(['a']);
    expect(run(on, { type: 'favorite', repoId: 'a', on: false }).favorites).toEqual([]);
  });
  it('cria com os repositórios, limpa o nome e recusa vazio, longo e repetido', () => {
    expect(applyRepoGroupAction(emptyRepoGroups(), { type: 'create', name: '  Meu   grupo ', repoIds: ['a', 'a'] }, 'n').groups).toEqual([{ id: 'n', name: 'Meu grupo', repoIds: ['a'] }]);
    for (const name of ['', '   ', 'x'.repeat(MAX_GROUP_NAME + 1), 'backend']) expect(() => run(two(), { type: 'create', name }), name).toThrow();
  });
  it('tem limite de grupos', () => {
    const full: RepoGroups = { version: 1, favorites: [], groups: Array.from({ length: MAX_REPO_GROUPS }, (_, i) => ({ id: `i${i}`, name: `n${i}`, repoIds: [] })) };
    expect(() => run(full, { type: 'create', name: 'mais um' })).toThrow();
  });
  it('renomeia (o próprio nome com outra caixa vale) e recusa o de outro grupo', () => {
    expect(run(two(), { type: 'rename', id: 'x', name: 'BACKEND' }).groups[0]!.name).toBe('BACKEND');
    expect(() => run(two(), { type: 'rename', id: 'x', name: 'front' })).toThrow();
  });
  it('apagar o grupo não mexe nos favoritos nem nos outros grupos', () => {
    const d = run(two(), { type: 'delete', id: 'x' });
    expect([d.favorites, d.groups.map((g) => g.id)]).toEqual([['a'], ['y']]);
  });
  it('move e para nas pontas', () => {
    expect(run(two(), { type: 'move', id: 'y', by: -1 }).groups.map((g) => g.id)).toEqual(['y', 'x']);
    expect(run(two(), { type: 'move', id: 'x', by: -1 }, { type: 'move', id: 'y', by: 1 })).toEqual(two());
  });
  it('um repositório pode estar em mais de um grupo', () => {
    const d = run(two(), { type: 'assign', id: 'y', repoIds: ['a', 'c'], on: true });
    expect(d.groups.map((g) => g.repoIds)).toEqual([['a', 'b'], ['c', 'a']]);
    expect(run(d, { type: 'assign', id: 'x', repoIds: ['a', 'zz'], on: false }).groups[0]!.repoIds).toEqual(['b']);
  });
  it('transferir move de um grupo para outro; sem origem só põe, sem destino só tira', () => {
    const ids = (d: RepoGroups) => d.groups.map((g) => g.repoIds.join(''));
    expect(ids(run(two(), { type: 'transfer', repoIds: ['a'], from: 'x', to: 'y' }))).toEqual(['b', 'ca']);
    expect(ids(run(two(), { type: 'transfer', repoIds: ['a'], to: 'y' }))).toEqual(['ab', 'ca']);
    expect(ids(run(two(), { type: 'transfer', repoIds: ['a', 'b'], from: 'x' }))).toEqual(['', 'c']);
    expect(run(two(), { type: 'transfer', repoIds: ['a'], from: 'x', to: 'x' })).toEqual(two());
    expect(() => run(two(), { type: 'transfer', repoIds: ['a'], from: 'sumiu', to: 'y' })).toThrow();
  });
  it('um grupo que não existe mais e uma ação desconhecida são recusados', () => {
    for (const a of [{ type: 'rename', id: 'q', name: 'z' }, { type: 'delete', id: 'q' }, { type: 'move', id: 'q', by: 1 }, { type: 'assign', id: 'q', repoIds: [], on: true }, { type: 'outra' }]) expect(() => run(two(), a as RepoGroupAction)).toThrow();
  });
  it('não altera o estado recebido', () => {
    const d = two();
    run(d, { type: 'assign', id: 'x', repoIds: ['z'], on: true }, { type: 'move', id: 'x', by: 1 }, { type: 'favorite', repoId: 'z', on: true });
    expect(d).toEqual(two());
  });
});

it('sair do catálogo tira o repositório dos favoritos e dos grupos', () => {
  expect(dropFromRepoGroups(two(), 'a')).toEqual({ version: 1, favorites: [], groups: [{ id: 'x', name: 'Backend', repoIds: ['b'] }, { id: 'y', name: 'Front', repoIds: ['c'] }] });
});
