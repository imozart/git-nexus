import { describe, expect, it } from 'vitest';
import { READ_WIDTHS, ReadPace, runPool } from '../src/read-pace.js';

describe('leituras em paralelo da construção do índice (#322)', () => {
  it('começa em 8, sobe enquanto ganha e fica com a largura mais rápida', () => {
    const pace = new ReadPace();
    expect(pace.width).toBe(8);
    pace.observe(1000, 1000); // 1 arq/ms
    expect(pace.width).toBe(16);
    pace.observe(1000, 500); // 2 arq/ms
    expect(pace.width).toBe(32);
    pace.observe(1000, 600); // 1,67: pior que 16
    expect(pace.width).toBe(16);
    pace.observe(1000, 500);
    expect(pace.width).toBe(16);
  });

  it('no disco lento não sobe além do que piorou e volta para a menor', () => {
    const pace = new ReadPace();
    pace.observe(1000, 1000);
    pace.observe(1000, 2000); // 16 leu mais devagar que 8
    expect(pace.width).toBe(8);
    pace.observe(1000, 1000);
    expect(pace.width).toBe(8); // 32 nem é tentada
  });

  it('lote pequeno não conta como medida', () => {
    const pace = new ReadPace();
    pace.observe(50, 10);
    pace.observe(1000, 0);
    expect(pace.width).toBe(READ_WIDTHS[0]);
  });

  it('as filas pegam o próximo trabalho assim que terminam, sem passar da largura', async () => {
    let running = 0;
    let peak = 0;
    let left = 40;
    const done: number[] = [];
    await runPool(4, () => {
      if (!left) return null;
      const id = left--;
      running++;
      peak = Math.max(peak, running);
      return new Promise<void>((r) => setTimeout(r, id % 3)).then(() => {
        running--;
        done.push(id);
      });
    });
    expect(peak).toBe(4);
    expect(done.sort((a, b) => a - b)).toEqual(Array.from({ length: 40 }, (_, i) => i + 1));
  });
});
