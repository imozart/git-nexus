// Lista com detalhe (Operações e Tags). #475: nas Operações o detalhe abre e fecha, e nada abre sozinho.
import { describe, expect, it, vi } from 'vitest';
import { ref } from 'vue';

const band = ref<'wide' | 'narrow'>('wide');
vi.mock('../src/entrypoints/renderer/use-element-width', () => ({ useBand: () => band }));
const { useListDetail } = await import('../src/entrypoints/renderer/use-list-detail');

const items = ref(['a', 'b', 'c']);
const make = (closable?: boolean) => useListDetail(items, (x) => x, ref(null), closable ? { closable } : {});

describe('useListDetail', () => {
  it('padrão (Tags): lado a lado há sempre um detalhe, e escolher de novo não fecha', () => {
    band.value = 'wide';
    const d = make();
    expect(d.selected.value).toBe('a');
    d.toggle('b');
    d.toggle('b');
    expect(d.selected.value).toBe('b');
    d.close();
    expect(d.selected.value).toBe('b');
  });

  it('com closable (Operações): nada aberto de início; escolher de novo e close() fecham, também lado a lado', () => {
    band.value = 'wide';
    const d = make(true);
    expect(d.selected.value).toBeNull();
    expect(d.tabStop('a')).toBe(true); // o primeiro continua na ordem do Tab
    d.toggle('b');
    expect(d.selected.value).toBe('b');
    d.toggle('b');
    expect(d.selected.value).toBeNull();
    d.toggle('c');
    d.close();
    expect(d.selected.value).toBeNull();
  });

  it('com pouco espaço, os dois modos abrem e fecham', () => {
    band.value = 'narrow';
    for (const d of [make(), make(true)]) {
      expect(d.selected.value).toBeNull();
      d.toggle('a');
      expect(d.selected.value).toBe('a');
      d.close();
      expect(d.selected.value).toBeNull();
    }
  });
});
