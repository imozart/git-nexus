// Limpar branches mergeadas (#297): as regras, sem Git. O que é candidato, o que nunca pode ser apagado, os comandos para restaurar e o relatório.
import { tm } from './messages.js';

/** Por que a branch pode ser apagada. */
export type CleanupReason = 'merged' | 'equivalent' | 'gone';
/** Por que ela NUNCA aparece para apagar (nem com "selecionar tudo"). */
export type CleanupBlock = 'current' | 'base' | 'protected' | 'worktree' | 'remoteDefault';

export interface CleanupCandidate {
  kind: 'local' | 'remote';
  /** Sem o remoto: `feat/login`. */
  name: string;
  /** Só nas remotas. */
  remote?: string;
  sha: string;
  subject: string;
  author: string;
  /** Data do último commit, em segundos. */
  date: number;
  /** Por que dá para apagar; `null`: não está mergeada (só aparece se a pessoa quiser ver tudo). */
  reason: CleanupReason | null;
  /** Commits desta branch local que não estão em nenhum remoto. */
  unpublished: number;
  block: CleanupBlock | null;
  /** Pode ser marcada por "Selecionar tudo seguro": tem motivo, não está bloqueada e não tem commits só dela. */
  safe: boolean;
}

/** O que a pessoa escolheu apagar, como estava na prévia (o SHA confere se nada mudou desde então). */
export interface CleanupTarget {
  kind: 'local' | 'remote';
  name: string;
  remote?: string;
  sha: string;
  reason: CleanupReason;
}

export interface CleanupOptions {
  /** A base: `origin/main`, `main`… Sem ela, o app acha a principal (`origin/HEAD`, main, master, develop). */
  base?: string;
  scope: 'local' | 'remote' | 'both';
  /** O remoto das remotas (um por vez). Sem ele: `origin`, ou o único. */
  remote?: string;
  /** Também as que entraram por squash ou rebase (comparando o conteúdo). */
  includeSquashed: boolean;
  /** Padrões a mais para proteger (do `.gitnexus.json` e os que a pessoa escolheu). */
  protected?: readonly string[];
  /** Antes, `git fetch --prune` no remoto: atualiza as remotas e acha as locais cujo upstream sumiu. */
  prune?: boolean;
}

export interface CleanupList {
  base: string;
  remote: string | null;
  /** Todas as branches do escopo, inclusive as que não dá para apagar (a tela mostra o motivo). */
  branches: CleanupCandidate[];
  /** O `fetch --prune` falhou (sem rede, sem senha): a lista é a de antes dele. */
  pruneError?: string;
}

export type CleanupState = 'deleted' | 'refused' | 'changed' | 'failed' | 'stopped';

export interface CleanupItemResult {
  target: CleanupTarget;
  state: CleanupState;
  message: string;
}

export interface CleanupRun {
  /** Onde o relatório de restauração foi gravado (antes da primeira exclusão). */
  report: string;
  results: CleanupItemResult[];
}

export interface BranchRestoreResult {
  target: Pick<CleanupTarget, 'kind' | 'name' | 'remote' | 'sha'>;
  ok: boolean;
  message: string;
}

/** O andamento da limpeza, uma branch por vez (evento do worker para a tela). */
export interface BranchCleanupEvent {
  id: string;
  result: CleanupItemResult;
  done: number;
  total: number;
}
/** O que a tela recebe no fim: o resultado e o texto do relatório (para salvar uma cópia). */
export interface CleanupRunDone extends CleanupRun {
  reportText: string;
}

/**
 * Uma limpeza feita, como fica guardada ao lado do relatório (`<data>.json`): o que foi apagado, para o histórico de operações poder desfazer.
 * `undone`: quando as locais e as remotas foram recriadas (cada parte só uma vez).
 */
export interface CleanupRecord {
  id: string;
  at: string;
  base: string;
  report: string;
  deleted: CleanupTarget[];
  undone: { local?: string; remote?: string };
}

const isTarget = (t: unknown): t is CleanupTarget => {
  const o = t as Partial<CleanupTarget> | null;
  return !!o && (o.kind === 'local' || o.kind === 'remote') && typeof o.name === 'string' && typeof o.sha === 'string' && /^[0-9a-f]{40,64}$/.test(o.sha) && (o.kind === 'local' || typeof o.remote === 'string') && (o.reason === 'merged' || o.reason === 'equivalent' || o.reason === 'gone');
};

/** Lê um registro guardado. Arquivo torto devolve `null` (o histórico só não mostra essa limpeza). */
export function parseCleanupRecord(raw: unknown): CleanupRecord | null {
  const o = raw as Partial<CleanupRecord> | null;
  if (!o || typeof o.id !== 'string' || !/^[\w-]+$/.test(o.id) || typeof o.at !== 'string' || typeof o.base !== 'string' || typeof o.report !== 'string') return null;
  if (!Array.isArray(o.deleted) || !o.deleted.every(isTarget) || !o.deleted.length) return null;
  const u = (o.undone ?? {}) as Record<string, unknown>;
  const undone = { ...(typeof u.local === 'string' ? { local: u.local } : {}), ...(typeof u.remote === 'string' ? { remote: u.remote } : {}) };
  return { id: o.id, at: o.at, base: o.base, report: o.report, deleted: o.deleted.map((t) => ({ ...t })), undone };
}

/** Sempre protegidas, em qualquer repositório. */
export const DEFAULT_PROTECTED: readonly string[] = ['main', 'master', 'develop', 'development', 'release/*', 'hotfix/*'];
/** Limite de padrões vindos do `.gitnexus.json` ou da pessoa. */
export const MAX_PROTECTED = 100;

/**
 * O nome casa com o padrão? Só `*` é especial (qualquer sequência, inclusive com `/`); o resto é literal. Sem regex: o padrão pode vir do
 * arquivo do time, e um laço simples nunca fica lento.
 */
export function matchesPattern(name: string, pattern: string): boolean {
  const parts = pattern.split('*');
  if (parts.length === 1) return name === pattern;
  const first = parts[0]!;
  const last = parts[parts.length - 1]!;
  if (name.length < first.length + last.length || !name.startsWith(first) || !name.endsWith(last)) return false;
  let at = first.length;
  const end = name.length - last.length;
  for (const mid of parts.slice(1, -1)) {
    if (!mid) continue;
    const i = name.indexOf(mid, at);
    if (i < 0 || i + mid.length > end) return false;
    at = i + mid.length;
  }
  return true;
}

export const isProtected = (name: string, patterns: readonly string[]): boolean => patterns.some((p) => matchesPattern(name, p));

/** Um padrão aceitável: não vazio, sem espaço e com caracteres de nome de branch (e `*`). */
export const isValidPattern = (p: string): boolean => /^[A-Za-z0-9._/@+#*-]+$/.test(p) && p.length <= 200;

/** O que bloqueia a branch, na ordem em que importa. */
export function blockOf(
  b: { kind: 'local' | 'remote'; name: string },
  ctx: { current: string; base: string; protected: readonly string[]; worktrees: ReadonlySet<string>; remoteDefault: string },
): CleanupBlock | null {
  if (b.kind === 'local' && b.name === ctx.current) return 'current';
  if (b.name === ctx.base) return 'base';
  if (b.kind === 'remote' && b.name === ctx.remoteDefault) return 'remoteDefault';
  if (b.kind === 'local' && ctx.worktrees.has(b.name)) return 'worktree';
  if (isProtected(b.name, ctx.protected)) return 'protected';
  return null;
}

/** Monta o candidato: só é seguro com motivo, sem bloqueio e sem commits que só existem aqui. */
export function candidate(c: Omit<CleanupCandidate, 'safe'>): CleanupCandidate {
  return { ...c, safe: c.reason !== null && c.block === null && c.unpublished === 0 };
}

/** Argumento de shell que funciona igual no bash, no PowerShell e no cmd: aspas simples só quando há algo além de letras, números e `._/-`. */
const arg = (s: string): string => (/^[A-Za-z0-9._/-]+$/.test(s) ? s : `'${s.replace(/'/g, `'\\''`)}'`);

/** O comando que traz a branch de volta. */
export function restoreCommand(t: Pick<CleanupTarget, 'kind' | 'name' | 'remote' | 'sha'>): string {
  return t.kind === 'local' ? `git branch ${arg(t.name)} ${t.sha}` : `git push ${arg(t.remote ?? 'origin')} ${t.sha}:${arg(`refs/heads/${t.name}`)}`;
}

export const reasonText = (r: CleanupReason): string => (r === 'merged' ? tm('cleanup.reason.merged') : r === 'equivalent' ? tm('cleanup.reason.equivalent') : tm('cleanup.reason.gone'));

/** `|` e quebras de linha estragariam a tabela em markdown. A barra invertida vem antes: senão `\|` viraria `\\|`, e o `|` escaparia. */
const cell = (s: string): string => s.replace(/\\/g, '\\\\').replace(/\|/g, '\\|').replace(/[\r\n]+/g, ' ');

/** O relatório de restauração, em markdown: gravado ANTES da primeira exclusão. */
export function cleanupReport(targets: readonly CleanupTarget[], info: { repo: string; base: string; at: Date }): string {
  const locals = targets.filter((t) => t.kind === 'local').length;
  return [
    `# ${tm('cleanup.report.title')}`,
    '',
    `- ${tm('cleanup.report.repo')}: \`${info.repo}\``,
    `- ${tm('cleanup.report.base')}: \`${info.base}\``,
    `- ${tm('cleanup.report.when')}: ${info.at.toISOString()}`,
    `- ${tm('cleanup.report.count', { locals, remotes: targets.length - locals })}`,
    '',
    tm('cleanup.report.howTo'),
    '',
    `| ${tm('cleanup.report.col.branch')} | ${tm('cleanup.report.col.reason')} | SHA | ${tm('cleanup.report.col.restore')} |`,
    '|---|---|---|---|',
    ...targets.map((t) => `| ${cell(t.kind === 'local' ? t.name : `${t.remote}/${t.name}`)} | ${cell(reasonText(t.reason))} | \`${t.sha}\` | \`${cell(restoreCommand(t))}\` |`),
    '',
  ].join('\n');
}

// --- limpeza em grupo (#309): vários repositórios, cada um com a sua base e as suas proteções ---

/** A prévia de um repositório do grupo: a lista, ou o motivo de não ter lista (pasta sumiu, não é repositório…). */
export interface GroupCleanupRepo {
  repoId: string;
  name: string;
  path: string;
  list?: CleanupList;
  error?: string;
}
/** O que apagar num repositório do grupo. */
export interface GroupCleanupItem {
  repoId: string;
  base: string;
  targets: CleanupTarget[];
}
/** O andamento da limpeza em grupo: uma branch apagada (`result`) ou uma mudança no repositório (`state`). */
export interface GroupCleanupEvent {
  id: string;
  repoId: string;
  result?: CleanupItemResult;
  /** `waiting`: o servidor pediu para esperar (limite de pedidos); o app espera e tenta de novo uma vez. */
  state?: 'running' | 'done' | 'failed' | 'stopped' | 'waiting';
  message?: string;
}
export interface GroupCleanupRepoResult {
  repoId: string;
  name: string;
  results: CleanupItemResult[];
  error?: string;
}
export interface GroupCleanupRun {
  /** O relatório único do grupo, gravado antes da primeira exclusão. */
  report: string;
  reportText: string;
  repos: GroupCleanupRepoResult[];
}
/** Uma limpeza de grupo feita: aponta para o registro de cada repositório (cada um com o seu Desfazer). */
export interface GroupCleanupRecord {
  id: string;
  at: string;
  group: string;
  report: string;
  repos: { repoId: string; name: string; path: string; record: string }[];
}

/** Desfazer a limpeza de um grupo: o que voltou em cada repositório (ou por que não deu). */
export interface GroupUndoResult {
  repoId: string;
  name: string;
  results: BranchRestoreResult[];
  error?: string;
}

/** Lê um registro de limpeza de grupo. Arquivo torto devolve `null`. */
export function parseGroupCleanupRecord(raw: unknown): GroupCleanupRecord | null {
  const o = raw as Partial<GroupCleanupRecord> | null;
  if (!o || typeof o.id !== 'string' || !/^[\w-]+$/.test(o.id) || typeof o.at !== 'string' || typeof o.group !== 'string' || typeof o.report !== 'string' || !Array.isArray(o.repos)) return null;
  const repos = o.repos.filter(
    (r): r is GroupCleanupRecord['repos'][number] => !!r && typeof r.repoId === 'string' && typeof r.name === 'string' && typeof r.path === 'string' && typeof r.record === 'string' && /^[\w-]+$/.test(r.record),
  );
  return repos.length ? { id: o.id, at: o.at, group: o.group, report: o.report, repos } : null;
}

/** O servidor de um endereço de remoto (`github.com`), para não apagar em dois repositórios do mesmo servidor ao mesmo tempo. Sem servidor: o próprio texto. */
export function remoteHost(url: string): string {
  const u = url.trim();
  // "servidor:caminho" (scp) precisa de pelo menos duas letras antes do ":": "C:\pasta" é um disco do Windows, não um servidor
  const m = /^[a-z][\w+.-]*:\/\/(?:[^@/]*@)?([^/:?#]+)/i.exec(u) ?? /^(?:[^@/\s]+@)?([^/:\s\\]{2,}):(?![/\\])/.exec(u);
  return (m?.[1] ?? u).toLowerCase();
}

/** O servidor pediu para esperar (limite de pedidos)? */
export const isRateLimited = (text: string): boolean => /rate limit|too many requests|\b429\b|secondary rate/i.test(text);

/** O relatório único do grupo, por repositório: a pasta (os comandos rodam dentro dela), e por branch o SHA e o comando de restauração. */
export function groupCleanupReport(repos: readonly { name: string; path: string; base: string; targets: readonly CleanupTarget[] }[], info: { group: string; at: Date }): string {
  const total = repos.reduce((n, r) => n + r.targets.length, 0);
  return [
    `# ${tm('cleanup.group.reportTitle', { group: info.group })}`,
    '',
    `- ${tm('cleanup.report.when')}: ${info.at.toISOString()}`,
    `- ${tm('cleanup.group.reportCount', { repos: repos.length, branches: total })}`,
    '',
    tm('cleanup.group.howTo'),
    ...repos.flatMap((r) => [
      '',
      `## ${cell(r.name)}`,
      '',
      `- ${tm('cleanup.group.folder')}: \`${r.path}\``,
      `- ${tm('cleanup.report.base')}: \`${r.base}\``,
      '',
      `| ${tm('cleanup.report.col.branch')} | ${tm('cleanup.report.col.reason')} | SHA | ${tm('cleanup.report.col.restore')} |`,
      '|---|---|---|---|',
      ...r.targets.map((t) => `| ${cell(t.kind === 'local' ? t.name : `${t.remote}/${t.name}`)} | ${cell(reasonText(t.reason))} | \`${t.sha}\` | \`${cell(restoreCommand(t))}\` |`),
    ]),
    '',
  ].join('\n');
}
