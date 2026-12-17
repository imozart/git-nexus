<script setup lang="ts">
// Limpar branches (#297): escolher a base, ver a prévia (nada é apagado), confirmar e ler o resultado. Antes de apagar, o worker grava o relatório de
// restauração. A tabela é a mesma do começo ao fim: só o estado de cada linha muda.
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { GnBadge, GnButton, GnIcon, GnSegmented, GnTooltip } from '@git-nexus/ui-kit';
import type { CleanupBlock, CleanupCandidate, CleanupItemResult, CleanupList, CleanupRunDone, CleanupState, CleanupTarget, RepositoryMeta } from '@git-nexus/git-core/pure';
import { api, errMsg } from '../../api';
import { t, type MessageKey } from '../../i18n';
import { agoText } from '../../sync';
import { useWorkspaceStore } from '../../stores/workspace';
import { startTaskbarTask } from '../../taskbar';
import ComboBox from '../ComboBox.vue';

const props = defineProps<{ repo: RepositoryMeta }>();
const ws = useWorkspaceStore();

// --- o que fica lembrado por repositório: a base escolhida e as branches que a pessoa mandou "sempre proteger" ---
const PREF = `gitnexus.cleanup.${props.repo.id}`;
const saved = ((): { base?: string; protect?: string[] } => {
  try {
    return JSON.parse(localStorage.getItem(PREF) ?? '{}') as { base?: string; protect?: string[] };
  } catch {
    return {};
  }
})();
const base = ref(typeof saved.base === 'string' ? saved.base : '');
const protect = ref<string[]>(Array.isArray(saved.protect) ? saved.protect.filter((x) => typeof x === 'string') : []);
const remember = (): void => localStorage.setItem(PREF, JSON.stringify({ base: base.value, protect: protect.value }));

type Step = 'choose' | 'plan' | 'confirm' | 'run' | 'done';
const step = ref<Step>('choose');
const scope = ref<'local' | 'remote' | 'both'>('local');
const remote = ref('');
const includeSquashed = ref(true);
const prune = ref(false);
const busy = ref(false);
const error = ref('');
const notice = ref('');
const list = ref<CleanupList | null>(null);

// --- as bases e os remotos que o repositório tem ---
const branchNames = ref<string[]>([]);
const remotes = ref<string[]>([]);
onMounted(async () => {
  try {
    const b = await api.listBranches(props.repo.path);
    remotes.value = b.remoteNames;
    branchNames.value = [...b.remotes.map((x) => x.name), ...b.locals.map((x) => x.name)];
    if (!remote.value) remote.value = b.remoteNames.includes('origin') ? 'origin' : (b.remoteNames[0] ?? '');
  } catch {
    /* sem a lista, a base automática continua valendo */
  }
});
const baseOptions = computed(() => [{ value: '', label: t('cleanup.baseAuto') }, ...branchNames.value.map((n) => ({ value: n, label: n }))]);
const remoteOptions = computed(() => remotes.value.map((r) => ({ value: r, label: r })));
const SCOPE_KEYS: Record<'local' | 'remote' | 'both', MessageKey> = { local: 'cleanup.scope.local', remote: 'cleanup.scope.remote', both: 'cleanup.scope.both' };
const scopeOptions = computed(() => (['local', 'remote', 'both'] as const).map((v) => ({ value: v, label: t(SCOPE_KEYS[v]), disabled: v !== 'local' && !remotes.value.length })));

/** Mudou a base, o escopo ou as opções: a prévia que está na tela não vale mais. */
function edited(): void {
  if (step.value === 'run') return;
  step.value = 'choose';
  list.value = null;
  picked.value = new Set();
  error.value = notice.value = '';
}

async function preview(): Promise<void> {
  if (busy.value || step.value === 'run') return;
  busy.value = true;
  error.value = notice.value = '';
  try {
    remember();
    list.value = await api.listCleanableBranches(props.repo.path, {
      ...(base.value ? { base: base.value } : {}),
      scope: scope.value,
      ...(scope.value !== 'local' && remote.value ? { remote: remote.value } : {}),
      includeSquashed: includeSquashed.value,
      prune: prune.value,
      protected: protect.value,
    });
    if (list.value.pruneError) notice.value = t('cleanup.pruneFailed', { error: list.value.pruneError });
    picked.value = new Set();
    results.value = new Map();
    done.value = null;
    stopping.value = false;
    step.value = 'plan';
  } catch (e) {
    error.value = errMsg(e);
  } finally {
    busy.value = false;
  }
}

// --- a prévia: filtros, o que está marcado e o "seguro" ---
const keyOf = (b: Pick<CleanupCandidate, 'kind' | 'name' | 'remote'>): string => `${b.kind}:${b.remote ?? ''}:${b.name}`;
const labelOf = (b: Pick<CleanupCandidate, 'kind' | 'name' | 'remote'>): string => (b.kind === 'local' ? b.name : `${b.remote}/${b.name}`);
const picked = ref<Set<string>>(new Set());
const showAll = ref(false);
const text = ref('');
const author = ref('');
const days = ref<number | ''>('');
const authors = computed(() => [...new Set((list.value?.branches ?? []).map((b) => b.author).filter(Boolean))].sort((a, b) => a.localeCompare(b)));
const authorOptions = computed(() => [{ value: '', label: t('cleanup.anyAuthor') }, ...authors.value.map((a) => ({ value: a, label: a }))]);
/** Só dá para marcar quem tem motivo e não está bloqueada. */
const selectable = (b: CleanupCandidate): boolean => b.reason !== null && b.block === null;
const rows = computed(() => {
  const needle = text.value.trim().toLocaleLowerCase();
  const older = typeof days.value === 'number' && days.value > 0 ? Date.now() / 1000 - days.value * 86400 : Infinity;
  return (list.value?.branches ?? []).filter(
    (b) => (showAll.value || b.reason !== null) && (!needle || labelOf(b).toLocaleLowerCase().includes(needle)) && (!author.value || b.author === author.value) && b.date <= older,
  );
});
const hidden = computed(() => (list.value?.branches.length ?? 0) - rows.value.length);
function toggle(b: CleanupCandidate, on: boolean): void {
  const next = new Set(picked.value);
  if (on && selectable(b)) next.add(keyOf(b));
  else next.delete(keyOf(b));
  picked.value = next;
}
/** "Selecionar tudo seguro": só as que estão à mostra, sem alerta e sem bloqueio. */
function pickSafe(): void {
  picked.value = new Set([...picked.value, ...rows.value.filter((b) => b.safe).map(keyOf)]);
}
const chosen = computed(() => (list.value?.branches ?? []).filter((b) => picked.value.has(keyOf(b))));
const chosenLocals = computed(() => chosen.value.filter((b) => b.kind === 'local').length);
const chosenRemotes = computed(() => chosen.value.length - chosenLocals.value);
const chosenUnpublished = computed(() => chosen.value.filter((b) => b.unpublished > 0).length);
/** "2 branches locais e 1 branch remota em origin" */
const chosenText = computed(() =>
  [chosenLocals.value ? t('cleanup.confirm.locals', { n: chosenLocals.value }) : '', chosenRemotes.value ? t('cleanup.confirm.remotes', { n: chosenRemotes.value, remote: list.value?.remote ?? '' }) : '']
    .filter(Boolean)
    .join(t('cleanup.and')),
);
/** "Marcadas: 2 branches locais e 1 branch remota em origin" */
const pickedText = computed(() => (chosen.value.length ? t('cleanup.picked', { what: chosenText.value }) : t('cleanup.pickedNone')));

/** "Sempre proteger": entra na lista lembrada e sai da seleção na hora (sem refazer a prévia). */
function alwaysProtect(b: CleanupCandidate): void {
  if (!protect.value.includes(b.name)) protect.value = [...protect.value, b.name];
  remember();
  for (const x of list.value?.branches ?? []) if (x.name === b.name) Object.assign(x, { block: 'protected' as const, safe: false });
  picked.value = new Set([...picked.value].filter((k) => !k.endsWith(`:${b.name}`)));
  notice.value = t('cleanup.protected', { name: b.name });
}
function unprotect(name: string): void {
  protect.value = protect.value.filter((x) => x !== name);
  remember();
  edited();
}

const BLOCK_KEYS: Record<CleanupBlock, MessageKey> = { current: 'cleanup.block.current', base: 'cleanup.block.base', protected: 'cleanup.block.protected', worktree: 'cleanup.block.worktree', remoteDefault: 'cleanup.block.remoteDefault' };
const REASON_KEYS: Record<'merged' | 'equivalent' | 'gone', MessageKey> = { merged: 'cleanup.reason.merged', equivalent: 'cleanup.reason.equivalent', gone: 'cleanup.reason.gone' };
/** Por que dá (ou não dá) para apagar, em texto. */
/** A cor do motivo: mergeada em verde, equivalente (squash) em azul, remota apagada em amarelo; o que não pode sair fica neutro. */
const whyTone = (b: CleanupCandidate): 'success' | 'accent' | 'warn' | 'neutral' => (b.block || !b.reason ? 'neutral' : b.reason === 'merged' ? 'success' : b.reason === 'equivalent' ? 'accent' : 'warn');
const why = (b: CleanupCandidate): string => (b.block ? t(BLOCK_KEYS[b.block]) : b.reason ? t(REASON_KEYS[b.reason]) : t('cleanup.reason.none'));

// --- confirmar: com remotas, a pessoa digita quantas vai apagar ---
const typed = ref('');
const canDelete = computed(() => chosen.value.length > 0 && (chosenRemotes.value === 0 || typed.value.trim() === String(chosenRemotes.value)));
function confirm(): void {
  if (!chosen.value.length) return;
  typed.value = '';
  step.value = 'confirm';
}

// --- apagar, o andamento e o resultado ---
const STATE_KEYS: Record<CleanupState, MessageKey> = { deleted: 'cleanup.st.deleted', refused: 'cleanup.st.refused', changed: 'cleanup.st.changed', failed: 'cleanup.st.failed', stopped: 'cleanup.st.stopped' };
const TONES: Record<CleanupState, 'success' | 'warn' | 'danger' | 'neutral'> = { deleted: 'success', refused: 'warn', changed: 'warn', failed: 'danger', stopped: 'neutral' };
const results = ref<Map<string, CleanupItemResult>>(new Map());
const done = ref<CleanupRunDone | null>(null);
const progress = computed(() => t('cleanup.progress', { done: results.value.size, total: chosen.value.length }));
const count = (s: CleanupState): number => [...results.value.values()].filter((r) => r.state === s).length;
const summary = computed(() => (['deleted', 'refused', 'changed', 'failed', 'stopped'] as const).filter((s) => count(s)).map((s) => `${t(STATE_KEYS[s])}: ${count(s)}`).join(' · '));
let runId = '';
let icon: ReturnType<typeof startTaskbarTask> | null = null;
let off: (() => void) | null = null;
onMounted(() => {
  off = api.onBranchCleanup((e) => {
    if (e.id !== runId) return;
    const next = new Map(results.value);
    next.set(keyOf(e.result.target), e.result);
    results.value = next;
    icon?.update((e.done / e.total) * 100);
  });
});
onBeforeUnmount(() => {
  off?.();
  icon?.end(false);
});
async function run(): Promise<void> {
  if (!canDelete.value) return;
  const targets: CleanupTarget[] = chosen.value.map((b) => ({ kind: b.kind, name: b.name, ...(b.remote ? { remote: b.remote } : {}), sha: b.sha, reason: b.reason ?? 'merged' }));
  step.value = 'run';
  error.value = notice.value = '';
  results.value = new Map();
  done.value = null;
  stopping.value = false;
  runId = crypto.randomUUID();
  icon = startTaskbarTask('batch');
  try {
    done.value = await api.cleanBranches(props.repo.path, targets, list.value?.base ?? '', runId);
    for (const r of done.value.results) results.value.set(keyOf(r.target), r);
    results.value = new Map(results.value);
  } catch (e) {
    error.value = errMsg(e);
  } finally {
    icon?.end(count('failed') > 0);
    icon = null;
    step.value = 'done';
    ws.bump(props.repo.id); // o seletor de branch e o grafo leem de novo
  }
}
const stopping = ref(false);
async function stop(): Promise<void> {
  stopping.value = true;
  try {
    await api.stopCleanBranches(runId);
  } catch (e) {
    error.value = errMsg(e);
  }
}
function saveReport(): void {
  if (!done.value) return;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([done.value.reportText], { type: 'text/markdown;charset=utf-8' }));
  a.download = `gitnexus-limpeza-${props.repo.name}.md`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
async function copyPath(): Promise<void> {
  if (!done.value) return;
  try {
    await api.copyText(done.value.report);
    notice.value = t('cleanup.pathCopied');
  } catch (e) {
    error.value = errMsg(e);
  }
}
function again(): void {
  stopping.value = false;
  done.value = null;
  void preview();
}
/** Na execução e no fim, a tabela mostra só as escolhidas. */
const shown = computed(() => (step.value === 'run' || step.value === 'done' ? chosen.value : rows.value));
const resultOf = (b: CleanupCandidate): CleanupItemResult | undefined => results.value.get(keyOf(b));
</script>

<template>
  <section class="bc" data-testid="cleanup-panel">
    <header class="bc__head">
      <h2>{{ t('cleanup.title') }}</h2>
      <p class="bc__intro">{{ t('cleanup.intro') }}</p>
    </header>

    <form class="bc__form" novalidate @submit.prevent="preview">
      <label class="bc__field">
        <span>{{ t('cleanup.base') }}</span>
        <ComboBox v-model="base" class="bc__combo" :options="baseOptions" :disabled="busy || step === 'run'" :aria-label="t('cleanup.base')" data-testid="cleanup-base" @update:model-value="edited" />
      </label>
      <GnSegmented :model-value="scope" :options="scopeOptions" :aria-label="t('cleanup.scope')" data-testid="cleanup-scope" @update:model-value="scope = $event as 'local' | 'remote' | 'both'; edited()" />
      <label v-if="scope !== 'local' && remotes.length > 1" class="bc__field">
        <span>{{ t('cleanup.remote') }}</span>
        <ComboBox v-model="remote" class="bc__combo bc__combo--small" :options="remoteOptions" :aria-label="t('cleanup.remote')" data-testid="cleanup-remote" @update:model-value="edited" />
      </label>
      <label class="bc__chk"><input v-model="includeSquashed" type="checkbox" data-testid="cleanup-squashed" @change="edited" /> {{ t('cleanup.squashed') }}<GnTooltip :text="t('cleanup.squashedTip')" /></label>
      <label class="bc__chk"><input v-model="prune" type="checkbox" :disabled="!remotes.length" data-testid="cleanup-prune" @change="edited" /> {{ t('cleanup.prune') }}<GnTooltip :text="t('cleanup.pruneTip')" /></label>
      <GnButton type="submit" :variant="step === 'choose' ? 'primary' : undefined" :disabled="busy || step === 'run'" data-testid="cleanup-preview">{{ t(step === 'choose' ? 'cleanup.preview' : 'cleanup.again') }}</GnButton>
    </form>
    <p v-if="protect.length" class="bc__muted" data-testid="cleanup-protect">
      {{ t('cleanup.alsoProtected') }}
      <template v-for="n in protect" :key="n"><GnButton size="sm" variant="ghost" class="bc__chip" :aria-label="t('cleanup.unprotect', { name: n })" @click="unprotect(n)">{{ n }} ×</GnButton></template>
    </p>

    <p v-if="busy" class="bc__muted" role="status">{{ t('cleanup.looking') }}</p>
    <p v-if="error" class="bc__err" role="alert" data-testid="cleanup-error">{{ error }}</p>
    <p v-if="notice" class="bc__muted" role="status" data-testid="cleanup-notice">{{ notice }}</p>

    <template v-if="list && step !== 'choose'">
      <div v-if="step === 'plan'" class="bc__filters" role="group" :aria-label="t('cleanup.filters')">
        <input v-model="text" class="bc__text" :placeholder="t('cleanup.filterText')" :aria-label="t('cleanup.filterText')" spellcheck="false" autocomplete="off" data-testid="cleanup-filter" />
        <ComboBox v-model="author" class="bc__combo bc__combo--small" :options="authorOptions" :aria-label="t('cleanup.author')" data-testid="cleanup-author" />
        <label class="bc__chk">{{ t('cleanup.olderThan') }} <input v-model.number="days" class="bc__num" type="number" min="1" :aria-label="t('cleanup.olderThanAria')" data-testid="cleanup-days" /></label>
        <label class="bc__chk"><input v-model="showAll" type="checkbox" data-testid="cleanup-all" /> {{ t('cleanup.showAll') }}</label>
        <span class="bc__grow" />
        <GnButton size="sm" data-testid="cleanup-safe" @click="pickSafe">{{ t('cleanup.pickSafe') }}</GnButton>
        <GnButton size="sm" :disabled="!picked.size" data-testid="cleanup-none" @click="picked = new Set()">{{ t('cleanup.pickNone') }}</GnButton>
      </div>
      <p class="bc__sum" role="status" aria-live="polite" data-testid="cleanup-status">
        <template v-if="step === 'plan'">{{ t('cleanup.baseUsed', { base: list.base }) }} · {{ pickedText }}<template v-if="hidden"> · {{ t('cleanup.hidden', { n: hidden }) }}</template></template>
        <template v-else-if="step === 'run'">{{ progress }}</template>
        <template v-else-if="step === 'done'">{{ summary }}</template>
        <template v-else>{{ pickedText }}</template>
      </p>

      <div v-if="shown.length" class="bc__scroll">
        <table>
          <thead>
            <tr>
              <th scope="col"><span class="gn-sr">{{ t('cleanup.col.pick') }}</span></th>
              <th scope="col">{{ t('cleanup.col.branch') }}</th>
              <th scope="col">{{ t(step === 'run' || step === 'done' ? 'cleanup.col.result' : 'cleanup.col.why') }}</th>
              <th scope="col">{{ t('cleanup.col.last') }}</th>
              <th scope="col"><span class="gn-sr">{{ t('cleanup.col.actions') }}</span></th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="b in shown" :key="keyOf(b)" :data-branch="labelOf(b)" :class="{ 'bc__row--off': !selectable(b) }">
              <td>
                <span v-if="b.block" class="bc__lock" data-testid="cleanup-lock"><GnIcon name="shield" /><GnTooltip :text="why(b)" /></span>
                <!-- a protegida mostra o cadeado; a caixa desligada fica só para o leitor de tela -->
                <input type="checkbox" :class="{ 'gn-sr': b.block }" :checked="picked.has(keyOf(b))" :disabled="!selectable(b) || step !== 'plan'" :aria-label="t('cleanup.pickOne', { name: labelOf(b) })" data-testid="cleanup-pick" @change="toggle(b, ($event.target as HTMLInputElement).checked)" />
              </td>
              <th scope="row">
                <GnIcon :name="b.kind === 'local' ? 'git-branch' : 'cloud'" class="bc__bicon" />
                <span class="bc__name">{{ labelOf(b) }}</span>
                <GnBadge :tone="b.kind === 'local' ? 'neutral' : 'accent'">{{ t(b.kind === 'local' ? 'cleanup.kind.local' : 'cleanup.kind.remote') }}</GnBadge>
              </th>
              <td>
                <template v-if="resultOf(b)">
                  <GnBadge :tone="TONES[resultOf(b)!.state]">{{ t(STATE_KEYS[resultOf(b)!.state]) }}</GnBadge>
                  <!-- "Apagada" já diz tudo; nos outros, a mensagem explica o porquê -->
                  <template v-if="resultOf(b)!.state !== 'deleted'">{{ ' ' }}<span class="bc__muted">{{ resultOf(b)!.message }}</span></template>
                </template>
                <span v-else-if="step === 'run'" class="bc__muted">{{ t('cleanup.waiting') }}</span>
                <template v-else>
                  <GnBadge :tone="whyTone(b)" data-testid="cleanup-why"><GnIcon v-if="b.block === 'protected'" name="shield" />{{ why(b) }}</GnBadge>
                  <GnBadge v-if="b.unpublished" tone="danger" data-testid="cleanup-unpublished">{{ t('cleanup.unpublished', { n: b.unpublished }) }}</GnBadge>
                </template>
              </td>
              <td class="bc__last"><span class="bc__msg">{{ b.subject }}</span> <span class="bc__muted">{{ t('cleanup.by', { author: b.author, when: agoText(b.date * 1000) }) }}</span></td>
              <td><GnButton v-if="step === 'plan' && !b.block" size="sm" variant="ghost" :aria-label="t('cleanup.protectOne', { name: b.name })" data-testid="cleanup-protect-one" @click="alwaysProtect(b)">{{ t('cleanup.protectBtn') }}</GnButton></td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-else class="bc__muted" data-testid="cleanup-empty">{{ t(list.branches.length ? 'cleanup.noneShown' : 'cleanup.none') }}</p>

      <!-- confirmar: o resumo, o alerta e, com remotas, o número digitado -->
      <div v-if="step === 'confirm'" class="bc__confirm" role="group" :aria-label="t('cleanup.confirm.title')" data-testid="cleanup-confirm">
        <strong>{{ t('cleanup.confirm.text', { what: chosenText }) }}</strong>
        <p v-if="chosenUnpublished" class="bc__warn" role="alert">{{ t('cleanup.confirm.unpublished', { n: chosenUnpublished }) }}</p>
        <p class="bc__muted">{{ t('cleanup.confirm.report') }}</p>
        <label v-if="chosenRemotes" class="bc__field">
          <span>{{ t('cleanup.confirm.type', { n: chosenRemotes }) }}</span>
          <input v-model="typed" class="bc__num" inputmode="numeric" autocomplete="off" data-testid="cleanup-typed" @keydown.enter.prevent="run" />
        </label>
      </div>

      <div class="bc__btns" :class="{ 'bc__btns--foot': step === 'plan' }">
        <template v-if="step === 'plan'">
          <GnIcon name="info" class="bc__info" />
          <span class="bc__footsum" data-testid="cleanup-foot"><strong>{{ pickedText }}</strong> {{ t('cleanup.footReport') }}</span>
          <GnButton variant="danger" :disabled="!chosen.length" data-testid="cleanup-delete" @click="confirm">{{ chosen.length ? t('cleanup.delete', { n: chosen.length }) : t('cleanup.deleteNone') }}</GnButton>
        </template>
        <template v-else-if="step === 'confirm'">
          <GnButton data-testid="cleanup-back" @click="step = 'plan'">{{ t('cleanup.back') }}</GnButton>
          <GnButton variant="danger" :disabled="!canDelete" data-testid="cleanup-go" @click="run">{{ t('cleanup.go', { n: chosen.length }) }}</GnButton>
        </template>
        <template v-else-if="step === 'run'">
          <GnButton variant="danger" :disabled="stopping" data-testid="cleanup-stop" @click="stop">{{ t(stopping ? 'cleanup.stopping' : 'cleanup.stop') }}</GnButton>
        </template>
        <template v-else-if="step === 'done'">
          <GnButton :disabled="!done" data-testid="cleanup-save" @click="saveReport">{{ t('cleanup.saveReport') }}</GnButton>
          <GnButton :disabled="!done" data-testid="cleanup-copy" @click="copyPath">{{ t('cleanup.copyPath') }}</GnButton>
          <GnButton data-testid="cleanup-new" @click="again">{{ t('cleanup.newPreview') }}</GnButton>
        </template>
      </div>
      <p v-if="done" class="bc__muted" data-testid="cleanup-report">{{ t('cleanup.reportAt', { path: done.report }) }}</p>
    </template>
  </section>
</template>

<style scoped lang="scss">
.bc {
  padding: 14px 18px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  p { margin: 0; }
  &__head { h2 { margin: 0 0 2px; font-size: 16px; } }
  &__intro { font-size: 12px; color: var(--gn-muted); max-width: 80ch; }
  &__form, &__filters { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; }
  &__field { display: inline-flex; align-items: center; gap: 6px; font-size: 12.5px; }
  &__combo { min-width: 220px; }
  &__combo--small { min-width: 150px; }
  &__chk { display: inline-flex; align-items: center; gap: 6px; font-size: 12.5px; cursor: pointer; }
  &__text { flex: 1 1 180px; min-width: 0; font-family: var(--gn-mono); }
  &__num { width: 64px; }
  &__grow { flex: 1; }
  &__chip { font-family: var(--gn-mono); }
  &__muted { color: var(--gn-muted); font-size: 12px; }
  &__err { color: var(--gn-danger); overflow-wrap: anywhere; }
  &__warn { color: var(--gn-danger); font-weight: 600; }
  &__sum { font-weight: 600; font-size: 12.5px; }
  &__scroll { max-height: min(460px, 55vh); overflow: auto; border: 1px solid var(--gn-border); border-radius: var(--gn-radius); background: var(--gn-surface); }
  table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
  thead th { position: sticky; top: 0; z-index: 1; background: var(--gn-surface); color: var(--gn-muted); font-weight: 600; font-size: 11px; letter-spacing: 0.06em; text-transform: uppercase; border-bottom: 1px solid var(--gn-border); }
  th, td { padding: 7px 10px; text-align: left; vertical-align: middle; }
  tbody tr:hover { background: var(--gn-surface-2); }
  tbody th { font-weight: 600; }
  tbody tr + tr { border-top: 1px solid var(--gn-border); }
  td:first-child { width: 28px; }
  td:last-child { white-space: nowrap; }
  &__row--off { color: var(--gn-muted); }
  &__name { font-family: var(--gn-mono); margin-right: 6px; overflow-wrap: anywhere; }
  &__bicon { color: var(--gn-muted); margin-right: 6px; vertical-align: -2px; }
  &__lock { display: inline-flex; color: var(--gn-muted); }
  &__last { max-width: 340px; }
  &__msg { overflow-wrap: anywhere; }
  &__confirm { display: flex; flex-direction: column; gap: 6px; padding: 10px 12px; border: 1px solid var(--gn-danger); border-radius: var(--gn-radius); }
  &__btns { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
  /* o rodapé do plano: quantas estão marcadas, o aviso do relatório e o botão de apagar */
  &__btns--foot { padding: 10px 12px; border: 1px solid var(--gn-border); border-radius: var(--gn-radius); background: var(--gn-surface); }
  &__info { color: var(--gn-accent); flex: none; }
  &__footsum { flex: 1; min-width: 200px; font-size: 12.5px; }
}
</style>
