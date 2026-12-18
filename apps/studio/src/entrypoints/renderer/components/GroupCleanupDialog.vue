<script setup lang="ts">
// Limpar branches de vários repositórios (#309): escolher, ver a prévia (uma seção por repositório, nada é apagado), confirmar digitando o total de
// remotas, acompanhar e ler o resultado. Cada repositório usa a sua base e as suas protegidas. O relatório único sai antes da primeira exclusão.
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { GnAlert, GnBadge, GnButton, GnDialog, GnSegmented, GnTooltip } from '@git-nexus/ui-kit';
import type { CleanupBlock, CleanupCandidate, CleanupItemResult, CleanupState, GroupCleanupItem, GroupCleanupRecord, GroupCleanupRepo, GroupCleanupRun, RepositoryMeta } from '@git-nexus/git-core/pure';
import { api, errMsg } from '../api';
import { t, type MessageKey } from '../i18n';
import { agoText } from '../sync';
import { startTaskbarTask } from '../taskbar';
import ConfirmDialog from './ConfirmDialog.vue';

const props = defineProps<{ repos: RepositoryMeta[]; group: string }>();
const emit = defineEmits<{ (e: 'close'): void }>();

type Step = 'choose' | 'plan' | 'confirm' | 'run' | 'done';
const step = ref<Step>('choose');
const scope = ref<'local' | 'remote' | 'both'>('local');
const includeSquashed = ref(true);
const prune = ref(false);
const busy = ref(false);
const error = ref('');
const notice = ref('');
const plan = ref<GroupCleanupRepo[]>([]);
const SCOPE_KEYS: Record<'local' | 'remote' | 'both', MessageKey> = { local: 'cleanup.scope.local', remote: 'cleanup.scope.remote', both: 'cleanup.scope.both' };
const scopeOptions = computed(() => (['local', 'remote', 'both'] as const).map((v) => ({ value: v, label: t(SCOPE_KEYS[v]) })));

function edited(): void {
  if (step.value === 'run') return;
  step.value = 'choose';
  plan.value = [];
  picked.value = new Set();
}
async function preview(): Promise<void> {
  if (busy.value || step.value === 'run') return;
  busy.value = true;
  error.value = notice.value = '';
  try {
    plan.value = await api.planGroupCleanup(props.repos.map((r) => r.id), { scope: scope.value, includeSquashed: includeSquashed.value, prune: prune.value });
    picked.value = new Set(); // nada marcado: a pessoa escolhe (ou usa "Selecionar tudo seguro")
    results.value = new Map();
    states.value = new Map();
    done.value = null;
    step.value = 'plan';
  } catch (e) {
    error.value = errMsg(e);
  } finally {
    busy.value = false;
  }
}

// --- a prévia: filtros que valem para todos, o que está marcado e o "seguro" ---
const keyOf = (repoId: string, b: Pick<CleanupCandidate, 'kind' | 'name' | 'remote'>): string => `${repoId}|${b.kind}|${b.remote ?? ''}|${b.name}`;
const labelOf = (b: Pick<CleanupCandidate, 'kind' | 'name' | 'remote'>): string => (b.kind === 'local' ? b.name : `${b.remote}/${b.name}`);
const picked = ref<Set<string>>(new Set());
const prefix = ref('');
const days = ref<number | ''>('');
const onlyRemote = ref(false);
const selectable = (b: CleanupCandidate): boolean => b.reason !== null && b.block === null;
/** As candidatas de um repositório que os filtros deixam à mostra (as que não dá para apagar ficam de fora). */
function rowsOf(r: GroupCleanupRepo): CleanupCandidate[] {
  const p = prefix.value.trim();
  const older = typeof days.value === 'number' && days.value > 0 ? Date.now() / 1000 - days.value * 86400 : Infinity;
  return (r.list?.branches ?? []).filter((b) => b.reason !== null && (!onlyRemote.value || b.kind === 'remote') && (!p || b.name.startsWith(p)) && b.date <= older);
}
const candidates = computed(() => plan.value.flatMap((r) => (r.list?.branches ?? []).filter((b) => b.reason !== null && b.block === null)));
const summary = computed(() =>
  t('gc.summary', {
    repos: plan.value.length,
    locals: candidates.value.filter((b) => b.kind === 'local').length,
    remotes: candidates.value.filter((b) => b.kind === 'remote').length,
    alerts: candidates.value.filter((b) => b.unpublished > 0).length,
  }),
);
function toggle(repoId: string, b: CleanupCandidate, on: boolean): void {
  const next = new Set(picked.value);
  if (on && selectable(b)) next.add(keyOf(repoId, b));
  else next.delete(keyOf(repoId, b));
  picked.value = next;
}
/** "Selecionar tudo seguro": em todos os repositórios (ou só em um), só as que estão à mostra, sem alerta e sem bloqueio. */
function pickSafe(only?: GroupCleanupRepo): void {
  const add = (only ? [only] : plan.value).flatMap((r) => rowsOf(r).filter((b) => b.safe).map((b) => keyOf(r.repoId, b)));
  picked.value = new Set([...picked.value, ...add]);
}
const chosenOf = (r: GroupCleanupRepo): CleanupCandidate[] => (r.list?.branches ?? []).filter((b) => picked.value.has(keyOf(r.repoId, b)));
const chosenRepos = computed(() => plan.value.filter((r) => chosenOf(r).length));
const chosenAll = computed(() => chosenRepos.value.flatMap(chosenOf));
const chosenLocals = computed(() => chosenAll.value.filter((b) => b.kind === 'local').length);
const chosenRemotes = computed(() => chosenAll.value.length - chosenLocals.value);
const chosenUnpublished = computed(() => chosenAll.value.filter((b) => b.unpublished > 0).length);
const pickedText = computed(() => t('gc.picked', { locals: chosenLocals.value, remotes: chosenRemotes.value, repos: chosenRepos.value.length }));
/** Seções recolhidas pela pessoa. */
const shut = ref<Set<string>>(new Set());
function toggleSection(id: string): void {
  const next = new Set(shut.value);
  if (!next.delete(id)) next.add(id);
  shut.value = next;
}
const BLOCK_KEYS: Record<CleanupBlock, MessageKey> = { current: 'cleanup.block.current', base: 'cleanup.block.base', protected: 'cleanup.block.protected', worktree: 'cleanup.block.worktree', remoteDefault: 'cleanup.block.remoteDefault' };
const REASON_KEYS: Record<'merged' | 'equivalent' | 'gone', MessageKey> = { merged: 'cleanup.reason.merged', equivalent: 'cleanup.reason.equivalent', gone: 'cleanup.reason.gone' };
const why = (b: CleanupCandidate): string => (b.block ? t(BLOCK_KEYS[b.block]) : b.reason ? t(REASON_KEYS[b.reason]) : t('cleanup.reason.none'));

// --- confirmar: com remotas, a pessoa digita o total ---
const typed = ref('');
const canDelete = computed(() => chosenAll.value.length > 0 && (chosenRemotes.value === 0 || typed.value.trim() === String(chosenRemotes.value)));
function confirm(): void {
  if (!chosenAll.value.length) return;
  typed.value = '';
  step.value = 'confirm';
}

// --- apagar, o andamento por repositório e o resultado ---
type RepoState = 'waiting' | 'running' | 'done' | 'failed' | 'stopped';
const states = ref<Map<string, { state: RepoState; message?: string }>>(new Map());
const results = ref<Map<string, CleanupItemResult>>(new Map());
const done = ref<GroupCleanupRun | null>(null);
const record = ref<GroupCleanupRecord | null>(null);
const REPO_STATE_KEYS: Record<RepoState, MessageKey> = { waiting: 'gc.state.waiting', running: 'gc.state.running', done: 'gc.state.done', failed: 'gc.state.failed', stopped: 'gc.state.stopped' };
const REPO_TONES: Record<RepoState, 'neutral' | 'accent' | 'success' | 'danger' | 'warn'> = { waiting: 'neutral', running: 'accent', done: 'success', failed: 'danger', stopped: 'neutral' };
const STATE_KEYS: Record<CleanupState, MessageKey> = { deleted: 'cleanup.st.deleted', refused: 'cleanup.st.refused', changed: 'cleanup.st.changed', failed: 'cleanup.st.failed', stopped: 'cleanup.st.stopped' };
const TONES: Record<CleanupState, 'success' | 'warn' | 'danger' | 'neutral'> = { deleted: 'success', refused: 'warn', changed: 'warn', failed: 'danger', stopped: 'neutral' };
const count = (s: CleanupState): number => [...results.value.values()].filter((r) => r.state === s).length;
const runSummary = computed(() =>
  step.value === 'run'
    ? t('gc.progress', { done: [...states.value.values()].filter((s) => s.state !== 'waiting' && s.state !== 'running').length, total: chosenRepos.value.length })
    : (['deleted', 'refused', 'changed', 'failed', 'stopped'] as const).filter((s) => count(s)).map((s) => `${t(STATE_KEYS[s])}: ${count(s)}`).join(' · '),
);
let runId = '';
let icon: ReturnType<typeof startTaskbarTask> | null = null;
let off: (() => void) | null = null;
onMounted(() => {
  off = api.onGroupCleanup((e) => {
    if (e.id !== runId) return;
    if (e.result) {
      const next = new Map(results.value);
      next.set(keyOf(e.repoId, e.result.target), e.result);
      results.value = next;
    }
    if (e.state) {
      const next = new Map(states.value);
      // "esperando o servidor" é um aviso dentro do "apagando"
      next.set(e.repoId, e.state === 'waiting' ? { state: 'running', message: e.message } : { state: e.state, ...(e.message ? { message: e.message } : {}) });
      states.value = next;
      const finished = [...next.values()].filter((s) => s.state !== 'waiting' && s.state !== 'running').length;
      icon?.update((finished / Math.max(1, chosenRepos.value.length)) * 100);
    }
  });
});
onBeforeUnmount(() => {
  off?.();
  icon?.end(false);
});
async function run(): Promise<void> {
  if (!canDelete.value) return;
  const items: GroupCleanupItem[] = chosenRepos.value.map((r) => ({
    repoId: r.repoId,
    base: r.list!.base,
    targets: chosenOf(r).map((b) => ({ kind: b.kind, name: b.name, ...(b.remote ? { remote: b.remote } : {}), sha: b.sha, reason: b.reason ?? 'merged' })),
  }));
  step.value = 'run';
  error.value = notice.value = '';
  results.value = new Map();
  states.value = new Map(chosenRepos.value.map((r) => [r.repoId, { state: 'waiting' as const }]));
  runId = crypto.randomUUID();
  icon = startTaskbarTask('batch');
  try {
    done.value = await api.cleanGroupBranches(items, props.group, runId);
    const next = new Map(results.value);
    for (const r of done.value.repos) for (const x of r.results) next.set(keyOf(r.repoId, x.target), x);
    results.value = next;
    // o registro do grupo (para "Desfazer a limpeza inteira"): o mais novo com este relatório
    record.value = ((await api.listGroupCleanups()) as GroupCleanupRecord[]).find((x) => x.report === done.value!.report) ?? null;
  } catch (e) {
    error.value = errMsg(e);
  } finally {
    icon?.end(count('failed') > 0);
    icon = null;
    step.value = 'done';
  }
}
const stopping = ref(false);
async function stop(): Promise<void> {
  stopping.value = true;
  await api.stopGroupCleanup(runId).catch((e) => (error.value = errMsg(e)));
}
function saveReport(): void {
  if (!done.value) return;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([done.value.reportText], { type: 'text/markdown;charset=utf-8' }));
  a.download = `gitnexus-limpeza-${props.group}.md`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
async function copyPath(): Promise<void> {
  if (!done.value) return;
  await api.copyText(done.value.report).then(() => (notice.value = t('cleanup.pathCopied'))).catch((e) => (error.value = errMsg(e)));
}

// --- desfazer a limpeza inteira: as locais e, à parte, as remotas ---
const asking = ref<'local' | 'remote' | null>(null);
const undone = ref<{ local: boolean; remote: boolean }>({ local: false, remote: false });
const deletedOf = (kind: 'local' | 'remote'): number => [...results.value.values()].filter((r) => r.state === 'deleted' && r.target.kind === kind).length;
function startUndo(): void {
  asking.value = deletedOf('local') && !undone.value.local ? 'local' : 'remote';
}
async function undo(): Promise<void> {
  const kind = asking.value;
  asking.value = null;
  if (!kind || !record.value) return;
  error.value = notice.value = '';
  try {
    const back = await api.undoGroupCleanup(record.value.id, props.group, kind);
    const ok = back.reduce((n, r) => n + r.results.filter((x) => x.ok).length, 0);
    const bad = back.flatMap((r) => [...r.results.filter((x) => !x.ok).map((x) => `${r.name}: ${x.target.name} (${x.message})`), ...(r.error ? [`${r.name}: ${r.error}`] : [])]);
    notice.value = [t('gc.undone', { n: ok }), bad.length ? t('ops.cleanup.notBack', { list: bad.join('; ') }) : ''].filter(Boolean).join(' ');
    undone.value = { ...undone.value, [kind]: true };
    if (kind === 'local' && deletedOf('remote') && !undone.value.remote) asking.value = 'remote';
  } catch (e) {
    error.value = errMsg(e);
  }
}
const canUndo = computed(() => !!record.value && ((deletedOf('local') > 0 && !undone.value.local) || (deletedOf('remote') > 0 && !undone.value.remote)));

const running = computed(() => step.value === 'run');
/** Na execução e no fim, cada seção mostra só as escolhidas. */
const shownOf = (r: GroupCleanupRepo): CleanupCandidate[] => (step.value === 'run' || step.value === 'done' ? chosenOf(r) : rowsOf(r));
const shownRepos = computed(() => (step.value === 'run' || step.value === 'done' ? chosenRepos.value : plan.value));
function close(): void {
  if (running.value) notice.value = t('gc.closeHint');
  else emit('close');
}
</script>

<template>
  <GnDialog width="min(980px, 96vw)" :label="t('gc.title', { group })" initial-focus="[data-testid='gc-preview']" @close="close">
    <div class="gc" data-testid="gc">
      <h3>{{ t('gc.title', { group }) }}</h3>
      <p class="gc__muted">{{ t('gc.intro', { n: repos.length }) }}</p>

      <form class="gc__form" novalidate @submit.prevent="preview">
        <GnSegmented :model-value="scope" :options="scopeOptions" :aria-label="t('cleanup.scope')" data-testid="gc-scope" @update:model-value="scope = $event as 'local' | 'remote' | 'both'; edited()" />
        <label class="gc__chk"><input v-model="includeSquashed" type="checkbox" :disabled="running" data-testid="gc-squashed" @change="edited" /> {{ t('cleanup.squashed') }}<GnTooltip :text="t('cleanup.squashedTip')" /></label>
        <label class="gc__chk"><input v-model="prune" type="checkbox" :disabled="running" data-testid="gc-prune" @change="edited" /> {{ t('cleanup.prune') }}<GnTooltip :text="t('cleanup.pruneTip')" /></label>
        <GnButton type="submit" :variant="step === 'choose' ? 'primary' : undefined" :disabled="busy || running" data-testid="gc-preview">{{ t(step === 'choose' ? 'cleanup.preview' : 'cleanup.again') }}</GnButton>
      </form>

      <p v-if="busy" class="gc__muted" role="status">{{ t('cleanup.looking') }}</p>
      <GnAlert v-if="error" data-testid="gc-error" :dismiss-label="t('err.closeNote')" @dismiss="error = ''">{{ error }}</GnAlert>

      <template v-if="step !== 'choose'">
        <p class="gc__sum" data-testid="gc-summary">{{ summary }}</p>
        <div v-if="step === 'plan'" class="gc__filters" role="group" :aria-label="t('cleanup.filters')">
          <input v-model="prefix" class="gc__text" :placeholder="t('gc.prefix')" :aria-label="t('gc.prefix')" spellcheck="false" autocomplete="off" data-testid="gc-prefix" />
          <label class="gc__chk">{{ t('cleanup.olderThan') }} <input v-model.number="days" class="gc__num" type="number" min="1" :aria-label="t('cleanup.olderThanAria')" data-testid="gc-days" /></label>
          <label class="gc__chk"><input v-model="onlyRemote" type="checkbox" data-testid="gc-only-remote" /> {{ t('gc.onlyRemote') }}</label>
          <span class="gc__grow" />
          <GnButton size="sm" data-testid="gc-safe" @click="pickSafe()">{{ t('cleanup.pickSafe') }}</GnButton>
          <GnButton size="sm" :disabled="!picked.size" data-testid="gc-none" @click="picked = new Set()">{{ t('cleanup.pickNone') }}</GnButton>
        </div>
        <p class="gc__sum" role="status" aria-live="polite" data-testid="gc-status">{{ step === 'plan' || step === 'confirm' ? pickedText : runSummary }}</p>

        <div class="gc__scroll">
          <section v-for="r in shownRepos" :key="r.repoId" class="gc__repo" :aria-label="r.name" :data-repo="r.name">
            <header class="gc__head">
              <GnButton size="sm" variant="ghost" class="gc__toggle" :aria-expanded="!shut.has(r.repoId)" data-testid="gc-section" @click="toggleSection(r.repoId)">
                <strong>{{ r.name }}</strong>
              </GnButton>
              <GnBadge v-if="states.get(r.repoId)" :tone="REPO_TONES[states.get(r.repoId)!.state]" data-testid="gc-repo-state">{{ t(REPO_STATE_KEYS[states.get(r.repoId)!.state]) }}</GnBadge>
              <span v-if="states.get(r.repoId)?.message" class="gc__muted">{{ states.get(r.repoId)!.message }}</span>
              <span v-else-if="r.error" class="gc__err" data-testid="gc-repo-error">{{ r.error }}</span>
              <span v-else-if="step === 'plan'" class="gc__muted">{{ t('gc.repoSum', { n: rowsOf(r).filter(selectable).length, base: r.list?.base ?? '' }) }}</span>
              <span class="gc__grow" />
              <GnButton v-if="step === 'plan' && rowsOf(r).some((b) => b.safe)" size="sm" variant="ghost" :aria-label="t('gc.pickSafeIn', { name: r.name })" data-testid="gc-safe-in" @click="pickSafe(r)">{{ t('gc.pickSafeShort') }}</GnButton>
            </header>
            <table v-if="!shut.has(r.repoId) && shownOf(r).length">
              <thead>
                <tr>
                  <th scope="col"><span class="gn-sr">{{ t('cleanup.col.pick') }}</span></th>
                  <th scope="col">{{ t('cleanup.col.branch') }}</th>
                  <th scope="col">{{ t(step === 'run' || step === 'done' ? 'cleanup.col.result' : 'cleanup.col.why') }}</th>
                  <th scope="col">{{ t('cleanup.col.last') }}</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="b in shownOf(r)" :key="keyOf(r.repoId, b)" :data-branch="labelOf(b)" :class="{ 'gc__row--off': !selectable(b) }">
                  <td><input type="checkbox" :checked="picked.has(keyOf(r.repoId, b))" :disabled="!selectable(b) || step !== 'plan'" :aria-label="t('gc.pickOne', { name: labelOf(b), repo: r.name })" data-testid="gc-pick" @change="toggle(r.repoId, b, ($event.target as HTMLInputElement).checked)" /></td>
                  <th scope="row"><span class="gc__name">{{ labelOf(b) }}</span> <GnBadge :tone="b.kind === 'local' ? 'neutral' : 'accent'">{{ t(b.kind === 'local' ? 'cleanup.kind.local' : 'cleanup.kind.remote') }}</GnBadge></th>
                  <td>
                    <template v-if="results.get(keyOf(r.repoId, b))">
                      <GnBadge :tone="TONES[results.get(keyOf(r.repoId, b))!.state]">{{ t(STATE_KEYS[results.get(keyOf(r.repoId, b))!.state]) }}</GnBadge>
                      <template v-if="results.get(keyOf(r.repoId, b))!.state !== 'deleted'">{{ ' ' }}<span class="gc__muted">{{ results.get(keyOf(r.repoId, b))!.message }}</span></template>
                    </template>
                    <span v-else-if="step === 'run'" class="gc__muted">{{ t('cleanup.waiting') }}</span>
                    <template v-else>
                      {{ why(b) }}
                      <GnBadge v-if="b.unpublished" tone="danger">{{ t('cleanup.unpublished', { n: b.unpublished }) }}</GnBadge>
                    </template>
                  </td>
                  <td class="gc__last"><span>{{ b.subject }}</span> <span class="gc__muted">{{ t('cleanup.by', { author: b.author, when: agoText(b.date * 1000) }) }}</span></td>
                </tr>
              </tbody>
            </table>
          </section>
          <p v-if="!shownRepos.length" class="gc__muted gc__empty" data-testid="gc-empty">{{ t('gc.none') }}</p>
        </div>

        <div v-if="step === 'confirm'" class="gc__confirm" role="group" :aria-label="t('cleanup.confirm.title')" data-testid="gc-confirm">
          <strong>{{ t('gc.confirm.text', { locals: chosenLocals, remotes: chosenRemotes, repos: chosenRepos.length }) }}</strong>
          <p class="gc__muted">{{ t('gc.confirm.repos', { list: chosenRepos.map((r) => r.name).join(', ') }) }}</p>
          <p v-if="chosenUnpublished" class="gc__warn" role="alert">{{ t('cleanup.confirm.unpublished', { n: chosenUnpublished }) }}</p>
          <p class="gc__muted">{{ t('cleanup.confirm.report') }}</p>
          <label v-if="chosenRemotes" class="gc__chk">
            <span>{{ t('cleanup.confirm.type', { n: chosenRemotes }) }}</span>
            <input v-model="typed" class="gc__num" inputmode="numeric" autocomplete="off" data-testid="gc-typed" @keydown.enter.prevent="run" />
          </label>
        </div>
      </template>

      <p v-if="notice" class="gc__muted" role="status" data-testid="gc-notice">{{ notice }}</p>
      <p v-if="done" class="gc__muted" data-testid="gc-report">{{ t('cleanup.reportAt', { path: done.report }) }}</p>
      <div class="gc__btns">
        <template v-if="step === 'done'">
          <GnButton :disabled="!done" data-testid="gc-save" @click="saveReport">{{ t('cleanup.saveReport') }}</GnButton>
          <GnButton :disabled="!done" data-testid="gc-copy" @click="copyPath">{{ t('cleanup.copyPath') }}</GnButton>
          <GnButton v-if="canUndo" data-testid="gc-undo" @click="startUndo">{{ t('gc.undoAll') }}</GnButton>
        </template>
        <span class="gc__grow" />
        <GnButton v-if="!running" data-testid="gc-close" @click="close">{{ t('home.close') }}</GnButton>
        <GnButton v-if="step === 'plan'" variant="danger" :disabled="!chosenAll.length" data-testid="gc-delete" @click="confirm">{{ chosenAll.length ? t('cleanup.delete', { n: chosenAll.length }) : t('cleanup.deleteNone') }}</GnButton>
        <template v-if="step === 'confirm'">
          <GnButton data-testid="gc-back" @click="step = 'plan'">{{ t('cleanup.back') }}</GnButton>
          <GnButton variant="danger" :disabled="!canDelete" data-testid="gc-go" @click="run">{{ t('cleanup.go', { n: chosenAll.length }) }}</GnButton>
        </template>
        <GnButton v-if="running" variant="danger" :disabled="stopping" data-testid="gc-stop" @click="stop">{{ t(stopping ? 'cleanup.stopping' : 'cleanup.stop') }}</GnButton>
      </div>
    </div>
  </GnDialog>
  <ConfirmDialog
    v-if="asking"
    :title="t(asking === 'local' ? 'gc.undoLocal.title' : 'gc.undoRemote.title')"
    :lines="[t(asking === 'local' ? 'gc.undoLocal.text' : 'gc.undoRemote.text', { n: deletedOf(asking) })]"
    :confirm-label="t(asking === 'local' ? 'ops.cleanup.askLocal.go' : 'ops.cleanup.askRemote.go')"
    :danger="asking === 'remote'"
    @confirm="undo"
    @cancel="asking = null"
  />
</template>

<style scoped lang="scss">
.gc {
  padding: 18px 20px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  h3 { margin: 0; font-size: 15px; }
  p { margin: 0; }
  &__muted { color: var(--gn-muted); font-size: 12px; }
  &__err { color: var(--gn-danger); font-size: 12px; overflow-wrap: anywhere; }
  &__warn { color: var(--gn-danger); font-weight: 600; }
  &__sum { font-weight: 600; font-size: 12.5px; }
  &__form, &__filters { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; }
  &__chk { display: inline-flex; align-items: center; gap: 6px; font-size: 12.5px; cursor: pointer; }
  &__text { flex: 1 1 180px; min-width: 0; font-family: var(--gn-mono); }
  &__num { width: 64px; }
  &__grow { flex: 1; }
  &__scroll { max-height: min(460px, 50vh); overflow: auto; border: 1px solid var(--gn-border); border-radius: var(--gn-radius); }
  &__repo + &__repo { border-top: 1px solid var(--gn-border); }
  &__head { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; padding: 6px 10px; background: var(--gn-surface-2); position: sticky; top: 0; z-index: 1; }
  &__toggle.gn-btn { padding: 2px 4px; }
  &__empty { padding: 20px; text-align: center; }
  table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
  thead th { color: var(--gn-muted); font-weight: 400; font-size: 12px; }
  th, td { padding: 5px 10px; text-align: left; vertical-align: top; }
  tbody th { font-weight: 600; }
  tbody tr + tr { border-top: 1px solid var(--gn-border); }
  td:first-child { width: 28px; }
  &__row--off { color: var(--gn-muted); }
  &__name { font-family: var(--gn-mono); overflow-wrap: anywhere; }
  &__last { max-width: 320px; overflow-wrap: anywhere; }
  &__confirm { display: flex; flex-direction: column; gap: 6px; padding: 10px 12px; border: 1px solid var(--gn-danger); border-radius: var(--gn-radius); }
  &__btns { display: flex; flex-wrap: wrap; gap: 8px; }
}
</style>
