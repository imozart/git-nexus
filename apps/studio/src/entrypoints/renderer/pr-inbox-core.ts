// Caixa de pull requests (#417), a parte pura: junta os PRs/MRs abertos de vários repositórios, separa em "Para eu revisar", "Meus" e
// "Do time", conta e filtra (provedor, CI falhou, com conflito) e decide os selos de CI e de revisão. Sem Vue nem IPC, para testar.
import type { CiState, InboxItem, InboxRepoResult, ProviderKind } from '@git-nexus/git-core/pure';
import type { MessageKey } from './i18n';

export type InboxGroup = 'review' | 'mine' | 'team';
export const INBOX_GROUPS: readonly InboxGroup[] = ['review', 'mine', 'team'];

/** Um PR/MR na caixa: o item do provedor e de onde ele veio. */
export interface InboxRow extends InboxItem {
  /** Único na caixa: host, projeto e número (dois clones do mesmo projeto não repetem o PR). */
  key: string;
  repoId: string;
  repoName: string;
  host: string;
  kind: ProviderKind;
  projectPath: string;
  group: InboxGroup;
}

export interface InboxSource {
  repo: { id: string; name: string };
  result: InboxRepoResult;
}

/** O nome curto do projeto ("api-pagamentos" de "empresa/api-pagamentos"). */
export const projectName = (projectPath: string): string => projectPath.split('/').filter(Boolean).pop() ?? projectPath;

/**
 * Onde o PR entra: "Para eu revisar" se a minha revisão foi pedida e ainda não dei (e não é meu); "Meus" se eu abri; o resto é "Do time".
 * Sem conta conhecida (o provedor não disse quem sou), tudo é do time.
 */
export function groupOf(it: Pick<InboxItem, 'author' | 'reviewers' | 'requested'>, login: string | undefined): InboxGroup {
  if (!login) return 'team';
  const me = login.toLowerCase();
  if (it.author.toLowerCase() === me) return 'mine';
  const mine = it.reviewers.find((r) => r.login.toLowerCase() === me);
  if (mine ? mine.state === 'pending' : !!it.requested?.some((x) => x.toLowerCase() === me)) return 'review';
  return 'team';
}

/** Junta os resultados dos repositórios, sem repetir PR (o mesmo projeto aberto em duas pastas), do mais recente para o mais antigo. */
export function mergeInbox(sources: readonly InboxSource[]): InboxRow[] {
  const seen = new Map<string, InboxRow>();
  for (const { repo, result } of sources) {
    if (result.state !== 'ok') continue;
    for (const it of result.items) {
      const key = `${result.host} ${result.projectPath.toLowerCase()} ${it.number}`;
      if (seen.has(key)) continue;
      seen.set(key, { ...it, key, repoId: repo.id, repoName: projectName(result.projectPath), host: result.host, kind: result.kind, projectPath: result.projectPath, group: groupOf(it, result.login) });
    }
  }
  return [...seen.values()].sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt) || a.key.localeCompare(b.key));
}

export interface InboxFilter {
  group: 'all' | InboxGroup;
  /** Só um provedor (o host), ou todos. */
  host: string | null;
  ciFailed: boolean;
  conflict: boolean;
  /** Mostrar rascunhos ("Exibir"). */
  drafts: boolean;
}
export const DEFAULT_FILTER: InboxFilter = { group: 'all', host: null, ciFailed: false, conflict: false, drafts: true };

export function applyFilter(rows: readonly InboxRow[], f: InboxFilter): InboxRow[] {
  return rows.filter((r) => (f.group === 'all' || r.group === f.group) && (!f.host || r.host === f.host) && (!f.ciFailed || r.ci === 'failure') && (!f.conflict || r.conflict === true) && (f.drafts || !r.draft));
}

export interface InboxCounts {
  all: number;
  review: number;
  mine: number;
  team: number;
  hosts: Array<{ host: string; kind: ProviderKind; n: number }>;
  ciFailed: number;
  conflict: number;
}

/** Os números da lateral: de toda a caixa (sem os filtros), para a pessoa saber o que há antes de filtrar. */
export function inboxCounts(rows: readonly InboxRow[]): InboxCounts {
  const hosts = new Map<string, { host: string; kind: ProviderKind; n: number }>();
  for (const r of rows) {
    const h = hosts.get(r.host) ?? { host: r.host, kind: r.kind, n: 0 };
    h.n++;
    hosts.set(r.host, h);
  }
  return {
    all: rows.length,
    review: rows.filter((r) => r.group === 'review').length,
    mine: rows.filter((r) => r.group === 'mine').length,
    team: rows.filter((r) => r.group === 'team').length,
    hosts: [...hosts.values()].sort((a, b) => b.n - a.n || a.host.localeCompare(b.host)),
    ciFailed: rows.filter((r) => r.ci === 'failure').length,
    conflict: rows.filter((r) => r.conflict === true).length,
  };
}

export interface InboxBadge {
  key: MessageKey;
  vars?: Record<string, number>;
  tone: 'neutral' | 'accent' | 'success' | 'warn' | 'danger';
}

/** O selo do CI ("CI passou", "CI falhou", "CI rodando", "sem CI"), com os textos do selo do cabeçalho. */
export const CI_BADGE: Record<CiState, InboxBadge> = {
  success: { key: 'prb.ci.success', tone: 'success' },
  failure: { key: 'prb.ci.failure', tone: 'danger' },
  pending: { key: 'prb.ci.pending', tone: 'accent' },
  none: { key: 'prb.ci.none', tone: 'neutral' },
};

/** O selo da revisão: rascunho, "sua revisão", mudanças pedidas, aprovado, "1 de 2 revisões" ou nada. */
export function reviewBadge(r: Pick<InboxRow, 'draft' | 'group' | 'review' | 'reviewers'>): InboxBadge | null {
  if (r.draft) return { key: 'hp.draft', tone: 'neutral' };
  if (r.group === 'review') return { key: 'prx.yourReview', tone: 'warn' };
  if (r.review === 'changes') return { key: 'prb.rv.changes', tone: 'danger' };
  const done = r.reviewers.filter((x) => x.state === 'approved').length;
  if (r.review === 'approved' && done === r.reviewers.length) return { key: 'prb.rv.approved', tone: 'success' };
  return r.reviewers.length ? { key: 'hp.rvOf', vars: { n: done, total: r.reviewers.length }, tone: 'neutral' } : null;
}

/** Duas leituras iguais? (o agendador dobra a espera quando nada muda) */
export function sameInbox(a: readonly InboxSource[], b: readonly InboxSource[]): boolean {
  return signature(a) === signature(b);
}
function signature(s: readonly InboxSource[]): string {
  return JSON.stringify(s.map(({ repo, result }) => [repo.id, result.state === 'ok' ? result.items.map((i) => [i.number, i.updatedAt, i.ci, i.review, i.conflict, i.reviewers.map((r) => r.state)]) : result.state]));
}

/** Algum CI rodando: a caixa continua consultando no intervalo menor. */
export const inboxHot = (s: readonly InboxSource[]): boolean => s.some(({ result }) => result.state === 'ok' && result.items.some((i) => i.ci === 'pending'));

/** O provedor pediu para esperar: a hora mais tarde entre os repositórios (antes dela a caixa não consulta de novo). */
export function inboxRetryAt(s: readonly InboxSource[]): number | undefined {
  const at = s.flatMap(({ result }) => (result.state === 'error' && result.retryAt ? [result.retryAt] : []));
  return at.length ? Math.max(...at) : undefined;
}

/** Por que a caixa não tem de onde ler: os hosts sem conta conectada (com um repositório de exemplo para conectar) e os não reconhecidos. */
export interface InboxSetup {
  connected: number;
  noToken: Array<{ host: string; repoId: string; repos: number }>;
  unknownHost: Array<{ host: string; repoId: string }>;
  noRemote: number;
  errors: Array<{ host: string; message: string; repoName: string }>;
}
export function inboxSetup(sources: readonly InboxSource[]): InboxSetup {
  const out: InboxSetup = { connected: 0, noToken: [], unknownHost: [], noRemote: 0, errors: [] };
  for (const { repo, result } of sources) {
    if (result.state === 'ok') out.connected++;
    else if (result.state === 'error') {
      if (!out.errors.some((e) => e.host === result.host && e.message === result.message)) out.errors.push({ host: result.host, message: result.message, repoName: repo.name });
    } else if (result.reason === 'noRemote') out.noRemote++;
    else if (result.reason === 'noToken') {
      const h = out.noToken.find((x) => x.host === result.host);
      if (h) h.repos++;
      else out.noToken.push({ host: result.host ?? '', repoId: repo.id, repos: 1 });
    } else if (!out.unknownHost.some((x) => x.host === result.host)) out.unknownHost.push({ host: result.host ?? '', repoId: repo.id });
  }
  return out;
}
