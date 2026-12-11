<script setup lang="ts">
// Botão só de ícone (navegação, fechar, reordenar...). Sem texto visível, então `label` é OBRIGATÓRIO: vira o aria-label e, por padrão, o
// tooltip (`title`, que pode levar o atalho: "Próxima diferença (F7)"). Mesmos eixos do GnButton: `tone` (cor) e `variant` (preenchimento);
// o padrão é leve (`ghost`), porque botão de ícone é ação de apoio.
import GnButton, { type GnButtonSize, type GnTone } from './GnButton.vue';
import GnIcon from './GnIcon.vue';
import GnTooltip from './GnTooltip.vue';
import type { GnIconName } from './icons';

withDefaults(
  defineProps<{
    icon: GnIconName;
    label: string;
    title?: string;
    tone?: GnTone;
    /** `secondary` = o secundário do GnButton (com borda); o padrão é o discreto (`ghost`). */
    variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
    size?: GnButtonSize;
    disabled?: boolean;
  }>(),
  { title: undefined, tone: undefined, variant: 'ghost', size: 'sm', disabled: false },
);
</script>

<template>
  <GnButton class="gn-icon-btn" :variant="variant === 'secondary' ? undefined : variant" :tone="tone" :size="size" :disabled="disabled" :aria-label="label">
    <GnIcon :name="icon" />
    <GnTooltip :text="title ?? label" />
  </GnButton>
</template>

<style scoped lang="scss">
// quadrado: largura igual à altura do tamanho (24, 28 ou 32 px), sem o respiro lateral do botão com texto
.gn-icon-btn.gn-btn { padding: 0; justify-content: center; min-width: 24px; }
.gn-icon-btn.gn-btn--md { min-width: var(--gn-row); }
.gn-icon-btn.gn-btn--lg { min-width: var(--gn-row-lg); }
</style>
