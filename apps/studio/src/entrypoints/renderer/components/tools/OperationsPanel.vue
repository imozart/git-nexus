<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { GnBadge, GnButton, GnTooltip } from '@git-nexus/ui-kit';
import type { GitOperation, OperationKind, RepositoryMeta } from '@git-nexus/git-core/pure';
import { api, errMsg } from '../../api';
import { useWorkspaceStore } from '../../stores/workspace';
import { dateLocale, t } from '../../i18n';
import { useListDetail } from '../../use-list-detail';
import ConfirmDialog from '../ConfirmDialog.vue';
import ToolDetail from './ToolDetail.vue';

const props = defineProps<{ repo: RepositoryMeta }>();
const ws = useWorkspaceStore();

const ops = ref<GitOperation[]>([]);
const loading = ref(false);
const error = ref('');
const done = ref('');
const confirm = ref<GitOperation | null>(null);
const root = ref<HTMLElement | null>(null);
const keyOf = (o: GitOperation): string => o.id;
const { split, selected, tabStop, toggle, onKey } = useListDetail(ops, keyOf, root);

const ICON: Record<OperationKind, string> = {
  commit: '●', amend: '✎', checkout: '⎇', merge: '⑂', pull: '⇣', reset: '↶', rebase: '⇅', 'cherry-pick': '🍒', revert: '↺', other: '•',
};
type Tone = 'warn' | 'accent' | 'danger' | 'neutral' | 'success';
const TONE: Record<OperationKind, Tone> = {
  commit: 'accent', amend: 'accent', checkout: 'neutral', merge: 'success', pull: 'success', reset: 'warn', rebase: 'warn', 'cherry-pick': 'accent', revert: 'warn', other: 'neutral',
};

async function load(): Promise<void> {
  loading.value = true;
  error.value = '';
  try {
    ops.value = await api.getOperations(props.repo.path, 80);
  } catch (e) {
    error.value = errMsg(e);
  } finally {
    loading.value = false;
  }
}

/** Operações que seriam desfeitas junto (a escolhida e todas as mais novas). */
const affected = computed(() => {
  const i = ops.value.findIndex((o) => o.id === confirm.value?.id);
  return i < 0 ? [] : ops.value.slice(0, i + 1);
});

const explain = computed(() => {
  const k = confirm.value?.kind;
  if (k === 'commit' || k === 'amend') return t('ops.explainCommit');
  if (k === 'checkout') return t('ops.explainCheckout');
  return t('ops.explainOther');
});

async function run(): Promise<void> {
  const op = confirm.value;
  confirm.value = null;
  if (!op) return;
  error.value = '';
  done.value = '';
  try {
    const r = await api.undoOperation(props.repo.path, op.id);
    done.value = r.message;
    ws.bump(props.repo.id); // atualiza staging e grafo
  } catch (e) {
    error.value = errMsg(e);
  }
  await load();
}

const when = (s: number) => new Date(s * 1000).toLocaleString(dateLocale.value);
onMounted(load);
watch(() => ws.versions[props.repo.id], load);
</script>

<template>
  <div class="ops">
    <header class="ops__head">
      <div>
        <h2>{{ t('ops.title') }}</h2>
        <p class="muted">{{ t('ops.intro') }}</p>
      </div>
      <GnButton size="sm" :disabled="loading" @click="load">{{ t('rv.refresh') }}</GnButton>
    </header>

    <p v-if="error" class="err">{{ error }}</p>
    <p v-if="done" class="ok">✔ {{ done }}</p>
    <p v-if="!ops.length && !loading && !error" class="muted empty">{{ t('ops.empty') }}</p>

    <div ref="root" class="ops__split" :class="{ 'ops__split--two': split && selected }" data-testid="ops-split">
    <ol class="ops__list">
      <li v-for="(o, i) in ops" :key="o.id" class="op" :class="{ 'op--first': i === 0 }">
        <span class="op__icon">{{ ICON[o.kind] }}</span>
        <div class="op__main">
          <div class="op__sum">
            <GnBadge :tone="TONE[o.kind]">{{ o.kind }}</GnBadge>
          <GnButton
            size="sm"
            variant="ghost"
            class="op__pick"
            :class="{ 'op__pick--on': selected && keyOf(selected) === keyOf(o) }"
            :aria-current="!!selected && keyOf(selected) === keyOf(o)"
            :aria-expanded="split ? undefined : !!selected && keyOf(selected) === keyOf(o)"
            :tabindex="tabStop(o) ? 0 : -1"
            data-pick
            @click="toggle(o)"
            @keydown="onKey($event, o)"
          >
            <span class="op__text">{{ o.summary }}</span><GnTooltip :text="o.summary" />
          </GnButton>
          </div>
          <div class="muted op__meta">
            {{ when(o.date) }} · {{ o.shortHash }}<template v-if="o.prevHash"> ← {{ o.prevHash.slice(0, 7) }}</template>
          </div>
        </div>
        <GnButton
          size="sm"
          :variant="i === 0 ? 'primary' : 'ghost'"
          tone="warn"
          :disabled="!o.undoable"
          :title="o.undoable ? t('ops.undoTip') : o.undoReason"
          @click="confirm = o"
        >
          {{ i === 0 ? t('rv.undo') : t('ops.backBefore') }}
        </GnButton>
        <ToolDetail v-if="!split && selected && keyOf(selected) === keyOf(o)" class="op__detail" :repo="repo" :name="o.summary" :hash="o.hash" :before="o.prevHash ?? null" />
      </li>
    </ol>
    <ToolDetail v-if="split && selected" class="ops__detail" :repo="repo" :name="selected.summary" :hash="selected.hash" :before="selected.prevHash ?? null" />
    </div>

    <ConfirmDialog
      v-if="confirm"
      :title="affected.length > 1 ? t('ops.confirmMany', { n: affected.length }) : t('ops.confirmOne')"
      :lines="[...affected.map((a) => `• ${a.summary}`), explain, t('ops.redoHint')]"
      :confirm-label="t('rv.undo')"
      danger
      @confirm="run"
      @cancel="confirm = null"
    />
  </div>
</template>

<style scoped lang="scss">
.ops {
  padding: 16px 22px;
  &__head { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; h2 { margin: 0 0 4px; font-size: 16px; } p { margin: 0; max-width: 720px; } }
  &__split { margin-top: 14px; }
  &__split--two { display: grid; grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr); gap: 14px; align-items: start; }
  &__list { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; min-width: 0; }
  &__detail { position: sticky; top: 12px; max-height: calc(100vh - 140px); overflow: auto; }
}
.op {
  display: flex; flex-wrap: wrap; align-items: center; gap: 12px; padding: 8px 12px;
  border: 1px solid var(--gn-border); border-radius: var(--gn-radius); background: var(--gn-bg);
  &--first { border-color: var(--gn-accent); }
  &__icon { width: 20px; text-align: center; color: var(--gn-muted); }
  &__main { flex: 1; min-width: 0; }
  &__detail { flex-basis: 100%; }
  .op__pick.gn-btn { flex: 1; min-width: 0; justify-content: flex-start; padding: 2px 6px; font: inherit; color: var(--gn-text); text-align: left; border: 1px solid transparent; &:focus-visible { outline: 2px solid var(--gn-accent); } }
  .op__pick--on.gn-btn { background: var(--gn-surface-2); border-color: var(--gn-accent); }
  &__sum { display: flex; align-items: center; gap: 8px; }
  &__text { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  &__meta { font-size: 11px; margin-top: 2px; }
}
.muted { color: var(--gn-muted); }
.err { color: var(--gn-danger); }
.ok { color: var(--gn-success); }
.empty { padding: 30px; text-align: center; }
</style>
