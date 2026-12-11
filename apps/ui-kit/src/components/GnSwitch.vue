<script setup lang="ts">
// Interruptor (#406): liga/desliga uma preferência que vale na hora ("Avisar quando a CI falhar"). Por baixo é um <input type="checkbox">
// com role="switch": teclado (espaço), foco e leitor de tela vêm do navegador; o texto do rótulo é o nome do interruptor.
// Para escolher itens de uma lista (marcar arquivos, linhas), continue com a caixa de marcar comum.
defineProps<{ modelValue: boolean; disabled?: boolean }>();
const emit = defineEmits<{ (e: 'update:modelValue', on: boolean): void }>();
</script>

<template>
  <label class="gn-switch" :class="{ 'gn-switch--off': disabled }">
    <input
      class="gn-switch__input"
      type="checkbox"
      role="switch"
      :checked="modelValue"
      :aria-checked="modelValue"
      :disabled="disabled"
      @change="emit('update:modelValue', ($event.target as HTMLInputElement).checked)"
    />
    <span class="gn-switch__track" aria-hidden="true"><span class="gn-switch__thumb" /></span>
    <span class="gn-switch__text"><slot /></span>
  </label>
</template>

<style scoped lang="scss">
.gn-switch {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: var(--gn-space-2);
  cursor: pointer;
  &--off { opacity: 0.45; cursor: not-allowed; }

  // a caixa nativa fica por cima da trilha, invisível: o clique e o foco continuam nela
  &__input { position: absolute; left: 0; top: 50%; width: 30px; height: 18px; margin: -9px 0 0; padding: 0; opacity: 0; cursor: inherit; }
  &__track {
    flex: none;
    position: relative;
    width: 30px;
    height: 18px;
    border-radius: 999px;
    background: var(--gn-press);
    border: 1px solid var(--gn-border);
    transition: background var(--gn-motion-fast), border-color var(--gn-motion-fast);
  }
  &__thumb {
    position: absolute;
    top: 2px;
    left: 2px;
    width: 12px;
    height: 12px;
    border-radius: 50%;
    background: var(--gn-text-2);
    transition: transform var(--gn-motion-fast), background var(--gn-motion-fast);
  }
  &__input:checked + &__track { background: var(--gn-accent-solid); border-color: var(--gn-accent-solid); }
  &__input:checked + &__track &__thumb { transform: translateX(12px); background: var(--gn-on-accent); }
  &__input:focus-visible + &__track { outline: 2px solid var(--gn-accent); outline-offset: 2px; }
  &:hover &__input:not(:disabled):not(:checked) + &__track { background: var(--gn-hover); }
}
</style>
