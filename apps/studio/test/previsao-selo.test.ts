import { describe, expect, it } from 'vitest';
import { KIND_KEY, forecastView } from '../src/entrypoints/renderer/conflict-forecast-core';

// Previsão de conflito (#298): do resultado do núcleo para o selo da confirmação (cor, ícone e texto).
describe('o selo da previsão de conflito', () => {
  it('sem conflito: verde, com o texto de cada operação', () => {
    expect(forecastView({ state: 'clean', op: 'merge' })).toMatchObject({ tone: 'success', icon: 'check', key: 'fc.clean.merge' });
    expect(forecastView({ state: 'clean', op: 'rebase', steps: 4 })).toMatchObject({ tone: 'success', key: 'fc.clean.rebase', vars: { n: 4 } });
    expect(forecastView({ state: 'clean', op: 'cherry-pick', steps: 2 })).toMatchObject({ key: 'fc.clean.pick' });
    expect(forecastView({ state: 'clean', op: 'merge', nothing: true })).toMatchObject({ key: 'fc.nothing' });
  });

  it('com conflito: âmbar, com quantos arquivos', () => {
    const v = forecastView({ state: 'conflict', op: 'merge', files: [{ path: 'a', kind: 'content' }, { path: 'b', kind: 'rename' }] });
    expect(v).toMatchObject({ tone: 'warn', icon: 'alert', key: 'fc.conflict', vars: { n: 2 } });
  });

  it('sem previsão: cinza, sempre com o motivo', () => {
    expect(forecastView({ state: 'unavailable', op: 'merge', reason: 'old-git', needs: '2.40' })).toMatchObject({ tone: 'neutral', key: 'fc.un.oldGit', vars: { needs: '2.40' } });
    expect(forecastView({ state: 'unavailable', op: 'merge', reason: 'unrelated' }).key).toBe('fc.un.unrelated');
    expect(forecastView({ state: 'unavailable', op: 'merge', reason: 'timeout' }).key).toBe('fc.un.timeout');
    expect(forecastView({ state: 'unavailable', op: 'merge', reason: 'aborted' }).key).toBe('fc.un.aborted');
    expect(forecastView({ state: 'unavailable', op: 'merge', reason: 'error', message: 'x' })).toMatchObject({ key: 'fc.un.error', vars: { msg: 'x' } });
  });

  it('todo tipo de conflito tem nome', () => {
    for (const k of ['content', 'both-added', 'modify-delete', 'rename', 'binary', 'submodule', 'other'] as const) expect(KIND_KEY[k]).toMatch(/^fc\.kind\./);
  });
});
