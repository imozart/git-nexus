// Moldura do app (#408): a barra de navegação à esquerda e a barra de status. Só a parte pura (sem Vue nem IPC), para testar.
import type { RepoSummary } from '@git-nexus/git-core/pure';
import type { GnIconName } from '@git-nexus/ui-kit';
import type { MessageKey } from './i18n';

/** As áreas do app que a barra da esquerda leva, na ordem da barra (Ctrl+1…5). */
export type NavArea = 'repos' | 'prs' | 'search' | 'alerts' | 'teams';

export interface NavItem {
  id: NavArea;
  icon: GnIconName;
  label: MessageKey;
  /** Comando da paleta (o mesmo id que o atalho dispara). */
  command: string;
  shortcut: string;
}

export const NAV_ITEMS: readonly NavItem[] = [
  { id: 'repos', icon: 'repos', label: 'nav.repos', command: 'go.home', shortcut: 'Mod+1' },
  { id: 'prs', icon: 'pull-request', label: 'nav.prs', command: 'go.prs', shortcut: 'Mod+2' },
  { id: 'search', icon: 'search', label: 'nav.search', command: 'go.search', shortcut: 'Mod+3' },
  { id: 'alerts', icon: 'bell', label: 'nav.alerts', command: 'go.alerts', shortcut: 'Mod+4' },
  { id: 'teams', icon: 'users', label: 'nav.teams', command: 'go.teams', shortcut: 'Mod+5' },
];

/** Iniciais da conta (o `user.name` do Git): "Ana Nunes" → "AN", "ana" → "A", nada → "" (aí o botão mostra o ícone de pessoa). */
export function initials(name: string | null | undefined): string {
  const words = (name ?? '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return '';
  const first = [...words[0]!][0] ?? '';
  const last = words.length > 1 ? ([...words[words.length - 1]!][0] ?? '') : '';
  return (first + last).toUpperCase();
}

/** O que a barra de status diz da sincronia: uma chave de texto, as variáveis e o tom (a cor nunca é a única pista: o texto diz). */
export interface SyncLine {
  key: MessageKey;
  vars: Record<string, string | number>;
  tone: 'ok' | 'warn' | 'muted';
  icon: GnIconName;
}

/** A sincronia de UM repositório com o remoto (barra de status dentro de uma aba de repositório). */
export function repoSyncLine(s: RepoSummary): SyncLine {
  const remote = (s.upstream ?? '').split('/')[0] || 'origin';
  if (s.detached) return { key: 'sb.detached', vars: {}, tone: 'muted', icon: 'git-branch' };
  if (!s.upstream) return { key: 'sb.noUpstream', vars: {}, tone: 'muted', icon: 'no-upstream' };
  if (s.gone) return { key: 'sb.gone', vars: { remote }, tone: 'warn', icon: 'alert' };
  if (s.ahead && s.behind) return { key: 'sb.diverged', vars: { remote, ahead: s.ahead, behind: s.behind }, tone: 'warn', icon: 'alert' };
  if (s.behind) return { key: 'sb.behind', vars: { remote, n: s.behind }, tone: 'warn', icon: 'arrow-down' };
  return { key: 'sb.inSync', vars: { remote }, tone: 'ok', icon: 'success' };
}

/** A sincronia de todos os repositórios (barra de status na tela inicial): "Tudo em dia" ou quantos estão atrás do remoto. */
export function homeSyncLine(summaries: readonly (RepoSummary | { error: string } | undefined)[]): SyncLine | null {
  // só conta quem tem upstream: sem remoto não há "em dia" para dizer
  const ok = summaries.filter((s): s is RepoSummary => !!s && !('error' in s) && !!s.upstream);
  if (!ok.length) return null;
  const behind = ok.filter((s) => !s.gone && s.behind > 0).length;
  if (behind) return { key: 'sb.reposBehind', vars: { n: behind }, tone: 'warn', icon: 'arrow-down' };
  return { key: 'sb.allInSync', vars: {}, tone: 'ok', icon: 'success' };
}
