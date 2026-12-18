<script setup lang="ts">
// Configurações > Busca: o padrão geral do índice (modo, limite de disco e quando propor), o espaço que cada índice ocupa e apagar todos. Vale na hora para os
// repositórios sem escolha própria (a escolha de cada um fica no diálogo "Índice…" da pesquisa).
import { computed, onMounted, ref } from 'vue';
import { GnAlert, GnButton, GnSegmented, GnTooltip } from '@git-nexus/ui-kit';
import { INDEX_MODES, RULE_FILES, RULE_SLOW_MS, RULE_TEXT_GB, type SearchIndexDefaults, type SearchIndexMode } from '@git-nexus/git-core/pure';
import { api, errMsg } from '../../api';
import { dateLocale, t, type MessageKey } from '../../i18n';
import { formatSize } from '../../merge-choice-core';
import { indexDefaults, setIndexDefaults } from '../../search-index-prefs';
import { formatDuration } from '../../search-window-core';
import ComboBox from '../ComboBox.vue';
import ConfirmDialog from '../ConfirmDialog.vue';

const GB = 1024 ** 3;
const list = ref<{ repoPath: string; bytes: number }[]>([]);
const error = ref('');
const status = ref('');
const asking = ref(false);
const busy = ref(false);

async function load(): Promise<void> {
  try {
    list.value = await api.listSearchIndexes();
  } catch (e) {
    error.value = errMsg(e);
  }
}
onMounted(load);

async function set(patch: Partial<SearchIndexDefaults>): Promise<void> {
  error.value = '';
  try {
    await setIndexDefaults(patch);
  } catch (e) {
    error.value = errMsg(e);
  }
}
const setRule = (patch: Partial<SearchIndexDefaults['rule']>): Promise<void> => set({ rule: { ...indexDefaults.value.rule, ...patch } });

async function deleteAll(): Promise<void> {
  asking.value = false;
  busy.value = true;
  error.value = status.value = '';
  try {
    status.value = t('settings.search.deleted', { n: await api.deleteAllSearchIndexes() });
    await load();
  } catch (e) {
    error.value = errMsg(e);
  } finally {
    busy.value = false;
  }
}

const MODE: Record<SearchIndexMode, MessageKey> = { auto: 'si.mode.auto', always: 'si.mode.always', never: 'si.mode.never' };
const modeOptions = computed(() => INDEX_MODES.map((m) => ({ value: m, label: t(MODE[m]) })));
const fileOptions = computed(() => RULE_FILES.map((n) => ({ value: String(n), label: t('settings.search.overFiles', { n: n.toLocaleString(dateLocale.value) }) })));
const textOptions = computed(() => RULE_TEXT_GB.map((g) => ({ value: String(g * GB), label: t('settings.search.overText', { size: formatSize(g * GB, dateLocale.value) }) })));
const slowOptions = computed(() => RULE_SLOW_MS.map((n) => ({ value: String(n), label: t('settings.search.overTime', { time: formatDuration(n, dateLocale.value) }) })));
const total = computed(() => formatSize(list.value.reduce((a, x) => a + x.bytes, 0), dateLocale.value));
const nameOf = (p: string): string => p.split(/[\\/]/).filter(Boolean).pop() ?? p;
</script>

<template>
  <div>
    <p class="sd__hint">{{ t('settings.search.scope') }}</p>
    <div class="sd__field" data-setting="index-mode">
      <span>{{ t('settings.search.mode') }}</span>
      <GnSegmented class="sd__seg" :model-value="indexDefaults.mode" :options="modeOptions" :aria-label="t('settings.search.mode')" data-testid="settings-index-mode" @update:model-value="set({ mode: $event as SearchIndexMode })" />
    </div>
    <div class="sd__field" data-setting="index-limit">
      <label for="ss-limit">{{ t('settings.search.limit') }}</label>
      <input id="ss-limit" class="sd__input" type="number" min="16" step="256" :value="indexDefaults.limitMB" data-testid="settings-index-limit" @change="set({ limitMB: Number(($event.target as HTMLInputElement).value) })" />
    </div>
    <div class="sd__field" data-setting="index-rule" role="group" :aria-label="t('settings.search.rule')">
      <span>{{ t('settings.search.rule') }}</span>
      <div class="ssr__rule">
        <ComboBox class="sd__combo" block :options="fileOptions" :model-value="String(indexDefaults.rule.files)" :aria-label="t('settings.search.ruleFiles')" data-testid="settings-rule-files" @update:model-value="setRule({ files: Number($event) })" />
        <ComboBox class="sd__combo" block :options="textOptions" :model-value="String(indexDefaults.rule.textBytes)" :aria-label="t('settings.search.ruleText')" @update:model-value="setRule({ textBytes: Number($event) })" />
        <ComboBox class="sd__combo" block :options="slowOptions" :model-value="String(indexDefaults.rule.slowMs)" :aria-label="t('settings.search.ruleSlow')" @update:model-value="setRule({ slowMs: Number($event) })" />
      </div>
      <small class="sd__hint sd__hint--field">{{ t('settings.search.ruleHint') }}</small>
    </div>
    <div class="sd__field" data-setting="index-delete">
      <span>{{ t('settings.search.disk') }}</span>
      <ul v-if="list.length" class="ssr__list" data-testid="settings-index-list">
        <li v-for="x in list" :key="x.repoPath"><span class="ssr__name">{{ nameOf(x.repoPath) }}<GnTooltip :text="x.repoPath" /></span><span>{{ formatSize(x.bytes, dateLocale) }}</span></li>
        <li class="ssr__total"><span class="ssr__name">{{ t('settings.search.total') }}</span><span>{{ total }}</span></li>
      </ul>
      <p v-else class="sd__hint sd__hint--field">{{ t('settings.search.none') }}</p>
      <div><GnButton size="sm" tone="danger" :disabled="busy || !list.length" data-testid="settings-index-delete" @click="asking = true">{{ t('settings.search.delete') }}</GnButton></div>
    </div>

    <p class="sd__status sd__status--ok" role="status" data-testid="settings-search-status">{{ status }}</p>
    <GnAlert v-if="error" data-testid="settings-search-error" :dismiss-label="t('err.closeNote')" @dismiss="error = ''">{{ error }}</GnAlert>
    <ConfirmDialog v-if="asking" :title="t('settings.search.deleteTitle')" :lines="[t('settings.search.deleteBody', { size: total }), t('settings.search.deleteBody2')]" :confirm-label="t('settings.search.delete')" danger icon="trash" @confirm="deleteAll" @cancel="asking = false" />
  </div>
</template>

<style scoped lang="scss">
.ssr__rule { display: flex; flex-direction: column; gap: 6px; }
.ssr__list { list-style: none; margin: 0 0 6px; padding: 0; font-size: 12px; li { display: flex; gap: 12px; max-width: 360px; padding: var(--gn-gap-file) 0; } }
.ssr__name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ssr__total { border-top: 1px solid var(--gn-border); font-weight: 600; }
</style>
