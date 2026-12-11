<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue';
import { GnIcon } from '@git-nexus/ui-kit';

export interface MenuItem {
  id: string;
  label?: string;
  danger?: boolean;
  disabled?: boolean;
  separator?: boolean;
  /** Item de marcar (ex.: coluna visível): vira menuitemcheckbox, com o ícone de marcado à esquerda. `undefined` = item comum. */
  checked?: boolean;
}

/**
 * `above`: o menu abre de dentro de um diálogo (acima dele, na camada dos diálogos).
 * `focusFirst`: menu aberto por um botão (não pelo botão direito): o foco vai para o primeiro item, e volta ao botão ao fechar. As setas, Home e End
 * percorrem os itens habilitados em qualquer menu em que o foco já esteja.
 * `grid`: os itens ficam numa grade com esse número de colunas, em tamanho maior (a lista de emojis). As setas andam nas duas direções;
 * separador e item desligado ocupam a linha inteira.
 */
const props = defineProps<{ x: number; y: number; items: MenuItem[]; above?: boolean; focusFirst?: boolean; grid?: number }>();
const emit = defineEmits<{ (e: 'select', id: string): void; (e: 'close'): void }>();

const el = ref<HTMLDivElement>();
const pos = ref({ left: props.x, top: props.y });

function onOutside(ev: MouseEvent) {
  if (el.value && !el.value.contains(ev.target as Node)) emit('close');
}
const enabled = () => [...(el.value?.querySelectorAll<HTMLButtonElement>('button.ctx__item:not(:disabled)') ?? [])];
const opener = document.activeElement as HTMLElement | null;
function onKey(ev: KeyboardEvent) {
  if (ev.key === 'Escape') emit('close');
  else if (['ArrowDown', 'ArrowUp', 'Home', 'End', ...(props.grid ? ['ArrowLeft', 'ArrowRight'] : [])].includes(ev.key) && el.value?.contains(document.activeElement)) {
    const list = enabled();
    if (!list.length) return;
    ev.preventDefault();
    const i = list.indexOf(document.activeElement as HTMLButtonElement);
    // na grade, ↑ e ↓ pulam uma linha (sem passar das pontas); ← e → andam um
    const step = props.grid && (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') ? props.grid : 1;
    const fwd = ev.key === 'ArrowDown' || ev.key === 'ArrowRight';
    const next =
      ev.key === 'Home' ? 0
      : ev.key === 'End' ? list.length - 1
      : step > 1 ? Math.max(0, Math.min(list.length - 1, i + (fwd ? step : -step)))
      : fwd ? (i + 1) % list.length
      : (i - 1 + list.length) % list.length;
    list[next]!.focus();
  }
}
const close = () => emit('close');

onMounted(async () => {
  document.addEventListener('mousedown', onOutside, true);
  document.addEventListener('keydown', onKey);
  window.addEventListener('blur', close);
  window.addEventListener('resize', close);
  window.addEventListener('wheel', close, { passive: true });
  await nextTick();
  // mantém o menu dentro da janela
  const r = el.value?.getBoundingClientRect();
  if (r) pos.value = { left: Math.max(4, Math.min(props.x, innerWidth - r.width - 4)), top: Math.max(4, Math.min(props.y, innerHeight - r.height - 4)) };
  if (props.focusFirst) enabled()[0]?.focus();
});
onBeforeUnmount(() => {
  if (props.focusFirst && el.value?.contains(document.activeElement)) opener?.focus?.();
  document.removeEventListener('mousedown', onOutside, true);
  document.removeEventListener('keydown', onKey);
  window.removeEventListener('blur', close);
  window.removeEventListener('resize', close);
  window.removeEventListener('wheel', close);
});
</script>

<template>
  <Teleport to="body">
    <div ref="el" class="ctx" :class="{ 'ctx--above': above, 'ctx--grid': grid }" role="menu" :style="{ left: pos.left + 'px', top: pos.top + 'px', ...(grid ? { gridTemplateColumns: `repeat(${grid}, auto)` } : {}) }" @contextmenu.prevent>
      <template v-for="(it, i) in items" :key="i">
        <div v-if="it.separator" class="ctx__sep" />
        <button
          v-else
          class="ctx__item"
          :class="{ 'ctx__item--danger': it.danger, 'ctx__item--wide': grid && it.disabled }"
          type="button"
          :data-id="it.id"
          :role="it.checked === undefined ? 'menuitem' : 'menuitemcheckbox'"
          :aria-checked="it.checked"
          :disabled="it.disabled"
          @click="emit('select', it.id)"
        >
          <span v-if="items.some((x) => x.checked !== undefined)" class="ctx__check"><GnIcon v-if="it.checked" name="check" /></span>{{ it.label }}
        </button>
      </template>
    </div>
  </Teleport>
</template>

<style scoped lang="scss">
.ctx {
  position: fixed;
  z-index: var(--gn-z-popover);
  min-width: 240px;
  padding: 4px;
  background: var(--gn-surface-2);
  border: 1px solid var(--gn-border);
  border-radius: var(--gn-radius-lg);
  box-shadow: var(--gn-shadow-md);
  animation: gn-fade-in var(--gn-enter) ease-out;
  &__sep { height: 1px; margin: 4px 6px; background: var(--gn-divider); }
  // item (#406): o mouse em cima clareia o fundo (nada de azul sólido); o foco do teclado também, com o anel azul; o destrutivo fica vermelho tingido
  &__check { display: inline-flex; width: 16px; margin-right: 8px; vertical-align: middle; color: var(--gn-accent); }

  &__item {
    display: block;
    width: 100%;
    min-height: var(--gn-row);
    text-align: left;
    padding: 0 var(--gn-space-3);
    background: none;
    border: none;
    border-radius: var(--gn-radius-sm);
    color: var(--gn-text);
    font: inherit;
    cursor: pointer;
    &:hover:not(:disabled), &:focus-visible { background: var(--gn-hover); }
    &:focus-visible { outline: 2px solid var(--gn-accent); outline-offset: -2px; }
    &:disabled { opacity: 0.4; cursor: default; }
    &--danger {
      color: var(--gn-t-red);
      &:hover:not(:disabled), &:focus-visible { background: color-mix(in srgb, var(--gn-danger) 16%, var(--gn-surface-2)); }
    }
  }
}
/* em grade (a lista de emojis): cada item é uma casa quadrada, com o símbolo maior */
.ctx--grid {
  display: grid; gap: 2px; min-width: 0;
  .ctx__item { width: 36px; height: 36px; padding: 0; text-align: center; font-size: 20px; line-height: 36px; }
  .ctx__item--wide { grid-column: 1 / -1; width: auto; height: auto; padding: 4px 8px; font-size: 12px; line-height: 1.4; text-align: left; }
  .ctx__sep { grid-column: 1 / -1; }
}
/* aberto de dentro de um diálogo: acima dele (regra de camadas do GnDialog) */
.ctx--above { z-index: calc(var(--gn-z-dialog) + 1); }
</style>
