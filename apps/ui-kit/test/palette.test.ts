import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Paleta, espaços, alturas de linha e escala de texto da #405, lidos do próprio tokens.scss. O contraste segue a WCAG 2.x: todo texto passa de 4,5:1 sobre
// cada camada em que aparece, nos dois temas. Mudar um token sem conferir a legibilidade reprova aqui.
const css = readFileSync(join(__dirname, '..', 'src', 'styles', 'tokens.scss'), 'utf8').replace(/\r\n/g, '\n');
const darkBlock = /:root \{([^}]*)\}/.exec(css)![1]!;
const lightBlock = /:root\[data-theme='light'\] \{([^}]*)\}/.exec(css)![1]!;
const decl = (block: string, name: string) => new RegExp(`--${name}:\\s*([^;]+);`).exec(block)?.[1]?.trim();

type RGB = [number, number, number];
const hex = (h: string): RGB => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as RGB;
/** Cor do token no tema; se o claro não redefine, vale a do escuro. */
const color = (block: string, name: string): RGB => {
  const v = decl(block, name) ?? decl(darkBlock, name);
  expect(v, name).toMatch(/^#[0-9a-f]{6}$/i);
  return hex(v!);
};
const mix = (a: RGB, pct: number, b: RGB): RGB => a.map((v, i) => (v * pct) / 100 + b[i]! * (1 - pct / 100)) as RGB;
const lum = (c: RGB) => {
  const [r, g, b] = c.map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)) as RGB;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: RGB, b: RGB) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
};

const LAYERS = ['gn-chrome', 'gn-bg', 'gn-surface', 'gn-surface-2', 'gn-hover', 'gn-press'];
const TONES: [tone: string, text: string][] = [
  ['gn-accent', 'gn-t-accent'], ['gn-success', 'gn-t-green'], ['gn-warn', 'gn-t-amber'], ['gn-danger', 'gn-t-red'], ['gn-merge', 'gn-t-purple'], ['gn-teal', 'gn-t-teal'],
];
const TINT = 16; // o fundo tingido de selos e letras de status

for (const [theme, block] of Object.entries({ escuro: darkBlock, claro: lightBlock })) {
  const c = (n: string) => color(block, n);
  describe(`contraste da paleta (tema ${theme})`, () => {
    it('texto, texto secundário e apagado passam de 4,5:1 em todas as camadas (moldura, fundo, painel, elevado, mouse em cima, pressionado)', () => {
      for (const txt of ['gn-text', 'gn-text-2', 'gn-muted']) for (const l of LAYERS) expect(contrast(c(txt), c(l)), `${txt} em ${l}`).toBeGreaterThanOrEqual(4.5);
    });

    it('os tons puros (links, estados, ícones com texto) passam de 4,5:1 no fundo, no painel e no elevado', () => {
      for (const [tone] of TONES) for (const l of ['gn-bg', 'gn-surface', 'gn-surface-2']) expect(contrast(c(tone), c(l)), `${tone} em ${l}`).toBeGreaterThanOrEqual(4.5);
      for (const n of ['gn-renamed', 'gn-untracked', 'gn-diff-add-text', 'gn-diff-del-text']) for (const l of ['gn-bg', 'gn-surface']) expect(contrast(c(n), c(l)), `${n} em ${l}`).toBeGreaterThanOrEqual(4.5);
    });

    it(`o texto tingido (--gn-t-*) passa de 4,5:1 sobre o fundo tingido do tom (${TINT}%) em cada camada`, () => {
      for (const [tone, text] of TONES) {
        for (const l of ['gn-bg', 'gn-surface', 'gn-surface-2', 'gn-hover']) expect(contrast(c(text), mix(c(tone), TINT, c(l))), `${text} em ${tone} ${TINT}% sobre ${l}`).toBeGreaterThanOrEqual(4.5);
      }
    });

    it('o texto sobre o azul sólido passa de 4,5:1, e o hover escurece', () => {
      expect(contrast(c('gn-on-accent'), c('gn-accent-solid'))).toBeGreaterThanOrEqual(4.5);
      expect(lum(c('gn-accent-solid-hover'))).toBeLessThan(lum(c('gn-accent-solid')));
    });

    it('o anel de foco e a borda dos controles aparecem (3:1 para o foco, como pede a WCAG para componentes)', () => {
      for (const l of ['gn-bg', 'gn-surface', 'gn-surface-2']) expect(contrast(c('gn-accent'), c(l)), `foco em ${l}`).toBeGreaterThanOrEqual(3);
    });

    // #406: os pares novos dos componentes do kit
    it('selo neutro: texto secundário sobre o cinza tingido (16%) em cada camada', () => {
      for (const l of ['gn-bg', 'gn-surface', 'gn-surface-2', 'gn-hover']) expect(contrast(c('gn-text-2'), mix(c('gn-muted'), TINT, c(l))), `selo neutro sobre ${l}`).toBeGreaterThanOrEqual(4.5);
    });

    it('chip ligado: azul de texto sobre o azul tingido a 16% e, com o mouse em cima, a 22%', () => {
      for (const pct of [16, 22]) for (const l of ['gn-bg', 'gn-surface', 'gn-surface-2']) expect(contrast(c('gn-t-accent'), mix(c('gn-accent'), pct, c(l))), `chip a ${pct}% sobre ${l}`).toBeGreaterThanOrEqual(4.5);
    });

    it('chip desligado: texto secundário e contagem passam no fundo, no mouse em cima e no pressionado', () => {
      for (const l of ['gn-bg', 'gn-surface', 'gn-surface-2', 'gn-hover', 'gn-press']) {
        expect(contrast(c('gn-text-2'), c(l)), `chip em ${l}`).toBeGreaterThanOrEqual(4.5);
        expect(contrast(c('gn-muted'), c(l)), `contagem em ${l}`).toBeGreaterThanOrEqual(4.5);
      }
    });

    it('menu: item destrutivo em vermelho de texto, em repouso e com o mouse em cima (vermelho a 16%)', () => {
      expect(contrast(c('gn-t-red'), c('gn-surface-2'))).toBeGreaterThanOrEqual(4.5);
      expect(contrast(c('gn-t-red'), mix(c('gn-danger'), TINT, c('gn-surface-2')))).toBeGreaterThanOrEqual(4.5);
      expect(contrast(c('gn-text'), c('gn-hover')), 'item comum com o mouse em cima').toBeGreaterThanOrEqual(4.5);
    });

    it('interruptor ligado: a bolinha (texto sobre o azul) passa de 3:1 sobre o azul sólido; desligado, a bolinha aparece no trilho', () => {
      expect(contrast(c('gn-on-accent'), c('gn-accent-solid'))).toBeGreaterThanOrEqual(3);
      expect(contrast(c('gn-text-2'), c('gn-press'))).toBeGreaterThanOrEqual(3);
    });

    it('todo token de cor da #405 existe neste tema', () => {
      for (const n of [...LAYERS, 'gn-border', 'gn-divider', 'gn-text', 'gn-text-2', 'gn-muted', 'gn-on-accent', ...TONES.flat()]) expect(decl(block, n), n).toMatch(/^#[0-9a-f]{6}$/i);
    });
  });
}

describe('camadas em ordem', () => {
  it('escuro: cada camada clareia (moldura < fundo < painel < elevado < mouse em cima < pressionado); a divisória é mais leve que a borda', () => {
    const l = LAYERS.map((n) => lum(color(darkBlock, n)));
    expect(l).toEqual([...l].sort((a, b) => a - b));
    expect(new Set(l).size).toBe(l.length);
    expect(lum(color(darkBlock, 'gn-divider'))).toBeLessThan(lum(color(darkBlock, 'gn-border')));
  });
  it('claro: a moldura é a mais escura, o painel é o mais claro, o mouse em cima e o pressionado escurecem; a divisória é mais leve que a borda', () => {
    const c = (n: string) => lum(color(lightBlock, n));
    expect(c('gn-chrome')).toBeLessThan(c('gn-bg'));
    expect(c('gn-surface')).toBeGreaterThan(c('gn-bg'));
    expect(c('gn-press')).toBeLessThan(c('gn-hover'));
    expect(c('gn-hover')).toBeLessThan(c('gn-surface-2'));
    expect(c('gn-divider')).toBeGreaterThan(c('gn-border'));
  });
});

describe('espaços, alturas de linha e escala de texto', () => {
  it('cinco espaços: 4, 8, 12, 16 e 24 px', () => {
    expect([1, 2, 3, 4, 5].map((i) => decl(darkBlock, `gn-space-${i}`))).toEqual(['4px', '8px', '12px', '16px', '24px']);
  });
  it('linha de lista 28px; de cartão e menu 32px', () => {
    expect(decl(darkBlock, 'gn-row')).toBe('28px');
    expect(decl(darkBlock, 'gn-row-lg')).toBe('32px');
  });
  it('a escala: título 22/700, seção 14/600, texto 12,5/400, rótulo 12/500, grupo 10,5/600, detalhe 11/400', () => {
    const scale = Object.fromEntries(['title', 'section', 'body', 'label', 'group', 'detail'].map((r) => [r, `${decl(darkBlock, `gn-fs-${r}`)}/${decl(darkBlock, `gn-fw-${r}`)}`]));
    expect(scale).toEqual({ title: '22px/700', section: '14px/600', body: '12.5px/400', label: '12px/500', group: '10.5px/600', detail: '11px/400' });
  });
  it('espaço, linha e escala não dependem do tema (o claro não redefine)', () => {
    for (const n of ['gn-space-1', 'gn-space-5', 'gn-row', 'gn-row-lg', 'gn-fs-title', 'gn-fw-body']) expect(decl(lightBlock, n), n).toBeUndefined();
  });
  it('uma classe por papel de texto, lendo os tokens; o grupo vai em maiúsculas', () => {
    for (const r of ['title', 'section', 'body', 'label', 'group', 'detail']) {
      expect(css).toContain(`.gn-type-${r} { font-size: var(--gn-fs-${r}); font-weight: var(--gn-fw-${r});`);
    }
    expect(css).toMatch(/\.gn-type-group \{[^}]*text-transform: uppercase;/);
  });
});
