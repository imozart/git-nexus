<script setup lang="ts">
// Selo (#406): fundo tingido e sem borda; o tom diz o tipo sem gritar. Texto no tom "de texto" (--gn-t-*), que passa de 4,5:1 sobre o
// próprio tingido em qualquer camada (palette.test.ts confere). Ícone opcional antes do texto (decorativo: o texto é quem fala).
// Tons: neutral | accent | success | warn | danger | merge | teal. Letra de estado de arquivo (M, A, D, R): GnStatusLetter.
import GnIcon from './GnIcon.vue';
import type { GnIconName } from './icons';

export type GnBadgeTone = 'neutral' | 'accent' | 'success' | 'warn' | 'danger' | 'merge' | 'teal';

withDefaults(defineProps<{ tone?: GnBadgeTone; icon?: GnIconName }>(), { tone: 'neutral', icon: undefined });
</script>

<template>
  <span class="gn-badge" :class="`gn-badge--${tone}`"><GnIcon v-if="icon" :name="icon" class="gn-badge__icon" /><slot /></span>
</template>

<style scoped lang="scss">
.gn-badge {
  // --bt: cor do tingido · o texto vem do token de texto do mesmo tom
  --bt: var(--gn-muted);
  display: inline-flex;
  align-items: center;
  vertical-align: middle; // com ícone no começo, a linha de base do inline-flex seria a borda do svg e a linha do texto cresceria (#407)
  gap: var(--gn-space-1);
  padding: 0 6px;
  border-radius: var(--gn-radius-sm);
  font-size: var(--gn-fs-detail);
  font-weight: var(--gn-fw-label);
  line-height: 18px;
  color: var(--gn-text-2);
  background: color-mix(in srgb, var(--bt) 16%, transparent);
  white-space: nowrap;

  &__icon { width: 12px; height: 12px; }

  &--accent { --bt: var(--gn-accent); color: var(--gn-t-accent); }
  &--success { --bt: var(--gn-success); color: var(--gn-t-green); }
  &--warn { --bt: var(--gn-warn); color: var(--gn-t-amber); }
  &--danger { --bt: var(--gn-danger); color: var(--gn-t-red); }
  &--merge { --bt: var(--gn-merge); color: var(--gn-t-purple); }
  &--teal { --bt: var(--gn-teal); color: var(--gn-t-teal); }
}
</style>
