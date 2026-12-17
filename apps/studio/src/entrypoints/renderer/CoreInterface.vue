<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { encodingLabel, type EncodingChoice } from '@git-nexus/git-core/pure';
import { GnButton, GnIcon, GnTabs, GnTooltip, type GnTab } from '@git-nexus/ui-kit';
import { t } from './i18n';
import EncodingMenu from './components/EncodingMenu.vue';
import LanguagePicker from './components/LanguagePicker.vue';
import ThemePicker from './components/ThemePicker.vue';
import { ALERT_TAB, ALERT_TONE } from './ci-alerts-core';
import { useAppErrorsStore } from './stores/app-errors';
import { useCiAlertsStore } from './stores/ci-alerts';
import { useFileEncodingStore } from './stores/file-encoding';
import { useCommandsStore, shortcutLabel } from './stores/commands';
import { useUpdateStore } from './stores/update';
import { useTeamsStore } from './stores/teams';
import { useRepositoriesStore } from './stores/repositories';
import { HOME_TAB, useWorkspaceStore } from './stores/workspace';
import ConnectionInterface from './views/ConnectionInterface.vue';
import TeamsView from './views/TeamsView.vue';
import PrInboxView from './views/PrInboxView.vue';
import AlertsView from './views/AlertsView.vue';
import SearchView from './views/SearchView.vue';
import SettingsView from './views/SettingsView.vue';
import RepoViewSwitch from './components/RepoViewSwitch.vue';
import AppNav from './components/AppNav.vue';
import FrameMenus from './components/FrameMenus.vue';
import StatusBar from './components/StatusBar.vue';
import TeamPicker from './components/TeamPicker.vue';
import RepoOperationBar from './components/RepoOperationBar.vue';
import RepoSidebar from './components/RepoSidebar.vue';
import TipNote from './components/TipNote.vue';
import RepoView from './views/RepoView.vue';
import GraphView from './views/GraphView.vue';
import MergeView from './views/MergeView.vue';
import ToolsView from './views/ToolsView.vue';

const ws = useWorkspaceStore();
const cmds = useCommandsStore();
const upd = useUpdateStore();
const fileEnc = useFileEncodingStore();
const appErrors = useAppErrorsStore();
const alerts = useCiAlertsStore();
const teams = useTeamsStore();
const repoList = useRepositoriesStore();
// times (#409): carregam com o app; o arquivo de cada time é relido quando a janela volta ao foco (no máximo a cada minuto)
const onFocus = (): void => teams.refreshSoon();
onMounted(() => {
  void teams.load().then(() => teams.refresh(true));
  window.addEventListener('focus', onFocus);
});
onBeforeUnmount(() => window.removeEventListener('focus', onFocus));
// repositório novo no catálogo (clonado do time, por exemplo): ele pode ser de um time e entrar na tela inicial do time
watch(
  () => repoList.repos.map((r) => r.id).join(),
  () => void (teams.state.teams.length && teams.load()),
);

const mb = (bytes: number) => (bytes / 1048576).toFixed(1);

const LABEL = computed(() => ({ repo: t('tab.staging'), graph: t('tab.graph'), merge: t('tab.merge'), tools: t('tab.tools') }));

// --- rodapé: codificação do arquivo aberto no diff da aba ativa (clicar abre a lista para escolher outra) ---
const openFile = computed(() => (ws.active?.kind === 'repo' && ws.active.view === 'repo' && ws.active.repo ? fileEnc.open[ws.active.repo.id] ?? null : null));
const isAuto = computed(() => !openFile.value || fileEnc.choiceFor(openFile.value.repoPath, openFile.value.path) === 'auto');
const encTip = computed(() => {
  const f = openFile.value;
  if (!f) return '';
  if (f.invalid) return t('enc.invalid', { name: encodingLabel(f.encoding) });
  return isAuto.value
    ? t('enc.tipAuto', { name: encodingLabel(f.encoding) })
    : t('enc.tipChosen', { name: encodingLabel(f.encoding), detected: encodingLabel(f.detected) });
});
const encOpen = ref<{ left: number; top: number } | null>(null);
function toggleEnc(ev: MouseEvent): void {
  if (encOpen.value) return void (encOpen.value = null);
  const r = (ev.currentTarget as HTMLElement).getBoundingClientRect();
  encOpen.value = { left: r.left, top: r.top };
}
function pickEnc(choice: EncodingChoice): void {
  const f = openFile.value;
  encOpen.value = null;
  if (f) fileEnc.choose(f.repoPath, f.path, choice); // a tela do repositório relê o arquivo sozinha
}
watch(openFile, (f) => f || (encOpen.value = null)); // trocou de aba ou fechou o arquivo: a lista fecha

/** " · Conflitos 2" no título da aba (fora da visão de conflitos, onde o seletor já mostra a contagem). */
const conflictBadge = (tab: { repo?: { id: string }; view?: string }): string => {
  const n = ws.ops[tab.repo?.id ?? '']?.conflicts ?? 0;
  return n > 0 && tab.view !== 'merge' ? ` · ${t('ops.tabBadge', { n })}` : '';
};

/** O ponto de aviso de PR e CI ainda não visto (#313): a cor e o que ele diz em palavras. */
const alertDot = (repoId: string): Pick<GnTab, 'dot' | 'dotLabel'> => {
  const k = alerts.tabAlert(repoId);
  return k ? { dot: ALERT_TONE[k], dotLabel: t('alert.tabAria', { what: t(ALERT_TAB[k]) }) } : {};
};

/** Só as abas de repositório: a tela inicial é o item "Repositórios" da barra da esquerda (#408). */
const tabs = computed<GnTab[]>(() =>
  ws.tabs
    .filter((tab) => tab.kind === 'repo')
    .map((tab) => ({ id: tab.id, title: tab.repo?.name ?? '?', subtitle: LABEL.value[tab.view ?? 'repo'] + conflictBadge(tab), closable: true, ...alertDot(tab.repo?.id ?? '') })),
);
</script>

<template>
  <div class="core">
    <div class="core__top">
      <span class="core__logo" aria-hidden="true"><GnIcon name="git-branch" /></span>
      <TeamPicker />
      <span class="core__sep" aria-hidden="true" />
      <GnTabs v-if="tabs.length" class="core__tabs" :tabs="tabs" :model-value="ws.activeId" @update:model-value="ws.activeId = $event" @close="ws.close" />
      <span v-else class="core__tabs" />
      <ThemePicker />
      <LanguagePicker />
      <GnButton class="core__cmd" data-tour="palette" data-testid="palette-open" @click="cmds.open()">
        <GnIcon name="search" /> <span class="core__cmdtext">{{ t('core.goto') }}</span> <kbd>{{ shortcutLabel('Mod+K') }}</kbd>
        <GnTooltip :text="t('core.gotoTitle')" />
      </GnButton>
    </div>
    <div v-if="upd.visible && upd.info" class="upd" role="status">
      <span class="upd__msg">
        <GnIcon name="upgrade" /> <strong>{{ t('update.available', { version: upd.info.latest ?? '' }) }}</strong> <span class="upd__cur">{{ t('update.using', { current: upd.info.current }) }}</span>
      </span>
      <template v-if="upd.canInstall && upd.phase === 'idle'">
        <!-- ação principal da faixa (azul sólido); depois de uma falha vira "Tentar de novo", em âmbar (estado de atenção) -->
        <GnButton size="sm" :variant="upd.failed ? undefined : 'primary'" :tone="upd.failed ? 'warn' : undefined" @click="upd.downloadAndVerify()">
          {{ upd.failed ? t('update.retry') : t('update.install') }}
          <GnTooltip :text="t('update.installTitle')" />
        </GnButton>
        <!-- a página da release só aparece como saída quando a atualização dentro do app falhou -->
        <GnButton v-if="upd.failed" size="sm" @click="upd.download()">{{ t('update.manual') }}<GnTooltip :text="upd.info.assetName ?? t('update.openPage')" /></GnButton>
      </template>
      <span v-else-if="upd.phase === 'downloading' && upd.preparing" class="upd__prog" role="progressbar" :aria-label="t('update.preparing')">
        {{ t('update.preparing') }}
        <span class="upd__bar upd__bar--busy"><span class="upd__fill" /></span>
      </span>
      <span v-else-if="upd.phase === 'downloading'" class="upd__prog" role="progressbar" :aria-valuenow="upd.percent" aria-valuemin="0" aria-valuemax="100">
        {{ upd.percent > 0 ? t('update.downloadingPct', { pct: upd.percent }) : t('update.downloading') }}
        <span class="upd__bar"><span class="upd__fill" :style="{ width: (upd.percent || 5) + '%' }" /></span>
        <span v-if="upd.progress.total > 0" class="upd__cur">{{ t('update.size', { done: mb(upd.progress.done), total: mb(upd.progress.total) }) }}</span>
      </span>
      <template v-else-if="upd.phase === 'ready' || upd.phase === 'installing'">
        <span class="upd__ok"><GnIcon name="check" /> {{ t('update.ready', { version: upd.info.latest ?? '' }) }}</span>
        <!-- conclui a atualização (confirmação da pessoa): verde, como os outros "concluir" -->
        <GnButton size="sm" variant="primary" tone="success" :disabled="upd.phase === 'installing'" @click="upd.installAndRestart()">
          {{ upd.phase === 'installing' ? t('update.installing') : t('update.restart') }}
          <GnTooltip :text="t('update.restartTitle')" />
        </GnButton>
        <GnButton v-if="upd.failed" size="sm" @click="upd.download()">{{ t('update.manual') }}<GnTooltip :text="upd.info.assetName ?? t('update.openPage')" /></GnButton>
      </template>
      <GnButton v-else size="sm" variant="primary" @click="upd.download()">
        {{ upd.info.assetName ? t('update.download') : t('update.downloadPage') }}
        <GnTooltip :text="upd.info.assetName ?? t('update.openPage')" />
      </GnButton>
      <span v-if="upd.flash" class="upd__err">{{ upd.flash }}</span>
      <GnButton size="sm" tone="accent" @click="upd.openNotes()">{{ t('update.notes') }}</GnButton>
      <span class="upd__sp" />
      <GnButton size="sm" variant="ghost" @click="upd.later()">{{ t('update.later') }}<GnTooltip :text="t('update.laterTitle')" /></GnButton>
      <GnButton size="sm" variant="ghost" @click="upd.skip()">{{ t('update.skip') }}<GnTooltip :text="t('update.skipTitle')" /></GnButton>
    </div>
    <div v-else-if="upd.flash" class="upd upd--info" role="status">{{ upd.flash }}</div>
    <div v-if="appErrors.shown && appErrors.logFile" class="upd upd--error" role="alert" data-testid="app-error">
      <span class="upd__msg">{{ t('err.unexpected', { file: appErrors.logFile }) }}</span>
      <span class="upd__sp" />
      <GnButton size="sm" variant="ghost" data-testid="app-error-close" @click="appErrors.dismiss()">{{ t('err.dismiss') }}</GnButton>
    </div>
    <span class="core__live" role="status" aria-live="polite" data-testid="alert-live">{{ alerts.announce }}</span>
    <div class="core__body">
    <AppNav />
    <div class="core__panes">
      <!-- v-show: mantém o estado (editor, seleção, rascunho do commit) ao alternar entre abas -->
      <section v-for="t in ws.tabs" v-show="t.id === ws.activeId" :key="t.id" class="core__pane">
        <ConnectionInterface v-if="t.id === HOME_TAB" />
        <TeamsView v-else-if="t.kind === 'teams'" />
        <PrInboxView v-else-if="t.kind === 'prs'" />
        <AlertsView v-else-if="t.kind === 'alerts'" />
        <SearchView v-else-if="t.kind === 'search'" />
        <SettingsView v-else-if="t.kind === 'settings'" />
        <!-- uma aba por repositório: o seletor troca a visão e cada visão só monta na primeira visita (depois guarda o estado) -->
        <div v-else-if="t.repo" class="core__repo">
          <!-- o cabeçalho do repositório (#411): comum às visões, acima delas. Quem o desenha é a RepoView (dona do estado da branch), por Teleport -->
          <div class="core__rhead" :data-rvh="t.repo.id" />
          <RepoViewSwitch :repo="t.repo" :view="t.view ?? 'repo'" :conflicts="ws.ops[t.repo.id]?.conflicts ?? 0" :with-conflicts="ws.hasConflictView(t.repo.id)" @select="ws.open($event, t.repo)" />
          <RepoOperationBar :repo="t.repo" :view="t.view ?? 'repo'" />
          <TipNote :repo="t.repo" />
          <!-- sem mode="out-in": as duas visões se cruzam, o grafo não espera a outra sair. v-show: rolagem e estado continuam; a primeira visão da aba não anima -->
          <div class="core__body">
          <!-- branches, tags, stashes e worktrees sempre à vista, ao lado de todas as visões (#411) -->
          <!-- fora da tela de conflitos: resolver pede a largura toda (a visão de três colunas) -->
          <RepoSidebar v-show="t.view !== 'merge'" :repo="t.repo" />
          <div class="core__views">
            <!-- a visão de alterações monta sempre: o cabeçalho comum (#411) mora nela -->
            <Transition name="gn-view" :appear="(t.visited?.length ?? 0) > 1 && !!t.visited?.includes('repo')">
              <div v-show="t.view === 'repo'" :id="`rvp-${t.repo.id}-repo`" class="core__view" role="tabpanel" :aria-labelledby="`rvt-${t.repo.id}-repo`"><RepoView :repo="t.repo" /></div>
            </Transition>
            <Transition v-if="t.visited?.includes('graph')" name="gn-view" :appear="(t.visited?.length ?? 0) > 1">
              <div v-show="t.view === 'graph'" :id="`rvp-${t.repo.id}-graph`" class="core__view" role="tabpanel" :aria-labelledby="`rvt-${t.repo.id}-graph`"><GraphView :repo="t.repo" /></div>
            </Transition>
            <Transition v-if="t.visited?.includes('tools')" name="gn-view" :appear="(t.visited?.length ?? 0) > 1">
              <div v-show="t.view === 'tools'" :id="`rvp-${t.repo.id}-tools`" class="core__view" role="tabpanel" :aria-labelledby="`rvt-${t.repo.id}-tools`"><ToolsView :repo="t.repo" /></div>
            </Transition>
            <Transition v-if="t.visited?.includes('merge')" name="gn-view" :appear="(t.visited?.length ?? 0) > 1">
              <div v-show="t.view === 'merge'" :id="`rvp-${t.repo.id}-merge`" class="core__view" role="tabpanel" :aria-labelledby="`rvt-${t.repo.id}-merge`"><MergeView :repo="t.repo" /></div>
            </Transition>
          </div>
          </div>
        </div>
      </section>
    </div>
    </div>
    <StatusBar class="core__foot">
      <template v-if="openFile">
        <span class="core__file">{{ openFile.path }}<GnTooltip :text="openFile.path" /></span>
        <span v-if="openFile.invalid" class="core__encwarn" role="alert" data-testid="encoding-warning">{{ t('enc.invalidShort') }}</span>
        <GnButton size="sm" variant="ghost" :tone="openFile.invalid ? 'warn' : 'neutral'" :aria-label="encTip" aria-haspopup="dialog" :aria-expanded="encOpen !== null" data-testid="encoding-btn" @click="toggleEnc">{{ encodingLabel(openFile.encoding) }}<GnTooltip :text="encTip" /></GnButton>
      </template>
    </StatusBar>
    <FrameMenus />
    <EncodingMenu v-if="encOpen && openFile" :anchor="encOpen" :current="openFile.encoding" :detected="openFile.detected" :auto="isAuto" @select="pickEnc" @close="encOpen = null" />
  </div>
</template>

<style scoped lang="scss">
.core {
  display: flex;
  flex-direction: column;
  height: 100%;
  // 43px: a altura que a barra sempre teve (antes vinha da bandeira do seletor de idioma, que saiu); os seletores e o botão Comandos esticam até ela
  &__top { display: flex; align-items: stretch; min-height: 43px; background: var(--gn-bg); }
  &__tabs { flex: 1; min-width: 0; }
  // o logo fica em cima da barra da esquerda (56 px), na mesma faixa das abas
  &__logo { display: inline-flex; align-items: center; justify-content: center; width: 56px; flex: none; border-right: 1px solid var(--gn-divider); color: var(--gn-t-accent); --gn-icon-size: 20px; }
  &__sep { align-self: center; width: 1px; height: 18px; flex: none; background: var(--gn-divider); }
  // "Ir para… Ctrl K": parece um campo de busca (a paleta é a busca de repositórios, telas e comandos)
  &__cmd.gn-btn { align-self: center; min-width: 200px; margin: 0 10px; gap: 8px; justify-content: flex-start; background: var(--gn-surface-2); color: var(--gn-muted); kbd { margin-left: auto; font-family: var(--gn-mono); font-size: 11px; color: var(--gn-muted); } }
  &__body { display: flex; flex: 1; min-height: 0; background: var(--gn-bg); }
  &__panes { flex: 1; min-width: 0; min-height: 0; background: var(--gn-surface); }
  &__live { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
  &__pane { height: 100%; overflow: auto; }
  &__repo { display: flex; flex-direction: column; height: 100%; }
  &__body { display: flex; flex: 1; min-height: 0; }
  &__views { position: relative; flex: 1; min-width: 0; min-height: 0; overflow: hidden; }
  &__view { height: 100%; overflow: auto; }
  &__file { min-width: 0; max-width: 40%; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  &__encwarn { color: var(--gn-warn); }
}
@keyframes upd-busy { from { margin-left: 0; } to { margin-left: 65%; } }
.upd {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 10px;
  padding: 7px 14px;
  background: color-mix(in srgb, var(--gn-accent) 16%, transparent);
  border-bottom: 1px solid var(--gn-accent);
  font-size: 13px;
  &--info { background: var(--gn-surface-2); border-bottom-color: var(--gn-border); color: var(--gn-muted); }
  &--error { background: color-mix(in srgb, var(--gn-danger) 14%, transparent); border-bottom-color: var(--gn-danger); word-break: break-all; }
  &__cur { color: var(--gn-muted); }
  &__sp { flex: 1; }
  &__err { color: var(--gn-danger); }
  &__ok { color: var(--gn-success); }
  &__prog { display: inline-flex; align-items: center; gap: 8px; }
  &__bar { display: inline-block; width: 140px; height: 6px; background: var(--gn-border); border-radius: 3px; overflow: hidden; }
  &__fill { display: block; height: 100%; background: var(--gn-accent); transition: width var(--gn-motion-slow); }
  &__bar--busy &__fill { width: var(--gn-ind-width, 35%); opacity: var(--gn-ind-opacity, 1); animation: upd-busy var(--gn-motion-loop) ease-in-out infinite alternate; }
}
</style>

<!-- Barra de título integrada (docs/INTERFACE.md, "Barra de título"). Sem scoped de propósito: o :global() do Vue descarta o .core__top quando vem depois do <html>. -->
<style lang="scss">
// Material da janela (shared/window-material.ts): só a faixa de abas fica translúcida. O fundo da página some, e tudo abaixo da faixa tem de ter o próprio fundo opaco.
// 55 % da cor do tema (MATERIAL_TINT): 4,5:1 no pior papel de parede do Mica.
:root[data-material='on'] body { background: transparent; }
:root[data-material='on'] .core__top { background: color-mix(in srgb, var(--gn-bg) 55%, transparent); }
:root[data-material='on'] .core__top .gn-tabs { background: transparent; }
:root[data-material='on'] .core > :not(.core__top, .core__body, .core__foot) { background-color: var(--gn-bg); }
// A faixa de abas é a região de arrasto da janela; o que é clicável fica fora dela.
// overlay (Windows/Linux): os botões nativos ficam à direita; as env(titlebar-area-*) dão o espaço que sobra (sem overlay valem 100 % e 0: sem margem).
// inset (macOS): o semáforo fica à esquerda e a faixa deixa 78px para ele.
// O -webkit-app-region é HERDADO: marcar o contêiner (.cbx, o seletor com o menu aberto dentro dele) como no-drag vale para tudo o que há nele.
:root[data-titlebar='overlay'] .core__top,
:root[data-titlebar='inset'] .core__top { -webkit-app-region: drag; user-select: none; }
:root[data-titlebar='overlay'] .core__top { padding-right: calc(100% - env(titlebar-area-x, 0px) - env(titlebar-area-width, 100%)); }
:root[data-titlebar='inset'] .core__top { padding-left: 78px; }
// no macOS o semáforo fica no canto onde estaria o logo: o logo sai, e a barra da esquerda continua embaixo
:root[data-titlebar='inset'] .core__logo { display: none; }
:root[data-titlebar='overlay'] .core__top :is(button, input, select, a, kbd, .cbx, [role='tab'], [role='radio'], [role='radiogroup'], [role='combobox'], [role='button'], [role='listbox'], [role='menu']),
:root[data-titlebar='inset'] .core__top :is(button, input, select, a, kbd, .cbx, [role='tab'], [role='radio'], [role='radiogroup'], [role='combobox'], [role='button'], [role='listbox'], [role='menu']) { -webkit-app-region: no-drag; }
</style>
