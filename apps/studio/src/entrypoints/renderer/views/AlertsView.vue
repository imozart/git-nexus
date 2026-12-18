<script setup lang="ts">
// Central de avisos (#418): os avisos de PR e CI (#313) que chegaram, por dia, com os não vistos destacados, e ao lado as preferências (ligar,
// o que avisar, silenciar e os grupos), que valem na hora e ficam guardadas. Clicar num aviso abre o repositório no selo de PR e marca como
// visto o que era daquele repositório; "Marcar tudo como visto" limpa os pontos (na barra da esquerda e nas abas).
import { computed, onBeforeUnmount, ref } from 'vue';
import { GnButton, GnEmptyState, GnIcon, GnSwitch, GnTooltip } from '@git-nexus/ui-kit';
import { ALERT_ICON, ALERT_KINDS, ALERT_SETTING, ALERT_TITLE, ALERT_TONE, alertDays, alertDetail, type AlertEntry, type QuietChoice } from '../ci-alerts-core';
import { dateLocale, t, type MessageKey } from '../i18n';
import { hhmm } from '../pr-badge-core';
import { agoText } from '../sync';
import { useCiAlertsStore } from '../stores/ci-alerts';
import { useRepositoriesStore } from '../stores/repositories';
import { useSettingsStore } from '../stores/settings';

const alerts = useCiAlertsStore();
const repos = useRepositoriesStore();
const settings = useSettingsStore();

// o relógio anda: "há 3 min", o fim do silêncio e a troca de dia
const now = ref(Date.now());
const tick = setInterval(() => (now.value = Date.now()), 30_000);
onBeforeUnmount(() => clearInterval(tick));

const tr = (key: string, vars?: Record<string, string | number>) => t(key as MessageKey, vars);
const days = computed(() => alertDays(alerts.log, now.value));
const unseenN = computed(() => alerts.log.filter((e) => !e.seen).length);
const dayLabel = (d: { day: number; when: 'today' | 'yesterday' | 'date' }) =>
  d.when === 'today' ? t('alc.today') : d.when === 'yesterday' ? t('alc.yesterday') : new Date(d.day).toLocaleDateString(dateLocale.value, { weekday: 'long', day: 'numeric', month: 'long' });
const title = (e: AlertEntry) => tr(ALERT_TITLE[e.kind], { repo: e.repoName, cr: e.provider === 'gitlab' ? 'MR' : 'PR' });
const detail = (e: AlertEntry) => (e.kind === 'ciPassed' && e.afterFailure ? `${t('alc.afterFailure')} · ${alertDetail(e, tr)}` : alertDetail(e, tr));
const when = (e: AlertEntry, today: boolean) => (today ? agoText(e.at, now.value) : hhmm(e.at));
const fullDate = (e: AlertEntry) => new Date(e.at).toLocaleString(dateLocale.value);
/** O nome do aviso para o leitor de tela: o título, o detalhe, quando e se ainda não foi visto. */
const itemLabel = (e: AlertEntry, today: boolean) => [title(e), detail(e), when(e, today), e.seen ? '' : t('alc.unseen')].filter(Boolean).join(', ');

// --- preferências -------------------------------------------------------------------------------------------------------------------------------------------
const off = computed(() => !alerts.prefs.enabled);
const QUIET: Array<{ id: QuietChoice; label: MessageKey }> = [
  { id: '30m', label: 'settings.alerts.quiet30' },
  { id: '2h', label: 'settings.alerts.quiet2h' },
  { id: 'tomorrow', label: 'alc.quietTomorrow' },
];
const quietText = computed(() => {
  const until = alerts.quietUntil;
  if (until === null || until <= now.value) return '';
  const sameDay = new Date(until).toDateString() === new Date(now.value).toDateString();
  return t('settings.alerts.quietUntil', { time: sameDay ? hhmm(until) : `${new Date(until).toLocaleDateString(dateLocale.value)} ${hhmm(until)}` });
});
const groups = computed(() => repos.groups.groups);

// setas andam entre os avisos (Home e End vão às pontas)
const listEl = ref<HTMLElement | null>(null);
function onListKey(e: KeyboardEvent): void {
  if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
  const items = [...(listEl.value?.querySelectorAll<HTMLElement>('[data-testid="alc-item"]') ?? [])];
  const i = items.indexOf(document.activeElement as HTMLElement);
  if (i < 0) return;
  e.preventDefault();
  const to = e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1 : Math.min(items.length - 1, Math.max(0, i + (e.key === 'ArrowDown' ? 1 : -1)));
  items[to]!.focus();
}
</script>

<template>
  <div class="alw" data-testid="alerts-center">
    <div class="alc">
      <main class="alc__main">
        <header class="alc__head">
          <div class="alc__ht">
            <h1 class="alc__title">{{ t('alc.title') }}</h1>
            <p class="alc__intro">{{ t('alc.intro') }}</p>
          </div>
          <GnButton variant="ghost" :disabled="!unseenN" data-testid="alc-mark-all" @click="alerts.markAllSeen()"><GnIcon name="check" />{{ t('alc.markAll') }}</GnButton>
        </header>

        <p v-if="off" class="alc__off" data-testid="alc-off">
          <GnIcon name="bell" />{{ t('alc.offNote') }}
          <GnButton size="sm" tone="accent" data-testid="alc-turn-on" @click="alerts.setEnabled(true)">{{ t('alc.turnOn') }}</GnButton>
        </p>

        <GnEmptyState v-if="!days.length" icon="bell" :heading="t('alc.emptyTitle')" :text="off ? t('alc.emptyOff') : t('alc.empty')" data-testid="alc-empty">
          <GnButton size="sm" @click="settings.open('alerts')"><GnIcon name="settings" /> {{ t('alc.moreSettings') }}</GnButton>
        </GnEmptyState>
        <div v-else ref="listEl" class="alc__list" @keydown="onListKey">
          <section v-for="d in days" :key="d.day" class="alc__day" data-testid="alc-day">
            <h2 class="alc__dh">{{ dayLabel(d) }}</h2>
            <ul class="alc__items" :aria-label="dayLabel(d)">
              <li v-for="e in d.entries" :key="e.key">
                <GnButton
                  variant="ghost"
                  class="alc__item"
                  :class="{ 'alc__item--new': !e.seen }"
                  :aria-label="itemLabel(e, d.when === 'today')"
                  :data-kind="e.kind"
                  :data-seen="e.seen"
                  data-testid="alc-item"
                  @click="alerts.openEntry(e)"
                >
                  <span class="alc__ic" :class="`alc__ic--${ALERT_TONE[e.kind]}`" aria-hidden="true"><GnIcon :name="ALERT_ICON[e.kind]" /></span>
                  <span class="alc__tx">
                    <span class="alc__t">{{ title(e) }}</span>
                    <span class="alc__d">{{ detail(e) }}</span>
                  </span>
                  <span class="alc__when">{{ when(e, d.when === 'today') }}<GnTooltip :text="fullDate(e)" /></span>
                  <span class="alc__dot" :class="{ 'alc__dot--on': !e.seen }" aria-hidden="true" />
                </GnButton>
              </li>
            </ul>
          </section>
        </div>
      </main>

      <aside class="alc__side" :aria-label="t('alc.prefs')" data-testid="alc-prefs">
        <GnSwitch :model-value="alerts.prefs.enabled" data-testid="alc-on" @update:model-value="alerts.setEnabled($event)">{{ t('alc.on') }}</GnSwitch>

        <h2 class="alc__sh">{{ t('alc.kinds') }}</h2>
        <ul class="alc__prefs">
          <li v-for="k in ALERT_KINDS" :key="k">
            <GnSwitch v-model="alerts.prefs.kinds[k]" :disabled="off" :data-testid="`alc-kind-${k}`">{{ t(ALERT_SETTING[k]) }}</GnSwitch>
            <GnSwitch v-if="k === 'ciPassed'" v-model="alerts.prefs.passedOnlyAfterFailure" class="alc__sub" :disabled="off || !alerts.prefs.kinds.ciPassed" data-testid="alc-passed-after">{{ t('alc.passedAfter') }}</GnSwitch>
          </li>
        </ul>

        <h2 class="alc__sh">{{ t('alc.quiet') }}</h2>
        <div class="alc__quiet">
          <GnButton v-for="q in QUIET" :key="q.id" size="sm" :disabled="off" :data-testid="`alc-quiet-${q.id}`" @click="alerts.quiet(q.id)">{{ t(q.label) }}</GnButton>
        </div>
        <p v-if="quietText" class="alc__qs" role="status" data-testid="alc-quiet-state">
          <GnIcon name="bell" />{{ quietText }}
          <GnButton size="sm" variant="ghost" data-testid="alc-resume" @click="alerts.resume()">{{ t('settings.alerts.resume') }}</GnButton>
        </p>
        <p class="alc__hint">{{ t('alc.quietHint') }}</p>

        <h2 class="alc__sh">{{ t('alc.groups') }}</h2>
        <ul v-if="groups.length" class="alc__prefs">
          <li v-for="g in groups" :key="g.id">
            <GnSwitch :model-value="alerts.prefs.groups[g.id] !== false" :disabled="off" :data-testid="`alc-group-${g.id}`" @update:model-value="alerts.setGroup(g.id, $event)"><GnIcon name="folder" class="alc__gi" />{{ g.name }}</GnSwitch>
          </li>
        </ul>
        <p v-else class="alc__hint">{{ t('settings.alerts.noGroups') }}</p>

        <GnButton variant="ghost" size="sm" class="alc__more" data-testid="alc-settings" @click="settings.open('alerts')"><GnIcon name="settings" />{{ t('alc.moreSettings') }}<GnTooltip :text="t('alc.moreSettingsTip')" /></GnButton>
      </aside>
    </div>
  </div>
</template>

<style scoped lang="scss">
.alw { height: 100%; min-height: 0; container-type: inline-size; }
.alc {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 340px;
  gap: var(--gn-space-4);
  height: 100%;
  min-height: 0;
  padding: var(--gn-space-4) var(--gn-space-4) var(--gn-space-4) var(--gn-space-5);
  overflow: auto;

  &__main { min-width: 0; display: flex; flex-direction: column; gap: var(--gn-space-3); }
  &__head { display: flex; align-items: flex-start; gap: var(--gn-space-3); }
  &__ht { flex: 1; min-width: 0; }
  &__title { margin: 0; font-size: var(--gn-fs-title); font-weight: var(--gn-fw-title); }
  &__intro { margin: 4px 0 0; color: var(--gn-text-2); font-size: var(--gn-fs-detail); line-height: 1.6; }
  &__off { display: flex; align-items: center; gap: var(--gn-space-2); margin: 0; padding: 8px 12px; border-radius: var(--gn-radius); background: var(--gn-surface-2); color: var(--gn-text-2); font-size: var(--gn-fs-detail); }
  &__empty { margin: var(--gn-space-4) 0; color: var(--gn-muted); }

  &__list { display: grid; gap: var(--gn-space-4); }
  &__day { display: grid; gap: 6px; }
  &__dh { margin: 0; font-size: var(--gn-fs-detail); font-weight: var(--gn-fw-label); color: var(--gn-muted); text-transform: uppercase; letter-spacing: 0.06em; }
  &__items { display: grid; gap: 6px; margin: 0; padding: 0; list-style: none; }
  &__item.gn-btn {
    width: 100%; min-height: 0; justify-content: flex-start; gap: var(--gn-space-3); padding: 12px 14px; text-align: left; white-space: normal;
    border: 1px solid var(--gn-border); border-radius: var(--gn-radius-lg); background: var(--gn-surface); color: var(--gn-text-2);
    &:hover:not(:disabled) { border-color: color-mix(in srgb, var(--gn-text-2) 35%, var(--gn-border)); background: var(--gn-surface); }
  }
  &__item--new.gn-btn { background: color-mix(in srgb, var(--gn-accent) 6%, var(--gn-surface)); }
  &__item--new &__t { color: var(--gn-text); }
  &__ic { flex: none; display: grid; place-items: center; width: 30px; height: 30px; border-radius: var(--gn-radius); --gn-icon-size: 16px; }
  &__ic--danger { color: var(--gn-t-red); background: color-mix(in srgb, var(--gn-danger) 14%, transparent); }
  &__ic--success { color: var(--gn-t-green); background: color-mix(in srgb, var(--gn-success) 14%, transparent); }
  &__ic--accent { color: var(--gn-t-accent); background: color-mix(in srgb, var(--gn-accent) 14%, transparent); }
  &__tx { flex: 1; min-width: 0; display: grid; gap: 2px; }
  &__t { font-weight: var(--gn-fw-section); color: var(--gn-text); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  &__d { font-size: var(--gn-fs-detail); color: var(--gn-text-2); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  &__when { flex: none; font-size: var(--gn-fs-detail); color: var(--gn-muted); }
  &__dot { flex: none; width: 7px; height: 7px; border-radius: 50%; }
  &__dot--on { background: var(--gn-accent); }

  &__side {
    align-self: start; display: grid; gap: var(--gn-space-2); padding: var(--gn-space-4); border: 1px solid var(--gn-border); border-radius: var(--gn-radius-lg); background: var(--gn-surface);
  }
  &__sh { margin: var(--gn-space-2) 0 0; font-size: var(--gn-fs-body); font-weight: var(--gn-fw-section); color: var(--gn-text); }
  &__prefs { display: grid; margin: 0; padding: 0; list-style: none; li { display: grid; gap: 6px; padding: 6px 0; border-top: 1px solid var(--gn-divider); } }
  &__sub { margin-left: var(--gn-space-5); font-size: var(--gn-fs-detail); }
  &__gi { margin-right: 6px; color: var(--gn-text-2); }
  &__quiet { display: flex; flex-wrap: wrap; gap: 6px; }
  &__qs { display: flex; align-items: center; gap: 6px; margin: 0; font-size: var(--gn-fs-detail); color: var(--gn-t-amber); }
  &__hint { margin: 0; font-size: var(--gn-fs-detail); color: var(--gn-muted); line-height: 1.5; }
  &__more.gn-btn { justify-self: start; margin-top: var(--gn-space-2); }
}
@container (max-width: 860px) {
  .alc { grid-template-columns: minmax(0, 1fr); }
}
</style>
