<script setup lang="ts" generic="T extends string | number">
// Seletor segmentado: escolhe UMA opção entre poucas ("Tudo | Pendente | No commit", "Lado a lado | Unificado"). É filtro/visão, não ação:
// a opção escolhida fica EM RELEVO (#406: um degrau de camada acima do trilho, com sombra curta), nunca no azul sólido do botão principal. Uma única cópia do estilo e do
// comportamento (v-model, teclado, aria) no lugar do CSS repetido em cada tela.
export interface GnSegment<V = string | number> {
  value: V;
  label: string;
  /** Tooltip da opção (ex.: o que ela compara). */
  title?: string;
  disabled?: boolean;
  /** Só o ícone (#412): o `label` vira o nome acessível e a dica. */
  icon?: GnIconName;
}

import { nextTick, ref } from 'vue';
import GnIcon from './GnIcon.vue';
import GnTooltip from './GnTooltip.vue';
import type { GnIconName } from './icons';

const props = defineProps<{ modelValue: T; options: GnSegment<T>[]; ariaLabel?: string; title?: string }>();
const emit = defineEmits<{ (e: 'update:modelValue', value: T): void }>();

const root = ref<HTMLElement>();

/** Setas movem a seleção para a opção vizinha habilitada (padrão de grupo de rádio); o foco acompanha a seleção, para a seta seguinte continuar dali. */
function onKey(e: KeyboardEvent, i: number) {
  const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
  if (!step) return;
  e.preventDefault();
  const n = props.options.length;
  for (let k = 1; k <= n; k++) {
    const next = props.options[(i + step * k + n * k) % n];
    if (next && !next.disabled) {
      emit('update:modelValue', next.value);
      void nextTick(() => root.value?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus());
      return;
    }
  }
}
</script>

<template>
  <span ref="root" class="gn-seg" role="radiogroup" :aria-label="ariaLabel">
    <button
      v-for="(o, i) in options"
      :key="String(o.value)"
      type="button"
      role="radio"
      class="gn-seg__opt"
      :class="{ 'gn-seg__opt--on': o.value === modelValue, 'gn-seg__opt--icon': !!o.icon }"
      :aria-checked="o.value === modelValue"
      :aria-label="o.icon ? o.label : undefined"
      :tabindex="o.value === modelValue ? 0 : -1"
      :disabled="o.disabled"
      @click="emit('update:modelValue', o.value)"
      @keydown="onKey($event, i)"
    >
      <GnIcon v-if="o.icon" :name="o.icon" />
      <template v-else>{{ o.label }}</template>
      <GnTooltip :text="o.title ?? (o.icon ? o.label : (title ?? ''))" />
    </button>
  </span>
</template>

<style scoped lang="scss">
.gn-seg {
  display: inline-flex;
  gap: 2px;
  padding: 2px;
  border: 1px solid var(--gn-border);
  border-radius: var(--gn-radius);
  background: var(--gn-chrome);

  &__opt {
    min-height: 20px;
    padding: 0 10px;
    font: inherit;
    font-size: var(--gn-fs-label);
    font-weight: var(--gn-fw-label);
    color: var(--gn-muted);
    background: none;
    border: none;
    border-radius: var(--gn-radius-sm);
    cursor: pointer;
    transition: background var(--gn-motion-fast), color var(--gn-motion-fast);
    &:hover:not(:disabled):not(.gn-seg__opt--on) { color: var(--gn-text); background: var(--gn-hover); }
    &:disabled { opacity: 0.45; cursor: not-allowed; }
    &:focus-visible { outline: 2px solid var(--gn-accent); outline-offset: -2px; }
    // só o ícone (#412): quadrada, o ícone no centro
    &--icon { display: inline-flex; align-items: center; justify-content: center; padding: 0 6px; :deep(svg) { width: 14px; height: 14px; } }
    // escolhida: em relevo (camada elevada sobre o trilho e contorno de 1 px com um fio mais forte embaixo), texto na cor principal
    &--on {
      color: var(--gn-text);
      background: var(--gn-surface-2);
      box-shadow: 0 0 0 1px var(--gn-border), 0 1px 0 1px var(--gn-press);
    }
  }
}
</style>
