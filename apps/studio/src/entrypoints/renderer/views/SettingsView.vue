<script setup lang="ts">
// Configurações (#420): uma página numa aba fixa (antes, uma janela por cima). À esquerda, a busca ("assinar", "e-mail", "tema escuro" levam ao campo
// certo, em pt-BR e en) e o menu das seções, com ícone; à direita, a seção, com cada opção numa linha: o título e a explicação à esquerda e o controle à
// direita. `settings.open('git', 'git-sign')` abre direto na seção e no campo, que é como o resto do app aponta para cá. Os campos leem e escrevem nos
// MESMOS estados dos controles de antes: nada é duplicado. A mudança vale na hora e fica guardada; não há "Salvar". O menu é um `tablist` vertical
// (setas, Home e End; só a seção ativa entra na ordem do Tab). Esc, fora de um campo que use o Esc, volta à tela de onde a pessoa veio.
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { GnButton, GnIcon, type GnIconName } from '@git-nexus/ui-kit';
import { resetFonts } from '../font';
import { t } from '../i18n';
import { SETTINGS_SECTIONS, searchSettings, type SettingMeta, type SettingsSection } from '../settings-core';
import { useSettingsStore } from '../stores/settings';
import SettingsAdvanced from '../components/settings/SettingsAdvanced.vue';
import SettingsAlerts from '../components/settings/SettingsAlerts.vue';
import SettingsAccounts from '../components/settings/SettingsAccounts.vue';
import SettingsAppearance from '../components/settings/SettingsAppearance.vue';
import SettingsConflicts from '../components/settings/SettingsConflicts.vue';
import SettingsGeneral from '../components/settings/SettingsGeneral.vue';
import SettingsGit from '../components/settings/SettingsGit.vue';
import SettingsNetwork from '../components/settings/SettingsNetwork.vue';
import SettingsSearch from '../components/settings/SettingsSearch.vue';
import SettingsShortcuts from '../components/settings/SettingsShortcuts.vue';
import SettingsTools from '../components/settings/SettingsTools.vue';

const settings = useSettingsStore();
const section = ref<SettingsSection>('general');
const query = ref('');
const panel = ref<HTMLElement>();
const root = ref<HTMLElement>();

const SECTION_ICON: Record<SettingsSection, GnIconName> = {
  general: 'settings',
  appearance: 'eye',
  git: 'git-branch',
  accounts: 'cloud',
  network: 'world',
  conflicts: 'git-merge',
  search: 'search',
  tools: 'external',
  alerts: 'bell',
  shortcuts: 'key',
  advanced: 'adjustments',
};

const sectionLabel = (s: SettingsSection): string => (s === 'general' || s === 'appearance' ? t(`settings.${s}`) : t(`settings.sec.${s}`));
const results = computed(() => searchSettings(query.value, (m) => t(m.label), sectionLabel));

/** Vai à seção e, se houver, ao campo (foco no primeiro controle dele). */
async function go(sec: SettingsSection, field?: string): Promise<void> {
  query.value = '';
  section.value = sec;
  await nextTick();
  if (!field) return;
  const box = panel.value?.querySelector<HTMLElement>(`[data-setting="${field}"]`);
  box?.scrollIntoView?.({ block: 'nearest' });
  box?.querySelector<HTMLElement>('input, select, button, [tabindex="0"]')?.focus();
}

// cada pedido de abertura (engrenagem, Ctrl+, paleta, "abrir direto no campo") vale uma vez; sem seção pedida, fica onde estava
watch(
  () => [settings.isOpen, settings.target?.n] as const,
  ([shown]) => {
    if (!shown) return;
    const target = settings.target;
    settings.target = null;
    if (target) void go(target.section, target.field);
    void nextTick(() => {
      if (!target?.field) root.value?.querySelector<HTMLElement>('[role="tab"][tabindex="0"]')?.focus();
    });
  },
  { immediate: true },
);

function onNavKey(e: KeyboardEvent, i: number): void {
  const n = SETTINGS_SECTIONS.length;
  const to = e.key === 'ArrowDown' ? (i + 1) % n : e.key === 'ArrowUp' ? (i - 1 + n) % n : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : -1;
  if (to < 0) return;
  e.preventDefault();
  section.value = SETTINGS_SECTIONS[to]!;
  ((e.currentTarget as HTMLElement).parentElement?.children[to] as HTMLElement | undefined)?.focus();
}

/** Esc na busca limpa o texto primeiro; Enter vai ao primeiro resultado. */
function onSearchKey(e: KeyboardEvent): void {
  if (e.key === 'Escape' && query.value) {
    e.preventDefault();
    e.stopPropagation();
    query.value = '';
  } else if (e.key === 'Enter' && results.value[0]) {
    e.preventDefault();
    void go(results.value[0].section, results.value[0].id);
  }
}

/**
 * Esc com a página na frente (o foco num controle dela ou em lugar nenhum) volta à tela anterior. Quem usa o Esc antes fica com ele: a paleta e os
 * diálogos por cima, um combobox aberto, o campo de atalho gravando e a busca com texto.
 */
function onEsc(e: KeyboardEvent): void {
  if (e.key !== 'Escape' || e.defaultPrevented || !settings.isOpen) return;
  const el = e.target as HTMLElement | null;
  if (el?.closest?.('[data-dialog-esc="own"], [aria-expanded="true"], [role="menu"]')) return;
  if (document.querySelector('[role="dialog"][aria-modal="true"], [role="alertdialog"]')) return;
  e.preventDefault();
  settings.close();
}
onMounted(() => window.addEventListener('keydown', onEsc));
onBeforeUnmount(() => window.removeEventListener('keydown', onEsc));
const openResult = (m: SettingMeta): Promise<void> => go(m.section, m.id);
</script>

<template>
  <div ref="root" class="sd sd--page" data-testid="settings-page">
    <aside class="sd__side">
      <h1 id="settings-title" class="sd__sr">{{ t('settings.title') }}</h1>
      <label class="sd__searchbox">
        <GnIcon name="search" class="sd__lens" />
        <input v-model="query" class="sd__search" type="text" :placeholder="t('settings.search')" :aria-label="t('settings.search')" data-testid="settings-search" :data-dialog-esc="query ? 'own' : undefined" @keydown="onSearchKey" />
      </label>
      <div class="sd__nav" role="tablist" aria-orientation="vertical" :aria-label="t('settings.nav')" data-testid="settings-nav">
        <GnButton
          v-for="(s, i) in SETTINGS_SECTIONS"
          :key="s"
          size="sm"
          variant="ghost"
          role="tab"
          class="sd__tab"
          :class="{ 'sd__tab--on': s === section && !query }"
          :aria-selected="s === section"
          aria-controls="sd-panel"
          :tabindex="s === section ? 0 : -1"
          :data-section="s"
          @click="go(s)"
          @keydown="onNavKey($event, i)"
        >
          <GnIcon :name="SECTION_ICON[s]" class="sd__ticon" />{{ sectionLabel(s) }}
        </GnButton>
      </div>
    </aside>

    <section id="sd-panel" ref="panel" class="sd__body" role="tabpanel" :aria-labelledby="query ? undefined : 'sd-sec-title'" :aria-label="query ? t('settings.searchResults') : undefined">
      <div class="sd__inner">
        <header class="sd__head">
          <div>
            <h2 id="sd-sec-title" class="sd__title">{{ query.trim() ? t('settings.searchResults') : sectionLabel(section) }}</h2>
            <p class="sd__sub">{{ t('settings.pageHint') }}</p>
          </div>
          <GnButton v-if="section === 'appearance' && !query" size="sm" data-testid="settings-reset" @click="resetFonts()">{{ t('settings.reset') }}</GnButton>
        </header>
        <template v-if="query.trim()">
          <ul v-if="results.length" class="sd__results sd__card" data-testid="settings-results">
            <li v-for="m in results" :key="m.id">
              <GnButton variant="ghost" class="sd__result" :data-result="m.id" @click="openResult(m)">
                <span class="sd__resultsec">{{ sectionLabel(m.section) }} ›</span> {{ t(m.label) }}
              </GnButton>
            </li>
          </ul>
          <p v-else class="muted" role="status">{{ t('settings.searchEmpty', { q: query }) }}</p>
        </template>
        <div v-else class="sd__card" :data-section-body="section">
          <SettingsGeneral v-if="section === 'general'" />
          <SettingsAppearance v-else-if="section === 'appearance'" />
          <SettingsGit v-else-if="section === 'git'" />
          <SettingsAccounts v-else-if="section === 'accounts'" />
          <SettingsNetwork v-else-if="section === 'network'" />
          <SettingsConflicts v-else-if="section === 'conflicts'" />
          <SettingsSearch v-else-if="section === 'search'" />
          <SettingsTools v-else-if="section === 'tools'" />
          <SettingsAlerts v-else-if="section === 'alerts'" />
          <SettingsShortcuts v-else-if="section === 'shortcuts'" />
          <SettingsAdvanced v-else />
        </div>
      </div>
    </section>
  </div>
</template>

<!--
  Sem `scoped`: as seções (components/settings/*) usam as mesmas classes `.sd__*`. Na página, cada campo vira uma linha do cartão: o título e a
  explicação na coluna da esquerda, o controle à direita; as caixas de marcar ficam com cara de chave (continuam checkbox para o leitor de tela).
-->
<style lang="scss">
.sd {
  &--page { display: grid; grid-template-columns: 250px minmax(0, 1fr); height: 100%; min-height: 0; }
  &__sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
  &__side { display: flex; flex-direction: column; gap: 10px; padding: 12px 10px; border-right: 1px solid var(--gn-border); overflow: auto; }
  &__searchbox {
    display: flex; align-items: center; gap: 8px; padding: 0 10px;
    border: 1px solid var(--gn-border); border-radius: var(--gn-radius); background: var(--gn-bg);
    &:focus-within { outline: 2px solid var(--gn-accent); outline-offset: 1px; }
  }
  &__lens { color: var(--gn-muted); flex: none; }
  &__search { flex: 1; min-width: 0; border: none; background: transparent; padding: 7px 0; font: inherit; color: var(--gn-text); &:focus, &:focus-visible { outline: none; box-shadow: none; } }
  &__nav { display: flex; flex-direction: column; gap: 2px; }
  // .gn-btn junto: ganha do estilo do botão sem !important
  .sd__tab.gn-btn {
    justify-content: flex-start; gap: 10px; text-align: left; font: inherit; font-size: 12.5px; padding: 7px 10px;
    color: var(--gn-text); border: 1px solid transparent; border-radius: var(--gn-radius);
    &:hover { background: var(--gn-surface-2); }
    &:focus-visible { outline: 2px solid var(--gn-accent); outline-offset: -2px; }
  }
  &__ticon { color: var(--gn-muted); flex: none; }
  .sd__tab--on.gn-btn { font-weight: 600; background: color-mix(in srgb, var(--gn-accent) 16%, transparent); .sd__ticon { color: var(--gn-t-accent); } }
  &__body { min-height: 0; overflow: auto; }
  &__inner { max-width: 980px; padding: 22px 32px 40px; }
  &__head { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; margin-bottom: 16px; }
  &__title { margin: 0; font-size: 17px; }
  &__sub { margin: 4px 0 0; font-size: 12px; color: var(--gn-muted); }
  &__card { border: 1px solid var(--gn-border); border-radius: var(--gn-radius-lg); background: var(--gn-surface); padding: 4px 18px; }

  // ---- uma opção por linha --------------------------------------------------------------------------------------------------------------------
  &__h { margin: 18px -18px 0; padding: 10px 18px 6px; font-size: 11px; font-weight: 600; letter-spacing: 0.06em; text-transform: uppercase; color: var(--gn-muted); border-top: 1px solid var(--gn-border); &:first-child { margin-top: 0; border-top: none; } }
  &__field {
    display: grid; grid-template-columns: minmax(0, 1fr) auto; column-gap: 24px; row-gap: 3px; align-items: center;
    padding: 12px 0; border-bottom: 1px solid var(--gn-border);
    > span:first-child, > label:first-child { grid-column: 1; font-weight: 600; color: var(--gn-text); font-size: 12.5px; }
    > .sd__hint--field, > small.sd__hint { grid-column: 1; margin: 0; }
    > :not(span:first-child):not(label:first-child):not(.sd__hint--field):not(small.sd__hint) { grid-column: 2; justify-self: end; }
    &--gap { margin-top: 0; }
  }
  // bloco com a chave à direita (e não flex): o rótulo pode ter mais de um trecho (um texto e um aviso em cinza) e continua um parágrafo só
  &__chk {
    display: block; position: relative; padding: 12px 56px 12px 0; border-bottom: 1px solid var(--gn-border); cursor: pointer; font-weight: 600; font-size: 12.5px;
    &--gap { margin-top: 0; }
    &:has(+ p.sd__hint) { border-bottom: none; padding-bottom: 3px; }
  }
  &__field > .sd__chk { border-bottom: none; padding: 4px 56px 4px 0; font-weight: 400; }
  &__chk + p.sd__hint { margin: 0; padding: 0 60px 12px 0; border-bottom: 1px solid var(--gn-border); }
  &__hint { margin: 4px 0 10px; font-size: 12px; color: var(--gn-muted); }
  // a chave: o checkbox com cara de interruptor
  &__chk > input[type='checkbox'] {
    appearance: none; position: absolute; right: 0; top: 50%; transform: translateY(-50%);
    width: 30px; height: 17px; margin: 0; border-radius: 999px; cursor: pointer;
    background: var(--gn-surface-2); border: 1px solid var(--gn-border);
    transition: background var(--gn-enter) ease-out;
    &::before { content: ''; position: absolute; top: 2px; left: 2px; width: 11px; height: 11px; border-radius: 50%; background: var(--gn-muted); transition: transform var(--gn-enter) ease-out; }
    &:checked { background: var(--gn-accent); border-color: var(--gn-accent); &::before { transform: translateX(13px); background: var(--gn-on-accent); } }
    &:focus-visible { outline: 2px solid var(--gn-accent); outline-offset: 2px; }
    &:disabled { opacity: 0.5; cursor: not-allowed; }
  }
  &__card > div > :last-child, &__card > div > :last-child.sd__chk { border-bottom: none; }

  &__input { width: 100%; max-width: 360px; padding: 5px 8px; font: inherit; color: var(--gn-text); background: var(--gn-bg); border: 1px solid var(--gn-border); border-radius: var(--gn-radius); &:focus-visible { outline: 2px solid var(--gn-accent); outline-offset: 1px; } }
  &__combo { width: 260px; max-width: 100%; &--wide { width: 420px; } }
  &__seg { justify-self: end; }
  &__hint--field { margin: 2px 0 0; }
  &__edition { display: flex; align-items: center; gap: 8px; }
  &__muted { color: var(--gn-muted); font-weight: normal; }
  &__status { min-height: 1.2em; margin: 8px 0 0; font-size: 12px; &--ok { color: var(--gn-success); } &--err { color: var(--gn-danger); } }
  &__results { list-style: none; margin: 0; padding: 4px 6px; }
  .sd__result.gn-btn { width: 100%; justify-content: flex-start; text-align: left; padding: 9px 8px; }
  &__resultsec { color: var(--gn-muted); margin-right: 4px; }
  &__preview { background: var(--gn-bg); border: 1px solid var(--gn-border); border-radius: var(--gn-radius); padding: 10px 12px; }
  &__code { margin: 0 0 8px; overflow-x: auto; white-space: pre; }
  &__ui { margin: 0; }
}
// A lista do combobox está no <body> (Teleport): o nome ocupa o espaço que sobra, empurrando a marca de seleção para a direita.
.cbx__opt .sd__langname { flex: 1; white-space: nowrap; }
</style>
