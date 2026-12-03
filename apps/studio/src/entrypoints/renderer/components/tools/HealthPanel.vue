<script setup lang="ts">
// Saúde do repositório (#310): quanto ele ocupa e o botão de otimizar. Abrir o painel só mostra a última medida; medir e otimizar são sempre um clique da pessoa.
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { GnButton } from '@git-nexus/ui-kit';
import type { HealthInfo, RepositoryMeta } from '@git-nexus/git-core/pure';
import { api, errMsg } from '../../api';
import { formatBytes } from '../../format-bytes';
import { dateLocale, t } from '../../i18n';
import { startTaskbarTask } from '../../taskbar';
import ConfirmDialog from '../ConfirmDialog.vue';

const props = defineProps<{ repo: RepositoryMeta }>();

const info = ref<HealthInfo | null>(null);
const loaded = ref(false);
const doing = ref<'' | 'analyze' | 'optimize'>('');
const stopping = ref(false);
const error = ref('');
const done = ref('');
const asking = ref(false);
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
  error.value = done.value = '';
  try {
    info.value = await api.getHealth(props.repo.path);
  } catch (e) {
    error.value = errMsg(e);
  }
  loaded.value = true;
}
let timer: ReturnType<typeof setInterval> | undefined;
async function run(kind: 'analyze' | 'optimize', fn: (path: string) => Promise<void>): Promise<void> {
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

    <p v-if="doing" class="hp__muted" role="status" data-testid="health-doing">{{ t(doing === 'analyze' ? 'health.analyzing' : 'health.optimizing') }}</p>
    <p v-if="doing" class="hp__muted" aria-hidden="true">{{ t('health.elapsed', { n: seconds }) }}</p>
    <p v-if="error" class="hp__err" role="alert" data-testid="health-error">{{ error }}</p>
    <p v-if="done" class="hp__ok" role="status" data-testid="health-done">{{ done }}</p>
    <p v-if="loaded && !info && !doing" class="hp__muted" data-testid="health-none">{{ t('health.none') }}</p>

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
    </template>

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
  &__advice {
    padding: 10px 12px; border: 1px solid var(--gn-border); border-radius: var(--gn-radius);
    ul { margin: 6px 0 0; padding-left: 18px; }
    &--warn { border-color: var(--gn-warn); background: color-mix(in srgb, var(--gn-warn) 12%, transparent); }
  }
}
</style>
