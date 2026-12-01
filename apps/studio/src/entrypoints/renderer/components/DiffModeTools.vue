<script setup lang="ts">
// Os dois controles de como ver o diff (#344): "Lado a lado | Unificado" (a mesma preferência do Staging) e "Palavra por palavra". Uma cópia só, usada pelo diff de
// um arquivo e pela lista de todos os arquivos do commit.
import { computed } from 'vue';
import { GnSegmented, GnTooltip } from '@git-nexus/ui-kit';
import { diffMode, diffWords } from '../diff-view-prefs';
import { t } from '../i18n';

const modeOptions = computed(() => [
  { value: 'split' as const, label: t('rv.split') },
  { value: 'unified' as const, label: t('rv.unified') },
]);
</script>

<template>
  <div class="dmt" data-testid="dp-tools">
    <GnSegmented v-model="diffMode" :options="modeOptions" :aria-label="t('rv.viewMode')" />
    <label class="dmt__opt"><input v-model="diffWords" type="checkbox" data-testid="dp-words" /> {{ t('dp.words') }}<GnTooltip :text="t('dp.wordsTip')" /></label>
  </div>
</template>

<style scoped lang="scss">
.dmt { display: flex; align-items: center; flex-wrap: wrap; gap: 8px 12px; }
.dmt__opt { font-size: 12px; display: inline-flex; align-items: center; gap: 4px; white-space: nowrap; }
</style>
