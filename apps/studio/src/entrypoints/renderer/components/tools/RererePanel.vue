<script setup lang="ts">
// Ferramentas > Resoluções gravadas (issue #305): o que o `rerere` guardou neste repositório, com a prévia de cada resolução, e as ações de esquecer
// (uma ou todas), reaplicar agora e podar as antigas. Esquecer todas e podar pedem confirmação com a contagem.
import { computed, onMounted, ref, watch } from 'vue';
import { GnAlert, GnBadge, GnButton, GnEmptyState, GnTooltip } from '@git-nexus/ui-kit';
import LoadError from '../LoadError.vue';
import { formatBytes, type RepositoryMeta, type RerereEntry, type RerereOverview } from '@git-nexus/git-core/pure';
import { api, errMsg } from '../../api';
import { dateLocale, locale, t } from '../../i18n';
import { useWorkspaceStore } from '../../stores/workspace';
import ConfirmDialog from '../ConfirmDialog.vue';

const props = defineProps<{ repo: RepositoryMeta }>();
const ws = useWorkspaceStore();

const ov = ref<RerereOverview | null>(null);
const loading = ref(false);
const busy = ref(false);
const error = ref('');
const loadError = ref('');
const done = ref('');
const open = ref(new Set<string>());
const asking = ref<'all' | 'prune' | null>(null);

const entries = computed(() => ov.value?.entries ?? []);
const day = (iso: string) => new Date(iso).toLocaleDateString(dateLocale.value, { year: 'numeric', month: 'short', day: 'numeric' });
const size = (e: RerereEntry) => formatBytes(e.size, locale.value);

/** Só vale a resposta da leitura mais recente: uma leitura antiga (de antes de o repositório mudar) que termina depois não sobrescreve a lista. */
let seq = 0;
async function load(): Promise<void> {
  const mine = ++seq;
  loading.value = true;
  error.value = loadError.value = '';
  try {
    const r = await api.getRerereOverview(props.repo.path);
    if (mine === seq) ov.value = r;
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

const setEnabled = (on: boolean) => act(async () => (await api.setRerereEnabled(props.repo.path, on), on ? t('rr.onDone') : t('rr.offDone')));
const setAuto = (on: boolean) => act(async () => (await api.setRerereAutoupdate(props.repo.path, on), on ? t('rr.autoOnDone') : t('rr.autoOffDone')));
const forget = (e: RerereEntry) => act(async () => (await api.forgetRerereEntries(props.repo.path, [e.id]), t('rr.forgotOne')));
const forgetAll = () => {
  asking.value = null;
  return act(async () => t('rr.forgotAll', { n: await api.forgetRerereEntries(props.repo.path, null) }));
};
const prune = () => {
  asking.value = null;
  return act(async () => t('rr.pruned', { n: await api.pruneRerere(props.repo.path) }));
};
const reapply = () =>
  act(async () => {
    const files = await api.reapplyRerere(props.repo.path);
    return files.length ? t('rr.reapplied', { n: files.length, files: files.join(', ') }) : t('rr.reappliedNone');
  });

function toggle(id: string): void {
  const next = new Set(open.value);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  open.value = next;
}

onMounted(load);
watch(() => props.repo.id, load);
watch(() => ws.versions[props.repo.id], load);
</script>

<template>
  <section class="rr" data-testid="rerere-panel">
    <header class="rr__head">
      <p class="rr__intro">{{ t('rr.intro') }}</p>
      <div class="rr__btns">
        <GnButton size="sm" :disabled="loading || busy" data-testid="rr-reload" @click="load">{{ t('sub.reload') }}</GnButton>
        <GnButton size="sm" :disabled="busy || !ov?.enabled" data-testid="rr-reapply" @click="reapply">{{ t('rr.reapply') }}<GnTooltip :text="t('rr.reapplyTip')" /></GnButton>
        <GnButton size="sm" :disabled="busy || !ov?.prunable" data-testid="rr-prune" @click="asking = 'prune'">{{ t('rr.prune', { n: ov?.prunable ?? 0 }) }}<GnTooltip :text="t('rr.pruneTip', { r: ov?.resolvedDays ?? 60, u: ov?.unresolvedDays ?? 15 })" /></GnButton>
        <GnButton size="sm" variant="ghost" tone="danger" :disabled="busy || !entries.length" data-testid="rr-forget-all" @click="asking = 'all'">{{ t('rr.forgetAll', { n: entries.length }) }}</GnButton>
      </div>
    </header>

    <div v-if="ov" class="rr__state">
      <label class="rr__chk">
        <input type="checkbox" :checked="ov.enabled" :disabled="busy" data-testid="rr-enabled" @change="setEnabled(($event.target as HTMLInputElement).checked)" />
        {{ t('rr.enabled') }}
      </label>
      <label class="rr__chk">
        <input type="checkbox" :checked="ov.autoupdate" :disabled="busy || !ov.enabled" data-testid="rr-autoupdate" @change="setAuto(($event.target as HTMLInputElement).checked)" />
        {{ t('rr.autoupdate') }}
        <GnTooltip :text="t('rr.autoupdateTip')" />
      </label>
      <span v-if="!ov.local" class="rr__muted" data-testid="rr-global">{{ ov.enabled ? t('rr.fromGlobalOn') : t('rr.fromGlobalOff') }}</span>
    </div>

    <GnAlert v-if="error" :dismiss-label="t('err.closeNote')" @dismiss="error = ''">{{ error }}</GnAlert>
    <LoadError v-if="loadError" :heading="t('rr.loadError')" :error="loadError" :busy="loading" :stale="!!ov" @retry="load" />
    <p v-if="done" class="rr__ok" role="status" data-testid="rr-done">{{ done }}</p>

    <GnEmptyState v-if="ov && !entries.length && !loading && !loadError" icon="git-merge" :heading="t('rr.emptyTitle')" :text="ov.enabled ? t('rr.empty') : t('rr.emptyOff')" data-testid="rr-empty">
      <GnButton v-if="!ov.enabled" size="sm" variant="primary" :disabled="busy" data-testid="rr-empty-on" @click="setEnabled(true)">{{ t('rr.turnOn') }}</GnButton>
    </GnEmptyState>

    <ul v-if="entries.length" class="rr__list" :aria-label="t('rr.listLabel', { n: entries.length })">
      <li v-for="e in entries" :key="e.id" class="rr__item" data-testid="rr-entry" :data-state="e.state">
        <div class="rr__row">
          <GnBadge :tone="e.state === 'resolved' ? 'success' : 'warn'">{{ e.state === 'resolved' ? t('rr.resolved') : t('rr.pending') }}</GnBadge>
          <span class="rr__files" data-testid="rr-files">{{ e.paths.length ? e.paths.join(', ') : t('rr.noFile') }}</span>
          <span class="rr__muted">{{ t('rr.meta', { date: day(e.usedAt), size: size(e), n: e.variants }) }}</span>
          <span class="rr__spacer" />
          <GnButton size="sm" variant="ghost" :aria-expanded="open.has(e.id)" :aria-controls="`rr-prev-${e.id}`" data-testid="rr-preview-toggle" @click="toggle(e.id)">
            {{ open.has(e.id) ? t('rr.hide') : t('rr.show') }}
          </GnButton>
          <GnButton size="sm" variant="ghost" tone="danger" :disabled="busy" data-testid="rr-forget" :aria-label="t('rr.forgetLabel', { what: e.paths.join(', ') || e.id.slice(0, 8) })" @click="forget(e)">{{ t('rr.forget') }}</GnButton>
        </div>
        <pre v-if="open.has(e.id)" :id="`rr-prev-${e.id}`" class="rr__preview" data-testid="rr-preview" tabindex="0" :aria-label="t('rr.previewLabel')"><template v-for="(l, i) in e.preview.split('\n')" :key="i"><span :class="l.startsWith('+') ? 'rr__add' : l.startsWith('-') ? 'rr__del' : ''">{{ l }}</span>{{ '\n' }}</template></pre>
      </li>
    </ul>

    <ConfirmDialog
      v-if="asking === 'all'"
      :title="t('rr.askAllTitle', { n: entries.length })"
      :lines="[t('rr.askAllText'), t('rr.askUndo')]"
      :confirm-label="t('rr.forgetAll', { n: entries.length })"
      danger
      icon="trash"
      @confirm="forgetAll"
      @cancel="asking = null"
    />
    <ConfirmDialog
      v-if="asking === 'prune'"
      :title="t('rr.askPruneTitle', { n: ov?.prunable ?? 0 })"
      :lines="[t('rr.askPruneText', { r: ov?.resolvedDays ?? 60, u: ov?.unresolvedDays ?? 15 }), t('rr.askUndo')]"
      :confirm-label="t('rr.prune', { n: ov?.prunable ?? 0 })"
      danger
      icon="trash"
      @confirm="prune"
      @cancel="asking = null"
    />
  </section>
</template>

<style scoped lang="scss">
.rr {
  display: flex; flex-direction: column; gap: 10px; padding: 12px 16px; min-height: 0; overflow: auto;
  &__head { display: flex; flex-wrap: wrap; gap: 8px 16px; align-items: flex-start; justify-content: space-between; }
  &__intro { margin: 0; max-width: 640px; color: var(--gn-muted); font-size: 12px; }
  &__btns { display: flex; flex-wrap: wrap; gap: 6px; }
  &__state { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 18px; font-size: 12px; }
  &__chk { display: inline-flex; align-items: center; gap: 6px; cursor: pointer; }
  &__muted { color: var(--gn-muted); font-size: 12px; }
  &__err { margin: 0; color: var(--gn-danger); }
  &__ok { margin: 0; color: var(--gn-success); }
  &__empty { margin: 8px 0; color: var(--gn-muted); }
  &__list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
  &__item { border: 1px solid var(--gn-border); border-radius: 6px; padding: 6px 8px; }
  &__row { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; }
  &__files { font-family: var(--gn-mono); font-size: 12px; word-break: break-all; }
  &__spacer { flex: 1; }
  &__preview { margin: 6px 0 0; padding: 6px 8px; max-height: 260px; overflow: auto; background: var(--gn-surface-2); border-radius: 4px; font: 12px/1.45 var(--gn-mono); white-space: pre; }
  &__add { color: var(--gn-success); }
  &__del { color: var(--gn-danger); }
}
</style>
