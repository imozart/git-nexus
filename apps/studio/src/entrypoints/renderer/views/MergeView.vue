<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { GnBadge, GnButton, GnTooltip } from '@git-nexus/ui-kit';
import { buildMerge, detectLockfile, type InProgressKind, type MergeConflictBlock, type RepositoryMeta, type RerereState } from '@git-nexus/git-core/pure';
import { api, errMsg } from '../api';
import { useWorkspaceStore } from '../stores/workspace';
import MergeConflictResolver from '../components/MergeConflictResolver.vue';
import MergeChoice from '../components/MergeChoice.vue';
import MergeResolver from '../components/MergeResolver.vue';
import MergeToolBar from '../components/MergeToolBar.vue';
import LockfilePanel from '../components/LockfilePanel.vue';
import ConfirmDialog from '../components/ConfirmDialog.vue';
import OperationBanner from '../components/OperationBanner.vue';
import ToolStripe, { type StripeItem } from '../components/ToolStripe.vue';
import { newConflictResolver, recordLegacyUse } from '../conflict-resolver-pref';
import { clearDraft, draftKey, loadDraft } from '../merge-draft';
import { isChoiceKind, kindShortKey, type Stage } from '../merge-choice-core';
import { draftSignature, fileSummary, orient } from '../merge-resolver-core';
import { t } from '../i18n';

const props = defineProps<{ repo: RepositoryMeta }>();
const ws = useWorkspaceStore();

const conflicts = ref<MergeConflictBlock[]>([]);
/** Arquivos já marcados como resolvidos que o Git ainda deixa reabrir (a operação não terminou). */
const resolvedFiles = ref<string[]>([]);
/** Merge, cherry-pick ou revert parado: dá para abortá-lo daqui sem ir ao terminal. */
const inProgress = ref<InProgressKind | null>(null);
/** Rebase parado: o Git inverte os lados (a "ours" é o branch de destino e a "theirs" é o commit do usuário). */
const rebasing = ref(false);
const current = ref('');
const filter = ref('');
const error = ref('');
const info = ref('');
const loading = ref(false);
const saving = ref(false);
/** `rerere` (o Git lembra as resoluções e as aplica quando o mesmo conflito volta): ligado neste repositório? */
const rerere = ref<RerereState>({ enabled: false, local: false });
async function loadRerere(): Promise<void> {
  rerere.value = await api.getRerereState(props.repo.path).catch(() => rerere.value);
}
async function toggleRerere(on: boolean): Promise<void> {
  error.value = '';
  try {
    rerere.value = await api.setRerereEnabled(props.repo.path, on);
  } catch (e) {
    error.value = errMsg(e);
    await loadRerere();
  }
}
/**
 * Arquivos que a pessoa mandou resolver com a tela antiga (botão em cada arquivo, issue #299). Vale só enquanto a tela está aberta: a preferência
 * "Usar a tela antiga" é que muda o padrão.
 */
const legacyFiles = ref(new Set<string>());
const useNew = (file: string): boolean => newConflictResolver.value && !legacyFiles.value.has(file);
function useLegacy(file: string, on: boolean): void {
  const next = new Set(legacyFiles.value);
  if (on) next.add(file);
  else next.delete(file);
  legacyFiles.value = next;
  if (on) recordLegacyUse();
}
/** Posição do arquivo recém-resolvido na lista: a tela segue para o arquivo que ocupa o lugar dele. */
let advanceTo: number | null = null;

const PANEL_KEY = 'gitnexus.showConflictList';
const showList = ref(localStorage.getItem(PANEL_KEY) !== '0');
watch(showList, (v) => localStorage.setItem(PANEL_KEY, v ? '1' : '0'));
const stripe = computed<StripeItem[]>(() => [
  { id: 'list', label: t('mv.stripe'), active: showList.value, badge: conflicts.value.length, title: showList.value ? t('mv.hidePanel') : t('mv.showPanel') },
]);

/** Arquivos grandes demais ficam sem a contagem na lista (calcular a fusão de todos custaria caro). */
const SUMMARY_MAX_CHARS = 2_000_000;
const summaries = ref<Record<string, { conflicts: number | null; resolved: number }>>({});
function refreshSummaries(): void {
  const out: typeof summaries.value = {};
  for (const c of conflicts.value) {
    if (isChoiceKind(c.kind)) continue; // sem linhas para contar: a lista mostra o tipo do conflito
    if (c.base.length + c.ours.length + c.theirs.length > SUMMARY_MAX_CHARS) {
      out[c.filePath] = fileSummary(null, null);
      continue;
    }
    const o = orient(c, rebasing.value);
    const model = buildMerge(o);
    const draft = loadDraft(draftKey(props.repo.id, c.filePath), draftSignature(o), model);
    out[c.filePath] = fileSummary(model, draft.status === 'ok' ? draft.choices : null);
  }
  summaries.value = out;
}

/** Leituras em andamento: só a mais recente vale (uma leitura velha, mais lenta, não pode desfazer o que a nova já mostrou). */
let loadSeq = 0;
async function load(): Promise<void> {
  const seq = ++loadSeq;
  loading.value = true;
  error.value = '';
  try {
    const list = await api.getMergeConflicts(props.repo.path);
    const op = await api.getInProgress(props.repo.path).catch(() => null);
    const rebase = !!(await api.getRebaseState(props.repo.path).catch(() => null))?.inProgress;
    const left = new Set(list.map((c) => c.filePath));
    const resolvedList = (await api.getResolvedConflictFiles(props.repo.path).catch(() => [] as string[])).filter((f) => !left.has(f));
    if (seq !== loadSeq) return;
    conflicts.value = list;
    inProgress.value = op;
    rebasing.value = rebase;
    resolvedFiles.value = resolvedList;
    if (!left.has(current.value)) current.value = list[Math.min(advanceTo ?? 0, list.length - 1)]?.filePath ?? '';
    advanceTo = null;
    refreshSummaries();
  } catch (e) {
    if (seq === loadSeq) error.value = errMsg(e);
  } finally {
    if (seq === loadSeq) loading.value = false;
  }
}

/** Lockfile resolvido à mão (#304): arquivo gerado, juntado linha a linha, costuma ficar inconsistente com o manifesto. Pede confirmação antes. */
const manualLock = ref<{ block: MergeConflictBlock; merged: string; done?: () => Promise<void> } | null>(null);
async function confirmManualLock(): Promise<void> {
  const m = manualLock.value;
  manualLock.value = null;
  if (m && (await resolve(m.block, m.merged, true))) await m.done?.();
}

/** O lockfile regenerado foi marcado como resolvido no painel: segue para o próximo arquivo, como no resolvedor. */
async function onLockResolved(block: MergeConflictBlock): Promise<void> {
  clearDraft(draftKey(props.repo.id, block.filePath));
  info.value = t('lock.resolved', { file: block.filePath });
  advanceTo = Math.max(0, conflicts.value.findIndex((c) => c.filePath === block.filePath));
  ws.bump(props.repo.id);
  await load();
}

async function resolve(block: MergeConflictBlock, merged: string, lockConfirmed = false): Promise<boolean> {
  if (!lockConfirmed && detectLockfile(block.filePath)) {
    manualLock.value = { block, merged };
    return false;
  }
  saving.value = true;
  error.value = '';
  info.value = '';
  try {
    const ok = await api.resolveConflictFile(props.repo.path, block.filePath, merged);
    if (!ok) {
      error.value = t('mv.refused');
      return false;
    }
    clearDraft(draftKey(props.repo.id, block.filePath));
    // com o rerere ligado, a decisão é gravada agora (o Git só o faria no commit seguinte) e a tela avisa
    const recorded = rerere.value.enabled && (await api.recordRerere(props.repo.path).catch(() => [] as string[])).includes(block.filePath);
    info.value = t('mv.resolved', { file: block.filePath }) + (recorded ? ` ${t('mv.rerereRecorded')}` : '');
    advanceTo = Math.max(0, conflicts.value.findIndex((c) => c.filePath === block.filePath));
    ws.bump(props.repo.id);
    await load();
    return true;
  } catch (e) {
    error.value = errMsg(e);
    return false;
  } finally {
    saving.value = false;
  }
}

/** O resultado salvo no mesclador externo: a cópia só é apagada depois de gravado. */
async function useMergeTool(block: MergeConflictBlock, text: string, done: () => Promise<void>): Promise<void> {
  if (detectLockfile(block.filePath)) {
    manualLock.value = { block, merged: text, done };
    return;
  }
  if (await resolve(block, text)) await done();
}

/** Esquece a resolução gravada que o Git aplicou ao arquivo e devolve o conflito original. */
async function forgetRecorded(block: MergeConflictBlock): Promise<void> {
  saving.value = true;
  error.value = '';
  info.value = '';
  try {
    const ok = await api.forgetRerere(props.repo.path, block.filePath);
    if (ok) info.value = t('mv.rerereForgotten', { file: block.filePath });
    else error.value = t('mv.rerereForgetFailed', { file: block.filePath });
    ws.bump(props.repo.id);
    await load();
  } catch (e) {
    error.value = errMsg(e);
  } finally {
    saving.value = false;
  }
}

/** Apagado, binário, modo, submódulo ou ponteiro do LFS: fica com um dos lados (estágio do índice). */
async function resolveSide(block: MergeConflictBlock, stage: Stage): Promise<void> {
  saving.value = true;
  error.value = '';
  info.value = '';
  try {
    if (!(await api.resolveConflictSide(props.repo.path, block.filePath, stage))) {
      await load(); // a lista estava velha: o arquivo já não está em conflito
      error.value = t('mv.sideFailed', { file: block.filePath });
      return;
    }
    info.value = t('mv.resolved', { file: block.filePath });
    advanceTo = Math.max(0, conflicts.value.findIndex((c) => c.filePath === block.filePath));
    ws.bump(props.repo.id);
    await load();
  } catch (e) {
    error.value = errMsg(e);
  } finally {
    saving.value = false;
  }
}

/** Recria o conflito original de um arquivo já resolvido (`git checkout -m`), enquanto a operação continua. */
async function reopen(file: string): Promise<void> {
  error.value = '';
  info.value = '';
  try {
    if (!(await api.reopenConflict(props.repo.path, file))) {
      error.value = t('mv.reopenFailed', { file });
      return;
    }
    info.value = t('mv.reopened', { file });
    current.value = file;
    ws.bump(props.repo.id);
    await load();
  } catch (e) {
    error.value = errMsg(e);
  }
}

async function onOpDone(message: string): Promise<void> {
  info.value = message;
  ws.bump(props.repo.id);
  await load();
}

const shown = computed(() => {
  const q = filter.value.trim().toLowerCase();
  return q ? conflicts.value.filter((c) => c.filePath.toLowerCase().includes(q)) : conflicts.value;
});
const shownResolved = computed(() => {
  const q = filter.value.trim().toLowerCase();
  return q ? resolvedFiles.value.filter((f) => f.toLowerCase().includes(q)) : resolvedFiles.value;
});

/** Vai para o próximo arquivo ainda em conflito (dá a volta na lista). */
function nextFile(): void {
  const list = conflicts.value;
  if (list.length < 2) return;
  const i = list.findIndex((c) => c.filePath === current.value);
  current.value = list[(i + 1) % list.length]!.filePath;
}

const summaryText =(file: string): string => {
  const s = summaries.value[file];
  return s && s.conflicts !== null ? t('mv.fileSummary', { n: s.conflicts, done: s.resolved }) : '';
};

watch(current, refreshSummaries);
onMounted(() => {
  void load();
  void loadRerere();
});
watch(() => ws.versions[props.repo.id], load);
</script>

<template>
  <div class="mv">
    <ToolStripe side="left" :items="stripe" @toggle="showList = !showList" />
    <aside v-show="showList" class="mv__side">
      <div class="mv__sidehead">
        <strong>{{ t('mv.files') }}</strong>
        <span class="mv__headbtns">
          <GnButton v-if="conflicts.length > 1" size="sm" data-testid="mv-next-file" @click="nextFile">{{ t('mv.nextFile') }}</GnButton>
          <GnButton size="sm" :disabled="loading" @click="load">{{ t('rv.refresh') }}</GnButton>
        </span>
      </div>
      <label v-if="newConflictResolver" class="mv__rerere" data-testid="mv-rerere-label">
        <input type="checkbox" :checked="rerere.enabled" data-testid="mv-rerere" @change="toggleRerere(($event.target as HTMLInputElement).checked)" />
        <span>{{ t('mv.rerere') }}</span>
        <GnTooltip :text="t('mv.rerereTip')" />
      </label>
      <p v-if="newConflictResolver && rerere.enabled && !rerere.local" class="mv__rerere-note" data-testid="mv-rerere-outside">{{ t('mv.rerereOutside') }}</p>
      <input v-if="conflicts.length + resolvedFiles.length > 3" v-model="filter" class="mv__filter" type="text" :placeholder="t('mv.filter')" :aria-label="t('mv.filter')" data-testid="mv-filter" />
      <p v-if="!conflicts.length && !resolvedFiles.length && !loading" class="muted empty">
        {{ t('mv.none') }}<br />{{ t('mv.noneHint') }}
      </p>
      <div
        v-for="c in shown"
        :key="c.filePath"
        class="item"
        :class="{ 'item--on': c.filePath === current }"
        data-testid="mv-file"
        @click="current = c.filePath"
      >
        <span class="item__main">
          <span class="item__name">{{ c.filePath }}<GnTooltip :text="c.filePath" /></span>
          <small v-if="detectLockfile(c.filePath)" class="item__sum item__lock" data-testid="mv-file-lockfile">{{ t('lock.listTag') }}</small>
          <small v-if="newConflictResolver && isChoiceKind(c.kind)" class="item__sum" data-testid="mv-file-kind">{{ t(kindShortKey(c)) }}</small>
          <small v-else-if="newConflictResolver && summaryText(c.filePath)" class="item__sum" data-testid="mv-file-summary">{{ summaryText(c.filePath) }}</small>
        </span>
        <GnBadge :tone="c.hasUnresolvedMarkers ? 'warn' : 'success'">{{ c.hasUnresolvedMarkers ? t('tree.statePending') : t('mcr.noMarkers') }}</GnBadge>
      </div>
      <template v-if="shownResolved.length">
        <div class="mv__group">{{ t('mv.resolvedList') }}</div>
        <div v-for="f in shownResolved" :key="f" class="item item--resolved" data-testid="mv-resolved-file">
          <span class="item__main"><span class="item__name">{{ f }}<GnTooltip :text="f" /></span></span>
          <GnBadge tone="success">{{ t('mv.resolvedFile') }}</GnBadge>
          <GnButton size="sm" variant="ghost" data-testid="mv-reopen" @click.stop="reopen(f)">{{ t('mv.reopen') }}<GnTooltip :text="t('mv.reopenTip')" /></GnButton>
        </div>
      </template>
      <p v-if="filter && !shown.length && !shownResolved.length" class="muted empty">{{ t('mv.noMatch') }}</p>
      <p v-if="!conflicts.length && info" class="ok">{{ info }}</p>
      <div v-if="!conflicts.length && info && !inProgress && !rebasing" class="next">
        <GnButton variant="primary" size="sm" @click="ws.open('repo', repo)">{{ t('mv.goCommit') }}</GnButton>
      </div>
    </aside>

    <main class="mv__main">
      <p v-if="error" class="err">{{ error }}</p>
      <p v-if="info && conflicts.length" class="ok pad">{{ info }}</p>
      <template v-for="c in conflicts" :key="c.filePath">
        <template v-if="c.filePath === current">
          <LockfilePanel
            v-if="detectLockfile(c.filePath) && !isChoiceKind(c.kind)"
            :key="`lock-${c.filePath}`"
            :repo-id="repo.id"
            :repo-path="repo.path"
            :file-path="c.filePath"
            :rebase="rebasing"
            :conflicts="conflicts.map((x) => x.filePath)"
            @resolved="onLockResolved(c)"
            @open="current = $event"
          />
          <MergeToolBar v-if="!isChoiceKind(c.kind)" :key="c.filePath" :repo-id="repo.id" :repo-path="repo.path" :file-path="c.filePath" :busy="saving" @use="(text: string, done: () => Promise<void>) => useMergeTool(c, text, done)" />
          <div v-if="newConflictResolver" class="mv__legacy">
            <GnButton v-if="useNew(c.filePath)" size="sm" variant="ghost" data-testid="mv-use-legacy" @click="useLegacy(c.filePath, true)">{{ t('mv.useLegacy') }}<GnTooltip :text="t('mv.useLegacyTip')" /></GnButton>
            <GnButton v-else size="sm" variant="ghost" data-testid="mv-use-new" @click="useLegacy(c.filePath, false)">{{ t('mv.useNew') }}</GnButton>
          </div>
          <MergeChoice
            v-if="useNew(c.filePath) && isChoiceKind(c.kind)"
            :block="c"
            :busy="saving"
            :rebase="rebasing"
            :repo-path="repo.path"
            @resolve="(stage: Stage) => resolveSide(c, stage)"
          />
          <MergeResolver
            v-else-if="useNew(c.filePath)"
            :block="c"
            :busy="saving"
            :rebase="rebasing"
            :repo-id="repo.id"
            :repo-path="repo.path"
            :draft-key="draftKey(repo.id, c.filePath)"
            @resolve="(m: string) => resolve(c, m)"
            @forget="forgetRecorded(c)"
          />
          <MergeConflictResolver v-else :block="c" :busy="saving" @resolve="(m: string) => resolve(c, m)" />
        </template>
      </template>
      <ConfirmDialog
        v-if="manualLock"
        :title="t('lock.manualTitle')"
        :lines="[t('lock.manualText', { file: manualLock.block.filePath }), t('lock.manualHint')]"
        :confirm-label="t('lock.manualConfirm')"
        @confirm="confirmManualLock"
        @cancel="manualLock = null"
      />
      <!-- sem arquivo pendente: o passo seguinte da operação em andamento -->
      <div v-if="!conflicts.length && !loading && (inProgress || rebasing || resolvedFiles.length)" class="done" data-testid="mv-done">
        <h3>{{ t('mv.allDone') }}</h3>
        <p class="muted">{{ rebasing ? t('mv.allDoneRebase') : t('mv.allDoneHint') }}</p>
        <OperationBanner v-if="inProgress" :repo-path="repo.path" :kind="inProgress" :conflicts="0" @done="onOpDone" @failed="error = $event" />
        <GnButton v-if="rebasing" variant="primary" data-testid="mv-go-rebase" @click="ws.open('repo', repo)">{{ t('mv.goRebase') }}</GnButton>
      </div>
    </main>
  </div>
</template>

<style scoped lang="scss">
.mv {
  display: flex; height: 100%;
  &__side { flex: none; width: 270px; border-right: 1px solid var(--gn-border); overflow: auto; }
  &__sidehead { display: flex; justify-content: space-between; align-items: center; gap: 6px; padding: 10px 12px; border-bottom: 1px solid var(--gn-border); }
  &__headbtns { display: flex; gap: 6px; }
  &__filter { width: calc(100% - 24px); margin: 8px 12px; }
  &__rerere { display: flex; align-items: center; gap: 6px; padding: 6px 12px 0; font-size: 12px; cursor: pointer; }
  &__rerere-note { margin: 0; padding: 2px 12px 0 30px; font-size: 11px; color: var(--gn-muted); }
  &__legacy { display: flex; justify-content: flex-end; padding: 4px 12px 0; flex: none; }
  &__group { padding: 8px 12px 4px; color: var(--gn-muted); font-size: 11px; text-transform: uppercase; letter-spacing: 0.04em; }
  &__main { flex: 1; display: flex; flex-direction: column; min-width: 0; min-height: 0; > :deep(.mcr), > :deep(.mr), > :deep(.mc) { flex: 1; } }
}
.item {
  display: flex; justify-content: space-between; align-items: center; gap: 6px; padding: 6px 12px; cursor: pointer;
  &:hover { background: var(--gn-surface-2); }
  &--on { background: color-mix(in srgb, var(--gn-accent) 18%, transparent); }
  &--resolved { cursor: default; flex-wrap: wrap; &:hover { background: none; } .item__main { flex-basis: 100%; } }
  &__main { display: flex; flex-direction: column; min-width: 0; flex: 1; }
  &__name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; direction: rtl; text-align: left; }
  &__sum { color: var(--gn-muted); font-size: 11px; }
  &__lock { color: var(--gn-warn); }
}
.muted { color: var(--gn-muted); }
.empty { padding: 20px 14px; margin: 0; }
.err { margin: 0; padding: 8px 12px; color: var(--gn-danger); background: color-mix(in srgb, var(--gn-danger) 10%, transparent); white-space: pre-wrap; }
.ok { color: var(--gn-success); padding: 10px 12px; margin: 0; }
.pad { padding: 6px 12px; }
.next { padding: 0 12px; }
.done { padding: 24px 20px; display: flex; flex-direction: column; align-items: flex-start; gap: 10px; max-width: 560px; h3 { margin: 0; } p { margin: 0; } }
</style>
