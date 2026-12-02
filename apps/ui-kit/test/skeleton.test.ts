import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { rowsThatFit, skeletonWidth } from '../src/skeleton-core';

const src = join(__dirname, '..', 'src');
const comp = readFileSync(join(src, 'components', 'GnSkeleton.vue'), 'utf8').replace(/\r\n/g, '\n');
const tokens = readFileSync(join(src, 'styles', 'tokens.scss'), 'utf8').replace(/\r\n/g, '\n');

describe('GnSkeleton', () => {
  it('a largura varia entre as linhas, mas é estável na mesma posição', () => {
    const widths = Array.from({ length: 7 }, (_, r) => skeletonWidth(r + 1, 1));
    expect(new Set(widths).size).toBeGreaterThan(4);
    expect(skeletonWidth(3, 2)).toBe(skeletonWidth(3, 2));
    for (const w of widths) expect(w).toMatch(/^\d{2}%$/);
  });

  it('as linhas cabem na área à vista, de 1 até o máximo', () => {
    expect(rowsThatFit(240, 24)).toBe(10);
    expect(rowsThatFit(250, 24)).toBe(10);
    expect(rowsThatFit(0, 24)).toBe(1);
    expect(rowsThatFit(NaN, 24)).toBe(1);
    expect(rowsThatFit(99999, 24)).toBe(60);
  });

  it('é escondido do leitor de tela', () => {
    expect(comp).toMatch(/class="gn-skel"[^>]*aria-hidden="true"/);
  });

  it('o reflexo só mexe em transform, usa o token do laço e para fora da área com movimento reduzido', () => {
    expect(comp).toContain('animation: gn-shimmer var(--gn-motion-loop) linear infinite;');
    expect(comp).toMatch(/&::after \{[^}]*transform: translateX\(-100%\);/);
    expect(comp).toContain('opacity: var(--gn-ind-opacity, 1)');
    expect(tokens).toContain('@keyframes gn-shimmer { to { transform: translateX(100%); } }');
  });
});
