import { describe, expect, it } from 'vitest';
import { FIRST_RUN_STEPS, isRepoAddress, shouldOpenFirstRun, stepMark } from '../src/entrypoints/renderer/first-run-core';

// Primeiro uso em etapas (#422): quando abre, as marcas da coluna e o que conta como endereço de repositório.
describe('shouldOpenFirstRun', () => {
  it('abre só para quem chega (nada guardado) e só com o Git certo', () => {
    expect(shouldOpenFirstRun({ savedLocale: null, asked: null, gitOk: true })).toBe(true);
    expect(shouldOpenFirstRun({ savedLocale: null, asked: null, gitOk: false })).toBe(false);
  });
  it('quem já viu (ou atualiza de uma versão anterior, com o idioma guardado) não vê de novo', () => {
    expect(shouldOpenFirstRun({ savedLocale: null, asked: '1', gitOk: true })).toBe(false);
    expect(shouldOpenFirstRun({ savedLocale: 'pt-BR', asked: null, gitOk: true })).toBe(false);
    expect(shouldOpenFirstRun({ savedLocale: 'system', asked: null, gitOk: true })).toBe(false);
  });
});

describe('etapas', () => {
  it('idioma e tema, Git e time, nessa ordem', () => {
    expect([...FIRST_RUN_STEPS]).toEqual(['look', 'git', 'team']);
  });
  it('antes da atual: feita; a atual; depois: por vir', () => {
    expect([0, 1, 2].map((i) => stepMark(i, 1))).toEqual(['done', 'current', 'todo']);
  });
});

describe('isRepoAddress', () => {
  it.each(['https://github.com/empresa/times.git', 'http://git.empresa.local/times', 'ssh://git@git.empresa.com/plataforma/times.git', 'git@github.com:empresa/times.git', 'git://servidor/times', 'file:///C:/times/times.git'])(
    '%s é endereço (clona antes de entrar)',
    (s) => expect(isRepoAddress(s)).toBe(true),
  );
  it.each(['C:\\times\\pagamentos\\.gitnexus-time.json', 'C:/times/pagamentos', '/home/ana/times', '\\\\servidor\\times', 'times', '', 'https://', 'git@:x'])(
    '%s não é (é arquivo, pasta ou incompleto)',
    (s) => expect(isRepoAddress(s)).toBe(false),
  );
});
