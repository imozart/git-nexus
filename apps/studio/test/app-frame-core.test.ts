import { describe, expect, it } from 'vitest';
import type { RepoSummary } from '@git-nexus/git-core/pure';
import { NAV_ITEMS, homeSyncLine, initials, repoSyncLine } from '../src/entrypoints/renderer/app-frame-core';
import { ICONS } from '../../ui-kit/src/components/icons';
import { translate, type Dict, type Locale } from '../src/entrypoints/renderer/i18n/core';
import en from '../src/entrypoints/renderer/i18n/en';
import ptBR from '../src/entrypoints/renderer/i18n/pt-BR';

const DICTS = { 'pt-BR': ptBR, en } as unknown as Record<Locale, Dict>;
const t = (locale: Locale, key: string, vars?: Record<string, string | number>) => translate(DICTS, locale, key, vars);

const sum = (o: Partial<RepoSummary> = {}): RepoSummary => ({ branch: 'main', detached: false, upstream: 'origin/main', gone: false, lastFetch: null, ahead: 0, behind: 0, staged: 0, unstaged: 0, untracked: 0, conflicted: 0, lastCommit: null, stash: 0, ...o });

describe('barra de navegação (#408)', () => {
  it('cinco áreas na ordem da barra, com Ctrl+1…5, comando, ícone e texto nas duas línguas', () => {
    expect(NAV_ITEMS.map((i) => i.id)).toEqual(['repos', 'prs', 'search', 'alerts', 'teams']);
    expect(NAV_ITEMS.map((i) => i.shortcut)).toEqual(['Mod+1', 'Mod+2', 'Mod+3', 'Mod+4', 'Mod+5']);
    expect(new Set(NAV_ITEMS.map((i) => i.command)).size).toBe(5);
    for (const i of NAV_ITEMS) {
      expect(ICONS[i.icon], i.icon).toBeDefined();
      expect(t('pt-BR', i.label)).not.toBe(i.label);
      expect(t('en', i.label)).not.toBe(i.label);
    }
  });

  it('iniciais da conta pelo user.name do Git', () => {
    expect(initials('Ana Nunes')).toBe('AN');
    expect(initials('  maria da silva  ')).toBe('MS');
    expect(initials('ana')).toBe('A');
    expect(initials('Élio')).toBe('É');
    expect(initials('')).toBe('');
    expect(initials(null)).toBe('');
  });
});

describe('barra de status (#408): sincronia', () => {
  it('um repositório: em dia, atrás, divergida, sem upstream, remota apagada e HEAD destacado', () => {
    expect(repoSyncLine(sum())).toMatchObject({ key: 'sb.inSync', vars: { remote: 'origin' }, tone: 'ok' });
    expect(repoSyncLine(sum({ ahead: 2 }))).toMatchObject({ key: 'sb.inSync' }); // à frente: o "para enviar" já diz
    expect(repoSyncLine(sum({ behind: 3, upstream: 'up/main' }))).toMatchObject({ key: 'sb.behind', vars: { n: 3, remote: 'up' }, tone: 'warn' });
    expect(repoSyncLine(sum({ ahead: 1, behind: 1 }))).toMatchObject({ key: 'sb.diverged', vars: { ahead: 1, behind: 1 } });
    expect(repoSyncLine(sum({ upstream: null }))).toMatchObject({ key: 'sb.noUpstream', tone: 'muted' });
    expect(repoSyncLine(sum({ gone: true }))).toMatchObject({ key: 'sb.gone', tone: 'warn' });
    expect(repoSyncLine(sum({ detached: true }))).toMatchObject({ key: 'sb.detached' });
    expect(t('pt-BR', 'sb.behind', { n: 3, remote: 'origin' })).toBe('3 atrás de origin');
    expect(t('en', 'sb.inSync', { remote: 'origin' })).toBe('Up to date with origin');
  });

  it('a tela inicial: tudo em dia, quantos atrás, e nada quando ninguém tem upstream ou o estado ainda não chegou', () => {
    expect(homeSyncLine([sum(), sum({ ahead: 1 })])).toMatchObject({ key: 'sb.allInSync', tone: 'ok' });
    expect(homeSyncLine([sum(), sum({ behind: 2 }), sum({ behind: 1 }), sum({ behind: 4, gone: true })])).toMatchObject({ key: 'sb.reposBehind', vars: { n: 2 } });
    expect(homeSyncLine([sum({ upstream: null }), { error: 'x' }, undefined])).toBeNull();
    expect(homeSyncLine([])).toBeNull();
    expect(t('pt-BR', 'sb.reposBehind', { n: 1 })).toBe('1 repositório atrás do remoto');
    expect(t('pt-BR', 'sb.reposBehind', { n: 2 })).toBe('2 repositórios atrás do remoto');
  });
});
