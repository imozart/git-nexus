import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { gitFalse, blobSizes, plainPaths, readBlobs, type RunGit } from '../src/index-blobs.js';
import { runGit } from '../src/runner.js';

let root: string;
let repo: string;
let run: RunGit;
const blobs = new Map<string, string>();
const wr = (f: string, c: string | Buffer) => {
  mkdirSync(join(repo, f, '..'), { recursive: true });
  writeFileSync(join(repo, f), c);
};

beforeAll(async () => {
  root = mkdtempSync(join(tmpdir(), 'gitnexus-blobs-'));
  repo = join(root, 'r');
  await runGit(root, ['init', '-q', '-b', 'main', repo]);
  run = (args, opts) => runGit(repo, args, opts);
  for (const [k, v] of [['user.name', 'T'], ['user.email', 't@e.com'], ['commit.gpgsign', 'false'], ['core.autocrlf', 'false']] as const) await run(['config', k, v]);
  wr('a.txt', 'linha um\nlinha dois\n');
  wr('vazio.txt', '');
  wr('bin.dat', Buffer.from([0, 10, 10, 255, 13, 10, 0]));
  wr('ç/ação.txt', 'acentuado\n');
  wr('t/texto.txt', 'convertido\n');
  wr('f/lfs.bin', 'filtrado\n');
  wr('e/fim.txt', 'eol\n');
  wr('i/id.txt', '$Id$\n');
  wr('.gitattributes', 't/* text\nf/* filter=algum\ne/* eol=crlf\ni/* ident\nsem/* -text\n');
  wr('sem/x.txt', 'sem conversão\n');
  await run(['add', '-A']);
  await run(['commit', '-qm', 'base']);
  const ls = await run(['ls-files', '-s', '-z']);
  for (const rec of ls.stdout.split('\0').filter(Boolean)) {
    const tab = rec.indexOf('\t');
    blobs.set(rec.slice(tab + 1), rec.slice(0, tab).split(' ')[1]!);
  }
});

afterAll(() => rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));

describe('ler do Git o que ele entrega igual ao disco (#322)', () => {
  it('autocrlf: só desligado (ou não definido) deixa ler do Git', () => {
    for (const v of ['', 'false', 'FALSE', 'no', 'off', '0', ' false\n']) expect(gitFalse(v), v).toBe(true);
    for (const v of ['true', 'input', 'yes', '1']) expect(gitFalse(v), v).toBe(false);
  });

  it('fica de fora quem tem atributo que converte o conteúdo; `-text` não converte', async () => {
    const all = [...blobs.keys()];
    const plain = await plainPaths(run, all);
    expect([...plain].sort()).toEqual(['.gitattributes', 'a.txt', 'bin.dat', 'sem/x.txt', 'vazio.txt', 'ç/ação.txt'].sort());
  });

  it('com autocrlf ligado ou num clone parcial, nada vem do Git', async () => {
    const all = [...blobs.keys()];
    for (const [k, v] of [['core.autocrlf', 'true'], ['core.autocrlf', 'input'], ['extensions.partialClone', 'origin'], ['remote.origin.promisor', 'true']] as const) {
      await run(['config', k, v]);
      try {
        expect((await plainPaths(run, all)).size, `${k}=${v}`).toBe(0);
      } finally {
        if (k === 'core.autocrlf') await run(['config', k, 'false']);
        else await run(['config', '--unset', k]);
      }
    }
    expect((await plainPaths(run, all)).size).toBeGreaterThan(0);
  });

  it('o tamanho e o conteúdo de cada blob, na ordem pedida, com o vazio, o binário e o que falta', async () => {
    const names = ['a.txt', 'vazio.txt', 'bin.dat', 'ç/ação.txt'];
    const ids = names.map((n) => blobs.get(n)!);
    const missing = '0123456789abcdef0123456789abcdef01234567'.slice(0, ids[0]!.length);
    const sizes = await blobSizes(run, [...ids, missing]);
    for (const n of names) expect(sizes.get(blobs.get(n)!), n).toBe(readFileSync(join(repo, n)).length);
    expect(sizes.has(missing)).toBe(false);

    const got: Array<Buffer | null> = [];
    const n = await readBlobs(run, [ids[0]!, missing, ...ids.slice(1), ids[0]!], (i, b) => (got[i] = b));
    expect(n).toBe(6);
    expect(got[0]!.equals(readFileSync(join(repo, 'a.txt')))).toBe(true);
    expect(got[1]).toBeNull();
    expect(got[2]!.length).toBe(0);
    expect(got[3]!.equals(readFileSync(join(repo, 'bin.dat')))).toBe(true);
    expect(got[4]!.equals(readFileSync(join(repo, 'ç/ação.txt')))).toBe(true);
    expect(got[5]!.equals(got[0]!)).toBe(true);
  });

  it('conteúdo grande chega inteiro mesmo em vários pedaços da saída', async () => {
    const big = Buffer.alloc(3 * 1024 * 1024 + 17, 'abc\n');
    wr('grande.txt', big);
    await run(['add', 'grande.txt']);
    const id = (await run(['rev-parse', ':grande.txt'])).stdout.trim();
    const small = blobs.get('a.txt')!;
    const got: Buffer[] = [];
    await readBlobs(run, [small, id, small], (i, b) => (got[i] = b!));
    expect(got[1]!.equals(big)).toBe(true);
    expect(got[2]!.equals(got[0]!)).toBe(true);
  });
});
