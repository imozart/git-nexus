<script setup lang="ts">
// Configurações > Avisos de PR e CI (#313): ligar, o que avisa, o modo silencioso, os grupos e as exceções por repositório.
// Tudo vem do store dos avisos (stores/ci-alerts.ts) e vale na hora. A exceção de um repositório é criada nos detalhes do selo de PR dele.
import { computed, onBeforeUnmount, ref } from 'vue';
import { GnButton } from '@git-nexus/ui-kit';
import { ALERT_KINDS, ALERT_SETTING, type QuietChoice } from '../../ci-alerts-core';
import { t } from '../../i18n';
import { hhmm } from '../../pr-badge-core';
import { useCiAlertsStore } from '../../stores/ci-alerts';
import { useRepositoriesStore } from '../../stores/repositories';

const alerts = useCiAlertsStore();
const repos = useRepositoriesStore();

const off = computed(() => !alerts.prefs.enabled);
const QUIET: { id: QuietChoice; label: 'settings.alerts.quiet30' | 'settings.alerts.quiet2h' | 'settings.alerts.quietTomorrow' }[] = [
  { id: '30m', label: 'settings.alerts.quiet30' },
  { id: '2h', label: 'settings.alerts.quiet2h' },
  { id: 'tomorrow', label: 'settings.alerts.quietTomorrow' },
];

// "Até amanhã" mostra a data junto da hora; o resto, só a hora
const now = ref(Date.now());
const tick = setInterval(() => (now.value = Date.now()), 30_000);
onBeforeUnmount(() => clearInterval(tick));
const quietText = computed(() => {
  const until = alerts.quietUntil;
  if (until === null || until <= now.value) return t('settings.alerts.quietOff');
  const sameDay = new Date(until).toDateString() === new Date(now.value).toDateString();
  const time = sameDay ? hhmm(until) : `${new Date(until).toLocaleDateString()} ${hhmm(until)}`;
  return t('settings.alerts.quietUntil', { time });
});

const exceptions = computed(() =>
  Object.entries(alerts.prefs.repos).map(([id, on]) => ({ id, on, name: repos.repos.find((r) => r.id === id)?.name ?? id })),
);
</script>

<template>
  <div>
    <label class="sd__chk" data-setting="alerts-on">
      <input type="checkbox" data-testid="alerts-on" :checked="alerts.prefs.enabled" @change="alerts.setEnabled(($event.target as HTMLInputElement).checked)" />
      {{ t('settings.alerts.on') }}
    </label>
    <p class="sd__hint">{{ t('settings.alerts.onHint') }}</p>

    <h4 class="sd__h">{{ t('settings.alerts.kinds') }}</h4>
    <fieldset class="sal__set" data-setting="alerts-kinds" :disabled="off" :aria-label="t('settings.alerts.kinds')">
      <label v-for="k in ALERT_KINDS" :key="k" class="sd__chk">
        <input v-model="alerts.prefs.kinds[k]" type="checkbox" :data-testid="`alerts-kind-${k}`" />
        {{ t(ALERT_SETTING[k]) }}
      </label>
      <label class="sd__chk sd__chk--gap sal__sub">
        <input v-model="alerts.prefs.passedOnlyAfterFailure" type="checkbox" data-testid="alerts-passed-after" :disabled="!alerts.prefs.kinds.ciPassed" />
        {{ t('settings.alerts.passedAfter') }}
      </label>
    </fieldset>

    <h4 class="sd__h">{{ t('settings.alerts.quiet') }}</h4>
    <div class="sd__field" data-setting="alerts-quiet">
      <div class="sal__row">
        <GnButton v-for="q in QUIET" :key="q.id" size="sm" :disabled="off" :data-testid="`alerts-quiet-${q.id}`" @click="alerts.quiet(q.id)">{{ t(q.label) }}</GnButton>
        <GnButton v-if="alerts.quietUntil !== null" size="sm" variant="ghost" data-testid="alerts-resume" @click="alerts.resume()">{{ t('settings.alerts.resume') }}</GnButton>
      </div>
      <small class="sd__hint sd__hint--field" role="status" data-testid="alerts-quiet-state">{{ quietText }}</small>
      <small class="sd__hint sd__hint--field">{{ t('settings.alerts.quietHint') }}</small>
    </div>

    <h4 class="sd__h">{{ t('settings.alerts.groups') }}</h4>
    <div class="sd__field" data-setting="alerts-groups">
      <template v-if="repos.groups.groups.length">
        <fieldset class="sal__set" :disabled="off" :aria-label="t('settings.alerts.groups')">
          <label v-for="g in repos.groups.groups" :key="g.id" class="sd__chk">
            <input type="checkbox" :data-testid="`alerts-group-${g.id}`" :checked="alerts.prefs.groups[g.id] !== false" @change="alerts.setGroup(g.id, ($event.target as HTMLInputElement).checked)" />
            {{ g.name }}
          </label>
        </fieldset>
        <small class="sd__hint sd__hint--field">{{ t('settings.alerts.groupsHint') }}</small>
      </template>
      <small v-else class="sd__hint sd__hint--field">{{ t('settings.alerts.noGroups') }}</small>
    </div>

    <h4 class="sd__h">{{ t('settings.alerts.repos') }}</h4>
    <div class="sd__field" data-setting="alerts-repos">
      <ul v-if="exceptions.length" class="sal__list" data-testid="alerts-repos">
        <li v-for="e in exceptions" :key="e.id">
          <strong>{{ e.name }}</strong>
          <span class="sal__muted">{{ e.on ? t('settings.alerts.repoOn') : t('settings.alerts.repoOff') }}</span>
          <GnButton size="sm" variant="ghost" :aria-label="t('settings.alerts.removeAria', { repo: e.name })" @click="alerts.setRepo(e.id, null)">{{ t('settings.alerts.remove') }}</GnButton>
        </li>
      </ul>
      <small v-else class="sd__hint sd__hint--field">{{ t('settings.alerts.noRepos') }}</small>
      <small class="sd__hint sd__hint--field">{{ t('settings.alerts.reposHint') }}</small>
    </div>
  </div>
</template>

<style scoped lang="scss">
.sal {
  &__set { display: grid; gap: 6px; margin: 0 0 10px; padding: 0; border: 0; min-width: 0; &:disabled { opacity: 0.55; } }
  &__sub { margin-left: 24px; }
  &__row { display: flex; flex-wrap: wrap; gap: 6px; }
  &__list { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; font-size: 13px; li { display: flex; align-items: center; gap: 8px; } }
  &__muted { color: var(--gn-muted); }
}
</style>
