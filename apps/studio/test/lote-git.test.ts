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
  const branch = (o: Partial<Extract<BatchAction, { type: 'branch' }>> = {}): BatchAction => ({ type: 'branch', branch: 'feat/x', base: '', publish: false, ...o });
  const tag = (o: Partial<Extract<BatchAction, { type: 'tag' }>> = {}): BatchAction => ({ type: 'tag', tag: 'v1.0', message: 'Versão 1.0; "ok" $(x)', publish: false, ...o });
  const server = (): string => git(at('servidor.git'), 'for-each-ref', '--format=%(refname)');
  const last = (name: string): BatchItemEvent => events.filter((e) => e.event === 'batchItem' && e.data.repoId === ids[name]).at(-1)!.data as BatchItemEvent;

  it('criar branch: só no limpo, sem seguir a base, e o servidor não muda', async () => {
    const before = [photo('sujo'), server()];
    expect(await plan(branch())).toMatchObject({ limpo: 'git switch --no-track -c feat/x HEAD', sujo: expect.stringMatching(/^- /), sozinho: 'git switch --no-track -c feat/x HEAD', sumido: expect.stringMatching(/^- /) });
    expect(await run(branch({ base: 'origin/release/2.1' }))).toEqual({ limpo: 'ok', atras: 'ok', sujo: 'skipped', sozinho: 'skipped', sumido: 'skipped' });
    expect([git(at('limpo'), 'branch', '--show-current'), git(at('limpo'), 'for-each-ref', '--format=%(upstream)', 'refs/heads/feat/x')]).toEqual(['feat/x', '']);
    expect([photo('sujo'), server()]).toEqual(before);
    // já existe: nada muda
    expect((await plan(branch(), ['limpo'])).limpo).toMatch(/^- .*feat\/x/);
  }, 60_000);
  it('criar e publicar: a prévia diz o remoto, e a branch chega ao servidor uma vez só', async () => {
    const list = (await h.planBatch([ids.limpo, ids.sozinho], branch({ publish: true }))) as BatchPlanItem[];
    expect(list.map((p) => [p.run, p.publishes])).toEqual([[true, 'origin'], [false, undefined]]);
    expect(server()).not.toContain('feat/x');
    // os dois clones criam a mesma branch no mesmo servidor: o segundo encontra o nome lá e não mexe em nada
    expect(await run(branch({ publish: true }), ['limpo'])).toEqual({ limpo: 'ok' });
    expect(server()).toContain('refs/heads/feat/x');
    expect(git(at('limpo'), 'rev-parse', '--abbrev-ref', '@{u}')).toBe('origin/feat/x');
    const before = photo('atras');
    expect(await run(branch({ publish: true }), ['atras'])).toEqual({ atras: 'skipped' });
    expect(photo('atras')).toBe(before);
  }, 60_000);
  it('publicar com o servidor fora do ar: nada é criado aqui', async () => {
    git(at('limpo'), 'remote', 'set-url', 'origin', at('nao-existe.git'));
    const before = photo('limpo');
    expect(await run(branch({ publish: true }), ['limpo'])).toEqual({ limpo: 'failed' });
    expect(await run(tag({ publish: true }), ['limpo'])).toEqual({ limpo: 'failed' });
    expect(photo('limpo')).toBe(before);
  }, 60_000);
  it('o envio recusado deixa a branch aqui, o relatório diz, e repetir só publica', async () => {
    const hook = join(at('servidor.git'), 'hooks', 'pre-receive');
    mkdirSync(join(at('servidor.git'), 'hooks'), { recursive: true });
    writeFileSync(hook, '#!/bin/sh\nexit 1\n', { mode: 0o755 });
    expect(await run(branch({ publish: true }), ['limpo'])).toEqual({ limpo: 'failed' });
    expect(last('limpo').text).toMatch(/criada aqui, mas não publicada/);
    expect(server()).not.toContain('feat/x');
    rmSync(hook);
    expect((await plan(branch({ publish: true }), ['limpo'])).limpo).toBe('git push --set-upstream origin refs/heads/feat/x:refs/heads/feat/x');
    expect(await run(branch({ publish: true }), ['limpo'])).toEqual({ limpo: 'ok' });
    expect(server()).toContain('refs/heads/feat/x');
  }, 60_000);
  it('uma branch daqui, de outro trabalho, nunca é publicada por engano', async () => {
    git(at('limpo'), 'branch', 'feat/x');
    git(at('limpo'), 'switch', '-q', 'feat/x');
    commit(at('limpo'), 'meu');
    git(at('limpo'), 'switch', '-q', 'main');
    expect((await plan(branch({ publish: true }), ['limpo'])).limpo).toMatch(/^- /);
  }, 60_000);
  it('criar tag: anotada, com a mensagem exata, e as alterações pendentes ficam', async () => {
    git(at('sujo'), 'config', 'user.name', 'T');
    git(at('sujo'), 'config', 'user.email', 't@t');
    expect(await run(tag(), ['sujo', 'sumido'])).toEqual({ sujo: 'ok', sumido: 'skipped' });
    expect([git(at('sujo'), 'cat-file', '-t', 'v1.0'), git(at('sujo'), 'for-each-ref', '--format=%(contents:subject)', 'refs/tags/v1.0')]).toEqual(['tag', 'Versão 1.0; "ok" $(x)']);
    expect(readFileSync(join(at('sujo'), 'a'), 'utf8')).toBe('mudou');
    expect(server()).not.toContain('v1.0');
    expect((await plan(tag(), ['sujo'])).sujo).toMatch(/^- /);
  }, 60_000);
  it('publicar tag: nova vai; a que o servidor já tem, nunca é trocada', async () => {
    for (const n of ['limpo', 'atras']) {
      git(at(n), 'config', 'user.name', 'T');
      git(at(n), 'config', 'user.email', 't@t');
    }
    expect(await run(tag({ publish: true }), ['limpo'])).toEqual({ limpo: 'ok' });
    const was = git(at('servidor.git'), 'rev-parse', 'v1.0');
    expect(await run(tag({ publish: true, message: 'outra' }), ['atras'])).toEqual({ atras: 'skipped' });
    expect(git(at('atras'), 'tag')).toBe('');
    git(at('atras'), 'tag', '-a', 'v1.0', '-m', 'outra');
    expect(await run({ type: 'pushTag', tag: 'v1.0' }, ['atras', 'sozinho'])).toEqual({ atras: 'skipped', sozinho: 'skipped' });
    expect(git(at('servidor.git'), 'rev-parse', 'v1.0')).toBe(was);
    git(at('atras'), 'tag', '-a', 'v2.0', '-m', 'dois');
    expect(await run({ type: 'pushTag', tag: 'v2.0' }, ['atras'])).toEqual({ atras: 'ok' });
    expect(server()).toContain('refs/tags/v2.0');
  }, 60_000);
  it('vários remotos sem origin: não adivinha para onde publicar', async () => {
    git(at('limpo'), 'remote', 'rename', 'origin', 'um');
    expect((await plan(branch({ publish: true }), ['limpo'])).limpo).toContain('git push --set-upstream um ');
    git(at('limpo'), 'remote', 'add', 'dois', at('servidor.git'));
    expect((await plan(branch({ publish: true }), ['limpo'])).limpo).toMatch(/^- .*dois/);
  }, 60_000);
  it('repositório sem commits fica de fora', async () => {
    mkdirSync(at('vazio'));
    git(at('vazio'), 'init', '-q', '-b', 'main');
    ids.vazio = ((await h.addRepositoryPath(at('vazio'))) as RepositoryMeta).id;
    expect([(await plan(branch(), ['vazio'])).vazio, (await plan(tag(), ['vazio'])).vazio]).toEqual([expect.stringMatching(/^- /), expect.stringMatching(/^- /)]);
  }, 60_000);

  it('consultas: só leem, mesmo no sujo, e trazem a saída', async () => {
    git(at('sujo'), 'config', 'color.ui', 'always');
    const before = ['limpo', 'sujo', 'atras', 'sozinho'].map(photo);
    for (const query of ['status', 'log', 'branches', 'describe'] as const) expect(await run({ type: 'query', query, count: 3 })).toEqual({ limpo: 'ok', sujo: 'ok', atras: 'ok', sozinho: 'ok', sumido: 'skipped' });
    expect(['limpo', 'sujo', 'atras', 'sozinho'].map(photo)).toEqual(before);
    await run({ type: 'query', query: 'status', count: 3 }, ['sujo']);
    expect(last('sujo').output).toMatch(/^## main\.\.\.origin\/main\n M a$/);
    await run({ type: 'query', query: 'log', count: 1 }, ['limpo']);
    expect(last('limpo').output).toMatch(/^[0-9a-f]{7,} \d{4}-\d\d-\d\d T: a .*$/);
    expect((await plan({ type: 'query', query: 'log', count: 7 }, ['limpo'])).limpo).toContain('git log -n 7 ');
  }, 60_000);

  it('ação desconhecida e repositório fora do catálogo são recusados', async () => {
    await expect(h.planBatch([ids.limpo], { type: 'push' })).rejects.toThrow();
    expect(await h.planBatch([at('limpo'), 'inventado'], { type: 'fetch' })).toEqual([]);
  });
});

describe('consultas: lista fechada', () => {
  it.each(['push', 'status; rm -rf x', 'log | sh', 'log && x', '$(x)', '--output=x', 'log --output=x', '', 'constructor', '__proto__', null, 3])('recusa %j', async (query) => {
    await expect(checkBatchAction({ type: 'query', query: query as never, count: 10 })).rejects.toThrow();
  });
  it.each([0, -1, 101, 1.5, Number.NaN, '5; x', '--all', null])('recusa a quantidade %j', async (count) => {
    await expect(checkBatchAction({ type: 'query', query: 'log', count: count as never })).rejects.toThrow();
  });
  it.each(['status', 'log', 'branches', 'describe'] as const)('aceita %s', async (query) => {
    await expect(checkBatchAction({ type: 'query', query, count: 100 })).resolves.toBeUndefined();
  });
});

describe('nome de branch', () => {
  it.each(['', ' ', '-f', '--force', 'a b', 'a;b', 'a|b', 'a&b', '$(x)', 'a..b', 'HEAD~1', '@{-1}', 'x.lock', 'a//b', '/a', 'a/', '*', 'a^'])('recusa %j', async (branch) => {
    await expect(checkBatchAction({ type: 'switch', branch })).rejects.toThrow();
    await expect(checkBatchAction({ type: 'branch', branch, base: '', publish: false })).rejects.toThrow();
    await expect(checkBatchAction({ type: 'tag', tag: branch, message: 'm', publish: false })).rejects.toThrow();
    await expect(checkBatchAction({ type: 'pushTag', tag: branch })).rejects.toThrow();
    if (branch) await expect(checkBatchAction({ type: 'branch', branch: 'ok', base: branch, publish: false })).rejects.toThrow();
  });
  it.each(['', '  ', 'x'.repeat(5001), 'a\0b'])('mensagem de tag recusada (%#)', async (message) => {
    await expect(checkBatchAction({ type: 'tag', tag: 'v1', message, publish: false })).rejects.toThrow();
  });
  it.each(['main', 'release/2.1', 'feat/ABC-1_x'])('aceita %s', async (branch) => {
    await expect(checkBatchAction({ type: 'switch', branch })).resolves.toBeUndefined();
  });
});
