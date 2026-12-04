<script setup lang="ts">
// Ações em lote (#308): escolher a ação, ver a prévia (nada muda), executar, parar e ler o relatório. A tabela é a mesma do começo ao fim: só o estado muda.
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { GnBadge, GnButton, GnDialog, GnIconButton } from '@git-nexus/ui-kit';
import { BATCH_ACTIONS, BATCH_QUERIES, MAX_QUERY_COUNT, batchCsv, batchMarkdown, batchStateText, type BatchAction, type BatchQuery, type BatchRow, type BatchState, type RepositoryMeta } from '@git-nexus/git-core/pure';
import { api, errMsg } from '../api';
import { t, type MessageKey } from '../i18n';
import { useRepositoriesStore } from '../stores/repositories';
import { HOME_TAB, useWorkspaceStore } from '../stores/workspace';
import { startTaskbarTask } from '../taskbar';
import ComboBox from './ComboBox.vue';
import ConfirmDialog from './ConfirmDialog.vue';

const props = defineProps<{ repos: RepositoryMeta[] }>();
const emit = defineEmits<{ (e: 'close'): void }>();

interface Row extends BatchRow {
  id: string;
  publishes?: string;
}

const store = useRepositoriesStore();
const ws = useWorkspaceStore();
const type = ref<BatchAction['type']>('fetch');
/** O nome da branch ou da tag. */
const name = ref('');
const base = ref('');
const message = ref('');
const publish = ref(false);
const query = ref<BatchQuery>('status');
const queryCount = ref(10);
const confirming = ref(false);
const openingAll = ref(false);
/** Em quem o lote vale agora: todos os que a pessoa trouxe ou, ao repetir, só os que falharam. */
const targets = ref<RepositoryMeta[]>([...props.repos]);
const step = ref<'choose' | 'plan' | 'run' | 'done'>('choose');
const rows = ref<Row[]>([]);
const busy = ref(false);
const error = ref('');
const notice = ref('');
const ACTION_KEYS: Record<BatchAction['type'], MessageKey> = { fetch: 'batch.action.fetch', pull: 'batch.action.pull', switch: 'batch.action.switch', branch: 'batch.action.branch', tag: 'batch.action.tag', pushTag: 'batch.action.pushTag', analyze: 'batch.action.analyze', optimize: 'batch.action.optimize', query: 'batch.action.query' };
const QUERY_KEYS: Record<BatchQuery, MessageKey> = { status: 'batch.query.status', log: 'batch.query.log', branches: 'batch.query.branches', describe: 'batch.query.describe' };
const queryOptions = computed(() => BATCH_QUERIES.map((q) => ({ value: q, label: t(QUERY_KEYS[q]) })));
const options = computed(() => BATCH_ACTIONS.map((a) => ({ value: a, label: t(ACTION_KEYS[a]) })));
const action = computed<BatchAction>(() => {
  const n = name.value.trim();
  switch (type.value) {
    case 'switch':
      return { type: 'switch', branch: n };
    case 'branch':
      return { type: 'branch', branch: n, base: base.value.trim(), publish: publish.value };
    case 'tag':
      return { type: 'tag', tag: n, message: message.value.trim(), publish: publish.value };
    case 'pushTag':
      return { type: 'pushTag', tag: n };
    case 'query':
      return { type: 'query', query: query.value, count: Number(queryCount.value) };
    default:
      return { type: type.value };
  }
});
const NAMED: BatchAction['type'][] = ['switch', 'branch', 'tag', 'pushTag'];
const named = computed(() => NAMED.includes(type.value));
/** Analisar e otimizar (#310): dá para parar também quem já está rodando. */
const isHealth = computed(() => type.value === 'analyze' || type.value === 'optimize');
const isTag = computed(() => type.value === 'tag' || type.value === 'pushTag');
const nameLabel = computed(() => t(isTag.value ? 'batch.tag' : type.value === 'branch' ? 'batch.newBranch' : 'batch.branch'));
const canPlan = computed(() => !busy.value && step.value !== 'run' && targets.value.length > 0 && (!named.value || !!name.value.trim()) && (type.value !== 'tag' || !!message.value.trim()));
const running = computed(() => step.value === 'run');

const toRun = computed(() => rows.value.filter((r) => r.state === 'waiting').length);
const count = (s: BatchState): number => rows.value.filter((r) => r.state === s).length;
const finished = computed(() => rows.value.filter((r) => r.state !== 'waiting' && r.state !== 'running').length);
const ORDER: BatchState[] = ['ok', 'failed', 'skipped', 'stopped', 'running', 'waiting'];
/** "feito: 3 · falhou: 1 · ignorado: 2" */
const summary = computed(() => ORDER.filter((s) => count(s)).map((s) => `${batchStateText(s)}: ${count(s)}`).join(' · '));
const status = computed(() => (step.value === 'plan' ? t('batch.planSum', { n: toRun.value, total: rows.value.length }) : step.value === 'choose' ? '' : summary.value));
const TONES: Record<BatchState, 'neutral' | 'accent' | 'success' | 'danger' | 'warn'> = { waiting: 'neutral', running: 'accent', ok: 'success', failed: 'danger', skipped: 'warn', stopped: 'neutral' };

/** Mudou a ação ou a branch: a prévia que está na tela não vale mais. */
function edited(): void {
  if (running.value) return;
  step.value = 'choose';
  rows.value = [];
  error.value = '';
}
async function preview(): Promise<void> {
  if (!canPlan.value) return;
  busy.value = true;
  error.value = notice.value = '';
  try {
    const plan = await api.planBatch(targets.value.map((r) => r.id), action.value);
    const byId = new Map(targets.value.map((r) => [r.id, r]));
    rows.value = plan.flatMap((p) => {
      const r = byId.get(p.repoId);
      return r ? [{ id: r.id, name: r.name, path: r.path, state: p.run ? ('waiting' as const) : ('skipped' as const), text: p.text, commands: p.commands, ...(p.run && p.publishes ? { publishes: p.publishes } : {}) }] : [];
    });
    step.value = 'plan';
  } catch (e) {
    error.value = errMsg(e);
  } finally {
    busy.value = false;
  }
}

// --- execução ---
let batchId = '';
/** O worker já conhece o lote: um "Parar" logo depois de "Executar" espera por isso, senão se perderia. */
let started: Promise<void> = Promise.resolve();
let icon: ReturnType<typeof startTaskbarTask> | null = null;
/** Quem vai mudar algo no servidor: a pessoa confirma com a lista exata. */
const publishing = computed(() => rows.value.filter((r) => r.state === 'waiting' && r.publishes));
const confirmLines = computed(() => [t('batch.confirm.text', { n: publishing.value.length, name: name.value.trim() }), publishing.value.map((r) => `${r.name} (${r.publishes})`).join(', ')]);
function ask(): void {
  if (publishing.value.length) confirming.value = true;
  else void run();
}
async function run(): Promise<void> {
  confirming.value = false;
  if (step.value !== 'plan' || !toRun.value) return;
  error.value = notice.value = '';
  step.value = 'run';
  batchId = crypto.randomUUID();
  icon = startTaskbarTask('batch');
  const ids = rows.value.filter((r) => r.state === 'waiting').map((r) => r.id);
  for (const r of rows.value) if (r.state === 'waiting') r.commands = [];
  try {
    started = api.startBatch(ids, action.value, batchId);
    await started;
  } catch (e) {
    error.value = errMsg(e);
    end();
  }
}
function end(): void {
  if (step.value !== 'run') return;
  // quem ficou na fila (o lote não começou) não rodou
  for (const r of rows.value) if (r.state === 'waiting' || r.state === 'running') r.state = 'stopped';
  step.value = 'done';
  notice.value = '';
  icon?.end(count('failed') > 0);
  icon = null;
  void store.refreshSummaries();
  if (isHealth.value) void store.loadHealth();
}
function stop(row?: Row): void {
  for (const r of row ? [row] : rows.value) if (r.state === 'waiting') r.state = 'stopped';
  if (!row && isHealth.value && count('running')) notice.value = t('health.stopping');
  void started.then(() => api.stopBatch(batchId, row?.id)).catch((e) => (error.value = errMsg(e)));
}
let off: (() => void)[] = [];
onMounted(() => {
  off = [
    api.onBatchItem((e) => {
      const r = e.id === batchId ? rows.value.find((x) => x.id === e.repoId) : undefined;
      if (!r) return;
      r.state = e.state;
      if (e.text !== undefined) r.text = e.text;
      if (e.commands) r.commands = e.commands;
      if (e.output !== undefined) r.output = e.output;
      icon?.update((finished.value / rows.value.length) * 100);
    }),
    api.onBatchDone((e) => {
      if (e.id === batchId) end();
    }),
  ];
});
onBeforeUnmount(() => {
  for (const f of off) f();
  icon?.end(false);
});

/** Só os que falharam: volta à prévia com eles. */
function retry(): void {
  const failed = new Set(rows.value.filter((r) => r.state === 'failed').map((r) => r.id));
  targets.value = targets.value.filter((r) => failed.has(r.id));
  step.value = 'choose';
  void preview();
}
// --- sem mexer em nenhum: abrir em abas e copiar os caminhos ---
const MANY = 8;
async function copyPaths(): Promise<void> {
  try {
    await api.copyText(targets.value.map((r) => r.path).join('\n'));
    notice.value = t('batch.copied', { n: targets.value.length });
  } catch (e) {
    error.value = errMsg(e);
  }
}
/** Muitas abas pesam: acima de 8, confirma. */
function askOpenAll(): void {
  if (targets.value.length > MANY) openingAll.value = true;
  else void openAll();
}
async function openAll(): Promise<void> {
  openingAll.value = false;
  const list = targets.value;
  emit('close');
  for (const r of list) ws.openRepo(r);
  if (list[0]) ws.openRepo(list[0]);
  else ws.activeId = HOME_TAB;
  // uma leitura da lista no fim, e não uma por repositório
  for (const r of list) await api.touchRepository(r.id).catch(() => undefined);
  await store.load().catch(() => undefined);
}
function save(kind: 'md' | 'csv'): void {
  const title = t('batch.reportTitle', { action: t(ACTION_KEYS[type.value]) + (named.value ? `: ${name.value.trim()}` : type.value === 'query' ? `: ${t(QUERY_KEYS[query.value])}` : '') });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([kind === 'md' ? batchMarkdown(title, rows.value, type.value === 'query') : batchCsv(rows.value)], { type: kind === 'md' ? 'text/markdown;charset=utf-8' : 'text/csv;charset=utf-8' }));
  a.download = `gitnexus-lote.${kind}`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
/** Limpar branches mergeadas destes repositórios (#309): a janela própria, com prévia por repositório. */
function openCleanup(): void {
  store.cleanupGroup = { repos: targets.value, group: t('gc.selection') };
  emit('close');
}
function close(): void {
  if (running.value) notice.value = t(isHealth.value ? 'batch.closeHintStop' : 'batch.closeHint');
  else emit('close');
}
</script>

<template>
  <GnDialog width="min(860px, 95vw)" :label="t('batch.title')" initial-focus=".cbx__btn" @close="close">
    <div class="bt" data-testid="batch">
      <h3>{{ t('batch.title') }}</h3>
      <p class="bt__muted">{{ t('batch.hint', { n: targets.length }) }}</p>
      <form class="bt__form" novalidate @submit.prevent="preview">
        <ComboBox v-model="type" class="bt__action" block :options="options" :disabled="running || busy" :aria-label="t('batch.action')" data-testid="batch-action" @update:model-value="edited" />
        <input v-if="named" v-model="name" class="bt__branch" :placeholder="t(isTag ? 'batch.tagPh' : type === 'branch' ? 'batch.newBranchPh' : 'batch.branchPh')" :aria-label="nameLabel" :disabled="running" spellcheck="false" autocomplete="off" data-testid="batch-branch" @input="edited" />
        <input v-if="type === 'branch'" v-model="base" class="bt__branch" :placeholder="t('batch.basePh')" :aria-label="t('batch.base')" :disabled="running" spellcheck="false" autocomplete="off" data-testid="batch-base" @input="edited" />
        <input v-if="type === 'tag'" v-model="message" class="bt__branch bt__branch--text" :placeholder="t('batch.messagePh')" :aria-label="t('batch.message')" :disabled="running" autocomplete="off" data-testid="batch-message" @input="edited" />
        <ComboBox v-if="type === 'query'" v-model="query" class="bt__action" block :options="queryOptions" :disabled="running || busy" :aria-label="t('batch.query')" data-testid="batch-query" @update:model-value="edited" />
        <label v-if="type === 'query' && query === 'log'" class="bt__chk">{{ t('batch.queryCount') }} <input v-model.number="queryCount" class="bt__num" type="number" min="1" :max="MAX_QUERY_COUNT" :disabled="running" data-testid="batch-count" @input="edited" /></label>
        <label v-if="type === 'branch' || type === 'tag'" class="bt__chk"><input v-model="publish" type="checkbox" :disabled="running" data-testid="batch-publish" @change="edited" /> {{ t('batch.publish') }}</label>
        <GnButton type="submit" :variant="step === 'choose' ? 'primary' : undefined" :disabled="!canPlan" data-testid="batch-preview">{{ t('batch.preview') }}</GnButton>
      </form>

      <p v-if="isHealth" class="bt__muted" data-testid="batch-about">{{ t(type === 'optimize' ? 'batch.about.optimize' : 'batch.about.analyze') }}</p>
      <p v-if="busy" class="bt__muted" role="status">{{ t('batch.planning') }}</p>
      <p v-if="error" class="bt__err" role="alert" data-testid="batch-error">{{ error }}</p>
      <p v-if="rows.length" class="bt__sum" role="status" aria-live="polite" data-testid="batch-status">{{ status }}</p>
      <div v-if="rows.length" class="bt__scroll">
        <table>
          <thead>
            <tr><th scope="col">{{ t('batch.repo') }}</th><th scope="col">{{ t('batch.state') }}</th><th scope="col">{{ t(step === 'plan' ? 'batch.will' : 'batch.result') }}</th><th scope="col"><span class="gn-sr">{{ t('batch.takeOut') }}</span></th></tr>
          </thead>
          <tbody>
            <tr v-for="r in rows" :key="r.id" :data-repo="r.name" :data-state="r.state">
              <th scope="row">{{ r.name }}</th>
              <td><GnBadge :tone="TONES[r.state]">{{ step === 'plan' && r.state === 'waiting' ? t('batch.ready') : batchStateText(r.state) }}</GnBadge></td>
              <td class="bt__text">
                {{ r.text }}
                <details v-if="r.commands.length || r.output" :open="type === 'query' && r.state === 'ok'">
                  <summary>{{ t('batch.details') }}</summary>
                  <pre v-if="r.commands.length">{{ r.commands.join('\n') }}</pre>
                  <pre v-if="r.output">{{ r.output }}</pre>
                </details>
              </td>
              <td><GnIconButton v-if="running && r.state === 'waiting'" icon="x" :label="t('batch.takeOutOf', { name: r.name })" data-testid="batch-take-out" @click="stop(r)" /></td>
            </tr>
          </tbody>
        </table>
      </div>

      <p v-if="notice" class="bt__muted" role="status" data-testid="batch-notice">{{ notice }}</p>
      <div class="bt__btns">
        <template v-if="step === 'done'">
          <GnButton data-testid="batch-md" @click="save('md')">{{ t('batch.saveMd') }}</GnButton>
          <GnButton data-testid="batch-csv" @click="save('csv')">{{ t('batch.saveCsv') }}</GnButton>
          <GnButton v-if="count('failed')" tone="accent" data-testid="batch-retry" @click="retry">{{ t('batch.retry', { n: count('failed') }) }}</GnButton>
        </template>
        <template v-if="step === 'choose'">
          <GnButton data-testid="batch-open-all" @click="askOpenAll">{{ t('batch.openAll') }}</GnButton>
          <GnButton data-testid="batch-copy" @click="copyPaths">{{ t('batch.copy') }}</GnButton>
          <GnButton data-testid="batch-cleanup" @click="openCleanup">{{ t('gc.menu') }}</GnButton>
        </template>
        <span class="bt__grow" />
        <GnButton v-if="!running" data-testid="batch-close" @click="close">{{ t('home.close') }}</GnButton>
        <GnButton v-if="running" variant="danger" :disabled="!count('waiting') && !(isHealth && count('running'))" data-testid="batch-stop" @click="stop()">{{ t(isHealth ? 'health.stop' : 'batch.stop') }}</GnButton>
        <GnButton v-if="step === 'plan'" variant="primary" :disabled="!toRun" data-testid="batch-run" @click="ask">{{ t('batch.run', { n: toRun }) }}</GnButton>
      </div>
    </div>
  </GnDialog>
  <ConfirmDialog v-if="openingAll" :title="t('batch.openAllTitle', { n: targets.length })" :lines="[t('batch.openAllText')]" :confirm-label="t('batch.openAll')" @confirm="openAll" @cancel="openingAll = false" />
  <ConfirmDialog v-if="confirming" :title="t('batch.confirm.title', { n: publishing.length })" :lines="confirmLines" :confirm-label="t('batch.confirm.go', { n: toRun })" @confirm="run" @cancel="confirming = false" />
</template>

<style scoped lang="scss">
.bt {
  padding: 18px 20px;
  h3 { margin: 0 0 8px; font-size: 15px; }
  p { margin: 0 0 12px; }
  &__muted { color: var(--gn-muted); font-size: 12px; }
  &__form { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-bottom: 12px; }
  &__action { flex: 0 1 210px; }
  &__branch { flex: 1 1 130px; min-width: 0; font-family: var(--gn-mono); }
  &__branch--text { font-family: var(--gn-font-ui); }
  &__chk { display: flex; align-items: center; gap: 6px; font-size: 12.5px; cursor: pointer; }
  &__num { width: 64px; }
  &__err { color: var(--gn-danger); overflow-wrap: anywhere; }
  &__sum { font-weight: 600; }
  &__scroll { max-height: min(420px, 50vh); overflow: auto; border: 1px solid var(--gn-border); border-radius: var(--gn-radius); margin-bottom: 12px; }
  table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
  thead th { position: sticky; top: 0; background: var(--gn-surface-2); color: var(--gn-muted); font-weight: 400; font-size: 12px; }
  th, td { padding: 6px 10px; text-align: left; vertical-align: top; }
  tbody th { font-weight: 600; overflow-wrap: anywhere; min-width: 110px; }
  tbody tr + tr { border-top: 1px solid var(--gn-border); }
  td:nth-child(2) { white-space: nowrap; }
  td:last-child { width: 36px; padding: 3px 6px; }
  &__text { overflow-wrap: anywhere; }
  summary { cursor: pointer; color: var(--gn-muted); font-size: 12px; margin-top: 2px; }
  pre { margin: 4px 0; padding: 6px 8px; background: var(--gn-bg); border-radius: var(--gn-radius-sm); font-family: var(--gn-mono); font-size: 11.5px; white-space: pre-wrap; overflow-wrap: anywhere; }
  &__btns { display: flex; flex-wrap: wrap; gap: 8px; }
  &__grow { flex: 1; }
}
</style>
