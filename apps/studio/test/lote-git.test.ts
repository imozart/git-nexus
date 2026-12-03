import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { BatchAction, BatchItemEvent, BatchPlanItem, RepositoryMeta } from '@git-nexus/git-core/pure';
import { checkBatchAction } from '@git-nexus/git-core';
import { createHandlers, type HandlerEvent } from '../src/worker/handlers';

// Ações em lote com git de verdade (#308): cinco situações (sujo, sem a branch, atrás, sem upstream, indisponível) e a garantia de que o ignorado não muda.
let base: string;
let events: HandlerEvent[];
let h: ReturnType<typeof createHandlers>;
let ids: Record<string, string>;
const git = (cwd: string, ...a: string[]): string => execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@t', '-c', 'core.autocrlf=false', ...a], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
const at = (n: string): string => join(base, n);
const commit = (cwd: string, file: string): void => {
  writeFileSync(join(cwd, file), file);
  git(cwd, 'add', '.');
  git(cwd, 'commit', '-q', '-m', file);
};
/** Tudo o que uma ação poderia mudar: branch, commits, refs e arquivos. */
const photo = (n: string): string => [git(at(n), 'status', '--porcelain=v2', '--branch'), git(at(n), 'for-each-ref'), existsSync(join(at(n), 'a')) ? readFileSync(join(at(n), 'a'), 'utf8') : ''].join('\n');

function clone(name: string): void {
  git(base, 'clone', '-q', 'servidor.git', name);
}
const ALL = ['limpo', 'sujo', 'atras', 'sozinho', 'sumido'];
const nameOf = (id: string): string => Object.keys(ids).find((n) => ids[n] === id)!;
async function plan(a: BatchAction, names = ALL): Promise<Record<string, string>> {
  const list = (await h.planBatch(names.map((n) => ids[n]), a)) as BatchPlanItem[];
  return Object.fromEntries(list.map((p) => [nameOf(p.repoId), p.run ? p.commands.join(' && ') : `- ${p.text}`]));
}
let n = 0;
async function run(a: BatchAction, names = ALL): Promise<Record<string, string>> {
  const id = `lote-${++n}`;
  await h.startBatch(names.map((x) => ids[x]), a, id);
  for (let i = 0; i < 1200 && !events.some((e) => e.event === 'batchDone' && e.data.id === id); i++) await new Promise((r) => setTimeout(r, 25));
  expect(events.filter((e) => e.event === 'batchDone' && e.data.id === id)).toHaveLength(1);
  const last: Record<string, string> = {};
  for (const e of events) if (e.event === 'batchItem' && e.data.id === id) last[nameOf(e.data.repoId)] = (e.data as BatchItemEvent).state;
  return last;
}

describe('lote com git de verdade', () => {
  beforeEach(async () => {
    base = realpathSync.native(mkdtempSync(join(tmpdir(), 'gitnexus-lote-')));
    mkdirSync(at('semente'));
    git(at('semente'), 'init', '-q', '-b', 'main');
    commit(at('semente'), 'a');
    git(at('semente'), 'branch', 'release/2.1');
    git(base, 'clone', '-q', '--bare', 'semente', 'servidor.git');
    for (const n of ['limpo', 'sujo', 'atras']) clone(n);
    writeFileSync(join(at('sujo'), 'a'), 'mudou');
    commit(at('semente'), 'b');
    git(at('semente'), 'push', '-q', '../servidor.git', 'main');
    git(at('atras'), 'fetch', '-q');
    mkdirSync(at('sozinho'));
    git(at('sozinho'), 'init', '-q', '-b', 'main');
    commit(at('sozinho'), 'a');
    clone('sumido');
    events = [];
    h = createHandlers(join(base, 'dados'), (e) => events.push(e));
    ids = {};
    for (const n of ['limpo', 'sujo', 'atras', 'sozinho', 'sumido']) ids[n] = ((await h.addRepositoryPath(at(n))) as RepositoryMeta).id;
    rmSync(at('sumido'), { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }, 60_000);
  afterEach(() => rmSync(base, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));

  it('trocar de branch: a prévia não muda nada, e só muda quem pode', async () => {
    const before = ['limpo', 'sujo', 'atras', 'sozinho'].map(photo);
    const p = await plan({ type: 'switch', branch: 'release/2.1' });
    expect(p).toEqual({ limpo: 'git switch --track origin/release/2.1', sujo: expect.stringMatching(/^- .*alteraç/), atras: 'git switch --track origin/release/2.1', sozinho: expect.stringMatching(/^- .*release\/2\.1/), sumido: expect.stringMatching(/^- /) });
    expect(['limpo', 'sujo', 'atras', 'sozinho'].map(photo)).toEqual(before);
    expect(await run({ type: 'switch', branch: 'release/2.1' })).toEqual({ limpo: 'ok', atras: 'ok', sujo: 'skipped', sozinho: 'skipped', sumido: 'skipped' });
    expect([git(at('limpo'), 'branch', '--show-current'), git(at('limpo'), 'rev-parse', '--abbrev-ref', '@{u}')]).toEqual(['release/2.1', 'origin/release/2.1']);
    expect([photo('sujo'), photo('sozinho')]).toEqual([before[1], before[3]]);
    // de volta, agora com a branch local
    expect(await plan({ type: 'switch', branch: 'main' }, ['limpo', 'sozinho'])).toEqual({ limpo: 'git switch main', sozinho: expect.stringMatching(/^- /) });
    expect(await run({ type: 'switch', branch: 'main' }, ['limpo'])).toEqual({ limpo: 'ok' });
  }, 60_000);
  it('trocar para o nome de um arquivo não descarta o arquivo', async () => {
    expect((await plan({ type: 'switch', branch: 'a' }, ['sujo', 'limpo'])).limpo).toMatch(/^- /);
    await run({ type: 'switch', branch: 'a' }, ['sujo', 'limpo']);
    expect(readFileSync(join(at('sujo'), 'a'), 'utf8')).toBe('mudou');
  }, 60_000);
  it('a branch aberta em outro worktree fica de fora', async () => {
    git(at('limpo'), 'worktree', 'add', '-q', '-b', 'release/2.1', at('limpo-wt'), 'origin/release/2.1');
    expect((await plan({ type: 'switch', branch: 'release/2.1' }, ['limpo'])).limpo).toMatch(/^- .*limpo-wt/);
  }, 60_000);
  it('atualizar: traz só onde está limpo e tem upstream', async () => {
    const dirty = photo('sujo');
    expect(await plan({ type: 'pull' })).toEqual({ limpo: 'git pull --ff-only', sujo: expect.stringMatching(/^- /), atras: 'git pull --ff-only', sozinho: expect.stringMatching(/^- /), sumido: expect.stringMatching(/^- /) });
    expect(await run({ type: 'pull' })).toEqual({ limpo: 'ok', atras: 'ok', sujo: 'skipped', sozinho: 'skipped', sumido: 'skipped' });
    expect([existsSync(join(at('atras'), 'b')), existsSync(join(at('limpo'), 'b'))]).toEqual([true, true]);
    expect(photo('sujo')).toBe(dirty);
  }, 60_000);
  it('atualizar: história que divergiu nunca é mesclada', async () => {
    commit(at('atras'), 'meu');
    expect((await plan({ type: 'pull' }, ['atras'])).atras).toMatch(/^- /);
    commit(at('limpo'), 'meu'); // este ainda não sabe que o servidor andou: o Git recusa na hora
    const head = git(at('limpo'), 'rev-parse', 'HEAD');
    expect(await run({ type: 'pull' }, ['limpo'])).toEqual({ limpo: 'failed' });
    expect(git(at('limpo'), 'rev-parse', 'HEAD')).toBe(head);
    expect(git(at('limpo'), 'status', '--porcelain')).toBe('');
  }, 60_000);
  it('buscar: traz as refs sem mexer nos arquivos; sem remoto fica de fora', async () => {
    const was = git(at('sujo'), 'rev-parse', 'origin/main');
    expect(await run({ type: 'fetch' })).toEqual({ limpo: 'ok', sujo: 'ok', atras: 'ok', sozinho: 'skipped', sumido: 'skipped' });
    expect(git(at('sujo'), 'rev-parse', 'origin/main')).not.toBe(was);
    expect(readFileSync(join(at('sujo'), 'a'), 'utf8')).toBe('mudou');
  }, 60_000);
  it('operação em andamento e conflito ficam de fora', async () => {
    writeFileSync(join(at('limpo'), '.git', 'MERGE_HEAD'), git(at('limpo'), 'rev-parse', 'HEAD') + '\n');
    const p = await plan({ type: 'switch', branch: 'release/2.1' }, ['limpo']);
    expect(p.limpo).toMatch(/^- /);
  }, 60_000);
  it('o repositório que ficou sujo depois da prévia não é alterado', async () => {
    expect((await plan({ type: 'switch', branch: 'release/2.1' }, ['limpo'])).limpo).toMatch(/^git switch/);
    writeFileSync(join(at('limpo'), 'a'), 'mudou depois');
    expect(await run({ type: 'switch', branch: 'release/2.1' }, ['limpo'])).toEqual({ limpo: 'skipped' });
    expect(git(at('limpo'), 'branch', '--show-current')).toBe('main');
  }, 60_000);
  it('ação desconhecida e repositório fora do catálogo são recusados', async () => {
    await expect(h.planBatch([ids.limpo], { type: 'push' })).rejects.toThrow();
    expect(await h.planBatch([at('limpo'), 'inventado'], { type: 'fetch' })).toEqual([]);
  });
});

describe('nome de branch', () => {
  it.each(['', ' ', '-f', '--force', 'a b', 'a;b', 'a|b', 'a&b', '$(x)', 'a..b', 'HEAD~1', '@{-1}', 'x.lock', 'a//b', '/a', 'a/', '*', 'a^'])('recusa %j', async (branch) => {
    await expect(checkBatchAction({ type: 'switch', branch })).rejects.toThrow();
  });
  it.each(['main', 'release/2.1', 'feat/ABC-1_x'])('aceita %s', async (branch) => {
    await expect(checkBatchAction({ type: 'switch', branch })).resolves.toBeUndefined();
  });
});
