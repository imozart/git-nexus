import { describe, expect, it } from 'vitest';
import type { BatchDoneEvent, BatchItemEvent, RepositoryMeta } from '@git-nexus/git-core/pure';
import { batchCsv, batchMarkdown, type BatchRow } from '@git-nexus/git-core/pure';
import { createBatchRunner, type BatchDeps } from '../src/worker/batch-runner';

const repo = (id: string): RepositoryMeta => ({ id, name: id, path: `/r/${id}`, lastOpenedAt: 0, isWsl: false });
const repos = (s: string): RepositoryMeta[] => [...s].map(repo);

/** Um "git" de mentira: cada repositório fica rodando até `release(id)`. */
function setup(lockKey: BatchDeps<string>['lockKey'] = async (p) => p) {
  const log: string[] = [];
  const dones: BatchDoneEvent[] = [];
  const items: BatchItemEvent[] = [];
  const open = new Map<string, (r: 'ok' | Error) => void>();
  let now = 0;
  let peak = 0;
  const runner = createBatchRunner<string>({
    lockKey,
    run: (path) =>
      new Promise((res, rej) => {
        peak = Math.max(peak, ++now);
        open.set(path.slice(3), (r) => {
          now--;
          if (r === 'ok') res({ state: 'ok', text: 'feito', commands: ['git x'] });
          else rej(r);
        });
      }),
    emit: (e) => {
      if (e.event === 'batchDone') dones.push(e.data);
      else {
        items.push(e.data);
        log.push(`${e.data.repoId}:${e.data.state}`);
      }
    },
  });
  const tick = (): Promise<void> => new Promise((r) => setTimeout(r, 5));
  const release = async (id: string, r: 'ok' | Error = 'ok'): Promise<void> => {
    open.get(id)!(r);
    open.delete(id);
    await tick();
  };
  return { runner, log, dones, items, open, tick, release, peak: () => peak };
}

describe('lote: execução', () => {
  it('roda poucos por vez, na ordem, e avisa o fim uma vez', async () => {
    const s = setup();
    const all = s.runner.start(repos('abcd'), 'x', 'L', 2);
    await s.tick();
    expect([...s.open.keys()]).toEqual(['a', 'b']);
    for (const id of 'abcd') await s.release(id);
    await all;
    expect(s.peak()).toBe(2);
    expect(s.log.filter((x) => x.endsWith(':ok'))).toHaveLength(4);
    expect(s.dones).toEqual([{ id: 'L' }]);
    expect(s.runner.running()).toBe(0);
  });
  it('a falha de um não afeta os outros', async () => {
    const s = setup();
    const all = s.runner.start(repos('abc'), 'x', 'L', 1);
    await s.tick();
    await s.release('a', new Error('caiu'));
    await s.release('b');
    await s.release('c');
    await all;
    expect(s.log).toEqual(['a:running', 'a:failed', 'b:running', 'b:ok', 'c:running', 'c:ok']);
    expect(s.items[1]).toMatchObject({ state: 'failed', text: 'caiu' });
  });
  it('Parar: quem está rodando termina, quem não começou fica parado', async () => {
    const s = setup();
    const all = s.runner.start(repos('abc'), 'x', 'L', 1);
    await s.tick();
    s.runner.stop('L');
    await s.release('a');
    await all;
    expect(s.log).toEqual(['a:running', 'a:ok', 'b:stopped', 'c:stopped']);
    expect(s.dones).toHaveLength(1);
  });
  it('tirar um da fila não afeta os outros; tirar quem já roda não faz nada', async () => {
    const s = setup();
    const all = s.runner.start(repos('abc'), 'x', 'L', 1);
    await s.tick();
    s.runner.stop('L', 'b');
    s.runner.stop('L', 'a');
    s.runner.stop('outro');
    await s.release('a');
    await s.release('c');
    await all;
    expect(s.log).toEqual(['a:running', 'a:ok', 'b:stopped', 'c:running', 'c:ok']);
  });
  it('worktrees do mesmo repositório rodam um depois do outro', async () => {
    const s = setup(async (p) => (p === '/r/a' || p === '/r/b' ? 'mesmo' : p));
    const all = s.runner.start(repos('abc'), 'x', 'L', 3);
    await s.tick();
    expect([...s.open.keys()]).toEqual(['a', 'c']);
    await s.release('a');
    expect([...s.open.keys()]).toEqual(['c', 'b']);
    await s.release('b');
    await s.release('c');
    await all;
  });
  it('sem saber a chave, roda assim mesmo', async () => {
    const s = setup(async () => Promise.reject(new Error('x')));
    const all = s.runner.start(repos('a'), 'x', 'L', 1);
    await s.tick();
    await s.release('a');
    await all;
    expect(s.log).toEqual(['a:running', 'a:ok']);
  });
  it('o mesmo lote não começa duas vezes', async () => {
    const s = setup();
    const all = s.runner.start(repos('a'), 'x', 'L', 1);
    await expect(s.runner.start(repos('a'), 'x', 'L', 1)).rejects.toThrow();
    await s.tick();
    await s.release('a');
    await all;
  });
});

describe('lote: relatório', () => {
  const rows: BatchRow[] = [
    { name: 'a|p_i', path: 'C:\\r\\a', state: 'ok', text: 'Agora em `x`\n<b>', commands: ['git switch a|b'], output: 'linha 1\nlinha "2"' },
    { name: '=SOMA(A1)', path: '/r/b', state: 'failed', text: '-1', commands: [] },
  ];
  it('Markdown: uma linha por repositório, e o conteúdo não vira formatação', () => {
    const md = batchMarkdown('Lote', rows).split('\n');
    expect(md[0]).toBe('# Lote');
    expect(md).toHaveLength(7);
    expect(md[4]).toContain('a\\|p\\_i');
    expect(md[4]).toContain('Agora em \\`x\\` \\<b\\>');
    expect(md[4]).toContain('<code>git switch a&#124;b</code>');
    expect(md[4]).toContain('`C:\\r\\a`');
    for (const l of md.slice(2, 6)) expect(l.replace(/\\\|/g, '').split('|')).toHaveLength(7);
  });
  it('Markdown: barra invertida antes da barra vertical não abre outra coluna', () => {
    const md = batchMarkdown('x', [{ name: 'a\\|b', path: 'C:\\x\\', state: 'ok', text: '\\|', commands: ['git x "a\\|b" `c` <d>'] }]).split('\n')[4]!;
    // como o GitHub lê: uma barra invertida escapa o caractere seguinte, e só uma barra vertical solta separa colunas
    expect(md.replace(/\\./g, '').split('|')).toHaveLength(7);
    expect(md).toContain('<code>git x "a&#92;&#124;b" &#96;c&#96; &#60;d&#62;</code>');
  });
  it('Markdown de consulta: a saída vai num bloco que ela não consegue fechar', () => {
    const md = batchMarkdown('x', [{ name: 'a', path: '/a', state: 'ok', text: 't', commands: [], output: 'um\n```\n# dois\n````\n' }, { name: 'b', path: '/b', state: 'skipped', text: 't', commands: [] }], true);
    expect(md).toContain('## a\n\n`````text\num\n```\n# dois\n````\n`````\n');
    expect(md).not.toContain('## b');
  });
  it('uma saída enorme, cheia de espaços, não trava o relatório', () => {
    const t0 = Date.now();
    const output = `${' '.repeat(200_000)}x`;
    batchMarkdown('x', [{ name: 'a', path: '/a', state: 'ok', text: 't', commands: [], output }], true);
    batchCsv([{ name: 'a', path: '/a', state: 'ok', text: output, commands: [output], output }]);
    expect(Date.now() - t0).toBeLessThan(1000);
  });
  it('CSV: aspas, quebra de linha e nada que a planilha execute', () => {
    const out = batchCsv(rows);
    expect(out.startsWith('\uFEFF')).toBe(true);
    expect(out).toContain('"linha 1\nlinha ""2"""');
    expect(out).toContain(`"'=SOMA(A1)"`);
    expect(out).toContain(`"'-1"`);
    expect(out.endsWith('\r\n')).toBe(true);
  });
});
