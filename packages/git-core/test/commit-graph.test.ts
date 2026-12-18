// O commit-graph em repositório grande (#290), com Git de verdade. O limite de commits é só uma conta sobre o `total` que o Grafo já tem: aqui o
// repositório é pequeno e o teste passa o total no limite, para não gerar 5 mil commits.
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { COMMIT_GRAPH_MIN, ensureCommitGraph, resetCommitGraphMemo, runGit, wantsCommitGraph } from '../src/index.js';

let root: string;
let n = 0;
const g = (cwd: string, ...a: string[]) => runGit(cwd, a);
const graphFile = (dir: string) => join(dir, '.git', 'objects', 'info', 'commit-graph');

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), 'gitnexus-commitgraph-'));
});
afterAll(() => rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
beforeEach(() => resetCommitGraphMemo());

async function repo(): Promise<string> {
  const dir = join(root, `r${++n}`);
  await runGit(root, ['init', '-b', 'main', dir]);
  for (const [k, v] of [['user.name', 'T'], ['user.email', 't@e.com'], ['commit.gpgsign', 'false'], ['gc.auto', '0']] as const) await g(dir, 'config', k, v);
  for (let i = 0; i < 3; i++) {
    writeFileSync(join(dir, 'a.txt'), `v${i}\n`);
    await g(dir, 'add', '.');
    await g(dir, 'commit', '-qm', `c${i}`);
  }
  return dir;
}

describe('wantsCommitGraph', () => {
  it('só a partir do limite, e nunca sem a contagem', () => {
    expect([wantsCommitGraph(COMMIT_GRAPH_MIN - 1), wantsCommitGraph(COMMIT_GRAPH_MIN), wantsCommitGraph(null), wantsCommitGraph(undefined)]).toEqual([false, true, false, false]);
  });
});

describe('ensureCommitGraph', () => {
  it('repositório pequeno: não escreve nada', async () => {
    const dir = await repo();
    expect(await ensureCommitGraph(dir, COMMIT_GRAPH_MIN - 1)).toBe('small');
    expect(existsSync(graphFile(dir))).toBe(false);
  });

  it('repositório grande sem o arquivo: escreve uma vez; o Git o reconhece; o pedido seguinte não refaz', async () => {
    const dir = await repo();
    expect(await ensureCommitGraph(dir, COMMIT_GRAPH_MIN)).toBe('written');
    expect(existsSync(graphFile(dir))).toBe(true);
    expect((await g(dir, 'commit-graph', 'verify')).code).toBe(0);
    expect(await ensureCommitGraph(dir, COMMIT_GRAPH_MIN)).toBe('present');
    // o histórico continua o mesmo com o arquivo
    expect((await g(dir, 'log', '--topo-order', '--format=%s')).stdout.trim().split('\n')).toEqual(['c2', 'c1', 'c0']);
  });

  it('o arquivo (ou a cadeia, do `--split`) já existe: não escreve de novo', async () => {
    const dir = await repo();
    await g(dir, 'commit-graph', 'write', '--reachable', '--split');
    expect(existsSync(graphFile(dir))).toBe(false);
    expect(await ensureCommitGraph(dir, COMMIT_GRAPH_MIN)).toBe('present');
    expect(existsSync(graphFile(dir))).toBe(false);
  });

  it('respeita quem desligou: core.commitGraph=false ou gc.writeCommitGraph=false', async () => {
    for (const key of ['core.commitGraph', 'gc.writeCommitGraph']) {
      const dir = await repo();
      await g(dir, 'config', key, 'false');
      expect(await ensureCommitGraph(dir, COMMIT_GRAPH_MIN)).toBe('disabled');
      expect(existsSync(graphFile(dir))).toBe(false);
    }
  });

  it('clone raso: não escreve (o Git não usa o commit-graph nele)', async () => {
    const src = await repo();
    const dir = join(root, `raso${++n}`);
    expect((await runGit(root, ['clone', '-q', '--depth', '1', pathToFileURL(src).href, dir])).code).toBe(0);
    expect(await ensureCommitGraph(dir, COMMIT_GRAPH_MIN)).toBe('shallow');
    expect(existsSync(graphFile(dir))).toBe(false);
  });

  it('worktree vinculada: escreve no repositório principal, onde ficam os objetos', async () => {
    const dir = await repo();
    const wt = join(root, `wt${++n}`);
    await g(dir, 'worktree', 'add', '-q', '-b', 'lado', wt);
    expect(await ensureCommitGraph(wt, COMMIT_GRAPH_MIN)).toBe('written');
    expect(existsSync(graphFile(dir))).toBe(true);
  });
});
