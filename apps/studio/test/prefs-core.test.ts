import { describe, expect, it } from 'vitest';
import { MAX_REOPEN, OPTIONAL_CONFIRMS, parseConfirmOff, parseFetchMinutes, parseOpenTabs, parseStartIn, parseUiDensity } from '../src/entrypoints/renderer/prefs-core';

describe('preferências de Geral e Aparência', () => {
  it('intervalo da busca: só os da lista; o resto é 5', () => {
    expect(parseFetchMinutes('15')).toBe(15);
    for (const bad of [null, '', '0', '2', '-1', '5.0', 'x']) expect(parseFetchMinutes(bad)).toBe(5);
  });

  it('iniciar em e densidade: valor estranho volta ao padrão', () => {
    expect([parseStartIn('last'), parseStartIn('home'), parseStartIn(null), parseStartIn('x')]).toEqual(['last', 'home', 'home', 'home']);
    expect([parseUiDensity('comfortable'), parseUiDensity(null), parseUiDensity('x')]).toEqual(['comfortable', 'compact', 'compact']);
  });

  it('confirmações: só as que têm volta podem ser desligadas', () => {
    expect(OPTIONAL_CONFIRMS).toEqual(['discard', 'commitOps']);
    expect(parseConfirmOff('discard')).toEqual(['discard']);
    expect(parseConfirmOff('deleteBranch,forcePush,commitOps')).toEqual(['commitOps']);
    expect(parseConfirmOff(null)).toEqual([]);
  });

  it('abas da última vez: sem repetição, com limite e só a ativa que está na lista', () => {
    expect(parseOpenTabs('{"ids":["a","b","a"],"active":"b"}')).toEqual({ ids: ['a', 'b'], active: 'b' });
    expect(parseOpenTabs('{"ids":["a"],"active":"z"}')).toEqual({ ids: ['a'], active: null });
    expect(parseOpenTabs(JSON.stringify({ ids: Array.from({ length: 30 }, (_, i) => `r${i}`) })).ids).toHaveLength(MAX_REOPEN);
    for (const bad of [null, '', 'x', 'null', '[]', '{"ids":5}']) expect(parseOpenTabs(bad)).toEqual({ ids: [], active: null });
  });
});
