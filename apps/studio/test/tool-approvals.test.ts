import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { ToolApprovals } from '../src/entrypoints/tool-approvals';

const root = mkdtempSync(join(tmpdir(), 'gn-approvals-'));
afterAll(() => rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
let n = 0;
const fresh = (): string => join(root, `a${++n}.json`);

describe('ToolApprovals', () => {
  it('pergunta na primeira vez e lembra, inclusive numa nova abertura', async () => {
    const file = fresh();
    let asked = 0;
    const ask = async (): Promise<boolean> => (asked++, true);
    expect(await new ToolApprovals(file, ask).allowed('editor', 'ed {file}')).toBe(true);
    expect(await new ToolApprovals(file, ask).allowed('editor', ' ed {file} ')).toBe(true);
    expect(asked).toBe(1);
  });

  it('um texto diferente, ou o mesmo texto para outro uso, pergunta de novo', async () => {
    const asked: string[] = [];
    const a = new ToolApprovals(fresh(), async (k, c) => (asked.push(`${k}:${c}`), true));
    await a.allowed('editor', 'ed');
    await a.allowed('editor', 'ed -x');
    await a.allowed('terminal', 'ed');
    expect(asked).toEqual(['editor:ed', 'editor:ed -x', 'terminal:ed']);
  });

  it('negar não grava nada e pergunta na próxima', async () => {
    const file = fresh();
    let asked = 0;
    const a = new ToolApprovals(file, async () => (asked++, false));
    expect(await a.allowed('editor', 'ed')).toBe(false);
    expect(await a.allowed('editor', 'ed')).toBe(false);
    expect(asked).toBe(2);
    expect(() => readFileSync(file)).toThrow();
  });

  it('dois pedidos ao mesmo tempo fazem uma pergunta só', async () => {
    let asked = 0;
    const a = new ToolApprovals(fresh(), () => new Promise((r) => (asked++, setTimeout(() => r(true), 20))));
    expect(await Promise.all([a.allowed('editor', 'ed'), a.allowed('editor', 'ed')])).toEqual([true, true]);
    expect(asked).toBe(1);
  });

  it('um arquivo estragado não libera nada', async () => {
    const file = fresh();
    writeFileSync(file, '{"editor:ed": true}');
    expect(await new ToolApprovals(file, async () => false).allowed('editor', 'ed')).toBe(false);
  });
});
