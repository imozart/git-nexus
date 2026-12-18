<script setup lang="ts">
// Git LFS: se o repositório usa, quais arquivos são do LFS e em que estado estão (só o ponteiro × conteúdo baixado), e o botão de baixar.
// A leitura funciona mesmo sem o git-lfs instalado; baixar precisa dele (o painel avisa).
import { computed, onMounted, ref, watch } from 'vue';
import { GnAlert, GnBadge, GnButton, GnIcon, GnIconButton, GnTooltip } from '@git-nexus/ui-kit';
import LoadError from '../LoadError.vue';
import type { LfsFile, LfsInfo, RepositoryMeta } from '@git-nexus/git-core/pure';
import { api, errMsg } from '../../api';
import { t } from '../../i18n';
import { useWorkspaceStore } from '../../stores/workspace';

const props = defineProps<{ repo: RepositoryMeta }>();
const ws = useWorkspaceStore();

const info = ref<LfsInfo | null>(null);
const loading = ref(false);
const busy = ref('');
const error = ref('');
const loadError = ref('');
const done = ref('');
const filter = ref('');

const shown = computed(() => {
  const q = filter.value.trim().toLowerCase();
  const all = info.value?.files ?? [];
  return q ? all.filter((f) => f.path.toLowerCase().includes(q)) : all;
});
const downloaded = computed(() => (info.value?.files ?? []).filter((f) => f.state === 'downloaded').length);

/** Tamanho legível (KB, MB, GB). */
function size(bytes?: number): string {
  if (bytes === undefined) return '';
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let v = bytes / 1024;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v.toFixed(v < 10 ? 1 : 0)} ${units[i]}`;
}
/** Soma do tamanho conhecido (o ponteiro diz o tamanho do conteúdo mesmo sem baixar). */
const totalSize = computed(() => {
  const known = (info.value?.files ?? []).filter((f) => f.size !== undefined);
  return known.length ? known.reduce((a, f) => a + (f.size ?? 0), 0) : undefined;
});
const tone = (f: LfsFile) => (f.state === 'downloaded' ? 'success' : f.state === 'pointer' ? 'warn' : 'neutral');

async function load(): Promise<void> {
  loading.value = true;
  loadError.value = '';
  try {
    info.value = await api.getLfsInfo(props.repo.path);
  } catch (e) {
    loadError.value = errMsg(e);
  } finally {
    loading.value = false;
  }
}

async function pull(paths?: string[]): Promise<void> {
  busy.value = paths?.[0] ?? '*';
  error.value = '';
  done.value = '';
  try {
    const r = await api.pullLfs(props.repo.path, paths);
    ws.bump(props.repo.id); // os arquivos mudaram na pasta
    await load();
    if (r.ok) done.value = r.message;
    else error.value = r.message;
  } catch (e) {
    error.value = errMsg(e);
  } finally {
    busy.value = '';
  }
}

onMounted(load);
watch(() => props.repo.id, load);
</script>

<template>
  <section class="lf" data-testid="lfs-panel">
    <header class="lf__head">
      <div class="lf__intro">
        <h2>
          {{ t('lfs.title') }}<GnTooltip :text="t('lfs.intro')" />
          <GnBadge v-if="info?.enabled && info.installed" tone="success" data-testid="lfs-installed">{{ t('lfs.installed') }}<GnTooltip v-if="info.version" :text="info.version" /></GnBadge>
        </h2>
        <p v-if="info?.enabled" class="muted" data-testid="lfs-summary">{{ t('lfs.summary', { total: info.total, pointers: info.pointers, downloaded }) }}</p>
        <p v-else class="muted">{{ t('lfs.introShort') }}</p>
      </div>
      <GnIconButton icon="refresh" :label="t('sub.reload')" :disabled="loading || !!busy" data-testid="lfs-reload" @click="load" />
      <GnButton size="sm" variant="primary" data-testid="lfs-pull-all" :disabled="!info?.enabled || !info.installed || !info.pointers || !!busy" @click="pull()">
        <GnIcon name="arrow-down" />{{ busy === '*' ? t('lfs.downloading') : info?.pointers ? t('lfs.pullN', { n: info.pointers }) : t('lfs.pullAll') }}
      </GnButton>
    </header>

    <GnAlert v-if="error" data-testid="lfs-error" :dismiss-label="t('err.closeNote')" @dismiss="error = ''">{{ error }}</GnAlert>
    <LoadError v-if="loadError" :heading="t('lfs.loadError')" :error="loadError" :busy="loading" :stale="!!info" @retry="load" />
    <p v-if="done" class="lf__ok" role="status" data-testid="lfs-done">{{ done }}</p>
    <p v-if="info && !info.enabled" class="lf__muted" data-testid="lfs-off">{{ t('lfs.off') }}</p>

    <template v-if="info?.enabled">
      <p v-if="!info.installed" class="lf__warn" data-testid="lfs-missing"><GnIcon name="alert" /> {{ t('lfs.notInstalled') }}</p>
      <section class="lf__card" data-testid="lfs-card">
        <dl class="lf__stats">
          <div><dt>{{ t('lfs.statFiles') }}</dt><dd>{{ info.total }}</dd></div>
          <div><dt>{{ t('lfs.statDownloaded') }}</dt><dd>{{ downloaded }}</dd></div>
          <div :class="{ 'lf__stat--warn': info.pointers > 0 }"><dt>{{ t('lfs.statPointers') }}</dt><dd>{{ info.pointers }}</dd></div>
          <div v-if="totalSize !== undefined"><dt>{{ t('lfs.statSize') }}<GnTooltip :text="t('lfs.statSizeTip')" /></dt><dd>{{ size(totalSize) }}</dd></div>
        </dl>
        <div class="lf__patterns">
          <span class="muted"><GnIcon name="file" /> {{ t('lfs.rules') }}</span>
          <GnBadge v-for="p in info.patterns" :key="p" tone="accent" data-testid="lfs-pattern">{{ p }}</GnBadge>
        </div>
      </section>

      <div class="lf__table">
        <div class="lf__bar">
          <input v-model="filter" type="text" class="lf__filter" :placeholder="t('lfs.filter')" :aria-label="t('lfs.filter')" spellcheck="false" />
          <span v-if="info.truncated" class="muted">{{ t('lfs.truncated', { n: info.files.length }) }}</span>
        </div>
        <ul class="lf__list" :aria-label="t('lfs.title')">
          <li v-for="f in shown" :key="f.path" class="lf__row" data-testid="lfs-row">
            <GnIcon name="file" class="lf__icon" />
            <span class="lf__path">{{ f.path }}<GnTooltip :text="f.path" /></span>
            <span class="lf__size">{{ size(f.size) }}</span>
            <span class="lf__state"><GnBadge :tone="tone(f)" :data-testid="`lfs-state-${f.state}`">{{ t(`lfs.state.${f.state}`) }}</GnBadge></span>
            <span class="lf__act">
              <GnButton v-if="f.state !== 'downloaded' && info.installed" size="sm" tone="accent" :disabled="!!busy" @click="pull([f.path])">
                {{ busy === f.path ? t('lfs.downloading') : t('lfs.pull') }}
              </GnButton>
            </span>
          </li>
        </ul>
      </div>
    </template>
  </section>
</template>

<style scoped lang="scss">
.lf {
  padding: 16px 22px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  &__head { display: flex; align-items: flex-start; gap: 8px; }
  &__intro { flex: 1; min-width: 0; h2 { display: flex; align-items: center; gap: 8px; margin: 0 0 2px; font-size: 16px; } p { margin: 0; } }
  &__muted { margin: 4px 0; color: var(--gn-muted); }
  &__err { margin: 0; color: var(--gn-danger); white-space: pre-wrap; word-break: break-word; }
  &__ok { margin: 0; color: var(--gn-success); }
  &__warn { display: flex; gap: 8px; align-items: flex-start; margin: 0; padding: 8px 12px; color: var(--gn-text); background: color-mix(in srgb, var(--gn-warn) 12%, transparent); border: 1px solid color-mix(in srgb, var(--gn-warn) 45%, transparent); border-radius: var(--gn-radius); }
  &__card { display: grid; gap: 12px; padding: 14px 16px; border: 1px solid var(--gn-border); border-radius: var(--gn-radius); background: var(--gn-surface); }
  &__stats {
    display: grid; grid-template-columns: repeat(auto-fit, minmax(130px, 1fr)); gap: 12px; margin: 0;
    div { display: flex; flex-direction: column-reverse; gap: 2px; }
    dd { margin: 0; font-size: 20px; font-weight: 700; font-family: var(--gn-mono); }
    dt { display: flex; align-items: center; gap: 4px; font-size: 12px; color: var(--gn-muted); }
  }
  &__stat--warn dd { color: var(--gn-warn); }
  &__patterns { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
  &__table { border: 1px solid var(--gn-border); border-radius: var(--gn-radius); background: var(--gn-surface); overflow: hidden; }
  &__bar { display: flex; align-items: center; gap: 10px; padding: 8px 10px; border-bottom: 1px solid var(--gn-border); }
  &__filter { flex: 1; min-width: 0; max-width: 360px; }
  &__list { list-style: none; margin: 0; padding: 0; max-height: 50vh; overflow: auto; }
  &__row { display: grid; grid-template-columns: 16px minmax(0, 1fr) 72px 120px 90px; align-items: center; column-gap: 10px; min-height: 36px; padding: 4px 12px; & + & { border-top: 1px solid var(--gn-border); } &:hover { background: var(--gn-surface-2); } }
  &__icon { color: var(--gn-muted); }
  &__path { font: 12px var(--gn-mono); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  &__size { font-size: 12px; color: var(--gn-muted); text-align: right; }
  &__act { display: flex; justify-content: flex-end; }
}
.muted { display: inline-flex; align-items: center; gap: 4px; color: var(--gn-muted); font-size: 12px; }
</style>
