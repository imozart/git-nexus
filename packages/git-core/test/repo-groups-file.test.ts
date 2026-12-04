import { describe, expect, it } from 'vitest';
import { MAX_REPO_GROUPS, applyRepoGroupAction, buildGroupsFile, commonRoot, emptyRepoGroups, matchGroupsFile, parseGroupsFile, pathInside, remoteKey, type GroupsFile, type LocalRepo, type RepoGroups } from '../src/index.js';

describe('nome com emoji no arquivo (#385)', () => {
  it('sai e volta igual, e um nome longo demais é cortado sem partir o emoji', () => {
    const family = '👨‍👩‍👧';
    const file = parseGroupsFile(JSON.stringify({ app: 'gitnexus', kind: 'repo-groups', version: 1, repos: [{ name: 'api', remotes: [] }], groups: [{ name: '💰 Sistema financeiro', repos: [0] }, { name: '🛒'.repeat(59) + family + 'x', repos: [] }], favorites: [] }));
    expect(file.groups.map((g) => g.name)).toEqual(['💰 Sistema financeiro', '🛒'.repeat(59) + family]);
  });
});

describe('remoteKey', () => {
  it.each([
    'https://github.com/Dono/Api.git',
    'https://fulano:segredo@github.com/dono/api',
    'https://token@github.com/dono/api.git/',
    'https://github.com:8443/dono/api.git?private_token=abc#x',
    'ssh://git@github.com:2222/dono/api.git',
    'git@github.com:dono/api.git',
    'github.com:dono/api',
  ])('%s', (u) => expect(remoteKey(u)).toBe('github.com/dono/api'));
  it('subgrupos e projeto sem dono', () => {
    expect(remoteKey('git@gitlab.com:g/sub/api.git')).toBe('gitlab.com/g/sub/api');
    expect(remoteKey('git@servidor:api.git')).toBe('servidor/api');
  });
  it.each(['', 'C:\\servidor\\api.git', 'C:/servidor/api.git', '/srv/api.git', '../api.git', 'file:///srv/api.git', '\\\\maquina\\api.git', 'https://github.com/'])('%s não serve para outra máquina', (u) => expect(remoteKey(u)).toBeNull());
  it('um texto enorme não trava', () => {
    const t0 = Date.now();
    const bars = '/'.repeat(200_000);
    for (const u of ['a'.repeat(200_000), 'a@'.repeat(100_000), `https://${'a:'.repeat(100_000)}`, `https://h/a${bars}b`, `h:a${bars}b`, `https://${bars}`]) remoteKey(u);
    commonRoot([`/a${bars}b`, `/a${bars}c`]);
    pathInside('/a', `/a${bars}b`);
    expect(Date.now() - t0).toBeLessThan(1000);
  });
});

describe('pastas', () => {
  it('a pasta em comum', () => {
    expect(commonRoot(['C:\\dev\\a', 'c:\\Dev\\x\\b'])).toBe('C:\\dev');
    expect(commonRoot(['/home/eu/dev/a'])).toBe('/home/eu/dev');
    expect(commonRoot(['C:\\dev\\a', 'D:\\dev\\a'])).toBe('');
    expect(commonRoot(['C:\\a', 'C:\\b'])).toBe('');
    expect(commonRoot(['/a', '/b'])).toBe('');
    expect(commonRoot(['\\\\wsl$\\Ubuntu\\home\\a', '\\\\wsl$\\Ubuntu\\home\\b'])).toBe('\\\\wsl$\\Ubuntu\\home');
    expect(commonRoot([])).toBe('');
  });
  it('o caminho dentro da raiz', () => {
    expect(pathInside('C:\\dev', 'c:\\DEV\\x\\b')).toBe('x/b');
    expect(pathInside('C:\\dev\\', 'C:\\dev\\a')).toBe('a');
    expect(pathInside('/home/eu', '/home/eu2/a')).toBeNull();
    expect(pathInside('/home/eu', '/home/eu')).toBeNull();
    expect(pathInside('', '/home/eu')).toBeNull();
  });
});

const data = (): RepoGroups => ({ version: 1, favorites: ['b', 'sumiu'], groups: [{ id: 'x', name: 'Backend', repoIds: ['a', 'b', 'sumiu'] }, { id: 'y', name: 'Vazio', repoIds: [] }] });
const catalog = [
  { id: 'solto', name: 'solto', path: 'C:\\outro\\solto' },
  { id: 'a', name: 'api', path: 'C:\\Users\\fulano\\dev\\back\\api' },
  { id: 'b', name: 'web', path: 'C:\\Users\\fulano\\dev\\web' },
];

describe('exportar', () => {
  const r = buildGroupsFile(data(), catalog, { a: ['github.com/d/api'] }, null);
  it('leva grupos, favoritos, caminhos dentro da raiz e remotos, só de quem está em algum grupo', () =>
    expect(r.file).toEqual({ app: 'gitnexus', kind: 'repo-groups', version: 1, repos: [{ name: 'api', path: 'back/api', remotes: ['github.com/d/api'] }, { name: 'web', path: 'web', remotes: [] }], groups: [{ name: 'Backend', repos: [0, 1] }, { name: 'Vazio', repos: [] }], favorites: [1] }));
  it('não leva caminho absoluto nem o nome do usuário', () => {
    expect(r.root).toBe('C:\\Users\\fulano\\dev');
    expect(JSON.stringify(r.file)).not.toMatch(/fulano|C:/);
  });
  it('outra raiz: quem fica de fora vai só pelo remoto, e quem não tem nenhum dos dois é dito', () => {
    const o = buildGroupsFile(data(), catalog, { a: ['github.com/d/api'] }, 'D:\\');
    expect(o.file.repos.map((x) => x.path)).toEqual([undefined, undefined]);
    expect(o.lost).toEqual(['web']);
  });
  it('o que exporta é o que lê', () => expect(parseGroupsFile('\uFEFF' + JSON.stringify(r.file))).toEqual(r.file));
});

describe('ler o arquivo', () => {
  const ok = { app: 'gitnexus', kind: 'repo-groups', version: 1, repos: [], groups: [] };
  it.each(['', '{', 'null', '3', '[]', '{}', JSON.stringify({ ...ok, app: 'x' }), JSON.stringify({ ...ok, kind: 'x' }), JSON.stringify({ ...ok, repos: 1 }), JSON.stringify({ ...ok, version: 2 })])('recusa %s', (s) => expect(() => parseGroupsFile(s)).toThrow());
  it('descarta o que não presta', () => {
    const f = parseGroupsFile(JSON.stringify({ ...ok, repos: [null, { name: 3, path: 'a\\b\\', remotes: ['X/Y', 1, ''] }], groups: [null, { name: ' ' }, { name: ' A   b ', repos: [0, 0, 1, 2, -1, 'x', 0.5] }], favorites: 'x' }));
    expect(f).toEqual({ ...ok, repos: [{ name: '?', remotes: [] }, { name: '?', path: 'a/b', remotes: ['x/y'] }], groups: [{ name: 'A b', repos: [0, 1] }], favorites: [] });
  });
});

describe('casar com os repositórios desta máquina', () => {
  const file = (...repos: GroupsFile['repos']): GroupsFile => ({ app: 'gitnexus', kind: 'repo-groups', version: 1, repos, groups: [], favorites: [] });
  const local = (path: string, ...remotes: string[]): LocalRepo => ({ name: path.split('/').pop()!, path, remotes, known: true });
  const got = (f: GroupsFile, l: LocalRepo[], root = '') => matchGroupsFile(f, l, root).map((m) => (m ? `${m.path}:${m.how}` : null));
  it('pelo remoto, em outra pasta e com outro nome', () => expect(got(file({ name: 'api', path: 'x/api', remotes: ['h/d/api'] }), [local('/eu/outra', 'h/d/api'), local('/eu/api', 'h/d/web')])).toEqual(['/eu/outra:remote']));
  it('por outro remoto em comum (o origin de cada um é o seu fork)', () => expect(got(file({ name: 'api', remotes: ['h/eu/api', 'h/d/api'] }), [local('/y/api', 'h/ela/api', 'h/d/api')])).toEqual(['/y/api:remote']));
  it('pelo caminho dentro da raiz, quando não há remoto para comparar', () => expect(got(file({ name: 'api', path: 'Back/api', remotes: [] }), [local('/eu/back/api'), local('/eu/api')], '/eu')).toEqual(['/eu/back/api:path']));
  it('mesmo caminho com outro remoto não casa sozinho', () => expect(got(file({ name: 'api', path: 'api', remotes: ['h/d/api'] }), [local('/eu/api', 'h/d/outro')], '/eu')).toEqual([null]));
  it('worktrees do mesmo remoto se separam pelo caminho e pelo nome', () =>
    expect(got(file({ name: 'tour', path: 'tour', remotes: ['h/d/t'] }, { name: 'tour-fix', path: 'wt/tour-fix', remotes: ['h/d/t'] }), [local('/eu/wt/tour-fix', 'h/d/t'), local('/outra/tour', 'h/d/t')], '/eu')).toEqual(['/outra/tour:remote', '/eu/wt/tour-fix:remote']));
  it('com dois candidatos iguais não adivinha', () => expect(got(file({ name: 'x', remotes: ['h/d/t'] }), [local('/a/t1', 'h/d/t'), local('/a/t2', 'h/d/t')])).toEqual([null]));
  it('dois do arquivo não ficam com o mesmo daqui', () => expect(got(file({ name: 'x', remotes: ['h/d/t'] }, { name: 'y', remotes: ['h/d/t'] }), [local('/a/t', 'h/d/t')])).toEqual([null, null]));
  it('sem nada em comum fica para a pessoa', () => expect(got(file({ name: 'api', remotes: [] }), [local('/eu/api')])).toEqual([null]));
});

describe('gravar os grupos importados', () => {
  let n = 0;
  const run = (d: RepoGroups, groups: { name: string; repoIds: string[] }[], favorites: string[] = []): RepoGroups => applyRepoGroupAction(d, { type: 'merge', groups, favorites }, () => `n${n++}`);
  it('grupo que já existe ganha os repositórios; o novo entra no fim, na ordem do arquivo', () => {
    const d = run(data(), [{ name: 'Novo', repoIds: ['c'] }, { name: 'BACKEND', repoIds: ['b', 'c'] }], ['a']);
    expect(d.groups.map((g) => [g.name, g.repoIds])).toEqual([['Backend', ['a', 'b', 'sumiu', 'c']], ['Vazio', []], ['Novo', ['c']]]);
    expect(d.favorites).toEqual(['b', 'sumiu', 'a']);
  });
  it('importar de novo não muda nada', () => {
    const d = run(emptyRepoGroups(), [{ name: 'A', repoIds: ['x'] }], ['x']);
    expect(run(d, [{ name: 'A', repoIds: ['x'] }], ['x'])).toEqual(d);
  });
  it('se passar do limite de grupos, nada entra', () => {
    const many = Array.from({ length: MAX_REPO_GROUPS }, (_, i) => ({ name: `g${i}`, repoIds: [] }));
    expect(() => run(data(), many)).toThrow();
  });
});
