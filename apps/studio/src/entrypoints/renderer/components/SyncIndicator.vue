<script setup lang="ts">
// Indicador de sincronização de uma branch com o remoto: seta para baixo e N (commits do remoto que ainda não vieram, âmbar) e seta para cima e N
// (commits locais ainda não enviados, verde). Em dia não mostra nada. Divergida mostra os dois e um alerta; sem upstream, uma nuvem cortada neutra;
// remota apagada, um alerta vermelho. Ícones da Tabler (#407), sempre com o significado no tooltip e no nome acessível (role=img): a informação
// não depende só da cor nem do desenho.
import { computed } from 'vue';
import { GnBadge, GnTooltip } from '@git-nexus/ui-kit';
import { syncState, type SyncInfo } from '@git-nexus/git-core/pure';
import { syncText } from '../sync';

/** `hideNoUpstream`: em listas, onde quase toda branch local nova não tem upstream, a nuvem cortada só faria ruído. */
const props = defineProps<{ sync: SyncInfo | null; hideNoUpstream?: boolean }>();
const state = computed(() => (props.sync ? syncState(props.sync) : null));
const title = computed(() => syncText(props.sync));
</script>

<template>
  <span v-if="sync && state && state !== 'in-sync' && state !== 'detached' && !(hideNoUpstream && state === 'no-upstream')" class="sync" :data-sync="state" role="img" :aria-label="title">
    <GnBadge v-if="sync.behind > 0" tone="warn" icon="arrow-down" class="sync__behind">{{ sync.behind }}</GnBadge>
    <GnBadge v-if="sync.ahead > 0" tone="success" icon="arrow-up" class="sync__ahead">{{ sync.ahead }}</GnBadge>
    <GnBadge v-if="state === 'diverged'" tone="warn" icon="alert" class="sync__alert" />
    <GnBadge v-else-if="state === 'gone'" tone="danger" icon="alert" class="sync__alert" />
    <GnBadge v-else-if="state === 'no-upstream'" icon="no-upstream" class="sync__none" />
    <GnTooltip :text="title" />
  </span>
</template>

<style scoped lang="scss">
.sync { display: inline-flex; align-items: center; gap: 4px; }
</style>
