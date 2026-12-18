// Contas de GitHub e GitLab (#420): a regra pura da seção "Contas e integrações" das Configurações. Sem Vue, sem Electron e sem rede, para valer igual no
// processo principal (que guarda o token) e na tela (que mostra a lista). O token nunca passa por aqui: só o que se diz sobre ele.
import type { AccountMeta, HostingAccount, ProviderKind } from '@git-nexus/git-core/pure';

export type { AccountCheck, AccountErrorCode, AccountMeta, ConnectAccountInput, HostingAccount } from '@git-nexus/git-core/pure';

/** Faltam até tantos dias para o token vencer: a conta aparece como "vence logo" e o botão vira Renovar. */
export const EXPIRING_DAYS = 7;
const DAY = 86_400_000;

/**
 * Entende o servidor digitado. Aceita o nome (com ou sem porta) ou um endereço `http(s)://`; descarta caminho, barra do fim e usuário embutido.
 * Devolve `null` para o que não é um servidor (espaços, vazio, outro protocolo).
 */
export function parseServer(raw: string): { host: string; scheme: 'http' | 'https' } | null {
  const s = raw.trim();
  if (!s || /\s/.test(s)) return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(s) ? s : `https://${s}`;
  let u: URL;
  try {
    u = new URL(withScheme);
  } catch {
    return null;
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
  if (!u.hostname || !/^[a-z0-9.-]+$|^\[[0-9a-f:.]+\]$/i.test(u.hostname)) return null;
  const scheme = u.protocol === 'http:' ? 'http' : 'https';
  return { host: (u.port ? `${u.hostname}:${u.port}` : u.hostname).toLowerCase(), scheme };
}

/** O servidor sugerido para o provedor escolhido. */
export const defaultServer = (kind: ProviderKind): string => (kind === 'github' ? 'github.com' : 'gitlab.com');

/** "GitHub", "GitHub Enterprise", "GitLab" ou "GitLab (instância própria)", pela chave de texto. */
export function kindLabelKey(kind: ProviderKind | undefined, host: string): 'acc.kind.github' | 'acc.kind.ghe' | 'acc.kind.gitlab' | 'acc.kind.gitlabOwn' | 'acc.kind.unknown' {
  const name = host.split(':')[0];
  if (kind === 'github') return name === 'github.com' ? 'acc.kind.github' : 'acc.kind.ghe';
  if (kind === 'gitlab') return name === 'gitlab.com' ? 'acc.kind.gitlab' : 'acc.kind.gitlabOwn';
  return 'acc.kind.unknown';
}

export type AccountStatus = 'connected' | 'expiring' | 'expired' | 'invalid' | 'unreachable';

/** Dias inteiros até vencer (arredondando para cima: vence hoje à noite = 1). Negativo = já venceu. `null` = não se sabe ou não vence. */
export function daysLeft(expiresAt: string | null | undefined, now: number): number | null {
  if (!expiresAt) return null;
  const t = Date.parse(expiresAt);
  if (!Number.isFinite(t)) return null;
  return Math.ceil((t - now) / DAY);
}

/**
 * A situação da conta, na ordem de quem precisa de ação:
 * o último teste disse que o token não vale (`invalid`) › já venceu (`expired`) › vence em até 7 dias (`expiring`) › o servidor não respondeu
 * (`unreachable`, só um aviso: o token pode estar bom) › `connected`.
 */
export function accountStatus(a: AccountMeta, now: number): AccountStatus {
  if (a.error === 'auth') return 'invalid';
  const d = daysLeft(a.expiresAt, now);
  if (d !== null && d <= 0) return 'expired';
  if (d !== null && d <= EXPIRING_DAYS) return 'expiring';
  if (a.error === 'offline' || a.error === 'other' || a.error === 'rateLimited') return 'unreachable';
  return 'connected';
}

/** O botão principal da linha: renovar quando o token não serve ou está para vencer; testar nos outros casos. */
export const primaryAction = (s: AccountStatus): 'renew' | 'test' => (s === 'invalid' || s === 'expired' || s === 'expiring' ? 'renew' : 'test');

/** O tom do selo da situação (o do GnBadge). */
export const STATUS_TONE: Record<AccountStatus, 'success' | 'warn' | 'danger' | 'neutral'> = {
  connected: 'success',
  expiring: 'warn',
  expired: 'danger',
  invalid: 'danger',
  unreachable: 'neutral',
};

export interface DetailPart {
  key: string;
  params?: Record<string, string | number>;
}

/**
 * Os pedaços da linha de baixo, separados por " · " na tela: a conta, o tipo de servidor (quando não é o público), onde o token fica e quando vence.
 * Ex.: "ana-nunes · token guardado com criptografia do sistema · vence em 6 dias".
 */
export function accountDetail(a: HostingAccount, now: number): DetailPart[] {
  const parts: DetailPart[] = [];
  if (a.login) parts.push({ key: 'acc.detail.login', params: { login: a.login } });
  const kind = kindLabelKey(a.kind, a.host);
  if (kind === 'acc.kind.ghe' || kind === 'acc.kind.gitlabOwn') parts.push({ key: a.version ? `${kind}Version` : kind, params: a.version ? { version: a.version } : undefined });
  parts.push({ key: a.secure ? 'acc.detail.secure' : 'acc.detail.memory' });
  const d = daysLeft(a.expiresAt, now);
  if (d !== null) parts.push(d <= 0 ? { key: 'acc.detail.expired' } : d === 1 ? { key: 'acc.detail.expiresTomorrow' } : { key: 'acc.detail.expiresIn', params: { n: d } });
  else if (a.expiresAt === null) parts.push({ key: 'acc.detail.noExpiry' });
  return parts;
}

/**
 * Lê a data de validade que o GitHub manda no cabeçalho `github-authentication-token-expiration` ("2027-01-31 12:00:00 UTC" ou com fuso "+0300").
 * Devolve ISO, ou `undefined` se o cabeçalho não vier ou não for uma data.
 */
export function githubExpiry(header: string | null): string | undefined {
  if (!header) return undefined;
  const m = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})\s*(UTC|[+-]\d{2}:?\d{2})?$/.exec(header.trim());
  if (!m) return undefined;
  const zone = !m[3] || m[3] === 'UTC' ? 'Z' : m[3].length === 5 ? `${m[3].slice(0, 3)}:${m[3].slice(3)}` : m[3];
  const t = Date.parse(`${m[1]}T${m[2]}${zone}`);
  return Number.isFinite(t) ? new Date(t).toISOString() : undefined;
}

/** Os escopos do cabeçalho `x-oauth-scopes` do GitHub ("repo, read:org"). Vazio ou ausente: `undefined` (tokens novos não mostram escopo). */
export function githubScopes(header: string | null): string[] | undefined {
  const list = (header ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  return list.length ? list : undefined;
}

/** A data de validade do GitLab (`expires_at`: "2027-01-31", vence no fim do dia em UTC). `null` = não vence. */
export function gitlabExpiry(v: unknown): string | null | undefined {
  if (v === null) return null;
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return undefined;
  const t = Date.parse(`${v}T23:59:59Z`);
  return Number.isFinite(t) ? new Date(t).toISOString() : undefined;
}

/** Ordem da lista: primeiro quem precisa de ação, depois pelo nome do servidor. */
export function sortAccounts(list: HostingAccount[], now: number): HostingAccount[] {
  const rank: Record<AccountStatus, number> = { invalid: 0, expired: 1, expiring: 2, unreachable: 3, connected: 4 };
  return [...list].sort((a, b) => rank[accountStatus(a, now)] - rank[accountStatus(b, now)] || a.host.localeCompare(b.host));
}
