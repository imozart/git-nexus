import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { SearchIndexes, indexKey, runGit } from '../src/index.js';
import { parseIndexDefaults, standardDefaults } from '../src/pure.js';

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });

describe('parseIndexDefaults', () => {
  it('cada valor estranho volta ao padrão, sem derrubar os outros', () => {
    for (const bad of [null, 5, 'x', [], {}]) expect(parseIndexDefaults(bad)).toEqual(standardDefaults());
    expect(parseIndexDefaults({ mode: 'always', limitMB: 1, rule: { files: 7, slowMs: 3000 } })).toEqual({ mode: 'always', limitMB: 16, rule: { ...standardDefaults().rule, slowMs: 3000 } });
    expect(parseIndexDefaults({ mode: 'x', limitMB: 'x' })).toEqual(standardDefaults());
  });
});

describe('padrão geral do índice (Git de verdade)', () => {
  let root: string;
  let data: string;
  const repos: string[] = [];
  const waitFor = async (cond: () => Promise<boolean>, ms = 30_000): Promise<boolean> => {
    for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, 50))) if (await cond()) return true;
    return false;
  };
  beforeAll(async () => {
    root = mkdtempSync(join(tmpdir(), 'gn-idxdef-'));
    data = join(root, 'data');
    for (const n of ['a', 'b']) {
      const dir = join(root, n);
      mkdirSync(dir);
      await runGit(dir, ['init', '-q', '-b', 'main']);
      for (const [k, v] of [['user.name', 'T'], ['user.email', 't@e.com'], ['commit.gpgsign', 'false'], ['core.fsmonitor', 'false']] as const) await runGit(dir, ['config', k, v]);
      writeFileSync(join(dir, 'x.txt'), 'texto\n');
      await runGit(dir, ['add', '.']);
      await runGit(dir, ['commit', '-qm', 'init']);
      repos.push(dir);
    }
  });
  afterAll(() => rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));

  it('quem não tem escolha própria segue o padrão; quem tem, não; e voltar ao padrão funciona', async () => {
    const idx = new SearchIndexes(data, () => undefined, {}, 0);
    const [a, b] = repos as [string, string];
    expect(await idx.info(a)).toMatchObject({ mode: 'auto', ownMode: false, ownLimit: false });
    await idx.configure(b, { mode: 'never' });
    await idx.setDefaults({ ...standardDefaults(), mode: 'always', limitMB: 512 });
    expect(await idx.info(a)).toMatchObject({ mode: 'always', ownMode: false, limitBytes: 512 * 1024 * 1024 });
    expect(await idx.info(b)).toMatchObject({ mode: 'never', ownMode: true, limitBytes: 512 * 1024 * 1024 });
    expect(await waitFor(async () => (await idx.info(a)).state === 'ready')).toBe(true); // "sempre" já cria
    expect((await idx.info(b)).state).toBe('none');
    expect(await idx.configure(b, { mode: null, limitMB: null })).toMatchObject({ mode: 'always', ownMode: false });
    expect(await waitFor(async () => (await idx.info(b)).state === 'ready')).toBe(true);
    await idx.disposeAll();
  });

  it('o padrão continua numa nova abertura, e a escolha de cada um também', async () => {
    const idx = new SearchIndexes(data, () => undefined, {}, 0);
    expect(idx.defaults).toMatchObject({ mode: 'always', limitMB: 512 });
    await idx.setDefaults(standardDefaults());
    expect((await idx.info(repos[0]!)).mode).toBe('auto');
    await idx.disposeAll();
  });

  it('um índice gravado por versão antiga: o modo diferente do de fábrica é escolha própria', async () => {
    const file = join(data, indexKey(repos[1]!), 'meta.json');
    const m = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
    delete m.ownMode;
    delete m.ownLimit;
    writeFileSync(file, JSON.stringify({ ...m, mode: 'never', limitMB: 2048 }));
    const idx = new SearchIndexes(data, () => undefined, {}, 0);
    expect(await idx.info(repos[1]!)).toMatchObject({ mode: 'never', ownMode: true, ownLimit: false });
    await idx.configure(repos[1]!, { mode: null });
    await idx.disposeAll();
  });

  it('lista o espaço e apaga todos, inclusive o de um repositório que não existe mais; nada fora das pastas de índice', async () => {
    const gone = join(data, 'f'.repeat(20));
    mkdirSync(gone);
    writeFileSync(join(gone, 'meta.json'), JSON.stringify({ v: 1, repo: join(root, 'sumiu'), mode: 'auto', state: 'ready', bytes: 10 }));
    const other = join(data, 'nao-e-indice');
    mkdirSync(other);
    const idx = new SearchIndexes(data, () => undefined, {}, 0);
    const list = await idx.list();
    expect(list).toHaveLength(3);
    expect(list.every((x) => x.bytes > 0)).toBe(true);
    expect(await idx.deleteAll()).toBe(3);
    expect(await idx.list()).toEqual([]);
    expect(existsSync(gone)).toBe(false);
    expect(existsSync(other)).toBe(true);
    expect(existsSync(join(repos[0]!, 'x.txt'))).toBe(true);
    await idx.disposeAll();
  });

  it('a regra do padrão vale, e a dos testes vence', () => {
    const idx = new SearchIndexes(join(root, 'r'), () => undefined, { files: 3 });
    expect(idx.rule).toMatchObject({ files: 3, slowMs: 1500 });
    idx.defaults = { ...standardDefaults(), rule: { ...standardDefaults().rule, slowMs: 3000 } };
    expect(idx.rule).toMatchObject({ files: 3, slowMs: 3000 });
  });
});
