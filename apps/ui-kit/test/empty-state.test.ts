import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// GnEmptyState (#421): o estado de uma área sem conteúdo. O teste lê o componente e as telas do app: ícone no quadrado, título, ações, erro como
// alerta; e nenhuma tela do app volta ao texto solto "muted empty" para lista vazia.
const src = join(__dirname, '..', 'src');
const comp = readFileSync(join(src, 'components', 'GnEmptyState.vue'), 'utf8').replace(/\r\n/g, '\n');
const renderer = join(__dirname, '..', '..', 'studio', 'src', 'entrypoints', 'renderer');
function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : e.name.endsWith('.vue') ? [join(dir, e.name)] : []));
}
const screens = walk(renderer).map((f) => ({ f, text: readFileSync(f, 'utf8').replace(/\r\n/g, '\n') }));

describe('GnEmptyState', () => {
  it('o ícone fica num quadrado, escondido do leitor de tela, no tamanho de estado vazio (20 px)', () => {
    expect(comp).toMatch(/class="gn-empty__icon" aria-hidden="true"/);
    expect(comp).toContain('--gn-icon-size: var(--gn-icon-lg)');
  });

  it('erro é anunciado como alerta; vazio e aviso, como status', () => {
    expect(comp).toContain(`:role="tone === 'danger' ? 'alert' : 'status'"`);
  });

  it('o título é `heading` (um `title` viraria a dica nativa) e as ações vêm do slot', () => {
    expect(comp).toMatch(/heading: string/);
    expect(comp).not.toMatch(/\btitle\??: string/);
    expect(comp).toMatch(/<div v-if="\$slots\.default" class="gn-empty__actions"><slot \/><\/div>/);
  });

  it('as telas usam o componente, e nenhuma lista vazia volta a ser um parágrafo "muted empty"', () => {
    expect(screens.filter((s) => s.text.includes('<GnEmptyState')).length).toBeGreaterThanOrEqual(15);
    for (const s of screens) expect(s.text, s.f).not.toMatch(/class="muted empty"/);
  });
});
