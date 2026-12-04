import { describe, expect, it } from 'vitest';
import { MAX_GROUP_NAME, MAX_REPO_GROUPS, applyRepoGroupAction, cutName, dropFromRepoGroups, emptyRepoGroups, freeGroupName, nameLength, parseRepoGroups, setsNotInGroups, type RepoGroupAction, type RepoGroups } from '../src/index.js';

const run = (d: RepoGroups, ...list: RepoGroupAction[]): RepoGroups => list.reduce((s, a, i) => applyRepoGroupAction(s, a, () => `g${s.groups.length + i}`), d);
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
    expect(applyRepoGroupAction(emptyRepoGroups(), { type: 'create', name: '  Meu   grupo ', repoIds: ['a', 'a'] }, () => 'n').groups).toEqual([{ id: 'n', name: 'Meu grupo', repoIds: ['a'] }]);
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

it('replace troca o conteúdo do grupo', () => {
  expect(run(two(), { type: 'replace', id: 'x', repoIds: ['c', 'c', 'd'] }).groups[0]).toEqual({ id: 'x', name: 'Backend', repoIds: ['c', 'd'] });
  expect(() => run(two(), { type: 'replace', id: 'sumiu', repoIds: [] })).toThrow();
});

describe('criar arrastando e desfazer (#385)', () => {
  it('criar com origem tira os repositórios de lá, numa mudança só', () => {
    const d = run(two(), { type: 'create', name: 'Novo grupo', repoIds: ['b', 'z'], from: 'x' });
    expect(d.groups.map((g) => `${g.name}:${g.repoIds.join('')}`)).toEqual(['Backend:a', 'Front:c', 'Novo grupo:bz']);
  });
  it('origem que sumiu ou nome repetido: nada muda', () => {
    expect(() => run(two(), { type: 'create', name: 'Novo', repoIds: ['b'], from: 'sumiu' })).toThrow(/não existe mais/);
    expect(() => run(two(), { type: 'create', name: 'front', repoIds: ['b'], from: 'x' })).toThrow(/Já existe/);
  });
  it('nome livre: "Novo grupo", "Novo grupo 2"… sem ligar para maiúsculas, e sem passar do limite', () => {
    const d = run(emptyRepoGroups(), { type: 'create', name: 'novo GRUPO' }, { type: 'create', name: 'Novo grupo 2' });
    expect([freeGroupName(emptyRepoGroups(), '  Novo   grupo '), freeGroupName(d, 'Novo grupo')]).toEqual(['Novo grupo', 'Novo grupo 3']);
    const long = 'x'.repeat(MAX_GROUP_NAME);
    const taken = run(emptyRepoGroups(), { type: 'create', name: long });
    expect(freeGroupName(taken, long)).toBe(`${'x'.repeat(MAX_GROUP_NAME - 2)} 2`);
  });
  it('desfazer volta ao estado anterior exato, mas só se nada mudou depois', () => {
    const before = two();
    const after = run(before, { type: 'create', name: 'Novo grupo', repoIds: ['b'], from: 'x' }, { type: 'favorite', repoId: 'c', on: true });
    expect(run(after, { type: 'restore', data: before, expect: after })).toEqual(before);
    const later = run(after, { type: 'rename', id: 'x', name: 'Back' });
    expect(() => run(later, { type: 'restore', data: before, expect: after })).toThrow(/mudaram depois/);
  });
  it('desfazer com lixo não quebra o arquivo', () => {
    expect(run(two(), { type: 'restore', data: { groups: 'x' } as never, expect: two() })).toEqual(emptyRepoGroups());
  });
});

describe('mudar a ordem arrastando (#385)', () => {
  const four = (): RepoGroups => ({ version: 1, favorites: [], groups: ['a', 'b', 'c', 'd'].map((id) => ({ id, name: id.toUpperCase(), repoIds: [] })) });
  const order = (d: RepoGroups): string => d.groups.map((g) => g.id).join('');
  it('põe o grupo em qualquer posição', () => {
    expect(order(run(four(), { type: 'moveTo', id: 'a', index: 2 }))).toBe('bcad');
    expect(order(run(four(), { type: 'moveTo', id: 'd', index: 0 }))).toBe('dabc');
    expect(order(run(four(), { type: 'moveTo', id: 'b', index: 3 }))).toBe('acdb');
  });
  it('fora das pontas fica na ponta; a mesma posição não muda nada', () => {
    expect(order(run(four(), { type: 'moveTo', id: 'a', index: 99 }))).toBe('bcda');
    expect(order(run(four(), { type: 'moveTo', id: 'c', index: -5 }))).toBe('cabd');
    const d = four();
    expect(run(d, { type: 'moveTo', id: 'c', index: 2 })).toBe(d);
  });
  it('um grupo que não existe é recusado', () => expect(() => run(four(), { type: 'moveTo', id: 'z', index: 0 })).toThrow(/não existe mais/));
});

describe('nome com emoji (#385)', () => {
  const family = '👨‍👩‍👧';
  const flag = '🏳️‍🌈';
  const thumb = '👍🏽';
  it('um emoji conta como 1, mesmo feito de várias partes', () => {
    expect([family, flag, thumb, '💰', 'é', 'é'].map(nameLength)).toEqual([1, 1, 1, 1, 1, 1]);
    expect(nameLength('💰 Sistema financeiro')).toBe(20);
  });
  it('cortar nunca parte um emoji ao meio', () => {
    expect(cutName(`ab${family}${flag}`, 3)).toBe(`ab${family}`);
    expect(cutName(thumb.repeat(5), 2)).toBe(thumb.repeat(2));
    expect(cutName('curto', 60)).toBe('curto');
  });
  it('o limite é em caracteres visíveis: 60 emojis compostos cabem, 61 não', () => {
    const ok = family.repeat(MAX_GROUP_NAME);
    expect(ok.length).toBeGreaterThan(MAX_GROUP_NAME * 5);
    expect(run(emptyRepoGroups(), { type: 'create', name: ok }).groups[0]!.name).toBe(ok);
    expect(() => run(emptyRepoGroups(), { type: 'create', name: ok + '💰' })).toThrow(/até 60 caracteres/);
  });
  it('renomear com emoji e acentos; o mesmo nome escrito de outro jeito (é composto) conta como repetido', () => {
    const d = run(two(), { type: 'rename', id: 'x', name: '  💰   Sistema   financeiro ' });
    expect(d.groups[0]!.name).toBe('💰 Sistema financeiro');
    const accents = run(two(), { type: 'rename', id: 'y', name: 'Café' });
    expect(() => run(accents, { type: 'rename', id: 'x', name: 'Café' })).toThrow(/Já existe/);
  });
  it('arquivo gravado com nome longo demais: corta sem partir o emoji', () => {
    const name = 'x'.repeat(MAX_GROUP_NAME - 1) + family + 'resto';
    expect(parseRepoGroups({ version: 1, groups: [{ id: 'a', name, repoIds: [] }] }).data.groups[0]!.name).toBe('x'.repeat(MAX_GROUP_NAME - 1) + family);
  });
  it('nome livre a partir de um nome com emoji no limite', () => {
    const name = '🚀'.repeat(MAX_GROUP_NAME);
    expect(freeGroupName(run(emptyRepoGroups(), { type: 'create', name }), name)).toBe(`${'🚀'.repeat(MAX_GROUP_NAME - 2)} 2`);
  });
});

describe('conjuntos da pesquisa viram grupos', () => {
  const names = (d: RepoGroups) => d.groups.map((g) => `${g.name}:${g.repoIds.join('')}`);
  const sets = [{ name: ' Mobile ', ids: ['m', 'n'] }, { name: 'backend', ids: ['b', 'a'] }, { name: 'Front', ids: ['z'] }];
  const done = run(two(), { type: 'importSets', sets });
  it('mesmo conteúdo; nome livre entra; igual já existe; nome ocupado com outro conteúdo vira "(2)"', () => expect(names(done)).toEqual(['Backend:ab', 'Front:c', 'Mobile:mn', 'Front (2):z']));
  it('os favoritos ficam e cada grupo novo tem um id só dele', () => {
    expect(done.favorites).toEqual(['a']);
    let n = 0;
    expect(applyRepoGroupAction(emptyRepoGroups(), { type: 'importSets', sets }, () => `id${n++}`).groups.map((g) => g.id)).toEqual(['id0', 'id1', 'id2']);
  });
  it('repetir não cria de novo, e nada fica de fora', () => {
    expect(run(done, { type: 'importSets', sets })).toEqual(done);
    expect(setsNotInGroups(done, sets)).toEqual([]);
  });
  it('um nome no tamanho máximo e já ocupado continua dentro do limite', () => {
    const long = 'x'.repeat(MAX_GROUP_NAME);
    const d = run(emptyRepoGroups(), { type: 'create', name: long, repoIds: ['a'] }, { type: 'importSets', sets: [{ name: long, ids: ['b'] }] });
    expect(d.groups[1]!.name).toBe(`${'x'.repeat(MAX_GROUP_NAME - 4)} (2)`);
    expect(parseRepoGroups(d).data).toEqual(d);
  });
  it('no limite de grupos, o que não coube é dito', () => {
    const full: RepoGroups = { version: 1, favorites: [], groups: Array.from({ length: MAX_REPO_GROUPS - 1 }, (_, i) => ({ id: `i${i}`, name: `n${i}`, repoIds: [] })) };
    const d = run(full, { type: 'importSets', sets });
    expect(d.groups).toHaveLength(MAX_REPO_GROUPS);
    expect(setsNotInGroups(d, sets).map((s) => s.name)).toEqual(['backend', 'Front']);
  });
  it('lixo é ignorado', () => {
    for (const v of [undefined, null, 'x', [null, 3, { name: ' ' }, { ids: ['a'] }]]) expect(run(two(), { type: 'importSets', sets: v as never })).toEqual(two());
    expect(run(emptyRepoGroups(), { type: 'importSets', sets: [{ name: 'A', ids: 'x' as never }] }).groups[0]!.repoIds).toEqual([]);
  });
});
