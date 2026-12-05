<script setup lang="ts">
// Previsão de conflito (#298) dentro da confirmação de merge, rebase e cherry-pick. Mostra "Prevendo conflitos…" e depois um selo em texto:
// sem conflito (verde), quantos arquivos vão conflitar (âmbar, com a lista e o tipo de cada um) ou por que não deu para prever (cinza).
// É só informação: o botão de confirmar continua valendo. Nada muda no repositório (o núcleo usa `git merge-tree`).
// Ao fechar o diálogo antes do fim, a previsão é cancelada.
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { GnButton, GnIcon } from '@git-nexus/ui-kit';
import type { ConflictPreview, ConflictPreviewRequest } from '@git-nexus/git-core/pure';
import { api, errMsg } from '../api';
import { FORECAST_LIST_MAX, KIND_KEY, forecastView } from '../conflict-forecast-core';
import { t } from '../i18n';
import { useSettingsStore } from '../stores/settings';

const props = defineProps<{ repoPath: string; request: ConflictPreviewRequest }>();
const settings = useSettingsStore();

const result = ref<ConflictPreview | null>(null);
let done = false;
onMounted(async () => {
  try {
    result.value = await api.predictConflicts(props.repoPath, props.request);
  } catch (e) {
    result.value = { state: 'unavailable', op: props.request.op, reason: 'error', message: errMsg(e) };
  } finally {
    done = true;
  }
});
onBeforeUnmount(() => {
  if (!done) void api.stopPredictConflicts(props.repoPath).catch(() => undefined);
});

const view = computed(() => (result.value ? forecastView(result.value) : null));
const files = computed(() => (result.value?.state === 'conflict' ? result.value.files : []));
const step = computed(() => (result.value?.state === 'conflict' ? result.value.step : undefined));
const oldGit = computed(() => result.value?.state === 'unavailable' && result.value.reason === 'old-git');
</script>

<template>
  <div class="cfc" data-testid="forecast" :data-state="result?.state ?? 'loading'">
    <p class="cfc__line" role="status">
      <template v-if="!view">
        <span class="cfc__spin" aria-hidden="true" />
        <span>{{ t('fc.loading') }}</span>
      </template>
      <span v-else class="cfc__badge" :data-tone="view.tone" data-testid="forecast-badge">
        <GnIcon :name="view.icon" />
        {{ t(view.key, view.vars) }}
      </span>
    </p>
    <p v-if="step" class="cfc__step" data-testid="forecast-step">{{ t('fc.step', { i: step.index, total: step.total, subject: step.subject }) }}</p>
    <ul v-if="files.length" class="cfc__list" :aria-label="t('fc.listAria')" data-testid="forecast-files">
      <li v-for="f in files.slice(0, FORECAST_LIST_MAX)" :key="f.path">
        <code class="cfc__path">{{ f.path }}</code>
        <span class="cfc__kind">{{ t(KIND_KEY[f.kind]) }}</span>
      </li>
      <li v-if="files.length > FORECAST_LIST_MAX" class="cfc__kind">{{ t('fc.more', { n: files.length - FORECAST_LIST_MAX }) }}</li>
    </ul>
    <GnButton v-if="oldGit" size="sm" data-testid="forecast-update-git" @click="settings.open('git', 'git-exe')">{{ t('fc.updateGit') }}</GnButton>
    <p v-if="result?.state === 'conflict'" class="cfc__hint">{{ t('fc.hint') }}</p>
  </div>
</template>

<style scoped lang="scss">
.cfc {
  display: grid;
  gap: 6px;
  margin: 4px 0 2px;
  padding: 10px 12px;
  background: var(--gn-surface-2);
  border-radius: var(--gn-radius);
  p { margin: 0; }
  &__line { display: flex; align-items: center; gap: 8px; min-height: 22px; color: var(--gn-muted); }
  &__badge {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-weight: 600;
    color: var(--gn-muted);
    &[data-tone='success'] { color: var(--gn-success); }
    &[data-tone='warn'] { color: var(--gn-warn, #d6a23a); }
  }
  &__spin { width: 12px; height: 12px; border: 2px solid var(--gn-border); border-top-color: var(--gn-accent); border-radius: 50%; animation: cfc-spin var(--gn-motion-loop) linear infinite; }
  &__step { font-size: 12.5px; color: var(--gn-text); overflow-wrap: anywhere; }
  &__list { list-style: none; margin: 0; padding: 0; max-height: 180px; overflow: auto; display: grid; gap: 2px; font-size: 12.5px; li { display: flex; gap: 8px; align-items: baseline; } }
  &__path { flex: 1; min-width: 0; overflow-wrap: anywhere; font-family: var(--gn-mono); }
  &__kind { color: var(--gn-muted); white-space: nowrap; }
  &__hint { font-size: 12px; color: var(--gn-muted); }
}
@keyframes cfc-spin { to { transform: rotate(360deg); } }
</style>
