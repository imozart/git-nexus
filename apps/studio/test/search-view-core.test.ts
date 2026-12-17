// Pesquisa em vários repositórios (#419): as regras puras da tela.
import { describe, expect, it } from 'vitest';
import type { HistoryHit, RepositoryMeta, SearchHit } from '@git-nexus/git-core/pure';
import {
  codeQuery,
  codeTotals,
  groupByFile,
  groupCounts,
  historyQuery,
  indexSummary,
  maskOf,
  matchFiles,
  mergeHistory,
  readViewPrefs,
  reposInScope,
  textMatcher,
  DEFAULT_VIEW_PREFS,
} from '../src/entrypoints/renderer/search-view-core';

const repo = (id: string, name = id) => ({ id, name, path: `C:/r/${name}` }) as RepositoryMeta;
const hit = (file: string, line: number, ranges: Array<[number, number]> = [[0, 1]]): SearchHit => ({ file, line, text: 'x', ranges, before: [], after: [] });

describe('readViewPrefs', () => {
  it('o que não tem o formato certo volta ao padrão; grupos sem repetir', () => {
    expect(readViewPrefs(null)).toEqual(DEFAULT_VIEW_PREFS);
    expect(readViewPrefs([1])).toEqual(DEFAULT_VIEW_PREFS);
    const p = readViewPrefs({ pattern: 'porRegiao', regex: 'sim', tab: 'history', groupIds: ['a', 'a', 3, 'b'], include: '*.ts', revision: '  main ' });
    expect(p).toMatchObject({ pattern: 'porRegiao', regex: false, tab: 'history', groupIds: ['a', 'b'], include: '*.ts', revision: 'main' });
    expect(readViewPrefs({ tab: 'outra' }).tab).toBe('code');
  });
});

describe('onde procurar', () => {
  const catalog = [repo('1'), repo('2'), repo('3')];
  const groups = { groups: [ { id: 'g1', name: 'Checkout', repoIds: ['2', '1', 'fora'] }, { id: 'g2', name: 'Plataforma', repoIds: ['2', '3'] } ] };
  it('sem grupo marcado, todos; com grupos, a união deles na ordem do catálogo; grupo que sumiu não conta', () => {
    expect(reposInScope(catalog, groups, []).map((r) => r.id)).toEqual(['1', '2', '3']);
    expect(reposInScope(catalog, groups, ['g1']).map((r) => r.id)).toEqual(['1', '2']);
    expect(reposInScope(catalog, groups, ['g1', 'g2']).map((r) => r.id)).toEqual(['1', '2', '3']);
    expect(reposInScope(catalog, groups, ['sumiu']).map((r) => r.id)).toEqual(['1', '2', '3']);
    expect(reposInScope(catalog, groups, [], 2)).toHaveLength(2);
  });
  it('o número de cada grupo conta só o que está no catálogo', () => {
    expect([...groupCounts(catalog, groups)]).toEqual([['g1', 2], ['g2', 2]]);
  });
});

describe('a consulta', () => {
  it('Arquivos e Ignorar viram uma máscara só, as de ignorar com "!"', () => {
    expect(maskOf('*.ts, *.vue', 'dist/, node_modules/')).toBe('*.ts, *.vue, !dist/, !node_modules/');
    expect(maskOf('', '!dist/')).toBe('!dist/');
    expect(maskOf(' ', '')).toBe('');
  });
  it('código: opções, máscara e revisão; sem revisão, a cópia de trabalho', () => {
    const p = { ...DEFAULT_VIEW_PREFS, pattern: 'porRegiao', caseSensitive: true, include: '*.ts', exclude: 'dist/' };
    expect(codeQuery(p)).toEqual({ pattern: 'porRegiao', regex: false, caseSensitive: true, wholeWord: false, limit: 300, contextBefore: 0, contextAfter: 0, include: '*.ts, !dist/' });
    expect(codeQuery({ ...p, revision: 'v2.1.0' })).toMatchObject({ scope: 'revision', revision: 'v2.1.0' });
  });
  it('história: o pickaxe com as mesmas opções; com revisão, naquele branch', () => {
    const p = { ...DEFAULT_VIEW_PREFS, pattern: 'porRegiao', wholeWord: true };
    expect(historyQuery(p)).toEqual({ text: 'porRegiao', mode: 'pickaxe', regex: false, caseSensitive: false, wholeWord: true, limit: 30 });
    expect(historyQuery({ ...p, revision: 'main' })).toMatchObject({ scope: 'branch', revision: 'main' });
  });
});

describe('resultados', () => {
  it('agrupa por arquivo e repositório, linhas em ordem; os números do resumo', () => {
    const g = groupByFile([
      { repo: repo('1', 'api'), hits: [hit('a.ts', 31), hit('a.ts', 18, [[0, 1], [3, 4]]), hit('b.vue', 23)] },
      { repo: repo('2', 'web'), hits: [hit('a.ts', 7)] },
    ]);
    expect(g.map((x) => [x.repoName, x.file, x.hits.map((h) => h.line)])).toEqual([
      ['api', 'a.ts', [18, 31]],
      ['api', 'b.vue', [23]],
      ['web', 'a.ts', [7]],
    ]);
    expect(codeTotals(g)).toEqual({ hits: 5, files: 3, repos: 2 });
  });

  it('textMatcher: maiúsculas, palavra inteira, expressão e expressão inválida', () => {
    const base = { pattern: 'regiao', caseSensitive: false, wholeWord: false, regex: false };
    expect(textMatcher(base)!('porRegiao')).toBe(true);
    expect(textMatcher({ ...base, caseSensitive: true })!('porRegiao')).toBe(false);
    expect(textMatcher({ ...base, wholeWord: true })!('porRegiao')).toBe(false);
    expect(textMatcher({ ...base, wholeWord: true })!('a regiao b')).toBe(true);
    expect(textMatcher({ ...base, pattern: 'a.c' })!('abc')).toBe(false);
    expect(textMatcher({ ...base, pattern: 'a.c', regex: true })!('abc')).toBe(true);
    expect(textMatcher({ ...base, pattern: '(', regex: true })).toBeNull();
    expect(textMatcher({ ...base, pattern: '  ' })).toBeNull();
  });

  it('arquivos: o nome que casa antes da pasta que casa, com limite', () => {
    const paths = ['src/regiao/index.ts', 'src/VendasRegiao.vue', 'README.md', 'src/util/porRegiao.ts'];
    const p = { pattern: 'regiao', caseSensitive: false, wholeWord: false, regex: false };
    expect(matchFiles(paths, p)).toEqual(['src/VendasRegiao.vue', 'src/util/porRegiao.ts', 'src/regiao/index.ts']);
    expect(matchFiles(paths, p, 1)).toEqual(['src/VendasRegiao.vue']);
    expect(matchFiles(paths, { ...p, pattern: '' })).toEqual([]);
  });

  it('história de vários repositórios: o mais novo primeiro, com o repositório', () => {
    const h = (hash: string, date: number) => ({ hash, shortHash: hash, date, subject: hash, author: 'Ana', parents: [], refs: [], kind: 'added', added: 1, removed: 0, files: [] }) as HistoryHit;
    const m = mergeHistory([
      { repo: repo('1', 'api'), hits: [h('a', 10), h('b', 30)] },
      { repo: repo('2', 'web'), hits: [h('c', 20)] },
    ]);
    expect(m.map((x) => `${x.repoName}:${x.hash}`)).toEqual(['api:b', 'web:c', 'api:a']);
  });

  it('o índice: prontos, construindo e o total', () => {
    expect(indexSummary([{ state: 'ready' }, { state: 'building' }, { state: 'none' }, { state: 'ready' }])).toEqual({ ready: 2, building: 1, total: 4 });
  });
});
