import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { MAIN_METHODS } from '../src/shared/channels';
import { MATERIAL_TINT, MICA_MIN_BUILD, parseMaterialInput, parseMaterialPref, windowMaterial, windowsBuild, type MaterialSystem } from '../src/shared/window-material';

const src = (...p: string[]) => readFileSync(join(__dirname, '..', ...p), 'utf8');
const win11: MaterialSystem = { platform: 'win32', release: '10.0.26300', nativeFrame: false, reduced: false };

describe('windowMaterial', () => {
  it('Windows 11 22H2 ou mais novo: Mica, ligado só no automático', () => {
    expect(windowMaterial(win11, 'auto')).toEqual({ active: true, kind: 'mica', blocked: null });
    expect(windowMaterial(win11, 'off')).toEqual({ active: false, kind: 'mica', blocked: null });
    expect(windowMaterial({ ...win11, release: `10.0.${MICA_MIN_BUILD}` }, 'auto').active).toBe(true);
  });
  it('macOS: vibrancy', () => expect(windowMaterial({ ...win11, platform: 'darwin', release: '24.1.0' }, 'auto')).toEqual({ active: true, kind: 'vibrancy', blocked: null }));
  it.each([
    ['Windows 10', { release: '10.0.19045' }, 'old'],
    ['Windows 11 antes do 22H2', { release: '10.0.22000' }, 'old'],
    ['versão que não dá para ler', { release: 'x' }, 'old'],
    ['Linux', { platform: 'linux', release: '6.8.0' }, 'platform'],
    ['moldura do sistema', { nativeFrame: true }, 'frame'],
    ['menos transparência ou alto contraste', { reduced: true }, 'transparency'],
  ] as const)('%s: desligado, com o motivo', (_n, over, blocked) => {
    expect(windowMaterial({ ...win11, ...over }, 'auto')).toEqual({ active: false, kind: null, blocked });
  });
  it('lê o número da compilação', () => expect([windowsBuild('10.0.22631'), windowsBuild('10'), windowsBuild('')]).toEqual([22631, 0, 0]));
});

describe('entradas', () => {
  it('sem escolha guardada é desligado', () => expect([null, '', 'x', 'off', 'auto'].map(parseMaterialPref)).toEqual(['off', 'off', 'off', 'off', 'auto']));
  it('o pedido da interface é conferido', () => {
    expect(parseMaterialInput({ pref: 'auto', theme: 'system', x: 1 })).toEqual({ pref: 'auto', theme: 'system' });
    for (const v of [null, 'x', {}, { pref: 'on', theme: 'dark' }, { pref: 'auto', theme: 'blue' }, { pref: 'auto' }]) expect(parseMaterialInput(v)).toBeNull();
  });
});

// O Mica mistura o papel de parede com uma cor base (#202020 no escuro, #f3f3f3 no claro). Conta pessimista: 20 % do papel de parede, branco ou preto puro.
describe('contraste do texto esmaecido na faixa de abas (4,5:1)', () => {
  const tokens = readFileSync(join(__dirname, '..', '..', 'ui-kit', 'src', 'styles', 'tokens.scss'), 'utf8');
  const [dark, light] = [tokens.slice(0, tokens.indexOf("data-theme='light']")), tokens.slice(tokens.indexOf("data-theme='light']"))];
  const hex = (css: string, name: string): number[] => {
    const h = new RegExp(`--gn-${name}: #([0-9a-f]{6})`).exec(css)![1]!;
    return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  };
  const lum = (c: number[]): number => {
    const [r, g, b] = c.map((v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)) as [number, number, number];
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  it.each([['escuro', dark, 0x20, 255], ['claro', light, 0xf3, 0]] as const)('tema %s', (_n, css, base, wall) => {
    const mica = 0.8 * base + 0.2 * wall;
    const k = MATERIAL_TINT / 100;
    const bg = lum(hex(css, 'bg').map((v) => k * v + (1 - k) * mica));
    const fg = lum(hex(css, 'muted'));
    expect((Math.max(bg, fg) + 0.05) / (Math.min(bg, fg) + 0.05)).toBeGreaterThanOrEqual(4.5);
  });
});

describe('ligações', () => {
  it('o CSS usa a mesma mistura, e só a faixa de abas fica translúcida', () => {
    const css = src('src', 'entrypoints', 'renderer', 'CoreInterface.vue');
    expect(css).toContain(`.core__top { background: color-mix(in srgb, var(--gn-bg) ${MATERIAL_TINT}%, transparent); }`);
    expect(css.match(/data-material='on'\]/g)).toHaveLength(4);
  });
  it('o main trata setWindowMaterial', () => {
    expect(MAIN_METHODS as readonly string[]).toContain('setWindowMaterial');
    expect(src('src', 'entrypoints', 'main.ts')).toContain("channel('setWindowMaterial')");
  });
});
