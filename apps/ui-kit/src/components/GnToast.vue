<script setup lang="ts">
// Um aviso que some sozinho (#421, parte 3): ícone do tom, a frase, a linha de baixo, UMA ação (Desfazer, Fazer pull, Ver saída) e o X.
// Só a aparência: quem decide o tempo, a pilha e onde fica é o app (a fila única no canto da tela). `danger` é anunciado como alerta; os outros, como status.
import GnButton from './GnButton.vue';
import GnIcon from './GnIcon.vue';
import GnIconButton from './GnIconButton.vue';
import type { GnIconName } from './icons';

export type GnToastTone = 'success' | 'info' | 'warn' | 'danger';

const props = withDefaults(
  defineProps<{
    tone?: GnToastTone;
    /** A frase principal (o nome `title` viraria a dica nativa do navegador). */
    heading: string;
    text?: string;
    actionLabel?: string;
    /** O nome acessível do X ("Fechar o aviso"). */
    closeLabel: string;
  }>(),
  { tone: 'info', text: undefined, actionLabel: undefined },
);
defineEmits<{ action: []; close: [] }>();

const ICON: Record<GnToastTone, GnIconName> = { success: 'success', info: 'info', warn: 'alert', danger: 'alert' };
</script>

<template>
  <div class="gn-toast" :class="`gn-toast--${props.tone}`" :role="props.tone === 'danger' ? 'alert' : 'status'">
    <span class="gn-toast__icon" aria-hidden="true"><GnIcon :name="ICON[props.tone]" /></span>
    <div class="gn-toast__body">
      <p class="gn-toast__title">{{ props.heading }}</p>
      <p v-if="props.text" class="gn-toast__text">{{ props.text }}</p>
    </div>
    <GnButton v-if="props.actionLabel" class="gn-toast__action" size="sm" variant="ghost" tone="accent" data-testid="toast-action" @click="$emit('action')">{{ props.actionLabel }}</GnButton>
    <GnIconButton class="gn-toast__x" icon="x" size="sm" :label="props.closeLabel" data-testid="toast-close" @click="$emit('close')" />
  </div>
</template>

<style scoped lang="scss">
.gn-toast {
  --tt: var(--gn-accent);
  display: flex;
  align-items: flex-start;
  gap: 10px;
  width: min(380px, calc(100vw - 32px));
  padding: 10px 8px 10px 12px;
  border: 1px solid var(--gn-border);
  border-radius: var(--gn-radius-lg);
  background: var(--gn-surface);
  box-shadow: var(--gn-shadow-lg);
  pointer-events: auto;

  &__icon { --gn-icon-size: var(--gn-icon); display: inline-flex; padding-top: 2px; color: var(--tt); flex: none; }
  &__body { flex: 1; min-width: 0; }
  &__title { margin: 0; font-size: var(--gn-fs-body); font-weight: var(--gn-fw-section); line-height: 1.45; color: var(--gn-text); overflow-wrap: anywhere; }
  &__text { margin: 2px 0 0; font-size: var(--gn-fs-detail); line-height: 1.45; color: var(--gn-muted); overflow-wrap: anywhere; }
  &__action { flex: none; align-self: center; }
  &__x { flex: none; align-self: center; }

  &--success { --tt: var(--gn-success); }
  &--warn { --tt: var(--gn-t-amber); }
  &--danger { --tt: var(--gn-t-red); }
}
</style>
