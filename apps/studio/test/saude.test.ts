import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LOOSE_LIMIT, OPTIMIZE_ARGS, PACKS_LIMIT, gcLocks, healthReasons, onGitCommand, optimizeRepo, parseCountObjects } from '@git-nexus/git-core';
import { formatBytes, type HealthInfo, type HealthOptimized } from '@git-nexus/git-core/pure';
import { createHandlers } from '../src/worker/handlers';
import { createHealthStore } from '../src/worker/health-store';

// Saúde do repositório com git de verdade (#310).
let base: string;
let repo: string;
const git = (cwd: string, ...a: string[]): string => execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@t', '-c', 'gc.auto=0', ...a], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
function commit(file: string, text: string): string {
  writeFileSync(join(repo, file), text);
  git(repo, 'add', '.');
  git(repo, 'commit', '-q', '-m', file);
  return git(repo, 'rev-parse', 'HEAD');
}
const handlers = (): ReturnType<typeof createHandlers> => createHandlers(join(base, 'dados'));
const analyze = (h = handlers()): Promise<HealthInfo> => h.analyzeHealth(repo) as Promise<HealthInfo>;
/** Tudo o que uma reescrita mudaria: as refs, o histórico de "desfazer" e todos os objetos. */
const photo = (): string => [git(repo, 'for-each-ref'), git(repo, 'rev-list', '--all'), git(repo, 'reflog', '--format=%H %gs'), git(repo, 'cat-file', '--batch-check=%(objectname)', '--batch-all-objects', '--unordered').split('\n').sort().join(), git(repo, 'status', '--porcelain')].join('\n');

beforeEach(() => {
  base = realpathSync.native(mkdtempSync(join(tmpdir(), 'gitnexus-saude-')));
  repo = join(base, 'repo');
  mkdirSync(repo);
  git(repo, 'init', '-q', '-b', 'main');
  commit('a.txt', 'um\n');
  commit('b.txt', 'dois\n'.repeat(500));
});
afterEach(() => rmSync(base, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));

describe('medir', () => {
  it('confere com o git direto', async () => {
    const h = await analyze();
    const direct = parseCountObjects(git(repo, 'count-objects', '-v'));
    expect(h).toMatchObject({ ...direct, commits: Number(git(repo, 'rev-list', '--count', '--all')), files: 2, filesBytes: 'um\n'.length + 'dois\n'.length * 500, reasons: [] });
    expect(h.loose).toBe(Number(git(repo, 'count-objects').split(' ')[0]));
    expect(h.gitBytes).toBeGreaterThan(h.looseBytes);
  });
  it('lê tudo do count-objects, e o que falta vira zero', () => {
    expect(parseCountObjects('count: 12\nsize: 3\nin-pack: 40\npacks: 2\nsize-pack: 10\nprune-packable: 0\ngarbage: 1\nsize-garbage: 5\n')).toEqual({ loose: 12, looseBytes: 3072, packed: 40, packs: 2, packBytes: 10240, garbageBytes: 5120 });
    expect(parseCountObjects('lixo')).toEqual({ loose: 0, looseBytes: 0, packed: 0, packs: 0, packBytes: 0, garbageBytes: 0 });
  });
  it('recomenda só a partir dos limites', () => {
    const h = { loose: 0, looseBytes: 0, packs: 0, garbageBytes: 0 };
    expect(healthReasons({ ...h, loose: LOOSE_LIMIT - 1, packs: PACKS_LIMIT - 1 })).toEqual([]);
    expect(healthReasons({ ...h, loose: LOOSE_LIMIT, packs: PACKS_LIMIT })).toEqual(['loose', 'packs']);
    expect(healthReasons({ ...h, looseBytes: 1024 ** 3 })).toEqual(['loose']);
  });
  it('repositório sem commits e worktree', async () => {
    const vazio = join(base, 'vazio');
    mkdirSync(vazio);
    git(vazio, 'init', '-q');
    expect(await handlers().analyzeHealth(vazio)).toMatchObject({ commits: 0, files: 0, loose: 0 });
    git(repo, 'worktree', 'add', '-q', '-b', 'wt', join(base, 'wt'));
    const wt = (await handlers().analyzeHealth(join(base, 'wt'))) as HealthInfo;
    expect(wt.loose).toBe((await analyze()).loose);
  });
  it('a última medida fica guardada; ler não chama o Git, e tirar do catálogo apaga', async () => {
    const h = handlers();
    const meta = (await h.addRepositoryPath(repo)) as { id: string; path: string };
    expect(await h.getHealth(meta.path)).toBeNull();
    const done = await h.analyzeHealth(meta.path);
    const commands: string[] = [];
    const off = onGitCommand((e) => commands.push(e.command));
    expect(await handlers().getHealth(meta.path)).toEqual(done);
    off();
    expect(commands).toEqual([]);
    await h.removeRepository(meta.id);
    expect(await h.getHealth(meta.path)).toBeNull();
  });
  it('arquivo de medidas estragado não quebra', async () => {
    await analyze();
    writeFileSync(join(base, 'dados', 'health.json'), '{lixo');
    expect(await handlers().getHealth(repo)).toBeNull();
    await analyze();
    expect(await handlers().getHealth(repo)).not.toBeNull();
  });
  it('só lê: nada muda no repositório', async () => {
    const before = photo();
    const commands: { readOnly: boolean }[] = [];
    const off = onGitCommand((e) => commands.push(e));
    await analyze();
    off();
    expect(photo()).toBe(before);
    expect(commands.every((c) => c.readOnly)).toBe(true);
  });
});

describe('parar e limite de tempo', () => {
  it('passou do tempo: para e diz', async () => {
    await expect(createHealthStore(join(base, 'd'), 0).analyze(repo)).rejects.toThrow(/tempo|time/i);
  });
  it('a pessoa parou: nada é guardado, e dá para medir de novo', async () => {
    const s = createHealthStore(join(base, 'd'));
    const p = s.analyze(repo);
    s.stop(repo);
    await expect(p).rejects.toThrow();
    expect(await s.get(repo)).toBeNull();
    expect((await s.analyze(repo)).files).toBe(2);
  });
  it('duas ao mesmo tempo no mesmo repositório: a segunda é recusada', async () => {
    const s = createHealthStore(join(base, 'd'));
    const p = s.analyze(repo);
    await expect(s.optimize(repo)).rejects.toThrow();
    await p;
  });
  it('parar a otimização no meio não estraga o repositório, e depois dá para otimizar', async () => {
    for (let i = 0; i < 12; i++) commit(`f${i}.txt`, `${Math.random()}\n`.repeat(3000));
    const before = photo();
    const ctl = new AbortController();
    const p = optimizeRepo(repo, ctl.signal);
    setTimeout(() => ctl.abort('stopped'), 60);
    await p.catch(() => undefined);
    await new Promise((r) => setTimeout(r, 400));
    expect(photo()).toBe(before);
    expect(git(repo, 'fsck', '--strict')).toBe('');
    await optimizeRepo(repo, new AbortController().signal);
    expect(photo()).toBe(before);
  }, 60_000);

  it('parar só termina depois que o Git apaga os próprios .lock (#317: no macOS, levou mais que meio segundo)', async () => {
    for (let i = 0; i < 12; i++) commit(`g${i}.txt`, `${Math.random()}\n`.repeat(3000));
    const ctl = new AbortController();
    const p = optimizeRepo(repo, ctl.signal);
    setTimeout(() => ctl.abort('stopped'), 60);
    await p.catch(() => undefined);
    expect(await gcLocks(join(repo, '.git'))).toEqual([]); // sem a espera de 400 ms do teste de cima
  }, 60_000);

  it('um .lock do gc que ficou para trás (encerrado à força no Windows) sai ao parar; o index.lock e os de antes ficam (#317)', async () => {
    for (let i = 0; i < 12; i++) commit(`k${i}.txt`, `${Math.random()}\n`.repeat(3000));
    const git_ = join(repo, '.git');
    mkdirSync(join(git_, 'objects', 'info'), { recursive: true });
    const old = join(git_, 'objects', 'info', 'antigo.lock'); // já estava lá: não é desta otimização
    writeFileSync(old, '');
    const ctl = new AbortController();
    const p = optimizeRepo(repo, ctl.signal);
    // com o gc já rodando (ele escreve o gc.pid ao começar): parar antes disso não chega a ele
    const end = Date.now() + 20_000;
    while (!existsSync(join(git_, 'gc.pid')) && Date.now() < end) await new Promise((r) => setTimeout(r, 2));
    expect(existsSync(join(git_, 'gc.pid'))).toBe(true);
    // o que o `taskkill /F` deixa: o `.lock` que o gc segurava, que ninguém mais apaga; e um `git commit` aberto no editor ao mesmo tempo
    writeFileSync(join(git_, 'packed-refs.lock'), '');
    writeFileSync(join(git_, 'index.lock'), '');
    ctl.abort('stopped');
    await expect(p).rejects.toThrow();
    try {
      expect(existsSync(join(git_, 'packed-refs.lock'))).toBe(false);
      expect(existsSync(join(git_, 'index.lock'))).toBe(true);
      expect(existsSync(old)).toBe(true);
    } finally {
      rmSync(join(git_, 'index.lock'), { force: true });
      rmSync(old, { force: true });
    }
    expect(git(repo, 'fsck', '--strict')).toBe('');
    const r = await optimizeRepo(repo, new AbortController().signal);
    expect(r.after).toBeGreaterThan(0);
  }, 60_000);

  it('um .lock do gc que some logo depois não derruba a otimização: espera e tenta de novo', async () => {
    commit('h.txt', 'x\n');
    // o do commit-graph: com ele o `git gc` sai com 128 e a mensagem que o macOS mostrou (os de outras etapas só dão aviso, e o gc sai com 0)
    mkdirSync(join(repo, '.git', 'objects', 'info'), { recursive: true });
    const lock = join(repo, '.git', 'objects', 'info', 'commit-graph.lock');
    writeFileSync(lock, '');
    const seen: string[] = [];
    // o .lock some pouco depois que o primeiro gc esbarrou nele (com um tempo fixo, num Windows carregado ele sumia antes, e o gc passava de primeira)
    const off = onGitCommand((e) => {
      if (!e.command.includes(' gc ')) return;
      seen.push(e.command);
      if (seen.length === 1) setTimeout(() => rmSync(lock, { force: true }), 300);
    });
    const r = await optimizeRepo(repo, new AbortController().signal).finally(off);
    expect(r.after).toBeGreaterThan(0);
    expect(existsSync(lock)).toBe(false);
    expect(seen.length).toBe(2); // a primeira esbarrou no .lock; a segunda, depois da espera, passou
  }, 60_000);
});

describe('otimizar', () => {
  it('compacta, diz a economia real, e nenhum commit, ref ou objeto muda', async () => {
    // como na vida real: um arquivo grande que mudou pouco, muitas vezes. Solto, cada versão é guardada inteira; num pacote, só a diferença
    const text = Array.from({ length: 4000 }, () => `${Math.random()}\n`).join('');
    for (let i = 0; i < 12; i++) commit('grande.txt', `versão ${i}\n${text}`);
    const before = photo();
    const r = (await handlers().optimizeRepo(repo)) as HealthOptimized;
    expect(photo()).toBe(before);
    expect(r.after).toBeLessThan(r.before);
    expect(r.before - r.after).toBeGreaterThan(r.before / 2);
    expect(r.info).toMatchObject({ loose: 0, packs: 1, gitBytes: r.after });
    expect(git(repo, 'fsck', '--strict')).toBe('');
  }, 60_000);
  it('o que está solto e antigo não é apagado: commit perdido, stash jogado fora e registro de desfazer', async () => {
    const lost = commit('perdido.txt', 'x\n');
    git(repo, 'reset', '-q', '--hard', 'HEAD~1');
    writeFileSync(join(repo, 'a.txt'), 'guardado\n');
    git(repo, 'stash', '-q');
    const stash = git(repo, 'rev-parse', 'stash@{0}');
    git(repo, 'stash', 'drop', '-q');
    // tudo com cara de um ano atrás, muito além do que o gc comum guarda
    const log = join(repo, '.git', 'logs', 'HEAD');
    const old = Math.floor(Date.now() / 1000) - 400 * 24 * 3600;
    writeFileSync(log, readFileSync(log, 'utf8').replace(/> \d+ /g, `> ${old} `));
    const before = photo();
    const { utimesSync, readdirSync } = await import('node:fs');
    for (const d of readdirSync(join(repo, '.git', 'objects'))) if (/^[0-9a-f]{2}$/.test(d)) for (const f of readdirSync(join(repo, '.git', 'objects', d))) utimesSync(join(repo, '.git', 'objects', d, f), old, old);
    await optimizeRepo(repo, new AbortController().signal);
    expect(photo()).toBe(before);
    expect([git(repo, 'cat-file', '-t', lost), git(repo, 'cat-file', '-t', stash)]).toEqual(['commit', 'commit']);
  }, 60_000);
  it('com um merge pela metade não roda', async () => {
    writeFileSync(join(repo, '.git', 'MERGE_HEAD'), git(repo, 'rev-parse', 'HEAD') + '\n');
    await expect(optimizeRepo(repo, new AbortController().signal)).rejects.toThrow();
    expect(existsSync(join(repo, '.git', 'objects', 'info', 'packs'))).toBe(false);
  });
  it('o comando só compacta: nada que apague ou reescreva', () => {
    expect(OPTIMIZE_ARGS).toContain('--no-prune');
    expect(OPTIMIZE_ARGS.join(' ')).not.toMatch(/filter|prune=|--force|expire=(?!never)/);
  });
});

it('tamanhos legíveis', () => {
  expect([0, 1023, 1024, 1536, 10 * 1024, 5 * 1024 ** 3].map((n) => formatBytes(n, 'pt-BR'))).toEqual(['0 B', '1.023 B', '1 KB', '1,5 KB', '10 KB', '5 GB']);
  expect(formatBytes(1536, 'en-US')).toBe('1.5 KB');
});
