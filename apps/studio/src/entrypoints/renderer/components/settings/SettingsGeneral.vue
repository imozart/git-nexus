<script setup lang="ts">
// Configurações > Geral: idioma, atualização (automática e canal), busca automática (e intervalo), onde o app inicia e quais ações perguntam antes. Os campos leem e escrevem nos MESMOS estados dos controles de antes (seletor de
// idioma da barra, caixa do seletor de branch, comandos da paleta): nada é duplicado.
import { computed } from 'vue';
import { autoFetchEnabled, autoFetchMinutes } from '../../auto-fetch';
import { taskbarEnabled } from '../../taskbar';
import { asksBefore, setAsksBefore, startIn } from '../../prefs';
import { FETCH_MINUTES, OPTIONAL_CONFIRMS, START_IN, type OptionalConfirm, type StartIn } from '../../prefs-core';
import { UPDATE_REPO } from '../../../../shared/update';
import { api } from '../../api';
import { LOCALES, locale, localePref, setLocalePref, t, type LocalePref, type MessageKey } from '../../i18n';
import { useSettingsStore } from '../../stores/settings';
import { useTourStore } from '../../stores/tour';
import { useFirstRunStore } from '../../stores/first-run';
import { useUpdateStore } from '../../stores/update';
import { GnBadge, GnButton, GnSegmented } from '@git-nexus/ui-kit';
import ComboBox from '../ComboBox.vue';

const upd = useUpdateStore();
const settings = useSettingsStore();
const tour = useTourStore();
const firstRun = useFirstRunStore();
/** Fecha as Configurações e abre o primeiro uso do começo (#422). */
function replayFirstRun(): void {
  settings.close();
  firstRun.show();
}
/** Fecha as Configurações e roda o passeio do começo (o passeio destaca controles da tela, que a página cobriria). */
function replayTour(): void {
  settings.close();
  tour.start(true);
}
// "Sistema" segue o idioma do sistema a cada abertura (o idioma que vale agora aparece como texto auxiliar); os outros são o catálogo, com o nome nativo
const localeOptions = computed(() => [
  { value: 'system', label: t('lang.system'), hint: LOCALES.find((l) => l.id === locale.value)?.label },
  ...LOCALES.map((l) => ({ value: l.id, label: l.label })),
]);
/** Na estável, o link para as betas (instalam ao lado, #479): a página de releases do projeto. */
const BETAS_URL = `https://github.com/${UPDATE_REPO}/releases`;
const minuteOptions = computed(() => FETCH_MINUTES.map((n) => ({ value: String(n), label: t('settings.fetchEvery', { n }) })));
const START_LABEL: Record<StartIn, MessageKey> = { home: 'settings.start.home', last: 'settings.start.last' };
const startOptions = computed(() => START_IN.map((v) => ({ value: v, label: t(START_LABEL[v]) })));
const CONFIRM_LABEL: Record<OptionalConfirm, MessageKey> = { discard: 'settings.confirm.discard', commitOps: 'settings.confirm.commitOps' };
</script>

<template>
  <div>
    <div class="sd__field" data-setting="language">
      <span>{{ t('settings.language') }}</span>
      <ComboBox class="sd__combo" block :options="localeOptions" :model-value="localePref" :aria-label="t('settings.language')" @update:model-value="setLocalePref($event as LocalePref)" />
    </div>
    <label class="sd__chk" data-setting="auto-update">
      <input type="checkbox" data-testid="settings-auto-update" :checked="upd.enabled" @change="upd.setEnabled(($event.target as HTMLInputElement).checked)" />
      {{ t('settings.autoUpdate') }}
    </label>
    <div class="sd__field" data-setting="update-channel">
      <span>{{ t('settings.edition') }}</span>
      <span class="sd__edition">
        <GnBadge :tone="upd.edition === 'beta' ? 'warn' : 'neutral'" data-testid="settings-edition">{{ upd.edition === 'beta' ? t('settings.edition.beta') : t('settings.edition.stable') }}</GnBadge>
        <GnButton v-if="upd.edition === 'stable'" size="sm" variant="ghost" data-testid="settings-beta-link" @click="api.openExternal(BETAS_URL)">{{ t('settings.betaLink') }}</GnButton>
      </span>
      <small class="sd__hint sd__hint--field">{{ upd.edition === 'beta' ? t('settings.editionHint.beta') : t('settings.editionHint.stable') }}</small>
    </div>
    <label class="sd__chk sd__chk--gap" data-setting="auto-fetch">
      <input type="checkbox" data-testid="settings-auto-fetch" :checked="autoFetchEnabled" @change="autoFetchEnabled = ($event.target as HTMLInputElement).checked" />
      {{ t('settings.autoFetch') }}
    </label>
    <p class="sd__hint">{{ t('settings.autoFetchHint') }}</p>
    <div class="sd__field" data-setting="fetch-interval">
      <span>{{ t('settings.fetchInterval') }}</span>
      <ComboBox class="sd__combo" block :disabled="!autoFetchEnabled" :options="minuteOptions" :model-value="String(autoFetchMinutes)" :aria-label="t('settings.fetchInterval')" @update:model-value="autoFetchMinutes = Number($event)" />
    </div>
    <label class="sd__chk sd__chk--gap" data-setting="taskbar-progress">
      <input type="checkbox" data-testid="settings-taskbar" :checked="taskbarEnabled" @change="taskbarEnabled = ($event.target as HTMLInputElement).checked" />
      {{ t('settings.taskbar') }}
    </label>
    <p class="sd__hint">{{ t('settings.taskbarHint') }}</p>
    <div class="sd__field" data-setting="start-in">
      <span>{{ t('settings.startIn') }}</span>
      <GnSegmented class="sd__seg" :model-value="startIn" :options="startOptions" :aria-label="t('settings.startIn')" data-testid="settings-start-in" @update:model-value="startIn = $event as StartIn" />
      <small class="sd__hint sd__hint--field">{{ t('settings.startHint') }}</small>
    </div>
    <div class="sd__field" data-setting="confirms" role="group" :aria-label="t('settings.confirms')">
      <span>{{ t('settings.confirms') }}</span>
      <label v-for="c in OPTIONAL_CONFIRMS" :key="c" class="sd__chk">
        <input type="checkbox" :data-testid="`settings-confirm-${c}`" :checked="asksBefore(c)" @change="setAsksBefore(c, ($event.target as HTMLInputElement).checked)" />
        {{ t(CONFIRM_LABEL[c]) }}
      </label>
      <small class="sd__hint sd__hint--field">{{ t('settings.confirmsHint') }}</small>
    </div>
    <div class="sd__field" data-setting="firstRun">
      <span>{{ t('settings.firstRun') }}</span>
      <div><GnButton size="sm" data-testid="settings-first-run" @click="replayFirstRun">{{ t('settings.firstRunBtn') }}</GnButton></div>
      <small class="sd__hint sd__hint--field">{{ t('settings.firstRunHint') }}</small>
    </div>
    <div class="sd__field" data-setting="tour">
      <span>{{ t('settings.tour') }}</span>
      <div><GnButton size="sm" data-testid="settings-tour" @click="replayTour">{{ t('settings.tourBtn') }}</GnButton></div>
      <small class="sd__hint sd__hint--field">{{ t('settings.tourHint') }}</small>
    </div>
  </div>
</template>
