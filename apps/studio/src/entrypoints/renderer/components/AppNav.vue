<script setup lang="ts">
// Barra de navegação à esquerda (#408), 56 px: Repositórios, Pull requests, Pesquisa, Avisos (com ponto quando há novidade) e Times; embaixo,
// Ajuda, Configurações e a conta. Cada item tem nome acessível, dica com o atalho (Ctrl+1…5) e comando na paleta. É um <nav> com uma lista:
// o Tab passa por cada botão, e o item da área atual leva aria-current.
import { computed, onMounted, ref } from 'vue';
import { GnButton, GnIconButton, GnTooltip } from '@git-nexus/ui-kit';
import { api } from '../api';
import { NAV_ITEMS, initials, type NavArea } from '../app-frame-core';
import { t } from '../i18n';
import { useCiAlertsStore } from '../stores/ci-alerts';
import { shortcutLabel, useCommandsStore } from '../stores/commands';
import { useFrameStore } from '../stores/frame';
import { useSettingsStore } from '../stores/settings';
import { HOME_TAB, TEAMS_TAB, useWorkspaceStore } from '../stores/workspace';

const frame = useFrameStore();
const alerts = useCiAlertsStore();
const settings = useSettingsStore();
const cmds = useCommandsStore();
const ws = useWorkspaceStore();

/** A área na frente: a tela inicial e as abas de repositório são "Repositórios"; a ferramenta de PRs, "Pull requests". */
const current = computed<NavArea>(() =>
  ws.activeId === TEAMS_TAB ? 'teams' : ws.activeId !== HOME_TAB && ws.active?.view === 'tools' && ws.toolsTarget?.section === 'hosting' && ws.toolsTarget.repoId === ws.active.repo?.id ? 'prs' : 'repos',
);
/** Dica com o atalho que vale agora (a pessoa pode ter remapeado em Configurações > Atalhos). */
const tip = (label: string, command: string, sc: string) => {
  const now = cmds.shortcutOf({ id: command, shortcut: sc });
  return now ? `${label} (${shortcutLabel(now)})` : label;
};
const itemLabel = (id: NavArea, label: string) => (id === 'alerts' && alerts.total ? t('nav.alertsNew', { n: alerts.total }) : label);

const account = ref<{ name: string; email: string } | null>(null);
onMounted(async () => {
  try {
    const list = await api.getGitConfig(null);
    const name = list.find((e) => e.key === 'user.name')?.value ?? '';
    account.value = name ? { name, email: list.find((e) => e.key === 'user.email')?.value ?? '' } : null;
  } catch {
    account.value = null;
  }
});
const accountLabel = computed(() => (account.value ? t('nav.account', { name: account.value.name }) : t('nav.accountNone')));
</script>

<template>
  <nav class="nav" :aria-label="t('nav.label')" data-testid="app-nav">
    <ul class="nav__list">
      <li v-for="it in NAV_ITEMS" :key="it.id" class="nav__li">
        <GnIconButton
          class="nav__item"
          size="lg"
          :icon="it.icon"
          :label="itemLabel(it.id, t(it.label))"
          :title="tip(itemLabel(it.id, t(it.label)), it.command, it.shortcut)"
          :data-nav="it.id"
          :aria-current="current === it.id ? 'page' : undefined"
          :aria-haspopup="it.id === 'alerts' ? 'menu' : undefined"
          :aria-expanded="it.id === 'alerts' ? frame.menu?.kind === it.id : undefined"
          @click="frame.go(it.id, $event.currentTarget as Element)"
        />
        <span v-if="it.id === 'alerts' && alerts.total" class="nav__dot" aria-hidden="true" data-testid="nav-alerts-dot" />
      </li>
    </ul>
    <ul class="nav__list nav__list--end">
      <li class="nav__li">
        <GnIconButton class="nav__item" size="lg" icon="help" :label="t('nav.help')" data-nav="help" aria-haspopup="menu" :aria-expanded="frame.menu?.kind === 'help'" @click="frame.openMenu('help', $event.currentTarget as Element)" />
      </li>
      <li class="nav__li">
        <GnIconButton class="nav__item" size="lg" icon="settings" :label="t('core.settings')" :title="`${t('core.settings')} (${shortcutLabel('Mod+,')})`" data-nav="settings" data-tour="settings" data-testid="settings-open" @click="settings.open()" />
      </li>
      <li class="nav__li">
        <GnButton v-if="account" variant="ghost" class="nav__avatar" :aria-label="accountLabel" data-nav="account" @click="settings.open('git')">
          <span aria-hidden="true">{{ initials(account.name) }}</span>
          <GnTooltip :text="account.email ? `${accountLabel} (${account.email})` : accountLabel" />
        </GnButton>
        <GnIconButton v-else class="nav__item" size="lg" icon="person" :label="accountLabel" data-nav="account" @click="settings.open('git')" />
      </li>
    </ul>
  </nav>
</template>

<style scoped lang="scss">
.nav {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  width: 56px;
  flex: none;
  padding: var(--gn-space-2) 0;
  background: var(--gn-chrome);
  border-right: 1px solid var(--gn-divider);

  &__list { display: flex; flex-direction: column; align-items: center; gap: var(--gn-space-1); margin: 0; padding: 0; list-style: none; }
  &__li { position: relative; }
  &__item.gn-btn { min-width: 36px; min-height: 36px; color: var(--gn-text-2); --gn-icon-size: 18px; }
  &__item.gn-btn[aria-current='page'] { color: var(--gn-t-accent); background: color-mix(in srgb, var(--gn-accent) 16%, transparent); }
  &__dot { position: absolute; top: 6px; right: 6px; width: 7px; height: 7px; border-radius: 50%; background: var(--gn-danger); box-shadow: 0 0 0 2px var(--gn-chrome); pointer-events: none; }
  &__avatar.gn-btn {
    justify-content: center;
    width: 28px;
    min-width: 28px;
    height: 28px;
    min-height: 28px;
    margin: 4px 0;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: var(--gn-accent-solid);
    color: var(--gn-on-accent);
    font: inherit;
    font-size: var(--gn-fs-detail);
    font-weight: var(--gn-fw-section);
    &:hover:not(:disabled) { background: var(--gn-accent-solid-hover); }
  }
}
</style>
