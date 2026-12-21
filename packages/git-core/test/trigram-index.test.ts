import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { Segment, mergeSegments, sortKeySets, spanOf, writeSegment } from '../src/trigram-index.js';
import { CorruptIndexError, encodePostings } from '../src/trigram-index-pure.js';
import { mergeGroups } from '../src/search-index.js';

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

  it('baldes pequenos (ordenados por inserção) e grandes (por contagem) mantêm os arquivos em ordem dentro de cada trigrama', () => {
    // balde b (12 bits de cima): 3 trigramas repetidos em todos os arquivos; com 8 arquivos o balde tem 24 pares (inserção), com 40, 120 (contagem)
    for (const files of [8, 40]) {
      const sets: number[][] = [];
      for (let d = 0; d < files; d++) {
        const mine: number[] = [];
        for (let b = 0; b < 50; b++) for (const low of d % 2 ? [7, 3, 4095] : [4095, 3, 7]) mine.push(b * 4096 + low);
        sets.push(mine);
      }
      const got = sortKeySets(sets.map((ks) => Uint32Array.from(ks)));
      const want = pairsOf(sets);
      expect([...got.keys]).toEqual(want.map((p) => p[0]));
      expect([...got.docs]).toEqual(want.map((p) => p[1]));
    }
  });

  it('mais de 65.536 arquivos: o número do arquivo vai em 32 bits', () => {
    const sets = Array.from({ length: 70_000 }, (_, d) => Uint32Array.from([d % 5]));
    const got = sortKeySets(sets);
    expect(got.docs).toBeInstanceOf(Uint32Array);
    expect(got.docs[got.docs.length - 1]).toBe(69_999);
    expect([...got.keys.slice(0, 3)]).toEqual([0, 0, 0]);
  });
});

describe('juntar segmentos (#322)', () => {
  it('o atalho (entrada sem arquivo morto: copia as listas) e o caminho completo (com mortos) dão as mesmas listas, com o buffer gravado no meio de uma lista', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'gitnexus-merge-'));
    try {
      let seed = 11;
      const rnd = () => (seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31;
      // quatro entradas: duas grandes sem mortos seguidas (a segunda com deslocamento; as listas passam dos 4 MB do buffer), uma com mortos (a cada 3,
      // inclusive o único arquivo com o trigrama 999999) e uma pequena sem mortos depois dela
      const sizes = [20_000, 20_000, 500, 2_000];
      const sets: number[][][] = [];
      const segs: Segment[] = [];
      for (let s = 0; s < sizes.length; s++) {
        const mine: number[][] = [];
        for (let d = 0; d < sizes[s]!; d++) {
          const ks = new Set<number>([7]); // um trigrama em todos: lista longa
          while (ks.size < 40) ks.add(Math.floor(rnd() * 6000));
          if (s === 2 && d === 3) ks.add(999_999);
          mine.push([...ks]);
        }
        sets.push(mine);
        segs.push(await writeSegment(dir, s + 1, mine.map((_, d) => `s${s}/f${d}`), mine.map((ks) => Uint32Array.from(ks))));
      }
      const dead = (s: number, d: number) => s === 2 && d % 3 === 0;
      const { segment, remap } = await mergeSegments(dir, segs, 10, (seg, local) => !dead(seg.id - 1, local));
      // o esperado: os vivos renumerados em ordem, entrada por entrada
      const want = new Map<number, number[]>();
      let next = 0;
      for (let s = 0; s < sets.length; s++) {
        for (let d = 0; d < sets[s]!.length; d++) {
          if (dead(s, d)) {
            expect(remap.get(s + 1)![d]).toBe(-1);
            continue;
          }
          expect(remap.get(s + 1)![d]).toBe(next);
          for (const k of sets[s]![d]!) {
            const l = want.get(k) ?? [];
            l.push(next);
            want.set(k, l);
          }
          next++;
        }
      }
      expect(segment.docCount).toBe(next);
      expect(segment.keyCount).toBe(want.size); // o 999999 só tinha um arquivo, morto: não fica
      const dict = await segment.dict();
      const fh = await segment.openPostings();
      try {
        expect(Segment.find(dict, segment.keyCount, 999_999)).toBeNull();
        for (const [k, ids] of want) {
          const rec = Segment.find(dict, segment.keyCount, k);
          expect([...(await segment.postings(fh, rec!))], String(k)).toEqual(ids);
        }
      } finally {
        await fh.close();
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 60_000);

  it('o primeiro e o último número de uma lista sem montá-la, e lista estragada é erro', () => {
    const bytes = encodePostings([5, 200, 70_000]);
    const span = spanOf(bytes, 70_001);
    expect(span.first).toBe(5);
    expect(span.last).toBe(70_000);
    expect(span.next).toBe(1); // o 5 ocupa um byte
    expect(spanOf(encodePostings([300]), 301)).toEqual({ first: 300, last: 300, next: 2 });
    expect(() => spanOf(bytes, 70_000)).toThrow(CorruptIndexError); // passa do número de arquivos
    expect(() => spanOf(bytes.subarray(0, bytes.length - 1), 70_001)).toThrow(CorruptIndexError); // cortada
    expect(() => spanOf(Uint8Array.from([3, 0]), 10)).toThrow(CorruptIndexError); // repetido
    expect(() => spanOf(new Uint8Array(0), 10)).toThrow(CorruptIndexError);
  });
});

describe('grupos da junção no fim da construção (#322)', () => {
  const flat = (g: number[][]) => g.flat();
  it('lotes iguais viram grupos seguidos de tamanho parecido, sem passar do alvo', () => {
    const g = mergeGroups(Array(25).fill(10), 4);
    expect(g.map((x) => x.length)).toEqual([7, 6, 6, 6]);
    expect(flat(g)).toEqual([...Array(25).keys()]);
  });

  it('um segmento já grande fica sozinho (não é regravado); poucos segmentos ficam como estão', () => {
    expect(mergeGroups([100, 1, 1, 1, 1, 1], 4)).toEqual([[0], [1], [2], [3, 4, 5]]); // o grande já passa das marcas: os pequenos se juntam no fim
    expect(mergeGroups([5, 5, 5], 4)).toEqual([[0], [1], [2]]);
  });

  it('qualquer entrada: no máximo o alvo, todos os segmentos, na ordem', () => {
    let seed = 3;
    const rnd = () => (seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31;
    for (let t = 0; t < 200; t++) {
      const sizes = Array.from({ length: 1 + Math.floor(rnd() * 60) }, () => 1 + Math.floor(rnd() * 1000));
      const g = mergeGroups(sizes, 4);
      expect(g.length).toBeLessThanOrEqual(4);
      expect(flat(g)).toEqual([...sizes.keys()]);
      expect(g.every((x) => x.length > 0)).toBe(true);
    }
  });
});
