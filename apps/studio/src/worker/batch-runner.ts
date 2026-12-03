// Ações em lote (#308): a execução. Poucos repositórios por vez, cada um com o seu fim, e a falha de um nunca derruba os outros. Puro: o worker injeta quem roda.
// Parar vale para quem ainda não começou; quem está rodando termina (matar um pull no meio deixaria o repositório pela metade).
// Worktrees do mesmo repositório rodam um depois do outro: dois `git fetch` juntos no mesmo repositório disputam as mesmas travas.
import type { BatchDoneEvent, BatchItemEvent, RepositoryMeta } from '@git-nexus/git-core/pure';
import { defaultConcurrency } from './multi-search';

export interface BatchDeps<A> {
  run: (path: string, action: A, id: string) => Promise<Pick<BatchItemEvent, 'state' | 'text' | 'commands' | 'output'>>;
  /** Quem divide o mesmo repositório tem a mesma chave. */
  lockKey: (path: string) => Promise<string>;
  emit: (e: { event: 'batchItem'; data: BatchItemEvent } | { event: 'batchDone'; data: BatchDoneEvent }) => void;
}

export function createBatchRunner<A>(deps: BatchDeps<A>) {
  /** Por lote, os repositórios que ainda podem ser parados (não começaram). */
  const jobs = new Map<string, Set<string>>();

  async function start(repos: readonly RepositoryMeta[], action: A, id: string, concurrency = defaultConcurrency()): Promise<void> {
    if (jobs.has(id)) throw new Error('lote repetido');
    const waiting = new Set(repos.map((r) => r.id));
    jobs.set(id, waiting);
    const item = (e: Omit<BatchItemEvent, 'id'>): void => deps.emit({ event: 'batchItem', data: { id, ...e } });
    const one = async (r: RepositoryMeta): Promise<void> => {
      if (!waiting.delete(r.id)) return item({ repoId: r.id, state: 'stopped' });
      item({ repoId: r.id, state: 'running' });
      try {
        item({ repoId: r.id, ...(await deps.run(r.path, action, id)) });
      } catch (e) {
        item({ repoId: r.id, state: 'failed', text: e instanceof Error ? e.message : String(e) });
      }
    };
    try {
      const units = new Map<string, RepositoryMeta[]>();
      for (const r of repos) {
        const key = await deps.lockKey(r.path).catch(() => r.path);
        units.set(key, [...(units.get(key) ?? []), r]);
      }
      const queue = [...units.values()];
      const worker = async (): Promise<void> => {
        for (let u = queue.shift(); u; u = queue.shift()) for (const r of u) await one(r);
      };
      await Promise.all(Array.from({ length: Math.max(1, concurrency) }, worker));
    } finally {
      jobs.delete(id);
      deps.emit({ event: 'batchDone', data: { id } });
    }
  }

  /** Tira da fila um repositório, ou todos os que ainda não começaram. */
  function stop(id: string, repoId?: string): void {
    const waiting = jobs.get(id);
    if (repoId === undefined) waiting?.clear();
    else waiting?.delete(repoId);
  }

  return { start, stop, running: () => jobs.size };
}
