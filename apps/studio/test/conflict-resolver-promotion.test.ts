import { describe, expect, it } from 'vitest';
import { LEGACY_LOG_MAX, OLD_RESOLVER_REMOVED_IN, appendLegacyUse, legacyReport, parseLegacyLog, useNewResolver } from '../src/entrypoints/renderer/conflict-resolver-core';
import { NO_BLANKS, blanksOf, canBlankBetween, hasTyped, swapSides, togglePick, withBlanks, type Blanks } from '../src/entrypoints/renderer/merge-resolver-core';
import type { PickedLine } from '@git-nexus/git-core/pure';

// Issue #299: o resolvedor novo vira o padrão, com a tela antiga como rede de segurança, e o cartão ganha a linha em branco entre os dois lados.

describe('migração da preferência', () => {
  it('quem nunca mexeu passa para a tela nova', () => {
    expect(useNewResolver(null)).toBe(true);
  });
  it('quem ligou a tela nova continua nela', () => {
    expect(useNewResolver('1')).toBe(true);
  });
  it('quem escolheu explicitamente a tela antiga (o "0" gravado) continua nela', () => {
    expect(useNewResolver('0')).toBe(false);
  });
  it('a tela antiga sai numa versão marcada', () => {
    expect(OLD_RESOLVER_REMOVED_IN).toMatch(/^\d+\.\d+$/);
  });
});

describe('registro local de quem volta para a tela antiga', () => {
  it('lê só datas; o que estiver estragado vira registro vazio', () => {
    expect(parseLegacyLog(null)).toEqual([]);
    expect(parseLegacyLog('{x')).toEqual([]);
    expect(parseLegacyLog('{"a":1}')).toEqual([]);
    expect(parseLegacyLog('["2026-12-09T10:00:00.000Z", 3, null]')).toEqual(['2026-12-09T10:00:00.000Z']);
  });
  it(`guarda só os últimos ${LEGACY_LOG_MAX}`, () => {
    let log: string[] = [];
    for (let i = 0; i < LEGACY_LOG_MAX + 7; i++) log = appendLegacyUse(log, `d${i}`);
    expect(log).toHaveLength(LEGACY_LOG_MAX);
    expect(log[0]).toBe('d7');
    expect(log.at(-1)).toBe(`d${LEGACY_LOG_MAX + 6}`);
  });
  it('o texto para a issue traz motivo, versão e vezes, sem caminho de arquivo', () => {
    const labels = { title: 'Voltei', reason: 'Motivo', version: 'Versão', uses: 'Vezes' };
    const text = legacyReport({ reason: '  faltou juntar  ', version: '1.34.0', uses: 2 }, labels);
    expect(text).toBe('## Voltei\n\n**Motivo:** faltou juntar\n**Versão:** 1.34.0\n**Vezes:** 2');
    expect(legacyReport({ reason: '', version: '1.34.0', uses: 1 }, labels)).toContain('**Motivo:** -');
  });
});

describe('linhas em branco "de botão": antes, entre as duas e depois', () => {
  const mine = (line: number): PickedLine => ({ from: 'mine', line });
  const theirs = (line: number): PickedLine => ({ from: 'theirs', line });
  const blank: PickedLine = { from: 'typed', text: '' };
  const B = (before: boolean, between: boolean, after: boolean): Blanks => ({ before, between, after });

  it('"entre" entra entre o último de um lado e o primeiro do outro, nos dois sentidos', () => {
    expect(withBlanks([mine(1), mine(2), theirs(5)], B(false, true, false))).toEqual([mine(1), mine(2), blank, theirs(5)]);
    expect(withBlanks([theirs(5), mine(1)], B(false, true, false))).toEqual([theirs(5), blank, mine(1)]);
  });
  it('"antes" e "depois" valem com um lado só e com os três ligados', () => {
    expect(withBlanks([mine(1)], B(true, false, true))).toEqual([blank, mine(1), blank]);
    expect(withBlanks([mine(1), theirs(2)], B(true, true, true))).toEqual([blank, mine(1), blank, theirs(2), blank]);
  });
  it('reconhece cada lugar e devolve a escolha sem elas', () => {
    expect(blanksOf([blank, mine(1), blank, theirs(2), blank])).toEqual({ before: true, between: true, after: true, plain: [mine(1), theirs(2)] });
    expect(blanksOf([mine(1), blank])).toMatchObject({ before: false, between: false, after: true });
    expect(blanksOf(undefined)).toEqual({ before: false, between: false, after: false, plain: [] });
  });
  it('tira de novo e não duplica', () => {
    const on = withBlanks([mine(1), theirs(5)], B(true, true, true));
    expect(withBlanks(on, B(true, true, true))).toEqual(on);
    expect(withBlanks(on, NO_BLANKS)).toEqual([mine(1), theirs(5)]);
  });
  it('"entre" não entra com um lado só, com linha da base ou com os lados misturados', () => {
    expect(canBlankBetween([mine(1), mine(2)])).toBe(false);
    expect(canBlankBetween([mine(1), { from: 'base', line: 0 }, theirs(2)])).toBe(false);
    expect(canBlankBetween([mine(1), theirs(2), mine(3)])).toBe(false);
    expect(withBlanks([mine(1), theirs(2), mine(3)], B(false, true, false))).toEqual([mine(1), theirs(2), mine(3)]);
  });
  it('nada entra numa escolha com linha digitada, nem numa escolha vazia', () => {
    expect(withBlanks([mine(1), { from: 'typed', text: 'x' }], B(true, false, true))).toEqual([mine(1), { from: 'typed', text: 'x' }]);
    expect(withBlanks([], B(true, false, true))).toEqual([]);
  });
  it('uma linha vazia fora desses lugares, ou com espaço, é digitação', () => {
    expect(hasTyped([mine(1), blank, mine(2)])).toBe(true);
    expect(hasTyped([mine(1), { from: 'typed', text: ' ' }, theirs(2)])).toBe(true);
    expect(hasTyped([blank, blank, mine(1)])).toBe(true);
    expect(hasTyped([blank, mine(1), blank, theirs(2), blank])).toBe(false);
  });
  it('continuam ligadas ao marcar e desmarcar linhas; "entre" some quando sobra um lado só', () => {
    let p = withBlanks([mine(1), theirs(5)], B(false, true, true));
    p = togglePick(p, 'theirs', 6);
    expect(p).toEqual([mine(1), blank, theirs(5), theirs(6), blank]);
    p = togglePick(p, 'mine', 1);
    expect(p).toEqual([theirs(5), theirs(6), blank]);
  });
  it('trocar a ordem mantém as linhas em branco nos lugares', () => {
    expect(swapSides([blank, mine(1), blank, theirs(5)], true)).toEqual([blank, theirs(5), blank, mine(1)]);
    expect(swapSides([theirs(5), mine(1)], false)).toEqual([mine(1), theirs(5)]);
    expect(swapSides([mine(1), { from: 'typed', text: 'x' }], true)).toBeNull();
  });
});
