// Lógica PURA da integração com GitHub / GitLab (inclusive instâncias próprias): reconhecer o remoto,
// montar endereços da API e converter as respostas. Sem rede e sem Electron: testável em Node.
import type { BranchPr, ChangeRequest, ChangeRequestState, CiCheck, CiState, CiStatus, PrReviewer, ProviderKind, ReviewState } from '@git-nexus/git-core/pure';

export interface ParsedRemote {
  scheme: 'https' | 'http' | 'ssh';
  /** Host usado para guardar o token e escolher o provedor (inclui a porta só em http/https com porta explícita). */
  host: string;
  /** `dono/repo` (GitHub) ou `grupo/subgrupo/projeto` (GitLab). */
  projectPath: string;
}

/**
 * Entende as formas de endereço de remoto do git:
 *   https://github.com/dono/repo.git · git@github.com:dono/repo.git · ssh://git@gitlab.empresa.com:2222/grupo/sub/projeto.git
 * Credenciais embutidas na URL são descartadas (nunca são guardadas nem exibidas).
 */
export function parseRemote(raw: string): ParsedRemote | null {
  const url = raw.trim();
  const clean = (p: string) => p.replace(/^\/+/, '').replace(/\/+$/, '').replace(/\.git$/i, '');
  const done = (scheme: ParsedRemote['scheme'], host: string, path: string): ParsedRemote | null => {
    const projectPath = clean(path);
    return host && projectPath.split('/').filter(Boolean).length >= 2 ? { scheme, host: host.toLowerCase(), projectPath } : null;
  };
  // forma "scp": usuario@host:caminho (sem "://")
  const scp = /^(?:[^@/\s]+@)?([^:/\s]+):(?!\/\/)(.+)$/.exec(url);
  if (scp && !/^[a-z][a-z0-9+.-]*:\/\//i.test(url) && !/^[a-z]:[\\/]/i.test(url)) return done('ssh', scp[1]!, scp[2]!);
  try {
    const u = new URL(url);
    if (u.protocol === 'https:' || u.protocol === 'http:') return done(u.protocol === 'http:' ? 'http' : 'https', u.port ? `${u.hostname}:${u.port}` : u.hostname, u.pathname);
    if (u.protocol === 'ssh:' || u.protocol === 'git+ssh:') return done('ssh', u.hostname, u.pathname);
  } catch {
    /* não é URL */
  }
  return null;
}

/** Provedor pelo nome do host; `override` vem da escolha do usuário para instâncias próprias. `null` = não reconhecido. */
export function detectKind(host: string, override?: ProviderKind): ProviderKind | null {
  if (override) return override;
  const h = host.toLowerCase().split(':')[0]!;
  if (h === 'github.com') return 'github';
  if (/(^|[.-])gitlab([.-]|$)/.test(h)) return 'gitlab';
  return null;
}

/** Endereço base da API. Instâncias próprias usam o mesmo esquema do remoto (http só se o remoto for http). */
export function apiBase(kind: ProviderKind, host: string, scheme: ParsedRemote['scheme']): string {
  const web = scheme === 'http' ? 'http' : 'https';
  if (kind === 'github') return host === 'github.com' ? 'https://api.github.com' : `${web}://${host}/api/v3`;
  return `${web}://${host}/api/v4`;
}

export function webUrl(r: ParsedRemote): string {
  return `${r.scheme === 'http' ? 'http' : 'https'}://${r.host}/${r.projectPath}`;
}

export function authHeaders(kind: ProviderKind, token: string): Record<string, string> {
  return kind === 'github'
    ? { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'GitNexus' }
    : { 'PRIVATE-TOKEN': token, Accept: 'application/json', 'User-Agent': 'GitNexus' };
}

// ---------------------------------------------------------------------------- PRs / MRs
interface GhPull {
  number: number;
  title: string;
  user?: { login?: string } | null;
  state: string;
  merged_at?: string | null;
  draft?: boolean;
  head: { ref: string; sha: string };
  base: { ref: string };
  requested_reviewers?: Array<{ login?: string }> | null;
  html_url: string;
  created_at: string;
  updated_at: string;
}
interface GlMr {
  iid: number;
  title: string;
  author?: { username?: string } | null;
  state: string;
  draft?: boolean;
  work_in_progress?: boolean;
  source_branch: string;
  target_branch: string;
  sha?: string;
  web_url: string;
  reviewers?: Array<{ username?: string }> | null;
  created_at: string;
  updated_at: string;
}

export function mapGithubPull(p: GhPull): ChangeRequest {
  const state: ChangeRequestState = p.merged_at ? 'merged' : p.state === 'open' ? 'open' : 'closed';
  const requested = (p.requested_reviewers ?? []).map((r) => r.login).filter((x): x is string => !!x);
  return { number: p.number, title: p.title, author: p.user?.login ?? '?', state, draft: !!p.draft, sourceBranch: p.head.ref, targetBranch: p.base.ref, sha: p.head.sha, url: p.html_url, createdAt: p.created_at, updatedAt: p.updated_at, ...(requested.length ? { requested } : {}) };
}

export function mapGitlabMr(m: GlMr): ChangeRequest {
  const state: ChangeRequestState = m.state === 'merged' ? 'merged' : m.state === 'opened' ? 'open' : 'closed';
  const requested = (m.reviewers ?? []).map((r) => r.username).filter((x): x is string => !!x);
  return { number: m.iid, title: m.title, author: m.author?.username ?? '?', state, draft: !!(m.draft ?? m.work_in_progress), sourceBranch: m.source_branch, targetBranch: m.target_branch, sha: m.sha ?? '', url: m.web_url, createdAt: m.created_at, updatedAt: m.updated_at, ...(requested.length ? { requested } : {}) };
}

/** Parâmetro de estado da listagem (GitHub não tem "merged": vem em `closed` e é filtrado depois). */
export function listQuery(kind: ProviderKind, state: ChangeRequestState): string {
  if (kind === 'github') return `state=${state === 'open' ? 'open' : 'closed'}&sort=updated&direction=desc&per_page=50`;
  return `state=${state === 'open' ? 'opened' : state}&order_by=updated_at&sort=desc&per_page=50`;
}

// ---------------------------------------------------------------------------- CI
interface GhCheckRun { name: string; status: string; conclusion: string | null; html_url?: string; started_at?: string | null; completed_at?: string | null }
interface GhStatus { context: string; state: string; target_url?: string | null }

function ghRunState(r: GhCheckRun): CiState {
  if (r.status !== 'completed') return 'pending';
  if (['success', 'neutral', 'skipped'].includes(r.conclusion ?? '')) return 'success';
  return 'failure'; // failure, timed_out, cancelled, action_required, stale…
}
const ghStatusState = (s: string): CiState => (s === 'success' ? 'success' : s === 'pending' ? 'pending' : 'failure');

/** Resume os resultados: qualquer falha → failure; senão qualquer pendente → pending; senão success; sem nada → none. */
export function summarize(checks: CiCheck[]): CiState {
  if (!checks.length) return 'none';
  if (checks.some((c) => c.state === 'failure')) return 'failure';
  if (checks.some((c) => c.state === 'pending')) return 'pending';
  return 'success';
}

/** Duração entre duas datas ISO; sem o fim, até `now` (o check ainda roda). */
function span(start: string | null | undefined, end: string | null | undefined, now: number): number | undefined {
  const a = start ? Date.parse(start) : NaN;
  if (Number.isNaN(a)) return undefined;
  const b = end ? Date.parse(end) : now;
  return Number.isNaN(b) || b < a ? undefined : b - a;
}

export function ciFromGithub(runs: GhCheckRun[], statuses: GhStatus[], now = Date.now()): CiStatus {
  const checks: CiCheck[] = [
    ...runs.map((r) => {
      const durationMs = span(r.started_at, r.completed_at, now);
      return { name: r.name, state: ghRunState(r), url: r.html_url, ...(durationMs === undefined ? {} : { durationMs }) };
    }),
    ...statuses.map((s) => ({ name: s.context, state: ghStatusState(s.state), url: s.target_url ?? undefined })),
  ];
  return { state: summarize(checks), checks };
}

export function ciFromGitlab(pipelines: Array<{ id: number; status: string; web_url?: string }>): CiStatus {
  const p = pipelines[0];
  if (!p) return { state: 'none', checks: [] };
  const s = p.status;
  const state: CiState = s === 'success' ? 'success' : ['failed'].includes(s) ? 'failure' : ['canceled', 'cancelled', 'skipped'].includes(s) ? 'none' : 'pending';
  return { state, checks: [{ name: `Pipeline #${p.id} (${s})`, state, url: p.web_url }] };
}

const glState = (s: string): CiState => (s === 'success' ? 'success' : s === 'failed' ? 'failure' : ['canceled', 'cancelled', 'skipped'].includes(s) ? 'none' : 'pending');

/** Pipeline do GitLab com os jobs como checks (nome, estado, duração e link). O estado geral é o do pipeline. */
export function ciFromGitlabJobs(
  pipeline: { id: number; status: string; web_url?: string } | null | undefined,
  jobs: Array<{ name: string; stage?: string; status: string; web_url?: string; duration?: number | null; allow_failure?: boolean }>,
): CiStatus {
  if (!pipeline) return { state: 'none', checks: [] };
  const checks: CiCheck[] = jobs.length
    ? jobs.map((j) => ({
        name: j.stage ? `${j.stage}: ${j.name}` : j.name,
        // um job que pode falhar não derruba o pipeline: conta como passou
        state: j.status === 'failed' && j.allow_failure ? 'success' : glState(j.status),
        url: j.web_url,
        ...(typeof j.duration === 'number' && j.duration >= 0 ? { durationMs: Math.round(j.duration * 1000) } : {}),
      }))
    : [{ name: `Pipeline #${pipeline.id} (${pipeline.status})`, state: glState(pipeline.status), url: pipeline.web_url }];
  return { state: glState(pipeline.status), checks };
}

// ---------------------------------------------------------------------------- PR/MR do branch atual (#312)
/** O PR/MR do branch: o aberto, se houver; senão o mais recente (a lista vem ordenada pela última atualização). */
export function pickBranchPr<T>(list: T[], isOpen: (x: T) => boolean): T | null {
  return list.find(isOpen) ?? list[0] ?? null;
}

/**
 * Revisores do GitHub. Vale a última revisão que decide (aprovar, pedir mudanças, ou a dispensa dela); um comentário só conta se a pessoa
 * ainda não decidiu. Quem foi chamado de novo (está em `requested_reviewers`) volta a "ainda não revisou".
 */
export function githubReviewers(reviews: Array<{ user?: { login?: string } | null; state: string }>, requested: Array<{ login?: string }> = []): PrReviewer[] {
  const by = new Map<string, ReviewState>();
  for (const r of reviews) {
    const login = r.user?.login;
    if (!login) continue;
    if (r.state === 'APPROVED') by.set(login, 'approved');
    else if (r.state === 'CHANGES_REQUESTED') by.set(login, 'changes');
    else if (r.state === 'DISMISSED') by.set(login, 'commented');
    else if (r.state === 'COMMENTED' && !by.has(login)) by.set(login, 'commented');
  }
  for (const r of requested) if (r.login) by.set(r.login, 'pending');
  return [...by].map(([login, state]) => ({ login, state }));
}

/** Revisores do GitLab (`/reviewers`), mais quem aprovou (`/approvals`) sem estar na lista. */
export function gitlabReviewers(reviewers: Array<{ user?: { username?: string } | null; state?: string }>, approvedBy: Array<{ user?: { username?: string } | null }> = []): PrReviewer[] {
  const by = new Map<string, ReviewState>();
  const map: Record<string, ReviewState> = { approved: 'approved', requested_changes: 'changes', reviewed: 'commented', review_started: 'pending', unreviewed: 'pending', unapproved: 'pending' };
  for (const r of reviewers) if (r.user?.username) by.set(r.user.username, map[r.state ?? ''] ?? 'pending');
  for (const a of approvedBy) if (a.user?.username && by.get(a.user.username) !== 'changes') by.set(a.user.username, 'approved');
  return [...by].map(([login, state]) => ({ login, state }));
}

/** Mudanças pedidas pesam mais que uma aprovação. */
export function reviewSummary(reviewers: PrReviewer[]): BranchPr['review'] {
  if (reviewers.some((r) => r.state === 'changes')) return 'changes';
  return reviewers.some((r) => r.state === 'approved') ? 'approved' : 'none';
}

/** Conflito com a base no GitHub: `mergeable` nulo quer dizer que o GitHub ainda está calculando. */
export function githubConflict(p: { state: string; mergeable?: boolean | null; mergeable_state?: string }): boolean | null {
  if (p.state !== 'open') return false;
  if (p.mergeable_state === 'dirty') return true;
  return p.mergeable === null || p.mergeable === undefined ? null : !p.mergeable;
}

export function gitlabConflict(m: { state: string; has_conflicts?: boolean; detailed_merge_status?: string; merge_status?: string }): boolean | null {
  if (m.state !== 'opened') return false;
  if (m.has_conflicts) return true;
  const s = m.detailed_merge_status ?? m.merge_status ?? '';
  return ['checking', 'unchecked', 'preparing', 'cannot_be_merged_recheck'].includes(s) ? null : false;
}

/** Conversas que pedem resolução e ainda não foram resolvidas (GitLab). */
export function gitlabUnresolved(discussions: Array<{ notes?: Array<{ resolvable?: boolean; resolved?: boolean }> }>): number {
  return discussions.filter((d) => {
    const notes = (d.notes ?? []).filter((n) => n.resolvable);
    return notes.length > 0 && notes.some((n) => !n.resolved);
  }).length;
}

/** Endereço do GraphQL do GitHub (só ele diz quais conversas de revisão estão resolvidas). */
export function githubGraphqlUrl(host: string, scheme: ParsedRemote['scheme']): string {
  return host === 'github.com' ? 'https://api.github.com/graphql' : `${scheme === 'http' ? 'http' : 'https'}://${host}/api/graphql`;
}

/**
 * Até quando esperar, se a resposta for "limite de pedidos excedido"; `undefined` se não for.
 * GitHub: 429, ou 403 com `x-ratelimit-remaining: 0` ou com "rate limit" na mensagem; GitLab: 429. A hora vem de `Retry-After` (segundos),
 * de `x-ratelimit-reset` (GitHub) ou de `ratelimit-reset` (GitLab), as duas em segundos desde 1970; sem nenhuma, um minuto.
 */
export function rateLimitUntil(status: number, header: (name: string) => string | null, detail: string, now: number): number | undefined {
  const limited = status === 429 || (status === 403 && (header('x-ratelimit-remaining') === '0' || header('retry-after') !== null || /rate limit/i.test(detail)));
  if (!limited) return undefined;
  const retry = Number(header('retry-after'));
  if (header('retry-after') !== null && Number.isFinite(retry) && retry >= 0) return now + retry * 1000;
  const reset = Number(header('x-ratelimit-reset') ?? header('ratelimit-reset'));
  if (Number.isFinite(reset) && reset * 1000 > now) return reset * 1000;
  return now + 60_000;
}

// ---------------------------------------------------------------------------- título e descrição do PR/MR
export interface SuggestCommit {
  type: string;
  scope: string;
  title: string;
  breaking: boolean;
  ticket: string | null;
  subject: string;
}

const TYPE_PRIORITY = ['feat', 'fix', 'perf', 'refactor', 'docs', 'build', 'ci', 'test', 'style', 'chore'];

/** Título sugerido: o assunto do commit (se for um só) ou "tipo: nome da branch em palavras". */
export function suggestTitle(commits: SuggestCommit[], branch: string): string {
  if (commits.length === 1) return commits[0]!.subject;
  const type = commits.some((c) => c.breaking)
    ? 'feat'
    : TYPE_PRIORITY.find((t) => commits.some((c) => c.type === t)) ?? 'chore';
  const words = branch
    .replace(/^(?:feat|feature|fix|bugfix|hotfix|docs|refactor|perf|test|build|ci|chore)\//i, '')
    .replace(/[A-Za-z]+-\d+[-_]?/g, '')
    .replace(/[-_/]+/g, ' ')
    .trim();
  const ticket = commits.map((c) => c.ticket).find(Boolean);
  const head = words || (commits[0]?.title ?? 'alterações');
  return `${type}: ${head}${ticket ? ` (${ticket})` : ''}`.slice(0, 120);
}

export function ticketsOf(commits: SuggestCommit[]): string[] {
  return [...new Set(commits.map((c) => c.ticket).filter((t): t is string => !!t))];
}
