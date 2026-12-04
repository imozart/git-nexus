import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { BranchCleanupEvent, BranchRestoreResult, CleanupCandidate, CleanupList, CleanupRecord, CleanupRunDone, CleanupTarget } from '@git-nexus/git-core/pure';
import { createHandlers, type HandlerEvent } from '../src/worker/handlers';

// Limpar branches (#297) pelo worker, com Git de verdade: a política do time protege, o andamento chega por evento e o relatório vai para a pasta de dados.
let base: string;
let repo: string;
let data: string;
let events: HandlerEvent[];
let h: ReturnType<typeof createHandlers>;
const git = (cwd: string, ...a: string[]): string =>
  execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', '-c', 'core.autocrlf=false', ...a], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
function merged(name: string): void {
  git(repo, 'switch', '-q', '-c', name, 'main');
  writeFileSync(join(repo, `${name.replace(/\//g, '-')}.txt`), `${name}\n`);
  git(repo, 'add', '.');
  git(repo, 'commit', '-q', '-m', name);
  git(repo, 'switch', '-q', 'main');
  git(repo, 'merge', '-q', '--no-ff', '-m', `merge ${name}`, name);
}
const list = (opts: object = {}): Promise<CleanupList> => h.listCleanableBranches(repo, { scope: 'both', includeSquashed: true, ...opts }) as Promise<CleanupList>;
const by = (l: CleanupList, kind: 'local' | 'remote', name: string): CleanupCandidate => l.branches.find((b) => b.kind === kind && b.name === name)!;
const target = (b: CleanupCandidate): CleanupTarget => ({ kind: b.kind, name: b.name, ...(b.remote ? { remote: b.remote } : {}), sha: b.sha, reason: b.reason ?? 'merged' });

beforeEach(() => {
  base = realpathSync.native(mkdtempSync(join(tmpdir(), 'gitnexus-limpezaw-')));
  const bare = join(base, 'remoto.git');
  repo = join(base, 'api');
  data = join(base, 'dados');
  git(base, 'init', '-q', '--bare', '-b', 'main', bare);
  git(base, 'clone', '-q', bare, repo);
  writeFileSync(join(repo, 'a.txt'), 'um\n');
  git(repo, 'add', '.');
  git(repo, 'commit', '-q', '-m', 'um');
  for (const n of ['feat/a', 'feat/b', 'cliente/acme']) merged(n);
  git(repo, 'push', '-q', '-u', 'origin', 'main', 'feat/a', 'feat/b', 'cliente/acme');
  git(repo, 'remote', 'set-head', 'origin', 'main');
  events = [];
  h = createHandlers(data, (e) => events.push(e));
}, 60_000);
afterEach(() => rmSync(base, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));

describe('pelo worker', () => {
  it('as branches protegidas do .gitnexus.json somam às da pessoa', async () => {
    writeFileSync(join(repo, '.gitnexus.json'), JSON.stringify({ branches: { protected: ['cliente/*'] } }));
    const l = await list({ protected: ['feat/b'] });
    expect([by(l, 'local', 'cliente/acme').block, by(l, 'remote', 'cliente/acme').block, by(l, 'local', 'feat/b').block, by(l, 'local', 'feat/a').block]).toEqual(['protected', 'protected', 'protected', null]);
  }, 30_000);
  it('apaga, manda o andamento uma branch por vez e grava o relatório na pasta de dados', async () => {
    const l = await list();
    const chosen = [by(l, 'local', 'feat/a'), by(l, 'remote', 'feat/a'), by(l, 'local', 'feat/b')].map(target);
    const run = (await h.cleanBranches(repo, chosen, l.base, 'limpa-1')) as CleanupRunDone;
    expect(run.results.map((r) => r.state)).toEqual(['deleted', 'deleted', 'deleted']);
    const progress = events.filter((e) => e.event === 'branchCleanup').map((e) => e.data as BranchCleanupEvent);
    expect(progress.map((p) => `${p.id} ${p.done}/${p.total} ${p.result.target.name}`)).toEqual(['limpa-1 1/3 feat/a', 'limpa-1 2/3 feat/b', 'limpa-1 3/3 feat/a']);
    // uma pasta por repositório: o nome dele e um pedaço do hash do caminho
    expect(dirname(run.report)).toMatch(/[\\/]dados[\\/]branch-cleanup[\\/]api-[0-9a-f]{8}$/);
    expect(readFileSync(run.report, 'utf8')).toBe(run.reportText);
    expect(run.reportText).toContain(`git branch feat/a ${chosen[0]!.sha}`);
  }, 30_000);
  it('desfazer pelo histórico: primeiro as locais, depois (à parte) as remotas, no mesmo SHA; cada parte só uma vez', async () => {
    const l = await list();
    const chosen = [by(l, 'local', 'feat/a'), by(l, 'local', 'feat/b'), by(l, 'remote', 'feat/a')];
    await h.cleanBranches(repo, chosen.map(target), l.base, 'limpa-3');
    const records = (await h.listBranchCleanups(repo)) as CleanupRecord[];
    expect(records).toHaveLength(1);
    expect(records[0]!.deleted.map((d) => `${d.kind}:${d.name}`)).toEqual(['local:feat/a', 'local:feat/b', 'remote:feat/a']);
    const back = (await h.undoBranchCleanup(repo, records[0]!.id, 'local')) as BranchRestoreResult[];
    expect(back.map((r) => r.ok)).toEqual([true, true]);
    expect([git(repo, 'rev-parse', 'feat/a'), git(repo, 'rev-parse', 'feat/b')]).toEqual([chosen[0]!.sha, chosen[1]!.sha]);
    await expect(h.undoBranchCleanup(repo, records[0]!.id, 'local')).rejects.toThrow(/já foi desfeita/);
    expect(git(repo, 'ls-remote', '--heads', 'origin', 'feat/a')).toBe('');
    await h.undoBranchCleanup(repo, records[0]!.id, 'remote');
    expect(git(repo, 'ls-remote', '--heads', 'origin', 'feat/a')).toContain(chosen[2]!.sha);
    expect(((await h.listBranchCleanups(repo)) as CleanupRecord[])[0]!.undone).toEqual({ local: expect.any(String), remote: expect.any(String) });
  }, 30_000);
  it('id estranho ou que não existe: recusa sem tocar em nada', async () => {
    await expect(h.undoBranchCleanup(repo, '../../fora', 'local')).rejects.toThrow(/Não achei esta limpeza/);
    await expect(h.undoBranchCleanup(repo, '2026-01-01T00-00-00-000Z', 'local')).rejects.toThrow(/Não achei esta limpeza/);
  });
  it('Parar: o relatório sai, e nada é apagado', async () => {
    const l = await list();
    const chosen = [by(l, 'local', 'feat/a'), by(l, 'remote', 'feat/a')].map(target);
    const pending = h.cleanBranches(repo, chosen, l.base, 'limpa-2') as Promise<CleanupRunDone>;
    await h.stopCleanBranches('limpa-2');
    const run = await pending;
    expect(run.results.map((r) => r.state)).toEqual(['stopped', 'stopped']);
    expect(existsSync(run.report)).toBe(true);
    // nada foi apagado: não há o que desfazer, e o histórico não ganha uma linha vazia
    expect(await h.listBranchCleanups(repo)).toEqual([]);
    expect(git(repo, 'branch', '--list', 'feat/a')).toContain('feat/a');
  }, 30_000);
});
