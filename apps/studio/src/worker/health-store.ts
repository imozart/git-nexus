// Saúde do repositório (#310): a última medida de cada um (arquivo na pasta de dados) e o que está rodando, para poder parar.
// Nada aqui roda sozinho: ler a última medida não chama o Git.
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { BIG_FILES_TIMEOUT_MS, HEALTH_TIMEOUT_MS, analyzeHealth, checkHealthTips, findBigFiles, optimizeRepo, setHealthOption, tm } from '@git-nexus/git-core';
import { healthBrief, type HealthBrief, type HealthInfo, type HealthOption, type HealthOptimized, type RepositoryMeta } from '@git-nexus/git-core/pure';

const MAX_ENTRIES = 500;

export function createHealthStore(dataDir: string, timeoutMs = HEALTH_TIMEOUT_MS, bigTimeoutMs = BIG_FILES_TIMEOUT_MS) {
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
  const get = (path: string): Promise<HealthInfo | null> => serial(async () => (await read())[path] ?? null);
  async function limited<T>(ctl: AbortController, ms: number, fn: () => Promise<T>): Promise<T> {
    const timer = setTimeout(() => ctl.abort('timeout'), ms);
    try {
      return await fn();
    } finally {
      clearTimeout(timer);
    }
  }
  async function measure(path: string, ctl: AbortController): Promise<HealthInfo> {
    let info = await limited(ctl, timeoutMs, async (): Promise<HealthInfo> => ({ ...(await analyzeHealth(path, ctl.signal)), tips: await checkHealthTips(path, ctl.signal) }));
    const big = (await get(path))?.big;
    if (big) info = { ...info, big };
    await change((r) => void (r[path] = info)).catch(() => undefined);
    return info;
  }

  return {
    get,
    /** A última medida de cada um, por id. Quem nunca foi medido não vem. */
    overview: async (repos: readonly Pick<RepositoryMeta, 'id' | 'path'>[]): Promise<Record<string, HealthBrief>> => {
      const all = await serial(read);
      return Object.fromEntries(repos.flatMap((r) => (Object.hasOwn(all, r.path) ? [[r.id, healthBrief(all[r.path]!)]] : [])));
    },
    analyze: (path: string): Promise<HealthInfo> => only(path, (ctl) => measure(path, ctl)),
    option: (path: string, option: HealthOption, on: boolean): Promise<HealthInfo> =>
      only(path, async (ctl) => {
        await setHealthOption(path, option, on);
        const now = await get(path);
        if (!now) return measure(path, ctl);
        const info = { ...now, tips: await checkHealthTips(path, ctl.signal) };
        await change((r) => void (r[path] = info)).catch(() => undefined);
        return info;
      }),
    bigFiles: (path: string): Promise<HealthInfo> =>
      only(path, async (ctl) => {
        const files = await limited(ctl, bigTimeoutMs, () => findBigFiles(path, ctl.signal));
        const info = { ...((await get(path)) ?? (await measure(path, ctl))), big: { at: Date.now(), files } };
        await change((r) => void (r[path] = info)).catch(() => undefined);
        return info;
      }),
    optimize: (path: string): Promise<HealthOptimized> =>
      only(path, async (ctl) => {
        const r = await optimizeRepo(path, ctl.signal);
        return { ...r, info: await measure(path, ctl) };
      }),
    stop: (path: string): void => running.get(path)?.abort('stopped'),
    drop: (path: string): Promise<void> => change((r) => void delete r[path]),
  };
}
