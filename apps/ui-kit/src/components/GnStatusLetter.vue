<script setup lang="ts">
// Letra de estado de arquivo (#406) num quadrado tingido de 16 px: M alterado (azul), A novo e + não rastreado (verde), D apagado (vermelho),
// R renomeado e C copiado (roxo), T tipo trocado e ! em conflito (âmbar). Mesma receita do GnBadge: fundo do tom a 16% e texto no tom de texto (--gn-t-*).
// Quem usa diz o estado por extenso em volta (aria-label da linha ou dica): a letra sozinha não basta para o leitor de tela.
import { computed } from 'vue';

const props = defineProps<{ letter: string }>();

/** Letra mostrada: o `?` do Git (não rastreado) aparece como `+`, e o `U` (conflito) como `!`. */
const shown = computed(() => (props.letter === '?' ? '+' : props.letter === 'U' ? '!' : props.letter));
const TONES: Record<string, string> = { M: 'accent', A: 'success', '+': 'success', D: 'danger', R: 'merge', C: 'merge', T: 'warn', '!': 'warn' };
const tone = computed(() => TONES[shown.value] ?? 'neutral');
</script>

<template>
  <span class="gn-st" :data-tone="tone" :data-letter="shown">{{ shown }}</span>
</template>

<style scoped lang="scss">
.gn-st {
  --bt: var(--gn-muted);
  width: 16px;
  height: 16px;
  display: inline-grid;
  place-items: center;
  flex-shrink: 0;
  border-radius: var(--gn-radius-sm);
  font: 700 10px/1 var(--gn-font-code);
  color: var(--gn-text-2);
  background: color-mix(in srgb, var(--bt) 16%, transparent);

  &[data-tone='accent'] { --bt: var(--gn-accent); color: var(--gn-t-accent); }
  &[data-tone='success'] { --bt: var(--gn-success); color: var(--gn-t-green); }
  &[data-tone='danger'] { --bt: var(--gn-danger); color: var(--gn-t-red); }
  &[data-tone='merge'] { --bt: var(--gn-merge); color: var(--gn-t-purple); }
  &[data-tone='warn'] { --bt: var(--gn-warn); color: var(--gn-t-amber); }
}
</style>
