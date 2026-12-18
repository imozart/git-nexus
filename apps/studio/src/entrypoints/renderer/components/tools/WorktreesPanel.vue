<script setup lang="ts">
// Ferramentas > Worktrees (issue #302): os worktrees do repositório (`git worktree list`) com o estado de cada um, e as ações: criar, abrir no GitNexus
// (cataloga a pasta; a tela inicial agrupa os worktrees do mesmo repositório), abrir no editor, no terminal ou na pasta, bloquear, mover, remover
// (com a prévia do que se perde) e limpar as entradas órfãs (com a lista antes). A pasta principal nunca se remove nem se move.
import { computed, onMounted, ref, watch } from 'vue';
import { GnAlert, GnBadge, GnButton, GnEmptyState, GnIcon, GnTooltip } from '@git-nexus/ui-kit';
import LoadError from '../LoadError.vue';
import type { RepositoryMeta, WorktreeInfo, WorktreeOverview, WorktreeRemovalPreview } from '@git-nexus/git-core/pure';
import { api, errMsg } from '../../api';
import { chosen } from '../../external-tools';
import { t } from '../../i18n';
import { useWorkspaceStore } from '../../stores/workspace';
import { forgetWorktreeFolder, movedWorktreeFolder, openWorktreeFolder } from '../../worktree-open';
import { newWorktreeRequest } from '../../worktree-prefs';
import ConfirmDialog from '../ConfirmDialog.vue';
import WorktreeAddDialog from './WorktreeAddDialog.vue';
import WorktreeFieldDialog from './WorktreeFieldDialog.vue';

const props = defineProps<{ repo: RepositoryMeta }>();
const ws = useWorkspaceStore();

const ov = ref<WorktreeOverview | null>(null);
const loading = ref(false);
const busy = ref(false);
const error = ref('');
const loadError = ref('');
const done = ref('');
const submodules = ref(false);
const adding = ref(false);
const removing = ref<WorktreeRemovalPreview | null>(null);
const field = ref<{ kind: 'move' | 'lock'; w: WorktreeInfo } | null>(null);
const pruning = ref<string[] | null>(null);

const items = computed(() => ov.value?.items ?? []);
const prunable = computed(() => items.value.filter((w) => w.prunable !== null && w.locked === null).length);
const short = (h: string) => h.slice(0, 7);

let seq = 0;
async function load(): Promise<void> {
  const mine = ++seq;
  loading.value = true;
  error.value = loadError.value = '';
  try {
    const [r, usage] = await Promise.all([api.listWorktrees(props.repo.path), api.getToolsUsage(props.repo.path).catch(() => null)]);
    if (mine !== seq) return;
    ov.value = r;
    submodules.value = !!usage?.submodules;
  } catch (e) {
    if (mine === seq) loadError.value = errMsg(e);
  } finally {
    if (mine === seq) loading.value = false;
  }
}

async function act(fn: () => Promise<string>): Promise<void> {
  busy.value = true;
  error.value = '';
  done.value = '';
  try {
    done.value = await fn();
    ws.bump(props.repo.id);
  } catch (e) {
    error.value = errMsg(e);
  } finally {
    busy.value = false;
    await load();
  }
}

const openHere = (w: WorktreeInfo) => act(async () => (await openWorktreeFolder(w.path), t('wt.opened', { path: w.path })));
const openTool = (w: WorktreeInfo, which: 'editor' | 'terminal') =>
  act(async () => {
    const r = await (which === 'terminal' ? api.openInTerminal : api.openInEditor)(w.path, chosen(which));
    return t(which === 'terminal' ? 'rv.terminalOpened' : 'rv.editorOpened', { app: r.app });
  });
const openFolder = (w: WorktreeInfo) =>
  act(async () => {
    const err = await api.openPath(w.path, '');
    if (err) throw new Error(err);
    return '';
  });
const unlock = (w: WorktreeInfo) => act(async () => (await api.setWorktreeLock(props.repo.path, w.path, false), t('wt.unlocked')));

async function askRemove(w: WorktreeInfo): Promise<void> {
  error.value = '';
  try {
    removing.value = await api.previewWorktreeRemoval(props.repo.path, w.path);
  } catch (e) {
    error.value = errMsg(e);
  }
}
function doRemove(): void {
  const pv = removing.value;
  removing.value = null;
  if (!pv) return;
  void act(async () => {
    await api.removeWorktree(props.repo.path, pv.path, pv.changes.length > 0); // com alterações, só chega aqui depois de a pessoa ver a lista e confirmar
    await forgetWorktreeFolder(pv.path);
    return t('wt.removed', { path: pv.path });
  });
}

function onField(value: string): void {
  const f = field.value;
  field.value = null;
  if (!f) return;
  if (f.kind === 'lock') void act(async () => (await api.setWorktreeLock(props.repo.path, f.w.path, true, value), t('wt.locked')));
  else
    void act(async () => {
      const to = await api.moveWorktree(props.repo.path, f.w.path, value);
      await movedWorktreeFolder(f.w.path, to);
      return t('wt.moved', { path: to });
    });
}

async function askPrune(): Promise<void> {
  error.value = '';
  try {
    pruning.value = await api.previewWorktreePrune(props.repo.path);
  } catch (e) {
    error.value = errMsg(e);
  }
}
function doPrune(): void {
  pruning.value = null;
  void act(async () => t('wt.pruned', { n: await api.pruneWorktrees(props.repo.path) }));
}

function onCreated(path: string, open: boolean): void {
  adding.value = false;
  void act(async () => {
    if (open) await openWorktreeFolder(path);
    return t('wt.created', { path });
  });
}

const removeLines = computed(() => {
  const pv = removing.value;
  if (!pv) return [];
  if (pv.missing) return [t('wt.rm.missing')];
  return pv.changes.length ? [t('wt.rm.dirty', { n: pv.changes.length }), t('wt.rm.branchStays')] : [t('wt.rm.clean', { path: pv.path }), t('wt.rm.branchStays')];
});

/** O estado em palavras (leitor de tela e dica): principal, atual, bloqueado, ausente, alterações. */
function stateText(w: WorktreeInfo): string {
  const out: string[] = [];
  if (w.main) out.push(t('wt.main'));
  if (w.current) out.push(t('wt.current'));
  if (w.locked !== null) out.push(w.locked ? t('wt.lockedWhy', { why: w.locked }) : t('wt.lockedBadge'));
  if (w.missing) out.push(t('wt.missing'));
  else if (w.prunable !== null) out.push(t('wt.prunable'));
  if (w.changes !== null) out.push(w.changes ? t('wt.changes', { n: w.changes }) : t('wt.clean'));
  return out.join(', ');
}

onMounted(load);
watch(() => props.repo.id, load);
watch(() => ws.versions[props.repo.id], load);
watch(
  () => ws.toolsTarget,
  (tg) => {
    // "Novo worktree…" pela paleta (uma vez por pedido)
    if (tg && tg.repoId === props.repo.id && tg.section === 'worktrees' && tg.file === 'new' && tg.n !== newWorktreeRequest.handled) {
      newWorktreeRequest.handled = tg.n;
      adding.value = true;
    }
  },
  { immediate: true },
);
</script>

<template>
  <section class="wt" data-testid="worktrees-panel">
    <header class="wt__head">
      <p class="wt__intro">{{ t('wt.intro') }}</p>
      <div class="wt__btns">
        <GnButton size="sm" :disabled="loading || busy" data-testid="wt-reload" @click="load">{{ t('sub.reload') }}</GnButton>
        <GnButton size="sm" :disabled="busy || !prunable" data-testid="wt-prune" @click="askPrune">{{ t('wt.prune', { n: prunable }) }}<GnTooltip :text="t('wt.pruneTip')" /></GnButton>
        <GnButton size="sm" variant="primary" :disabled="busy || !ov" data-testid="wt-new" @click="adding = true">{{ t('wt.new') }}</GnButton>
      </div>
    </header>
    <p v-if="ov?.wsl" class="wt__muted" data-testid="wt-wsl">{{ t('wt.wslNote') }}</p>
    <p v-if="submodules" class="wt__muted" data-testid="wt-submodules">{{ t('wt.submodulesNote') }}</p>

    <GnAlert v-if="error" data-testid="wt-error" :dismiss-label="t('err.closeNote')" @dismiss="error = ''">{{ error }}</GnAlert>
    <LoadError v-if="loadError" :heading="t('wt.loadError')" :error="loadError" :busy="loading" :stale="!!ov" @retry="load" />
    <p class="wt__ok" role="status" data-testid="wt-done">{{ done }}</p>

    <ul v-if="items.length" class="wt__list" :aria-label="t('wt.listLabel', { n: items.length })">
      <li v-for="w in items" :key="w.path" class="wt__item" data-testid="wt-item" :data-branch="w.branch ?? ''" :data-main="w.main ? '1' : undefined" :aria-label="`${w.path}. ${w.branch ?? t('wt.detached')}. ${stateText(w)}`">
        <div class="wt__row">
          <code class="wt__path" data-testid="wt-path">{{ w.path }}</code>
          <GnBadge v-if="w.main" tone="accent">{{ t('wt.main') }}</GnBadge>
          <GnBadge v-if="w.current">{{ t('wt.current') }}</GnBadge>
          <GnBadge v-if="w.locked !== null" tone="warn" data-testid="wt-locked">{{ t('wt.lockedBadge') }}<GnTooltip v-if="w.locked" :text="t('wt.lockedWhy', { why: w.locked })" /></GnBadge>
          <GnBadge v-if="w.missing" tone="danger" data-testid="wt-missing">{{ t('wt.missing') }}</GnBadge>
          <GnBadge v-else-if="w.prunable !== null" tone="warn">{{ t('wt.prunable') }}<GnTooltip :text="w.prunable" /></GnBadge>
          <GnBadge v-if="w.changes" tone="warn" data-testid="wt-changes">{{ t('wt.changes', { n: w.changes }) }}</GnBadge>
          <GnBadge v-else-if="w.changes === 0" tone="success">{{ t('wt.clean') }}</GnBadge>
        </div>
        <div class="wt__row wt__meta">
          <span data-testid="wt-branch"><GnIcon name="git-branch" /> {{ w.branch ?? t('wt.detached') }}</span>
          <span v-if="w.head" class="wt__muted">{{ short(w.head) }} · {{ w.subject }}</span>
        </div>
        <div class="wt__row wt__actions">
          <GnButton size="sm" :disabled="busy || w.current || w.missing || w.bare" data-testid="wt-open" @click="openHere(w)">{{ t('wt.open') }}</GnButton>
          <GnButton size="sm" variant="ghost" :disabled="busy || w.missing || w.bare" data-testid="wt-editor" @click="openTool(w, 'editor')">{{ t('wt.editor') }}</GnButton>
          <GnButton size="sm" variant="ghost" :disabled="busy || w.missing || w.bare" data-testid="wt-terminal" @click="openTool(w, 'terminal')">{{ t('wt.terminal') }}</GnButton>
          <GnButton size="sm" variant="ghost" :disabled="busy || w.missing" data-testid="wt-folder" @click="openFolder(w)">{{ t('wt.folder') }}</GnButton>
          <template v-if="!w.main">
            <span class="wt__spacer" />
            <GnButton v-if="w.locked === null" size="sm" variant="ghost" :disabled="busy" data-testid="wt-lock" @click="field = { kind: 'lock', w }">{{ t('wt.lock') }}</GnButton>
            <GnButton v-else size="sm" variant="ghost" :disabled="busy" data-testid="wt-unlock" @click="unlock(w)">{{ t('wt.unlock') }}</GnButton>
            <GnButton size="sm" variant="ghost" :disabled="busy || w.locked !== null || w.current || w.missing" data-testid="wt-move" @click="field = { kind: 'move', w }">{{ t('wt.move') }}</GnButton>
            <GnButton size="sm" variant="ghost" tone="danger" :disabled="busy || w.locked !== null || w.current || w.missing" data-testid="wt-remove" :aria-label="t('wt.removeLabel', { path: w.path })" @click="askRemove(w)">{{ t('wt.remove') }}</GnButton>
          </template>
        </div>
      </li>
    </ul>
    <GnEmptyState v-else-if="ov && !loading && !loadError" icon="folder" :heading="t('wt.none')" :text="t('wt.emptyHint')" data-testid="wt-empty">
      <GnButton size="sm" variant="primary" :disabled="busy" @click="adding = true">{{ t('wt.new') }}</GnButton>
    </GnEmptyState>
    <p v-if="items.length === 1" class="wt__muted" data-testid="wt-only-main">{{ t('wt.onlyMain') }}</p>

    <WorktreeAddDialog v-if="adding && ov" :repo-path="repo.path" :overview="ov" @close="adding = false" @created="onCreated" />
    <WorktreeFieldDialog v-if="field" :repo-path="repo.path" :kind="field.kind" :worktree="field.w" :main-path="ov?.mainPath ?? repo.path" @close="field = null" @submit="onField" />

    <ConfirmDialog
      v-if="removing"
      :title="t('wt.rm.title', { path: removing.path })"
      :lines="removeLines"
      :confirm-label="removing.changes.length ? t('wt.rm.confirmDirty') : t('wt.remove')"
      danger
      icon="trash"
      @confirm="doRemove"
      @cancel="removing = null"
    >
      <pre v-if="removing.changes.length" class="wt__lost" tabindex="0" :aria-label="t('wt.rm.listLabel')" data-testid="wt-rm-list">{{ removing.changes.join('\n') }}{{ removing.truncated ? '\n…' : '' }}</pre>
      <p v-if="removing.changes.some((l) => l.startsWith('!!'))" class="wt__muted">{{ t('wt.rm.ignored') }}</p>
    </ConfirmDialog>
    <ConfirmDialog
      v-if="pruning"
      :title="t('wt.prune', { n: pruning.length })"
      :lines="pruning.length ? [t('wt.pruneText'), ...pruning] : [t('wt.pruneNone')]"
      :confirm-label="t('wt.prune', { n: pruning.length })"
      @confirm="doPrune"
      @cancel="pruning = null"
    />
  </section>
</template>

<style scoped lang="scss">
.wt {
  display: flex; flex-direction: column; gap: 10px; padding: 12px 16px; min-height: 0; overflow: auto;
  &__head { display: flex; flex-wrap: wrap; gap: 8px 16px; align-items: flex-start; justify-content: space-between; }
  &__intro { margin: 0; max-width: 640px; color: var(--gn-muted); font-size: 12px; }
  &__btns { display: flex; flex-wrap: wrap; gap: 6px; }
  &__muted { margin: 0; color: var(--gn-muted); font-size: 12px; }
  &__err { margin: 0; color: var(--gn-danger); }
  &__ok { margin: 0; color: var(--gn-success); &:empty { display: none; } }
  &__list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }
  &__item { border: 1px solid var(--gn-border); border-radius: 6px; padding: 8px 10px; display: flex; flex-direction: column; gap: 4px; }
  &__row { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; }
  &__path { font-family: var(--gn-mono); font-size: 12px; word-break: break-all; }
  &__meta { font-size: 12px; }
  &__actions { margin-top: 2px; }
  &__spacer { flex: 1; }
  &__lost { margin: 6px 0 0; padding: 6px 8px; max-height: 220px; overflow: auto; background: var(--gn-surface-2); border-radius: 4px; font: 12px/1.45 var(--gn-mono); white-space: pre; }
}
</style>
