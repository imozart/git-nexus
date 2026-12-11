<script setup lang="ts">
// Os menus da moldura (#408): Avisos (o que chegou de CI e PR e ainda não foi visto, por repositório), Times (trocar de time, entrar num time,
// gerenciar: #409) e Ajuda. Abrem pelo botão (o foco
// vai ao primeiro item e volta ao botão ao fechar) ou pelo atalho Ctrl+4 / Ctrl+5.
import { computed, ref } from 'vue';
import { ALERT_TAB, worstAlert } from '../ci-alerts-core';
import { t } from '../i18n';
import { useCiAlertsStore } from '../stores/ci-alerts';
import { useCommandsStore } from '../stores/commands';
import { useFrameStore } from '../stores/frame';
import { useRepositoriesStore } from '../stores/repositories';
import { useSettingsStore } from '../stores/settings';
import { useTeamsStore } from '../stores/teams';
import { useTourStore } from '../stores/tour';
import { useWorkspaceStore } from '../stores/workspace';
import ChangelogDialog from './ChangelogDialog.vue';
import ContextMenu, { type MenuItem } from './ContextMenu.vue';

const frame = useFrameStore();
const alerts = useCiAlertsStore();
const repos = useRepositoriesStore();
const settings = useSettingsStore();
const cmds = useCommandsStore();
const tour = useTourStore();
const teams = useTeamsStore();
const ws = useWorkspaceStore();
/** "Novidades" (#410: saiu da tela inicial e veio para a Ajuda). */
const changelog = ref(false);

const items = computed<MenuItem[]>(() => {
  const kind = frame.menu?.kind;
  if (kind === 'alerts') {
    const list: MenuItem[] = Object.entries(alerts.unseen)
      .map(([repoId, kinds]) => ({ repoId, worst: worstAlert(kinds), name: repos.repos.find((r) => r.id === repoId)?.name }))
      .filter((a) => a.worst && a.name)
      .map((a) => ({ id: `alert:${a.repoId}`, label: t('nav.alertItem', { repo: a.name!, what: t(ALERT_TAB[a.worst!]) }) }));
    return [...(list.length ? list : [{ id: 'none', label: t('nav.alertsEmpty'), disabled: true }]), { id: 'sep', separator: true }, { id: 'prefs', label: t('nav.alertsPrefs') }];
  }
  if (kind === 'teams')
    return [
      { id: 'team:', label: t('team.personal'), checked: !teams.state.active },
      ...teams.state.teams.map((x) => ({ id: `team:${x.id}`, label: x.name, checked: teams.state.active === x.id })),
      { id: 'sep', separator: true },
      { id: 'join', label: t('team.join') },
      { id: 'manage', label: t('team.manage') },
    ];
  return [
    { id: 'palette', label: t('cmd.palette') },
    { id: 'shortcuts', label: t('cmd.shortcuts') },
    { id: 'tour', label: t('cmd.tour') },
    { id: 'sep', separator: true },
    { id: 'changelog', label: t('home.changelog') },
  ];
});

function pick(id: string): void {
  frame.menu = null;
  if (id.startsWith('alert:')) alerts.openFrom({ repoId: id.slice('alert:'.length), target: 'prBadge' });
  else if (id === 'prefs') settings.open('alerts');
  else if (id === 'palette') cmds.open();
  else if (id === 'shortcuts') cmds.sheetOpen = true;
  else if (id === 'tour') tour.start(true);
  else if (id === 'changelog') changelog.value = true;
  else if (id.startsWith('team:')) void teams.use(id.slice('team:'.length) || null);
  else if (id === 'join') {
    ws.openTeams();
    teams.joinOpen = true;
  } else if (id === 'manage') ws.openTeams();
}
</script>

<template>
  <ContextMenu v-if="frame.menu" :key="frame.menu.kind" :x="frame.menu.x" :y="frame.menu.y" :items="items" focus-first @select="pick" @close="frame.menu = null" />
  <ChangelogDialog v-if="changelog" @close="changelog = false" />
</template>
