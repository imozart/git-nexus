<script setup lang="ts">
// Os menus da moldura (#408): Avisos (o que chegou de CI e PR e ainda não foi visto, por repositório), Times e Ajuda. Abrem pelo botão (o foco
// vai ao primeiro item e volta ao botão ao fechar) ou pelo atalho Ctrl+4 / Ctrl+5.
import { computed } from 'vue';
import { ALERT_TAB, worstAlert } from '../ci-alerts-core';
import { t } from '../i18n';
import { useCiAlertsStore } from '../stores/ci-alerts';
import { useCommandsStore } from '../stores/commands';
import { useFrameStore } from '../stores/frame';
import { useRepositoriesStore } from '../stores/repositories';
import { useSettingsStore } from '../stores/settings';
import { useTourStore } from '../stores/tour';
import ContextMenu, { type MenuItem } from './ContextMenu.vue';

const frame = useFrameStore();
const alerts = useCiAlertsStore();
const repos = useRepositoriesStore();
const settings = useSettingsStore();
const cmds = useCommandsStore();
const tour = useTourStore();

const items = computed<MenuItem[]>(() => {
  const kind = frame.menu?.kind;
  if (kind === 'alerts') {
    const list: MenuItem[] = Object.entries(alerts.unseen)
      .map(([repoId, kinds]) => ({ repoId, worst: worstAlert(kinds), name: repos.repos.find((r) => r.id === repoId)?.name }))
      .filter((a) => a.worst && a.name)
      .map((a) => ({ id: `alert:${a.repoId}`, label: t('nav.alertItem', { repo: a.name!, what: t(ALERT_TAB[a.worst!]) }) }));
    return [...(list.length ? list : [{ id: 'none', label: t('nav.alertsEmpty'), disabled: true }]), { id: 'sep', separator: true }, { id: 'prefs', label: t('nav.alertsPrefs') }];
  }
  if (kind === 'teams') return [{ id: 'personal', label: t('team.personal'), checked: frame.team.id === 'personal' }, { id: 'soon', label: t('team.soon'), disabled: true }];
  return [
    { id: 'palette', label: t('cmd.palette') },
    { id: 'shortcuts', label: t('cmd.shortcuts') },
    { id: 'tour', label: t('cmd.tour') },
  ];
});

function pick(id: string): void {
  frame.menu = null;
  if (id.startsWith('alert:')) alerts.openFrom({ repoId: id.slice('alert:'.length), target: 'prBadge' });
  else if (id === 'prefs') settings.open('alerts');
  else if (id === 'palette') cmds.open();
  else if (id === 'shortcuts') cmds.sheetOpen = true;
  else if (id === 'tour') tour.start(true);
}
</script>

<template>
  <ContextMenu v-if="frame.menu" :key="frame.menu.kind" :x="frame.menu.x" :y="frame.menu.y" :items="items" focus-first @select="pick" @close="frame.menu = null" />
</template>
