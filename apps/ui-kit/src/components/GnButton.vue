<script setup lang="ts">
// Botão do app (#406): QUATRO TIPOS e CINCO ESTADOS.
//
// Tipos (prop `variant`):
//   principal  `variant="primary"`  preenchimento sólido: a ação que a pessoa veio fazer nesta tela (no máximo uma por área)
//   secundário (padrão, sem variant) sem fundo, com borda clara: o resto das ações
//   discreto   `variant="ghost"`    sem fundo nem borda até o mouse chegar: ações de apoio, repetidas em listas e barras
//   perigo     `variant="danger"`   fundo vermelho tingido: o que apaga ou desfaz sem volta (equivale a `tone="danger"`)
//
// Estados: normal, mouse em cima (o fundo CLAREIA, a borda NÃO muda: nunca vira azul), pressionado (o fundo escurece mais um degrau),
// foco do teclado (anel azul de 2 px, só no :focus-visible) e desligado (esmaecido, sem cursor de clique).
//
// `tone` é a COR, com o mesmo vocabulário do GnBadge (neutral | accent | success | warn | danger), e vale para os tipos:
//   sólido + tom   = principal colorido (verde ao concluir, âmbar ao reescrever histórico)
//   padrão + tom   = secundário tingido (accent: navegar ou consultar; success: confirmar; warn: atenção)
//   ghost + tom    = discreto colorido: texto na cor do tom, sem fundo até o mouse chegar (ex.: "Remover" em cada linha)
//
// Tamanhos: `sm` 24 px, `md` 28 px (padrão), `lg` 32 px. Ícone dentro do botão: `<GnIcon name="check" />` antes do texto.
// Só ícone: GnIconButton. Ação com menu (▾): GnSplitButton.
import { computed } from 'vue';

export type GnTone = 'neutral' | 'accent' | 'success' | 'warn' | 'danger';
export type GnButtonSize = 'sm' | 'md' | 'lg';

const props = withDefaults(
  defineProps<{
    variant?: 'primary' | 'ghost' | 'danger';
    tone?: GnTone;
    size?: GnButtonSize;
    disabled?: boolean;
    type?: 'button' | 'submit';
  }>(),
  { variant: undefined, tone: undefined, size: 'md', disabled: false, type: 'button' },
);

/** Sem `tone` explícito: `primary` é azul e `danger` é vermelho; o resto é neutro. */
const effectiveTone = computed<GnTone>(() => props.tone ?? (props.variant === 'danger' ? 'danger' : props.variant === 'primary' ? 'accent' : 'neutral'));
const solid = computed(() => props.variant === 'primary');
/** Discreto neutro: `ghost` sem cor. */
const ghost = computed(() => props.variant === 'ghost' && effectiveTone.value === 'neutral');
/** Discreto colorido: `ghost` com tom (só quando pedido de forma explícita). */
const ghostTone = computed(() => props.variant === 'ghost' && effectiveTone.value !== 'neutral');
/** O tipo, como dado: os testes de interface e o CSS das telas leem `data-kind` em vez de deduzir pelas classes. */
const kind = computed(() => (solid.value ? 'primary' : props.variant === 'ghost' ? 'subtle' : effectiveTone.value === 'danger' ? 'danger' : 'secondary'));
</script>

<template>
  <button
    class="gn-btn"
    :class="[`gn-btn--${size}`, `gn-btn--tone-${effectiveTone}`, { 'gn-btn--solid': solid, 'gn-btn--ghost': ghost, 'gn-btn--ghost-tone': ghostTone }]"
    :data-kind="kind"
    :type="type"
    :disabled="disabled"
  >
    <slot />
  </button>
</template>

<style scoped lang="scss">
.gn-btn {
  // --tone: cor do botão · --on-tone: texto sobre o preenchimento sólido (escuro nos tons claros, para manter o contraste)
  --tone: var(--gn-muted);
  --on-tone: var(--gn-on-accent);
  display: inline-flex;
  align-items: center;
  gap: 6px;
  border: 1px solid var(--gn-border);
  border-radius: var(--gn-radius);
  background: transparent;
  color: var(--gn-text);
  font: inherit;
  font-size: var(--gn-fs-label);
  font-weight: var(--gn-fw-label);
  line-height: 1.25;
  cursor: pointer;
  transition: background var(--gn-motion-fast), color var(--gn-motion-fast), opacity var(--gn-motion-fast);

  // Alturas da escala (#405): 24, 28 e 32 px (mínimas: um rótulo que quebra em duas linhas ainda cabe).
  &--sm { min-height: 24px; padding: 0 var(--gn-space-2); }
  &--md { min-height: var(--gn-row); padding: 0 var(--gn-space-3); }
  &--lg { min-height: var(--gn-row-lg); padding: 0 var(--gn-space-4); }

  // Secundário: o mouse em cima clareia o fundo (a borda fica como está); pressionado, mais um degrau.
  &:hover:not(:disabled) { background: var(--gn-hover); }
  &:active:not(:disabled) { background: var(--gn-press); }
  &:focus-visible { outline: 2px solid var(--gn-accent); outline-offset: 2px; }
  &:disabled { opacity: 0.45; cursor: not-allowed; }

  // Discreto: sem fundo nem borda em repouso.
  &--ghost { border-color: transparent; }

  // Tons: definem a cor e, quando houver, o texto sobre o fundo sólido.
  &--tone-accent { --tone: var(--gn-accent); }
  &--tone-success { --tone: var(--gn-success); --on-tone: var(--gn-on-success); }
  &--tone-warn { --tone: var(--gn-warn); --on-tone: var(--gn-on-warn); }
  &--tone-danger { --tone: var(--gn-danger); --on-tone: var(--gn-on-danger); }

  // Tingido (secundário com tom, e o tipo perigo): fundo na cor do tom a 12%, texto clareado para passar de 4,5:1. O mouse em cima só
  // aumenta o tingido (20%), pressionado mais ainda (28%); a borda nunca muda.
  &--tone-accent, &--tone-success, &--tone-warn, &--tone-danger {
    color: color-mix(in srgb, var(--tone) 70%, var(--gn-mix));
    border-color: color-mix(in srgb, var(--tone) 40%, var(--gn-border));
    background: color-mix(in srgb, var(--tone) 12%, var(--gn-surface-2));
    &:hover:not(:disabled) { background: color-mix(in srgb, var(--tone) 20%, var(--gn-surface-2)); }
    &:active:not(:disabled) { background: color-mix(in srgb, var(--tone) 28%, var(--gn-surface-2)); }
  }
  // Discreto colorido: sem fundo nem borda em repouso; o mouse em cima traz o tingido (sem borda).
  &--ghost-tone.gn-btn { background: transparent; border-color: transparent; }
  &--ghost-tone.gn-btn:hover:not(:disabled) { background: color-mix(in srgb, var(--tone) 20%, var(--gn-surface-2)); }
  &--ghost-tone.gn-btn:active:not(:disabled) { background: color-mix(in srgb, var(--tone) 28%, var(--gn-surface-2)); }

  // Principal: preenchimento na cor do tom; o mouse em cima mistura com --gn-mix, pressionado afunda (sombra interna).
  &--solid.gn-btn {
    background: var(--tone);
    border-color: var(--tone);
    color: var(--on-tone);
    &:hover:not(:disabled) {
      background: color-mix(in srgb, var(--tone) 82%, var(--gn-mix));
      border-color: color-mix(in srgb, var(--tone) 82%, var(--gn-mix));
    }
    &:active:not(:disabled) {
      background: color-mix(in srgb, var(--tone) 82%, var(--gn-mix));
      box-shadow: inset 0 1px 3px rgba(0, 0, 0, 0.3);
    }
  }
  // O azul sólido usa um azul mais escuro (--gn-accent-solid) para o texto branco passar de 4,5:1, e ESCURECE no hover (clarear o fundo
  // tirava o contraste justo quando o mouse está em cima). O azul de bordas, links e foco (--gn-accent) continua o mesmo.
  &--solid.gn-btn--tone-accent {
    --on-tone: var(--gn-on-accent);
    background: var(--gn-accent-solid);
    border-color: var(--gn-accent-solid);
    &:hover:not(:disabled), &:active:not(:disabled) { background: var(--gn-accent-solid-hover); border-color: var(--gn-accent-solid-hover); }
  }
}
</style>
