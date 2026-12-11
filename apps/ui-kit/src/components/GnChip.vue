<script setup lang="ts">
// Chip (#406): o controle dos FILTROS, para que filtro não pareça botão de ação. Dois jeitos:
//  - liga/desliga (padrão): `<GnChip v-model="ativo" :count="12">Com alterações</GnChip>`. É um <button> com aria-pressed; ligado fica
//    azul tingido (nunca o azul sólido do botão principal), com a contagem dentro.
//  - filtro aplicado, com ×: `<GnChip remove-label="Tirar o filtro autor: ana" @remove="...">autor: ana</GnChip>`. Não é botão: o texto
//    fica num <span> e o × é um GnIconButton com o nome dado (dois botões um dentro do outro não são permitidos em HTML).
import GnIcon from './GnIcon.vue';
import GnIconButton from './GnIconButton.vue';
import GnTooltip from './GnTooltip.vue';
import type { GnIconName } from './icons';

withDefaults(
  defineProps<{
    modelValue?: boolean;
    /** Quantos itens o filtro deixa ver; aparece dentro do chip, depois do texto. */
    count?: number | string;
    icon?: GnIconName;
    disabled?: boolean;
    /** Nome do × (com ele o chip vira "filtro aplicado"). */
    removeLabel?: string;
    /** Atributos do × (ex.: data-testid); os soltos vão para o chip. */
    removeAttrs?: Record<string, string>;
    /** Dica do chip (GnTooltip no próprio botão: aparece também no foco do teclado). */
    tip?: string;
  }>(),
  { modelValue: false, count: undefined, icon: undefined, disabled: false, removeLabel: undefined, removeAttrs: () => ({}), tip: undefined },
);
const emit = defineEmits<{ (e: 'update:modelValue', on: boolean): void; (e: 'remove'): void }>();
</script>

<template>
  <span v-if="removeLabel" class="gn-chip gn-chip--tag">
    <GnIcon v-if="icon" :name="icon" />
    <span class="gn-chip__text"><slot /></span>
    <GnIconButton v-bind="removeAttrs" class="gn-chip__x" icon="x" :label="removeLabel" :disabled="disabled" @click="emit('remove')" />
  </span>
  <button v-else class="gn-chip" type="button" :aria-pressed="modelValue" :disabled="disabled" @click="emit('update:modelValue', !modelValue)">
    <GnIcon v-if="icon" :name="icon" />
    <span class="gn-chip__text"><slot /></span>
    <!-- o espaço entra no nome do botão ("Pendentes 3"); no flex ele não ocupa lugar -->
    <template v-if="count !== undefined">{{ ' ' }}<span class="gn-chip__count">{{ count }}</span></template>
    <GnTooltip v-if="tip" :text="tip" />
  </button>
</template>

<style scoped lang="scss">
.gn-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 24px;
  max-width: 100%;
  padding: 0 10px;
  border: 1px solid var(--gn-border);
  border-radius: 999px;
  background: transparent;
  color: var(--gn-text-2);
  font: inherit;
  font-size: var(--gn-fs-label);
  font-weight: var(--gn-fw-label);
  line-height: 1.25;
  white-space: nowrap;
  cursor: pointer;
  transition: background var(--gn-motion-fast), color var(--gn-motion-fast);

  &__text { overflow: hidden; text-overflow: ellipsis; }
  &__count { font-size: var(--gn-fs-detail); color: var(--gn-muted); font-variant-numeric: tabular-nums; }

  &:hover:not(:disabled) { background: var(--gn-hover); color: var(--gn-text); }
  &:active:not(:disabled) { background: var(--gn-press); }
  &:focus-visible { outline: 2px solid var(--gn-accent); outline-offset: 2px; }
  &:disabled { opacity: 0.45; cursor: not-allowed; }

  // ligado: azul tingido; o mouse em cima aumenta o tingido, a borda não muda
  &[aria-pressed='true'] {
    color: var(--gn-t-accent);
    border-color: color-mix(in srgb, var(--gn-accent) 40%, var(--gn-border));
    background: color-mix(in srgb, var(--gn-accent) 16%, transparent);
    .gn-chip__count { color: inherit; }
    &:hover:not(:disabled) { color: var(--gn-t-accent); background: color-mix(in srgb, var(--gn-accent) 22%, transparent); }
  }

  // filtro aplicado: não é clicável inteiro, só o ×
  &--tag { cursor: default; padding-right: 2px; background: var(--gn-surface-2); color: var(--gn-text); }
  &--tag:hover:not(:disabled), &--tag:active:not(:disabled) { background: var(--gn-surface-2); color: var(--gn-text); }
  & .gn-chip__x.gn-btn { min-width: 20px; min-height: 20px; border-radius: 999px; }
}
</style>
