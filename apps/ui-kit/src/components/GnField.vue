<script setup lang="ts">
// Campo com rótulo (#406): o rótulo em cima, o controle no meio (slot) e, embaixo, a dica ou o motivo do erro. Liga o rótulo ao controle
// (`for`/`id`), marca `aria-invalid` e aponta `aria-describedby` para o texto de baixo: o leitor de tela lê o motivo ao entrar no campo.
// O controle recebe as ligações pelo slot: `<GnField v-slot="f" label="Título" :error="erro"><input v-bind="f.attrs" v-model="x" /></GnField>`.
// Aparência (tokens.scss, vale para todo input do app): borda clara em repouso, anel azul no foco, vermelho com aria-invalid.
import { computed, useId } from 'vue';

const props = withDefaults(defineProps<{ label: string; error?: string; hint?: string; id?: string }>(), { error: '', hint: '', id: undefined });

const auto = useId();
const inputId = computed(() => props.id ?? `gn-field-${auto}`);
const msgId = computed(() => `${inputId.value}-msg`);
const message = computed(() => props.error || props.hint);
const attrs = computed(() => ({
  id: inputId.value,
  'aria-invalid': props.error ? ('true' as const) : undefined,
  'aria-describedby': message.value ? msgId.value : undefined,
}));
</script>

<template>
  <div class="gn-field" :data-invalid="error ? 'true' : undefined">
    <label class="gn-field__label" :for="inputId">{{ label }}</label>
    <slot :attrs="attrs" />
    <p v-if="message" :id="msgId" class="gn-field__msg" :class="{ 'gn-field__msg--error': !!error }" :role="error ? 'alert' : undefined">{{ message }}</p>
  </div>
</template>

<style scoped lang="scss">
.gn-field {
  display: flex;
  flex-direction: column;
  gap: var(--gn-space-1);
  min-width: 0;
  &__label { font-size: var(--gn-fs-label); font-weight: var(--gn-fw-label); color: var(--gn-text-2); }
  &__msg { margin: 0; font-size: var(--gn-fs-detail); color: var(--gn-muted); }
  &__msg--error { color: var(--gn-danger); }
}
</style>
