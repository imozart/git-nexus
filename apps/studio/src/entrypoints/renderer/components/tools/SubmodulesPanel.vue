<script setup lang="ts">
// Submódulos do repositório: estado de cada um (inicializado, desatualizado, com alterações locais, conflito) e as ações de inicializar e atualizar.
// "Atualizar" leva o submódulo ao commit que o repositório registra e se recusa a mexer no que tem alterações locais ou commits próprios.
import { computed, onMounted, ref, watch } from 'vue';
import { GnAlert, GnBadge, GnButton, GnEmptyState, GnIcon, GnIconButton, GnTooltip } from '@git-nexus/ui-kit';
import LoadError from '../LoadError.vue';
import type { RepositoryMeta, SubmoduleInfo, SubmoduleState } from '@git-nexus/git-core/pure';
import { api, errMsg } from '../../api';
import { t } from '../../i18n';
import { useWorkspaceStore } from '../../stores/workspace';

const props = defineProps<{ repo: RepositoryMeta }>();
const ws = useWorkspaceStore();

const subs = ref<SubmoduleInfo[]>([]);
const loading = ref(false);
const busy = ref('');
const error = ref('');
const loadError = ref('');
const done = ref('');

const tone = (s: SubmoduleState) => (s === 'ok' ? 'success' : s === 'conflict' ? 'danger' : s === 'outdated' ? 'warn' : 'neutral');
const label = (s: SubmoduleState) => t(`sub.state.${s}`);
const canInit = computed(() => subs.value.some((s) => s.state === 'uninitialized'));
const canUpdate = computed(() => subs.value.some((s) => s.state === 'outdated'));
/** "3 submódulos · 1 em outro commit · 1 não inicializado": o que pede atenção vem logo no topo. */
const summary = computed(() => {
  const n = subs.value.length;
  if (!n) return '';
  const parts = [t('sub.summaryN', { n })];
  const out = subs.value.filter((s) => s.state === 'outdated').length;
  const off = subs.value.filter((s) => s.state === 'uninitialized').length;
  const dirty = subs.value.filter((s) => s.dirty).length;
  if (out) parts.push(t('sub.summaryOutdated', { n: out }));
  if (off) parts.push(t('sub.summaryOff', { n: off }));
  if (dirty) parts.push(t('sub.summaryDirty', { n: dirty }));
  return parts.join(' · ');
});

async function load(): Promise<void> {
  loading.value = true;
  loadError.value = '';
  try {
    subs.value = await api.getSubmodules(props.repo.path);
  } catch (e) {
    loadError.value = errMsg(e);
  } finally {
    loading.value = false;
  }
}

async function act(kind: 'init' | 'update', paths?: string[]): Promise<void> {
  busy.value = paths?.[0] ?? '*';
  error.value = '';
  done.value = '';
  try {
    const r = await (kind === 'init' ? api.initSubmodules(props.repo.path, paths) : api.updateSubmodules(props.repo.path, paths));
    ws.bump(props.repo.id); // o status do repositório muda (o commit do submódulo)
    await load(); // a lista já nova quando a mensagem aparece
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
  <section class="sm" data-testid="submodules-panel">
    <header class="sm__head">
      <div class="sm__intro">
        <h2>{{ t('sub.title') }}<GnTooltip :text="t('sub.intro')" /></h2>
        <p class="muted" data-testid="sub-summary">{{ summary || t('sub.introShort') }}</p>
      </div>
      <GnIconButton icon="refresh" :label="t('sub.reload')" :disabled="loading || !!busy" data-testid="sub-reload" @click="load" />
      <GnButton size="sm" tone="accent" data-testid="sub-init-all" :disabled="!canInit || !!busy" @click="act('init')">{{ busy === '*' ? t('sub.working') : t('sub.initAll') }}</GnButton>
      <GnButton size="sm" variant="primary" data-testid="sub-update-all" :disabled="!canUpdate || !!busy" @click="act('update')">
        <GnIcon name="refresh" />{{ t('sub.updateAll') }}<GnTooltip :text="t('sub.updateTip')" />
      </GnButton>
    </header>

    <GnAlert v-if="error" data-testid="sub-error" :dismiss-label="t('err.closeNote')" @dismiss="error = ''">{{ error }}</GnAlert>
    <LoadError v-if="loadError" :heading="t('sub.loadError')" :error="loadError" :busy="loading" :stale="subs.length > 0" @retry="load" />
    <p v-if="done" class="sm__ok" role="status" data-testid="sub-done">{{ done }}</p>
    <GnEmptyState v-if="!loading && !subs.length && !loadError" icon="package" :heading="t('sub.emptyTitle')" :text="t('sub.emptyHint')" data-testid="sub-empty">
      <GnButton size="sm" @click="load"><GnIcon name="refresh" /> {{ t('rv.refresh') }}</GnButton>
    </GnEmptyState>

    <div v-if="subs.length" class="sm__table">
      <div class="sm__cols" aria-hidden="true">
        <span>{{ t('sub.colPath') }}</span><span class="c-url">{{ t('sub.colUrl') }}</span><span>{{ t('sub.colCommit') }}</span><span>{{ t('sub.colState') }}</span><span />
      </div>
      <ul class="sm__list" :aria-label="t('sub.title')">
        <li v-for="s in subs" :key="s.path" class="sm__row" data-testid="sub-row">
          <span class="sm__name">
            <GnIcon name="package" class="sm__icon" />
            <strong class="sm__path">{{ s.path }}</strong>
            <GnBadge v-if="s.dirty" tone="warn">{{ t('sub.dirty') }}<GnTooltip :text="t('sub.dirtyTip')" /></GnBadge>
          </span>
          <span class="sm__url c-url">{{ s.url || t('sub.noUrl') }}<GnTooltip v-if="s.url" :text="s.url" /></span>
          <span class="sm__sha">
            <template v-if="s.state !== 'uninitialized'">{{ s.sha.slice(0, 7) }}<GnTooltip v-if="s.describe || s.branch" :text="[s.describe, s.branch && t('sub.onBranch', { b: s.branch })].filter(Boolean).join(' · ')" /></template>
            <template v-else>—</template>
          </span>
          <span><GnBadge :tone="tone(s.state)" :data-testid="`sub-state-${s.state}`">{{ label(s.state) }}</GnBadge></span>
          <span class="sm__row-btns">
            <GnButton v-if="s.state === 'uninitialized'" size="sm" tone="accent" :disabled="!!busy" @click="act('init', [s.path])">{{ busy === s.path ? t('sub.working') : t('sub.init') }}</GnButton>
            <GnButton v-else-if="s.state === 'outdated'" size="sm" tone="accent" :disabled="!!busy" @click="act('update', [s.path])">{{ busy === s.path ? t('sub.working') : t('sub.update') }}<GnTooltip :text="t('sub.updateTip')" /></GnButton>
          </span>
        </li>
      </ul>
    </div>
  </section>
</template>

<style scoped lang="scss">
.sm {
  padding: 16px 22px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  &__head { display: flex; align-items: flex-start; gap: 8px; }
  &__intro { flex: 1; min-width: 0; h2 { margin: 0 0 2px; font-size: 16px; } p { margin: 0; } }
  &__muted { margin: 4px 0; color: var(--gn-muted); }
  &__err { margin: 0; color: var(--gn-danger); white-space: pre-wrap; word-break: break-word; }
  &__ok { margin: 0; color: var(--gn-success); }
  /* a tabela é um container: estreita, a coluna do endereço sai (o endereço fica na dica do nome) */
  &__table { container-type: inline-size; border: 1px solid var(--gn-border); border-radius: var(--gn-radius); background: var(--gn-surface); overflow: hidden; }
  &__cols, &__row { display: grid; grid-template-columns: minmax(160px, 1.3fr) minmax(160px, 2fr) 84px 150px 110px; align-items: center; column-gap: 14px; padding: 0 14px; }
  &__cols { padding-top: 8px; padding-bottom: 8px; font-size: 11px; font-weight: 600; letter-spacing: 0.06em; text-transform: uppercase; color: var(--gn-muted); border-bottom: 1px solid var(--gn-border); }
  &__list { list-style: none; margin: 0; padding: 0; }
  &__row { min-height: 40px; padding-top: 6px; padding-bottom: 6px; & + & { border-top: 1px solid var(--gn-border); } &:hover { background: var(--gn-surface-2); } }
  &__name { display: flex; align-items: center; gap: 8px; min-width: 0; }
  &__icon { flex-shrink: 0; color: var(--gn-muted); }
  &__path { font-family: var(--gn-mono); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  &__url { font: 12px var(--gn-mono); color: var(--gn-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  &__sha { font: 12px var(--gn-mono); color: var(--gn-muted); }
  &__row-btns { display: flex; justify-content: flex-end; gap: 6px; }
}
.muted { color: var(--gn-muted); font-size: 12px; }
@container (max-width: 640px) {
  .sm__cols, .sm .sm__row { grid-template-columns: minmax(120px, 1fr) 72px 140px 100px; }
  .c-url { display: none; }
}
</style>
