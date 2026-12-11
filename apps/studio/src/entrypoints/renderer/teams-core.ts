// Tela Times (#409), a parte pura: as linhas da política do time, a conta de cada servidor e o que falta clonar. Sem Vue, para testar.
import type { TeamInfo } from '@git-nexus/git-core/pure';
import type { MessageKey } from './i18n';

export interface PolicyRow {
  id: 'types' | 'scope' | 'ticket' | 'subject' | 'branches' | 'secrets' | 'lockfiles';
  title: MessageKey;
  detail: MessageKey;
  vars: Record<string, string | number>;
  /** A regra está valendo (ícone de marcado e "ativa" para o leitor de tela). */
  on: boolean;
}

/** A política do time em linhas legíveis, na ordem em que pesa no dia a dia (o commit primeiro). */
export function policyRows(p: TeamInfo['policy']): PolicyRow[] {
  const c = p.commit;
  const types = c.types ?? [];
  const scopes = c.scopes ?? [];
  return [
    { id: 'types', title: 'teams.pol.types', detail: types.length ? 'teams.pol.typesList' : 'teams.pol.typesAll', vars: { list: types.join(', ') }, on: types.length > 0 },
    { id: 'scope', title: 'teams.pol.scope', detail: scopes.length ? 'teams.pol.scopeList' : c.scopeRequired ? 'teams.pol.scopeRequired' : 'teams.pol.scopeOptional', vars: { list: scopes.join(', ') }, on: !!c.scopeRequired || scopes.length > 0 },
    { id: 'ticket', title: 'teams.pol.ticket', detail: c.ticketRequired ? 'teams.pol.ticketRequired' : 'teams.pol.ticketOptional', vars: { pattern: c.ticketPattern ?? '' }, on: !!c.ticketRequired },
    { id: 'subject', title: 'teams.pol.subject', detail: c.maxSubjectLength ? 'teams.pol.subjectMax' : 'teams.pol.subjectDefault', vars: { max: c.maxSubjectLength ?? 0 }, on: !!c.maxSubjectLength },
    { id: 'branches', title: 'teams.pol.branches', detail: p.branches.protected.length ? 'teams.pol.branchesList' : 'teams.pol.branchesDefault', vars: { list: p.branches.protected.join(', ') }, on: p.branches.protected.length > 0 },
    { id: 'secrets', title: 'teams.pol.secrets', detail: p.secrets.mode === 'block' ? 'teams.pol.secretsBlock' : p.secrets.mode === 'off' ? 'teams.pol.secretsOff' : 'teams.pol.secretsWarn', vars: {}, on: p.secrets.mode !== 'off' },
    { id: 'lockfiles', title: 'teams.pol.lockfiles', detail: p.lockfiles.regenerate ? 'teams.pol.lockfilesOn' : 'teams.pol.lockfilesOff', vars: {}, on: p.lockfiles.regenerate },
  ];
}

/** A conta de um servidor do time está conectada no app? O servidor guardado pode vir com porta; o do time, sem. */
export function accountConnected(host: string, connected: readonly string[]): boolean {
  const h = host.toLowerCase();
  return connected.some((c) => {
    const x = c.toLowerCase();
    return x === h || x.split(':')[0] === h.split(':')[0];
  });
}

/** Um repositório do time nesta máquina, num servidor: por ele se conecta a conta (Ferramentas > PRs/MRs). */
export function repoOnHost(team: Pick<TeamInfo, 'groups'>, host: string): string | null {
  const h = host.toLowerCase().split(':')[0]!;
  for (const g of team.groups) for (const r of g.repos) if (r.repoId && r.key.split('/')[0]!.split(':')[0] === h) return r.repoId;
  return null;
}

/** Quantos repositórios do time há (sem repetir) e quantos estão nesta máquina. */
export function teamCounts(team: Pick<TeamInfo, 'groups'>): { total: number; here: number } {
  const all = new Map<string, boolean>();
  for (const g of team.groups) for (const r of g.repos) all.set(r.key, all.get(r.key) || !!r.repoId);
  return { total: all.size, here: [...all.values()].filter(Boolean).length };
}
