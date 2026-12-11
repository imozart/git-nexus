import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
// @ts-expect-error módulo .mjs sem tipos
import { dotsToCircles, ICON_MAP, renderIcons } from '../lib/icons.mjs';

// Ícones do app (#407): um conjunto só (Tabler), copiado por script de uma versão fixa, só com o que o app usa.
const root = join(__dirname, '..', '..');
const pinned: string = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).devDependencies['@tabler/icons'];
const ICONS_FILE = join(root, 'apps/ui-kit/src/components/icons.ts');
const iconsTs = readFileSync(ICONS_FILE, 'utf8').replace(/\r\n/g, '\n');
const generatedNames = [...iconsTs.matchAll(/^ {2}'?([a-z-]+)'?: \[/gm)].map((m) => m[1]);

/** Arquivos-fonte do app (sem testes e sem o próprio icons.ts). */
function sources(dir: string): { rel: string; text: string }[] {
  const out: { rel: string; text: string }[] = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...sources(p));
    else if (/\.(vue|ts)$/.test(name) && p !== ICONS_FILE) out.push({ rel: relative(root, p).replace(/\\/g, '/'), text: readFileSync(p, 'utf8') });
  }
  return out;
}
const app = [...sources(join(root, 'apps/studio/src')), ...sources(join(root, 'apps/ui-kit/src'))];

describe('ícones da Tabler (#407)', () => {
  it('a versão é fixa (sem ^ ou ~) e é a mesma citada no icons.ts e no THIRD_PARTY_NOTICES.md', () => {
    expect(pinned).toMatch(/^\d+\.\d+\.\d+$/);
    expect(iconsTs).toContain(`Tabler Icons ${pinned} `);
    const notices = readFileSync(join(root, 'THIRD_PARTY_NOTICES.md'), 'utf8');
    const section = notices.slice(notices.indexOf('## Tabler Icons'), notices.indexOf('## Como acrescentar'));
    expect(section).toContain(`**Versão:** ${pinned}`);
    expect(section).toContain('**Licença:** MIT');
    expect(section).toContain('Permission is hereby granted, free of charge'); // o texto da licença, que a MIT pede junto
  });

  it('o script gera sempre o mesmo arquivo: rodar de novo não muda nada (--check passa)', () => {
    const out = execFileSync(process.execPath, [join(root, 'scripts/sync-icons.mjs'), '--check'], { encoding: 'utf8' });
    expect(out).toContain(`icons.ts em dia (Tabler ${pinned})`);
  });

  it('renderIcons é determinístico, em ordem alfabética, e recusa desenho ausente ou que não seja <path>', () => {
    const nodes = { b: [['path', { d: 'M1 1' }]], a: [['path', { d: 'M2 2' }], ['path', { d: 'M3 3' }]] };
    const map = { zeta: 'b', 'alfa-x': 'a' };
    const one = renderIcons(nodes, '9.9.9', map);
    expect(renderIcons(nodes, '9.9.9', map)).toBe(one);
    expect(one).toContain("  'alfa-x': ['M2 2', 'M3 3'],\n  zeta: ['M1 1'],");
    expect(one.endsWith('export type GnIconName = keyof typeof ICONS;\n')).toBe(true);
    expect(() => renderIcons(nodes, '9.9.9', { x: 'nao-existe' })).toThrow(/nao-existe/);
    expect(() => renderIcons({ c: [['circle', { r: '2' }]] }, '9.9.9', { x: 'c' })).toThrow(/circle/);
  });

  it('a única mudança: ponto (traço de comprimento quase zero) vira círculo pequeno no mesmo lugar; traço de verdade fica igual', () => {
    expect(dotsToCircles('M12 16h.01')).toBe('M11.61 16a.4 .4 0 1 0 .8 0a.4 .4 0 1 0 -.8 0');
    expect(dotsToCircles('M9 10l.01 0')).toBe('M8.61 10a.4 .4 0 1 0 .8 0a.4 .4 0 1 0 -.8 0');
    expect(dotsToCircles('M3 4v.01')).toBe('M2.6 4.01a.4 .4 0 1 0 .8 0a.4 .4 0 1 0 -.8 0');
    for (const d of ['M12 9v4', 'M5 12l14 0', 'M10 6l-3 -3l-3 3', 'M3 12a9 9 0 1 0 18 0']) expect(dotsToCircles(d)).toBe(d);
    expect(dotsToCircles('M12 9v4M12 16h.01')).toBe('M12 9v4M11.61 16a.4 .4 0 1 0 .8 0a.4 .4 0 1 0 -.8 0');
  });

  it('o icons.ts tem exatamente os nomes da tabela, e todo desenho vem da Tabler', () => {
    expect(generatedNames).toEqual(Object.keys(ICON_MAP).sort((a, b) => a.localeCompare(b, 'en')));
    expect(iconsTs).toMatch(/^\/\/ GERADO por scripts\/sync-icons\.mjs/);
  });

  it('todo nome de ícone usado no app existe no icons.ts', () => {
    const used = new Map<string, string>();
    for (const f of app) {
      for (const m of f.text.matchAll(/<(?:GnIcon|GnIconButton|GnBadge|GnChip)\b[^>]*?\s(?:name|icon)="([a-z-]+)"/g)) used.set(m[1], f.rel);
      for (const m of f.text.matchAll(/<(?:GnIcon|GnIconButton|GnBadge|GnChip)\b[^>]*?\s:(?:name|icon)="([^"]+)"/g)) for (const q of m[1].matchAll(/(?:^|[?:]\s*)'([a-z-]+)'/g)) used.set(q[1], f.rel); // os resultados do ternário, não o que ele compara
    }
    expect(used.size).toBeGreaterThan(30);
    const missing = [...used].filter(([n]) => !generatedNames.includes(n));
    expect(missing, 'nomes sem desenho').toEqual([]);
  });

  it('só os desenhos usados: todo nome da tabela aparece em algum lugar do app', () => {
    const all = app.map((f) => f.text).join('\n');
    const unused = generatedNames.filter((n) => !new RegExp(`['"]${n}['"]`).test(all));
    expect(unused, 'ícones gerados que ninguém usa (tire de scripts/lib/icons.mjs)').toEqual([]);
  });

  it('nenhum pacote de ícones entra no app: @tabler/icons é só de desenvolvimento, na raiz, e ninguém o importa', () => {
    for (const p of ['apps/studio/package.json', 'apps/ui-kit/package.json']) expect(readFileSync(join(root, p), 'utf8')).not.toContain('@tabler/');
    for (const f of app) expect(f.text, f.rel).not.toMatch(/from ['"]@tabler\//);
  });
});
