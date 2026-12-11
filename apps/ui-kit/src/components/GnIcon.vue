<script setup lang="ts">
// Ícone decorativo (aria-hidden): o texto ou o rótulo do botão que o contém é quem fala. Herda a cor do texto (`currentColor`).
// Desenhos da Tabler (icons.ts, gerado por scripts/sync-icons.mjs), traço 1,75. Tamanho: 16 px em barras, botões e listas (padrão, --gn-icon);
// 20 px em cartões e estados vazios (--gn-icon-lg, ou a prop `size`). Quem contém o ícone pode trocar o padrão pela variável --gn-icon-size.
import { ICONS, type GnIconName } from './icons';

withDefaults(defineProps<{ name: GnIconName; size?: number }>(), { size: undefined });
</script>

<template>
  <svg
    class="gn-icon"
    :data-icon="name"
    viewBox="0 0 24 24"
    :width="size"
    :height="size"
    fill="none"
    stroke="currentColor"
    stroke-width="1.75"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
    focusable="false"
  >
    <path v-for="d in ICONS[name]" :key="d" :d="d" />
  </svg>
</template>

<style scoped lang="scss">
.gn-icon { width: var(--gn-icon-size, var(--gn-icon)); height: var(--gn-icon-size, var(--gn-icon)); flex: none; vertical-align: middle; } // no meio de um texto, alinha com as letras; em flex, vale o align-items
</style>
