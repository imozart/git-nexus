import { describe, expect, it } from 'vitest';
import { BODY_LIMITS, PANELS, bandOf } from '../src/entrypoints/renderer/width-core';

describe('faixas de largura', () => {
  const l = { compact: 1100, narrow: 800 };
  it('vira exatamente no limite', () => {
    expect([1100, 1099, 800, 799].map((w) => bandOf(w, l))).toEqual(['wide', 'compact', 'compact', 'narrow']);
  });
  it('escondido (0) não é estreito', () => {
    expect(bandOf(0, l)).toBe('wide');
  });
  it('os painéis encolhem com a faixa e sempre sobra espaço para o diff (janela mínima de teste: 760 px, menos a barra da esquerda)', () => {
    expect(PANELS.wide.files + PANELS.wide.commit).toBeGreaterThan(PANELS.compact.files + PANELS.compact.commit);
    for (const body of [652, BODY_LIMITS.narrow, BODY_LIMITS.compact, 1392]) {
      const p = PANELS[bandOf(body, BODY_LIMITS)];
      expect(body - p.files - p.commit, String(body)).toBeGreaterThanOrEqual(260);
    }
  });
});
