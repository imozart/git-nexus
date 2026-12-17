<script setup lang="ts">
// Os menus da moldura (#408): Times (trocar de time, entrar num time,
// gerenciar: #409) e Ajuda. Abrem pelo botão (o foco
// vai ao primeiro item e volta ao botão ao fechar) ou pelo atalho Ctrl+5. Os avisos ganharam uma tela (#418).
import { computed, ref } from 'vue';
import { t } from '../i18n';
import { useCommandsStore } from '../stores/commands';
import { useFrameStore } from '../stores/frame';
import { useTeamsStore } from '../stores/teams';
import { useTourStore } from '../stores/tour';
import { useWorkspaceStore } from '../stores/workspace';
import ChangelogDialog from './ChangelogDialog.vue';
import ContextMenu, { type MenuItem } from './ContextMenu.vue';

const frame = useFrameStore();
const cmds = useCommandsStore();
const tour = useTourStore();
const teams = useTeamsStore();
const ws = useWorkspaceStore();
/** "Novidades" (#410: saiu da tela inicial e veio para a Ajuda). */
const changelog = ref(false);

const items = computed<MenuItem[]>(() => {
  const kind = frame.menu?.kind;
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
  if (id === 'palette') cmds.open();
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
