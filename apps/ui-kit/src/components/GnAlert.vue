<script setup lang="ts">
// Nota na linha (#421, parte 2): o erro de uma ação (o que o usuário pediu e não deu certo) ou um aviso, sempre do mesmo jeito: ícone do tom,
// a mensagem (slot padrão), as ações (slot `actions`: "Tentar de novo", "Ver o log") e, com `dismissLabel`, o X para fechar.
// O erro de CARREGAR uma área não é nota: a área inteira vira o estado de erro (GnEmptyState com tone danger).
// `danger` é anunciado como alerta; `warn` e `info`, como status (não interrompem o leitor de tela).
import GnIcon from './GnIcon.vue';
import GnIconButton from './GnIconButton.vue';
import type { GnIconName } from './icons';

export type GnAlertTone = 'danger' | 'warn' | 'info';

const props = withDefaults(
  defineProps<{
    tone?: GnAlertTone;
    /** O nome acessível do X ("Fechar o aviso"). Sem ele, a nota não tem X. */
    dismissLabel?: string;
  }>(),
  { tone: 'danger', dismissLabel: undefined },
);
defineEmits<{ dismiss: [] }>();

const ICON: Record<GnAlertTone, GnIconName> = { danger: 'alert', warn: 'alert', info: 'info' };
</script>

<template>
  <div class="gn-alert" :class="`gn-alert--${props.tone}`" :role="props.tone === 'danger' ? 'alert' : 'status'">
    <span class="gn-alert__icon" aria-hidden="true"><GnIcon :name="ICON[props.tone]" /></span>
    <div class="gn-alert__body">
      <p class="gn-alert__msg"><slot /></p>
      <div v-if="$slots.actions" class="gn-alert__actions"><slot name="actions" /></div>
    </div>
    <GnIconButton v-if="props.dismissLabel" class="gn-alert__x" icon="x" size="sm" :label="props.dismissLabel" @click="$emit('dismiss')" />
  </div>
</template>

<style scoped lang="scss">
.gn-alert {
  --at: var(--gn-danger);
  --ai: var(--gn-t-red);
  display: flex;
  align-items: flex-start;
  gap: var(--gn-space-2);
  margin: var(--gn-space-2) 0;
  padding: 8px 10px;
  border: 1px solid color-mix(in srgb, var(--at) 45%, transparent);
  border-radius: var(--gn-radius);
  background: color-mix(in srgb, var(--at) 10%, var(--gn-surface));

  &__icon { --gn-icon-size: var(--gn-icon); display: inline-flex; padding-top: 1px; color: var(--ai); flex: none; }
  &__body { flex: 1; min-width: 0; }
  &__msg { margin: 0; font-size: var(--gn-fs-body); line-height: 1.5; color: var(--gn-text); white-space: pre-wrap; overflow-wrap: anywhere; }
  &__actions { display: flex; flex-wrap: wrap; gap: var(--gn-space-2); margin-top: 6px; }
  &__x { flex: none; margin: -4px -6px -4px 0; }

  &--warn { --at: var(--gn-warn); --ai: var(--gn-t-amber); }
  &--info { --at: var(--gn-accent); --ai: var(--gn-accent); }
}
</style>
