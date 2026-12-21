import { describe, expect, it } from 'vitest';
import { sortKeySets } from '../src/trigram-index.js';

const pairsOf = (keySets: number[][]) => keySets.flatMap((ks, d) => ks.map((k) => [k, d] as const)).sort((a, b) => a[0] - b[0] || a[1] - b[1]);

describe('ordenação dos pares (trigrama, arquivo) do segmento (#322)', () => {
  it('fica igual à ordenação por comparação, com os arquivos em ordem dentro de cada trigrama, e esvazia as listas', () => {
    let seed = 7;
    const rnd = () => (seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31;
    // como na construção: arquivo por arquivo, cada um com trigramas distintos em qualquer ordem
    const sets: number[][] = [];
    for (let d = 0; d < 300; d++) {
      const mine = new Set<number>();
      const n = Math.floor(rnd() * 200);
      while (mine.size < n) mine.add(rnd() < 0.3 ? Math.floor(rnd() * 64) : Math.floor(rnd() * 2 ** 24));
      sets.push([...mine]);
    }
    const want = pairsOf(sets);
    const input = sets.map((ks) => Uint32Array.from(ks));
    const got = sortKeySets(input);
    expect(input.length).toBe(0);
    expect(got.docs).toBeInstanceOf(Uint16Array);
    expect([...got.keys]).toEqual(want.map((p) => p[0]));
    expect([...got.docs]).toEqual(want.map((p) => p[1]));
  });

  it('aceita lista vazia, arquivo sem trigramas e trigramas nos extremos dos 24 bits', () => {
    expect([...sortKeySets([]).keys]).toEqual([]);
    const got = sortKeySets([Uint32Array.from([2 ** 24 - 1, 0]), new Uint32Array(0), Uint32Array.from([4096, 4095]), Uint32Array.from([0])]);
    expect([...got.keys]).toEqual([0, 0, 4095, 4096, 2 ** 24 - 1]);
    expect([...got.docs]).toEqual([0, 3, 2, 2, 0]);
  });

  it('mais de 65.536 arquivos: o número do arquivo vai em 32 bits', () => {
    const sets = Array.from({ length: 70_000 }, (_, d) => Uint32Array.from([d % 5]));
    const got = sortKeySets(sets);
    expect(got.docs).toBeInstanceOf(Uint32Array);
    expect(got.docs[got.docs.length - 1]).toBe(69_999);
    expect([...got.keys.slice(0, 3)]).toEqual([0, 0, 0]);
  });
});
