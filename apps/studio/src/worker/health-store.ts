// Saúde do repositório (#310): a última medida de cada um (arquivo na pasta de dados) e o que está rodando, para poder parar.
// Nada aqui roda sozinho: ler a última medida não chama o Git.
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { HEALTH_TIMEOUT_MS, analyzeHealth, optimizeRepo, tm } from '@git-nexus/git-core';
import type { HealthInfo, HealthOptimized } from '@git-nexus/git-core/pure';

const MAX_ENTRIES = 500;

export function createHealthStore(dataDir: string, timeoutMs = HEALTH_TIMEOUT_MS) {
  const file = join(dataDir, 'health.json');
  const running = new Map<string, AbortController>();
  let queue: Promise<unknown> = Promise.resolve();
  function serial<T>(fn: () => Promise<T>): Promise<T> {
    const next = queue.then(fn, fn);
    queue = next.catch(() => undefined);
    return next;
  }

  async function read(): Promise<Record<string, HealthInfo>> {
    try {
      const o = JSON.parse(await readFile(file, 'utf8')) as { version?: unknown; repos?: unknown };
      return o.version === 1 && o.repos && typeof o.repos === 'object' ? (o.repos as Record<string, HealthInfo>) : {};
    } catch {
      return {}; // é só uma medida: sem ela, a pessoa analisa de novo
    }
  }
  const change = (fn: (repos: Record<string, HealthInfo>) => void): Promise<void> =>
    serial(async () => {
      const repos = await read();
      fn(repos);
      const kept = Object.entries(repos).sort((a, b) => b[1].at - a[1].at).slice(0, MAX_ENTRIES);
      await mkdir(dataDir, { recursive: true });
      await writeFile(`${file}.tmp`, JSON.stringify({ version: 1, repos: Object.fromEntries(kept) }), 'utf8');
      await rename(`${file}.tmp`, file);
    });

  /** Uma coisa por vez em cada repositório. */
  async function only<T>(path: string, fn: (ctl: AbortController) => Promise<T>): Promise<T> {
    if (running.has(path)) throw new Error(tm('health.err.running'));
    const ctl = new AbortController();
    running.set(path, ctl);
    try {
      return await fn(ctl);
    } finally {
      running.delete(path);
    }
  }
  async function measure(path: string, ctl: AbortController): Promise<HealthInfo> {
    const timer = setTimeout(() => ctl.abort('timeout'), timeoutMs);
    try {
      const info = await analyzeHealth(path, ctl.signal);
      await change((r) => void (r[path] = info)).catch(() => undefined);
      return info;
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    get: (path: string): Promise<HealthInfo | null> => serial(async () => (await read())[path] ?? null),
    analyze: (path: string): Promise<HealthInfo> => only(path, (ctl) => measure(path, ctl)),
    optimize: (path: string): Promise<HealthOptimized> =>
      only(path, async (ctl) => {
        const r = await optimizeRepo(path, ctl.signal);
        return { ...r, info: await measure(path, ctl) };
      }),
    stop: (path: string): void => running.get(path)?.abort('stopped'),
    drop: (path: string): Promise<void> => change((r) => void delete r[path]),
  };
}
