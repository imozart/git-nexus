import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Tokens de elevação, raio, fundo de overlay, camadas e foco: existem nos dois temas quando dependem do tema, e as cores do sistema não mudam.
const css = readFileSync(join(__dirname, '..', 'src', 'styles', 'tokens.scss'), 'utf8').replace(/\r\n/g, '\n');
const block = (sel: string) => {
  const start = css.indexOf(sel + ' {');
  expect(start, sel).toBeGreaterThanOrEqual(0);
  return css.slice(start, css.indexOf('\n}', start));
};
const dark = block(':root');
const light = block(":root[data-theme='light']");
const value = (b: string, name: string) => new RegExp('^\\s*' + name + ':\\s*([^;]+);', 'm').exec(b)?.[1]?.trim();

const ALL = ['--gn-shadow-sm', '--gn-shadow-md', '--gn-shadow-lg', '--gn-backdrop', '--gn-radius-sm', '--gn-radius-lg', '--gn-ring', '--gn-z-popover', '--gn-z-dialog', '--gn-z-palette', '--gn-z-tooltip', '--gn-z-confetti', '--gn-enter'];
const BY_THEME = ['--gn-shadow-sm', '--gn-shadow-md', '--gn-shadow-lg', '--gn-backdrop'];

describe('tokens de elevação e camadas', () => {
  it('todo token novo existe no tema escuro (:root)', () => {
    for (const n of ALL) expect(value(dark, n), n).toBeTruthy();
  });

  it('os que dependem do tema (sombras e fundo de overlay) existem também no claro, mais leves', () => {
    const alpha = (v?: string) => Number(/rgba\(0, 0, 0, ([\d.]+)\)\s*$/.exec(v ?? '')?.[1]);
    for (const n of BY_THEME) {
      expect(value(light, n), n).toBeTruthy();
      expect(alpha(value(light, n)), n).toBeLessThan(alpha(value(dark, n)));
    }
  });

  it('raios, anel, camadas e duração são iguais nos dois temas (não são redefinidos no claro)', () => {
    for (const n of ALL.filter((x) => !BY_THEME.includes(x))) expect(value(light, n), n).toBeUndefined();
  });

  it('as camadas estão em ordem: popover < diálogo < paleta < tooltip < confete', () => {
    const z = ['--gn-z-popover', '--gn-z-dialog', '--gn-z-palette', '--gn-z-tooltip', '--gn-z-confetti'].map((n) => Number(value(dark, n)));
    expect(z).toEqual([...z].sort((a, b) => a - b));
    expect(new Set(z).size).toBe(z.length);
  });

  it('sombra e fundo usam só preto com transparência; o anel só color-mix com o azul de destaque (nenhuma cor nova)', () => {
    for (const b of [dark, light]) for (const n of BY_THEME) expect(value(b, n), n).toMatch(/^(0 \d+px \d+px )?rgba\(0, 0, 0, [\d.]+\)$/);
    expect(value(dark, '--gn-ring')).toBe('0 0 0 3px color-mix(in srgb, var(--gn-accent) 30%, transparent)');
    for (const n of ALL) expect(value(dark, n), n).not.toMatch(/#[0-9a-f]{3,8}\b/i);
  });

  it('keyframes de entrada e movimento reduzido (a duração cai para quase zero)', () => {
    expect(css).toMatch(/@keyframes gn-pop-in \{[^}]*translateY\(8px\)/);
    expect(css).toMatch(/@keyframes gn-fade-in \{/);
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\) \{\s*:root:not\(\[data-reduced-motion='false'\]\) \{ --gn-motion-fast: 0\.01ms;/);
    expect(css).toMatch(/:root\[data-reduced-motion='true'\] \{ --gn-motion-fast: 0\.01ms;/);
    expect(css).toContain('--gn-enter: var(--gn-motion-base);');
    for (const n of ['--gn-motion-fast', '--gn-motion-base', '--gn-motion-slow', '--gn-motion-loop']) expect(css.match(new RegExp(n + ':', 'g'))!.length, n).toBe(3); // padrão + media + atributo
  });
});

// Retrato da paleta da #405 (moldura, fundo, painel, elevado, estados, borda, divisória, texto e tons): mudar uma cor é decisão de projeto, não acidente.
// O contraste de cada par está em palette.test.ts.
describe('paleta da #405', () => {
  const DARK: Record<string, string> = {
    '--gn-chrome': '#111215', '--gn-bg': '#16171b', '--gn-surface': '#1a1c21', '--gn-surface-2': '#22252b', '--gn-hover': '#2a2e35', '--gn-press': '#30343c',
    '--gn-border': '#363b44', '--gn-divider': '#262a31', '--gn-text': '#e6e8eb', '--gn-text-2': '#b4bac4', '--gn-muted': '#979fab',
    '--gn-accent': '#7aa5f5', '--gn-accent-solid': '#3f6fd6', '--gn-accent-solid-hover': '#3866c8', '--gn-on-accent': '#ffffff',
    '--gn-danger': '#e5756f', '--gn-success': '#5fbf85', '--gn-warn': '#d6a54a', '--gn-merge': '#a98bf5', '--gn-teal': '#4fb8b0', '--gn-radius': '6px',
  };
  const LIGHT: Record<string, string> = {
    '--gn-chrome': '#e9ecf0', '--gn-bg': '#f4f5f7', '--gn-surface': '#ffffff', '--gn-surface-2': '#f3f4f7', '--gn-hover': '#e9ecf1', '--gn-press': '#dfe3e9',
    '--gn-border': '#d1d6de', '--gn-divider': '#e3e6eb', '--gn-text': '#1d2127', '--gn-text-2': '#4a525e', '--gn-muted': '#576170',
    '--gn-accent': '#2f63cc', '--gn-accent-solid': '#2f63cc', '--gn-accent-solid-hover': '#2756b4', '--gn-on-accent': '#ffffff',
    '--gn-danger': '#b8372d', '--gn-success': '#1f7a45', '--gn-warn': '#8a5a00', '--gn-merge': '#7044c7', '--gn-teal': '#16726b',
    '--gn-on-success': '#ffffff', '--gn-on-warn': '#ffffff', '--gn-on-danger': '#ffffff', '--gn-mix': '#000000',
  };
  it('tema escuro', () => { for (const [n, v] of Object.entries(DARK)) expect(value(dark, n), n).toBe(v); });
  it('tema claro', () => { for (const [n, v] of Object.entries(LIGHT)) expect(value(light, n), n).toBe(v); });
});

// Anel de foco dos campos de texto (issue #154): borda de destaque + --gn-ring em :focus-visible; nada de cor nova.
describe('foco dos campos de texto', () => {
  const rule = css.slice(css.indexOf('input, textarea, select {'), css.indexOf('::-webkit-scrollbar'));
  it('a regra global tem o anel (box-shadow: var(--gn-ring)) em :focus-visible e mantém a borda de destaque em :focus', () => {
    expect(rule).toContain('&:focus-visible { box-shadow: var(--gn-ring); }');
    expect(rule).toContain('&:focus { outline: none; border-color: var(--gn-accent); }');
  });
  it('sem cor literal no anel nem no foco', () => {
    expect(rule).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(/i);
  });
});
