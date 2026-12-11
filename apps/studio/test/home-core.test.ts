import { describe, expect, it } from 'vitest';
import type { HealthBrief, RepoSummary, RepositoryMeta } from '@git-nexus/git-core/pure';
import { DEFAULT_HOME_PREFS, RECENT_MAX, cardCount, familyHealth, filterCounts, filterRepos, healthOverview, homeRows, looksLikePath, safeToPull, homeSections, needsAttention, nextSort, parseHomePrefs, rowTargets, sectionTotals, sortRepos, type HomeSummaries } from '../src/entrypoints/renderer/home-core';

const meta = (id: string, name: string, lastOpenedAt = 0): RepositoryMeta => ({ id, name, path: `C:\\r\\${name}`, lastOpenedAt, isWsl: false }) as RepositoryMeta;
const sum = (o: Partial<RepoSummary> = {}): RepoSummary => ({
  branch: 'main', detached: false, upstream: 'origin/main', gone: false, lastFetch: null, ahead: 0, behind: 0, staged: 0, unstaged: 0, untracked: 0, conflicted: 0, lastCommit: null, stash: 0, ...o,
});
const at = (d: number) => ({ subject: 's', author: 'a', date: d });

const repos = [meta('1', 'zeta', 10), meta('2', 'Alfa', 30), meta('3', 'beta', 20), meta('4', 'gama', 5), meta('5', 'delta', 40)];
const sums: HomeSummaries = {
  '1': sum({ behind: 5, lastCommit: at(100) }),
  '2': sum({ unstaged: 2, untracked: 3, branch: 'feat/x', lastCommit: at(300) }),
  '3': sum({ upstream: null, lastCommit: at(200) }),
  '4': { error: 'não é um repositório' },
  // '5': ainda carregando
};
const ids = (l: RepositoryMeta[]) => l.map((r) => r.id).join('');

describe('ordenar a lista da tela inicial', () => {
  it('por última abertura, nome (sem diferenciar maiúscula), alterações, atraso e atividade', () => {
    expect(ids(sortRepos(repos, sums, 'opened', 'desc'))).toBe('52314');
    expect(ids(sortRepos(repos, sums, 'name', 'asc'))).toBe('23541'); // Alfa, beta, delta, gama, zeta
    expect(ids(sortRepos(repos, sums, 'name', 'desc'))).toBe('14532');
    expect(ids(sortRepos(repos, { ...sums, '5': sum({ unstaged: 1 }) }, 'changes', 'desc')).startsWith('25')).toBe(true); // 5 alterações, depois 1
    expect(ids(sortRepos(repos, sums, 'behind', 'desc')).startsWith('1')).toBe(true);
    expect(ids(sortRepos(repos, sums, 'activity', 'desc')).slice(0, 3)).toBe('231');
    expect(ids(sortRepos(repos, sums, 'branch', 'asc')).slice(0, 2)).toBe('23'); // feat/x antes de main (empate de main: pelo nome)
  });

  it('quem ainda não tem dado (carregando ou com erro) vai sempre para o fim, em qualquer direção', () => {
    for (const dir of ['asc', 'desc'] as const) {
      for (const s of ['changes', 'behind', 'activity', 'branch'] as const) expect(ids(sortRepos(repos, sums, s, dir)).slice(-2)).toBe('54'); // empate: pelo nome (delta, gama)
    }
  });

  it('é estável (empate desempata pelo nome) e não altera a lista recebida', () => {
    const copia = [...repos];
    const a = sortRepos(repos, sums, 'behind', 'asc');
    expect(repos).toEqual(copia);
    expect(ids(a)).toBe(ids(sortRepos([...repos].reverse(), sums, 'behind', 'asc')));
  });

  it('clicar no cabeçalho: a mesma coluna inverte, outra começa na direção natural', () => {
    expect(nextSort({ sort: 'name', dir: 'asc' }, 'name')).toEqual({ sort: 'name', dir: 'desc' });
    expect(nextSort({ sort: 'name', dir: 'desc' }, 'name')).toEqual({ sort: 'name', dir: 'asc' });
    expect(nextSort({ sort: 'name', dir: 'asc' }, 'changes')).toEqual({ sort: 'changes', dir: 'desc' });
    expect(nextSort({ sort: 'changes', dir: 'desc' }, 'branch')).toEqual({ sort: 'branch', dir: 'asc' });
  });
});

describe('filtrar a lista da tela inicial', () => {
  it('sem filtro e sem busca, devolve todos', () => expect(filterRepos(repos, sums, [], '')).toEqual(repos));

  it('"só com pendências" mantém o comportamento de antes: alterações, à frente/atrás, branch apagada, e quem ainda não se sabe', () => {
    expect(ids(filterRepos(repos, sums, ['pending'], ''))).toBe('1245'); // 3 está limpo e em dia
    expect(needsAttention(sum())).toBe(false);
    expect(needsAttention(sum({ gone: true }))).toBe(true);
    expect(needsAttention(sum({ ahead: 1 }))).toBe(true);
    expect(needsAttention(undefined)).toBe(true);
  });

  it('"atrás do remoto", "sem upstream" e "com conflito" exigem o resumo', () => {
    expect(ids(filterRepos(repos, sums, ['behind'], ''))).toBe('1');
    expect(ids(filterRepos(repos, sums, ['no-upstream'], ''))).toBe('3');
    expect(ids(filterRepos(repos, { ...sums, '2': sum({ conflicted: 1 }) }, ['conflict'], ''))).toBe('2');
    expect(ids(filterRepos([meta('9', 'x')], {}, ['behind'], ''))).toBe(''); // sem resumo: não dá para afirmar
    expect(ids(filterRepos([meta('9', 'x')], { '9': sum({ detached: true, upstream: null }) }, ['no-upstream'], ''))).toBe(''); // HEAD solto não é "sem upstream"
  });

  it('vários filtros valem juntos e a busca olha nome e caminho', () => {
    expect(ids(filterRepos(repos, sums, ['pending', 'behind'], ''))).toBe('1');
    expect(ids(filterRepos(repos, sums, [], 'ALF'))).toBe('2');
    expect(ids(filterRepos(repos, sums, [], 'c:\\r\\gama'))).toBe('4');
    expect(ids(filterRepos(repos, sums, ['behind'], 'alfa'))).toBe('');
  });
});

describe('saúde na tela inicial (#310)', () => {
  const h = (o: Partial<HealthBrief> = {}): HealthBrief => ({ at: 1, gitBytes: 0, looseBytes: 0, reasons: [], ...o });
  const health = { '1': h({ gitBytes: 50, looseBytes: 40 }), '2': h({ gitBytes: 900, looseBytes: 1, reasons: ['packs'] }), '3': h({ gitBytes: 300, looseBytes: 30, reasons: ['loose'] }) };
  it('ordena por tamanho e por quanto há para compactar; quem não foi analisado vai para o fim, em qualquer direção', () => {
    expect(ids(sortRepos(repos, sums, 'size', 'desc', health))).toBe('23154');
    expect(ids(sortRepos(repos, sums, 'size', 'asc', health))).toBe('13254');
    // quem o app recomenda vem antes, mesmo com menos objetos soltos
    expect(ids(sortRepos(repos, sums, 'gain', 'desc', health))).toBe('32154');
    expect(ids(sortRepos(repos, sums, 'size', 'desc'))).toBe('23541'); // ninguém analisado: pelo nome
  });
  it('"vale otimizar" só mostra quem foi analisado e tem motivo', () => {
    expect(ids(filterRepos(repos, sums, ['optimize'], '', health))).toBe('23');
    expect(filterRepos(repos, sums, ['optimize'], '')).toEqual([]);
  });
  it('worktrees do mesmo repositório usam a medida mais nova', () => {
    const families = { '1': { key: 'k', main: true }, '2': { key: 'k', main: false } };
    const f = familyHealth({ '1': h({ at: 5, gitBytes: 10 }), '2': h({ at: 9, gitBytes: 3 }), '3': h({ gitBytes: 7 }) }, families);
    expect([f['1']!.gitBytes, f['2']!.gitBytes, f['3']!.gitBytes]).toEqual([3, 3, 7]);
    expect(Object.keys(familyHealth({ '2': h() }, families)).sort()).toEqual(['1', '2']);
    expect(familyHealth({}, families)).toEqual({});
  });
});

describe('preferências lembradas', () => {
  it('lê o salvo; valor torto, desconhecido ou ausente volta ao padrão, campo por campo', () => {
    expect(parseHomePrefs(null)).toEqual(DEFAULT_HOME_PREFS);
    expect(parseHomePrefs('{não é json')).toEqual(DEFAULT_HOME_PREFS);
    expect(parseHomePrefs('[1,2]')).toEqual(DEFAULT_HOME_PREFS);
    expect(parseHomePrefs(JSON.stringify({ sort: 'behind', dir: 'asc', density: 'table', filters: ['conflict', 'pending', 'inventado'] }))).toEqual({ sort: 'behind', dir: 'asc', density: 'table', filters: ['pending', 'conflict'], view: 'all', collapsed: [], opened: [] });
    expect(parseHomePrefs(JSON.stringify({ view: 'groups', collapsed: ['fav', 3, 'g:x'], opened: [null, 'k'] }))).toMatchObject({ view: 'groups', collapsed: ['fav', 'g:x'], opened: ['k'] });
    expect(parseHomePrefs(JSON.stringify({ view: 'inventada', collapsed: 'fav' }))).toEqual(DEFAULT_HOME_PREFS);
    expect(parseHomePrefs(JSON.stringify({ sort: 'inventado', density: 'gigante', dir: 'x', filters: 'pending' }))).toEqual(DEFAULT_HOME_PREFS);
    expect(parseHomePrefs(JSON.stringify({ sort: 'name' })).dir).toBe('asc'); // sem direção salva: a natural da coluna
  });
});

describe('seções da lista (favoritos e grupos)', () => {
  const data = { version: 1 as const, favorites: ['3', 'fora'], groups: [{ id: 'x', name: 'Back', repoIds: ['1', '3', 'fora'] }, { id: 'y', name: 'Front', repoIds: ['1'] }, { id: 'z', name: 'Vazio', repoIds: [] }] };
  const show = (...a: Parameters<typeof homeSections>) => homeSections(...a).map((s) => `${s.key}=${ids(s.repos)}`).join(' ');
  it('sem favoritos, a visão "todos" é uma seção só', () => expect(show(repos, { ...data, favorites: [] }, 'all', false)).toBe('rest=12345'));
  it('todos: favoritos no topo, sem repetir', () => expect(show(repos, data, 'all', false)).toBe('fav=3 rest=1245'));
  it('grupos: o repositório aparece em cada grupo; quem não é de grupo nem favorito vai para o fim', () => expect(show(repos, data, 'groups', false)).toBe('fav=3 g:x=13 g:y=1 g:z= none=245'));
  it('com busca ou filtro, grupo sem resultado some', () => expect(show([repos[0]!], data, 'groups', true)).toBe('g:x=1 g:y=1'));
  it('favoritos: só eles; sem nenhum, nada', () => expect([show(repos, data, 'favorites', false), show(repos, { ...data, favorites: [] }, 'favorites', false)]).toEqual(['fav=3', '']));
  it('o resumo conta alterações e atraso, sem contar quem ainda não tem resumo', () => expect(sectionTotals(repos, sums)).toEqual({ total: 5, changed: 1, behind: 1 }));
  it('200 repositórios e 20 grupos: dividir a lista leva bem menos de 100 ms', () => {
    const many = Array.from({ length: 200 }, (_, i) => meta(`r${i}`, `repo-${i}`));
    const groups = Array.from({ length: 20 }, (_, g) => ({ id: `g${g}`, name: `Grupo ${g}`, repoIds: many.filter((_, i) => i % 20 === g || i % 7 === 0).map((r) => r.id) }));
    const t0 = performance.now();
    homeSections(filterRepos(many, {}, [], 'repo-1'), { version: 1, favorites: ['r1'], groups }, 'groups', true);
    expect(performance.now() - t0).toBeLessThan(100);
  });
});

describe('worktrees num cartão só', () => {
  const list = [meta('w1', 'tour-fix'), meta('s', 'solto'), meta('m', 'tour'), meta('w2', 'tour-pr')];
  const fam = { w1: { key: 'k', main: false }, m: { key: 'k', main: true }, w2: { key: 'k', main: false } };
  const show = (rows: ReturnType<typeof homeRows>) => rows.map((w) => `${w.child ? '>' : ''}${w.repo.id}${w.members ? `(${w.members.map((r) => r.id).join()})` : ''}`).join(' ');
  it('a pasta principal representa, no lugar do primeiro da ordem', () => expect(show(homeRows(list, fam, []))).toBe('m(m,w1,w2) s'));
  it('à mostra: os outros vêm logo abaixo', () => expect(show(homeRows(list, fam, ['k']))).toBe('m(m,w1,w2) >w1 >w2 s'));
  it('sem a principal na seção, o primeiro representa', () => expect(show(homeRows(list.filter((r) => r.id !== 'm'), fam, []))).toBe('w1(w1,w2) s'));
  it('um só da família na seção é um cartão comum', () => expect(show(homeRows([list[0]!, list[1]!], fam, []))).toBe('w1 s'));
  it('sem famílias a lista é a mesma', () => expect(show(homeRows(list, {}, ['k']))).toBe('w1 s m w2'));
  it('a ação de um cartão fechado vale para todos; à mostra, só para ele', () => {
    expect(ids(rowTargets(homeRows(list, fam, [])[0]!))).toBe('mw1w2');
    expect(ids(rowTargets(homeRows(list, fam, ['k'])[0]!))).toBe('m');
    expect(ids(rowTargets(homeRows(list, fam, ['k'])[1]!))).toBe('w1');
  });
  it('conta cartões para reservar o espaço', () => expect([cardCount(list, fam), cardCount(list, {})]).toEqual([2, 4]));
});

describe('tela inicial com lateral, chips e saúde (#410)', () => {
  const groups = { favorites: ['2'], groups: [{ id: 'g1', name: 'Checkout', repoIds: ['1', '3'] }, { id: 'g2', name: 'Vazio', repoIds: [] }] };

  it('a busca acha também pela branch atual', () => {
    expect(ids(filterRepos(repos, sums, [], 'feat/'))).toBe('2');
    expect(ids(filterRepos(repos, sums, [], 'FEAT/X'))).toBe('2');
  });

  it('cada chip conta quantos o filtro mostraria sozinho, com a busca valendo', () => {
    expect(filterCounts(repos, sums, '')).toEqual({ pending: 4, behind: 1, 'no-upstream': 1, conflict: 0, optimize: 0 });
    expect(filterCounts(repos, sums, 'zeta')).toEqual({ pending: 1, behind: 1, 'no-upstream': 0, conflict: 0, optimize: 0 });
    const health = { '3': { at: 1, gitBytes: 10, looseBytes: 5, reasons: ['loose' as const] } };
    expect(filterCounts(repos, sums, '', health).optimize).toBe(1);
  });

  it('o texto da busca é um caminho: Windows, rede, WSL, Unix e a pasta pessoal', () => {
    for (const p of ['C:\\projetos\\app', 'd:/src', '\\\\wsl$\\Ubuntu\\home', '/home/ana/app', '~/app', '  C:\\x  ']) expect(looksLikePath(p), p).toBe(true);
    for (const p of ['api', 'feat/login', 'C:', 'origin/main', '']) expect(looksLikePath(p), p).toBe(false);
  });

  it('atualizar sem risco: atrás, sem enviar, sem alteração, com upstream e sem HEAD solto', () => {
    expect(safeToPull(sums['1'])).toBe(true);
    expect(safeToPull(sum({ behind: 2, ahead: 1 }))).toBe(false);
    expect(safeToPull(sum({ behind: 2, staged: 1 }))).toBe(false);
    expect(safeToPull(sum({ behind: 2, detached: true }))).toBe(false);
    expect(safeToPull(sum({ behind: 2, upstream: null }))).toBe(false);
    expect(safeToPull(sums['4'])).toBe(false);
    expect(safeToPull(undefined)).toBe(false);
  });

  it('abertos recentemente: os abertos, do mais recente para trás, até o limite; a ordem escolhida não vale', () => {
    const list = [...repos, meta('6', 'nunca', 0)];
    expect(homeSections(list, groups, 'recent', false).map((s) => ids(s.repos))).toEqual(['52314']);
    const many = Array.from({ length: RECENT_MAX + 5 }, (_, i) => meta(`m${i}`, `r${i}`, i + 1));
    expect(homeSections(many, groups, 'recent', false)[0]!.repos).toHaveLength(RECENT_MAX);
    expect(homeSections([meta('x', 'x', 0)], groups, 'recent', false)).toEqual([]);
  });

  it('um grupo escolhido na lateral: só ele, mesmo vazio, sem favoritos nem "sem grupo"', () => {
    const one = homeSections(repos, groups, 'groups', false, 'g1');
    expect(one.map((s) => [s.key, ids(s.repos)])).toEqual([['g:g1', '13']]);
    expect(homeSections(repos, groups, 'groups', true, 'g2').map((s) => [s.key, s.repos.length])).toEqual([['g:g2', 0]]);
    // grupo que não existe mais: volta a mostrar todos
    expect(homeSections(repos, groups, 'groups', false, 'sumiu').map((s) => s.key)).toEqual(['fav', 'g:g1', 'g:g2', 'none']);
  });

  it('saúde: soma só o que foi medido, conta quem vale otimizar e os saudáveis; maiores primeiro, nunca analisados no fim', () => {
    const health = {
      '1': { at: 1, gitBytes: 100, looseBytes: 40, reasons: ['loose' as const] },
      '2': { at: 1, gitBytes: 300, looseBytes: 0, reasons: [] },
      '3': { at: 1, gitBytes: 200, looseBytes: 10, reasons: ['packs' as const] },
    };
    const o = healthOverview(repos, health);
    expect([o.total, o.loose, o.measured, o.optimize, o.healthy]).toEqual([600, 50, 3, 2, 1]);
    // delta (5) e gama (4) nunca foram analisados: vão para o fim, em ordem de nome
    expect(o.rows.map((r) => `${r.repo.id}:${r.suggestion}`)).toEqual(['2:ok', '3:optimize', '1:optimize', '5:none', '4:none']);
  });
});

