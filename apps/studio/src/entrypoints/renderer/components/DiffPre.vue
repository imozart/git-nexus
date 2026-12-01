<script setup lang="ts">
// O diff de um arquivo como texto colorido (#293/#295/#344): unificado ou lado a lado (a mesma preferência do Staging), o que mudou dentro da linha marcado
// (palavra por palavra), mais, menos e trecho com o sinal em texto, o que a busca procurou marcado (fundo E sublinhado), salto entre trechos (`]` e `[`) e entre
// arquivos (`n` e `p`, avisados ao pai) e o corte de diffs enormes (mostra o começo, com "Mostrar tudo"). Em painel estreito o lado a lado vira unificado, com aviso.
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { GnButton } from '@git-nexus/ui-kit';
import type { Ranger } from '@git-nexus/git-core/pure';
import { nextHunk } from '../commit-detail-core';
import { MIN_SPLIT_WIDTH, headerLength, parseUnified, rowSegs, signOf, splitRows, wordMarks } from '../diff-display-core';
import { diffMode, diffWords } from '../diff-view-prefs';
import { t } from '../i18n';
import DiffModeTools from './DiffModeTools.vue';

const props = withDefaults(
  defineProps<{
    text: string;
    ranger?: Ranger | null;
    label: string;
    testid?: string;
    /** Mostra os controles "Lado a lado | Unificado" e "Palavra por palavra" (a lista de todos os arquivos tem uma cópia só, no topo). */
    tools?: boolean;
    /** Sem altura máxima: quem rola é o painel (lista de todos os arquivos). */
    fit?: boolean;
    /** Mostra o cabeçalho do Git (`diff --git`, `index`, `---`, `+++`); a lista de todos os arquivos já diz o arquivo e o estado no cabeçalho dela. */
    headers?: boolean;
  }>(),
  { ranger: null, testid: undefined, tools: true, fit: false, headers: true },
);
const emit = defineEmits<{ 'nav-file': [dir: 1 | -1] }>();

/** Acima disto o diff vem cortado (o resto só quando se pede), para a tela não travar. */
const LIMIT = 300_000;
const all = ref(false);
watch(() => props.text, () => (all.value = false));
const big = computed(() => props.text.length > LIMIT);
const shown = computed(() => (all.value || !big.value ? props.text : props.text.slice(0, LIMIT)));
const rows = computed(() => parseUnified(shown.value, 30_000));
const segs = computed(() => rowSegs(rows.value, props.ranger, diffWords.value ? wordMarks(rows.value) : null));
const starts = computed(() => rows.value.flatMap((r, i) => (r.kind === 'hunk' ? [i] : [])));
/** Linhas do começo que não aparecem (o cabeçalho do Git, quando `headers` é falso). */
const skip = computed(() => (props.headers ? 0 : headerLength(rows.value)));

// --- largura: o lado a lado só cabe a partir de MIN_SPLIT_WIDTH ----------------------------------------------------------------------------------------------------------------
const box = ref<HTMLElement>();
const width = ref(Number.POSITIVE_INFINITY);
let ro: ResizeObserver | undefined;
onMounted(() => {
  if (!box.value || typeof ResizeObserver === 'undefined') return;
  ro = new ResizeObserver(([e]) => (width.value = e?.contentRect.width ?? width.value));
  ro.observe(box.value);
});
onBeforeUnmount(() => ro?.disconnect());
const split = computed(() => diffMode.value === 'split' && width.value >= MIN_SPLIT_WIDTH);
const narrow = computed(() => diffMode.value === 'split' && !split.value);
const pairs = computed(() => (split.value ? splitRows(rows.value).filter((p) => p.kind === 'line' || p.at >= skip.value) : []));

// --- navegação -----------------------------------------------------------------------------------------------------------------------------------------------------------
const cur = ref(-1);
watch(() => props.text, () => (cur.value = -1));
const el = ref<HTMLElement>();
function go(dir: 1 | -1): void {
  const to = nextHunk(starts.value, cur.value, dir);
  if (to === null) return;
  cur.value = to;
  el.value?.querySelector(`[data-ln="${to}"]`)?.scrollIntoView({ block: 'nearest' });
}
function onKey(e: KeyboardEvent): void {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === ']') go(1);
  else if (e.key === '[') go(-1);
  else if (e.key === 'n') emit('nav-file', 1);
  else if (e.key === 'p') emit('nav-file', -1);
  else return;
  e.preventDefault();
}
const cls = (k: string): string => (k === 'add' ? 'a' : k === 'del' ? 'd' : k === 'hunk' ? 'h' : k === 'meta' ? 'm' : '');
defineExpose({ focus: () => el.value?.focus() });
</script>

<template>
  <div ref="box" class="dp">
    <DiffModeTools v-if="tools" class="dp__tools" />
    <p v-if="narrow && tools" class="dp__note dp__note--info" role="status" data-testid="dp-narrow">{{ t('dp.narrow') }}</p>
    <p v-if="big && !all" class="dp__note" role="status">
      {{ t('cd.diffBig', { kb: Math.round(text.length / 1024) }) }}
      <GnButton size="sm" data-testid="dp-all" @click="all = true">{{ t('cd.diffAll') }}</GnButton>
    </p>
    <div
      v-if="split"
      ref="el"
      class="dp__split"
      :class="{ 'dp__split--fit': fit }"
      tabindex="0"
      role="region"
      :aria-label="label"
      :aria-description="t('cd.diffHint')"
      :data-testid="testid"
      data-mode="split"
      @keydown="onKey"
    >
      <template v-for="(p, i) in pairs" :key="i">
        <div v-if="p.kind !== 'line'" class="dp__full" :class="[cls(p.kind), { cur: p.at === cur }]" :data-ln="p.at">{{ rows[p.at]!.text }}</div>
        <template v-else>
          <span class="dp__no" aria-hidden="true">{{ p.left !== undefined ? rows[p.left]!.oldNo : '' }}</span>
          <span class="dp__cell" :class="p.left !== undefined ? cls(rows[p.left]!.kind) : 'dp__cell--none'" data-side="old"><template v-if="p.left !== undefined"><span class="dp__sign">{{ signOf(rows[p.left]!.kind) }}</span><template v-for="(s, j) in segs[p.left]" :key="j"><mark v-if="s.hit || s.word" :class="{ dp__m: s.hit, dp__w: s.word }">{{ s.text }}</mark><template v-else>{{ s.text }}</template></template></template></span>
          <span class="dp__no" aria-hidden="true">{{ p.right !== undefined ? rows[p.right]!.newNo : '' }}</span>
          <span class="dp__cell" :class="p.right !== undefined ? cls(rows[p.right]!.kind) : 'dp__cell--none'" data-side="new"><template v-if="p.right !== undefined"><span class="dp__sign">{{ signOf(rows[p.right]!.kind) }}</span><template v-for="(s, j) in segs[p.right]" :key="j"><mark v-if="s.hit || s.word" :class="{ dp__m: s.hit, dp__w: s.word }">{{ s.text }}</mark><template v-else>{{ s.text }}</template></template></template></span>
        </template>
      </template>
    </div>
    <pre v-else ref="el" class="dp__pre" :class="{ 'dp__pre--fit': fit }" tabindex="0" role="region" :aria-label="label" :aria-description="t('cd.diffHint')" :data-testid="testid" data-mode="unified" @keydown="onKey"><template v-for="(l, i) in rows" :key="i"><span v-if="i >= skip" :data-ln="i" :class="[cls(l.kind), { cur: i === cur }]">{{ signOf(l.kind) }}<template v-for="(s, j) in segs[i]" :key="j"><mark v-if="s.hit || s.word" :class="{ dp__m: s.hit, dp__w: s.word }">{{ s.text }}</mark><template v-else>{{ s.text }}</template></template>{{ '\n' }}</span></template></pre>
  </div>
</template>

<style scoped lang="scss">
.dp {
  display: flex; flex-direction: column; min-height: 0; min-width: 0;
  &__tools { margin-top: 8px; }
  &__note { margin: 6px 0 0; font-size: 12px; color: var(--gn-warn); display: flex; align-items: center; gap: 8px; &--info { color: var(--gn-muted); } }
  &__pre, &__split {
    margin: 8px 0 0; padding: 8px 10px; background: var(--gn-bg); border: 1px solid var(--gn-border); border-radius: var(--gn-radius); font-family: var(--gn-mono); font-size: 11.5px; overflow: auto; max-height: 420px; outline: none;
    &:focus-visible { box-shadow: 0 0 0 2px var(--gn-accent); }
    &--fit { max-height: none; }
    .a { color: var(--gn-success); } .d { color: var(--gn-danger); } .h { color: var(--gn-accent); } .m { color: var(--gn-muted); }
    .cur { background: color-mix(in srgb, var(--gn-accent) 22%, transparent); }
  }
  /* lado a lado: número | antes | número | depois; linha comprida quebra (as duas colunas ficam alinhadas sem rolagem sincronizada) */
  &__split { display: grid; grid-template-columns: auto minmax(0, 1fr) auto minmax(0, 1fr); column-gap: 6px; line-height: 1.45; }
  &__full { grid-column: 1 / -1; white-space: pre-wrap; word-break: break-all; padding: 2px 0; }
  &__no { color: var(--gn-muted); text-align: right; user-select: none; min-width: 3ch; }
  &__cell { white-space: pre-wrap; word-break: break-all; min-width: 0;
    &.a { background: color-mix(in srgb, var(--gn-success) 10%, transparent); }
    &.d { background: color-mix(in srgb, var(--gn-danger) 10%, transparent); }
    &--none { background: repeating-linear-gradient(135deg, transparent 0 4px, color-mix(in srgb, var(--gn-border) 45%, transparent) 4px 5px); }
  }
  &__sign { user-select: none; }
  /* o que a busca procurou: fundo E sublinhado (nunca só cor) */
  &__m { background: color-mix(in srgb, var(--gn-warn) 38%, transparent); color: inherit; text-decoration: underline; text-underline-offset: 2px; border-radius: 2px; }
  /* o que mudou dentro da linha: fundo mais forte da cor da linha (o sinal + ou − já diz que a linha mudou) */
  &__w { color: inherit; border-radius: 2px; background: color-mix(in srgb, currentColor 28%, transparent); }
}
</style>
