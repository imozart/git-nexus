// Avisos de PR e CI (#313): a regra pura de QUANDO avisar. Sem Vue nem Electron: testável.
// 1) `detectAlerts`: compara duas leituras do mesmo branch e diz o que mudou (CI falhou, CI passou, aprovado, mudanças pedidas, mesclado, fechado,
//    conversa nova). A primeira leitura e a troca de branch só servem de base: não avisam.
// 2) `alertAllowed`: as preferências (ligado, por tipo, por repositório e por grupo).
// 3) `suppressedBy`: o modo silencioso e "a pessoa já está vendo este repositório".
// 4) `AlertThrottle`: no máximo um aviso por minuto; o que chega nesse meio-tempo sai junto, num aviso só. Cada mudança avisa uma vez (chave).
import type { BranchStatus } from '@git-nexus/git-core/pure';
import type { MessageKey } from './i18n';

export type AlertKind = 'ciFailed' | 'ciPassed' | 'approved' | 'changes' | 'merged' | 'closed' | 'comment';
export const ALERT_KINDS: readonly AlertKind[] = ['ciFailed', 'ciPassed', 'approved', 'changes', 'merged', 'closed', 'comment'];

export interface CiAlert {
  kind: AlertKind;
  repoId: string;
  repoName: string;
  branch: string;
  provider: BranchStatus['kind'];
  /** Número do PR/MR, se houver. */
  pr?: number;
  /** A CI passou depois de ter falhado (o caso que mais interessa). */
  afterFailure?: boolean;
  /** Identifica a mudança: o mesmo aviso nunca sai duas vezes. */
  key: string;
}

/** O que mudou entre a leitura anterior e a atual do branch. */
export function detectAlerts(prev: BranchStatus | null, next: BranchStatus, repo: { id: string; name: string }): CiAlert[] {
  // primeira leitura, ou outro branch: é a base, não uma mudança
  if (!prev || prev.branch !== next.branch || prev.kind !== next.kind) return [];
  const base = { repoId: repo.id, repoName: repo.name, branch: next.branch, provider: next.kind };
  const out: CiAlert[] = [];
  const pr = next.pr;
  const was = prev.pr && pr && prev.pr.number === pr.number ? prev.pr : null;
  const at = (k: AlertKind, key: string, extra: Partial<CiAlert> = {}) => out.push({ ...base, kind: k, key: `${repo.id}|${next.branch}|${key}`, ...(pr ? { pr: pr.number } : {}), ...extra });

  // CI: avisa quando o estado muda para falhou ou passou; um commit novo que já chega falhando também avisa
  const sha = next.ciSha ?? '';
  const sameRun = (prev.ciSha ?? '') === sha;
  if (next.ci.state === 'failure' && (prev.ci.state !== 'failure' || !sameRun)) at('ciFailed', `ci|${sha}|failure`);
  if (next.ci.state === 'success' && (prev.ci.state === 'pending' || prev.ci.state === 'failure' || (!sameRun && prev.ci.state !== 'success'))) {
    at('ciPassed', `ci|${sha}|success`, { afterFailure: prev.ci.state === 'failure' });
  }

  if (pr && was) {
    if (pr.review === 'approved' && was.review !== 'approved') at('approved', `pr${pr.number}|approved|${pr.sha}`);
    if (pr.review === 'changes' && was.review !== 'changes') at('changes', `pr${pr.number}|changes|${pr.sha}`);
    if (was.state === 'open' && pr.state === 'merged') at('merged', `pr${pr.number}|merged`);
    if (was.state === 'open' && pr.state === 'closed') at('closed', `pr${pr.number}|closed`);
    if (pr.unresolved !== null && was.unresolved !== null && pr.unresolved > was.unresolved) at('comment', `pr${pr.number}|comment|${pr.unresolved}`);
  }
  return out;
}

export interface AlertPrefs {
  /** Chave geral: fica desligada até a pessoa ligar (e aceitar o aviso do sistema). */
  enabled: boolean;
  kinds: Record<AlertKind, boolean>;
  /** "CI passou" só quando antes tinha falhado (padrão): o resto é barulho. */
  passedOnlyAfterFailure: boolean;
  /** Exceções por repositório (id) e por grupo (id): `false` desliga, `true` liga mesmo com o grupo desligado. */
  repos: Record<string, boolean>;
  groups: Record<string, boolean>;
}

export const DEFAULT_ALERT_PREFS: AlertPrefs = {
  enabled: false,
  kinds: { ciFailed: true, ciPassed: true, approved: true, changes: true, merged: true, closed: true, comment: true },
  passedOnlyAfterFailure: true,
  repos: {},
  groups: {},
};

/** Lê as preferências guardadas, aceitando só o que tem o formato certo (o resto fica no padrão). */
export function parseAlertPrefs(raw: unknown): AlertPrefs {
  const p = { ...DEFAULT_ALERT_PREFS, kinds: { ...DEFAULT_ALERT_PREFS.kinds }, repos: {}, groups: {} } as AlertPrefs;
  if (!raw || typeof raw !== 'object') return p;
  const r = raw as Record<string, unknown>;
  if (typeof r.enabled === 'boolean') p.enabled = r.enabled;
  if (typeof r.passedOnlyAfterFailure === 'boolean') p.passedOnlyAfterFailure = r.passedOnlyAfterFailure;
  if (r.kinds && typeof r.kinds === 'object') for (const k of ALERT_KINDS) if (typeof (r.kinds as Record<string, unknown>)[k] === 'boolean') p.kinds[k] = (r.kinds as Record<string, boolean>)[k]!;
  const bools = (o: unknown): Record<string, boolean> =>
    o && typeof o === 'object' ? Object.fromEntries(Object.entries(o as Record<string, unknown>).filter((e): e is [string, boolean] => typeof e[1] === 'boolean' && e[0].length <= 200).slice(0, 2000)) : {};
  p.repos = bools(r.repos);
  p.groups = bools(r.groups);
  return p;
}

/** As preferências deixam este aviso sair? O repositório decide antes do grupo; qualquer grupo desligado desliga. */
export function alertAllowed(a: CiAlert, prefs: AlertPrefs, groupIds: readonly string[] = []): boolean {
  if (!prefs.enabled || !prefs.kinds[a.kind]) return false;
  if (a.kind === 'ciPassed' && prefs.passedOnlyAfterFailure && !a.afterFailure) return false;
  const repo = prefs.repos[a.repoId];
  if (repo !== undefined) return repo;
  return !groupIds.some((g) => prefs.groups[g] === false);
}

/** Este repositório recebe avisos? (para saber se vale consultar com a janela em segundo plano) */
export function repoAlertsOn(repoId: string, prefs: AlertPrefs, groupIds: readonly string[] = []): boolean {
  if (!prefs.enabled || !ALERT_KINDS.some((k) => prefs.kinds[k])) return false;
  const repo = prefs.repos[repoId];
  if (repo !== undefined) return repo;
  return !groupIds.some((g) => prefs.groups[g] === false);
}

/** Por que o aviso não vai para o sistema agora: modo silencioso, ou a pessoa já está vendo o repositório (a tela mostra a mudança). */
export function suppressedBy(a: CiAlert, ctx: { now: number; quietUntil: number | null; windowFocused: boolean; activeRepoId: string | null }): 'quiet' | 'seen' | null {
  if (ctx.quietUntil !== null && ctx.quietUntil > ctx.now) return 'quiet';
  if (ctx.windowFocused && ctx.activeRepoId === a.repoId) return 'seen';
  return null;
}

export type QuietChoice = '30m' | '2h' | 'tomorrow';
/** Até quando fica em silêncio: 30 min, 2 h, ou até as 8 h do dia seguinte. */
export function quietUntilFor(choice: QuietChoice, now: number): number {
  if (choice === '30m') return now + 30 * 60_000;
  if (choice === '2h') return now + 2 * 3_600_000;
  const d = new Date(now);
  d.setDate(d.getDate() + 1);
  d.setHours(8, 0, 0, 0);
  return d.getTime();
}

export interface ThrottleOptions {
  /** Espera mínima entre dois avisos do sistema (ms). Padrão: 1 min. */
  gap?: number;
  now?: () => number;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (t: unknown) => void;
}

/**
 * No máximo um aviso do sistema por minuto: o primeiro sai na hora; os que chegam antes do minuto passar esperam e saem juntos, num aviso só.
 * Uma mudança (a `key`) só entra uma vez, mesmo que duas leituras a vejam.
 */
export class AlertThrottle {
  private readonly seen = new Set<string>();
  private pending: CiAlert[] = [];
  private lastSent = -Infinity;
  private timer: unknown = null;
  private readonly gap: number;
  private readonly now: () => number;
  private readonly setTimer: (fn: () => void, ms: number) => unknown;
  private readonly clearTimer: (t: unknown) => void;

  constructor(
    private readonly send: (batch: CiAlert[]) => void,
    opts: ThrottleOptions = {},
  ) {
    this.gap = opts.gap ?? 60_000;
    this.now = opts.now ?? Date.now;
    this.setTimer = opts.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
    this.clearTimer = opts.clearTimer ?? ((t) => clearTimeout(t as ReturnType<typeof setTimeout>));
  }

  /** Já avisou desta mudança? (para não contar de novo no selo da aba) */
  has(key: string): boolean {
    return this.seen.has(key);
  }

  /** Marca a mudança como vista sem avisar (silenciada ou vista na tela): ela não volta a avisar depois. Devolve se era nova. */
  remember(key: string): boolean {
    if (this.seen.has(key)) return false;
    this.seen.add(key);
    if (this.seen.size > 1000) this.seen.delete(this.seen.values().next().value!);
    return true;
  }

  push(a: CiAlert): void {
    if (!this.remember(a.key)) return;
    this.pending.push(a);
    const wait = this.lastSent + this.gap - this.now();
    if (wait <= 0) return this.flush();
    if (this.timer === null) this.timer = this.setTimer(() => this.flush(), wait);
  }

  /** Descarta o que espera (modo silencioso ligado, avisos desligados). */
  drop(): void {
    this.pending = [];
    if (this.timer !== null) this.clearTimer(this.timer);
    this.timer = null;
  }

  private flush(): void {
    if (this.timer !== null) this.clearTimer(this.timer);
    this.timer = null;
    if (!this.pending.length) return;
    const batch = this.pending;
    this.pending = [];
    this.lastSent = this.now();
    this.send(batch);
  }
}

// ---------------------------------------------------------------------------------------------- o texto do aviso
/** Chave do título de cada tipo de aviso ("CI falhou: api"). */
export const ALERT_TITLE: Record<AlertKind, string> = {
  ciFailed: 'alert.ciFailed',
  ciPassed: 'alert.ciPassed',
  approved: 'alert.approved',
  changes: 'alert.changes',
  merged: 'alert.merged',
  closed: 'alert.closed',
  comment: 'alert.comment',
};

type Translate = (key: string, vars?: Record<string, string | number>) => string;

/** Nome curto e seguro para a notificação: sem caracteres de controle e no máximo 80 letras. */
const short = (s: string) => s.replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, 80);

/** "PR #42" ou "MR !12". */
const prText = (a: CiAlert, t: Translate) => (a.pr === undefined ? '' : t(a.provider === 'gitlab' ? 'prb.mr' : 'prb.pr', { n: a.pr }));

/**
 * O que a notificação diz. Um aviso: o tipo e o repositório no título, o branch e o PR no corpo. Vários: quantos são, e uma linha por aviso
 * (até 4). Nunca leva texto que veio do provedor (título do PR, comentário): só o repositório, o branch e o número. O clique abre o repositório
 * quando todos os avisos são do mesmo.
 */
export function alertNotice(batch: readonly CiAlert[], t: Translate): { title: string; body: string; action?: { repoId: string; target: 'prBadge' } } {
  const first = batch[0]!;
  const cr = first.provider === 'gitlab' ? 'MR' : 'PR';
  const sameRepo = batch.every((a) => a.repoId === first.repoId);
  const action = sameRepo ? { repoId: first.repoId, target: 'prBadge' as const } : undefined;
  if (batch.length === 1) {
    const pr = prText(first, t);
    return {
      title: t(ALERT_TITLE[first.kind], { repo: short(first.repoName), cr }),
      body: pr ? t('alert.bodyPr', { branch: short(first.branch), pr }) : t('alert.bodyBranch', { branch: short(first.branch) }),
      ...(action ? { action } : {}),
    };
  }
  const lines = batch.slice(0, 4).map((a) => `${t(ALERT_TITLE[a.kind], { repo: short(a.repoName), cr: a.provider === 'gitlab' ? 'MR' : 'PR' })} (${short(a.branch)})`);
  if (batch.length > 4) lines.push(t('alert.more', { n: batch.length - 4 }));
  return { title: t('alert.many', { n: batch.length }), body: lines.join('\n'), ...(action ? { action } : {}) };
}

// ---------------------------------------------------------------------------------------------- o ponto na aba
/** Cor do ponto na aba: vermelho pede ação, verde é boa notícia, azul é só novidade. */
export const ALERT_TONE: Record<AlertKind, 'danger' | 'success' | 'accent'> = {
  ciFailed: 'danger',
  changes: 'danger',
  comment: 'accent',
  approved: 'success',
  ciPassed: 'success',
  merged: 'success',
  closed: 'accent',
};

/** Do mais urgente para o menos urgente. */
const URGENCY: readonly AlertKind[] = ['ciFailed', 'changes', 'comment', 'approved', 'ciPassed', 'merged', 'closed'];

/** Com vários avisos não vistos, a aba mostra o mais urgente. */
export function worstAlert(kinds: readonly AlertKind[]): AlertKind | null {
  let best: AlertKind | null = null;
  for (const k of kinds) if (best === null || URGENCY.indexOf(k) < URGENCY.indexOf(best)) best = k;
  return best;
}

/** Chave do texto curto de cada aviso na aba ("CI falhou"). */
export const ALERT_TAB: Record<AlertKind, MessageKey> = {
  ciFailed: 'alert.tab.ciFailed',
  ciPassed: 'alert.tab.ciPassed',
  approved: 'alert.tab.approved',
  changes: 'alert.tab.changes',
  merged: 'alert.tab.merged',
  closed: 'alert.tab.closed',
  comment: 'alert.tab.comment',
};

/** Chave do nome de cada tipo de aviso nas Configurações. */
export const ALERT_SETTING: Record<AlertKind, MessageKey> = {
  ciFailed: 'settings.alerts.kind.ciFailed',
  ciPassed: 'settings.alerts.kind.ciPassed',
  approved: 'settings.alerts.kind.approved',
  changes: 'settings.alerts.kind.changes',
  merged: 'settings.alerts.kind.merged',
  closed: 'settings.alerts.kind.closed',
  comment: 'settings.alerts.kind.comment',
};

/** Lê a hora guardada do modo silencioso: só um número no futuro vale. */
export function parseQuietUntil(raw: string | null, now: number): number | null {
  const n = Number(raw);
  return raw && Number.isFinite(n) && n > now ? n : null;
}

// ---------------------------------------------------------------------------------------------- a central de avisos (#418)
/** Um aviso guardado na central: o que mudou, quando chegou e se a pessoa já viu. */
export interface AlertEntry extends CiAlert {
  at: number;
  seen: boolean;
}

/** Quantos avisos a central guarda, e por quanto tempo. */
export const ALERT_LOG_MAX = 200;
export const ALERT_LOG_DAYS = 30;

/** Lê a central guardada: só entradas no formato certo, dos últimos 30 dias, no máximo 200, da mais nova para a mais velha. */
export function parseAlertLog(raw: unknown, now: number): AlertEntry[] {
  if (!Array.isArray(raw)) return [];
  const oldest = now - ALERT_LOG_DAYS * 86_400_000;
  const str = (v: unknown, max = 300) => typeof v === 'string' && v.length <= max;
  const out: AlertEntry[] = [];
  const keys = new Set<string>();
  for (const e of raw.slice(0, ALERT_LOG_MAX * 2)) {
    if (!e || typeof e !== 'object') continue;
    const r = e as Record<string, unknown>;
    if (!ALERT_KINDS.includes(r.kind as AlertKind) || !str(r.repoId) || !str(r.repoName) || !str(r.branch) || !str(r.key, 600)) continue;
    if (r.provider !== 'github' && r.provider !== 'gitlab') continue;
    if (typeof r.at !== 'number' || !Number.isFinite(r.at) || r.at < oldest || typeof r.seen !== 'boolean' || keys.has(r.key as string)) continue;
    keys.add(r.key as string);
    out.push({
      kind: r.kind as AlertKind,
      repoId: r.repoId as string,
      repoName: r.repoName as string,
      branch: r.branch as string,
      provider: r.provider,
      key: r.key as string,
      at: r.at,
      seen: r.seen,
      ...(typeof r.pr === 'number' && Number.isInteger(r.pr) ? { pr: r.pr } : {}),
      ...(r.afterFailure === true ? { afterFailure: true } : {}),
    });
  }
  return out.sort((a, b) => b.at - a.at).slice(0, ALERT_LOG_MAX);
}

/** Põe o aviso no topo da central (a mesma mudança nunca entra duas vezes). */
export function logAlert(log: readonly AlertEntry[], a: CiAlert, at: number, seen: boolean): AlertEntry[] {
  if (log.some((e) => e.key === a.key)) return [...log];
  return [{ ...a, at, seen }, ...log].slice(0, ALERT_LOG_MAX);
}

/** Os avisos não vistos de cada repositório, na ordem em que chegaram (o ponto da aba e o número no ícone saem daqui). */
export function unseenByRepo(log: readonly AlertEntry[]): Record<string, AlertKind[]> {
  const out: Record<string, AlertKind[]> = {};
  for (const e of [...log].reverse()) if (!e.seen) (out[e.repoId] ??= []).push(e.kind);
  return out;
}

/** A central separada por dia: hoje, ontem e as datas de antes (o `day` é a meia-noite local daquele dia). */
export function alertDays(log: readonly AlertEntry[], now: number): Array<{ day: number; when: 'today' | 'yesterday' | 'date'; entries: AlertEntry[] }> {
  const midnight = (ms: number) => new Date(new Date(ms).toDateString()).getTime();
  const today = midnight(now);
  const yesterday = midnight(today - 1);
  const out: Array<{ day: number; when: 'today' | 'yesterday' | 'date'; entries: AlertEntry[] }> = [];
  for (const e of [...log].sort((a, b) => b.at - a.at)) {
    const day = midnight(e.at);
    let g = out[out.length - 1];
    if (!g || g.day !== day) out.push((g = { day, when: day === today ? 'today' : day === yesterday ? 'yesterday' : 'date', entries: [] }));
    g.entries.push(e);
  }
  return out;
}

/** O ícone e o tom de cada tipo de aviso na central. */
export const ALERT_ICON: Record<AlertKind, 'x' | 'success' | 'alert' | 'git-merge' | 'minus' | 'info'> = {
  ciFailed: 'x',
  ciPassed: 'success',
  approved: 'success',
  changes: 'alert',
  merged: 'git-merge',
  closed: 'minus',
  comment: 'info',
};

/** A linha de baixo do aviso: "Branch main · PR #39" (só o que o app sabe: nunca texto do provedor). */
export function alertDetail(a: CiAlert, t: Translate): string {
  const pr = prText(a, t);
  return pr ? t('alert.bodyPr', { branch: short(a.branch), pr }) : t('alert.bodyBranch', { branch: short(a.branch) });
}
