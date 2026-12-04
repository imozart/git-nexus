import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { onGitCommand } from '@git-nexus/git-core';
import type { BatchAction, BatchItemEvent, BatchPlanItem, HealthBrief, HealthInfo, RepositoryMeta } from '@git-nexus/git-core/pure';
import { createHandlers, type HandlerEvent } from '../src/worker/handlers';

// Saúde de vários repositórios (#310) com git de verdade: o resumo da tela inicial, analisar e otimizar em lote, e parar.
let base: string;
let events: HandlerEvent[];
let h: ReturnType<typeof createHandlers>;
let ids: Record<string, string>;
const git = (cwd: string, ...a: string[]): string => execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@t', '-c', 'gc.auto=0', ...a], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
const at = (n: string): string => join(base, n);
function commit(name: string, file: string, text: string): void {
  writeFileSync(join(at(name), file), text);
  git(at(name), 'add', '.');
  git(at(name), 'commit', '-q', '-m', file);
}
async function add(name: string): Promise<void> {
  ids[name] = ((await h.addRepositoryPath(at(name))) as RepositoryMeta).id;
}
/** Tudo o que uma reescrita mudaria. */
const photo = (n: string): string => [git(at(n), 'for-each-ref'), git(at(n), 'rev-list', '--all'), git(at(n), 'reflog', '--format=%H %gs'), git(at(n), 'cat-file', '--batch-check=%(objectname)', '--batch-all-objects', '--unordered').split('\n').sort().join(), git(at(n), 'status', '--porcelain')].join('\n');
const nameOf = (id: string): string => Object.keys(ids).find((n) => ids[n] === id)!;
const plan = async (a: BatchAction, names: string[]): Promise<Record<string, BatchPlanItem>> => Object.fromEntries(((await h.planBatch(names.map((n) => ids[n]), a)) as BatchPlanItem[]).map((p) => [nameOf(p.repoId), p]));
let n = 0;
async function run(a: BatchAction, names: string[], during?: (id: string) => Promise<void>): Promise<Record<string, BatchItemEvent>> {
  const id = `saude-${++n}`;
  await h.startBatch(names.map((x) => ids[x]), a, id);
  await during?.(id);
  for (let i = 0; i < 1600 && !events.some((e) => e.event === 'batchDone' && e.data.id === id); i++) await new Promise((r) => setTimeout(r, 25));
  expect(events.filter((e) => e.event === 'batchDone' && e.data.id === id)).toHaveLength(1);
  const last: Record<string, BatchItemEvent> = {};
  for (const e of events) if (e.event === 'batchItem' && e.data.id === id) last[nameOf(e.data.repoId)] = e.data as BatchItemEvent;
  return last;
}
const overview = (): Promise<Record<string, HealthBrief>> => h.getHealthOverview() as Promise<Record<string, HealthBrief>>;

beforeEach(async () => {
  base = realpathSync.native(mkdtempSync(join(tmpdir(), 'gitnexus-saudel-')));
  events = [];
  ids = {};
  h = createHandlers(join(base, 'dados'), (e) => events.push(e));
  for (const name of ['api', 'loja']) {
    mkdirSync(at(name));
    git(at(name), 'init', '-q', '-b', 'main');
    for (let i = 0; i < 3; i++) commit(name, 'a.txt', `${name} ${i}\n`.repeat(200));
    await add(name);
  }
  // dois repositórios com três commits cada: na máquina Windows do CI isso já passou dos 10 s do padrão
}, 60_000);
afterEach(() => rmSync(base, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));

describe('resumo da tela inicial', () => {
  it('só traz quem foi analisado, e não chama o Git', async () => {
    expect(await overview()).toEqual({});
    const info = (await h.analyzeHealth(((await h.getKnownRepositories()) as RepositoryMeta[]).find((r) => r.id === ids.api)!.path)) as HealthInfo;
    const commands: string[] = [];
    const off = onGitCommand((e) => commands.push(e.command));
    expect(await overview()).toEqual({ [ids.api!]: { at: info.at, gitBytes: info.gitBytes, looseBytes: info.looseBytes, reasons: [] } });
    off();
    expect(commands).toEqual([]);
  });
});

describe('em lote', () => {
  it('analisar: só lê, guarda a medida de cada um e diz quanto ocupa', async () => {
    const before = photo('api');
    const commands: { readOnly: boolean }[] = [];
    const off = onGitCommand((e) => commands.push(e));
    const r = await run({ type: 'analyze' }, ['api', 'loja']);
    off();
    expect([r.api!.state, r.loja!.state, r.api!.text]).toEqual(['ok', 'ok', expect.stringMatching(/^ocupa .+(B|KB|MB)$/)]);
    expect(Object.keys(await overview()).sort()).toEqual([ids.api, ids.loja].sort());
    expect([commands.every((c) => c.readOnly), photo('api') === before]).toEqual([true, true]);
  }, 60_000);
  it('otimizar: a prévia diz o comando, a história não muda, as alterações pendentes ficam, e quem já está compacto fica de fora', async () => {
    writeFileSync(join(at('api'), 'a.txt'), 'pendente\n');
    const p = await plan({ type: 'optimize' }, ['api', 'loja']);
    expect(p.api).toMatchObject({ run: true, text: expect.stringMatching(/objetos soltos: 9, pacotes: 0/) });
    expect(p.api!.commands.join()).toMatch(/gc --no-prune/);
    const before = photo('api');
    const r = await run({ type: 'optimize' }, ['api', 'loja']);
    // repositório pequeno: o pacote pode até ocupar um pouco mais, e o texto diz isso
    expect([r.api!.state, r.loja!.state, r.api!.text]).toEqual(['ok', 'ok', expect.stringMatching(/^(de .+ para .+|juntou os objetos soltos \(.+ → .+\): o Git fica mais rápido, mesmo sem ganhar espaço)$/)]);
    expect(photo('api')).toBe(before);
    expect(git(at('api'), 'count-objects', '-v')).toMatch(/count: 0[^]*packs: 1/);
    expect((await overview())[ids.api!]).toMatchObject({ looseBytes: 0 });
    expect((await plan({ type: 'optimize' }, ['api'])).api).toMatchObject({ run: false, text: 'já está compacto' });
    expect((await run({ type: 'optimize' }, ['api'])).api!.state).toBe('skipped');
  }, 60_000);
  it('com um merge pela metade, fica de fora', async () => {
    writeFileSync(join(at('api'), '.git', 'MERGE_HEAD'), git(at('api'), 'rev-parse', 'HEAD') + '\n');
    expect((await plan({ type: 'optimize' }, ['api'])).api).toMatchObject({ run: false, text: expect.stringMatching(/em andamento/) });
    expect((await run({ type: 'optimize' }, ['api'])).api!.state).toBe('skipped');
  }, 30_000);
  it('worktrees do mesmo repositório: compacta uma vez só', async () => {
    git(at('api'), 'worktree', 'add', '-q', '-b', 'wt', at('api-wt'));
    await add('api-wt');
    const p = await plan({ type: 'optimize' }, ['api', 'api-wt', 'loja']);
    expect([p.api!.run, p['api-wt']!.run, p['api-wt']!.text, p.loja!.run]).toEqual([true, false, 'é o mesmo repositório que api, que já vai ser compactado', true]);
    // analisar não altera nada: cada pasta tem a sua medida
    expect((await plan({ type: 'analyze' }, ['api', 'api-wt']))['api-wt']!.run).toBe(true);
  }, 30_000);
  it('parar: quem está rodando também para, o resto nem começa, e nada se estraga', async () => {
    for (let i = 0; i < 10; i++) commit('api', `f${i}.txt`, Array.from({ length: 3000 }, () => `${Math.random()}\n`).join(''));
    const before = photo('api');
    const r = await run({ type: 'optimize' }, ['api', 'loja'], async (id) => {
      for (let i = 0; i < 400 && !events.some((e) => e.event === 'batchItem' && e.data.state === 'running'); i++) await new Promise((x) => setTimeout(x, 5));
      await h.stopBatch(id);
    });
    expect([r.api!.state, r.loja!.state]).toEqual(['stopped', 'stopped']);
    await new Promise((x) => setTimeout(x, 400));
    expect(photo('api')).toBe(before);
    expect(git(at('api'), 'fsck', '--strict')).toBe('');
    expect((await run({ type: 'optimize' }, ['api'])).api!.state).toBe('ok');
  }, 60_000);
  it('já há uma análise rodando nele: falha e diz, sem derrubar o outro', async () => {
    const path = ((await h.getKnownRepositories()) as RepositoryMeta[]).find((r) => r.id === ids.api)!.path;
    const first: Promise<unknown>[] = [];
    const r = await run({ type: 'optimize' }, ['api', 'loja'], async () => {
      for (let i = 0; i < 400 && !events.some((e) => e.event === 'batchItem' && e.data.state === 'running'); i++) await new Promise((x) => setTimeout(x, 5));
      first.push(h.analyzeHealth(path).catch(() => undefined));
    });
    await Promise.all(first);
    // quem chegou primeiro ganha; o outro é recusado, nunca os dois juntos
    expect(['ok', 'failed']).toContain(r.api!.state);
    expect(r.loja!.state).toBe('ok');
  }, 60_000);
});
