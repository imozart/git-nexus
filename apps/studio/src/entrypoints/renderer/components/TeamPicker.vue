<script setup lang="ts">
// Seletor de time no alto, à esquerda das abas (#408): mostra o time em uso (sem times da empresa ainda, o espaço "Pessoal") e abre o menu de
// times. A troca de time de verdade (grupos, política e contas do time) chega com o arquivo do time (#409).
import { computed } from 'vue';
import { GnButton, GnIcon } from '@git-nexus/ui-kit';
import { t } from '../i18n';
import { useFrameStore } from '../stores/frame';

const frame = useFrameStore();
const name = computed(() => frame.team.name ?? t('team.personal'));
</script>

<template>
  <GnButton
    class="team"
    variant="ghost"
    :aria-label="t('team.picker', { name })"
    aria-haspopup="menu"
    :aria-expanded="frame.menu?.kind === 'teams'"
    data-testid="team-picker"
    @click="frame.openMenu('teams', $event.currentTarget as Element)"
  >
    <span class="team__mark" aria-hidden="true">{{ [...name][0]?.toUpperCase() }}</span>
    <span class="team__name">{{ name }}</span>
    <GnIcon name="chevron-down" />
  </GnButton>
</template>

<style scoped lang="scss">
.team.gn-btn {
  align-self: center;
  flex: none;
  gap: var(--gn-space-2);
  max-width: 180px;
  margin: 0 var(--gn-space-2);
  padding: 0 var(--gn-space-2) 0 4px;
  background: var(--gn-surface-2);
  border-color: var(--gn-border);
  font-weight: var(--gn-fw-section);
  color: var(--gn-text);
}
.team__mark {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  flex: none;
  border-radius: var(--gn-radius-sm);
  background: color-mix(in srgb, var(--gn-teal) 22%, transparent);
  color: var(--gn-t-teal);
  font-size: var(--gn-fs-detail);
}
.team__name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
</style>
