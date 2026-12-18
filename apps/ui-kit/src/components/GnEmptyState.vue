<script setup lang="ts">
// Estado de uma área sem conteúdo (#421): lista vazia, erro ao carregar, algo que falta (sem Git, sem conta). Sempre diz o que houve e o que fazer:
// ícone de 20 px num quadrado, título curto, uma frase e as ações (slot padrão), com o atalho da ação principal embaixo.
// `tone`: neutral (vazio), danger (erro: é anunciado como alerta), warn (falta algo para funcionar). `compact`: para barras laterais e painéis estreitos.
import GnIcon from './GnIcon.vue';
import type { GnIconName } from './icons';

export type GnEmptyTone = 'neutral' | 'danger' | 'warn';

withDefaults(
  defineProps<{
    icon: GnIconName;
    /** O título curto (o nome `title` viraria a dica nativa do navegador). */
    heading: string;
    /** A frase de baixo: o que fazer, ou o que continua funcionando. O slot `text` substitui (para texto com marcação). */
    text?: string;
    tone?: GnEmptyTone;
    /** O atalho da ação principal, já no formato de tela (`Ctrl Shift S`). */
    shortcut?: string;
    compact?: boolean;
  }>(),
  { text: undefined, tone: 'neutral', shortcut: undefined, compact: false },
);
</script>

<template>
  <div class="gn-empty" :class="[`gn-empty--${tone}`, { 'gn-empty--compact': compact }]" :role="tone === 'danger' ? 'alert' : 'status'">
    <span class="gn-empty__icon" aria-hidden="true"><GnIcon :name="icon" /></span>
    <p class="gn-empty__title">{{ heading }}</p>
    <p v-if="text || $slots.text" class="gn-empty__text"><slot name="text">{{ text }}</slot></p>
    <div v-if="$slots.default" class="gn-empty__actions"><slot /></div>
    <kbd v-if="shortcut" class="gn-empty__kbd">{{ shortcut }}</kbd>
  </div>
</template>

<style scoped lang="scss">
.gn-empty {
  // --et: cor do tingido do quadrado · o ícone usa o token de texto do mesmo tom
  --et: var(--gn-muted);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--gn-space-2);
  margin: 0 auto;
  padding: var(--gn-space-5) var(--gn-space-4);
  max-width: 420px;
  text-align: center;

  &__icon {
    --gn-icon-size: var(--gn-icon-lg);
    display: inline-grid;
    place-items: center;
    width: 44px;
    height: 44px;
    margin-bottom: var(--gn-space-1);
    border-radius: var(--gn-radius-lg);
    color: var(--gn-text-2);
    background: color-mix(in srgb, var(--et) 16%, var(--gn-surface-2));
  }
  &__title { margin: 0; font-size: var(--gn-fs-label); font-weight: var(--gn-fw-section); color: var(--gn-text); }
  &__text { margin: 0; font-size: var(--gn-fs-body); line-height: 1.5; color: var(--gn-muted); overflow-wrap: anywhere; }
  &__actions { display: flex; flex-wrap: wrap; justify-content: center; gap: var(--gn-space-2); margin-top: var(--gn-space-1); }
  &__kbd {
    padding: 0 6px;
    font-size: var(--gn-fs-detail);
    line-height: 18px;
    color: var(--gn-muted);
    border: 1px solid var(--gn-border);
    border-radius: var(--gn-radius-sm);
  }

  &--danger { --et: var(--gn-danger); .gn-empty__icon { color: var(--gn-t-red); } }
  &--warn { --et: var(--gn-warn); .gn-empty__icon { color: var(--gn-t-amber); } }

  &--compact {
    gap: 6px;
    padding: var(--gn-space-4) var(--gn-space-3);
    .gn-empty__icon { width: 32px; height: 32px; border-radius: var(--gn-radius); --gn-icon-size: var(--gn-icon); }
  }
}
</style>
