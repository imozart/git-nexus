<script setup lang="ts">
// "Linha em branco: antes · entre as duas · depois" (issue #299): liga e desliga a linha em branco que o humano costuma pôr em volta do trecho escolhido,
// sem precisar editar à mão. Cada botão diz o estado (aria-pressed) e o grupo tem nome para o leitor de tela.
import { GnButton, GnTooltip } from '@git-nexus/ui-kit';
import type { Blanks } from '../merge-resolver-core';
import { t } from '../i18n';

defineProps<{ blanks: Blanks; canBetween: boolean; conflict: number }>();
const emit = defineEmits<{ (e: 'toggle', key: keyof Blanks): void }>();
const KEYS = { before: 'mr.blankBefore', between: 'mr.blankBetween', after: 'mr.blankAfter' } as const;
</script>

<template>
  <span class="mbt" role="group" :aria-label="t('mr.blankGroup', { i: conflict })" data-testid="mr-blank">
    <span class="mbt__label">{{ t('mr.blank') }}<GnTooltip :text="t('mr.blankTip')" /></span>
    <template v-for="k in (['before', 'between', 'after'] as const)" :key="k">
      <GnButton
        v-if="k !== 'between' || canBetween || blanks.between"
        size="sm"
        :tone="blanks[k] ? 'accent' : undefined"
        :aria-pressed="blanks[k]"
        :data-testid="`mr-blank-${k}`"
        @click.stop="emit('toggle', k)"
      >
        {{ t(KEYS[k]) }}
      </GnButton>
    </template>
  </span>
</template>

<style scoped lang="scss">
.mbt {
  display: inline-flex; align-items: center; gap: 4px;
  &__label { font-size: 12px; color: var(--gn-muted); margin-right: 2px; }
}
</style>
