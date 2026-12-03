import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, afterEach, describe, expect, it } from 'vitest';
import { closeMergeTool, mergeFileName, prepareMergeTool, readMergeTool, resolveConflictFile, runGit } from '../src/index.js';

const dirs: string[] = [];
afterAll(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true, maxRetries: 3 })));
const open: string[] = [];
afterEach(async () => {
  for (const id of open.splice(0)) await closeMergeTool(id);
});
const prepare = async (repo: string, file: string) => {
  const p = await prepareMergeTool(repo, file);
  open.push(p.id);
  return p;
};

/** Um merge parado: `file` com base, o meu lado e o outro (`null` = aquele lado não tem o arquivo). */
async function conflict(file: string, base: string | Buffer | null, ours: string | Buffer, theirs: string | Buffer | null): Promise<string> {
  const repo = mkdtempSync(join(tmpdir(), 'gn-mt-'));
  dirs.push(repo);
  const g = (...a: string[]) => runGit(repo, a);
  const put = async (c: string | Buffer | null, msg: string) => {
    const p = join(repo, file);
    mkdirSync(dirname(p), { recursive: true });
    if (c === null) rmSync(p, { force: true });
    else writeFileSync(p, c);
    writeFileSync(join(repo, 'outro.txt'), msg);
    await g('add', '-A');
    await g('commit', '-qm', msg);
  };
  await g('init', '-q', '-b', 'main');
  for (const [k, v] of [['user.name', 'T'], ['user.email', 't@e.com'], ['commit.gpgsign', 'false'], ['core.autocrlf', 'false']] as const) await g('config', k, v);
  await put(base, 'base');
  await g('checkout', '-qb', 'lado');
  await put(theirs, 'lado');
  await g('checkout', '-q', 'main');
  await put(ours, 'main');
  await runGit(repo, ['merge', 'lado'], { check: false });
  return repo;
}

describe('mergeFileName', () => {
  it('guarda o nome e a extensão, sem caracteres que atrapalhem', () => {
    expect(mergeFileName('src/app.ts', 'BASE')).toBe('app.BASE.ts');
    expect(mergeFileName('Makefile', 'LOCAL')).toBe('Makefile.LOCAL');
    expect(mergeFileName('.env', 'LOCAL')).toBe('.env.LOCAL');
    expect(mergeFileName('docs/ação.md', 'REMOTE')).toBe('ação.REMOTE.md');
    expect(mergeFileName('a/b & "c" $(d).txt', 'RESULT')).toBe('b____c____d_.RESULT.txt');
    expect(mergeFileName(`${'x'.repeat(300)}.ts`, 'BASE').length).toBeLessThan(80);
  });
});

describe('mesclador externo', () => {
  it('entrega as quatro versões numa cópia e não toca no repositório', async () => {
    const repo = await conflict('src/a.txt', 'base\n', 'minha\n', 'dela\n');
    const before = readFileSync(join(repo, 'src/a.txt'), 'utf8');
    const { files } = await prepare(repo, 'src/a.txt');
    expect(readFileSync(files.base, 'utf8')).toBe('base\n');
    expect(readFileSync(files.local, 'utf8')).toBe('minha\n');
    expect(readFileSync(files.remote, 'utf8')).toBe('dela\n');
    expect(readFileSync(files.merged, 'utf8')).toBe(before);
    expect(Object.values(files).every((f) => !f.startsWith(repo))).toBe(true);
    writeFileSync(files.merged, 'juntada\n');
    expect(readFileSync(join(repo, 'src/a.txt'), 'utf8')).toBe(before);
  });

  it('conta o que o programa salvou: nada, com conflito, pronto', async () => {
    const repo = await conflict('a.txt', 'base\n', 'minha\n', 'dela\n');
    const { id, files } = await prepare(repo, 'a.txt');
    expect(await readMergeTool(id)).toMatchObject({ changed: false, unresolved: true });
    writeFileSync(files.merged, `topo\n${readFileSync(files.merged, 'utf8')}`);
    expect(await readMergeTool(id)).toMatchObject({ changed: true, unresolved: true });
    writeFileSync(files.merged, 'juntada\n');
    const r = await readMergeTool(id);
    expect(r).toEqual({ text: 'juntada\n', changed: true, unresolved: false });
    expect(await resolveConflictFile(repo, 'a.txt', r!.text)).toBe(true);
    expect(readFileSync(join(repo, 'a.txt'), 'utf8')).toBe('juntada\n');
  });

  it('o arquivo criado nos dois lados abre com a base vazia', async () => {
    const repo = await conflict('novo.txt', null, 'minha\n', 'dela\n');
    const { files } = await prepare(repo, 'novo.txt');
    expect(readFileSync(files.base, 'utf8')).toBe('');
    expect(readFileSync(files.local, 'utf8')).toBe('minha\n');
  });

  it('o que não é texto contra texto é recusado (apagado, binário, sem conflito, fora do repositório)', async () => {
    const gone = await conflict('a.txt', 'base\n', 'minha\n', null);
    await expect(prepareMergeTool(gone, 'a.txt')).rejects.toThrow();
    const bin = await conflict('b.bin', Buffer.from([0, 1, 2]), Buffer.from([0, 1, 3]), Buffer.from([0, 1, 4]));
    await expect(prepareMergeTool(bin, 'b.bin')).rejects.toThrow();
    await expect(prepareMergeTool(bin, 'outro-que-nao-existe.txt')).rejects.toThrow();
    await expect(prepareMergeTool(bin, '../fora.txt')).rejects.toThrow();
  });

  it('um arquivo em Windows-1252 volta na codificação dele, mesmo se o programa salvar em UTF-8', async () => {
    const l1 = (s: string) => Buffer.from(s, 'latin1');
    const repo = await conflict('a.txt', l1('açúcar\n'), l1('maçã\n'), l1('pêra\n'));
    const { id, files } = await prepare(repo, 'a.txt');
    for (const saved of [l1('maçã e pêra\n'), Buffer.from('maçã e pêra\n', 'utf8')]) {
      writeFileSync(files.merged, saved);
      expect((await readMergeTool(id))?.text).toBe('maçã e pêra\n');
    }
    expect(await resolveConflictFile(repo, 'a.txt', 'maçã e pêra\n')).toBe(true);
    expect(readFileSync(join(repo, 'a.txt')).equals(l1('maçã e pêra\n'))).toBe(true);
  });

  it('o resultado de um conflito que mudou não vale (merge abortado, outro conflito no mesmo arquivo)', async () => {
    const repo = await conflict('a.txt', 'base\n', 'minha\n', 'dela\n');
    const { id, files } = await prepare(repo, 'a.txt');
    writeFileSync(files.merged, 'velha\n');
    await runGit(repo, ['merge', '--abort']);
    expect(await readMergeTool(id)).toBeNull();
    writeFileSync(join(repo, 'a.txt'), 'minha nova\n');
    await runGit(repo, ['commit', '-qam', 'muda']);
    await runGit(repo, ['merge', 'lado'], { check: false });
    expect(await readMergeTool(id)).toBeNull();
  });

  it('fechar apaga a cópia; sobra velha some, e a recente fica', async () => {
    const repo = await conflict('a.txt', 'base\n', 'minha\n', 'dela\n');
    const old = mkdtempSync(join(tmpdir(), 'gitnexus-merge-'));
    const recent = mkdtempSync(join(tmpdir(), 'gitnexus-merge-'));
    dirs.push(old, recent);
    const past = new Date(Date.now() - 8 * 24 * 3600 * 1000);
    utimesSync(old, past, past);
    const { id, files } = await prepare(repo, 'a.txt');
    expect(existsSync(old)).toBe(false);
    expect(existsSync(recent)).toBe(true);
    await closeMergeTool(id);
    expect(existsSync(dirname(files.merged))).toBe(false);
    expect(await readMergeTool(id)).toBeNull();
    await closeMergeTool('nao-existe');
  });
});
