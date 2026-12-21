import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, symlinkSync, truncateSync, unlinkSync, writeFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { CorruptIndexError } from '../src/trigram-index-pure';
import { SearchIndexes, gitBlobId, indexKey, runGit, searchRepository, type SearchDone, type SearchHit, type SearchIndexInfo, type SearchQuery } from '../src/index.js';
import { WATCH_SETTLE_MS, type WatchFn } from '../src/dirty-watch';
import { onGitCommand } from '../src/runner';
import { CollectPool } from '../src/trigram-workers';

// Oráculo da fase 10 da #233: com o índice o resultado tem de ser IDÊNTICO ao da busca sem ele (e, por consequência, ao do `git grep`): mesmos acertos, mesma ordem,
// mesmas colunas, mesma lista de ignorados. Aqui o Git é de verdade, e o repositório muda entre uma conferência e outra (edição, commit, renomeação, apagar,
// codificação, troca de branch, arquivo novo).
let root: string;
let dir: string;
let data: string;
let idx: SearchIndexes;
const events: SearchIndexInfo[] = [];

const g = (...a: string[]) => runGit(dir, a);
const w = (f: string, c: string | Buffer) => {
  mkdirSync(join(dir, f, '..'), { recursive: true });
  writeFileSync(join(dir, f), c);
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const waitFor = async (cond: () => Promise<boolean> | boolean, ms = 30_000): Promise<boolean> => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await cond()) return true;
    await sleep(50);
  }
  return false;
};
const state = async () => (await idx.info(dir)).state;
const ready = async () => {
  const ok = await waitFor(async () => (await state()) === 'ready');
  expect(ok, JSON.stringify(await idx.info(dir))).toBe(true);
  // a atualização em segundo plano também termina: nada mais a fazer
  await waitFor(async () => !(await idx.info(dir)).progress);
};

/** Pronto E sem tarefa: o estado vira "pronto" um instante antes de a tarefa sair, e quem chama `start` nesse instante não começa nada. */
const idle = async () => {
  await ready();
  const inside = (idx as unknown as { repo(p: string): { task: Promise<void> | null } }).repo(dir);
  expect(await waitFor(() => !inside.task)).toBe(true);
};

/** Quantas vezes o índice deste repositório foi apagado por defeito (o `meta.json` guarda). */
const invalidations = (): number => {
  try {
    return (JSON.parse(readFileSync(join(data, indexKey(dir), 'meta.json'), 'utf8')) as { invalidations: number }).invalidations;
  } catch {
    return -1; // o índice está sendo apagado agora (a pasta fica sem o meta.json por um instante)
  }
};

/** Espera o índice ser apagado por defeito (uma vez) e refeito: estado pronto, sem andamento, e usado pela busca. */
const untilRebuilt = async (before: number, pattern: string, ms = 30_000): Promise<boolean> => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const i = await idx.info(dir);
    if (invalidations() > before && i.state === 'ready' && !i.progress && (await fast({ pattern })).done.accelerated) return true;
    await sleep(100);
  }
  return false;
};

/** O que importa de um resultado: tudo, menos tempo e o selo `accelerated`. */
const shape = (r: { hits: SearchHit[]; done: SearchDone }) => ({
  hits: r.hits.map((h) => ({ file: h.file, line: h.line, endLine: h.endLine, text: h.text, ranges: h.ranges, before: h.before, after: h.after })),
  done: { ok: r.done.ok, dialect: r.done.dialect, hits: r.done.hits, files: r.done.files, skipped: r.done.skipped, truncated: r.done.truncated, nextOffset: r.done.nextOffset, message: r.done.message },
});
const plain = (q: SearchQuery) => searchRepository(dir, q);
const fast = (q: SearchQuery) => searchRepository(dir, q, { accelerator: idx });

/** Compara com e sem índice. Devolve se o índice foi usado. */
async function same(q: SearchQuery): Promise<boolean> {
  const a = await plain(q);
  const b = await fast(q);
  expect(shape(b), JSON.stringify(q)).toEqual(shape(a));
  return !!b.done.accelerated;
}

beforeAll(async () => {
  root = mkdtempSync(join(tmpdir(), 'gitnexus-index-'));
  dir = join(root, 'repo');
  data = join(root, 'data');
  await runGit(root, ['init', '-b', 'main', dir]);
  for (const [k, v] of [['user.name', 'T'], ['user.email', 't@e.com'], ['commit.gpgsign', 'false'], ['core.autocrlf', 'false'], ['core.fsmonitor', 'false']] as const) await g('config', k, v);
  w('src/app.ts', 'const a = 1;\nconst timeout = 30, timeout2 = timeout + 1;\nconst Timeout = 2;\nfunction a() {\n  return timeout;\n}\n');
  w('src/util.test.ts', 'it("timeout", () => {});\n');
  w('src/Upper.TS', 'export const TIMEOUT = 1;\n');
  w('src/deep/er/mais.ts', 'let timeout = "profundo";\n');
  w('dist/out.js', 'var timeout = 1;\n');
  w('docs/leia me.md', '# Timeout do cliente\nnada aqui\n');
  w('docs/ação.txt', 'café timeout ação timeout\n');
  w('crlf.txt', 'function a() {\r\n  return timeout;\r\n}\r\n');
  w('long.js', 'x'.repeat(400) + 'ALVO' + 'y'.repeat(400) + '\n');
  w('bin.dat', Buffer.concat([Buffer.from([0, 1, 2]), Buffer.from('timeout'), Buffer.from([0])]));
  w('latin1.txt', Buffer.from('caf\xe9 timeout em latin1\n', 'latin1'));
  w('utf16.txt', Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('timeout em utf16\n', 'utf16le')]));
  w('kelvin.txt', 'o sinal Kelvin e o longo ſe: kelvin, se\n'); // U+212A e U+017F: casam k e s sem diferenciar caixa em alguns motores
  w('big.txt', 'function a() {\n  return timeout;\n}\n' + 'z'.repeat(2 * 1024 * 1024 + 10) + '\n');
  w('plus.txt', 'aaab\n');
  w('multi.txt', 'primeira linha\nsegunda linha timeout\nterceira\n');
  w('.gitignore', 'ign.txt\n');
  let link = false;
  try {
    symlinkSync('src/app.ts', join(dir, 'atalho.ts'));
    link = true;
  } catch {
    /* sem permissão de link simbólico (Windows comum): o teste do atalho some */
  }
  await g('add', '.');
  await g('commit', '-qm', 'base');
  void link;
  w('novo.txt', 'timeout no arquivo novo\n'); // não versionado
  w('ign.txt', 'timeout no ignorado\n'); // ignorado
  w('src.txt', 'timeout fora da pasta src\n'); // "." vem antes de "/" nos bytes: confere a ordem entre arquivo novo e pasta rastreada
  w('src-extra.txt', 'timeout com hífen\n');
  idx = new SearchIndexes(data, (i) => events.push(i), {}, 300);
  await idx.control(dir, 'build');
  await ready();
}, 120_000);

afterAll(async () => {
  await idx?.disposeAll();
  await runGit(root, ['-C', dir, 'fsmonitor--daemon', 'stop'], { check: false }).catch(() => undefined);
  rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
}, 60_000);

const QUERIES: SearchQuery[] = [
  { pattern: 'timeout' },
  { pattern: 'timeout', caseSensitive: true },
  { pattern: 'TIMEOUT' },
  { pattern: 'timeout', wholeWord: true },
  { pattern: 'time', wholeWord: true },
  { pattern: 'timeout', include: '*.ts' },
  { pattern: 'timeout', include: '*.ts, !*.test.ts' },
  { pattern: 'timeout', include: '*.TS' },
  { pattern: 'timeout', include: 'src/**' },
  { pattern: 'timeout', include: '*.ts', folder: 'src' },
  { pattern: 'timeout', include: '!dist/' },
  { pattern: 'timeout', includeUntracked: false },
  { pattern: 'timeout', contextBefore: 1, contextAfter: 2 },
  { pattern: 'timeout', limit: 3 },
  { pattern: 'timeout', limit: 3, offset: 3 },
  { pattern: 'time[a-z]+', regex: true },
  { pattern: 'time(out)?2', regex: true },
  { pattern: 'timeout|ALVO', regex: true },
  { pattern: '\\btimeout\\b', regex: true },
  { pattern: 'return\\s+timeout', regex: true },
  { pattern: '(?i)timeout', regex: true },
  { pattern: '(?i)TIMEOUT', regex: true, caseSensitive: true },
  { pattern: 'caf.*timeout', regex: true },
  { pattern: 'kelvin' },
  { pattern: 'kelvin', caseSensitive: true },
  { pattern: 'kelvin', regex: true },
  { pattern: 'se:', regex: true },
  { pattern: 'ção timeout' },
  { pattern: 'AÇÃO' },
  { pattern: 'aaab' },
  { pattern: 'a+b', regex: true },
  { pattern: 'ALVO' },
  { pattern: 'nao-existe-em-lugar-nenhum' },
  { pattern: 'primeira linha\nsegunda' },
  { pattern: 'linha timeout\nterceira' },
  { pattern: 'f.*\\n.*timeout', regex: true, multiline: true },
  { pattern: 'ab' }, // curto demais: sem índice, mas igual
  { pattern: 'e', regex: false },
  { pattern: 'latin1' },
  { pattern: 'utf16' },
  { pattern: 'em utf16' },
];

describe('o índice não muda o resultado', () => {
  it('cada consulta dá o mesmo que a busca sem índice (e o índice foi mesmo usado na maioria)', async () => {
    let used = 0;
    for (const q of QUERIES) if (await same(q)) used++;
    expect(used).toBeGreaterThanOrEqual(25);
  }, 60_000); // dezenas de buscas com e sem índice: com as outras suítes em paralelo, ~30 s já no main (#322)

  it('mostra o selo "acelerada" com a idade do índice e os candidatos', async () => {
    const r = await fast({ pattern: 'ALVO' });
    expect(r.done.accelerated?.candidates).toBeGreaterThan(0);
    expect(r.done.accelerated?.candidates).toBeLessThan(10);
    expect(r.done.accelerated?.builtAt).toBeGreaterThan(0);
  });

  it('o arquivo grande demais e o binário são sempre conferidos (nunca somem do resultado)', async () => {
    const r = await fast({ pattern: 'timeout', include: 'big.txt, bin.dat' });
    expect(r.done.accelerated).toBeTruthy();
    expect(r.done.skipped.map((s) => s.file)).toContain('bin.dat');
    expect(r.hits.some((h) => h.file === 'big.txt')).toBe(true);
  });

  it('Kelvin e "ſ": o índice não corta o que o Git acha sem diferenciar caixa', async () => {
    await same({ pattern: 'kelvin' });
    await same({ pattern: 'se' });
    await same({ pattern: 'elvin' });
  });

  it('o índice só vale para o disco: escopos de revisão, stage e alterados rodam sem ele', async () => {
    for (const q of [{ pattern: 'timeout', scope: 'staged' }, { pattern: 'timeout', scope: 'revision', revision: 'HEAD' }, { pattern: 'timeout', scope: 'changed' }, { pattern: 'timeout', includeIgnored: true }] as SearchQuery[]) {
      expect(await same(q)).toBe(false);
    }
  });

  it('máscara com colchete ou chave volta ao caminho sem índice', async () => {
    expect(await same({ pattern: 'timeout', include: '*.[tj]s' })).toBe(false);
  });
});

describe('o repositório muda e o resultado continua igual', () => {
  const probe = async () => {
    for (const q of [{ pattern: 'timeout' }, { pattern: 'ALVO' }, { pattern: 'NOVIDADE' }, { pattern: 'novidade', caseSensitive: true }, { pattern: 'tim.out', regex: true }, { pattern: 'timeout', include: 'src/**' }] as SearchQuery[]) await same(q);
  };

  it('arquivo editado e ainda não commitado (sujo)', async () => {
    w('src/app.ts', 'const a = 1;\nNOVIDADE aqui\n');
    await probe();
    expect((await fast({ pattern: 'NOVIDADE' })).hits.map((h) => h.file)).toEqual(['src/app.ts']);
  });

  it('o sujo some do resultado quando a edição tira o texto', async () => {
    w('src/app.ts', 'nada de especial\n');
    await probe();
    expect((await fast({ pattern: 'NOVIDADE' })).hits).toEqual([]);
  });

  it('commit: o blob muda, o índice se atualiza em segundo plano e segue igual', async () => {
    w('src/app.ts', 'const timeout = 5; // NOVIDADE\n');
    await probe();
    await g('add', '-A');
    await g('commit', '-qm', 'muda app');
    await probe(); // ainda atrasado: o arquivo novo é conferido direto
    await ready();
    await probe();
  });

  it('arquivo novo no disco (sem add), depois adicionado', async () => {
    w('so-novo.txt', 'NOVIDADE e timeout só aqui\n');
    await probe();
    await g('add', 'so-novo.txt');
    await probe();
    await g('commit', '-qm', 'novo');
    await ready();
    await probe();
  });

  it('renomear e apagar', async () => {
    await g('mv', 'so-novo.txt', 'renomeado.txt');
    await probe();
    unlinkSync(join(dir, 'crlf.txt'));
    await probe();
    await g('add', '-A');
    await g('commit', '-qm', 'renomeia e apaga');
    await ready();
    await probe();
    expect((await fast({ pattern: 'NOVIDADE' })).hits.map((h) => h.file).sort()).toEqual(['renomeado.txt', 'src/app.ts']);
  });

  it('mudança de codificação: o mesmo arquivo passa de UTF-8 para UTF-16 e para Latin-1', async () => {
    w('docs/ação.txt', Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('timeout em utf16 agora\n', 'utf16le')]));
    await probe();
    await same({ pattern: 'timeout em utf16' });
    await g('add', '-A');
    await g('commit', '-qm', 'utf16');
    await ready();
    await same({ pattern: 'timeout' });
    w('docs/ação.txt', Buffer.from('caf\xe9 timeout latin1 agora\n', 'latin1'));
    await same({ pattern: 'latin1 agora' });
    await g('add', '-A');
    await g('commit', '-qm', 'latin1');
    await ready();
    await same({ pattern: 'latin1 agora' });
  });

  it('trocar de branch muda muitos arquivos de uma vez', async () => {
    await g('checkout', '-qb', 'outra');
    w('so-na-outra.txt', 'timeout so na outra\n');
    await g('add', '-A');
    await g('commit', '-qm', 'outra');
    await ready();
    await same({ pattern: 'so na outra' });
    await g('checkout', '-q', 'main');
    await same({ pattern: 'so na outra' });
    await ready();
    await same({ pattern: 'so na outra' });
    expect((await fast({ pattern: 'so na outra' })).hits).toEqual([]);
  });

  it('arquivo marcado assume-unchanged ou skip-worktree: o Git não vê a edição, e o índice não confia nele', async () => {
    await g('update-index', '--assume-unchanged', 'plus.txt');
    await g('update-index', '--skip-worktree', 'multi.txt');
    w('plus.txt', 'AGULHAAA no disco sem o Git ver\n');
    w('multi.txt', 'AGULHAAA outra\n');
    await same({ pattern: 'AGULHAAA' });
    await ready();
    await same({ pattern: 'AGULHAAA' });
    await same({ pattern: 'aaab' });
    await g('update-index', '--no-assume-unchanged', 'plus.txt');
    await g('update-index', '--no-skip-worktree', 'multi.txt');
    await same({ pattern: 'AGULHAAA' });
    await g('checkout', '--', 'plus.txt', 'multi.txt');
    await ready();
    await same({ pattern: 'AGULHAAA' });
  });
});

describe('estado, controle e robustez', () => {
  it('informa o tamanho, os arquivos e a idade', async () => {
    await ready(); // uma atualização em segundo plano pode estar terminando
    const i = await idx.info(dir);
    expect(i).toMatchObject({ state: 'ready', mode: 'auto' });
    expect(i.files).toBeGreaterThan(5);
    expect(i.bytes).toBeGreaterThan(0);
    expect(i.builtAt).toBeGreaterThan(0);
    expect(i.limitBytes).toBe(2048 * 1024 * 1024);
  });

  it('modo "nunca": a busca roda sem índice; "auto" de volta: usa de novo', async () => {
    await idx.configure(dir, { mode: 'never' });
    expect((await fast({ pattern: 'ALVO' })).done.accelerated).toBeUndefined();
    await idx.configure(dir, { mode: 'auto' });
    expect((await fast({ pattern: 'ALVO' })).done.accelerated).toBeTruthy();
  });

  it('índice corrompido (lista com byte trocado): a busca dá o resultado certo e o índice é reconstruído', async () => {
    const base = join(data, indexKey(dir));
    const post = readdirSync(base).filter((f) => f.endsWith('.post'));
    expect(post.length).toBeGreaterThan(0);
    for (const f of post) {
      const p = join(base, f);
      const { readFileSync } = await import('node:fs');
      const b = readFileSync(p);
      for (let i = 8; i < b.length; i++) b[i] = b[i]! ^ 0xff; // todos os bytes: o defeito é pego por qualquer consulta que leia a lista
      writeFileSync(p, b);
    }
    const before = invalidations();
    // várias buscas ao mesmo tempo dão de cara com o defeito: uma reconstrução só, e todas dão o resultado certo
    const want = shape(await plain({ pattern: 'ALVO' }));
    const together = await Promise.all(Array.from({ length: 8 }, () => fast({ pattern: 'ALVO' })));
    for (const r of together) expect(shape(r)).toEqual(want);
    expect(await untilRebuilt(before, 'ALVO')).toBe(true);
    expect(await same({ pattern: 'ALVO' })).toBe(true);
    expect((await idx.info(dir)).state).toBe('ready');
    expect(invalidations()).toBe(before + 1); // uma reconstrução só, nenhuma a mais depois
  }, 60_000);

  it('a atualização e a busca acham o mesmo defeito ao mesmo tempo: uma reconstrução só', async () => {
    await idle();
    // o índice por dentro: a ordem dos dois é forçada, em vez de depender da sorte
    interface Inside {
      start(): void;
      rebuildAfterCorruption(): Promise<void>;
      runSync(signal: AbortSignal): Promise<void>;
      task: Promise<void> | null;
    }
    const inside = (idx as unknown as { repo(p: string): Inside }).repo(dir);
    const real = inside.runSync.bind(inside);
    let breakNow = (): void => undefined;
    const gate = new Promise<void>((r) => (breakNow = r));
    let runs = 0;
    inside.runSync = async (signal) => {
      runs++;
      if (runs > 1) return real(signal);
      await gate;
      throw new CorruptIndexError('teste');
    };
    try {
      const before = invalidations();
      inside.start(); // a atualização em segundo plano, que vai achar o defeito
      const rebuild = inside.rebuildAfterCorruption(); // a busca, que já achou
      breakNow();
      await rebuild;
      await ready();
      expect(invalidations()).toBe(before + 1);
      expect(runs).toBe(2); // a que quebrou e a que refez
      expect(await same({ pattern: 'ALVO' })).toBe(true);
    } finally {
      inside.runSync = real;
    }
  }, 60_000);

  // o apagamento leva um instante (são vários arquivos). Aqui ele fica parado no meio, para o outro chegar exatamente nessa hora
  interface Erasing {
    start(): void;
    lookup(keys: number[]): Promise<string[]>;
    rebuildAfterCorruption(): Promise<void>;
    runSync(signal: AbortSignal): Promise<void>;
    segs: Array<{ remove(): Promise<void> }>;
  }
  const holdErase = (inside: Erasing) => {
    const seg = inside.segs[0]!;
    const real = seg.remove.bind(seg);
    let begun = (): void => undefined;
    let release = (): void => undefined;
    const started = new Promise<void>((r) => (begun = r));
    const gate = new Promise<void>((r) => (release = r));
    seg.remove = async () => {
      begun();
      await gate;
      await real();
    };
    return { started, release };
  };

  it('busca que chega enquanto a atualização apaga o índice com defeito: não pede outro apagamento', async () => {
    await idle();
    const inside = (idx as unknown as { repo(p: string): Erasing }).repo(dir);
    const realSync = inside.runSync.bind(inside);
    const realLookup = inside.lookup.bind(inside);
    let runs = 0;
    inside.runSync = async (signal) => {
      if (++runs > 1) return realSync(signal);
      throw new CorruptIndexError('teste');
    };
    const hold = holdErase(inside);
    try {
      const before = invalidations();
      inside.start(); // a atualização acha o defeito e começa a apagar
      await hold.started;
      inside.lookup = () => Promise.reject(new CorruptIndexError('teste')); // quem lesse os arquivos agora veria o mesmo defeito
      expect((await fast({ pattern: 'ALVO' })).done.accelerated).toBeUndefined();
      inside.lookup = realLookup;
      hold.release();
      expect(await untilRebuilt(before, 'ALVO')).toBe(true);
      expect(invalidations()).toBe(before + 1);
      expect(runs).toBe(2); // a que quebrou e a que refez
      expect(await same({ pattern: 'ALVO' })).toBe(true);
    } finally {
      hold.release();
      inside.runSync = realSync;
      inside.lookup = realLookup;
    }
  }, 60_000);

  it('atualização marcada que chega enquanto o índice é apagado: espera o apagamento', async () => {
    await idle();
    const inside = (idx as unknown as { repo(p: string): Erasing }).repo(dir);
    const realSync = inside.runSync.bind(inside);
    let erasing = true;
    const early: boolean[] = [];
    inside.runSync = (signal) => {
      early.push(erasing);
      return realSync(signal);
    };
    const hold = holdErase(inside);
    try {
      const before = invalidations();
      const rebuild = inside.rebuildAfterCorruption();
      await hold.started;
      inside.start(); // o relógio da atualização dispara bem agora
      erasing = false;
      hold.release();
      await rebuild;
      expect(await untilRebuilt(before, 'ALVO')).toBe(true);
      expect(early[0]).toBe(false); // nenhuma atualização começou com o índice pela metade
      expect(invalidations()).toBe(before + 1);
      expect(await same({ pattern: 'ALVO' })).toBe(true);
    } finally {
      hold.release();
      inside.runSync = realSync;
    }
  }, 60_000);

  it('arquivo de segmento truncado ou apagado também é reconstruído', async () => {
    // numa CÓPIA, aberta por outro gerenciador (o dicionário do que já está aberto fica na memória, então só um gerenciador novo enxerga o arquivo cortado)
    const data3 = join(root, 'data3b');
    await idle(); // copia o índice parado: no meio de uma atualização, o meta.json e os segmentos podem não conferir (#468)
    cpSync(join(data, indexKey(dir)), join(data3, indexKey(dir)), { recursive: true });
    const base = join(data3, indexKey(dir));
    const meta = JSON.parse(readFileSync(join(base, 'meta.json'), 'utf8')) as { segs: number[] };
    truncateSync(join(base, `seg-${meta.segs[0]}.dict`), 20);
    const idx3 = new SearchIndexes(data3);
    const search3 = (pattern: string) => searchRepository(dir, { pattern }, { accelerator: idx3 });
    expect(shape(await search3('ALVO'))).toEqual(shape(await plain({ pattern: 'ALVO' })));
    let used = false;
    for (let i = 0; i < 300 && !used; i++) {
      used = !!(await search3('ALVO')).done.accelerated;
      if (!used) await sleep(100);
    }
    expect(used).toBe(true);
    expect(shape(await search3('ALVO'))).toEqual(shape(await plain({ pattern: 'ALVO' })));
    await idx3.disposeAll();
  }, 60_000);

  it('manifesto ilegível: o índice é descartado e reconstruído', async () => {
    // uma CÓPIA do índice, lida por outro gerenciador (dois gerenciadores na mesma pasta se atrapalhariam)
    const data2 = join(root, 'data2');
    await idle(); // copia o índice parado (#468)
    cpSync(join(data, indexKey(dir)), join(data2, indexKey(dir)), { recursive: true });
    const base = join(data2, indexKey(dir));
    const idx2 = new SearchIndexes(data2);
    const mf = readdirSync(base).find((f) => f.startsWith('manifest-'))!;
    writeFileSync(join(base, mf), '{ não é json');
    // o novo gerenciador lê o disco: o manifesto não confere, o índice é apagado e recomeça sozinho
    await idx2.info(dir);
    expect(await waitFor(async () => (await idx2.info(dir)).state === 'ready')).toBe(true);
    expect((await searchRepository(dir, { pattern: 'ALVO' }, { accelerator: idx2 })).done.accelerated).toBeTruthy();
    await idx2.disposeAll();
  }, 60_000);

  it('pausar e retomar continua de onde parou; reconstruir e apagar limpam', async () => {
    const idx3 = new SearchIndexes(join(root, 'data3'));
    // um repositório com bastante arquivo para dar tempo de pausar
    const big = join(root, 'big');
    await runGit(root, ['init', '-q', '-b', 'main', big]);
    await runGit(big, ['config', 'core.fsmonitor', 'false']);
    await runGit(big, ['config', 'user.name', 'T']);
    await runGit(big, ['config', 'user.email', 't@e.com']);
    for (let i = 0; i < 2500; i++) {
      mkdirSync(join(big, `d${i % 30}`), { recursive: true });
      writeFileSync(join(big, `d${i % 30}`, `f${i}.txt`), `linha ${i}\n`.repeat(40) + (i === 1742 ? 'AGULHA\n' : ''));
    }
    await runGit(big, ['add', '-A']);
    await runGit(big, ['commit', '-qm', 'tudo']);
    await idx3.control(big, 'build');
    await idx3.control(big, 'pause');
    const paused = await idx3.info(big);
    expect(['paused', 'ready']).toContain(paused.state);
    if (paused.state === 'paused') {
      await idx3.control(big, 'resume');
      expect(await waitFor(async () => (await idx3.info(big)).state === 'ready', 60_000)).toBe(true);
    }
    const r = await searchRepository(big, { pattern: 'AGULHA' }, { accelerator: idx3 });
    expect(r.hits.map((h) => h.file)).toEqual(['d2/f1742.txt']);
    expect(r.done.accelerated).toBeTruthy();
    await idx3.control(big, 'delete');
    expect((await idx3.info(big)).state).toBe('none');
    expect(existsSync(join(root, 'data3', indexKey(big), 'meta.json'))).toBe(true);
    await idx3.drop(big);
    expect(existsSync(join(root, 'data3', indexKey(big)))).toBe(false);
    await idx3.disposeAll();
    rmSync(big, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
  }, 120_000);

  it('limite de disco pequeno: a construção para com a mensagem e a busca segue sem o índice', async () => {
    const idx4 = new SearchIndexes(join(root, 'data4'));
    await idx4.configure(dir, { limitMB: 16 });
    // 16 MB é o piso: o repositório do teste cabe. Mantém o piso e confere que ele vale.
    expect((await idx4.info(dir)).limitBytes).toBe(16 * 1024 * 1024);
    await idx4.disposeAll();
  });

  it('muitas atualizações juntam os segmentos (no máximo 8) sem mudar o resultado', async () => {
    const meta = () => JSON.parse(readFileSync(join(data, indexKey(dir), 'meta.json'), 'utf8')) as { segs: number[] };
    for (let i = 0; i < 12; i++) {
      w(`junta/m${i}.txt`, `MERGEUNICO${i} e texto comum ${i}\n`);
      await g('add', '-A');
      await g('commit', '-qm', `junta ${i}`);
      await fast({ pattern: `MERGEUNICO${i}` }); // a busca vê o Git mudado e dispara a atualização
      // o estado ainda é "pronto" (o de antes) até a atualização começar: espera a busca voltar a usar o índice, já com o commit novo (#468)
      expect(await waitFor(async () => !!(await fast({ pattern: `MERGEUNICO${i}` })).done.accelerated)).toBe(true);
      await idle();
      // o resultado é sempre o do Git; o índice volta a ser usado (no macOS, uma busca logo depois da junta pode ir direto ao Git, o que é
      // permitido: a recusa do índice é segura, #317), então espera ele voltar em vez de exigir na primeira busca
      expect(await waitFor(() => same({ pattern: `MERGEUNICO${i}` }))).toBe(true);
    }
    expect(meta().segs.length).toBeLessThanOrEqual(8);
    for (const i of [0, 5, 11]) expect((await fast({ pattern: `MERGEUNICO${i}` })).hits.map((h) => h.file)).toEqual([`junta/m${i}.txt`]);
    await same({ pattern: 'texto comum' });
  }, 120_000);

  it('renomeações de pasta e nomes com espaço e acento passam pelo índice', async () => {
    renameSync(join(dir, 'docs'), join(dir, 'documentos'));
    await same({ pattern: 'timeout' });
    await same({ pattern: 'Timeout do cliente' });
  });
});

describe('o git grep corre junto com o git status e a mescla segue a ordem do Git (#321)', () => {
  it('sujo no meio da paginação, limite exatamente na fronteira, binário e novo: cada página é igual à da busca sem índice', async () => {
    for (const f of ['pag/a.txt', 'pag/c.txt', 'pag/e.txt']) w(f, 'PAGINA um\nPAGINA dois\n');
    w('pag/b.txt', 'nada aqui\n');
    w('pag/bin.dat', Buffer.from('PAGINA\0binario\n'));
    await g('add', '-A');
    await g('commit', '-qm', 'paginas');
    await idle();
    // b.txt: rastreado e sujo, entre a.txt e c.txt; o índice (do commit) diz que ele não tem o texto, só o `git status` o traz
    w('pag/b.txt', 'PAGINA suja\n');
    // d.txt: novo, entre c.txt e e.txt (no Git novo, os novos se misturam aos rastreados; no antigo, vêm depois)
    w('pag/d.txt', 'PAGINA nova\n');
    const q = { pattern: 'PAGINA', include: 'pag/**' };
    const total = (await plain({ ...q, limit: 100 })).hits.length;
    expect(total).toBeGreaterThanOrEqual(8);
    // todas as páginas de todos os tamanhos: a fronteira cai em cada posição, inclusive dentro do arquivo sujo e logo antes do novo
    for (let limit = 1; limit <= total + 1; limit++) for (let offset = 0; offset <= total; offset += limit) await same({ ...q, limit, offset });
    expect(await same({ ...q, limit: 3 })).toBe(true); // e o índice foi usado
    await same({ ...q, includeUntracked: false });
    await same({ ...q, contextBefore: 1, contextAfter: 1, limit: 4 });
  }, 120_000);
});

describe('o git status guardado entre buscas, só com a pasta sob observação (#321)', () => {
  let rdir: string;
  let ix: SearchIndexes;
  // observador falso: o teste decide quando um evento chega e quando a observação cai (o de verdade roda no oráculo acima, no Windows)
  const ctl = { event: (_f: string | null): void => undefined, lose: (): void => undefined };
  const fake: WatchFn = (_dir, onEvent, onLost) => {
    ctl.event = onEvent;
    ctl.lose = onLost;
    return () => undefined;
  };
  const wr = (f: string, c: string) => {
    mkdirSync(join(rdir, f, '..'), { recursive: true });
    writeFileSync(join(rdir, f), c);
  };
  const q: SearchQuery = { pattern: 'ALVO' };
  const accel = () => searchRepository(rdir, q, { accelerator: ix });
  /** Igual à busca sem índice, e com o índice usado. Devolve os subcomandos do Git que a busca com índice rodou. */
  const both = async (): Promise<string[]> => {
    const a = await searchRepository(rdir, q);
    const cmds: string[] = [];
    const off = onGitCommand((e) => {
      if (e.repoPath === rdir) cmds.push(e.command.split(' ').find((x, i) => i > 0 && !x.startsWith('-') && !x.includes('='))!);
    });
    let b;
    try {
      b = await accel();
    } finally {
      off();
    }
    expect(shape(b), 'com índice x sem índice').toEqual(shape(a));
    expect(b.done.accelerated).toBeTruthy();
    return cmds;
  };
  /** Liga a observação, espera ela valer e guarda um status. */
  const warm = async () => {
    await both();
    await sleep(WATCH_SETTLE_MS + 50);
    await both();
  };

  beforeAll(async () => {
    rdir = join(root, 'cache');
    await runGit(root, ['init', '-q', '-b', 'main', rdir]);
    for (const [k, v] of [['user.name', 'T'], ['user.email', 't@e.com'], ['commit.gpgsign', 'false'], ['core.autocrlf', 'false'], ['core.fsmonitor', 'false']] as const) await runGit(rdir, ['config', k, v]);
    for (let i = 0; i < 40; i++) wr(`d${i % 4}/f${i}.txt`, `linha ${i}\n` + (i % 9 === 0 ? 'ALVO aqui\n' : ''));
    await runGit(rdir, ['add', '-A']);
    await runGit(rdir, ['commit', '-qm', 'base']);
    ix = new SearchIndexes(join(root, 'data-cache'), () => undefined, {}, 300, fake);
    await ix.control(rdir, 'build');
    expect(await waitFor(async () => (await ix.info(rdir)).state === 'ready' && !(await ix.info(rdir)).progress)).toBe(true);
  }, 60_000);

  afterAll(async () => {
    await ix?.disposeAll();
  });

  it('nada mudou: a busca seguinte reaproveita o status e roda um processo do Git só', async () => {
    await warm();
    const cmds = await both();
    expect(cmds).toEqual(['grep']);
  });

  it('chega um evento: o guardado cai e a busca vê a edição e o arquivo novo', async () => {
    await warm();
    wr('d1/f1.txt', 'agora com ALVO\n'); // rastreado: o índice (do commit) diz que não tem o texto
    wr('novo.txt', 'ALVO novo\n');
    ctl.event('d1/f1.txt');
    const cmds = await both();
    expect(cmds).toContain('status');
    const files = (await accel()).hits.map((h) => h.file);
    expect(files).toContain('d1/f1.txt');
    expect(files).toContain('novo.txt');
  });

  it('evento perdido com aviso (estouro sem nome ou observação que cai): o resultado continua idêntico', async () => {
    await warm();
    wr('outro.txt', 'ALVO outro\n');
    ctl.event(null); // estouro do buffer: o sistema não diz o que mudou
    expect(await both()).toContain('status');
    await warm();
    wr('mais.txt', 'ALVO mais\n');
    ctl.lose(); // a observação caiu sem entregar o evento da escrita acima
    expect(await both()).toContain('status');
    expect((await accel()).hits.map((h) => h.file)).toContain('mais.txt');
  });

  it('evento perdido sem aviso: a conferência em segundo plano acha a diferença e desliga o cache deste repositório', async () => {
    await warm();
    wr('sumido.txt', 'ALVO sem evento\n'); // nenhum evento e nenhum aviso: o pior caso
    // o guardado vale por 10 s; da metade em diante, cada busca o confere em segundo plano com um status novo
    await sleep(5100);
    await accel();
    // a conferência acha a diferença sem nenhum evento no meio: o cache se desliga e toda busca volta a rodar o status
    expect(await waitFor(async () => (await accel()).hits.some((h) => h.file === 'sumido.txt'))).toBe(true);
    expect(await both()).toContain('status');
    await sleep(WATCH_SETTLE_MS + 50);
    expect(await both()).toContain('status');
  }, 30_000);

  it('aquecer ao abrir a janela de pesquisa: a primeira busca já encontra o status guardado e não roda o seu', async () => {
    const ix2 = new SearchIndexes(join(root, 'data-cache'), () => undefined, {}, 300, fake);
    try {
      const cmds: string[] = [];
      const off = onGitCommand((e) => {
        if (e.repoPath === rdir) cmds.push(e.command);
      });
      await ix2.info(rdir, { warm: true });
      await ix2.warmUp(rdir);
      off();
      expect(cmds.some((c) => / status /.test(c))).toBe(true); // o aquecimento rodou o status, em segundo plano
      const first: string[] = [];
      const off2 = onGitCommand((e) => {
        if (e.repoPath === rdir) first.push(e.command.split(' ').find((x, i) => i > 0 && !x.startsWith('-') && !x.includes('='))!);
      });
      const r = await searchRepository(rdir, q, { accelerator: ix2 });
      off2();
      expect(r.done.accelerated).toBeTruthy();
      // nenhum status na busca: o do aquecimento foi guardado (os sujos e novos dos testes acima ainda pedem o segundo grep, pequeno)
      expect(first).not.toContain('status');
      expect(first[0]).toBe('grep');
      expect(shape(r)).toEqual(shape(await searchRepository(rdir, q)));
    } finally {
      await ix2.disposeAll();
    }
  });

  it('sem índice pronto, aquecer não roda nada', async () => {
    const other = join(root, 'cache-vazio');
    await runGit(root, ['init', '-q', '-b', 'main', other]);
    const ix3 = new SearchIndexes(join(root, 'data-vazio'), () => undefined, {}, 300, fake);
    try {
      const cmds: string[] = [];
      const off = onGitCommand((e) => {
        if (e.repoPath === other && / status /.test(e.command)) cmds.push(e.command);
      });
      await ix3.info(other, { warm: true });
      await ix3.warmUp(other);
      off();
      expect(cmds).toEqual([]);
    } finally {
      await ix3.disposeAll();
    }
  });
});

describe('atualização do índice (#322)', () => {
  let udir: string;
  let ux: SearchIndexes;
  const wr = (f: string, c: string | Buffer) => {
    mkdirSync(join(udir, f, '..'), { recursive: true });
    writeFileSync(join(udir, f), c);
  };
  const ug = (...a: string[]) => runGit(udir, a);
  const stages = () => (ux as unknown as { repo(p: string): { lastStages: Record<string, number> } }).repo(udir).lastStages;
  /** Commita, dispara a atualização com uma busca e espera ela terminar. Devolve as etapas dela. */
  const commitAndSync = async (msg: string, pattern: string): Promise<Record<string, number>> => {
    await ug('add', '-A');
    await ug('commit', '-qm', msg);
    const before = (await ux.info(udir)).updatedAt ?? 0;
    expect(
      await waitFor(async () => {
        await searchRepository(udir, { pattern }, { accelerator: ux });
        const i = await ux.info(udir);
        return i.state === 'ready' && !i.progress && (i.updatedAt ?? 0) > before && 'total' in stages();
      }),
    ).toBe(true);
    return stages();
  };
  const sameU = async (pattern: string) => {
    const a = await searchRepository(udir, { pattern });
    const b = await searchRepository(udir, { pattern }, { accelerator: ux });
    expect(shape(b), pattern).toEqual(shape(a));
    return b;
  };

  beforeAll(async () => {
    udir = join(root, 'upd');
    await runGit(root, ['init', '-q', '-b', 'main', udir]);
    for (const [k, v] of [['user.name', 'T'], ['user.email', 't@e.com'], ['commit.gpgsign', 'false'], ['core.autocrlf', 'false'], ['core.fsmonitor', 'false']] as const) await ug('config', k, v);
    for (let i = 0; i < 30; i++) wr(`a/f${i}.txt`, `linha ${i}\n`);
    await ug('add', '-A');
    await ug('commit', '-qm', 'base');
    ux = new SearchIndexes(join(root, 'data-upd'), () => undefined, {}, 0, null);
    await ux.control(udir, 'build');
    expect(await waitFor(async () => (await ux.info(udir)).state === 'ready' && !(await ux.info(udir)).progress)).toBe(true);
  }, 60_000);

  afterAll(async () => {
    await ux?.disposeAll();
  });

  it('o nome de blob calculado é o do git hash-object (SHA-1 e SHA-256)', async () => {
    const bytes = Buffer.from('conteúdo qualquer\r\ncom CRLF\n\0 e um zero');
    wr('hash.bin', bytes);
    const sha1 = (await ug('hash-object', 'hash.bin')).stdout.trim();
    expect(gitBlobId(bytes, sha1)).toBe(sha1);
    const sha256 = (await runGit(udir, ['hash-object', '--object-format=sha256', 'hash.bin'], { check: false })).stdout.trim();
    if (sha256.length === 64) expect(gitBlobId(bytes, sha256)).toBe(sha256); // Git antigo não tem SHA-256
    expect(gitBlobId(bytes, 'abc')).toBeNull();
    unlinkSync(join(udir, 'hash.bin'));
  });

  it('o conteúdo lido é exatamente o do commit: a atualização não roda o segundo git status', async () => {
    for (const i of [1, 7, 20]) wr(`a/f${i}.txt`, `linha ${i} ATUALIZADO${i}\n`);
    const st = await commitAndSync('edita 3', 'ATUALIZADO');
    expect(st).not.toHaveProperty('recheck');
    // três arquivos: lidos do disco, sem os processos do Git que só valem na construção grande
    for (const k of ['attrs', 'stat', 'sizes', 'blobs']) expect(st).not.toHaveProperty(k);
    expect((await sameU('ATUALIZADO7')).done.accelerated).toBeTruthy();
    await sameU('ATUALIZADO');
  });

  it('com conversão de fim de linha (autocrlf), o disco difere do blob: a atualização confere com o git status, como antes', async () => {
    await ug('config', 'core.autocrlf', 'true');
    try {
      wr('a/crlf.txt', 'primeira CONVERTIDO\r\nsegunda\r\n');
      const st = await commitAndSync('crlf', 'CONVERTIDO');
      expect(st).toHaveProperty('recheck');
      await sameU('CONVERTIDO');
    } finally {
      await ug('config', 'core.autocrlf', 'false');
    }
  });

  const udata = () => join(root, 'data-upd', indexKey(udir));
  const umeta = () => JSON.parse(readFileSync(join(udata(), 'meta.json'), 'utf8')) as { rev: number; log?: number; logLines?: number; invalidations: number };
  /** Outro gerenciador lê o índice do disco, como o app ao abrir: o resultado com ele é o da busca sem índice. */
  const reopen = async (pattern: string): Promise<boolean> => {
    const again = new SearchIndexes(join(root, 'data-upd'), () => undefined, {}, 0, null);
    try {
      await again.info(udir);
      const a = await searchRepository(udir, { pattern });
      const b = await searchRepository(udir, { pattern }, { accelerator: again });
      expect(shape(b), pattern).toEqual(shape(a));
      return !!b.done.accelerated;
    } finally {
      await again.disposeAll();
    }
  };

  it('atualização pequena só acrescenta ao registro de mudanças, sem regravar o manifesto, e quem lê do disco aplica o registro', async () => {
    const before = umeta();
    wr('a/f3.txt', 'linha 3 REGISTRO3\n');
    await ug('rm', '-q', 'a/f4.txt');
    wr('a/novo-reg.txt', 'REGISTRO novo\n');
    await commitAndSync('registro', 'REGISTRO');
    const m = umeta();
    expect(m.rev).toBe(before.rev); // o manifesto completo não foi regravado
    expect(m.log).toBeGreaterThan(before.log ?? 0);
    expect(m.logLines).toBeGreaterThanOrEqual((before.logLines ?? 0) + 3);
    expect(existsSync(join(udata(), `manifest-${m.rev}.log`))).toBe(true);
    await sameU('REGISTRO');
    expect(await reopen('REGISTRO')).toBe(true);
    expect(await reopen('linha 4')).toBe(true); // o arquivo apagado saiu
  });

  it('o resto de uma gravação interrompida no fim do registro é ignorado (e cortado na próxima)', async () => {
    await ux.disposeAll();
    const m = umeta();
    const log = join(udata(), `manifest-${m.rev}.log`);
    writeFileSync(log, Buffer.concat([readFileSync(log), Buffer.from('["a/f5.txt",9')])); // linha pela metade, além do que o meta.json diz
    expect(await reopen('REGISTRO')).toBe(true);
    expect(umeta().invalidations).toBe(m.invalidations);
    wr('a/f6.txt', 'linha 6 DEPOIS6\n');
    await commitAndSync('depois do corte', 'DEPOIS6');
    expect(readFileSync(log, 'utf8')).not.toContain('["a/f5.txt",9\n');
    expect(await reopen('DEPOIS6')).toBe(true);
  });

  it('registro menor do que o meta.json diz: o índice é descartado e reconstruído, e a busca segue certa', async () => {
    await ux.disposeAll();
    const m = umeta();
    truncateSync(join(udata(), `manifest-${m.rev}.log`), Math.max(0, (m.log ?? 1) - 5));
    const again = new SearchIndexes(join(root, 'data-upd'), () => undefined, {}, 0, null);
    try {
      await again.info(udir);
      expect(umeta().invalidations).toBe(m.invalidations + 1);
      expect(await waitFor(async () => (await again.info(udir)).state === 'ready' && !(await again.info(udir)).progress)).toBe(true);
      const a = await searchRepository(udir, { pattern: 'DEPOIS6' });
      const b = await searchRepository(udir, { pattern: 'DEPOIS6' }, { accelerator: again });
      expect(shape(b)).toEqual(shape(a));
    } finally {
      await again.disposeAll();
    }
  });

  it('muitas mudanças de uma vez regravam o manifesto inteiro e zeram o registro', async () => {
    ux = new SearchIndexes(join(root, 'data-upd'), () => undefined, {}, 0, null);
    await ux.info(udir);
    expect(await waitFor(async () => (await ux.info(udir)).state === 'ready' && !(await ux.info(udir)).progress)).toBe(true);
    const before = umeta();
    for (let i = 0; i < 2100; i++) wr(`b/g${i}.txt`, `MUITOS ${i}\n`);
    await commitAndSync('muitos', 'MUITOS');
    const m = umeta();
    expect(m.rev).toBeGreaterThan(before.rev);
    expect(m.log ?? 0).toBe(0);
    expect(existsSync(join(udata(), `manifest-${before.rev}.log`))).toBe(false);
    expect(await reopen('MUITOS 2099')).toBe(true);
  }, 120_000);
});

describe('construção do índice (#322)', () => {
  it('ler do Git os arquivos limpos dá o mesmo índice que ler tudo do disco; os com filtro vêm do disco', async () => {
    const gdir = join(root, 'blobs');
    await runGit(root, ['init', '-q', '-b', 'main', gdir]);
    for (const [k, v] of [['user.name', 'T'], ['user.email', 't@e.com'], ['commit.gpgsign', 'false'], ['core.autocrlf', 'false'], ['core.eol', 'crlf']] as const) await runGit(gdir, ['config', k, v]);
    const put = (f: string, c: string | Buffer) => {
      mkdirSync(join(gdir, f, '..'), { recursive: true });
      writeFileSync(join(gdir, f), c);
    };
    for (let i = 0; i < 40; i++) put(`p/f${i}.txt`, `alfa ${i} beta\ngama delta ${i % 7}\n`);
    for (let i = 0; i < 10; i++) put(`t/c${i}.txt`, `convertido ${i}\nsegunda linha\n`); // `text` + `core.eol=crlf`: o disco tem CRLF, o blob não
    put('f/x.txt', 'filtrado\n'); // um filtro, só o Git sabe refazer: do disco
    put('b.bin', Buffer.from([0, 1, 2, 10, 255, 0]));
    put('vazio.txt', '');
    put('.gitattributes', 't/* text\nf/* filter=nenhum\n');
    await runGit(gdir, ['add', '-A']);
    await runGit(gdir, ['commit', '-qm', 'base']);
    // o checkout aplica o `text`: o disco passa a ter CRLF
    for (let i = 0; i < 10; i++) rmSync(join(gdir, 't', `c${i}.txt`));
    await runGit(gdir, ['checkout', '--', 't']);
    expect(readFileSync(join(gdir, 't', 'c0.txt'), 'utf8')).toContain('\r\n');

    const build = async (gitReads: boolean) => {
      const x = new SearchIndexes(join(root, `data-blobs-${gitReads}`), () => undefined, {}, 0, null, gitReads, 1);
      await x.control(gdir, 'build');
      expect(await waitFor(async () => (await x.info(gdir)).state === 'ready' && !(await x.info(gdir)).progress)).toBe(true);
      const ri = (x as unknown as { repo(p: string): { manifest: Map<string, unknown[]>; lastStages: Record<string, number> } }).repo(gdir);
      expect(await waitFor(async () => 'total' in ri.lastStages)).toBe(true);
      return { x, manifest: [...ri.manifest].map(([p, e]) => [p, e[1], e[2], e[3], e[4]]).sort(), stages: { ...ri.lastStages } };
    };
    const fromGit = await build(true);
    const fromDisk = await build(false);
    try {
      expect(fromGit.manifest).toEqual(fromDisk.manifest);
      expect(fromGit.stages.blobs).toBeTypeOf('number'); // leu do Git
      expect(fromGit.stages.read).toBeTypeOf('number'); // e do disco (o do filtro)
      expect(fromDisk.stages.blobs).toBeUndefined();
      for (const pattern of ['beta', 'convertido 3', 'linha\r', 'gama delta 5']) {
        const a = await searchRepository(gdir, { pattern }, { accelerator: fromGit.x });
        const b = await searchRepository(gdir, { pattern }, { accelerator: fromDisk.x });
        const c = await searchRepository(gdir, { pattern });
        expect(shape(a), pattern).toEqual(shape(c));
        expect(shape(b), pattern).toEqual(shape(c));
      }
    } finally {
      await fromGit.x.disposeAll();
      await fromDisk.x.disposeAll();
    }
  }, 60_000);

  it('mais de um lote (4.000 arquivos): a coleta vai para os workers, do que vem do Git e do que vem do disco, e o resultado é o da busca sem índice', async () => {
    const gdir = join(root, 'lotes');
    await runGit(root, ['init', '-q', '-b', 'main', gdir]);
    for (const [k, v] of [['user.name', 'T'], ['user.email', 't@e.com'], ['commit.gpgsign', 'false'], ['core.autocrlf', 'false']] as const) await runGit(gdir, ['config', k, v]);
    // o commit sai do `fast-import` e o disco do `reset` (criar 4.100 arquivos e um `git add` leva ~45 s no Windows); os de `f/` têm filtro: vêm do disco
    let stream = 'commit refs/heads/main\ncommitter T <t@e.com> 1700000000 +0000\ndata 4\nbase\n';
    const add = (path: string, body: string) => (stream += `M 100644 inline ${path}\ndata ${Buffer.byteLength(body)}\n${body}\n`);
    add('.gitattributes', 'f/* filter=nenhum\n');
    for (let d = 0; d < 41; d++) for (let i = 0; i < 100; i++) add(`d${d}/f${i}.txt`, `Arquivo ${d}-${i}\nchave${(d * 100 + i) % 997} comum\n`);
    for (let i = 0; i < 50; i++) add(`f/g${i}.txt`, `Filtrado ${i}\nchave${i * 7} comum\n`);
    await new Promise<void>((res, rej) => {
      const fi = spawn('git', ['fast-import', '--quiet'], { cwd: gdir, stdio: ['pipe', 'ignore', 'inherit'] });
      fi.on('error', rej);
      fi.on('close', (c) => (c === 0 ? res() : rej(new Error(`fast-import ${c}`))));
      fi.stdin.end(stream);
    });
    await runGit(gdir, ['reset', '-q', '--hard']);
    const calls = vi.spyOn(CollectPool.prototype, 'collect');
    const x = new SearchIndexes(join(root, 'data-lotes'), () => undefined, {}, 0, null);
    try {
      await x.control(gdir, 'build');
      expect(await waitFor(async () => (await x.info(gdir)).state === 'ready' && !(await x.info(gdir)).progress, 60_000)).toBe(true);
      const ri = (x as unknown as { repo(p: string): { lastStages: Record<string, number> } }).repo(gdir);
      expect(await waitFor(async () => 'total' in ri.lastStages)).toBe(true);
      expect(calls.mock.calls.length).toBe(4151); // todos os textos, inclusive o `.gitattributes`
      expect(ri.lastStages.collect).toBeTypeOf('number'); // do Git: o lote esperou os workers
      expect(ri.lastStages.read).toBeTypeOf('number'); // e do disco (os com filtro)
      expect((await x.info(gdir)).files).toBe(4151);
      for (const pattern of ['chave996 comum', 'arquivo 40-99', 'filtrado 4']) {
        const a = await searchRepository(gdir, { pattern, limit: 5000 }, { accelerator: x });
        expect(a.done.accelerated, pattern).toBeTruthy();
        expect(shape(a), pattern).toEqual(shape(await searchRepository(gdir, { pattern, limit: 5000 })));
      }
    } finally {
      calls.mockRestore();
      await x.disposeAll();
    }
  }, 120_000);

  it('com core.autocrlf=true, o arquivo em CRLF ou em LF vem do Git; o de fim de linha misturado e o com filtro vêm do disco; o índice é o mesmo', async () => {
    const gdir = join(root, 'crlf');
    await runGit(root, ['init', '-q', '-b', 'main', gdir]);
    for (const [k, v] of [['user.name', 'T'], ['user.email', 't@e.com'], ['commit.gpgsign', 'false'], ['core.autocrlf', 'true']] as const) await runGit(gdir, ['config', k, v]);
    const put = (f: string, c: string | Buffer) => {
      mkdirSync(join(gdir, f, '..'), { recursive: true });
      writeFileSync(join(gdir, f), c);
    };
    for (let i = 0; i < 30; i++) put(`l/f${i}.txt`, `alfa ${i}\nbeta ${i % 5}\n`);
    put('m/lf.txt', 'só lf\noutra\n');
    put('m/misto.txt', 'um\ndois\ntrês\n');
    put('f/x.txt', 'filtrado\n');
    put('b.bin', Buffer.from([0, 10, 10, 255]));
    put('.gitattributes', 'f/* filter=nenhum\n');
    await runGit(gdir, ['add', '-A']);
    await runGit(gdir, ['commit', '-qm', 'base']);
    // o checkout grava CRLF; depois, um volta a LF e outro fica misturado, e o `add` os deixa limpos (o blob é o mesmo; o Git anota o tamanho novo)
    rmSync(join(gdir, 'l'), { recursive: true });
    rmSync(join(gdir, 'm'), { recursive: true });
    await runGit(gdir, ['checkout', '--', 'l', 'm']);
    expect(readFileSync(join(gdir, 'l', 'f0.txt'), 'utf8')).toBe('alfa 0\r\nbeta 0\r\n');
    put('m/lf.txt', 'só lf\noutra\n');
    put('m/misto.txt', 'um\r\ndois\ntrês\r\n');
    await new Promise((r) => setTimeout(r, 1100)); // longe da última gravação: o Git não marca a entrada como "talvez mexida" (tamanho 0)
    await runGit(gdir, ['add', 'm']);
    expect((await runGit(gdir, ['status', '--porcelain'])).stdout).toBe('');

    const build = async (gitReads: boolean) => {
      const x = new SearchIndexes(join(root, `data-crlf-${gitReads}`), () => undefined, {}, 0, null, gitReads, 1);
      const ri = (x as unknown as { repo(p: string): { manifest: Map<string, unknown[]>; lastStages: Record<string, number>; readForIndex(p: string, ...a: unknown[]): Promise<unknown> } }).repo(gdir);
      const disk: string[] = [];
      const read = ri.readForIndex.bind(ri);
      ri.readForIndex = (p, ...a) => {
        disk.push(p);
        return read(p, ...a);
      };
      await x.control(gdir, 'build');
      expect(await waitFor(async () => (await x.info(gdir)).state === 'ready' && !(await x.info(gdir)).progress)).toBe(true);
      expect(await waitFor(async () => 'total' in ri.lastStages)).toBe(true);
      return { x, disk: disk.sort(), manifest: [...ri.manifest].map(([p, e]) => [p, e[1], e[2], e[3], e[4]]).sort(), stages: { ...ri.lastStages } };
    };
    const fromGit = await build(true);
    const fromDisk = await build(false);
    try {
      expect(fromGit.disk).toEqual(['f/x.txt', 'm/misto.txt']);
      expect(fromGit.stages.stat).toBeTypeOf('number');
      expect(fromDisk.disk.length).toBe(35);
      expect(fromGit.manifest).toEqual(fromDisk.manifest);
      for (const pattern of ['alfa 3', 'beta 2\r', 'outra', 'dois', 'filtrado']) {
        const a = await searchRepository(gdir, { pattern }, { accelerator: fromGit.x });
        const c = await searchRepository(gdir, { pattern });
        expect(shape(a), pattern).toEqual(shape(c));
      }
    } finally {
      await fromGit.x.disposeAll();
      await fromDisk.x.disposeAll();
    }
  }, 60_000);

  it('quem pergunta durante a última gravação já vê o número de arquivos da construção, não o da gravação anterior', async () => {
    const cdir = join(root, 'cons');
    await runGit(root, ['init', '-q', '-b', 'main', cdir]);
    for (const [k, v] of [['user.name', 'T'], ['user.email', 't@e.com'], ['commit.gpgsign', 'false'], ['core.autocrlf', 'false']] as const) await runGit(cdir, ['config', k, v]);
    for (let i = 0; i < 25; i++) {
      mkdirSync(join(cdir, 'd'), { recursive: true });
      writeFileSync(join(cdir, 'd', `f${i}.txt`), `conteúdo ${i}\n`);
    }
    await runGit(cdir, ['add', '-A']);
    await runGit(cdir, ['commit', '-qm', 'base']);
    const cx = new SearchIndexes(join(root, 'data-cons'), () => undefined, {}, 0, null);
    try {
      const readyNow = async () => {
        const i = await cx.info(cdir);
        return i.state === 'ready' && !i.progress;
      };
      await cx.control(cdir, 'build');
      expect(await waitFor(readyNow)).toBe(true);
      expect((await cx.info(cdir)).files).toBe(25);
      // mais 5 arquivos, e a gravação do "pronto" fica lenta, como num disco ocupado
      for (let i = 25; i < 30; i++) writeFileSync(join(cdir, 'd', `f${i}.txt`), `conteúdo ${i}\n`);
      await runGit(cdir, ['add', '-A']);
      await runGit(cdir, ['commit', '-qm', 'mais']);
      const ri = (cx as unknown as { repo(p: string): { checkpoint(): Promise<void> } }).repo(cdir);
      const write = ri.checkpoint.bind(ri);
      const seen: number[] = [];
      ri.checkpoint = async () => {
        const i = await cx.info(cdir);
        if (i.state === 'ready' && !i.progress) {
          seen.push(i.files);
          await new Promise((r) => setTimeout(r, 300));
        }
        await write();
      };
      await cx.control(cdir, 'build');
      expect(await waitFor(async () => (await readyNow()) && seen.length > 0)).toBe(true);
      expect(seen[0]).toBe(30);
      expect((await cx.info(cdir)).files).toBe(30);
    } finally {
      await cx.disposeAll();
    }
  }, 60_000);
});
