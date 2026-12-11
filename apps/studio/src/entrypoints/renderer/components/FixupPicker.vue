<script setup lang="ts">
// Commit como fixup (issue #300): escolher o commit que o stage corrige e o tipo (fixup!, squash!, amend!). A sugestão vem do `git blame` das linhas
// alteradas; só aparece quando um commit da branch responde pela maior parte delas. O formulário de commit faz o resto (segredos, hooks, mensagem do
// amend!), por isso este componente só expõe o pedido montado.
import { computed, ref, watch } from 'vue';
import { GnBadge, GnIcon, GnTooltip } from '@git-nexus/ui-kit';
import type { FixupCandidates, FixupKind, FixupRequest } from '@git-nexus/git-core/pure';
import { api, errMsg } from '../api';
import { dateLocale, t } from '../i18n';

const props = defineProps<{ repoPath: string; stagedCount: number }>();
const kind = defineModel<FixupKind>('kind', { default: 'fixup' });

const data = ref<FixupCandidates | null>(null);
const all = ref(false);
const query = ref('');
const target = ref('');
const squashText = ref('');
const confirmPublished = ref(false);
const error = ref('');
let seq = 0;

async function load(): Promise<void> {
  const mine = ++seq;
  error.value = '';
  try {
    const res = await api.getFixupCandidates(props.repoPath, all.value);
    if (mine !== seq) return;
    data.value = res;
    if (!res.candidates.some((c) => c.hash === target.value)) target.value = res.suggestion?.hash ?? '';
    if (!res.amendSupported && kind.value === 'amend') kind.value = 'fixup';
  } catch (e) {
    if (mine === seq) error.value = errMsg(e);
  }
}
watch(() => [props.repoPath, props.stagedCount, all.value], load, { immediate: true });
watch(target, () => (confirmPublished.value = false));

const chosen = computed(() => data.value?.candidates.find((c) => c.hash === target.value) ?? null);
const shown = computed(() => {
  const q = query.value.trim().toLowerCase();
  const list = data.value?.candidates ?? [];
  return q ? list.filter((c) => c.subject.toLowerCase().includes(q) || c.hash.startsWith(q)) : list;
});
/** Arquivos do stage que o alvo nunca mudou: o fixup mistura assuntos (talvez seja outro commit). */
const strangers = computed(() => {
  const c = chosen.value;
  if (!c || !data.value) return [];
  return data.value.staged.filter((f) => !c.touched.includes(f));
});
const when = (s: number) => new Date(s * 1000).toLocaleDateString(dateLocale.value);

/** Pronto para commitar: tem alvo, tem o que commitar e, se o alvo é publicado, a pessoa confirmou. */
const ready = computed(() => {
  const c = chosen.value;
  if (!c) return false;
  if (c.published && !confirmPublished.value) return false;
  if (kind.value === 'amend') return true; // amend! sem stage só troca a mensagem
  return props.stagedCount > 0 && (kind.value !== 'squash' || !!squashText.value.trim());
});

/** O pedido para o worker; para o amend!, a nova mensagem vem do formulário de commit (com as regras do time). */
function request(message: string, sign: boolean): FixupRequest | null {
  const c = chosen.value;
  if (!c || !ready.value) return null;
  const msg = kind.value === 'amend' ? message : kind.value === 'squash' ? squashText.value.trim() : undefined;
  return { target: c.hash, kind: kind.value, ...(msg ? { message: msg } : {}), sign };
}
function reset(): void {
  squashText.value = '';
  confirmPublished.value = false;
  void load();
}
defineExpose({ ready, request, reset, chosen });

const KINDS: Array<{ id: FixupKind; label: 'fixup.kind.fixup' | 'fixup.kind.squash' | 'fixup.kind.amend'; tip: 'fixup.kind.fixupTip' | 'fixup.kind.squashTip' | 'fixup.kind.amendTip' }> = [
  { id: 'fixup', label: 'fixup.kind.fixup', tip: 'fixup.kind.fixupTip' },
  { id: 'squash', label: 'fixup.kind.squash', tip: 'fixup.kind.squashTip' },
  { id: 'amend', label: 'fixup.kind.amend', tip: 'fixup.kind.amendTip' },
];
</script>

<template>
  <fieldset class="fx" data-testid="fixup-picker">
    <legend>{{ t('fixup.legend') }}</legend>
    <div class="fx__kinds" role="radiogroup" :aria-label="t('fixup.kindLabel')">
      <label v-for="k in KINDS" :key="k.id" class="fx__kind" :class="{ 'fx__kind--off': k.id === 'amend' && data && !data.amendSupported }">
        <input v-model="kind" type="radio" name="fixup-kind" :value="k.id" :disabled="k.id === 'amend' && !!data && !data.amendSupported" :data-testid="`fixup-kind-${k.id}`" />
        {{ t(k.label) }}
        <GnTooltip :text="k.id === 'amend' && data && !data.amendSupported ? t('fixup.kind.amendOld') : t(k.tip)" />
      </label>
    </div>

    <p v-if="error" class="fx__err" role="alert">{{ error }}</p>

    <p v-if="data?.suggestion && chosen?.hash === data.suggestion.hash" class="fx__suggest" data-testid="fixup-suggestion">
      <GnIcon name="suggest" /> {{ t('fixup.suggested', { n: data.suggestion.files.length, pct: Math.round(data.suggestion.share * 100) }) }}
    </p>
    <p v-else-if="data && !data.suggestion && data.staged.length" class="fx__hint">{{ t('fixup.noSuggestion') }}</p>

    <input v-model="query" type="text" class="fx__search" :placeholder="t('fixup.searchPh')" :aria-label="t('fixup.searchPh')" spellcheck="false" data-testid="fixup-search" />
    <ul class="fx__list" role="listbox" :aria-label="t('fixup.targetLabel')" data-testid="fixup-list">
      <li
        v-for="c in shown"
        :key="c.hash"
        role="option"
        :aria-selected="c.hash === target"
        tabindex="0"
        class="fx__item"
        :class="{ 'fx__item--on': c.hash === target }"
        data-testid="fixup-candidate"
        @click="target = c.hash"
        @keydown.enter.prevent="target = c.hash"
        @keydown.space.prevent="target = c.hash"
      >
        <code>{{ c.shortHash }}</code>
        <span class="fx__subj">{{ c.subject }}<GnTooltip :text="c.subject" /></span>
        <GnBadge v-if="data?.suggestion?.hash === c.hash" tone="accent">{{ t('fixup.suggestedBadge') }}</GnBadge>
        <GnBadge v-if="c.published" tone="warn">{{ t('fixup.published') }}</GnBadge>
        <small class="fx__date">{{ when(c.date) }}</small>
      </li>
      <li v-if="data && !shown.length" class="fx__hint">{{ data.candidates.length ? t('fixup.noMatch') : t('fixup.noCandidates') }}</li>
    </ul>
    <label class="fx__all">
      <input v-model="all" type="checkbox" data-testid="fixup-all" /> {{ t('fixup.showAll') }}
      <GnTooltip :text="t('fixup.showAllTip')" />
    </label>

    <div v-if="chosen?.published" class="fx__warn" role="alert" data-testid="fixup-published">
      {{ t('fixup.publishedWarn') }}
      <label><input v-model="confirmPublished" type="checkbox" data-testid="fixup-published-ok" /> {{ t('fixup.publishedOk') }}</label>
    </div>
    <p v-if="kind !== 'amend' && strangers.length" class="fx__warn" data-testid="fixup-strangers">
      {{ t('fixup.strangers', { list: strangers.join(', ') }) }}
    </p>

    <label v-if="kind === 'squash'" class="fx__field">
      {{ t('fixup.squashText') }}
      <textarea v-model="squashText" rows="3" spellcheck="true" data-testid="fixup-squash-text" />
    </label>
    <p v-else-if="kind === 'fixup'" class="fx__hint">{{ t('fixup.fixupNoText') }}</p>
    <p v-else class="fx__hint">{{ t('fixup.amendHint') }}</p>
  </fieldset>
</template>

<style scoped lang="scss">
.fx {
  border: 1px solid var(--gn-border); border-radius: var(--gn-radius); padding: 8px 10px; margin: 0; display: flex; flex-direction: column; gap: 6px; min-width: 0;
  legend { font-size: 12px; padding: 0 4px; color: var(--gn-muted); }
  &__kinds { display: flex; flex-wrap: wrap; gap: 4px 14px; }
  &__kind { display: flex; align-items: center; gap: 4px; font-size: 13px; cursor: pointer; &--off { opacity: 0.55; cursor: not-allowed; } }
  &__suggest { margin: 0; font-size: 12px; color: var(--gn-accent); }
  &__hint { margin: 0; font-size: 12px; color: var(--gn-muted); }
  &__err { margin: 0; color: var(--gn-danger); font-size: 12px; }
  &__search { width: 100%; }
  &__list { list-style: none; margin: 0; padding: 0; border: 1px solid var(--gn-border); border-radius: var(--gn-radius); max-height: 180px; overflow: auto; }
  &__item {
    display: flex; align-items: center; gap: 6px; padding: 4px 8px; font-size: 12px; cursor: pointer;
    &:hover { background: var(--gn-surface-2); }
    &:focus-visible { outline: 2px solid var(--gn-accent); outline-offset: -2px; }
    &--on { background: color-mix(in srgb, var(--gn-accent) 15%, transparent); }
    code { font-family: var(--gn-mono); color: var(--gn-muted); }
  }
  &__subj { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  &__date { color: var(--gn-muted); }
  &__all { display: flex; align-items: center; gap: 6px; font-size: 12px; }
  &__warn { margin: 0; font-size: 12px; border: 1px solid var(--gn-warn); border-radius: var(--gn-radius); padding: 6px 8px; label { display: flex; gap: 6px; margin-top: 4px; } }
  &__field { display: flex; flex-direction: column; gap: 4px; font-size: 12px; }
}
</style>
