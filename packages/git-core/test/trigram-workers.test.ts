import { describe, expect, it } from 'vitest';
import { TrigramCollector } from '../src/trigram-index-pure.js';
import { CollectPool, collectWorkerCount } from '../src/trigram-workers.js';

/** Conteúdos variados: vazio, CRLF, maiúsculas, binário, e um grande (a área de trabalho do worker cresce). */
function samples(seed: number): Uint8Array[] {
  let x = seed;
  const rnd = (n: number) => {
    x = (x * 1103515245 + 12345) >>> 0;
    return x % n;
  };
  const out: Uint8Array[] = [new Uint8Array(0), new TextEncoder().encode('Uma Linha\r\noutra LINHA\r\n'), new TextEncoder().encode('abc')];
  for (let i = 0; i < 40; i++) {
    const b = new Uint8Array(rnd(5000));
    for (let j = 0; j < b.length; j++) b[j] = rnd(10) === 0 ? 10 : rnd(256);
    out.push(b);
  }
  const big = new Uint8Array(400_000); // mais trigramas distintos que a área inicial (16 mil)
  for (let j = 0; j < big.length; j++) big[j] = rnd(256);
  out.push(big);
  return out;
}

describe('coleta de trigramas em workers', () => {
  it('dá a mesma resposta da coleta no próprio processo, na mesma ordem, inclusive com pedaços de um buffer maior', async () => {
    const pool = new CollectPool(2);
    try {
      expect(pool.size).toBe(2);
      const local = new TrigramCollector();
      const all = samples(7);
      const got = await Promise.all(all.map((b) => pool.collect(b)));
      for (let i = 0; i < all.length; i++) expect([...got[i]!]).toEqual([...local.collect(all[i]!)]);
      // um pedaço (`subarray`) de um buffer maior: só o pedaço conta, e o original continua inteiro com quem chamou
      const whole = new TextEncoder().encode('xxxxx|alfa beta|yyyyy');
      const part = whole.subarray(6, 15);
      expect([...(await pool.collect(part))]).toEqual([...local.collect(part)]);
      expect(new TextDecoder().decode(whole)).toBe('xxxxx|alfa beta|yyyyy');
    } finally {
      await pool.close();
    }
  });

  it('se um worker cai, o que estava com ele é coletado no próprio processo', async () => {
    const pool = new CollectPool(2);
    try {
      const local = new TrigramCollector();
      const all = samples(11);
      const pending = all.map((b) => pool.collect(b));
      await (pool as unknown as { slots: Array<{ worker: { terminate(): Promise<number> } }> }).slots[0]!.worker.terminate();
      const got = await Promise.all(pending);
      for (let i = 0; i < all.length; i++) expect([...got[i]!]).toEqual([...local.collect(all[i]!)]);
      expect(pool.size).toBe(1);
      expect([...(await pool.collect(all[1]!))]).toEqual([...local.collect(all[1]!)]);
    } finally {
      await pool.close();
    }
  });

  it('sem workers (ou depois de fechar), coleta no próprio processo', async () => {
    const none = new CollectPool(0);
    expect(none.size).toBe(0);
    const local = new TrigramCollector();
    const b = samples(3)[5]!;
    expect([...(await none.collect(b))]).toEqual([...local.collect(b)]);
    const pool = new CollectPool(1);
    await pool.close();
    expect(pool.size).toBe(0);
    expect([...(await pool.collect(b))]).toEqual([...local.collect(b)]);
  });

  it('deixa um processador para o resto do app, no máximo 2, e nenhum com 2 ou menos', () => {
    expect([1, 2, 3, 4, 5, 8, 16].map(collectWorkerCount)).toEqual([0, 0, 2, 2, 2, 2, 2]);
  });
});
