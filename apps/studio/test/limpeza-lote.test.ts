import { execFileSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { CleanupList, GroupCleanupEvent, GroupCleanupItem, GroupCleanupRecord, GroupCleanupRepo, GroupCleanupRun, GroupUndoResult, RepositoryMeta } from '@git-nexus/git-core/pure';
import { createHandlers, type HandlerEvent } from '../src/worker/handlers';

// Limpeza de branches em grupo (#309), com Git de verdade: quatro repositórios, cada um com o seu remoto "bare". Todos dizem estar no mesmo
// servidor (git.exemplo.com, só no endereço de busca); o envio vai para o bare de cada um. Assim dá para ver o "um por vez no mesmo servidor".
let base: string;
let data: string;
let events: HandlerEvent[];
let h: ReturnType<typeof createHandlers>;
let ids: Record<string, string>;
const NAMES = ['api', 'loja', 'site', 'docs'];
const git = (cwd: string, ...a: string[]): string =>
  execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', '-c', 'core.autocrlf=false', ...a], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const at = (n: string): string => join(base, n);
const bare = (n: string): string => join(base, `${n}.git`);
const onServer = (n: string, branch: string): string => {
  try {
    return git(base, `--git-dir=${bare(n)}`, 'rev-parse', '-q', '--verify', `refs/heads/${branch}`);
  } catch {
    return '';
  }
};
const local = (n: string, branch: string): string => {
  try {
    return git(at(n), 'rev-parse', '-q', '--verify', `refs/heads/${branch}`);
  } catch {
    return '';
  }
};
function commit(repo: string, file: string): void {
  writeFileSync(join(repo, file), `${file}\n`);
  git(repo, 'add', '.');
  git(repo, 'commit', '-q', '-m', file);
}
/** Um repositório com branches mergeadas por merge, squash e rebase, e uma que não entrou; todas publicadas. */
function makeRepo(name: string): string {
  git(base, 'init', '-q', '--bare', '-b', 'main', bare(name));
  const repo = at(name);
  git(base, 'clone', '-q', bare(name), repo);
  commit(repo, 'a.txt');
  git(repo, 'push', '-q', '-u', 'origin', 'main');
  git(repo, 'remote', 'set-head', 'origin', 'main');
  const branch = (b: string, ...files: string[]): void => {
    git(repo, 'switch', '-q', '-c', b, 'main');
    for (const f of files) commit(repo, f);
    git(repo, 'switch', '-q', 'main');
  };
  branch('feat/merge', 'm.txt');
  git(repo, 'merge', '-q', '--no-ff', '-m', 'merge', 'feat/merge');
  branch('feat/squash', 's1.txt', 's2.txt');
  git(repo, 'merge', '-q', '--squash', 'feat/squash');
  git(repo, 'commit', '-q', '-m', 'squash');
  branch('feat/rebase', 'r1.txt');
  commit(repo, 'base-anda.txt'); // sem isso, numa máquina rápida a cópia é o mesmo commit
  git(repo, 'cherry-pick', 'main..feat/rebase');
  branch('feat/aberta', 'x.txt');
  git(repo, 'push', '-q', 'origin', 'main', 'feat/merge', 'feat/squash', 'feat/rebase', 'feat/aberta');
  git(repo, 'remote', 'set-url', 'origin', `https://git.exemplo.com/time/${name}.git`);
  git(repo, 'remote', 'set-url', '--push', 'origin', bare(name));
  return repo;
}
const plan = (names: string[]): Promise<GroupCleanupRepo[]> => h.planGroupCleanup(names.map((n) => ids[n]), { scope: 'both', includeSquashed: true }) as Promise<GroupCleanupRepo[]>;
/** O que apagar em cada repositório: as seguras da prévia. */
const safeItems = (p: GroupCleanupRepo[]): GroupCleanupItem[] =>
  p.filter((r) => r.list).map((r) => ({ repoId: r.repoId, base: r.list!.base, targets: r.list!.branches.filter((b) => b.safe).map((b) => ({ kind: b.kind, name: b.name, ...(b.remote ? { remote: b.remote } : {}), sha: b.sha, reason: b.reason! })) }));
const groupEvents = (): GroupCleanupEvent[] => events.filter((e) => e.event === 'groupCleanup').map((e) => e.data as GroupCleanupEvent);
const nameOf = (id: string): string => Object.keys(ids).find((n) => ids[n] === id)!;

beforeEach(async () => {
  base = realpathSync.native(mkdtempSync(join(tmpdir(), 'gitnexus-lotelimpa-')));
  data = join(base, 'dados');
  events = [];
  ids = {};
  h = createHandlers(data, (e) => events.push(e), { rateWaitMs: 50 });
  for (const n of NAMES) {
    makeRepo(n);
    ids[n] = ((await h.addRepositoryPath(at(n))) as RepositoryMeta).id;
  }
  // a política do time de "site" protege feat/merge; "sumiu" está no catálogo, mas a pasta foi apagada
  writeFileSync(join(at('site'), '.gitnexus.json'), JSON.stringify({ branches: { protected: ['feat/merge'] } }));
  git(base, 'init', '-q', at('sumiu'));
  commit(at('sumiu'), 'a.txt');
  ids.sumiu = ((await h.addRepositoryPath(at('sumiu'))) as RepositoryMeta).id;
  rmSync(at('sumiu'), { recursive: true, force: true });
}, 180_000);
afterEach(() => rmSync(base, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));

describe('limpeza em grupo', () => {
  it('a prévia de cada repositório bate com a limpeza dele sozinho, com as protegidas dele; o que sumiu só falha', async () => {
    const p = await plan([...NAMES, 'sumiu']);
    const shape = (l: CleanupList) => l.branches.map((b) => `${b.kind}:${b.name}:${b.reason}:${b.block}:${b.safe}`).sort();
    for (const r of p.filter((x) => x.list)) {
      const alone = (await h.listCleanableBranches(r.path, { scope: 'both', includeSquashed: true })) as CleanupList;
      expect(shape(r.list!)).toEqual(shape(alone));
    }
    const api = p.find((r) => r.name === 'api')!.list!;
    expect(api.branches.filter((b) => b.safe).map((b) => `${b.kind}:${b.name}`).sort()).toEqual(['local:feat/merge', 'local:feat/rebase', 'local:feat/squash', 'remote:feat/merge', 'remote:feat/rebase', 'remote:feat/squash']);
    const site = p.find((r) => r.name === 'site')!.list!;
    expect(site.branches.filter((b) => b.name === 'feat/merge').map((b) => b.block)).toEqual(['protected', 'protected']);
    expect(p.find((r) => r.name === 'sumiu')).toMatchObject({ error: 'A pasta do repositório não existe mais.' });
  }, 120_000);

  it('apaga: o relatório único sai antes, um repositório por vez no mesmo servidor, cada um no seu histórico, e a falha de um não para os outros', async () => {
    const p = await plan(NAMES);
    const items = safeItems(p);
    // "sumiu" entra com uma branch qualquer: tem de falhar sozinho
    items.push({ repoId: ids.sumiu!, base: 'origin/main', targets: [items[0]!.targets[0]!] });
    const groupFolder = join(data, 'branch-cleanup', 'grupo-Backend');
    let reportFirst: boolean | null = null;
    const off = setInterval(() => {
      if (reportFirst === null && groupEvents().some((e) => e.result)) reportFirst = readdirSync(groupFolder).some((f) => f.endsWith('.md'));
    }, 1);
    const run = (await h.cleanGroupBranches(items, 'Backend', 'grupo-1')) as GroupCleanupRun;
    clearInterval(off);
    expect(reportFirst).toBe(true);
    // um por vez: nunca dois "running" ao mesmo tempo entre os que apagam no mesmo servidor ("sumiu" só tem branch local, então não conta)
    let open = 0;
    let most = 0;
    for (const e of groupEvents().filter((x) => x.repoId !== ids.sumiu)) {
      if (e.state === 'running') most = Math.max(most, ++open);
      else if (e.state && e.state !== 'waiting') open--;
    }
    expect(most).toBe(1);
    const byName = Object.fromEntries(run.repos.map((r) => [r.name, r]));
    expect(byName.sumiu).toMatchObject({ error: 'A pasta do repositório não existe mais.' });
    for (const n of NAMES) expect(byName[n]!.results.every((r) => r.state === 'deleted')).toBe(true);
    expect([local('api', 'feat/merge'), onServer('api', 'feat/merge'), local('site', 'feat/merge'), onServer('site', 'feat/merge') !== '']).toEqual(['', '', expect.any(String), true]);
    for (const n of NAMES) expect(((await h.listBranchCleanups(at(n))) as unknown[]).length).toBe(1);
    // o relatório: cada comando, rodado na pasta do repositório dele, traz a branch de volta no mesmo commit
    const before = Object.fromEntries(p.filter((r) => r.list).flatMap((r) => r.list!.branches.filter((b) => b.safe).map((b) => [`${r.name}:${b.kind}:${b.name}`, b.sha])));
    let folder = '';
    let ran = 0;
    for (const line of run.reportText.split('\n')) {
      const f = /^- Pasta: `(.+)`$/.exec(line);
      if (f) folder = f[1]!;
      const c = /\| `(git [^`]+)` \|$/.exec(line);
      if (c && folder !== at('sumiu')) {
        git(folder, ...c[1]!.split(' ').slice(1));
        ran++;
      }
    }
    expect(ran).toBe(Object.keys(before).length);
    // "sumiu" fica no relatório (ele foi escrito antes de tentar), mas a linha dele não roda: a pasta não existe
    expect(run.reportText).toContain('## sumiu');
    for (const [key, sha] of Object.entries(before)) {
      const [n, kind, b] = key.split(':') as [string, string, string];
      expect(kind === 'local' ? local(n, b) : onServer(n, b)).toBe(sha);
    }
  }, 180_000);

  it('o servidor pede para esperar: o app avisa, espera e tenta de novo', async () => {
    const hook = join(bare('loja'), 'hooks', 'pre-receive');
    writeFileSync(hook, '#!/bin/sh\nif [ ! -f vez ]; then touch vez; echo "API rate limit exceeded" >&2; exit 1; fi\nexit 0\n');
    chmodSync(hook, 0o755);
    const run = (await h.cleanGroupBranches(safeItems(await plan(['loja'])), 'Backend', 'grupo-2')) as GroupCleanupRun;
    expect(groupEvents().some((e) => e.state === 'waiting' && /esperar/.test(e.message ?? ''))).toBe(true);
    expect(run.repos[0]!.results.every((r) => r.state === 'deleted')).toBe(true);
    expect(onServer('loja', 'feat/merge')).toBe('');
  }, 120_000);

  it('desfazer o grupo inteiro: as locais e, à parte, as remotas; a parte já desfeita pelo próprio repositório não é erro', async () => {
    const p = await plan(NAMES);
    await h.cleanGroupBranches(safeItems(p), 'Backend', 'grupo-3');
    const rec = ((await h.listGroupCleanups()) as GroupCleanupRecord[])[0]!;
    expect(rec.repos.map((r) => r.name).sort()).toEqual([...NAMES].sort());
    const apiRecord = (await h.listBranchCleanups(at('api'))) as { id: string }[];
    await h.undoBranchCleanup(at('api'), apiRecord[0]!.id, 'local');
    const back = (await h.undoGroupCleanup(rec.id, 'Backend', 'local')) as GroupUndoResult[];
    expect(back.find((r) => r.name === 'api')).toMatchObject({ results: [] });
    expect(back.every((r) => !r.error)).toBe(true);
    for (const n of NAMES) expect(local(n, 'feat/squash')).toBe(p.find((r) => r.name === n)!.list!.branches.find((b) => b.kind === 'local' && b.name === 'feat/squash')!.sha);
    expect(onServer('loja', 'feat/rebase')).toBe('');
    await h.undoGroupCleanup(rec.id, 'Backend', 'remote');
    for (const n of NAMES) expect(onServer(n, 'feat/rebase')).toBe(p.find((r) => r.name === n)!.list!.branches.find((b) => b.kind === 'remote' && b.name === 'feat/rebase')!.sha);
    await expect(h.undoGroupCleanup('../fora', 'Backend', 'local')).rejects.toThrow(/Não achei esta limpeza de grupo/);
  }, 180_000);

  it('Parar: nada é apagado, e nenhum histórico fica', async () => {
    const pending = h.cleanGroupBranches(safeItems(await plan(NAMES)), 'Backend', 'grupo-4') as Promise<GroupCleanupRun>;
    await h.stopGroupCleanup('grupo-4');
    const run = await pending;
    expect(run.repos.every((r) => r.results.every((x) => x.state === 'stopped'))).toBe(true);
    expect(await h.listGroupCleanups()).toEqual([]);
    expect(readFileSync(run.report, 'utf8')).toContain('## api');
    expect([local('api', 'feat/merge') !== '', onServer('api', 'feat/merge') !== '', nameOf(run.repos[0]!.repoId)]).toEqual([true, true, expect.any(String)]);
  }, 120_000);
});
