// Selo de PR/MR e CI do cabeçalho (#312): do resultado de `branchStatus` para o que a tela mostra. Puro (sem Vue): testável.
// Três níveis: sem PR, PR aberto e PR com problema (CI falhou, mudanças pedidas ou conflito). O texto sempre diz o estado em palavras;
// a cor e o ícone só reforçam.
import type { BranchStatus, BranchStatusResult, CiState, ReviewState } from '@git-nexus/git-core/pure';
import type { MessageKey } from './i18n';

export type BadgeLevel = 'none' | 'open' | 'problem' | 'closed' | 'error';
export type BadgeTone = 'neutral' | 'accent' | 'success' | 'warn' | 'danger';
export interface BadgePart {
  key: MessageKey;
  vars?: Record<string, string | number>;
}
export interface BadgeView {
  level: BadgeLevel;
  tone: BadgeTone;
  icon: 'check' | 'x' | 'history' | 'alert' | 'git-branch';
  /** O texto do selo, juntado por " · ". */
  parts: BadgePart[];
  /** O nome do botão para o leitor de tela, juntado por ", " ("Pull request 278, CI passou, aprovado"). */
  aria: BadgePart[];
}

export const CI_KEY: Record<CiState, MessageKey | null> = { success: 'prb.ci.success', failure: 'prb.ci.failure', pending: 'prb.ci.pending', none: null };
export const REVIEW_KEY: Record<ReviewState, MessageKey> = { approved: 'prb.rv.approved', changes: 'prb.rv.changes', commented: 'prb.rv.commented', pending: 'prb.rv.pending' };
export const ERROR_KEY: Record<string, MessageKey> = {
  offline: 'prb.err.offline',
  auth: 'prb.err.auth',
  forbidden: 'prb.err.forbidden',
  notFound: 'prb.err.notFound',
  rateLimited: 'prb.err.rateLimited',
  other: 'prb.err.other',
};

/** Hora local "14:32". */
export function hhmm(ms: number): string {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/** Duração curta: "45 s", "2 min 30 s", "1 h 5 min". */
export function shortDuration(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  if (m < 60) return s % 60 ? `${m} min ${s % 60} s` : `${m} min`;
  return m % 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${Math.floor(m / 60)} h`;
}

/** "PR #278" no GitHub e "MR !12" no GitLab (o jeito de cada um escrever o número). */
export function prLabel(kind: BranchStatus['kind'], n: number): BadgePart {
  return { key: kind === 'gitlab' ? 'prb.mr' : 'prb.pr', vars: { n } };
}

/** O que o selo mostra; `null` = nada (sem integração ou ainda sem resposta). */
export function badgeView(r: BranchStatusResult | null): BadgeView | null {
  if (!r || r.state === 'off') return null;
  if (r.state === 'error') {
    const part: BadgePart = { key: ERROR_KEY[r.code] ?? 'prb.err.other', vars: r.retryAt ? { time: hhmm(r.retryAt) } : {} };
    return { level: 'error', tone: 'warn', icon: 'alert', parts: [part], aria: [{ key: 'prb.aria.error' }, part] };
  }
  const s = r.status;
  const ci = CI_KEY[s.ci.state];
  const ciPart: BadgePart[] = ci ? [{ key: ci }] : [];
  if (!s.pr) {
    const parts: BadgePart[] = [{ key: s.kind === 'gitlab' ? 'prb.noMr' : 'prb.noPr' }, ...ciPart];
    return { level: 'none', tone: s.ci.state === 'failure' ? 'danger' : 'neutral', icon: s.ci.state === 'failure' ? 'x' : 'git-branch', parts, aria: parts };
  }
  const pr = s.pr;
  const ariaHead: BadgePart = { key: s.kind === 'gitlab' ? 'prb.aria.mr' : 'prb.aria.pr', vars: { n: pr.number } };
  if (pr.state !== 'open') {
    const st: BadgePart = { key: pr.state === 'merged' ? 'prb.merged' : 'prb.closed' };
    return { level: 'closed', tone: pr.state === 'merged' ? 'accent' : 'neutral', icon: pr.state === 'merged' ? 'check' : 'git-branch', parts: [prLabel(s.kind, pr.number), st], aria: [ariaHead, st] };
  }
  const extra: BadgePart[] = [];
  if (pr.draft) extra.push({ key: 'prb.draft' });
  if (pr.review !== 'none') extra.push({ key: REVIEW_KEY[pr.review] });
  if (pr.conflict) extra.push({ key: 'prb.conflict' });
  const problem = s.ci.state === 'failure' || pr.review === 'changes' || pr.conflict === true;
  const tone: BadgeTone = problem ? 'danger' : s.ci.state === 'pending' ? 'accent' : s.ci.state === 'success' && pr.review === 'approved' ? 'success' : 'neutral';
  const icon: BadgeView['icon'] = problem ? 'x' : s.ci.state === 'pending' ? 'history' : s.ci.state === 'success' ? 'check' : 'git-branch';
  return { level: problem ? 'problem' : 'open', tone, icon, parts: [prLabel(s.kind, pr.number), ...ciPart, ...extra], aria: [ariaHead, ...ciPart, ...extra] };
}

/** Dois resultados iguais para o agendador (ignora a hora da consulta e a duração dos checks que ainda rodam). */
export function sameStatus(a: BranchStatusResult, b: BranchStatusResult): boolean {
  const norm = (r: BranchStatusResult) =>
    JSON.stringify(r, (k, v) => (k === 'checkedAt' || k === 'durationMs' ? undefined : v));
  return norm(a) === norm(b);
}

/** Algo ainda está mudando (CI rodando, conflito sendo calculado): o agendador mantém a espera curta. */
export function isHot(r: BranchStatusResult): boolean {
  return r.state === 'ok' && (r.status.ci.state === 'pending' || r.status.pr?.conflict === null);
}
