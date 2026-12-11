<script setup lang="ts">
// Botão dividido (#406): a ação principal à esquerda e, colada nela, a seta ▾ que abre as variações (ex.: "Publicar branch" + "Publicar sem
// verificar"). As duas metades são GnButton com o mesmo tipo, tom e tamanho, num grupo com nome para o leitor de tela. O kit não desenha o
// menu: o app ouve `menu` e abre o ContextMenu ou o painel que quiser, ancorado no elemento que o evento traz.
// Atributos soltos (data-testid, aria-busy...) vão para a ação principal; os da seta entram por `menuAttrs`.
import GnButton, { type GnButtonSize, type GnTone } from './GnButton.vue';
import GnButtonGroup from './GnButtonGroup.vue';
import GnIcon from './GnIcon.vue';
import GnTooltip from './GnTooltip.vue';

defineOptions({ inheritAttrs: false });

withDefaults(
  defineProps<{
    /** Nome da seta (obrigatório: ela não tem texto). Vira o aria-label e a dica. */
    menuLabel: string;
    /** Nome do grupo para o leitor de tela (padrão: nenhum, o texto da ação já diz). */
    label?: string;
    variant?: 'primary' | 'ghost' | 'danger';
    tone?: GnTone;
    size?: GnButtonSize;
    disabled?: boolean;
    /** O menu está aberto (aria-expanded da seta). */
    expanded?: boolean;
    /** O que a seta abre: um menu (padrão) ou um painel (dialog). */
    popup?: 'menu' | 'dialog';
    menuAttrs?: Record<string, string>;
  }>(),
  { label: undefined, variant: undefined, tone: undefined, size: 'md', disabled: false, expanded: false, popup: 'menu', menuAttrs: () => ({}) },
);
const emit = defineEmits<{ (e: 'click', ev: MouseEvent): void; (e: 'menu', anchor: HTMLElement): void }>();
</script>

<template>
  <GnButtonGroup class="gn-split" :label="label">
    <GnButton v-bind="$attrs" :variant="variant" :tone="tone" :size="size" :disabled="disabled" @click="emit('click', $event)"><slot /></GnButton>
    <GnButton
      v-bind="menuAttrs"
      class="gn-split__menu"
      :variant="variant"
      :tone="tone"
      :size="size"
      :disabled="disabled"
      :aria-label="menuLabel"
      :aria-haspopup="popup"
      :aria-expanded="expanded"
      @click="emit('menu', $event.currentTarget as HTMLElement)"
    >
      <GnIcon name="chevron-down" />
      <GnTooltip :text="menuLabel" />
    </GnButton>
  </GnButtonGroup>
</template>

<style scoped lang="scss">
// a seta é estreita (só o ícone) e um fio separa as metades; no principal sólido o fio é a cor do texto a 35%
.gn-split__menu.gn-btn { padding: 0 var(--gn-space-1); justify-content: center; }
.gn-split :deep(.gn-btn--solid + .gn-btn--solid) { border-left-color: color-mix(in srgb, var(--on-tone) 35%, transparent); }
</style>
