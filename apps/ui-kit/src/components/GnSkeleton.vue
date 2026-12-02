<script setup lang="ts">
// O formato do que está carregando, no lugar de "Carregando…": reserva o mesmo espaço da lista real, então nada pula quando os dados chegam.
// É só desenho (aria-hidden): quem o usa põe `aria-busy` na lista e um texto para o leitor de tela (classe gn-sr).
import { computed } from 'vue';
import { skeletonWidth } from '../skeleton-core';

const props = withDefaults(
  defineProps<{
    /** line: uma linha de texto (a altura é a da linha de quem o contém); row: linhas de lista, com colunas; block: um retângulo. */
    variant?: 'line' | 'row' | 'block';
    rows?: number;
    /** Altura de cada linha (row) ou do retângulo (block), em px. */
    rowHeight?: number;
    /** Colunas da lista real (`grid-template-columns`), só no row; `cells` diz quantas. */
    columns?: string;
    cells?: number;
    /** Largura fixa (line); sem ela, cada linha tem um tamanho. */
    width?: string;
  }>(),
  { variant: 'line', rows: 1, rowHeight: 24, columns: undefined, cells: 1, width: undefined },
);
const style = computed(() => (props.variant === 'line' ? undefined : { height: `${props.rowHeight}px`, gridTemplateColumns: props.variant === 'row' ? props.columns : undefined }));
</script>

<template>
  <span class="gn-skel" :class="`gn-skel--${variant}`" aria-hidden="true">
    <span v-for="r in rows" :key="r" class="gn-skel__row" :style="style">
      <span v-for="c in variant === 'row' ? cells : 1" :key="c" class="gn-skel__cell">
        <span class="gn-skel__bar" :style="variant === 'block' ? undefined : { width: width ?? skeletonWidth(r, c) }" />
      </span>
    </span>
  </span>
</template>

<style scoped lang="scss">
.gn-skel {
  position: relative;
  display: block;
  overflow: hidden;
  // aparece só depois de um instante (o espaço já está reservado): uma carga rápida não pisca
  animation: gn-fade-in var(--gn-motion-base) ease-out var(--gn-motion-fast) both;
  // um reflexo só por cima de tudo; com movimento reduzido a duração do laço é 0 e ele fica fora da área
  &::after {
    content: '';
    position: absolute;
    inset: 0;
    transform: translateX(-100%);
    background: linear-gradient(90deg, transparent, color-mix(in srgb, var(--gn-text) 8%, transparent), transparent);
    animation: gn-shimmer var(--gn-motion-loop) linear infinite;
  }
  &__row { display: grid; align-items: center; column-gap: 8px; box-sizing: border-box; }
  &__cell { display: flex; align-items: center; min-width: 0; height: 100%; }
  &__bar { display: block; height: 0.75em; max-width: 100%; border-radius: 4px; background: color-mix(in srgb, var(--gn-muted) 26%, transparent); opacity: var(--gn-ind-opacity, 1); }
  // uma linha de texto: a mesma altura de linha do contêiner
  &--line { flex: 1; min-width: 0; }
  &--line &__row { height: 1lh; }
  &--row &__row { padding-right: 12px; }
  &--row &__cell { padding-left: 6px; }
  &--block &__bar { width: 100%; height: 100%; border-radius: var(--gn-radius); }
}
</style>
