<script setup lang="ts">
export interface GnTab {
  id: string;
  title: string;
  subtitle?: string;
  closable?: boolean;
  /** Ponto de cor ao lado do título (um aviso que a pessoa ainda não viu). */
  dot?: 'danger' | 'success' | 'accent';
  /** O que o ponto quer dizer, em palavras: entra no nome da aba para o leitor de tela. */
  dotLabel?: string;
}

const props = defineProps<{ tabs: GnTab[]; modelValue: string }>();
const emit = defineEmits<{
  (e: 'update:modelValue', id: string): void;
  (e: 'close', id: string): void;
}>();

/** Teclado (padrão de abas): setas, Home e End trocam de aba e levam o foco; Enter e espaço ativam. Só a aba ativa entra na ordem do Tab
 * (sem aba ativa, por exemplo com a tela inicial na frente, entra a primeira: a faixa nunca fica fora do teclado). */
function onKey(e: KeyboardEvent, i: number): void {
  if (e.target !== e.currentTarget) return; // teclas do botão de fechar não trocam de aba
  const n = props.tabs.length;
  const to = e.key === 'ArrowRight' ? (i + 1) % n : e.key === 'ArrowLeft' ? (i - 1 + n) % n : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : e.key === 'Enter' || e.key === ' ' ? i : -1;
  if (to < 0) return;
  e.preventDefault();
  emit('update:modelValue', props.tabs[to]!.id);
  ((e.currentTarget as HTMLElement).parentElement?.children[to] as HTMLElement | undefined)?.focus();
}
</script>

<template>
  <div class="gn-tabs" role="tablist">
    <div
      v-for="(t, i) in tabs"
      :key="t.id"
      class="gn-tab"
      :class="{ 'gn-tab--active': t.id === modelValue }"
      role="tab"
      :aria-selected="t.id === modelValue"
      :tabindex="t.id === modelValue || (i === 0 && !tabs.some((x) => x.id === modelValue)) ? 0 : -1"
      @keydown="onKey($event, i)"
      @click="emit('update:modelValue', t.id)"
      @auxclick.middle.prevent="t.closable && emit('close', t.id)"
    >
      <span v-if="t.dot" class="gn-tab__dot" :data-tone="t.dot" aria-hidden="true" data-testid="tab-dot" />
      <span class="gn-tab__title">{{ t.title }}</span>
      <span v-if="t.subtitle" class="gn-tab__sub">{{ t.subtitle }}</span>
      <span v-if="t.dot && t.dotLabel" class="gn-tab__sr">{{ t.dotLabel }}</span>
      <button
        v-if="t.closable"
        class="gn-tab__close"
        type="button"
        :aria-label="`Fechar ${t.title}`"
        @click.stop="emit('close', t.id)"
      >
        ×
      </button>
    </div>
  </div>
</template>

<style scoped lang="scss">
// Abas (#406): texto sobre a barra e um sublinhado azul de 2 px na escolhida; sem caixa em volta. O mouse em cima clareia o texto e o fundo.
.gn-tabs {
  display: flex;
  gap: 2px;
  overflow-x: auto;
  overflow-y: hidden; // só rolagem lateral: sem isto, a barra de rolagem vertical aparecia no fim da faixa quando a aba passava 1 px da altura
  background: var(--gn-bg);
  border-bottom: 1px solid var(--gn-border);
  padding: 0 var(--gn-space-2);
}
.gn-tab {
  display: flex;
  align-items: center;
  gap: var(--gn-space-2);
  min-height: var(--gn-row-lg);
  padding: 0 var(--gn-space-3);
  margin-bottom: -1px; // o sublinhado cobre a linha da barra
  border-bottom: 2px solid transparent;
  border-radius: var(--gn-radius-sm) var(--gn-radius-sm) 0 0;
  color: var(--gn-muted);
  font-weight: var(--gn-fw-label);
  cursor: pointer;
  white-space: nowrap;
  user-select: none;
  transition: color var(--gn-motion-fast), background var(--gn-motion-fast), border-color var(--gn-motion-fast);

  &:hover { color: var(--gn-text); background: var(--gn-hover); }
  &:focus-visible { outline: 2px solid var(--gn-accent); outline-offset: -2px; }
  // escolhida: o fundo é o da barra (não se vê caixa), mas opaco, para a aba continuar legível com o material da janela ligado
  &--active {
    background: var(--gn-bg);
    color: var(--gn-text);
    font-weight: var(--gn-fw-section);
    border-bottom-color: var(--gn-accent);
  }
  &__sub { font-size: var(--gn-fs-detail); font-weight: var(--gn-fw-detail); color: var(--gn-muted); }
  &__dot {
    flex: none;
    width: 8px;
    height: 8px;
    margin-right: -2px;
    border-radius: 50%;
    background: var(--gn-accent);
    &[data-tone='danger'] { background: var(--gn-danger); }
    &[data-tone='success'] { background: var(--gn-success); }
  }
  &__sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
  &__close {
    display: inline-grid;
    place-items: center;
    width: 18px;
    height: 18px;
    padding: 0;
    background: none;
    border: none;
    color: inherit;
    font-size: 15px;
    line-height: 1;
    cursor: pointer;
    border-radius: var(--gn-radius-sm);
    &:hover { background: var(--gn-press); color: var(--gn-t-red); }
    &:focus-visible { outline: 2px solid var(--gn-accent); outline-offset: 0; }
  }
}
</style>
