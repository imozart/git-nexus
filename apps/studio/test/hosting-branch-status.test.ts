import { createHash } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { runGit, type BranchStatusResult, type ProviderKind } from '@git-nexus/git-core';
import { HostingService, type TokenStore } from '../src/worker/hosting-service';
import type { AccountMeta } from '../src/shared/hosting-accounts';
import { BranchPoller } from '../src/shared/branch-poller';
import { ciFromGithub, ciFromGitlabJobs, githubConflict, githubReviewers, gitlabConflict, gitlabReviewers, gitlabUnresolved, pickBranchPr, rateLimitUntil, reviewSummary } from '../src/shared/hosting';

// PR/MR e CI do branch atual (#312): a lógica pura, o serviço contra um provedor simulado (conta os pedidos) e o agendador das consultas.

describe('regras puras do selo', () => {
  it('o PR do branch: o aberto antes; senão o mais recente', () => {
    expect(pickBranchPr([{ n: 1, s: 'closed' }, { n: 2, s: 'open' }], (x) => x.s === 'open')?.n).toBe(2);
    expect(pickBranchPr([{ n: 3, s: 'closed' }, { n: 1, s: 'merged' }], (x) => x.s === 'open')?.n).toBe(3);
    expect(pickBranchPr([], () => true)).toBeNull();
  });

  it('revisores do GitHub: vale a última decisão; comentário não desfaz; chamado de novo volta a pendente', () => {
    const r = githubReviewers(
      [
        { user: { login: 'ana' }, state: 'CHANGES_REQUESTED' },
        { user: { login: 'ana' }, state: 'COMMENTED' },
        { user: { login: 'beto' }, state: 'APPROVED' },
        { user: { login: 'caio' }, state: 'COMMENTED' },
        { user: { login: 'dani' }, state: 'APPROVED' },
        { user: { login: 'dani' }, state: 'DISMISSED' },
        { user: { login: 'eva' }, state: 'APPROVED' },
      ],
      [{ login: 'eva' }, { login: 'fabi' }],
    );
    expect(Object.fromEntries(r.map((x) => [x.login, x.state]))).toEqual({ ana: 'changes', beto: 'approved', caio: 'commented', dani: 'commented', eva: 'pending', fabi: 'pending' });
    expect(reviewSummary(r)).toBe('changes');
    expect(reviewSummary(r.filter((x) => x.login !== 'ana'))).toBe('approved');
    expect(reviewSummary([])).toBe('none');
  });

  it('revisores do GitLab: estado do revisor e quem aprovou', () => {
    const r = gitlabReviewers([{ user: { username: 'ana' }, state: 'requested_changes' }, { user: { username: 'beto' }, state: 'unreviewed' }], [{ user: { username: 'beto' } }, { user: { username: 'caio' } }, { user: { username: 'ana' } }]);
    expect(Object.fromEntries(r.map((x) => [x.login, x.state]))).toEqual({ ana: 'changes', beto: 'approved', caio: 'approved' });
  });

  it('conflito com a base: sim, não, e "ainda calculando"', () => {
    expect(githubConflict({ state: 'open', mergeable: false, mergeable_state: 'dirty' })).toBe(true);
    expect(githubConflict({ state: 'open', mergeable: true, mergeable_state: 'clean' })).toBe(false);
    expect(githubConflict({ state: 'open', mergeable: null })).toBeNull();
    expect(githubConflict({ state: 'closed', mergeable: false })).toBe(false);
    expect(gitlabConflict({ state: 'opened', has_conflicts: true })).toBe(true);
    expect(gitlabConflict({ state: 'opened', has_conflicts: false, detailed_merge_status: 'checking' })).toBeNull();
    expect(gitlabConflict({ state: 'opened', has_conflicts: false, detailed_merge_status: 'mergeable' })).toBe(false);
    expect(gitlabConflict({ state: 'merged', has_conflicts: true })).toBe(false);
  });

  it('conversas abertas no GitLab: só as que pedem resolução e ainda não foram resolvidas', () => {
    expect(
      gitlabUnresolved([
        { notes: [{ resolvable: true, resolved: false }] },
        { notes: [{ resolvable: true, resolved: true }] },
        { notes: [{ resolvable: false }] },
        { notes: [{ resolvable: true, resolved: true }, { resolvable: true, resolved: false }] },
      ]),
    ).toBe(2);
  });

  it('duração dos checks: do início ao fim, ou até agora se ainda roda', () => {
    const now = Date.parse('2026-12-04T10:10:00Z');
    const ci = ciFromGithub(
      [
        { name: 'build', status: 'completed', conclusion: 'success', started_at: '2026-12-04T10:00:00Z', completed_at: '2026-12-04T10:02:30Z' },
        { name: 'e2e', status: 'in_progress', conclusion: null, started_at: '2026-12-04T10:05:00Z' },
        { name: 'fila', status: 'queued', conclusion: null },
      ],
      [],
      now,
    );
    expect(ci.checks.map((c) => c.durationMs)).toEqual([150_000, 300_000, undefined]);
    expect(ci.state).toBe('pending');
  });

  it('pipeline do GitLab com os jobs; job que pode falhar não derruba', () => {
    const ci = ciFromGitlabJobs({ id: 9, status: 'success', web_url: 'p' }, [
      { name: 'build', stage: 'build', status: 'success', duration: 12.4, web_url: 'j1' },
      { name: 'lint', stage: 'test', status: 'failed', allow_failure: true },
    ]);
    expect(ci).toEqual({ state: 'success', checks: [{ name: 'build: build', state: 'success', url: 'j1', durationMs: 12_400 }, { name: 'test: lint', state: 'success', url: undefined }] });
    expect(ciFromGitlabJobs({ id: 9, status: 'running' }, []).checks[0]).toMatchObject({ name: 'Pipeline #9 (running)', state: 'pending' });
    expect(ciFromGitlabJobs(null, [])).toEqual({ state: 'none', checks: [] });
  });

  it('limite de pedidos: 429, 403 com "remaining 0", Retry-After e a hora do reset', () => {
    const h = (o: Record<string, string>) => (n: string) => o[n] ?? null;
    const now = 1_000_000;
    expect(rateLimitUntil(429, h({ 'retry-after': '30' }), '', now)).toBe(now + 30_000);
    expect(rateLimitUntil(403, h({ 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': '2000' }), '', now)).toBe(2_000_000);
    expect(rateLimitUntil(403, h({}), 'You have exceeded a secondary rate limit', now)).toBe(now + 60_000);
    expect(rateLimitUntil(429, h({ 'ratelimit-reset': '1500' }), '', now)).toBe(1_500_000);
    expect(rateLimitUntil(403, h({}), 'Resource not accessible by integration', now)).toBeUndefined();
    expect(rateLimitUntil(404, h({ 'retry-after': '5' }), '', now)).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------------------------
// Provedor simulado: GitHub Enterprise (/api/v3 e /api/graphql) e GitLab (/api/v4), com ETag e limite de pedidos
// ---------------------------------------------------------------------------------------------
class MemStore implements TokenStore {
  tokens = new Map<string, string>();
  kinds = new Map<string, ProviderKind>();
  getToken = async (h: string) => this.tokens.get(h);
  setToken = async (h: string, t: string) => void this.tokens.set(h, t);
  removeToken = async (h: string) => void this.tokens.delete(h);
  getKind = async (h: string) => this.kinds.get(h);
  setKind = async (h: string, k: ProviderKind) => void this.kinds.set(h, k);
  secure = () => true;
  metas = new Map<string, AccountMeta>();
  hosts = () => [...this.tokens.keys()].sort();
  getMeta = async (h: string) => this.metas.get(h) ?? {};
  setMeta = async (h: string, m: AccountMeta) => void this.metas.set(h, m);
}

const SHA = 'a'.repeat(40);
const SHA2 = 'b'.repeat(40);
type Call = { method: string; url: string; status: number };
let server: Server;
let host = '';
let calls: Call[] = [];
const dirs: string[] = [];

/** O que o provedor responde: os testes mexem aqui e veem o selo mudar. */
const S = {
  limit: null as null | { status: number; headers: Record<string, string>; body?: string },
  gh: {
    pulls: [] as Array<Record<string, unknown>>,
    reviews: [] as Array<Record<string, unknown>>,
    runs: [] as Array<Record<string, unknown>>,
    statuses: [] as Array<Record<string, unknown>>,
    threads: [] as Array<{ isResolved: boolean }>,
  },
  gl: {
    mrs: [] as Array<Record<string, unknown>>,
    pipelines: [] as Array<Record<string, unknown>>,
    jobs: [] as Array<Record<string, unknown>>,
    approvals: { approved_by: [] } as Record<string, unknown>,
    reviewers: [] as Array<Record<string, unknown>>,
    discussions: [] as Array<Record<string, unknown>>,
  },
};
function reset(): void {
  S.limit = null;
  S.gh = { pulls: [], reviews: [], runs: [], statuses: [], threads: [] };
  S.gl = { mrs: [], pipelines: [], jobs: [], approvals: { approved_by: [] }, reviewers: [], discussions: [] };
}

const pull = (over: Record<string, unknown> = {}) => ({
  number: 5,
  title: 'feat: nova tela',
  user: { login: 'ana' },
  state: 'open',
  draft: false,
  head: { ref: 'feat/tela', sha: SHA },
  base: { ref: 'main' },
  html_url: `http://${host}/dono/repo/pull/5`,
  created_at: '2026-12-01T10:00:00Z',
  updated_at: '2026-12-04T10:00:00Z',
  mergeable: true,
  mergeable_state: 'clean',
  requested_reviewers: [],
  ...over,
});

beforeAll(async () => {
  server = createServer((req, res) => {
    let raw = '';
    req.on('data', (d) => (raw += d));
    req.on('end', () => {
      const u = req.url!;
      const send = (data: unknown, status = 200, headers: Record<string, string> = {}) => {
        const body = JSON.stringify(data);
        const etag = `"${createHash('sha1').update(body).digest('hex')}"`;
        if (status === 200 && req.method === 'GET' && req.headers['if-none-match'] === etag) {
          calls.push({ method: req.method!, url: u, status: 304 });
          res.writeHead(304, { ETag: etag });
          return res.end();
        }
        calls.push({ method: req.method!, url: u, status });
        res.writeHead(status, { 'Content-Type': 'application/json', ...(status === 200 ? { ETag: etag } : {}), ...headers });
        res.end(body);
      };
      const auth = (req.headers.authorization ?? req.headers['private-token']) as string | undefined;
      if (auth !== 'Bearer tok-gh' && auth !== 'tok-gl') return send({ message: 'Bad credentials' }, 401);
      if (S.limit) return send({ message: S.limit.body ?? 'API rate limit exceeded' }, S.limit.status, S.limit.headers);
      const gh = '/api/v3/repos/dono/repo';
      if (u.startsWith(`${gh}/pulls?`)) {
        const head = decodeURIComponent(new URL(u, 'http://x').searchParams.get('head') ?? '');
        return send(S.gh.pulls.filter((p) => `dono:${(p.head as { ref: string }).ref}` === head));
      }
      const pr = /^\/api\/v3\/repos\/dono\/repo\/pulls\/(\d+)(\/reviews)?/.exec(u);
      if (pr) {
        if (pr[2]) return send(S.gh.reviews);
        const p = S.gh.pulls.find((x) => String(x.number) === pr[1]);
        return p ? send(p) : send({ message: 'Not Found' }, 404);
      }
      if (u.includes('/check-runs')) return send({ check_runs: S.gh.runs });
      if (/\/commits\/\w+\/status$/.test(u)) return send({ statuses: S.gh.statuses });
      if (u === '/api/graphql' && req.method === 'POST') return send({ data: { repository: { pullRequest: { reviewThreads: { nodes: S.gh.threads } } } } });
      const gl = '/api/v4/projects/grupo%2Fproj';
      if (u.startsWith(`${gl}/merge_requests?`)) {
        const src = new URL(u, 'http://x').searchParams.get('source_branch');
        return send(S.gl.mrs.filter((m) => m.source_branch === src));
      }
      const mr = /^\/api\/v4\/projects\/grupo%2Fproj\/merge_requests\/(\d+)(\/\w+)?/.exec(u);
      if (mr) {
        if (mr[2] === '/approvals') return send(S.gl.approvals);
        if (mr[2] === '/reviewers') return send(S.gl.reviewers);
        if (mr[2] === '/discussions') return send(S.gl.discussions);
        const m = S.gl.mrs.find((x) => String(x.iid) === mr[1]);
        return m ? send(m) : send({ message: '404 Not Found' }, 404);
      }
      if (u.startsWith(`${gl}/pipelines?`)) return send(S.gl.pipelines);
      if (/\/pipelines\/\d+\/jobs/.test(u)) return send(S.gl.jobs);
      return send({ message: 'Not Found' }, 404);
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  host = `127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => {
  server.close();
  dirs.forEach((d) => rmSync(d, { recursive: true, force: true }));
});
beforeEach(() => {
  reset();
  calls = [];
});

/** Repositório com o remoto no servidor simulado; `published` cria a referência remota do branch (como depois de um fetch). */
async function repo(remotePath: string | null, branch = 'feat/tela', published = true): Promise<string> {
  const d = mkdtempSync(join(tmpdir(), 'gitnexus-selo-'));
  dirs.push(d);
  const g = (...a: string[]) => runGit(d, a);
  await g('init', '-q', '-b', 'main');
  await g('config', 'user.name', 'T');
  await g('config', 'user.email', 't@e.com');
  await g('config', 'commit.gpgsign', 'false');
  if (remotePath) await g('remote', 'add', 'origin', `http://${host}/${remotePath}.git`);
  writeFileSync(join(d, 'a.txt'), '1\n');
  await g('add', '.');
  await g('commit', '-q', '-m', 'init');
  await g('checkout', '-q', '-b', branch);
  if (published && remotePath) await g('update-ref', `refs/remotes/origin/${branch}`, 'HEAD');
  return d;
}
async function service(kind: ProviderKind | null, token?: string, now?: () => number): Promise<{ svc: HostingService; store: MemStore }> {
  const store = new MemStore();
  if (kind) store.kinds.set(host, kind);
  if (token) store.tokens.set(host, token);
  return { svc: new HostingService(store, fetch, now), store };
}
const ok = (r: BranchStatusResult) => {
  if (r.state !== 'ok') throw new Error(`esperava ok, veio ${JSON.stringify(r)}`);
  return r.status;
};

describe('sem integração: nada aparece e nenhum pedido sai', () => {
  it('sem remoto, host desconhecido, sem token e HEAD desanexado', async () => {
    expect(await (await service('github', 'tok-gh')).svc.branchStatus(await repo(null))).toEqual({ state: 'off', reason: 'noRemote' });
    const d = await repo('dono/repo');
    expect(await (await service(null, 'tok-gh')).svc.branchStatus(d)).toEqual({ state: 'off', reason: 'unknownHost' });
    expect(await (await service('github')).svc.branchStatus(d)).toEqual({ state: 'off', reason: 'noToken' });
    await runGit(d, ['checkout', '-q', '--detach']);
    expect(await (await service('github', 'tok-gh')).svc.branchStatus(d)).toEqual({ state: 'off', reason: 'detached' });
    expect(calls).toEqual([]);
  });
});

describe('GitHub', () => {
  it('sem PR: a CI do commit publicado; sem publicar, nem pergunta pela CI', async () => {
    const { svc } = await service('github', 'tok-gh');
    S.gh.runs = [{ name: 'build', status: 'completed', conclusion: 'success' }];
    const s = ok(await svc.branchStatus(await repo('dono/repo')));
    expect(s).toMatchObject({ kind: 'github', branch: 'feat/tela', published: true, pr: null, ci: { state: 'success' } });
    calls = [];
    const s2 = ok(await svc.branchStatus(await repo('dono/repo', 'feat/local', false)));
    expect(s2).toMatchObject({ published: false, pr: null, ci: { state: 'none', checks: [] } });
    expect(calls.map((c) => c.url.split('?')[0])).toEqual(['/api/v3/repos/dono/repo/pulls']);
  });

  it('os estados do selo: CI rodando, passou e aprovado, falhou e mudanças pedidas, conflito, mesclado', async () => {
    const { svc } = await service('github', 'tok-gh');
    const d = await repo('dono/repo');

    S.gh.pulls = [pull({ requested_reviewers: [{ login: 'bia' }] })];
    S.gh.runs = [{ name: 'build', status: 'in_progress', conclusion: null, started_at: new Date(Date.now() - 60_000).toISOString() }];
    S.gh.threads = [{ isResolved: false }, { isResolved: true }];
    let s = ok(await svc.branchStatus(d));
    expect(s.pr).toMatchObject({ number: 5, title: 'feat: nova tela', author: 'ana', state: 'open', targetBranch: 'main', review: 'none', conflict: false, unresolved: 1, reviewers: [{ login: 'bia', state: 'pending' }] });
    expect(s.ci.state).toBe('pending');
    expect(s.ci.checks[0]!.durationMs).toBeGreaterThanOrEqual(59_000);

    S.gh.pulls = [pull({ updated_at: '2026-12-04T11:00:00Z' })];
    S.gh.reviews = [{ user: { login: 'bia' }, state: 'APPROVED' }];
    S.gh.runs = [{ name: 'build', status: 'completed', conclusion: 'success', html_url: 'http://run/1' }];
    S.gh.threads = [];
    s = ok(await svc.branchStatus(d));
    expect([s.pr!.review, s.ci.state, s.pr!.unresolved]).toEqual(['approved', 'success', 0]);

    S.gh.reviews.push({ user: { login: 'caio' }, state: 'CHANGES_REQUESTED' });
    S.gh.runs = [{ name: 'build', status: 'completed', conclusion: 'failure' }];
    s = ok(await svc.branchStatus(d));
    expect([s.pr!.review, s.ci.state]).toEqual(['changes', 'failure']);

    S.gh.pulls = [pull({ mergeable: false, mergeable_state: 'dirty' })];
    expect(ok(await svc.branchStatus(d)).pr!.conflict).toBe(true);
    S.gh.pulls = [pull({ mergeable: null, mergeable_state: 'unknown' })];
    expect(ok(await svc.branchStatus(d)).pr!.conflict).toBeNull();

    // o PR antigo foi mesclado e há um novo aberto: vale o aberto
    S.gh.pulls = [pull({ number: 4, state: 'closed', merged_at: '2026-11-01T00:00:00Z' }), pull({ number: 7, head: { ref: 'feat/tela', sha: SHA2 } })];
    expect(ok(await svc.branchStatus(d)).pr).toMatchObject({ number: 7, sha: SHA2 });
    S.gh.pulls = [pull({ state: 'closed', merged_at: '2026-12-04T12:00:00Z' })];
    expect(ok(await svc.branchStatus(d)).pr).toMatchObject({ state: 'merged', conflict: false });
  });

  it('ETag: sem mudança, o provedor responde 304 em tudo e as conversas não são perguntadas de novo', async () => {
    const { svc } = await service('github', 'tok-gh');
    const d = await repo('dono/repo');
    S.gh.pulls = [pull()];
    S.gh.runs = [{ name: 'build', status: 'completed', conclusion: 'success' }];
    const first = ok(await svc.branchStatus(d));
    expect(calls.map((c) => c.status)).toEqual([200, 200, 200, 200, 200, 200]); // lista, PR, revisões, conversas, checks, status
    calls = [];
    const second = ok(await svc.branchStatus(d));
    expect(calls.map((c) => c.status)).toEqual([304, 304, 304, 304, 304]); // sem o GraphQL: o PR não mudou
    expect({ ...second, checkedAt: 0 }).toEqual({ ...first, checkedAt: 0 });
    // mudou a CI: só aquela resposta vem cheia
    calls = [];
    S.gh.runs = [{ name: 'build', status: 'completed', conclusion: 'failure' }];
    expect(ok(await svc.branchStatus(d)).ci.state).toBe('failure');
    expect(calls.filter((c) => c.status === 200).map((c) => c.url.split('?')[0])).toEqual([`/api/v3/repos/dono/repo/commits/${SHA}/check-runs`]);
  });

  it('limite excedido: diz até quando, não pergunta antes da hora e volta depois', async () => {
    let now = Date.parse('2026-12-04T14:00:00Z');
    const { svc } = await service('github', 'tok-gh', () => now);
    const d = await repo('dono/repo');
    const reset = Math.floor(now / 1000) + 32 * 60;
    S.limit = { status: 403, headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(reset) } };
    const r = await svc.branchStatus(d);
    expect(r).toMatchObject({ state: 'error', code: 'rateLimited', retryAt: reset * 1000 });
    expect(r.state === 'error' && r.message).toMatch(/pediu para esperar .* às \d\d:\d\d/);
    expect(calls).toHaveLength(1);
    S.limit = null;
    now += 10 * 60_000;
    expect(await svc.branchStatus(d)).toMatchObject({ code: 'rateLimited' });
    expect(calls).toHaveLength(1); // antes da hora: nenhum pedido
    now = reset * 1000 + 1;
    expect((await svc.branchStatus(d)).state).toBe('ok');
  });

  it('token inválido e sem rede viram texto, sem exceção', async () => {
    const { svc } = await service('github', 'tok-velho');
    const d = await repo('dono/repo');
    expect(await svc.branchStatus(d)).toMatchObject({ state: 'error', code: 'auth', message: 'Token inválido ou expirado.' });
    const store = new MemStore();
    store.kinds.set(host, 'github');
    store.tokens.set(host, 'tok-gh');
    const offline = new HostingService(store, (async () => {
      throw new Error('ECONNREFUSED');
    }) as unknown as typeof fetch);
    expect(await offline.branchStatus(d)).toMatchObject({ state: 'error', code: 'offline', message: `Sem conexão com ${host}.` });
  });
});

describe('GitLab', () => {
  const mr = (over: Record<string, unknown> = {}) => ({
    iid: 3,
    title: 'feat: relatório',
    author: { username: 'carla' },
    state: 'opened',
    source_branch: 'feat/tela',
    target_branch: 'main',
    sha: SHA,
    web_url: `http://${host}/grupo/proj/-/merge_requests/3`,
    created_at: '2026-12-01T10:00:00Z',
    updated_at: '2026-12-04T10:00:00Z',
    has_conflicts: false,
    detailed_merge_status: 'mergeable',
    head_pipeline: { id: 77, status: 'failed', web_url: 'http://pipe/77' },
    ...over,
  });

  it('MR com pipeline e jobs, revisores, aprovações, conversas abertas e conflito', async () => {
    const { svc } = await service('gitlab', 'tok-gl');
    const d = await repo('grupo/proj');
    S.gl.mrs = [mr()];
    S.gl.jobs = [{ name: 'test', stage: 'test', status: 'failed', duration: 42, web_url: 'http://job/1' }];
    S.gl.reviewers = [{ user: { username: 'davi' }, state: 'requested_changes' }];
    S.gl.approvals = { approved_by: [{ user: { username: 'eli' } }] };
    S.gl.discussions = [{ notes: [{ resolvable: true, resolved: false }] }];
    const s = ok(await svc.branchStatus(d));
    expect(s.pr).toMatchObject({ number: 3, state: 'open', review: 'changes', conflict: false, unresolved: 1 });
    expect(s.pr!.reviewers).toEqual([{ login: 'davi', state: 'changes' }, { login: 'eli', state: 'approved' }]);
    expect(s.ci).toEqual({ state: 'failure', checks: [{ name: 'test: test', state: 'failure', url: 'http://job/1', durationMs: 42_000 }] });

    S.gl.mrs = [mr({ has_conflicts: true, updated_at: '2026-12-04T11:00:00Z' })];
    expect(ok(await svc.branchStatus(d)).pr!.conflict).toBe(true);
  });

  it('sem MR: o último pipeline do branch; 429 com Retry-After', async () => {
    let now = Date.parse('2026-12-04T14:00:00Z');
    const { svc } = await service('gitlab', 'tok-gl', () => now);
    const d = await repo('grupo/proj');
    S.gl.pipelines = [{ id: 80, status: 'running', web_url: 'http://pipe/80' }];
    expect(ok(await svc.branchStatus(d))).toMatchObject({ pr: null, ci: { state: 'pending' } });
    S.limit = { status: 429, headers: { 'retry-after': '90' } };
    expect(await svc.branchStatus(d)).toMatchObject({ code: 'rateLimited', retryAt: now + 90_000 });
    S.limit = null;
    now += 91_000;
    expect((await svc.branchStatus(d)).state).toBe('ok');
  });
});

// ---------------------------------------------------------------------------------------------
// Agendador: conta as consultas com relógio falso
// ---------------------------------------------------------------------------------------------
describe('agendador das consultas', () => {
  beforeEach(() => vi.useFakeTimers({ now: 0 }));
  afterEach(() => vi.useRealTimers());
  const MIN = 60_000;

  function make(values: () => { v: number; hot?: boolean; retryAt?: number }) {
    let loads = 0;
    const seen: number[] = [];
    const p = new BranchPoller(
      async () => {
        loads++;
        return values();
      },
      (r) => seen.push(r.v),
      { same: (a, b) => a.v === b.v, hot: (r) => !!r.hot, retryAt: (r) => r.retryAt, now: () => Date.now() },
    );
    return { p, loads: () => loads, seen };
  }

  it('sem mudança, a espera dobra de 3 até 15 min; uma mudança volta para 3', async () => {
    let v = 1;
    const { p, loads } = make(() => ({ v }));
    await p.start();
    expect(loads()).toBe(1);
    await vi.advanceTimersByTimeAsync(3 * MIN);
    expect([loads(), p.delay]).toEqual([2, 6 * MIN]);
    await vi.advanceTimersByTimeAsync(6 * MIN);
    expect([loads(), p.delay]).toEqual([3, 12 * MIN]);
    await vi.advanceTimersByTimeAsync(12 * MIN);
    expect([loads(), p.delay]).toEqual([4, 15 * MIN]);
    await vi.advanceTimersByTimeAsync(15 * MIN);
    expect([loads(), p.delay]).toEqual([5, 15 * MIN]);
    v = 2;
    await vi.advanceTimersByTimeAsync(15 * MIN);
    expect([loads(), p.delay]).toEqual([6, 3 * MIN]);
    p.stop();
    await vi.advanceTimersByTimeAsync(60 * MIN);
    expect(loads()).toBe(6);
  });

  it('com a CI rodando, fica em 3 min', async () => {
    const { p, loads } = make(() => ({ v: 1, hot: true }));
    await p.start();
    await vi.advanceTimersByTimeAsync(9 * MIN);
    expect([loads(), p.delay]).toEqual([4, 3 * MIN]);
    p.stop();
  });

  it('em segundo plano não consulta; ao voltar, consulta se a hora passou, ou espera o resto', async () => {
    const { p, loads } = make(() => ({ v: 1 }));
    await p.start();
    p.setVisible(false);
    await vi.advanceTimersByTimeAsync(60 * MIN);
    expect(loads()).toBe(1);
    p.setVisible(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(loads()).toBe(2);
    // voltou antes da hora: espera só o que falta
    await vi.advanceTimersByTimeAsync(2 * MIN);
    p.setVisible(false);
    p.setVisible(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(loads()).toBe(2);
    await vi.advanceTimersByTimeAsync(4 * MIN); // a espera era 6 min
    expect(loads()).toBe(3);
    p.stop();
  });

  it('o provedor pediu para esperar: nem o "atualizar agora" passa antes da hora', async () => {
    let retryAt: number | undefined = 20 * MIN;
    const { p, loads } = make(() => ({ v: 1, retryAt }));
    await p.start();
    expect(p.dueAt).toBe(20 * MIN);
    await p.refresh();
    expect(loads()).toBe(1);
    retryAt = undefined;
    await vi.advanceTimersByTimeAsync(20 * MIN);
    expect(loads()).toBe(2);
    await p.refresh(); // sem pedido de espera: consulta já, e a espera volta para 3 min
    expect([loads(), p.delay]).toEqual([3, 3 * MIN]);
    p.stop();
  });

  it('uma consulta que falha tenta de novo depois, sem parar o agendador', async () => {
    let fail = true;
    let loads = 0;
    const p = new BranchPoller(
      async () => {
        loads++;
        if (fail) throw new Error('x');
        return 1;
      },
      () => undefined,
      { same: (a, b) => a === b },
    );
    await p.start();
    fail = false;
    await vi.advanceTimersByTimeAsync(3 * MIN);
    expect(loads).toBe(2);
    p.stop();
  });
});
