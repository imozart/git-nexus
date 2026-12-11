<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { GnBadge, GnButton, GnIcon, GnTooltip, type GnIconName } from '@git-nexus/ui-kit';
import type { CleanupRecord, GitOperation, OperationKind, RepositoryMeta } from '@git-nexus/git-core/pure';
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

const ICON: Record<OperationKind, GnIconName> = {
  commit: 'commit', amend: 'pencil', checkout: 'switch', merge: 'git-merge', pull: 'pull', reset: 'reset', rebase: 'rebase', 'cherry-pick': 'cherry-pick', revert: 'revert', 'stash-drop': 'trash', other: 'point',
};
type Tone = 'warn' | 'accent' | 'danger' | 'neutral' | 'success';
const TONE: Record<OperationKind, Tone> = {
  commit: 'accent', amend: 'accent', checkout: 'neutral', merge: 'success', pull: 'success', reset: 'warn', rebase: 'warn', 'cherry-pick': 'accent', revert: 'warn', 'stash-drop': 'danger', other: 'neutral',
};

async function load(): Promise<void> {
  loading.value = true;
  error.value = '';
  try {
    ops.value = await api.getOperations(props.repo.path, 80);
    cleanups.value = await api.listBranchCleanups(props.repo.path).catch(() => []);
  } catch (e) {
    error.value = errMsg(e);
  } finally {
    loading.value = false;
  }
}

/** Operações que seriam desfeitas junto (a escolhida e todas as mais novas do HEAD). O stash apagado (#301) é independente: só ele volta. */
const affected = computed(() => {
  const c = confirm.value;
  if (!c) return [];
  if (c.kind === 'stash-drop') return [c];
  const i = ops.value.findIndex((o) => o.id === c.id);
  return i < 0 ? [] : ops.value.slice(0, i + 1).filter((o) => o.kind !== 'stash-drop');
});
/** O botão "Desfazer" (o mais novo) × "Voltar para antes": vale só entre as operações do HEAD. */
const firstHead = computed(() => ops.value.find((o) => o.kind !== 'stash-drop')?.id);

const explain = computed(() => {
  const k = confirm.value?.kind;
  if (k === 'commit' || k === 'amend') return t('ops.explainCommit');
  if (k === 'checkout') return t('ops.explainCheckout');
  if (k === 'stash-drop') return t('ops.explainStash');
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

// --- limpezas de branches (#297): o Git não registra no reflog, então o app guarda cada uma e mostra aqui ---
const cleanups = ref<CleanupRecord[]>([]);
/** A pergunta aberta: recriar as locais ou republicar as remotas (as remotas são sempre uma pergunta à parte: voltam para todo mundo). */
const asking = ref<{ rec: CleanupRecord; kind: 'local' | 'remote' } | null>(null);
const countOf = (r: CleanupRecord, kind: 'local' | 'remote'): number => r.deleted.filter((d) => d.kind === kind).length;
const remoteOf = (r: CleanupRecord): string => r.deleted.find((d) => d.kind === 'remote')?.remote ?? '';
/** "2 branches locais e 1 branch remota em origin" */
const cleanupText = (r: CleanupRecord): string =>
  [countOf(r, 'local') ? t('cleanup.confirm.locals', { n: countOf(r, 'local') }) : '', countOf(r, 'remote') ? t('cleanup.confirm.remotes', { n: countOf(r, 'remote'), remote: remoteOf(r) }) : '']
    .filter(Boolean)
    .join(t('cleanup.and'));
/** O que falta desfazer: nada, só as remotas, ou tudo. */
const pending = (r: CleanupRecord): 'none' | 'remote' | 'all' => {
  const local = countOf(r, 'local') > 0 && !r.undone.local;
  const remote = countOf(r, 'remote') > 0 && !r.undone.remote;
  return !local && !remote ? 'none' : !local ? 'remote' : 'all';
};
function startUndo(r: CleanupRecord): void {
  asking.value = { rec: r, kind: pending(r) === 'remote' ? 'remote' : 'local' };
}
/** Os nomes que voltam (os 10 primeiros). */
const namesOf = (r: CleanupRecord, kind: 'local' | 'remote'): string => {
  const names = r.deleted.filter((d) => d.kind === kind).map((d) => d.name);
  return names.slice(0, 10).join(', ') + (names.length > 10 ? ` ${t('ops.cleanup.more', { n: names.length - 10 })}` : '');
};
const askLines = computed(() => {
  const a = asking.value;
  if (!a) return [];
  const n = countOf(a.rec, a.kind);
  return [a.kind === 'local' ? t('ops.cleanup.askLocal.text', { n }) : t('ops.cleanup.askRemote.text', { n, remote: remoteOf(a.rec) }), namesOf(a.rec, a.kind)];
});
async function undoCleanup(): Promise<void> {
  const a = asking.value;
  asking.value = null;
  if (!a) return;
  error.value = '';
  done.value = '';
  try {
    const res = await api.undoBranchCleanup(props.repo.path, a.rec.id, a.kind);
    const bad = res.filter((r) => !r.ok);
    done.value = [t('ops.cleanup.done', { n: res.length - bad.length }), bad.length ? t('ops.cleanup.notBack', { list: bad.map((b) => `${b.target.name} (${b.message})`).join('; ') }) : ''].filter(Boolean).join(' ');
    ws.bump(props.repo.id);
    // depois das locais, se a limpeza apagou remotas, pergunta à parte
    if (a.kind === 'local' && countOf(a.rec, 'remote') && !a.rec.undone.remote) asking.value = { rec: a.rec, kind: 'remote' };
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
    <p v-if="done" class="ok"><GnIcon name="check" /> {{ done }}</p>
    <p v-if="!ops.length && !loading && !error" class="muted empty">{{ t('ops.empty') }}</p>

    <section v-if="cleanups.length" class="ops__cleanups" :aria-label="t('ops.cleanup.title')" data-testid="ops-cleanups">
      <h3>{{ t('ops.cleanup.title') }}</h3>
      <ul>
        <li v-for="c in cleanups" :key="c.id" class="op" data-testid="ops-cleanup">
          <GnIcon class="op__icon" name="cut" />
          <div class="op__main">
            <div class="op__sum"><span class="op__text">{{ t('ops.cleanup.item', { what: cleanupText(c) }) }}</span></div>
            <div class="op__meta muted">{{ new Date(c.at).toLocaleString(dateLocale) }}</div>
          </div>
          <GnBadge v-if="pending(c) === 'none'" tone="success">{{ t('ops.cleanup.undone') }}</GnBadge>
          <GnBadge v-else-if="pending(c) === 'remote' && c.undone.local" tone="neutral">{{ t('ops.cleanup.localsBack') }}</GnBadge>
          <GnButton v-if="pending(c) !== 'none'" size="sm" data-testid="ops-cleanup-undo" @click="startUndo(c)">{{ t(pending(c) === 'remote' ? 'ops.cleanup.undoRemote' : 'rv.undo') }}</GnButton>
        </li>
      </ul>
    </section>

    <div ref="root" class="ops__split" :class="{ 'ops__split--two': split && selected }" data-testid="ops-split">
    <ol class="ops__list">
      <li v-for="(o, i) in ops" :key="o.id" class="op" :class="{ 'op--first': i === 0 }">
        <GnIcon class="op__icon" :name="ICON[o.kind]" />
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
          v-if="o.kind === 'stash-drop'"
          size="sm"
          variant="ghost"
          tone="warn"
          data-testid="op-stash-restore"
          @click="confirm = o"
        >
          {{ t('ops.restoreStash') }}<GnTooltip :text="t('ops.restoreStashTip')" />
        </GnButton>
        <GnButton
          v-else
          size="sm"
          :variant="o.id === firstHead ? 'primary' : 'ghost'"
          tone="warn"
          :disabled="!o.undoable"
          :title="o.undoable ? t('ops.undoTip') : o.undoReason"
          @click="confirm = o"
        >
          {{ o.id === firstHead ? t('rv.undo') : t('ops.backBefore') }}
        </GnButton>
        <ToolDetail v-if="!split && selected && keyOf(selected) === keyOf(o)" class="op__detail" :repo="repo" :name="o.summary" :hash="o.hash" :before="o.prevHash ?? null" />
      </li>
    </ol>
    <ToolDetail v-if="split && selected" class="ops__detail" :repo="repo" :name="selected.summary" :hash="selected.hash" :before="selected.prevHash ?? null" />
    </div>

    <ConfirmDialog
      v-if="confirm"
      :title="confirm.kind === 'stash-drop' ? t('ops.confirmStash') : affected.length > 1 ? t('ops.confirmMany', { n: affected.length }) : t('ops.confirmOne')"
      :lines="confirm.kind === 'stash-drop' ? [`• ${confirm.summary}`, explain] : [...affected.map((a) => `• ${a.summary}`), explain, t('ops.redoHint')]"
      :confirm-label="confirm.kind === 'stash-drop' ? t('ops.restoreStash') : t('rv.undo')"
      :danger="confirm.kind !== 'stash-drop'"
      @confirm="run"
      @cancel="confirm = null"
    />
    <ConfirmDialog
      v-if="asking"
      :title="t(asking.kind === 'local' ? 'ops.cleanup.askLocal.title' : 'ops.cleanup.askRemote.title')"
      :lines="askLines"
      :confirm-label="t(asking.kind === 'local' ? 'ops.cleanup.askLocal.go' : 'ops.cleanup.askRemote.go')"
      :danger="asking.kind === 'remote'"
      @confirm="undoCleanup"
      @cancel="asking = null"
    />
  </div>
</template>

<style scoped lang="scss">
.ops {
  padding: 16px 22px;
  &__head { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; h2 { margin: 0 0 4px; font-size: 16px; } p { margin: 0; max-width: 720px; } }
  &__split { margin-top: 14px; }
  &__cleanups { margin-top: 14px; h3 { margin: 0 0 6px; font-size: 13px; } ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; } }
  &__split--two { display: grid; grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr); gap: 14px; align-items: start; }
  &__list { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; min-width: 0; }
  &__detail { position: sticky; top: 12px; max-height: calc(100vh - 140px); overflow: auto; }
}
.op {
  display: flex; flex-wrap: wrap; align-items: center; gap: 12px; padding: 8px 12px;
  border: 1px solid var(--gn-border); border-radius: var(--gn-radius); background: var(--gn-bg);
  &--first { border-color: var(--gn-accent); }
  &__icon { color: var(--gn-muted); }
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
