// Serviço de integração com GitHub / GitLab. Roda no processo principal (onde o token fica guardado, criptografado)
// e é testável: o armazenamento de tokens e o `fetch` são injetados.
import {
  runGit,
  tm,
  type ChangeRequest,
  type ChangeRequestReview,
  type ChangeRequestState,
  type BranchPr,
  type BranchStatus,
  type BranchStatusCode,
  type BranchStatusResult,
  type ChangeRequestSuggestion,
  type CiStatus,
  type CreateChangeRequestInput,
  type CreatedChangeRequest,
  type HostingInfo,
  type InboxItem,
  type InboxRepoResult,
  type ProviderKind,
} from '@git-nexus/git-core';
import { groupCommits, parseCommit } from '../../../../scripts/lib/release-core.mjs';
import {
  apiBase,
  authHeaders,
  ciFromGithub,
  ciFromGitlab,
  ciFromGitlabJobs,
  detectKind,
  githubConflict,
  githubGraphqlUrl,
  githubReviewers,
  gitlabConflict,
  gitlabReviewers,
  gitlabUnresolved,
  listQuery,
  pickBranchPr,
  rateLimitUntil,
  reviewSummary,
  mapGithubPull,
  mapGitlabMr,
  parseRemote,
  suggestTitle,
  ticketsOf,
  webUrl,
  type ParsedRemote,
  type SuggestCommit,
} from '../shared/hosting';
import {
  githubExpiry,
  githubScopes,
  gitlabExpiry,
  parseServer,
  type AccountCheck,
  type AccountErrorCode,
  type AccountMeta,
  type ConnectAccountInput,
  type HostingAccount,
} from '../shared/hosting-accounts';

/** Onde ficam os tokens (por host) e a escolha de provedor dos hosts não reconhecidos. */
export interface TokenStore {
  getToken(host: string): Promise<string | undefined>;
  setToken(host: string, token: string): Promise<void>;
  removeToken(host: string): Promise<void>;
  getKind(host: string): Promise<ProviderKind | undefined>;
  setKind(host: string, kind: ProviderKind): Promise<void>;
  /** O armazenamento é criptografado pelo sistema (senão o token só vive na memória). */
  secure(): boolean;
  /** Os servidores com token (só os nomes). */
  hosts(): string[];
  /** O que se sabe da conta além do token: a conta, a validade, o último teste (#420). Nunca guarda o token. */
  getMeta(host: string): Promise<AccountMeta>;
  setMeta(host: string, meta: AccountMeta): Promise<void>;
}

interface Ctx {
  remoteName: string;
  remote: ParsedRemote;
  kind: ProviderKind | null;
}

const NO_PROMPT = { GIT_TERMINAL_PROMPT: '0', GIT_SSH_COMMAND: process.env.GIT_SSH_COMMAND ?? 'ssh -o BatchMode=yes' };
const BRANCH = /^[\w][\w./-]*$/;
const HEX = /^[0-9a-f]{7,40}$/i;
/** Quantos PRs/MRs abertos de cada repositório a caixa detalha (os mais recentes): o resto pediria muitas consultas. */
const INBOX_MAX = 30;

/** Erro de uma chamada ao provedor, com o motivo (para o texto certo na tela) e, no limite de pedidos, até quando esperar. */
export class HostingError extends Error {
  constructor(
    readonly code: BranchStatusCode,
    message: string,
    readonly retryAt?: number,
  ) {
    super(message);
  }
}

/** Quantas respostas guardadas (com o ETag) o serviço mantém. */
const CACHE_MAX = 300;

export class HostingService {
  /** Respostas guardadas por endereço, com o ETag: a próxima consulta manda `If-None-Match` e, se nada mudou, o provedor responde 304. */
  private readonly etags = new Map<string, { etag: string; body: unknown }>();
  /** Host que pediu para esperar, e até quando: antes disso, nenhum pedido sai para ele. */
  private readonly blockedUntil = new Map<string, number>();
  /** Conversas não resolvidas por PR/MR, guardadas junto da data da última atualização (só consulta de novo se o PR mudou). */
  private readonly unresolvedCache = new Map<string, { updatedAt: string; n: number | null }>();

  constructor(
    private readonly store: TokenStore,
    private readonly fetchImpl: typeof fetch = fetch,
    private readonly now: () => number = Date.now,
  ) {}

  // ---- descoberta do remoto -------------------------------------------------------------------
  private async ctx(repoPath: string): Promise<Ctx> {
    const names = (await runGit(repoPath, ['remote'], { check: false })).stdout.split('\n').map((x) => x.trim()).filter(Boolean);
    if (!names.length) throw new Error(tm('Este repositório não tem remoto configurado.', 'This repository has no remote configured.'));
    const remoteName = names.includes('origin') ? 'origin' : names[0]!;
    const url = (await runGit(repoPath, ['remote', 'get-url', remoteName])).stdout.trim();
    const remote = parseRemote(url);
    if (!remote) throw new Error(tm(`Não foi possível entender o endereço do remoto "${remoteName}".`, `Could not understand the address of the remote "${remoteName}".`));
    const kind = detectKind(remote.host, await this.store.getKind(remote.host));
    return { remoteName, remote, kind };
  }

  async hostingInfo(repoPath: string): Promise<HostingInfo> {
    const base: HostingInfo = { supported: false, needsKind: false, hasToken: false, secureStorage: this.store.secure(), currentBranch: '', defaultBranch: 'main', branches: [] };
    let c: Ctx;
    try {
      c = await this.ctx(repoPath);
    } catch (e) {
      return { ...base, reason: (e as Error).message };
    }
    const git = async (...a: string[]) => (await runGit(repoPath, a, { check: false })).stdout.trim();
    const currentBranch = await git('branch', '--show-current');
    const remoteBranches = (await git('branch', '-r', '--format=%(refname:short)')).split('\n').map((x) => x.trim()).filter((x) => x.startsWith(`${c.remoteName}/`) && !x.endsWith('/HEAD')).map((x) => x.slice(c.remoteName.length + 1));
    const headRef = await git('symbolic-ref', '--short', `refs/remotes/${c.remoteName}/HEAD`);
    const defaultBranch = headRef ? headRef.slice(c.remoteName.length + 1) : remoteBranches.includes('main') ? 'main' : remoteBranches.includes('master') ? 'master' : (remoteBranches[0] ?? 'main');
    const token = await this.store.getToken(c.remote.host);
    const hasToken = !!token;
    let login: string | undefined;
    if (token && c.kind) {
      // a conta do token, para os filtros "Meus" e "Para eu revisar" (guardada com ETag: repetir custa um 304)
      const u = await this.get<{ login?: string; username?: string }>({ ...c, kind: c.kind }, token, '/user').catch(() => null);
      login = u?.login ?? u?.username ?? undefined;
    }
    return {
      ...base,
      supported: c.kind !== null,
      reason: c.kind ? undefined : tm(`O host ${c.remote.host} não é reconhecido: informe se é GitHub ou GitLab.`, `The host ${c.remote.host} is not recognized: say whether it is GitHub or GitLab.`),
      needsKind: c.kind === null,
      kind: c.kind ?? undefined,
      host: c.remote.host,
      projectPath: c.remote.projectPath,
      webUrl: webUrl(c.remote),
      hasToken,
      ...(login ? { login } : {}),
      remote: c.remoteName,
      currentBranch,
      defaultBranch,
      branches: remoteBranches,
    };
  }

  // ---- token ----------------------------------------------------------------------------------
  /** Valida o token no provedor (GET /user) e só então o guarda. O token nunca é devolvido nem aparece em mensagens. */
  async saveToken(repoPath: string, token: string, kindArg?: ProviderKind): Promise<{ login: string }> {
    const t = token.trim();
    if (!t || /\s/.test(t)) throw new Error(tm('Informe o token (sem espaços).', 'Provide the token (no spaces).'));
    const c = await this.ctx(repoPath);
    const kind = kindArg ?? c.kind;
    if (!kind) throw new Error(tm('Informe se este host é GitHub ou GitLab.', 'Say whether this host is GitHub or GitLab.'));
    const meta = await this.probe(kind, c.remote, t);
    if (kindArg) await this.store.setKind(c.remote.host, kindArg);
    await this.store.setToken(c.remote.host, t);
    await this.store.setMeta(c.remote.host, { ...meta, scheme: c.remote.scheme === 'http' ? 'http' : 'https' });
    this.forget(c.remote.host);
    return { login: meta.login ?? '?' };
  }

  // ---- contas (Configurações › Contas e integrações, #420) -------------------------------------
  /**
   * Pergunta ao provedor quem é o dono do token (`/user`) e o que se sabe dele: validade e escopos (GitHub, pelos cabeçalhos; GitLab, por
   * `/personal_access_tokens/self`) e a versão de uma instância própria. Só o `/user` precisa dar certo: o resto é extra e falha calado.
   */
  private async probe(kind: ProviderKind, remote: ParsedRemote, token: string): Promise<AccountMeta> {
    let headers: Headers | undefined;
    const user = (await this.call(kind, remote, token, 'GET', '/user', undefined, { onHeaders: (h) => (headers = h) })) as { login?: string; username?: string };
    const meta: AccountMeta = { kind, login: user.login ?? user.username ?? undefined, checkedAt: this.now() };
    const name = remote.host.split(':')[0];
    if (kind === 'github') {
      const exp = githubExpiry(headers?.get('github-authentication-token-expiration') ?? null);
      meta.expiresAt = exp ?? null;
      meta.scopes = githubScopes(headers?.get('x-oauth-scopes') ?? null);
      if (name !== 'github.com') {
        const m = (await this.call(kind, remote, token, 'GET', '/meta').catch(() => null)) as { installed_version?: unknown } | null;
        if (typeof m?.installed_version === 'string') meta.version = m.installed_version;
      }
    } else {
      const self = (await this.call(kind, remote, token, 'GET', '/personal_access_tokens/self').catch(() => null)) as { expires_at?: unknown; scopes?: unknown } | null;
      if (self) {
        const exp = gitlabExpiry(self.expires_at);
        if (exp !== undefined) meta.expiresAt = exp;
        if (Array.isArray(self.scopes)) meta.scopes = self.scopes.filter((s): s is string => typeof s === 'string');
      }
      if (name !== 'gitlab.com') {
        const v = (await this.call(kind, remote, token, 'GET', '/version').catch(() => null)) as { version?: unknown } | null;
        if (typeof v?.version === 'string') meta.version = v.version.split('-')[0];
      }
    }
    return meta;
  }

  private remoteOf(host: string, meta: AccountMeta): ParsedRemote {
    return { scheme: meta.scheme === 'http' ? 'http' : 'https', host, projectPath: '' };
  }

  private async account(host: string): Promise<HostingAccount> {
    const meta = await this.store.getMeta(host);
    const kind = (await this.store.getKind(host)) ?? meta.kind ?? detectKind(host) ?? undefined;
    return { ...meta, ...(kind ? { kind } : {}), host, secure: this.store.secure() };
  }

  /** As contas conectadas (só o que se sabe delas, nunca o token), na ordem dos servidores. */
  async accounts(): Promise<HostingAccount[]> {
    return Promise.all(this.store.hosts().map((h) => this.account(h)));
  }

  /** "Conectar conta": valida o token no servidor digitado e, só se der certo, o guarda. Não precisa de repositório. */
  async connectAccount(input: ConnectAccountInput): Promise<HostingAccount> {
    const server = parseServer(String(input.server ?? ''));
    if (!server) throw new Error(tm('hosting.badServer'));
    const kind: ProviderKind = input.kind === 'gitlab' ? 'gitlab' : 'github';
    const t = String(input.token ?? '').trim();
    if (!t || /\s/.test(t)) throw new Error(tm('hosting.tokenRequired'));
    const remote: ParsedRemote = { scheme: server.scheme, host: server.host, projectPath: '' };
    const meta = await this.probe(kind, remote, t);
    await this.store.setKind(server.host, kind);
    await this.store.setToken(server.host, t);
    await this.store.setMeta(server.host, { ...meta, scheme: server.scheme });
    this.forget(server.host);
    return this.account(server.host);
  }

  /** "Testar": usa o token guardado. Falha vira resultado (com a mensagem), não exceção, e fica anotada na conta. */
  async testAccount(host: string): Promise<AccountCheck> {
    const h = String(host).toLowerCase();
    const token = await this.store.getToken(h);
    if (!token) throw new Error(tm('hosting.noAccount', { host: h }));
    const old = await this.store.getMeta(h);
    const kind = (await this.store.getKind(h)) ?? old.kind ?? detectKind(h);
    if (!kind) throw new Error(tm('hosting.kindRequired'));
    try {
      const meta = await this.probe(kind, this.remoteOf(h, old), token);
      await this.store.setMeta(h, { ...meta, scheme: old.scheme });
      return { account: await this.account(h), ok: true };
    } catch (e) {
      const code: AccountErrorCode = e instanceof HostingError && ['auth', 'forbidden', 'offline', 'rateLimited'].includes(e.code) ? (e.code as AccountErrorCode) : 'other';
      await this.store.setMeta(h, { ...old, checkedAt: this.now(), error: code });
      return { account: await this.account(h), ok: false, message: (e as Error).message };
    }
  }

  /** Desconecta: apaga o token e o que se sabia da conta. Os repositórios desse servidor deixam de ver PRs e CI até conectar de novo. */
  async disconnectAccount(host: string): Promise<void> {
    const h = String(host).toLowerCase();
    await this.store.removeToken(h);
    await this.store.setMeta(h, {});
    this.forget(h);
  }

  async removeToken(repoPath: string): Promise<void> {
    const host = (await this.ctx(repoPath)).remote.host;
    await this.store.removeToken(host);
    await this.store.setMeta(host, {});
    this.forget(host);
  }

  /** Conta nova ou removida: o que foi guardado para o host não vale mais. */
  private forget(host: string): void {
    this.blockedUntil.delete(host);
    for (const k of [...this.etags.keys(), ...this.unresolvedCache.keys()]) {
      if (k.startsWith(`${host} `)) {
        this.etags.delete(k);
        this.unresolvedCache.delete(k);
      }
    }
  }

  /** Só deixa abrir páginas do mesmo host do remoto (PR, MR, pipeline). */
  async isAllowedUrl(repoPath: string, url: string): Promise<boolean> {
    try {
      const c = await this.ctx(repoPath);
      const u = new URL(url);
      const sameHost = u.host.toLowerCase() === c.remote.host && (u.protocol === 'https:' || (u.protocol === 'http:' && c.remote.scheme === 'http'));
      return sameHost;
    } catch {
      return false;
    }
  }

  // ---- chamadas à API --------------------------------------------------------------------------
  /** `cache`: guarda a resposta com o ETag e manda `If-None-Match` na próxima vez (só GET). `url`: endereço completo, no lugar de `path`. */
  private async call(kind: ProviderKind, remote: ParsedRemote, token: string, method: string, path: string, body?: unknown, opts: { cache?: boolean; url?: string; onHeaders?: (h: Headers) => void } = {}): Promise<unknown> {
    const url = opts.url ?? apiBase(kind, remote.host, remote.scheme) + path;
    const key = `${remote.host} ${url}`;
    const cached = opts.cache && method === 'GET' ? this.etags.get(key) : undefined;
    const blocked = this.blockedUntil.get(remote.host);
    if (blocked !== undefined && blocked > this.now()) throw this.limited(remote.host, blocked);
    let res: Response;
    try {
      res = await this.fetchImpl(url, {
        method,
        headers: { ...authHeaders(kind, token), ...(body ? { 'Content-Type': 'application/json' } : {}), ...(cached ? { 'If-None-Match': cached.etag } : {}) },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(15_000),
      });
    } catch {
      throw new HostingError('offline', tm(`Sem conexão com ${remote.host}.`, `No connection to ${remote.host}.`));
    }
    if (res.status === 304 && cached) return cached.body;
    if (res.ok) {
      opts.onHeaders?.(res.headers);
      const data = res.status === 204 ? null : await res.json();
      const etag = res.headers.get('etag');
      if (opts.cache && etag) {
        this.etags.delete(key);
        this.etags.set(key, { etag, body: data });
        if (this.etags.size > CACHE_MAX) this.etags.delete(this.etags.keys().next().value!);
      }
      return data;
    }
    let detail = '';
    try {
      const j = (await res.json()) as { message?: string | string[]; error?: string; errors?: Array<{ message?: string }> };
      detail = [typeof j.message === 'string' ? j.message : Array.isArray(j.message) ? j.message.join('; ') : '', j.error ?? '', ...(j.errors ?? []).map((e) => e.message ?? '')].filter(Boolean).join(' · ');
    } catch {
      /* corpo sem JSON */
    }
    const until = rateLimitUntil(res.status, (n) => res.headers.get(n), detail, this.now());
    if (until !== undefined) {
      this.blockedUntil.set(remote.host, until);
      throw this.limited(remote.host, until);
    }
    if (res.status === 401) throw new HostingError('auth', tm('Token inválido ou expirado.', 'Invalid or expired token.'));
    if (res.status === 403) throw new HostingError('forbidden', tm(`Sem permissão (${detail || '403'}). Confira os escopos do token.`, `No permission (${detail || '403'}). Check the token scopes.`));
    if (res.status === 404) throw new HostingError('notFound', tm('Repositório não encontrado ou sem acesso: confira o token e as permissões.', 'Repository not found or no access: check the token and permissions.'));
    throw new HostingError('other', `${remote.host} respondeu ${res.status}${detail ? `: ${detail}` : ''}.`);
  }

  private limited(host: string, until: number): HostingError {
    const d = new Date(until);
    const time = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    return new HostingError('rateLimited', tm('hosting.rateLimited', { host, time }), until);
  }

  private async authed(repoPath: string): Promise<{ c: Ctx & { kind: ProviderKind }; token: string }> {
    const c = await this.ctx(repoPath);
    if (!c.kind) throw new Error(tm('Informe se este host é GitHub ou GitLab.', 'Say whether this host is GitHub or GitLab.'));
    const token = await this.store.getToken(c.remote.host);
    if (!token) throw new Error(tm('Conecte uma conta (token) para ver pull requests e o CI.', 'Connect an account (token) to see pull requests and CI.'));
    return { c: { ...c, kind: c.kind }, token };
  }

  private project(c: Ctx & { kind: ProviderKind }): string {
    return c.kind === 'github' ? `/repos/${c.remote.projectPath}` : `/projects/${encodeURIComponent(c.remote.projectPath)}`;
  }

  async listChangeRequests(repoPath: string, state: ChangeRequestState): Promise<ChangeRequest[]> {
    const { c, token } = await this.authed(repoPath);
    const path = c.kind === 'github' ? `${this.project(c)}/pulls?${listQuery('github', state)}` : `${this.project(c)}/merge_requests?${listQuery('gitlab', state)}`;
    const raw = (await this.call(c.kind, c.remote, token, 'GET', path)) as unknown[];
    const list = c.kind === 'github' ? (raw as Parameters<typeof mapGithubPull>[0][]).map(mapGithubPull) : (raw as Parameters<typeof mapGitlabMr>[0][]).map(mapGitlabMr);
    return list.filter((x) => x.state === state); // GitHub devolve mergeados junto com fechados; garante só o estado pedido
  }

  async getCiStatus(repoPath: string, sha: string): Promise<CiStatus> {
    if (!HEX.test(sha)) throw new Error(tm('Commit inválido.', 'Invalid commit.'));
    const { c, token } = await this.authed(repoPath);
    if (c.kind === 'github') {
      const runs = (await this.call('github', c.remote, token, 'GET', `${this.project(c)}/commits/${sha}/check-runs?per_page=100`).catch(() => ({ check_runs: [] }))) as { check_runs?: Parameters<typeof ciFromGithub>[0] };
      const st = (await this.call('github', c.remote, token, 'GET', `${this.project(c)}/commits/${sha}/status`).catch(() => ({ statuses: [] }))) as { statuses?: Parameters<typeof ciFromGithub>[1] };
      return ciFromGithub(runs.check_runs ?? [], st.statuses ?? []);
    }
    const pipes = (await this.call('gitlab', c.remote, token, 'GET', `${this.project(c)}/pipelines?sha=${sha}&per_page=1`)) as Parameters<typeof ciFromGitlab>[0];
    return ciFromGitlab(pipes);
  }

  /** As revisões de um PR/MR da lista e o conflito com a base (#416). As respostas ficam guardadas com ETag. */
  async getChangeRequestReview(repoPath: string, n: number): Promise<ChangeRequestReview> {
    if (!Number.isInteger(n) || n <= 0) throw new Error(tm('hosting.badNumber'));
    const { c, token } = await this.authed(repoPath);
    if (c.kind === 'github') {
      type Pull = Parameters<typeof githubConflict>[0] & { requested_reviewers?: Array<{ login?: string }> };
      const p = await this.get<Pull>(c, token, `${this.project(c)}/pulls/${n}`);
      const reviews = await this.get<Parameters<typeof githubReviewers>[0]>(c, token, `${this.project(c)}/pulls/${n}/reviews?per_page=100`, []);
      const reviewers = githubReviewers(Array.isArray(reviews) ? reviews : [], p.requested_reviewers ?? []);
      return { reviewers, review: reviewSummary(reviewers), conflict: githubConflict(p) };
    }
    const m = await this.get<Parameters<typeof gitlabConflict>[0]>(c, token, `${this.project(c)}/merge_requests/${n}`);
    const approvals = await this.get<{ approved_by?: Parameters<typeof gitlabReviewers>[1] }>(c, token, `${this.project(c)}/merge_requests/${n}/approvals`, {});
    const raw = await this.get<Parameters<typeof gitlabReviewers>[0]>(c, token, `${this.project(c)}/merge_requests/${n}/reviewers`, []);
    const reviewers = gitlabReviewers(Array.isArray(raw) ? raw : [], approvals.approved_by ?? []);
    return { reviewers, review: reviewSummary(reviewers), conflict: gitlabConflict(m) };
  }

  // ---- PR/MR e CI do branch atual (#312) --------------------------------------------------------
  /** Sem integração (sem remoto, host desconhecido, sem token, HEAD desanexado): `off`, sem nenhum pedido. Erros voltam como resultado. */
  async branchStatus(repoPath: string, branchArg?: string): Promise<BranchStatusResult> {
    let c: Ctx;
    try {
      c = await this.ctx(repoPath);
    } catch {
      return { state: 'off', reason: 'noRemote' };
    }
    if (!c.kind) return { state: 'off', reason: 'unknownHost' };
    const token = await this.store.getToken(c.remote.host);
    if (!token) return { state: 'off', reason: 'noToken' };
    const branch = branchArg ?? (await runGit(repoPath, ['branch', '--show-current'], { check: false })).stdout.trim();
    if (!branch) return { state: 'off', reason: 'detached' };
    if (!BRANCH.test(branch)) return { state: 'error', code: 'other', message: tm('hosting.badBranch', { branch }) };
    const ref = await runGit(repoPath, ['rev-parse', '--verify', '-q', `refs/remotes/${c.remoteName}/${branch}`], { check: false });
    const remoteSha = ref.code === 0 ? ref.stdout.trim() : '';
    const k = { ...c, kind: c.kind };
    try {
      const status = c.kind === 'github' ? await this.githubBranch(k, token, branch, remoteSha) : await this.gitlabBranch(k, token, branch, remoteSha);
      return { state: 'ok', status };
    } catch (e) {
      if (e instanceof HostingError) return { state: 'error', code: e.code, message: e.message, ...(e.retryAt ? { retryAt: e.retryAt } : {}) };
      return { state: 'error', code: 'other', message: (e as Error).message };
    }
  }

  /** GET guardado com ETag. `soft`: sem permissão ou sem o recurso, devolve `fallback` (o resto do selo ainda aparece). */
  private async get<T>(c: Ctx & { kind: ProviderKind }, token: string, path: string, fallback?: T): Promise<T> {
    try {
      return (await this.call(c.kind, c.remote, token, 'GET', path, undefined, { cache: true })) as T;
    } catch (e) {
      if (fallback !== undefined && e instanceof HostingError && (e.code === 'forbidden' || e.code === 'notFound')) return fallback;
      throw e;
    }
  }

  private status(c: Ctx & { kind: ProviderKind }, branch: string, remoteSha: string, pr: BranchPr | null, ci: CiStatus): BranchStatus {
    const ciSha = pr?.sha || remoteSha;
    return { kind: c.kind, branch, published: !!remoteSha || !!pr, pr, ci, ...(ciSha ? { ciSha } : {}), checkedAt: this.now() };
  }

  private async githubCi(c: Ctx & { kind: ProviderKind }, token: string, sha: string): Promise<CiStatus> {
    if (!HEX.test(sha)) return { state: 'none', checks: [] };
    const runs = await this.get<{ check_runs?: Parameters<typeof ciFromGithub>[0] }>(c, token, `${this.project(c)}/commits/${sha}/check-runs?per_page=100`, {});
    const st = await this.get<{ statuses?: Parameters<typeof ciFromGithub>[1] }>(c, token, `${this.project(c)}/commits/${sha}/status`, {});
    return ciFromGithub(runs.check_runs ?? [], st.statuses ?? [], this.now());
  }

  private async githubBranch(c: Ctx & { kind: ProviderKind }, token: string, branch: string, remoteSha: string): Promise<BranchStatus> {
    type Pull = Parameters<typeof mapGithubPull>[0] & { mergeable?: boolean | null; mergeable_state?: string; requested_reviewers?: Array<{ login?: string }> };
    const owner = c.remote.projectPath.split('/')[0]!;
    const list = await this.get<Pull[]>(c, token, `${this.project(c)}/pulls?head=${encodeURIComponent(`${owner}:${branch}`)}&state=all&sort=updated&direction=desc&per_page=10`);
    const found = pickBranchPr(Array.isArray(list) ? list : [], (p) => p.state === 'open');
    if (!found) return this.status(c, branch, remoteSha, null, await this.githubCi(c, token, remoteSha));
    const p = await this.get<Pull>(c, token, `${this.project(c)}/pulls/${found.number}`);
    const reviews = await this.get<Parameters<typeof githubReviewers>[0]>(c, token, `${this.project(c)}/pulls/${p.number}/reviews?per_page=100`, []);
    const reviewers = githubReviewers(reviews, p.requested_reviewers ?? []);
    const base = mapGithubPull(p);
    const pr: BranchPr = {
      number: base.number,
      title: base.title,
      author: base.author,
      url: base.url,
      state: base.state,
      draft: base.draft,
      targetBranch: base.targetBranch,
      sha: base.sha,
      reviewers,
      review: reviewSummary(reviewers),
      conflict: githubConflict(p),
      unresolved: await this.githubUnresolved(c, token, p.number, base.updatedAt),
    };
    return this.status(c, branch, remoteSha, pr, await this.githubCi(c, token, base.sha));
  }

  /** Conversas de revisão abertas, pelo GraphQL (só leitura, o mesmo token). Só pergunta de novo quando o PR mudou; sem resposta, `null`. */
  private async githubUnresolved(c: Ctx & { kind: ProviderKind }, token: string, n: number, updatedAt: string): Promise<number | null> {
    const key = `${c.remote.host} ${c.remote.projectPath}#${n}`;
    const hit = this.unresolvedCache.get(key);
    if (hit && hit.updatedAt === updatedAt) return hit.n;
    const [owner, ...rest] = c.remote.projectPath.split('/');
    const query = 'query($o:String!,$r:String!,$n:Int!){repository(owner:$o,name:$r){pullRequest(number:$n){reviewThreads(first:100){nodes{isResolved}}}}}';
    let result: number | null = null;
    try {
      const r = (await this.call('github', c.remote, token, 'POST', '', { query, variables: { o: owner, r: rest.join('/'), n } }, { url: githubGraphqlUrl(c.remote.host, c.remote.scheme) })) as {
        data?: { repository?: { pullRequest?: { reviewThreads?: { nodes?: Array<{ isResolved?: boolean }> } } } };
      };
      const nodes = r.data?.repository?.pullRequest?.reviewThreads?.nodes;
      result = Array.isArray(nodes) ? nodes.filter((x) => x && !x.isResolved).length : null;
    } catch (e) {
      if (e instanceof HostingError && (e.code === 'rateLimited' || e.code === 'offline' || e.code === 'auth')) throw e;
    }
    this.unresolvedCache.set(key, { updatedAt, n: result });
    return result;
  }

  private async gitlabCi(c: Ctx & { kind: ProviderKind }, token: string, pipeline: { id: number; status: string; web_url?: string } | null | undefined): Promise<CiStatus> {
    if (!pipeline) return { state: 'none', checks: [] };
    const jobs = await this.get<Parameters<typeof ciFromGitlabJobs>[1]>(c, token, `${this.project(c)}/pipelines/${pipeline.id}/jobs?per_page=100`, []);
    return ciFromGitlabJobs(pipeline, Array.isArray(jobs) ? jobs : []);
  }

  private async gitlabBranch(c: Ctx & { kind: ProviderKind }, token: string, branch: string, remoteSha: string): Promise<BranchStatus> {
    type Pipe = { id: number; status: string; web_url?: string };
    type Mr = Parameters<typeof mapGitlabMr>[0] & { has_conflicts?: boolean; detailed_merge_status?: string; merge_status?: string; head_pipeline?: Pipe | null };
    const list = await this.get<Mr[]>(c, token, `${this.project(c)}/merge_requests?source_branch=${encodeURIComponent(branch)}&state=all&order_by=updated_at&sort=desc&per_page=10`);
    const found = pickBranchPr(Array.isArray(list) ? list : [], (m) => m.state === 'opened');
    if (!found) {
      const pipes = remoteSha ? await this.get<Pipe[]>(c, token, `${this.project(c)}/pipelines?ref=${encodeURIComponent(branch)}&per_page=1`, []) : [];
      return this.status(c, branch, remoteSha, null, await this.gitlabCi(c, token, pipes[0]));
    }
    const m = await this.get<Mr>(c, token, `${this.project(c)}/merge_requests/${found.iid}`);
    const approvals = await this.get<{ approved_by?: Parameters<typeof gitlabReviewers>[1] }>(c, token, `${this.project(c)}/merge_requests/${m.iid}/approvals`, {});
    const reviewersRaw = await this.get<Parameters<typeof gitlabReviewers>[0]>(c, token, `${this.project(c)}/merge_requests/${m.iid}/reviewers`, []);
    const reviewers = gitlabReviewers(Array.isArray(reviewersRaw) ? reviewersRaw : [], approvals.approved_by ?? []);
    const base = mapGitlabMr(m);
    let pipeline = m.head_pipeline ?? null;
    if (!pipeline && HEX.test(base.sha)) pipeline = (await this.get<Pipe[]>(c, token, `${this.project(c)}/pipelines?sha=${base.sha}&per_page=1`, []))[0] ?? null;
    const pr: BranchPr = {
      number: base.number,
      title: base.title,
      author: base.author,
      url: base.url,
      state: base.state,
      draft: base.draft,
      targetBranch: base.targetBranch,
      sha: base.sha,
      reviewers,
      review: reviewSummary(reviewers),
      conflict: gitlabConflict(m),
      unresolved: await this.gitlabUnresolvedCount(c, token, m.iid, base.updatedAt),
    };
    return this.status(c, branch, remoteSha, pr, await this.gitlabCi(c, token, pipeline));
  }

  private async gitlabUnresolvedCount(c: Ctx & { kind: ProviderKind }, token: string, iid: number, updatedAt: string): Promise<number | null> {
    const key = `${c.remote.host} ${c.remote.projectPath}!${iid}`;
    const hit = this.unresolvedCache.get(key);
    if (hit && hit.updatedAt === updatedAt) return hit.n;
    const d = await this.get<Parameters<typeof gitlabUnresolved>[0] | null>(c, token, `${this.project(c)}/merge_requests/${iid}/discussions?per_page=100`, null);
    const n = Array.isArray(d) ? gitlabUnresolved(d) : null;
    this.unresolvedCache.set(key, { updatedAt, n });
    return n;
  }

  // ---- caixa de pull requests (#417) -----------------------------------------------------------
  /**
   * Os PRs/MRs abertos do repositório, cada um com o CI, as revisões e o conflito. Tudo pelo `get` guardado com ETag (repetir custa um 304) e
   * respeitando o pedido de espera do provedor. Sem integração: `off`, sem nenhum pedido. Erros voltam como resultado (a caixa mostra os outros).
   */
  async prInbox(repoPath: string): Promise<InboxRepoResult> {
    let c: Ctx;
    try {
      c = await this.ctx(repoPath);
    } catch {
      return { state: 'off', reason: 'noRemote' };
    }
    if (!c.kind) return { state: 'off', reason: 'unknownHost', host: c.remote.host };
    const token = await this.store.getToken(c.remote.host);
    if (!token) return { state: 'off', reason: 'noToken', host: c.remote.host };
    const k = { ...c, kind: c.kind };
    try {
      const u = await this.get<{ login?: string; username?: string }>(k, token, '/user').catch((e) => {
        if (e instanceof HostingError && (e.code === 'rateLimited' || e.code === 'offline' || e.code === 'auth')) throw e;
        return null;
      });
      const login = u?.login ?? u?.username ?? undefined;
      const items = k.kind === 'github' ? await this.githubInbox(k, token) : await this.gitlabInbox(k, token);
      return { state: 'ok', kind: k.kind, host: c.remote.host, projectPath: c.remote.projectPath, webUrl: webUrl(c.remote), ...(login ? { login } : {}), items };
    } catch (e) {
      if (e instanceof HostingError) return { state: 'error', code: e.code, message: e.message, host: c.remote.host, ...(e.retryAt ? { retryAt: e.retryAt } : {}) };
      return { state: 'error', code: 'other', message: (e as Error).message, host: c.remote.host };
    }
  }

  /** Detalha os itens 3 por vez (como a lista de PRs da ferramenta), na ordem da lista. */
  private async each<A, B>(list: A[], fn: (x: A) => Promise<B>): Promise<B[]> {
    const out: B[] = new Array(list.length);
    let i = 0;
    await Promise.all(
      Array.from({ length: Math.min(3, list.length) }, async () => {
        for (let j = i++; j < list.length; j = i++) out[j] = await fn(list[j]!);
      }),
    );
    return out;
  }

  private async githubInbox(c: Ctx & { kind: ProviderKind }, token: string): Promise<InboxItem[]> {
    type Pull = Parameters<typeof mapGithubPull>[0] & Parameters<typeof githubConflict>[0];
    const list = await this.get<Pull[]>(c, token, `${this.project(c)}/pulls?${listQuery('github', 'open')}`);
    const open = (Array.isArray(list) ? list : []).filter((x) => x.state === 'open').slice(0, INBOX_MAX);
    return this.each(open, async (raw) => {
      const base = mapGithubPull(raw);
      const p = await this.get<Pull>(c, token, `${this.project(c)}/pulls/${base.number}`);
      const reviews = await this.get<Parameters<typeof githubReviewers>[0]>(c, token, `${this.project(c)}/pulls/${base.number}/reviews?per_page=100`, []);
      const reviewers = githubReviewers(Array.isArray(reviews) ? reviews : [], p.requested_reviewers ?? []);
      const ci = await this.githubCi(c, token, base.sha);
      return { ...base, ci: ci.state, reviewers, review: reviewSummary(reviewers), conflict: githubConflict(p) };
    });
  }

  private async gitlabInbox(c: Ctx & { kind: ProviderKind }, token: string): Promise<InboxItem[]> {
    type Pipe = { id: number; status: string; web_url?: string };
    type Mr = Parameters<typeof mapGitlabMr>[0] & Parameters<typeof gitlabConflict>[0] & { head_pipeline?: Pipe | null };
    const list = await this.get<Mr[]>(c, token, `${this.project(c)}/merge_requests?${listQuery('gitlab', 'open')}`);
    const open = (Array.isArray(list) ? list : []).filter((x) => x.state === 'opened').slice(0, INBOX_MAX);
    return this.each(open, async (raw) => {
      const base = mapGitlabMr(raw);
      const m = await this.get<Mr>(c, token, `${this.project(c)}/merge_requests/${base.number}`);
      const approvals = await this.get<{ approved_by?: Parameters<typeof gitlabReviewers>[1] }>(c, token, `${this.project(c)}/merge_requests/${base.number}/approvals`, {});
      const rv = await this.get<Parameters<typeof gitlabReviewers>[0]>(c, token, `${this.project(c)}/merge_requests/${base.number}/reviewers`, []);
      const reviewers = gitlabReviewers(Array.isArray(rv) ? rv : [], approvals.approved_by ?? []);
      return { ...base, ci: ciFromGitlab(m.head_pipeline ? [m.head_pipeline] : []).state, reviewers, review: reviewSummary(reviewers), conflict: gitlabConflict(m) };
    });
  }

  // ---- criar PR/MR ------------------------------------------------------------------------------
  /** Título e descrição montados dos Conventional Commits que a branch tem a mais que a base. */
  async suggestChangeRequest(repoPath: string, baseBranch: string, headBranch?: string): Promise<ChangeRequestSuggestion> {
    if (!BRANCH.test(baseBranch) || (headBranch !== undefined && !BRANCH.test(headBranch))) throw new Error(tm('Nome de branch inválido.', 'Invalid branch name.'));
    const c = await this.ctx(repoPath);
    // a origem é a branch atual, ou a pedida (o alvo de uma comparação), que precisa ser uma branch LOCAL: é ela que vai para o servidor
    const head = headBranch ?? (await runGit(repoPath, ['branch', '--show-current'])).stdout.trim();
    if (!head) throw new Error(tm('HEAD desanexado: troque para uma branch.', 'Detached HEAD: switch to a branch.'));
    if (headBranch !== undefined && (await runGit(repoPath, ['rev-parse', '--verify', '-q', `refs/heads/${headBranch}`], { check: false })).code !== 0) {
      throw new Error(tm('hosting.noLocalBranch', { branch: headBranch }));
    }
    const hasRemoteBase = (await runGit(repoPath, ['rev-parse', '--verify', '-q', `refs/remotes/${c.remoteName}/${baseBranch}`], { check: false })).code === 0;
    const range = `${hasRemoteBase ? `${c.remoteName}/${baseBranch}` : baseBranch}..refs/heads/${head}`;
    const log = await runGit(repoPath, ['log', '--no-merges', '--format=%H%x1f%an%x1f%s%x1f%b%x1e', range], { check: false });
    const parsed = log.stdout
      .split('\x1e')
      .map((x) => x.replace(/^\n+/, ''))
      .filter(Boolean)
      .map((rec) => {
        const [hash = '', author = '', subject = '', body = ''] = rec.split('\x1f');
        return { ...parseCommit({ hash, author, subject, body }), subject };
      })
      .reverse(); // mais antigo primeiro
    const commits: SuggestCommit[] = parsed;
    const tickets = ticketsOf(commits);
    // linhas enxutas (sem hash nem autor: o PR já mostra os commits)
    const sections = groupCommits(parsed.slice().reverse())
      .map((g) => [`## ${g.title}`, '', ...g.items.map((c) => `- ${c.scope ? `**${c.scope}:** ` : ''}${c.title}${c.pr ? ` (#${c.pr})` : ''}${c.ticket ? ` · \`${c.ticket}\`` : ''}`)].join('\n'))
      .join('\n\n');
    const body = [tm('## Resumo', '## Summary'), '', parsed.length ? tm(`Esta branch (\`${head}\`) reúne ${parsed.length} commit(s) sobre \`${baseBranch}\`.`, `This branch (\`${head}\`) gathers ${parsed.length} commit(s) over \`${baseBranch}\`.`) : tm('Sem commits novos em relação à base.', 'No new commits compared to the base.'), '', sections, ...(tickets.length ? ['', `Refs: ${tickets.join(', ')}`] : [])].join('\n').trim() + '\n';
    const headPublished = (await runGit(repoPath, ['rev-parse', '--verify', '-q', `refs/remotes/${c.remoteName}/${head}`], { check: false })).code === 0;
    return {
      title: suggestTitle(commits, head),
      body,
      head,
      base: baseBranch,
      commits: parsed.map((p) => ({ short: p.short, subject: p.subject })),
      headPublished,
    };
  }

  async createChangeRequest(repoPath: string, input: CreateChangeRequestInput): Promise<CreatedChangeRequest> {
    const title = input.title.trim();
    if (!title) throw new Error(tm('Informe o título.', 'Provide the title.'));
    if (!BRANCH.test(input.head) || !BRANCH.test(input.base)) throw new Error(tm('Nome de branch inválido.', 'Invalid branch name.'));
    if (input.head === input.base) throw new Error(tm('A branch de origem e a de destino são a mesma.', 'The source and target branches are the same.'));
    const { c, token } = await this.authed(repoPath);
    let pushed = false;
    if (input.push) {
      const r = await runGit(repoPath, ['push', '-u', c.remoteName, input.head], { check: false, env: NO_PROMPT });
      if (r.code !== 0) throw new Error(tm('Não foi possível enviar a branch: ', 'Could not push the branch: ') + (r.stderr || r.stdout).trim().split('\n').slice(-2).join(' '));
      pushed = true;
    }
    if (c.kind === 'github') {
      const r = (await this.call('github', c.remote, token, 'POST', `${this.project(c)}/pulls`, { title, body: input.body, head: input.head, base: input.base, draft: !!input.draft })) as { html_url: string; number: number };
      return { url: r.html_url, number: r.number, pushed };
    }
    const r = (await this.call('gitlab', c.remote, token, 'POST', `${this.project(c)}/merge_requests`, {
      source_branch: input.head,
      target_branch: input.base,
      title: input.draft && !/^draft:/i.test(title) ? `Draft: ${title}` : title,
      description: input.body,
    })) as { web_url: string; iid: number };
    return { url: r.web_url, number: r.iid, pushed };
  }
}
