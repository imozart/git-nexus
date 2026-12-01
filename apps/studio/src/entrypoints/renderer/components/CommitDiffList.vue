<script setup lang="ts">
// Todos os arquivos do commit de uma vez (#344): a estatística no topo (arquivos, abertos, −/+), "Expandir todos" e "Recolher todos" e, por arquivo, um cabeçalho que
// abre e fecha o diff dele. Os primeiros já vêm abertos; cada diff só é pedido ao Git quando o arquivo abre, no máximo três ao mesmo tempo. `n` e `p` dentro de um diff
// levam ao arquivo seguinte e ao anterior (abrindo-o).
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, useId } from 'vue';
import { GnBadge, GnButton, GnIcon } from '@git-nexus/ui-kit';
import type { CommitFile, Ranger } from '@git-nexus/git-core/pure';
import { t, type MessageKey } from '../i18n';
import { countLabel, totalsOf } from '../commit-detail-core';
import { MAX_OPEN_ALL, MIN_SPLIT_WIDTH, expandAll, initialOpen, makeQueue } from '../diff-display-core';
import { diffMode } from '../diff-view-prefs';
import DiffModeTools from './DiffModeTools.vue';
import DiffPre from './DiffPre.vue';

const props = defineProps<{ files: readonly CommitFile[]; load: (path: string) => Promise<string>; ranger?: Ranger | null }>();
const emit = defineEmits<{ error: [message: string] }>();

const paths = computed(() => props.files.map((f) => f.path));
const open = reactive(new Set<string>());
const texts = reactive(new Map<string, string>());
const loading = reactive(new Set<string>());
const capped = ref(false);
const queue = makeQueue();
let alive = true;

function loadDiff(path: string): void {
  if (texts.has(path) || loading.has(path)) return;
  loading.add(path);
  queue.push(async () => {
    try {
      const text = await props.load(path);
      if (alive) texts.set(path, text);
    } catch (e) {
      if (alive) emit('error', e instanceof Error ? e.message : String(e));
    } finally {
      loading.delete(path);
    }
  });
}
function setOpen(path: string, on: boolean): void {
  if (on) {
    open.add(path);
    loadDiff(path);
  } else open.delete(path);
}
for (const p of initialOpen(paths.value)) setOpen(p, true);
onBeforeUnmount(() => {
  alive = false;
  queue.cancel();
});

function openAll(): void {
  const r = expandAll(paths.value);
  capped.value = r.capped;
  for (const p of r.open) setOpen(p, true);
}
function closeAll(): void {
  capped.value = false;
  open.clear();
}

const totals = computed(() => totalsOf(props.files));
const stats = computed(() => t('cdl.stats', { n: props.files.length, open: open.size }));
const STATUS: Record<string, MessageKey> = { A: 'gv.st.A', M: 'gv.st.M', D: 'gv.st.D', T: 'gv.st.T', R: 'cd.st.R', C: 'cd.st.C' };
const statusText = (s: string): string => (STATUS[s] ? t(STATUS[s]!) : s);
const tone = (s: string) => (s === 'D' ? 'danger' : s === 'A' ? 'success' : 'accent');
/** Prefixo único por instância: o detalhe do grafo e o da comparação podem estar em "Todos" ao mesmo tempo, e os `id` (aria-controls) não podem se repetir.
 *  `useId()` do Vue (como nos diálogos), não `Math.random()`: o id é estável e o CodeQL não o confunde com valor de segurança. */
const uid = useId();
const idOf = (i: number): string => `cdl-${uid}-${i}`;

// --- largura (o aviso de "pouco espaço" vale para a lista toda) --------------------------------------------------------------------------------------------------------------
const box = ref<HTMLElement>();
const width = ref(Number.POSITIVE_INFINITY);
let ro: ResizeObserver | undefined;
onMounted(() => {
  if (!box.value || typeof ResizeObserver === 'undefined') return;
  ro = new ResizeObserver(([e]) => (width.value = e?.contentRect.width ?? width.value));
  ro.observe(box.value);
});
onBeforeUnmount(() => ro?.disconnect());
const narrow = computed(() => diffMode.value === 'split' && width.value < MIN_SPLIT_WIDTH);

// --- ir a um arquivo (pela lista de arquivos, ou n/p dentro de um diff) -------------------------------------------------------------------------------------------------------
const diffs = ref<Record<string, InstanceType<typeof DiffPre> | undefined>>({});
async function reveal(path: string, focusDiff = false): Promise<void> {
  setOpen(path, true);
  await nextTick();
  const i = paths.value.indexOf(path);
  box.value?.querySelector(`#${idOf(i)}`)?.scrollIntoView({ block: 'start' });
  if (focusDiff) diffs.value[path]?.focus();
}
function nav(from: string, dir: 1 | -1): void {
  const to = paths.value[paths.value.indexOf(from) + dir];
  if (to) void reveal(to, texts.has(to));
}
defineExpose({ reveal });
</script>

<template>
  <section ref="box" class="cdl" data-testid="cdl" :aria-label="t('cdl.region')">
    <div class="cdl__top">
      <p class="cdl__stats" role="status" data-testid="cdl-stats">
        {{ stats }}<span v-if="totals.added || totals.removed" class="cdl__tot"> · {{ countLabel(totals) }}</span>
      </p>
      <GnButton size="sm" data-testid="cdl-expand" :disabled="open.size === Math.min(files.length, MAX_OPEN_ALL)" @click="openAll">{{ t('cdl.expand') }}</GnButton>
      <GnButton size="sm" data-testid="cdl-collapse" :disabled="!open.size" @click="closeAll">{{ t('cdl.collapse') }}</GnButton>
      <DiffModeTools />
    </div>
    <p v-if="capped" class="cdl__note" role="status" data-testid="cdl-capped">{{ t('cdl.capped', { n: MAX_OPEN_ALL }) }}</p>
    <p v-if="narrow" class="cdl__note cdl__note--info" role="status" data-testid="dp-narrow">{{ t('dp.narrow') }}</p>
    <div v-for="(f, i) in files" :id="idOf(i)" :key="f.path" class="cdl__file" data-testid="cdl-file" :data-path="f.path" :data-open="open.has(f.path)">
      <h5 class="cdl__head">
        <GnButton size="sm" variant="ghost" class="cdl__toggle" :aria-expanded="open.has(f.path)" :aria-controls="idOf(i) + '-body'" data-testid="cdl-toggle" @click="setOpen(f.path, !open.has(f.path))">
          <GnIcon :name="open.has(f.path) ? 'chevron-down' : 'chevron-right'" />
          <GnBadge :tone="tone(f.status)">{{ statusText(f.status) }}</GnBadge>
          <span class="cdl__path">{{ f.path }}<span v-if="f.oldPath" class="cdl__old"> ← {{ f.oldPath }}</span></span>
          <span class="cdl__cnt">{{ f.binary ? t('hs.binary') : countLabel(f) }}</span>
        </GnButton>
      </h5>
      <div v-if="open.has(f.path)" :id="idOf(i) + '-body'" class="cdl__body">
        <p v-if="!texts.has(f.path)" class="muted" role="status">{{ t('cd.loading') }}</p>
        <DiffPre
          v-else
          :ref="(c) => (diffs[f.path] = (c as InstanceType<typeof DiffPre> | null) ?? undefined)"
          :text="texts.get(f.path)!"
          :ranger="ranger ?? null"
          :label="t('cd.diffOf', { file: f.path })"
          :tools="false"
          :headers="false"
          fit
          testid="cdl-diff"
          @nav-file="nav(f.path, $event)"
        />
      </div>
    </div>
  </section>
</template>

<style scoped lang="scss">
.cdl {
  margin-top: 10px; min-width: 0;
  &__top { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; position: sticky; top: -14px; z-index: 1; background: var(--gn-surface); padding: 6px 0; border-bottom: 1px solid var(--gn-border); }
  &__stats { margin: 0; font-size: 12px; font-weight: 600; flex: 1 1 auto; }
  &__tot { font-family: var(--gn-mono); font-weight: 400; color: var(--gn-muted); }
  &__note { margin: 6px 0 0; font-size: 12px; color: var(--gn-warn); &--info { color: var(--gn-muted); } }
  &__file { border-bottom: 1px solid var(--gn-border); padding: 4px 0; }
  &__head { margin: 0; font-size: 12px; font-weight: 400; }
  &__toggle { width: 100%; justify-content: flex-start; gap: 6px; text-align: left; }
  &__path { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-family: var(--gn-mono); }
  &__old { color: var(--gn-muted); font-size: 11px; }
  &__cnt { font-family: var(--gn-mono); font-size: 11px; color: var(--gn-muted); white-space: nowrap; }
  &__body { padding: 0 0 6px; }
}
.muted { color: var(--gn-muted); font-size: 12px; margin: 6px 0; }
</style>
