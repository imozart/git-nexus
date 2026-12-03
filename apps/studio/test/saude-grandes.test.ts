import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { findBigFiles, onGitCommand, topBy } from '@git-nexus/git-core';
import { filterRepoCommand, isLfsCandidate, type BigFile, type HealthInfo } from '@git-nexus/git-core/pure';
import { createHandlers } from '../src/worker/handlers';
import { createHealthStore } from '../src/worker/health-store';

// Os maiores arquivos da história, com git de verdade (#310): um que ainda existe, um que já foi apagado, um que nenhuma branch alcança e nomes difíceis.
let base: string;
let repo: string;
const git = (cwd: string, ...a: string[]): string => execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@t', '-c', 'core.autocrlf=false', ...a], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 1 << 28 }).trim();
function commit(msg: string, files: Record<string, number | null>): string {
  for (const [f, size] of Object.entries(files)) {
    if (size === null) git(repo, 'rm', '-q', f);
    else {
      mkdirSync(join(repo, f, '..'), { recursive: true });
      writeFileSync(join(repo, f), randomBytes(size));
      git(repo, '--literal-pathspecs', 'add', '--', f);
    }
  }
  git(repo, 'commit', '-q', '-m', msg);
  return git(repo, 'rev-parse', 'HEAD');
}
let apagado: string;
let novo: string;
let big: BigFile[];
beforeAll(async () => {
  base = realpathSync.native(mkdtempSync(join(tmpdir(), 'gitnexus-grandes-')));
  repo = join(base, 'repo');
  mkdirSync(repo);
  git(repo, 'init', '-q', '-b', 'main');
  commit('base', { 'a.txt': 10 });
  apagado = commit('põe o vídeo', { 'midia/vídeo da festa.mp4': 900_000 });
  commit('tira o vídeo', { 'midia/vídeo da festa.mp4': null });
  novo = commit('põe o pacote', { 'libs/pacote.zip': 500_000, '[x].bin': 300_000 });
  commit('muda o pacote', { 'libs/pacote.zip': 400_000 });
  // numa branch, e só nela
  git(repo, 'switch', '-q', '-c', 'lado');
  commit('lado', { 'lado.psd': 350_000 });
  git(repo, 'switch', '-q', 'main');
  // um commit que ninguém mais alcança
  commit('perdido', { 'perdido.iso': 2_000_000 });
  git(repo, 'reset', '-q', '--hard', 'HEAD~1');
  for (let i = 0; i < 25; i++) writeFileSync(join(repo, `p${i}.txt`), randomBytes(1000 + i));
  git(repo, 'add', '.');
  git(repo, 'commit', '-q', '-m', 'pequenos');
  big = await findBigFiles(repo, new AbortController().signal);
}, 120_000);
afterAll(() => rmSync(base, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));

describe('os maiores arquivos da história', () => {
  it('são os mesmos 20 da listagem manual do Git, na mesma ordem', () => {
    const objects = git(repo, 'rev-list', '--objects', '--all');
    const manual = execFileSync('git', ['cat-file', '--batch-check=%(objecttype) %(objectsize) %(objectname)'], { cwd: repo, input: objects.split('\n').map((l) => l.split(' ')[0]).join('\n'), encoding: 'utf8' })
      .split('\n').filter((l) => l.startsWith('blob ')).map((l) => ({ size: Number(l.split(' ')[1]), hash: l.split(' ')[2]! })).sort((a, b) => b.size - a.size).slice(0, 20);
    expect(big.map((b) => [b.hash, b.size])).toEqual(manual.map((m) => [m.hash, m.size]));
  });
  it('diz o caminho, mesmo com acento, espaço e caracteres especiais', () => expect(big.slice(0, 5).map((b) => b.path)).toEqual(['midia/vídeo da festa.mp4', 'libs/pacote.zip', 'libs/pacote.zip', 'lado.psd', '[x].bin']));
  it('diz se ainda está no commit atual', () => expect(big.slice(0, 5).map((b) => b.inHead)).toEqual([false, false, true, false, true]));
  it('diz o commit que trouxe cada um', () => {
    expect([big[0]!.commit?.hash, big[1]!.commit?.hash, big[4]!.commit?.hash]).toEqual([apagado, novo, novo]);
    expect(big[0]!.commit).toMatchObject({ author: 'T', subject: 'põe o vídeo' });
    expect(big.every((b) => b.commit)).toBe(true);
  });
  it('o que nenhuma branch alcança fica de fora', () => expect(big.some((b) => b.path === 'perdido.iso')).toBe(false));
  it('só lê', async () => {
    const commands: { readOnly: boolean }[] = [];
    const off = onGitCommand((e) => commands.push(e));
    await findBigFiles(repo, new AbortController().signal);
    off();
    expect(commands.length).toBeGreaterThan(2);
    expect(commands.every((c) => c.readOnly)).toBe(true);
  });
  it('repositório sem commits', async () => {
    const vazio = join(base, 'vazio');
    mkdirSync(vazio);
    git(vazio, 'init', '-q');
    expect(await findBigFiles(vazio, new AbortController().signal)).toEqual([]);
  });
  it('parar no meio e o limite de tempo', async () => {
    const ctl = new AbortController();
    const p = findBigFiles(repo, ctl.signal);
    ctl.abort('stopped');
    await expect(p).rejects.toThrow();
    await expect(createHealthStore(join(base, 'd'), 60_000, 0).bigFiles(repo)).rejects.toThrow(/tempo|time/i);
  });
  it('fica guardado junto da medida, e medir de novo não o apaga', async () => {
    const h = createHandlers(join(base, 'dados'));
    await h.analyzeHealth(repo);
    const withBig = (await h.findBigFiles(repo)) as HealthInfo;
    expect(withBig.big?.files.map((b) => b.hash)).toEqual(big.map((b) => b.hash));
    const again = (await h.analyzeHealth(repo)) as HealthInfo;
    expect(again.big).toEqual(withBig.big);
    expect(((await h.getHealth(repo)) as HealthInfo).big).toEqual(withBig.big);
  }, 30_000);
});

describe('escolher os maiores', () => {
  it('bate com ordenar tudo', () => {
    const all = Array.from({ length: 5000 }, (_, i) => ({ hash: `h${i}`, size: (i * 7919) % 4001 }));
    const t = topBy(30);
    for (const a of all) t.add(a.hash, a.size);
    expect(t.list()).toEqual([...all].sort((a, b) => b.size - a.size || (a.hash < b.hash ? -1 : 1)).slice(0, 30));
  });
});

describe('LFS e filter-repo', () => {
  it('candidato a LFS é pela extensão', () => {
    expect(['a.zip', 'X/Y.PSD', 'v.mp4', 'b.bin', 'f.jar'].map(isLfsCandidate)).toEqual([true, true, true, true, true]);
    expect(['a.ts', 'zip', 'LICENSE', 'a.zip.txt', ''].map(isLfsCandidate)).toEqual([false, false, false, false, false]);
  });
  it('o comando pronto só sai para nomes que nenhum terminal interpreta', () => {
    expect(filterRepoCommand('midia/vídeo da festa.mp4')).toBe('git filter-repo --invert-paths --path="midia/vídeo da festa.mp4"');
    for (const p of ['a$(rm -rf ~).zip', 'a`x`.zip', 'a"b.zip', "a'b.zip", 'a;b', 'a|b', 'a&b', 'a%PATH%', 'a!b', 'a\\b', 'a\nb', 'a>b', '[x].bin', 'a*b', '']) expect(filterRepoCommand(p), p).toBeNull();
  });
});
