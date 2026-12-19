<script setup lang="ts">
import { useFrameStore } from './stores/frame';
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import AskpassDialog from './components/AskpassDialog.vue';
import LegacyResolverDialog from './components/LegacyResolverDialog.vue';
import ConfettiRain from './components/ConfettiRain.vue';
import GitGate from './components/GitGate.vue';
import CoreInterface from './CoreInterface.vue';
import CommandPalette from './components/CommandPalette.vue';
import FirstRunDialog from './components/FirstRunDialog.vue';
import ShortcutsSheet from './components/ShortcutsSheet.vue';
import TourOverlay from './components/TourOverlay.vue';
import SearchWindow from './components/SearchWindow.vue';
import { useFirstRunStore } from './stores/first-run';
import { isDialogOpen } from '@git-nexus/ui-kit';
import { api } from './api';
import { LOCALES, locale, setLocale, t } from './i18n';
import { notificationsEnabled, notifyUser } from './notifications';
import { initTaskbar, taskbarEnabled } from './taskbar';
import { devToolsEnabled, initDevTools, openDevTools } from './devtools';
import { FONT_PREFS, fontCode, fontUi, ligatures, setFontCode, setFontUi, setLigatures } from './font';
import { THEME_PREFS, setThemePref, themePref } from './theme';
import { startIn } from './prefs';
import { pushIndexDefaults } from './search-index-prefs';
import { parseOpenTabs } from './prefs-core';
import { setZoom, watchZoom } from './zoom';
import { useAskpassStore } from './stores/askpass';
import { useCommandsStore, type Command } from './stores/commands';
import { useRepositoriesStore } from './stores/repositories';
import { useCiAlertsStore } from './stores/ci-alerts';
import { hhmm } from './pr-badge-core';
import { useSearchStore } from './stores/search';
import { useSettingsStore } from './stores/settings';
import { seedFromSelection } from './search-window-core';
import { questionMarkOpensSheet } from './shortcuts-sheet-core';
import { shouldAutoStart } from './tour-core';
import { useTourStore } from './stores/tour';
import { enteredQuery, linesQuery } from './history-search-core';
import { useGitLogStore } from './stores/gitlog';
import { useGitInstallStore } from './stores/git-install';
import { useUpdateStore } from './stores/update';
import { HOME_TAB, tabIdOf, useWorkspaceStore } from './stores/workspace';
import { repoHint } from './palette-core';

const cmds = useCommandsStore();
const ws = useWorkspaceStore();
const frame = useFrameStore();
const repos = useRepositoriesStore();
// os avisos de PR e CI (#313) ligam já na abertura: é aqui que o clique numa notificação é recebido
const ciAlerts = useCiAlertsStore();
const upd = useUpdateStore();
const askpass = useAskpassStore();
const gitLog = useGitLogStore();
const settings = useSettingsStore();
const search = useSearchStore();
const gitInstall = useGitInstallStore();
const tour = useTourStore();
// primeiro uso em etapas (#422): abre sozinho só para quem chega, e só com o Git certo (sem Git, a tela do GitGate vem antes)
const firstRun = useFirstRunStore();
watch(
  () => gitInstall.info?.status,
  (s) => firstRun.maybeShow(s === 'ok'),
  { immediate: true },
);

const inRepo = () => !!ws.active?.repo;

const FONT_KEYWORDS = 'fonte tipografia jetbrains mono ligaduras código interface font typeface ligatures code ui';

/** Comandos globais; os do repositório aberto são registrados pelas próprias telas. */
function globalCommands(): Command[] {
  const nav = t('cmd.group.nav');
  const reposGroup = t('cmd.group.repos');
  const toolsGroup = t('cmd.group.tools');
  const app = t('cmd.group.app');
  // palavras-chave em português e inglês: a busca acha o comando em qualquer um dos idiomas
  const list: Command[] = [
    // a paleta e a folha de atalhos entram no registro para aparecerem na própria folha e nas Configurações > Atalhos (e para avisar de conflito ao remapear);
    // o Ctrl+K em si é tratado em onKeydown (antes de qualquer comando), então o atalho abaixo nunca chega a disparar por aqui
    { id: 'app.palette', title: t('cmd.palette'), group: app, shortcut: 'Mod+K', alias: 'Mod+Shift+P', keywords: 'paleta comandos buscar command palette search', when: () => !cmds.isOpen, run: () => cmds.toggle() },
    { id: 'app.shortcuts', title: t('cmd.shortcuts'), group: app, shortcut: 'Mod+/', keywords: 'atalhos teclado teclas ajuda folha cheat sheet keyboard shortcuts help', run: () => (cmds.sheetOpen = true) },
    { id: 'app.firstRun', title: t('cmd.firstRun'), group: app, keywords: 'primeiro uso boas-vindas configurar time contas repositórios first run welcome setup team accounts', run: () => firstRun.show() },
    { id: 'app.tour', title: t('cmd.tour'), group: app, keywords: 'passeio guia primeiro uso tutorial ajuda tour guide onboarding first run help', run: () => tour.start(true) },
    { id: 'go.home', title: t('cmd.home'), group: nav, shortcut: 'Mod+1', keywords: 'inicio home lista repositorios start', run: () => (ws.activeId = HOME_TAB) },
    // os itens da barra da esquerda (#408): Ctrl+1…5 na ordem da barra
    { id: 'go.prs', title: t('cmd.goPrs'), group: nav, shortcut: 'Mod+2', keywords: 'pull request merge request pr mr revisão review', run: () => frame.go('prs') },
    { id: 'go.search', title: t('cmd.goSearch'), group: nav, shortcut: 'Mod+3', keywords: 'pesquisa buscar procurar search find', run: () => frame.go('search') },
    { id: 'go.alerts', title: t('cmd.goAlerts'), group: nav, shortcut: 'Mod+4', keywords: 'avisos notificações ci pr alerts notifications', run: () => frame.go('alerts') },
    { id: 'go.teams', title: t('cmd.goTeams'), group: nav, shortcut: 'Mod+5', keywords: 'time times equipe empresa team teams workspace', run: () => frame.go('teams') },
    { id: 'go.help', title: t('cmd.help'), group: app, keywords: 'ajuda help', run: () => frame.openMenu('help', document.querySelector('[data-nav="help"]')) },
    { id: 'tab.next', title: t('cmd.nextTab'), group: nav, shortcut: 'Mod+PageDown', run: () => step(1) },
    { id: 'tab.prev', title: t('cmd.prevTab'), group: nav, shortcut: 'Mod+PageUp', run: () => step(-1) },
    { id: 'tab.close', title: t('cmd.closeTab'), group: nav, shortcut: 'Alt+W', when: () => ws.activeId !== HOME_TAB, run: () => ws.close(ws.activeId) },
    { id: 'app.devtools', title: t('cmd.devtools'), group: app, keywords: 'inspecionar devtools console depurar ferramentas de desenvolvedor inspect developer tools debug', icon: 'code', when: () => devToolsEnabled.value, run: () => void openDevTools() },
    { id: 'app.zoomIn', title: t('cmd.zoomIn'), group: app, keywords: 'zoom aumentar ampliar maior lupa zoom in bigger', run: () => void setZoom('in') },
    { id: 'app.zoomOut', title: t('cmd.zoomOut'), group: app, keywords: 'zoom diminuir reduzir menor zoom out smaller', run: () => void setZoom('out') },
    { id: 'app.zoomReset', title: t('cmd.zoomReset'), group: app, keywords: 'zoom restaurar padrão 100 reset normal', run: () => void setZoom('reset') },
    {
      id: 'app.settings',
      title: t('cmd.settings'),
      group: app,
      shortcut: 'Mod+,',
      keywords: 'configurações preferências opções ajustes fonte aparência settings preferences options appearance font',
      run: () => settings.open(),
    },
    {
      id: 'app.settings.git',
      title: t('cmd.settingsGit'),
      group: app,
      keywords: 'git identidade nome e-mail assinatura assinar commit gpg ssh identity signing',
      run: () => settings.open('git'),
    },
    {
      id: 'app.settings.shortcuts',
      title: t('cmd.settingsShortcuts'),
      group: app,
      keywords: 'atalhos teclado remapear teclas shortcuts keyboard remap',
      run: () => settings.open('shortcuts'),
    },
    ...THEME_PREFS.filter((p) => p !== themePref.value).map((p) => ({
      id: `app.theme.${p}`,
      title: t('cmd.theme', { name: t(`theme.${p}`) }),
      group: app,
      keywords: 'tema claro escuro sistema theme light dark system aparência cores',
      run: () => setThemePref(p),
    })),
    ...FONT_PREFS.filter((p) => p !== fontUi.value).map((p) => ({
      id: `app.fontUi.${p}`,
      title: t('cmd.fontUi', { name: t(`font.${p}`) }),
      group: app,
      keywords: FONT_KEYWORDS,
      run: () => setFontUi(p),
    })),
    ...FONT_PREFS.filter((p) => p !== fontCode.value).map((p) => ({
      id: `app.fontCode.${p}`,
      title: t('cmd.fontCode', { name: t(`font.${p}`) }),
      group: app,
      keywords: FONT_KEYWORDS,
      run: () => setFontCode(p),
    })),
    {
      id: 'app.ligatures',
      title: ligatures.value === 'on' ? t('cmd.ligaturesOff') : t('cmd.ligaturesOn'),
      group: app,
      keywords: FONT_KEYWORDS,
      run: () => setLigatures(ligatures.value === 'on' ? 'off' : 'on'),
    },
    {
      id: 'app.notifToggle',
      title: notificationsEnabled.value ? t('cmd.notifOff') : t('cmd.notifOn'),
      group: app,
      keywords: 'notificação notificacoes aviso avisos alerta notifications alerts desligar ligar',
      run: () => {
        notificationsEnabled.value = !notificationsEnabled.value;
        upd.say(notificationsEnabled.value ? t('notif.on') : t('notif.off'));
      },
    },
    {
      id: 'app.notifTest',
      title: t('cmd.notifTest'),
      group: app,
      keywords: 'notificação teste testar notifications test',
      run: async () => upd.say((await notifyUser({ title: t('notif.testTitle'), body: t('notif.testBody') }, true)) ? t('notif.testSent') : t('notif.testBlocked')),
    },
    // modo silencioso dos avisos de PR e CI: só aparece com os avisos ligados
    ...(ciAlerts.prefs.enabled
      ? (
          [
            ['app.alertsQuiet30', 'cmd.alertsQuiet30', '30m'],
            ['app.alertsQuiet2h', 'cmd.alertsQuiet2h', '2h'],
            ['app.alertsQuietTomorrow', 'cmd.alertsQuietTomorrow', 'tomorrow'],
          ] as const
        ).map(([id, title, choice]) => ({
          id,
          title: t(title),
          group: app,
          keywords: 'avisos silenciar silêncio pausar não perturbe ci pr alerts mute quiet pause do not disturb',
          run: () => {
            ciAlerts.quiet(choice);
            upd.say(t('alert.quietSet', { time: hhmm(ciAlerts.quietUntil ?? Date.now()) }));
          },
        }))
      : []),
    ...(ciAlerts.quietUntil !== null
      ? [
          {
            id: 'app.alertsResume',
            title: t('cmd.alertsResume'),
            group: app,
            keywords: 'avisos voltar avisar silêncio ci pr alerts resume unmute',
            run: () => {
              ciAlerts.resume();
              upd.say(t('alert.resumed'));
            },
          },
        ]
      : []),
    {
      id: 'app.taskbarToggle',
      title: taskbarEnabled.value ? t('cmd.taskbarOff') : t('cmd.taskbarOn'),
      group: app,
      keywords: 'progresso andamento barra de tarefas dock ícone taskbar progress icon desligar ligar',
      run: () => {
        taskbarEnabled.value = !taskbarEnabled.value;
        upd.say(taskbarEnabled.value ? t('taskbar.on') : t('taskbar.off'));
      },
    },
    { id: 'app.update', title: t('cmd.update'), group: app, keywords: 'nova versão upgrade atualizar update', run: () => upd.check(true) },
    {
      id: 'app.updateToggle',
      title: upd.enabled ? t('cmd.autoOff') : t('cmd.autoOn'),
      group: app,
      keywords: 'update atualização automática',
      run: () => upd.setEnabled(!upd.enabled),
    },
    ...LOCALES.filter((l) => l.id !== locale.value).map((l) => ({
      id: `app.lang.${l.id}`,
      title: t('cmd.language', { name: l.label }),
      group: app,
      keywords: 'idioma língua language locale',
      run: () => setLocale(l.id),
    })),
    { id: 'repo.clone', title: t('cmd.clone'), group: reposGroup, keywords: 'clonar clone baixar url git clone', run: () => { ws.activeId = HOME_TAB; repos.createDialog = 'clone'; } },
    { id: 'repo.new', title: t('cmd.newRepo'), group: reposGroup, keywords: 'novo criar init iniciar repositório new create', run: () => { ws.activeId = HOME_TAB; repos.createDialog = 'init'; } },
    { id: 'repo.add', title: t('cmd.addRepo'), group: reposGroup, keywords: 'novo pasta new folder add', run: () => repos.addRepository() },
    { id: 'repo.scan', title: t('cmd.scan'), group: reposGroup, keywords: 'scanner catalogar scan catalog', run: () => repos.scanRoots() },
    { id: 'repo.cleanupGroup', title: t('cmd.cleanupGroup'), group: reposGroup, keywords: 'limpar apagar branches mergeadas vários grupo lote clean merged branches group', run: () => { ws.activeId = HOME_TAB; repos.cleanupGroup = { repos: [...new Set(repos.sections.flatMap((s) => s.repos))], group: t('gc.selection') }; } },
    { id: 'repo.status', title: t('cmd.status'), group: reposGroup, keywords: 'refresh atualizar recarregar reload', run: () => repos.refreshSummaries() },
    {
      id: 'repo.fetchAll',
      title: t('cmd.fetchAll'),
      group: reposGroup,
      keywords: 'fetch buscar remoto remote',
      run: () => {
        ws.activeId = HOME_TAB;
        return repos.fetchAll();
      },
    },
    {
      id: 'repo.batch',
      title: t('cmd.batch'),
      group: reposGroup,
      keywords: 'lote vários grupo trocar branch checkout switch batch many',
      run: () => {
        ws.activeId = HOME_TAB;
        repos.batch = [...new Set(repos.sections.flatMap((s) => s.repos))];
      },
    },
    {
      id: 'repo.pullSafe',
      title: t('cmd.pullSafe'),
      group: reposGroup,
      keywords: 'pull atualizar fast-forward',
      run: () => {
        ws.activeId = HOME_TAB;
        return repos.pullSafe();
      },
    },
  ];
  // um comando por repositório catalogado
  for (const r of repos.repos) {
    list.push({
      id: `open.${r.id}`,
      title: t('cmd.open', { name: r.name }),
      group: reposGroup,
      kind: 'repo',
      label: r.name,
      hint: repoHint(r.id, repos.groups),
      keywords: `${r.path} ${repoHint(r.id, repos.groups)}`,
      pinned: repos.isFavorite(r.id),
      run: async () => {
        ws.openRepo(r);
        await repos.touch(r.id);
      },
    });
  }
  // atalhos para as abas do repositório ativo
  // na página de configurações (#420) valem os comandos do repositório de onde a pessoa veio: a seção Atalhos lista e remapeia todos
  const repo = ws.active?.repo ?? (settings.isOpen ? settings.fromRepo : null);
  if (repo) {
    list.push(
      // Ctrl+F e Ctrl+Shift+F abrem a mesma janela; com o foco num editor, o Ctrl+F é da barra daquele arquivo (o editor trata antes e este atalho nem dispara)
      {
        id: 'search.window',
        title: t('cmd.search'),
        group: nav,
        shortcut: 'Mod+F',
        alias: 'Mod+Shift+F',
        keywords: 'buscar procurar pesquisar grep conteudo código texto substituir search find replace',
        when: inRepo,
        run: () => search.open(repo, selectedText()),
      },
      // Ctrl+Shift+H: a mesma janela com a linha "Substituir por" (substituir em vários arquivos, com prévia e desfazer)
      {
        id: 'search.replace',
        title: t('cmd.searchReplace'),
        group: nav,
        shortcut: 'Mod+Shift+H',
        keywords: 'substituir trocar renomear replace rename varios arquivos massa',
        when: inRepo,
        run: () => search.open(repo, selectedText(), null, true),
      },
      // buscar na história (fase 9 da #233): o texto selecionado vira a busca; "Quando isto entrou ou saiu?" e "Histórico destas linhas" valem para o arquivo aberto na janela de pesquisa
      {
        id: 'search.index',
        title: t('cmd.searchIndex'),
        group: nav,
        keywords: 'índice indice busca acelerar rápida trigramas search index speed up faster',
        when: inRepo,
        run: () => search.openIndex(repo),
      },
      {
        id: 'history.search',
        title: t('cmd.historySearch'),
        group: nav,
        keywords: 'buscar procurar história historico pickaxe quando entrou saiu git log search history',
        when: inRepo,
        run: () => ws.openHistory(repo, { text: selectedText(), mode: 'pickaxe' }),
      },
      {
        id: 'history.entered',
        title: t('cmd.historyEntered'),
        group: nav,
        keywords: 'quando entrou saiu texto selecionado pickaxe when added removed',
        when: () => inRepo() && !!(search.fileContext?.()?.text.trim() || selectedText()),
        run: () => {
          const c = search.fileContext?.();
          const text = c?.text.trim() ? c.text : selectedText();
          search.close();
          ws.openHistory(c?.repo ?? repo, enteredQuery(text));
        },
      },
      {
        id: 'history.lines',
        title: t('cmd.historyLines'),
        group: nav,
        keywords: 'histórico linhas trecho git log -L line history',
        when: () => inRepo() && !!search.fileContext?.() && !search.fileContext()!.dirty,
        run: () => {
          const c = search.fileContext?.();
          if (!c) return;
          search.close();
          ws.openHistory(c.repo, linesQuery(c.file, c));
        },
      },
      { id: 'view.staging', title: t('cmd.staging'), group: nav, shortcut: 'Mod+Alt+1', keywords: 'staging stage commit alterações changes', when: inRepo, run: () => ws.open('repo', repo) },
      { id: 'view.graph', title: t('cmd.graph'), group: nav, shortcut: 'Mod+Alt+2', keywords: 'grafo graph log commits busca history search', when: inRepo, run: () => ws.open('graph', repo) },
      { id: 'view.tools', title: t('cmd.tools'), group: nav, shortcut: 'Mod+Alt+3', keywords: 'ferramentas stash tags rebase tools', when: inRepo, run: () => ws.open('tools', repo) },
      { id: 'view.merge', title: t('cmd.merge'), group: nav, shortcut: 'Mod+Alt+4', keywords: 'merge resolver conflicts resolve', when: () => inRepo() && ws.hasConflictView(repo.id), run: () => ws.open('merge', repo) },
      { id: 'ops.abort', title: t('cmd.abortOperation'), group: nav, keywords: 'abortar merge rebase cherry-pick revert cancelar abort', when: () => inRepo() && !!ws.ops[repo.id]?.kind, run: () => document.querySelector<HTMLElement>('.core__pane:not([style*="display: none"]) [data-testid="op-abort"]')?.click() },
      { id: 'tools.ops', title: t('cmd.ops'), group: toolsGroup, keywords: 'undo reflog desfazer', when: inRepo, run: () => ws.openTools(repo, 'ops') },
      { id: 'tools.stash', title: t('cmd.stash'), group: toolsGroup, keywords: 'guardar shelf', when: inRepo, run: () => ws.openTools(repo, 'stash') },
      { id: 'tools.hosting', title: t('cmd.hosting'), group: toolsGroup, keywords: 'github gitlab pr mr pipeline criar create', when: inRepo, run: () => ws.openTools(repo, 'hosting') },
      { id: 'tools.version', title: t('cmd.version'), group: toolsGroup, keywords: 'release tag semver notas próxima notes', when: inRepo, run: () => ws.openTools(repo, 'version') },
      { id: 'tools.rebase', title: t('cmd.rebase'), group: toolsGroup, keywords: 'squash reordenar reword fixup drop reescrever reorder', when: inRepo, run: () => ws.openTools(repo, 'rebase') },
      { id: 'tools.rerere', title: t('cmd.rerere'), group: toolsGroup, keywords: 'rerere resoluções gravadas conflitos esquecer reaplicar podar recorded resolutions forget', when: inRepo, run: () => ws.openTools(repo, 'rerere') },
      { id: 'tools.worktrees', title: t('cmd.worktrees'), group: toolsGroup, keywords: 'worktree worktrees pastas branches abertas ao mesmo tempo folders parallel', when: inRepo, run: () => ws.openTools(repo, 'worktrees') },
      { id: 'tools.newWorktree', title: t('cmd.newWorktree'), group: toolsGroup, keywords: 'novo worktree criar pasta branch new worktree create folder', when: inRepo, run: () => ws.openTools(repo, 'worktrees', 'new') },
      { id: 'tools.bisect', title: t('cmd.bisect'), group: toolsGroup, keywords: 'bisect bissecção achar commit quebrou defeito regressão bug find breaking commit regression', when: inRepo, run: () => ws.openTools(repo, 'bisect') },
      { id: 'tools.cleanup', title: t('cmd.cleanup'), group: toolsGroup, keywords: 'limpar apagar excluir branches mergeadas prune delete merged clean', when: inRepo, run: () => ws.openTools(repo, 'cleanup') },
      { id: 'tools.file', title: t('cmd.file'), group: toolsGroup, keywords: 'autoria anotar history', when: inRepo, run: () => ws.openTools(repo, 'file') },
    );
  }
  return list;
}

/** A seleção do momento (campo de texto ou página) que vira a pesquisa: uma linha, curta; senão vazio. */
function selectedText(): string {
  const el = document.activeElement;
  if ((el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) && el.selectionStart !== null && el.selectionEnd !== null) return seedFromSelection(el.value.slice(el.selectionStart, el.selectionEnd));
  return seedFromSelection(window.getSelection()?.toString() ?? '');
}

function step(delta: number): void {
  const i = ws.tabs.findIndex((t) => t.id === ws.activeId);
  const next = ws.tabs[(i + delta + ws.tabs.length) % ws.tabs.length];
  if (next) ws.activeId = next.id;
}

function onKeydown(ev: KeyboardEvent): void {
  if (isDialogOpen()) return; // com um diálogo aberto, os atalhos globais (Ctrl+K inclusive) ficam quietos
  if (ev.defaultPrevented) return; // quem tem o foco já tratou a tecla (o editor com Ctrl+F, por exemplo)
  const mod = ev.ctrlKey || ev.metaKey;
  const k = ev.key.toLowerCase();
  // paleta: Ctrl/⌘+K (e Ctrl/⌘+Shift+P, como em outros editores)
  if (mod && !ev.altKey && ((k === 'k' && !ev.shiftKey) || (k === 'p' && ev.shiftKey))) {
    ev.preventDefault();
    cmds.toggle();
    return;
  }
  if (cmds.isOpen) return; // a paleta cuida das próprias teclas
  // "?" abre a folha de atalhos, mas só fora dos campos de texto e do editor (onde é um caractere comum)
  if (questionMarkOpensSheet(ev)) {
    ev.preventDefault();
    cmds.sheetOpen = true;
    return;
  }
  const c = cmds.byShortcut(ev);
  if (c) {
    ev.preventDefault();
    void cmds.run(c);
  }
}

// --- iniciar nos repositórios da última vez (Configurações > Geral). As abas abertas são guardadas sempre: ligar a opção já vale na próxima abertura ---
const TABS_KEY = 'gitnexus.openTabs';
const lastTabs = parseOpenTabs(localStorage.getItem(TABS_KEY)); // lido antes de a primeira gravação trocar o que havia
watch(
  () => repos.loaded,
  (loaded) => {
    if (!loaded || startIn.value !== 'last' || ws.tabs.length > 1) return; // já abriu algo (passeio, paleta): não atropela
    const known = lastTabs.ids.map((id) => repos.repos.find((r) => r.id === id)).filter((r) => !!r);
    for (const r of known) ws.openRepo(r);
    ws.activeId = lastTabs.active && known.some((r) => r.id === lastTabs.active) ? tabIdOf(lastTabs.active) : HOME_TAB;
  },
  { once: true },
);
watch(
  () => JSON.stringify({ ids: ws.tabs.flatMap((x) => x.repo?.id ?? []), active: ws.active?.repo?.id ?? null }),
  (v) => localStorage.setItem(TABS_KEY, v),
);

let off: (() => void) | undefined;
let stopZoom: (() => void) | undefined;
let stopGit: (() => void) | undefined;
let updTimers: ReturnType<typeof setTimeout>[] = [];
/** Primeiro uso: só para quem chega (sem repositórios e que ainda não terminou nem pulou o passeio), depois da escolha do idioma e de o catálogo ser lido. */
let tourTimer: ReturnType<typeof setTimeout> | undefined;
watch(
  () => [firstRun.open || (firstRun.pending && gitInstall.info?.status !== 'ok'), repos.loaded, repos.repos.length] as const,
  ([asking, loaded, count]) => {
    clearTimeout(tourTimer);
    if (shouldAutoStart({ state: tour.saved, askingLocale: asking, catalogLoaded: loaded, repoCount: count }) && !tour.active) {
      tourTimer = setTimeout(() => {
        if (!isDialogOpen() && !tour.active) tour.start();
      }, 700);
    }
  },
  { immediate: true },
);
onMounted(() => {
  off = cmds.register(globalCommands);
  gitLog.start();
  askpass.listen();
  stopZoom = watchZoom();
  initTaskbar();
  initDevTools();
  void pushIndexDefaults().catch(() => undefined); // o worker guarda o último: se falhar agora, vale o de antes
  stopGit = gitInstall.start(); // Git ausente (ou antigo): aviso, bloqueio e instalação automática
  // atualização: 8 s depois de abrir (não atrasa a abertura) e a cada 12 h
  updTimers = [setTimeout(() => void upd.check(), 8000)];
  const iv = setInterval(() => void upd.check(), 12 * 3600 * 1000);
  updTimers.push(iv as unknown as ReturnType<typeof setTimeout>);
  window.addEventListener('keydown', onKeydown);
});
onBeforeUnmount(() => {
  clearTimeout(tourTimer);
  off?.();
  stopGit?.();
  stopZoom?.();
  updTimers.forEach((t) => clearTimeout(t));
  window.removeEventListener('keydown', onKeydown);
});
</script>

<template>
  <CoreInterface />
  <CommandPalette />
  <SearchWindow v-if="search.isOpen && search.repo" :repo="search.repo" :seed="search.seed" :preset="search.preset ?? undefined" :replace="search.replace" :open-n="search.n" @close="search.close()" />
  <FirstRunDialog v-if="firstRun.open" />
  <ShortcutsSheet v-if="cmds.sheetOpen" @close="cmds.sheetOpen = false" />
  <TourOverlay />
  <AskpassDialog />
  <LegacyResolverDialog />
  <GitGate />
  <ConfettiRain v-if="upd.celebrating" @done="upd.celebrating = false" />
</template>
