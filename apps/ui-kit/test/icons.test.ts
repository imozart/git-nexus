import { describe, expect, it } from 'vitest';
import { ICONS } from '../src/components/icons';

// Um ponto feito de um traço quase sem tamanho (`v.01`) tem só a largura do traço: 1,8 em 24, ou 0,9 px no ícone pequeno. Some na tela (#384).
describe('ícones: nenhum ponto invisível', () => {
  it.each(Object.entries(ICONS).map(([name, paths]) => [name, paths.join(' ')] as const))('%s', (_name, d) => {
    const strokes = d.split(/(?=M)/).map((s) => s.trim());
    for (const s of strokes) {
      const m = /^M[\d.]+ [\d.]+[vh](-?[\d.]+)$/.exec(s);
      if (m) expect(Math.abs(Number(m[1])), s).toBeGreaterThanOrEqual(1);
    }
  });
});
