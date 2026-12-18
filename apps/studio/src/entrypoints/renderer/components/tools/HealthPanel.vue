<script setup lang="ts">
// Saúde do repositório (#310): quanto ele ocupa e o botão de otimizar. Abrir o painel só mostra a última medida; medir e otimizar são sempre um clique da pessoa.
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { GnAlert, GnBadge, GnButton, GnTooltip } from '@git-nexus/ui-kit';
import LoadError from '../LoadError.vue';
import { HUGE_BYTES, MANY_OBJECTS, filterRepoCommand, formatBytes, isLfsCandidate, type BigFile, type HealthInfo, type HealthOption, type HealthTip, type RepositoryMeta } from '@git-nexus/git-core/pure';
import { api, errMsg } from '../../api';
import { dateLocale, t, type MessageKey } from '../../i18n';
import { startTaskbarTask } from '../../taskbar';
import ConfirmDialog from '../ConfirmDialog.vue';

const props = defineProps<{ repo: RepositoryMeta }>();

const info = ref<HealthInfo | null>(null);
const loaded = ref(false);
type Doing = 'analyze' | 'optimize' | 'big' | 'option';
const doing = ref<'' | Doing>('');
const DOING: Record<Doing, MessageKey> = { analyze: 'health.analyzing', optimize: 'health.optimizing', big: 'health.big.searching', option: 'health.tips.changing' };
const stopping = ref(false);
const error = ref('');
const loadError = ref('');
const done = ref('');
const asking = ref(false);
const askingBig = ref(false);
const askingMaintenance = ref(false);
const seconds = ref(0);

const size = (n: number): string => formatBytes(n, dateLocale.value);
const num = (n: number): string => n.toLocaleString(dateLocale.value);
const when = computed(() => (info.value ? new Date(info.value.at).toLocaleString(dateLocale.value) : ''));
const cards = computed(() => {
  const h = info.value;
  if (!h) return [];
  return [
    { id: 'git', label: t('health.git'), value: size(h.gitBytes), note: t('health.gitNote') },
    { id: 'packed', label: t('health.packed'), value: size(h.packBytes), note: [t('health.objects', { n: num(h.packed) }), h.packs ? t('health.packs', { n: h.packs }) : ''].filter(Boolean).join(' · ') },
    { id: 'loose', label: t('health.loose'), value: size(h.looseBytes), note: t('health.objects', { n: num(h.loose) }) },
    { id: 'files', label: t('health.files'), value: size(h.filesBytes), note: t('health.filesNote', { n: num(h.files) }) },
    { id: 'commits', label: t('health.commits'), value: num(h.commits), note: t('health.commitsNote') },
  ];
});
const advice = computed(() => {
  const h = info.value;
  if (!h) return [];
  return h.reasons.map((r) => (r === 'loose' ? t('health.why.loose', { n: num(h.loose), size: size(h.looseBytes) }) : t('health.why.packs', { n: num(h.packs) })));
});

async function load(): Promise<void> {
  info.value = null;
  loaded.value = false;
  error.value = loadError.value = done.value = '';
  try {
    info.value = await api.getHealth(props.repo.path);
  } catch (e) {
    loadError.value = errMsg(e);
  }
  loaded.value = true;
}
let timer: ReturnType<typeof setInterval> | undefined;
async function run(kind: Doing, fn: (path: string) => Promise<void>): Promise<void> {
  if (doing.value) return;
  const path = props.repo.path;
  doing.value = kind;
  stopping.value = false;
  error.value = done.value = '';
  seconds.value = 0;
  timer = setInterval(() => seconds.value++, 1000);
  const icon = startTaskbarTask('health');
  try {
    await fn(path);
  } catch (e) {
    if (path === props.repo.path) error.value = errMsg(e);
  } finally {
    clearInterval(timer);
    icon.end(!!error.value);
    doing.value = '';
  }
}
const analyze = (): Promise<void> =>
  run('analyze', async (path) => {
    const h = await api.analyzeHealth(path);
    if (path === props.repo.path) info.value = h;
  });
const optimize = (): Promise<void> => {
  asking.value = false;
  return run('optimize', async (path) => {
    const loose = info.value?.loose ?? 0;
    const r = await api.optimizeRepo(path);
    if (path !== props.repo.path) return;
    info.value = r.info;
    const saved = r.before - r.after;
    const joined = Math.max(0, loose - r.info.loose);
    done.value = saved > 0 ? t('health.saved', { size: size(saved), before: size(r.before), after: size(r.after) }) : joined ? t('health.joined', { n: num(joined), before: size(r.before), after: size(r.after) }) : t('health.nothing', { size: size(r.after) });
  });
};
// --- boas práticas ---
/** O comando que completa uma cópia incompleta: só para copiar. */
const COMMANDS: Partial<Record<HealthTip['id'], string>> = { shallow: 'git fetch --unshallow', partial: 'git fetch --refetch --no-filter' };
const isOption = (x: HealthTip): x is Extract<HealthTip, { on: boolean }> => 'on' in x;
const OPTION_TEXT: Record<HealthOption, { title: MessageKey; text: MessageKey }> = {
  fsmonitor: { title: 'health.tips.fsmonitor', text: 'health.tips.fsmonitorText' },
  untrackedCache: { title: 'health.tips.untracked', text: 'health.tips.untrackedText' },
  maintenance: { title: 'health.tips.maintenance', text: 'health.tips.maintenanceText' },
};
function tipText(x: HealthTip): { title: string; text: string } {
  switch (x.id) {
    case 'built':
      return { title: t('health.tips.built', { n: x.n }), text: t('health.tips.builtText', { sample: x.sample }) };
    case 'ignore':
      return { title: t('health.tips.ignore'), text: t('health.tips.ignoreText', { sample: x.sample }) };
    case 'shallow':
      return { title: t('health.tips.shallow'), text: t('health.tips.shallowText') };
    case 'partial':
      return { title: t('health.tips.partial'), text: t('health.tips.partialText') };
    default:
      return { title: t(OPTION_TEXT[x.id].title), text: t(x.custom ? 'health.tips.custom' : OPTION_TEXT[x.id].text) };
  }
}
/** Os avisos vêm primeiro; as opções, depois. */
const tipRows = computed(() => [...(info.value?.tips ?? [])].sort((a, b) => Number(isOption(a)) - Number(isOption(b))).map((tip) => ({ tip, ...tipText(tip), option: isOption(tip) ? tip : null, command: COMMANDS[tip.id] })));
const setOption = (option: HealthOption, on: boolean): Promise<void> => {
  askingMaintenance.value = false;
  return run('option', async (path) => {
    const h = await api.setHealthOption(path, option, on);
    if (path === props.repo.path) info.value = h;
  });
};
function toggleOption(option: HealthOption, on: boolean): void {
  if (option === 'maintenance' && on) askingMaintenance.value = true;
  else void setOption(option, on);
}

// --- os maiores arquivos da história ---
const objects = computed(() => (info.value ? info.value.loose + info.value.packed : 0));
/** Estimativa grosseira, só para a pessoa decidir: perto de um minuto por milhão de objetos. */
const minutes = computed(() => Math.max(1, Math.ceil(objects.value / MANY_OBJECTS)));
/** Abaixo disto não compensa mexer na história: nem mostra o comando. */
const WORTH_REMOVING = 1024 * 1024;
const bigRows = computed(() => (info.value?.big?.files ?? []).map((f) => ({ f, huge: f.size >= HUGE_BYTES, lfs: isLfsCandidate(f.path), command: f.size >= WORTH_REMOVING ? filterRepoCommand(f.path) : null })));
const bigWhen = computed(() => (info.value?.big ? new Date(info.value.big.at).toLocaleString(dateLocale.value) : ''));
const commitText = (f: BigFile): string => (f.commit ? `${f.commit.hash.slice(0, 7)} · ${new Date(f.commit.date).toLocaleDateString(dateLocale.value)}` : t('health.big.unknown'));
function askBig(): void {
  if (objects.value >= MANY_OBJECTS) askingBig.value = true;
  else void findBig();
}
const findBig = (): Promise<void> => {
  askingBig.value = false;
  return run('big', async (path) => {
    const h = await api.findBigFiles(path);
    if (path === props.repo.path) info.value = h;
  });
};
async function copyCommand(command: string): Promise<void> {
  try {
    await api.copyText(command);
    done.value = t('health.big.copied');
  } catch (e) {
    error.value = errMsg(e);
  }
}
async function stop(): Promise<void> {
  stopping.value = true;
  await api.stopHealth(props.repo.path).catch((e) => (error.value = errMsg(e)));
}

onMounted(load);
watch(() => props.repo.id, load);
onBeforeUnmount(() => clearInterval(timer));
</script>

<template>
  <section class="hp" data-testid="health-panel">
    <header class="hp__head">
      <p class="hp__intro">{{ t('health.intro') }}</p>
      <div class="hp__btns">
        <GnButton v-if="doing" size="sm" variant="danger" :disabled="stopping" data-testid="health-stop" @click="stop">{{ t(stopping ? 'health.stopping' : 'health.stop') }}</GnButton>
        <template v-else>
          <GnButton size="sm" :variant="info ? undefined : 'primary'" :disabled="!loaded" data-testid="health-analyze" @click="analyze">{{ t(info ? 'health.again' : 'health.analyze') }}</GnButton>
          <GnButton v-if="info" size="sm" :variant="advice.length ? 'primary' : undefined" data-testid="health-optimize" @click="asking = true">{{ t('health.optimize') }}</GnButton>
        </template>
      </div>
    </header>

    <p v-if="doing" class="hp__muted" role="status" data-testid="health-doing">{{ t(DOING[doing]) }}</p>
    <p v-if="doing" class="hp__muted" aria-hidden="true">{{ t('health.elapsed', { n: seconds }) }}</p>
    <GnAlert v-if="error" data-testid="health-error" :dismiss-label="t('err.closeNote')" @dismiss="error = ''">{{ error }}</GnAlert>
    <LoadError v-if="loadError" :heading="t('health.loadError')" :error="loadError" :busy="!loaded" @retry="load" />
    <p v-if="done" class="hp__ok" role="status" data-testid="health-done">{{ done }}</p>
    <p v-if="loaded && !info && !doing && !loadError" class="hp__muted" data-testid="health-none">{{ t('health.none') }}</p>

    <template v-if="info">
      <p class="hp__muted" data-testid="health-when">{{ t('health.when', { when }) }}</p>
      <dl class="hp__cards">
        <div v-for="c in cards" :key="c.id" class="hp__card" :data-card="c.id">
          <dt>{{ c.label }}</dt>
          <dd><strong>{{ c.value }}</strong><span>{{ c.note }}</span></dd>
        </div>
      </dl>
      <div class="hp__advice" :class="{ 'hp__advice--warn': advice.length }" data-testid="health-advice">
        <strong>{{ t(advice.length ? 'health.should' : 'health.fine') }}</strong>
        <ul v-if="advice.length"><li v-for="a in advice" :key="a">{{ a }}</li></ul>
      </div>

      <template v-if="info.tips">
        <div class="hp__sec"><h3>{{ t('health.tips.title') }}</h3></div>
        <ul class="hp__tips" data-testid="health-tips">
          <li v-for="r in tipRows" :key="r.tip.id" :data-tip="r.tip.id">
            <div class="hp__tip">
              <strong>{{ r.title }}</strong>
              <span>{{ r.text }}</span>
              <span v-if="r.command" class="hp__cmd"><code>{{ r.command }}</code> <GnButton size="sm" variant="ghost" @click="copyCommand(r.command)">{{ t('health.big.copy') }}</GnButton></span>
            </div>
            <GnBadge v-if="r.option" :tone="r.option.on ? 'success' : 'neutral'">{{ t(r.option.on ? 'health.tips.on' : 'health.tips.off') }}</GnBadge>
            <GnBadge v-else tone="warn">{{ t('health.tips.warn') }}</GnBadge>
            <GnButton v-if="r.option && !r.option.custom" size="sm" :disabled="!!doing" :aria-label="t(r.option.on ? 'health.tips.turnOffOf' : 'health.tips.turnOnOf', { name: r.title })" data-testid="health-option" @click="toggleOption(r.option.id, !r.option.on)">{{ t(r.option.on ? 'health.tips.turnOff' : 'health.tips.turnOn') }}</GnButton>
          </li>
        </ul>
      </template>
      <p v-else class="hp__muted" data-testid="health-tips-old">{{ t('health.tips.old') }}</p>

      <div class="hp__sec">
        <h3>{{ t('health.big.title') }}</h3>
        <GnButton size="sm" :disabled="!!doing" data-testid="health-big" @click="askBig">{{ t(info.big ? 'health.big.again' : 'health.big.find') }}</GnButton>
      </div>
      <p class="hp__muted">{{ t('health.big.intro') }}</p>
      <template v-if="info.big">
        <p class="hp__muted" data-testid="health-big-when">{{ t('health.when', { when: bigWhen }) }}</p>
        <p v-if="!bigRows.length" class="hp__muted" data-testid="health-big-none">{{ t('health.big.none') }}</p>
        <div v-else class="hp__scroll">
          <table class="hp__table" data-testid="health-big-table">
            <thead><tr><th scope="col">{{ t('health.big.file') }}</th><th scope="col" class="hp__num">{{ t('health.big.size') }}</th><th scope="col">{{ t('health.big.where') }}</th><th scope="col">{{ t('health.big.commit') }}</th></tr></thead>
            <tbody>
              <tr v-for="r in bigRows" :key="r.f.hash" :data-path="r.f.path">
                <th scope="row">{{ r.f.path }}</th>
                <td class="hp__num"><strong v-if="r.huge">{{ size(r.f.size) }}</strong><template v-else>{{ size(r.f.size) }}</template></td>
                <td>
                  <span class="hp__tags">
                    <GnBadge :tone="r.f.inHead ? 'accent' : 'neutral'">{{ t(r.f.inHead ? 'health.big.inHead' : 'health.big.past') }}</GnBadge>
                    <GnBadge v-if="r.huge" tone="warn">{{ t('health.big.huge') }}</GnBadge>
                    <GnBadge v-if="r.lfs" tone="neutral">{{ t('health.big.lfs') }}<GnTooltip :text="t('health.big.lfsTip')" /></GnBadge>
                  </span>
                </td>
                <td>{{ commitText(r.f) }}<GnTooltip v-if="r.f.commit" :text="`${r.f.commit.subject}\n${r.f.commit.author}`" /></td>
              </tr>
            </tbody>
          </table>
        </div>
        <details v-if="bigRows.some((r) => r.command)" class="hp__how" data-testid="health-big-how">
          <summary>{{ t('health.big.how') }}</summary>
          <p>{{ t('health.big.howText') }}</p>
          <p><strong>{{ t('health.big.howWarn') }}</strong></p>
          <ul>
            <li v-for="r in bigRows.filter((x) => x.command).slice(0, 5)" :key="r.f.hash"><code>{{ r.command }}</code> <GnButton size="sm" variant="ghost" data-testid="health-big-copy" @click="copyCommand(r.command!)">{{ t('health.big.copy') }}</GnButton></li>
          </ul>
          <p>{{ t('health.big.howNew') }}</p>
        </details>
      </template>
    </template>

    <ConfirmDialog v-if="askingMaintenance" :title="t('health.tips.askTitle')" :lines="[t('health.tips.askWhat'), t('health.tips.askWhere')]" :confirm-label="t('health.tips.turnOn')" @confirm="setOption('maintenance', true)" @cancel="askingMaintenance = false" />
    <ConfirmDialog v-if="askingBig" :title="t('health.big.askTitle')" :lines="[t('health.big.askText', { n: num(objects) }), t('health.big.askTime', { n: minutes })]" :confirm-label="t('health.big.find')" @confirm="findBig" @cancel="askingBig = false" />
    <ConfirmDialog v-if="asking" :title="t('health.ask.title')" :lines="[t('health.ask.what'), t('health.ask.safe'), t('health.ask.time')]" :confirm-label="t('health.optimize')" @confirm="optimize" @cancel="asking = false" />
  </section>
</template>

<style scoped lang="scss">
.hp {
  padding: 14px 18px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  &__head { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 10px 16px; align-items: flex-start; }
  &__intro { margin: 0; font-size: 12px; color: var(--gn-muted); max-width: 70ch; }
  &__btns { display: flex; gap: 6px; flex-shrink: 0; }
  &__muted { margin: 0; font-size: 12px; color: var(--gn-muted); }
  &__err { margin: 0; color: var(--gn-danger); white-space: pre-wrap; overflow-wrap: anywhere; }
  &__ok { margin: 0; color: var(--gn-success); }
  &__cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(190px, 1fr)); gap: 8px; margin: 4px 0; }
  &__card {
    padding: 10px 12px; background: var(--gn-surface-2); border: 1px solid var(--gn-border); border-radius: var(--gn-radius);
    dt { font-size: 12px; color: var(--gn-muted); }
    dd { margin: 4px 0 0; display: grid; gap: 2px; strong { font-size: 18px; font-variant-numeric: tabular-nums; } span { font-size: 12px; color: var(--gn-muted); } }
  }
  &__sec { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; margin-top: 12px; h3 { margin: 0; font-size: 14px; } }
  &__tips {
    list-style: none; margin: 0; padding: 0; display: grid; gap: 6px;
    li { display: flex; align-items: center; gap: 10px; padding: 8px 12px; background: var(--gn-surface-2); border: 1px solid var(--gn-border); border-radius: var(--gn-radius); }
  }
  &__tip { flex: 1; min-width: 0; display: grid; gap: 2px; font-size: 12.5px; overflow-wrap: anywhere; span { color: var(--gn-muted); font-size: 12px; } }
  &__cmd code { font-family: var(--gn-mono); color: var(--gn-text); }
  &__scroll { overflow-x: auto; border: 1px solid var(--gn-border); border-radius: var(--gn-radius); }
  &__table {
    width: 100%; border-collapse: collapse; font-size: 12.5px;
    th, td { padding: 6px 10px; text-align: left; vertical-align: top; }
    thead th { background: var(--gn-surface-2); color: var(--gn-muted); font-weight: 400; font-size: 12px; white-space: nowrap; }
    tbody tr + tr { border-top: 1px solid var(--gn-border); }
    tbody th { font: 12px var(--gn-mono); overflow-wrap: anywhere; min-width: 180px; }
    td { white-space: nowrap; }
  }
  .hp__num { text-align: right; font-variant-numeric: tabular-nums; }
  &__tags { display: inline-flex; flex-wrap: wrap; gap: 4px; }
  &__how {
    font-size: 12.5px;
    summary { cursor: pointer; color: var(--gn-muted); }
    p { margin: 6px 0; max-width: 80ch; }
    ul { margin: 6px 0; padding-left: 18px; }
    code { font-family: var(--gn-mono); overflow-wrap: anywhere; }
  }
  &__advice {
    padding: 10px 12px; border: 1px solid var(--gn-border); border-radius: var(--gn-radius);
    ul { margin: 6px 0 0; padding-left: 18px; }
    &--warn { border-color: var(--gn-warn); background: color-mix(in srgb, var(--gn-warn) 12%, transparent); }
  }
}
</style>
