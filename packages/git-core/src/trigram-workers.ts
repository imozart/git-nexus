// Coleta de trigramas fora do laço principal (#322): na construção do índice, a coleta é CPU puro (um terço do tempo da construção) e roda nas mesmas
// threads que esperam o Git e o disco. Aqui ela vai para alguns `worker_threads`; o laço principal só lê, ordena e grava.
//
// O worker recebe o TEXTO de `collectTrigrams` (função sem nada de fora): não há arquivo separado para empacotar, e o resultado é o mesmo da coleta no
// próprio processo. Se um worker falhar, o que estava com ele (e tudo depois) é coletado aqui mesmo: a construção nunca depende dos workers.

import { availableParallelism } from 'node:os';
import { Worker } from 'node:worker_threads';
import { BITSET_BYTES, TrigramCollector, collectTrigrams } from './trigram-index-pure.js';

/**
 * Quantos workers no máximo: a construção não deve tomar a máquina (a interface e o Git continuam precisando de CPU), e cada worker custa memória. Em 100
 * mil arquivos, 2 tiram ~1,7 s da construção por +30 MB de pico; 4 passavam do orçamento de 300 MB (#322).
 */
export const COLLECT_WORKERS_MAX = 2;

const WORKER_SOURCE = `
const { parentPort } = require('node:worker_threads');
const collect = ${collectTrigrams.toString()};
const bits = new Uint8Array(${BITSET_BYTES});
const box = { out: new Uint32Array(1 << 14) };
parentPort.on('message', (m) => {
  const keys = collect(m.bytes, bits, box);
  parentPort.postMessage({ id: m.id, keys }, [keys.buffer]);
});
`;

/**
 * Memória de cada worker: a geração nova pequena, como o processo do índice (`--max-semi-space-size=4`, que o worker não herda), e um teto para a antiga
 * (ele só guarda a tabela de bits, a área de trabalho e um conteúdo por vez).
 */
const WORKER_LIMITS = { maxYoungGenerationSizeMb: 4, maxOldGenerationSizeMb: 64 };

interface Job {
  bytes: Uint8Array;
  resolve: (keys: Uint32Array) => void;
}

interface Slot {
  worker: Worker;
  jobs: Map<number, Job>;
}

/** Quantos workers usar com `cpus` processadores: deixa um para o resto do app; com 2 ou menos, nenhum (coleta no próprio processo). */
export const collectWorkerCount = (cpus: number): number => (cpus <= 2 ? 0 : Math.min(COLLECT_WORKERS_MAX, cpus - 1));

/** Coleta os trigramas de cada conteúdo em workers; mesma resposta de `TrigramCollector.collect`. */
export class CollectPool {
  private readonly local = new TrigramCollector();
  private readonly slots: Slot[] = [];
  private nextId = 0;
  private closed = false;

  constructor(workers = collectWorkerCount(availableParallelism())) {
    for (let i = 0; i < workers; i++) {
      let worker: Worker;
      try {
        worker = new Worker(WORKER_SOURCE, { eval: true, resourceLimits: WORKER_LIMITS });
      } catch {
        break; // sem workers neste ambiente: o que faltar coleta aqui
      }
      const slot: Slot = { worker, jobs: new Map() };
      worker.on('message', (m: { id: number; keys: Uint32Array }) => {
        const job = slot.jobs.get(m.id);
        if (!job) return;
        slot.jobs.delete(m.id);
        job.resolve(m.keys);
      });
      const fail = (): void => this.drop(slot);
      worker.on('error', fail);
      worker.on('exit', fail);
      worker.unref();
      this.slots.push(slot);
    }
  }

  /** Quantos workers estão de pé (0: tudo coleta no próprio processo). */
  get size(): number {
    return this.slots.length;
  }

  /** Os trigramas distintos de `bytes` (o worker recebe uma cópia: quem chamou continua dono do seu). */
  collect(bytes: Uint8Array): Promise<Uint32Array> {
    const slot = this.pick();
    if (!slot) return Promise.resolve(this.local.collect(bytes));
    // cópia num buffer só dela (`bytes` pode ser um pedaço de um buffer maior, que o envio copiaria inteiro), transferida sem outra cópia; o job guarda o
    // original para coletar aqui se o worker cair
    const own = new Uint8Array(bytes);
    const id = this.nextId++;
    return new Promise((resolve) => {
      slot.jobs.set(id, { bytes, resolve });
      slot.worker.postMessage({ id, bytes: own }, [own.buffer]);
    });
  }

  /** Encerra os workers (o que ainda estava com eles é coletado aqui). */
  async close(): Promise<void> {
    this.closed = true;
    const all = this.slots.splice(0);
    for (const s of all) this.finishLocally(s);
    await Promise.all(all.map((s) => s.worker.terminate().catch(() => 0)));
  }

  /** O worker com menos trabalho pendente. */
  private pick(): Slot | undefined {
    let best: Slot | undefined;
    for (const s of this.slots) if (!best || s.jobs.size < best.jobs.size) best = s;
    return best;
  }

  private drop(slot: Slot): void {
    const at = this.slots.indexOf(slot);
    if (at >= 0) this.slots.splice(at, 1);
    if (!this.closed) void slot.worker.terminate().catch(() => 0);
    this.finishLocally(slot);
  }

  private finishLocally(slot: Slot): void {
    const jobs = [...slot.jobs.values()];
    slot.jobs.clear();
    for (const j of jobs) j.resolve(this.local.collect(j.bytes));
  }
}
