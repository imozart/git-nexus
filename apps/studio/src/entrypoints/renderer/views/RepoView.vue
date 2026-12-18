<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue';
import { GnBadge, GnButton, GnIcon, GnIconButton, GnSegmented, GnStatusLetter, GnTooltip } from '@git-nexus/ui-kit';
import type { BaseComparison, FileEntry, FileSides, RebaseState, RepoSummary, RepositoryMeta } from '@git-nexus/git-core/pure';
import { sideLabels } from '../merge-resolver-core';
import { api, errMsg } from '../api';
import { AUTO_FETCH_TICK_MS, autoFetch } from '../auto-fetch';
import { chosen } from '../external-tools';
import { pushNotice, type Notice } from '../notices-core';
import { asksBefore } from '../prefs';
import { useBand } from '../use-element-width';
import { BODY_LIMITS, DIFF_LIMITS, HEAD_LIMITS, PANELS } from '../width-core';
import { newCommitsFromFetch } from '../notifications-core';
import { notificationsEnabled, notifyUser } from '../notifications';
import { checkState, groupEntries, hasStaged, isUntracked, statusLabel, statusLetter, type ChangeGroup } from '../changes';
import { t, type MessageKey } from '../i18n';
import { useCommandsStore, type Command } from '../stores/commands';
import { useFileEncodingStore } from '../stores/file-encoding';
import { useSearchStore } from '../stores/search';
import { maskForPath } from '../search-filters-core';
import { useRepositoriesStore } from '../stores/repositories';
import { useWorkspaceStore } from '../stores/workspace';
import { useTipsStore } from '../stores/tips';
import { diffMode } from '../diff-view-prefs';
import BranchPicker from '../components/BranchPicker.vue';
import SyncButton from '../components/SyncButton.vue';
import PrBadge from '../components/PrBadge.vue';
import ChangesTree from '../components/ChangesTree.vue';
import CommitForm from '../components/CommitForm.vue';
import ConfirmDialog from '../components/ConfirmDialog.vue';
import ContextMenu, { type MenuItem } from '../components/ContextMenu.vue';
import DiffView from '../components/DiffView.vue';
import GitLogPanel from '../components/GitLogPanel.vue';
import ToolStripe, { type StripeItem } from '../components/ToolStripe.vue';
import SideBySideDiff from '../components/SideBySideDiff.vue';

const props = defineProps<{ repo: RepositoryMeta }>();
const ws = useWorkspaceStore();
const tips = useTipsStore();
const search = useSearchStore();
const fileEnc = useFileEncodingStore();
const cmds = useCommandsStore();

const branch = ref('');
/** Adiante/atrás da branch atual em relação ao remoto (indicador do cabeçalho). Fica null até o primeiro resumo chegar. */
const sync = ref<RepoSummary | null>(null);
/** A branch atual em relação à base do remoto (origin/main); null quando não se aplica. */
const base = ref<BaseComparison | null>(null);
const syncBtn = ref<InstanceType<typeof SyncButton> | null>(null);
const prBadge = ref<InstanceType<typeof PrBadge> | null>(null);
const rebase = ref<RebaseState | null>(null);
const entries = ref<FileEntry[]>([]);
const conflicted = ref<string[]>([]);
const error = ref('');
const loading = ref(false);
/** A primeira leitura terminou (bem ou com erro): até lá a lista de arquivos mostra o formato do que vem. */
const ready = ref(false);
/** Quantos arquivos a tela inicial já viu em cada grupo: o espaço que a lista reserva até a primeira leitura (um arquivo com parte no stage conta nos dois). */
const seen = useRepositoriesStore().summaries[props.repo.id];
const expected = seen && !('error' in seen) ? { staged: seen.staged, unstaged: seen.unstaged, untracked: seen.untracked } : undefined;
const rootEl = ref<HTMLElement>();

// --- preferências de layout (persistem no localStorage do diretório portátil) -------------
const COMMIT_KEY = 'gitnexus.showCommitPanel';
const COLLAPSE_KEY = 'gitnexus.collapseUnchanged';
const SOURCE_KEY = 'gitnexus.diffSource';
const LOG_KEY = 'gitnexus.showGitLog';
const FILES_KEY = 'gitnexus.showFilesPanel';
/** O que comparar: tudo o que mudou (HEAD x disco), só o que falta incluir (índice x disco) ou o que vai no commit (HEAD x índice). */
type Source = 'head' | 'index' | 'staged';
const SOURCES: Array<{ id: Source; label: MessageKey; hint: MessageKey }> = [
  { id: 'head', label: 'rv.src.all', hint: 'rv.src.allHint' },
  { id: 'index', label: 'rv.src.pending', hint: 'rv.src.pendingHint' },
  { id: 'staged', label: 'rv.src.staged', hint: 'rv.src.stagedHint' },
];
const stored = localStorage.getItem(SOURCE_KEY);
const source = ref<Source>(stored === 'index' || stored === 'staged' ? stored : 'head');
/** A mesma preferência do detalhe do commit e da comparação (`diff-view-prefs.ts`): trocar aqui vale lá. */
const viewMode = diffMode;
const viewOptions = computed(() => [
  { value: 'split' as const, label: t('rv.split'), icon: 'diff-split' as const },
  { value: 'unified' as const, label: t('rv.unified'), icon: 'diff-unified' as const },
]);
const showCommit = ref(localStorage.getItem(COMMIT_KEY) !== '0');
const collapse = ref(localStorage.getItem(COLLAPSE_KEY) !== '0');
watch(viewMode, () => void loadDiff());
watch(source, (v) => {
  localStorage.setItem(SOURCE_KEY, v);
  void loadDiff();
});
watch(showCommit, (v) => localStorage.setItem(COMMIT_KEY, v ? '1' : '0'));
/** Lista de arquivos (esquerda): as duas faixas laterais mostram o NOME de cada painel e recolhem/abrem ao clicar. */
const showFiles = ref(localStorage.getItem(FILES_KEY) !== '0');
watch(showFiles, (v) => localStorage.setItem(FILES_KEY, v ? '1' : '0'));
// faixas pela largura de cada parte, não da janela: os painéis abertos e o zoom também contam
const headEl = ref<HTMLElement>();
const bodyEl = ref<HTMLElement>();
const diffEl = ref<HTMLElement>();
const headBand = useBand(headEl, HEAD_LIMITS);
const bodyBand = useBand(bodyEl, BODY_LIMITS);
const diffBand = useBand(diffEl, DIFF_LIMITS);
const columns = computed(() => [showFiles.value && `${PANELS[bodyBand.value].files}px`, 'minmax(0, 1fr)', showCommit.value && `${PANELS[bodyBand.value].commit}px`].filter(Boolean).join(' '));
const leftStripe = computed<StripeItem[]>(() => [
  {
    id: 'files',
    label: t('rv.stripe.files'),
    active: showFiles.value,
    badge: entries.value.length + conflicted.value.length,
    title: showFiles.value ? t('rv.hideFilesPanel') : t('rv.showFilesPanel'),
  },
]);
const rightStripe = computed<StripeItem[]>(() => [
  {
    id: 'commit',
    label: t('rv.stripe.commit'),
    active: showCommit.value,
    badge: stagedCount.value,
    title: showCommit.value ? t('rv.hideCommitPanel') : t('rv.showCommitPanel'),
  },
]);
function onStripe(id: string): void {
  if (id === 'files') showFiles.value = !showFiles.value;
  else showCommit.value = !showCommit.value;
}
/** Log do Git (parte de baixo): aberto ou recolhido em uma barra. */
const showLog = ref(localStorage.getItem(LOG_KEY) === '1');
watch(showLog, (v) => localStorage.setItem(LOG_KEY, v ? '1' : '0'));
// a barra de status (#408) pede para mostrar ou esconder o Log do Git deste repositório
watch(() => ws.logRequest, (r) => { if (r && r.repoId === props.repo.id) showLog.value = !showLog.value; });
const labels = computed(() =>
  source.value === 'index'
    ? [t('rv.side.index'), t('rv.side.worktree')]
    : source.value === 'staged'
      ? [t('rv.side.head'), t('rv.side.staged')]
      : [t('rv.side.head'), t('rv.side.worktree')],
);
const stageAction = computed<'stage' | 'unstage' | null>(() => (source.value === 'index' ? 'stage' : source.value === 'staged' ? 'unstage' : null));
/** Argumento do diff textual do git para a origem escolhida. */
const textMode = computed<boolean | 'head'>(() => (source.value === 'head' ? 'head' : source.value === 'staged'));
watch(collapse, (v) => localStorage.setItem(COLLAPSE_KEY, v ? '1' : '0'));

// --- lista de arquivos -------------------------------------------------------------------
const byPath = computed(() => new Map(entries.value.map((e) => [e.path, e])));
const ordered = computed(() => {
  const g = groupEntries(entries.value);
  return [...g.staged, ...g.unstaged, ...g.untracked].map((e) => e.path);
});
const stagedCount = computed(() => entries.value.filter(hasStaged).length);

// --- arquivo ativo e diff ----------------------------------------------------------------
const active = ref<string | null>(null);
const activeEntry = computed(() => (active.value ? byPath.value.get(active.value) : undefined));
const activeIndex = computed(() => (active.value ? ordered.value.indexOf(active.value) : -1));
const sides = ref<FileSides | null>(null);
const diffText = ref('');
const stats = ref({ blocks: 0, added: 0, removed: 0 });
const splitRef = ref<InstanceType<typeof SideBySideDiff>>();
const unifiedRef = ref<InstanceType<typeof DiffView>>();

const showSplit = computed(
  () => viewMode.value === 'split' && sides.value !== null && !sides.value.binary && !sides.value.tooLarge && !sides.value.isDirectory,
);
/** +/− da barra: o lado a lado conta os blocos; o unificado conta as linhas do patch. Arquivo binário ou grande demais: nada. */
const diffStats = computed(() => {
  if (showSplit.value) return stats.value;
  if (!diffText.value) return null;
  let added = 0;
  let removed = 0;
  for (const l of diffText.value.split('\n')) {
    if (l.startsWith('+') && !l.startsWith('+++')) added++;
    else if (l.startsWith('-') && !l.startsWith('---')) removed++;
  }
  return { added, removed };
});
const stateText = (e: FileEntry) =>
  checkState(e) === 'checked' ? t('tree.stateChecked') : checkState(e) === 'partial' ? t('tree.statePartial') : t('tree.statePending');
const diffCount = computed(() =>
  showSplit.value ? stats.value.blocks : diffText.value.split('\n').filter((l) => l.startsWith('@@')).length,
);

async function refresh(keepError = false): Promise<void> {
  loading.value = true;
  if (!keepError) error.value = '';
  try {
    const [st, conflicts, rb, summary, cmp, op, bis] = await Promise.all([
      api.getGitStatus(props.repo.path),
      api.getMergeConflicts(props.repo.path),
      api.getRebaseState(props.repo.path).catch(() => null),
      api.getRepoSummary(props.repo.path).catch(() => null), // o indicador é um extra: se falhar, a tela segue sem ele
      api.compareWithBase(props.repo.path).catch(() => null),
      api.getInProgress(props.repo.path).catch(() => null),
      api.getBisectState(props.repo.path).catch(() => null),
    ]);
    rebase.value = rb;
    // a faixa de operação, o seletor de visão e o título da aba leem isto (`RepoOperationBar`)
    const kind = rb?.inProgress ? 'rebase' : op;
    const files = new Set(conflicts.map((c) => c.filePath));
    // a faixa diz "Merge em andamento: feat/x → main" e quantos arquivos já foram resolvidos (#414); sem conflito com marcador, fica o nome que já se sabia
    const before = ws.ops[props.repo.id];
    const from = (kind && kind !== 'rebase' && sideLabels(conflicts.find((c) => c.workingContent)?.workingContent, false).theirs) || (before?.kind === kind ? before?.from : undefined);
    const resolvedN = kind ? (await api.getResolvedConflictFiles(props.repo.path).catch(() => [] as string[])).filter((f) => !files.has(f)).length : 0;
    ws.ops[props.repo.id] = { kind, conflicts: files.size, step: rb?.step, total: rb?.total, branch: rb?.branch, from: from || undefined, into: st.branch || undefined, resolved: resolvedN };
    ws.bisect[props.repo.id] = bis ?? undefined; // a faixa de operação mostra a bissecção em andamento (#303)
    sync.value = summary;
    base.value = cmp;
    const bad = new Set(conflicts.map((c) => c.filePath));
    conflicted.value = [...bad];
    branch.value = st.branch;
    entries.value = st.entries.filter((e) => !bad.has(e.path));
    if (active.value && !byPath.value.has(active.value)) active.value = null;
    await loadDiff();
  } catch (e) {
    error.value = errMsg(e);
  } finally {
    loading.value = false;
    ready.value = true;
  }
}

async function loadDiff(): Promise<void> {
  const path = active.value;
  if (!path) {
    sides.value = null;
    diffText.value = '';
    fileEnc.setOpen(props.repo.id, null);
    return;
  }
  const enc = fileEnc.choiceFor(props.repo.path, path); // a codificação que a pessoa escolheu no rodapé (ou 'auto')
  try {
    if (viewMode.value === 'split') {
      sides.value = await api.getFileSides(props.repo.path, path, source.value, enc);
      diffText.value = '';
      const s = sides.value;
      // binário/grande/pasta: cai para o diff textual do git
      if (s.binary || s.tooLarge || s.isDirectory) {
        diffText.value = s.isDirectory ? t('rv.untrackedDir') : await api.getFileDiff(props.repo.path, path, textMode.value, enc);
        fileEnc.setOpen(props.repo.id, null);
      } else {
        fileEnc.setOpen(props.repo.id, { repoPath: props.repo.path, path, encoding: s.encoding, detected: s.detectedEncoding, invalid: s.invalid });
      }
    } else {
      sides.value = null;
      diffText.value = await api.getFileDiff(props.repo.path, path, textMode.value, enc);
      fileEnc.setOpen(props.repo.id, { repoPath: props.repo.path, path, ...(await api.getFileEncoding(props.repo.path, path, textMode.value, enc)) });
    }
  } catch (e) {
    sides.value = null;
    diffText.value = errMsg(e);
    fileEnc.setOpen(props.repo.id, null);
  }
}

// Escolheu outra codificação no rodapé: relê o arquivo nela.
watch(
  () => (active.value ? fileEnc.choiceFor(props.repo.path, active.value) : 'auto'),
  () => void loadDiff(),
);
onBeforeUnmount(() => fileEnc.setOpen(props.repo.id, null));

type Landing = 'first' | 'last';

/** Abre o arquivo no diff e posiciona na primeira (ou última) diferença. */
async function open(path: string, landing: Landing = 'first'): Promise<void> {
  active.value = path;
  await loadDiff();
  await nextTick();
  await nextTick();
  const idx = landing === 'last' ? -1 : 0;
  if (showSplit.value) await splitRef.value?.goTo(idx);
  else await unifiedRef.value?.goTo(idx);
}

// --- navegação entre diferenças (cruza para o arquivo vizinho nas bordas) ----------------------
/** Posição da diferença atual dentro do arquivo aberto. */
const curDiff = ref(-1);

/** Há algo para navegar no arquivo aberto? (binário/grande/pasta contam como "um item", sem passos internos.) */
const hasSteps = () => (showSplit.value ? stats.value.blocks > 0 : diffCount.value > 0);

let navigating = false;
async function goDiff(delta: number): Promise<void> {
  if (navigating || !ordered.value.length) return;
  navigating = true;
  try {
    // Sem arquivo aberto: começa do primeiro (→) ou do último (←) arquivo pendente, sem precisar clicar.
    if (!active.value) {
      await open(ordered.value[delta > 0 ? 0 : ordered.value.length - 1]!, delta > 0 ? 'first' : 'last');
      if (hasSteps()) return;
    } else {
      const moved = showSplit.value ? splitRef.value?.go(delta) : unifiedRef.value?.go(delta);
      if (moved) return;
    }
    // Borda do arquivo: segue para o vizinho que tenha diferenças.
    let i = activeIndex.value;
    for (;;) {
      i += delta;
      const next = ordered.value[i];
      if (!next) {
        showNotice(delta > 0 ? t('rv.noMoreAhead') : t('rv.noMoreBehind'));
        return;
      }
      await open(next, delta > 0 ? 'first' : 'last');
      if (hasSteps() || !(showSplit.value || diffText.value.includes('@@'))) return;
    }
  } finally {
    navigating = false;
  }
}
function goFile(delta: number): void {
  const next = ordered.value[activeIndex.value + delta];
  if (next) void open(next);
}
const nav = computed(() => {
  const total = diffCount.value;
  const cur = curDiff.value;
  const hasPrev = activeIndex.value > 0;
  const hasNext = activeIndex.value >= 0 && activeIndex.value < ordered.value.length - 1;
  return {
    prevFile: hasPrev,
    nextFile: hasNext,
    // sem arquivo aberto, qualquer lado começa a navegação; com arquivo, vale a diferença ou o arquivo vizinho
    prevDiff: ordered.value.length > 0 && (!active.value || cur > 0 || hasPrev),
    nextDiff: ordered.value.length > 0 && (!active.value || (total > 0 && cur < total - 1) || hasNext),
  };
});

// --- comandos / atalhos (paleta Ctrl+K) -----------------------------------------------------------
/** Só vale na aba ativa deste repositório (as abas ficam montadas com v-show). */
const isActiveTab = () => ws.isViewActive(props.repo.id, 'repo');

function repoCommands(): Command[] {
  const when = isActiveTab;
  const withFile = () => isActiveTab() && !!active.value;
  const notIn = () => entries.value.filter((e) => checkState(e) !== 'checked').map((e) => e.path);
  const inCommit = () => entries.value.filter(hasStaged).map((e) => e.path);
  const gStaging = t('rv.group.staging');
  const gRepo = t('rv.group.repo');
  const gDiff = t('rv.group.diff');
  const gFile = t('rv.group.file');
  return [
    { id: 'rv.terminal', title: t('rv.cmd.terminal'), group: gStaging, keywords: 'terminal shell prompt powershell console bash abrir open', when, run: () => openTool('terminal') },
    { id: 'rv.copyRepoPath', title: t('rv.cmd.copyRepoPath'), group: gStaging, keywords: 'copiar caminho pasta path copy repositório repository', when, run: () => void copyRepoPath() },
    { id: 'rv.openFolder', title: t('rv.cmd.openFolder'), group: gStaging, keywords: 'abrir pasta explorer finder gerenciador de arquivos open folder', when, run: () => void openRepoFolder() },
    { id: 'rv.editor', title: t('rv.cmd.editor'), group: gStaging, keywords: 'editor vscode code ide abrir open', when, run: () => openTool('editor') },
    { id: 'rv.lfs', title: t('rv.cmd.lfs'), group: gStaging, keywords: 'lfs large file storage arquivos grandes ponteiro pointer', when, run: () => ws.openTools(props.repo, 'lfs') },
    { id: 'rv.submodules', title: t('rv.cmd.submodules'), group: gStaging, keywords: 'submódulos submodulos submodule init update', when, run: () => ws.openTools(props.repo, 'submodules') },
    { id: 'rv.refresh', title: t('rv.cmd.refresh'), group: gStaging, shortcut: 'F5', when, run: () => refresh() },
    {
      id: 'rv.stageAll',
      title: t('rv.cmd.stageAll'),
      group: gStaging,
      shortcut: 'Mod+Shift+A',
      keywords: 'add todos all',
      when: () => isActiveTab() && notIn().length > 0,
      run: () => onToggle(notIn(), true),
    },
    {
      id: 'rv.unstageAll',
      title: t('rv.cmd.unstageAll'),
      group: gStaging,
      shortcut: 'Mod+Shift+U',
      keywords: 'reset todos all',
      when: () => isActiveTab() && inCommit().length > 0,
      run: () => onToggle(inCommit(), false),
    },
    {
      id: 'rv.focusCommit',
      title: t('rv.cmd.focusCommit'),
      group: gStaging,
      shortcut: 'Mod+Shift+C',
      keywords: 'mensagem escrever message write',
      when,
      run: async () => {
        showCommit.value = true;
        await nextTick();
        rootEl.value?.querySelector<HTMLInputElement>('.rv__commit input[data-focus="commit-subject"]')?.focus();
      },
    },
    { id: 'rv.toggleCommit', title: t('rv.cmd.toggleCommit'), group: gStaging, shortcut: 'Mod+Shift+B', when, run: () => (showCommit.value = !showCommit.value) },
    { id: 'rv.toggleFiles', title: t('rv.cmd.toggleFiles'), group: gStaging, shortcut: 'Mod+Shift+E', keywords: 'arquivos files lista list painel panel', when, run: () => (showFiles.value = !showFiles.value) },
    { id: 'rv.toggleLog', title: t('log.cmd.toggle'), group: gRepo, shortcut: 'Mod+Shift+L', keywords: 'log comandos commands console', when, run: () => (showLog.value = !showLog.value) },
    { id: 'rv.fixup', title: t('fixup.cmd.commit'), group: gStaging, keywords: 'fixup squash amend autosquash corrigir commit anterior', when, run: () => withCommitForm((f) => f.startFixup()) },
    { id: 'rv.autosquash', title: t('fixup.cmd.squash'), group: gRepo, keywords: 'fixup autosquash juntar squash rebase', when, run: () => withCommitForm((f) => f.openAutosquash()) },
    { id: 'rv.fetch', title: t('rv.cmd.fetch'), group: gRepo, keywords: 'remoto', when, run: () => syncBtn.value?.doFetch() },
    { id: 'rv.pull', title: t('rv.cmd.pull'), group: gRepo, keywords: 'remoto', when, run: () => syncBtn.value?.doUpdate('ff') },
    { id: 'rv.push', title: t('rv.cmd.push'), group: gRepo, keywords: 'remoto enviar publicar', when, run: () => syncBtn.value?.doPush() },
    { id: 'rv.nextDiff', title: t('rv.cmd.nextDiff'), group: gDiff, shortcut: 'F7', when, run: () => goDiff(1) },
    { id: 'rv.prevDiff', title: t('rv.cmd.prevDiff'), group: gDiff, shortcut: 'Shift+F7', when, run: () => goDiff(-1) },
    { id: 'rv.nextFile', title: t('rv.cmd.nextFile'), group: gDiff, shortcut: 'Alt+ArrowRight', when, run: () => goFile(1) },
    { id: 'rv.prevFile', title: t('rv.cmd.prevFile'), group: gDiff, shortcut: 'Alt+ArrowLeft', when, run: () => goFile(-1) },
    { id: 'rv.src.head', title: t('rv.cmd.srcHead'), group: gDiff, when, run: () => (source.value = 'head') },
    { id: 'rv.src.index', title: t('rv.cmd.srcIndex'), group: gDiff, keywords: 'stage linha line', when, run: () => (source.value = 'index') },
    { id: 'rv.src.staged', title: t('rv.cmd.srcStaged'), group: gDiff, keywords: 'unstage linha line', when, run: () => (source.value = 'staged') },
    { id: 'rv.view.split', title: t('rv.cmd.split'), group: gDiff, when, run: () => (viewMode.value = 'split') },
    { id: 'rv.view.unified', title: t('rv.cmd.unified'), group: gDiff, when, run: () => (viewMode.value = 'unified') },
    { id: 'rv.collapse', title: t('rv.cmd.collapse'), group: gDiff, when, run: () => (collapse.value = !collapse.value) },
    { id: 'rv.discard', title: t('rv.cmd.discard'), group: gFile, keywords: 'reverter revert', when: withFile, run: () => askDiscard([active.value!]) },
    { id: 'rv.copyPath', title: t('rv.cmd.copyPath'), group: gFile, when: withFile, run: () => api.copyText(active.value!) },
    { id: 'rv.fileHistory', title: t('rv.cmd.fileHistory'), group: gFile, when: withFile, run: () => ws.openTools(props.repo, 'file', active.value!, 'history') },
    { id: 'rv.blame', title: t('rv.cmd.blame'), group: gFile, keywords: 'autoria author', when: withFile, run: () => ws.openTools(props.repo, 'file', active.value!, 'blame') },
  ];
}

// --- incluir / remover do commit (stage) ---------------------------------------------------
async function act(fn: () => Promise<void>): Promise<void> {
  try {
    await fn();
  } catch (e) {
    error.value = errMsg(e);
  }
  await refresh(true);
}

/** Inclui os caminhos no commit (git add) ou os remove (git restore --staged). Cópias rasas: Proxy do Vue não passa pelo IPC. */
function onToggle(paths: string[], include: boolean): Promise<void> {
  return act(async () => {
    if (include) {
      await api.stageFiles(props.repo.path, [...paths]);
    } else {
      const all = paths.flatMap((p) => {
        const o = byPath.value.get(p)?.origPath;
        return o ? [p, o] : [p];
      });
      await api.unstageFiles(props.repo.path, all);
    }
  });
}

/** Soltar arquivos sobre um grupo: "Alterações" inclui no commit; "Não versionados" tira do stage os arquivos novos. */
/** Arrastar para um grupo (#412): soltar em "No commit" inclui; em "Fora do commit" ou "Novos", tira do commit (o Git decide em qual dos dois cai). */
function onMove(paths: string[], target: ChangeGroup): Promise<void> | void {
  const want = target === 'staged';
  const todo = paths.filter((p) => {
    const e = byPath.value.get(p);
    return e && (want ? checkState(e) !== 'checked' : checkState(e) !== 'unchecked');
  });
  return todo.length ? onToggle(todo, want) : undefined;
}

const commitForm = ref<InstanceType<typeof CommitForm> | null>(null);
/** Os comandos de fixup (#300) abrem o painel de commit, se estiver fechado, e falam com ele. */
function withCommitForm(fn: (f: InstanceType<typeof CommitForm>) => void): void {
  showCommit.value = true;
  void nextTick(() => commitForm.value && fn(commitForm.value));
}

async function onCommitted(_hash: string, push?: boolean): Promise<void> {
  ws.bump(props.repo.id); // atualiza também o grafo
  // "Commit e push" (#412): o mesmo push do cabeçalho (sem upstream, ele pergunta para onde publicar)
  if (push) {
    await refresh();
    await syncBtn.value?.doPush();
  }
}

// --- abrir no terminal / no editor ------------------------------------------------------------
async function openTool(which: 'terminal' | 'editor'): Promise<void> {
  try {
    const r = await (which === 'terminal' ? api.openInTerminal : api.openInEditor)(props.repo.path, chosen(which));
    showNotice(t(which === 'terminal' ? 'rv.terminalOpened' : 'rv.editorOpened', { app: r.app }));
  } catch (e) {
    error.value = errMsg(e);
  }
}

// --- caminho do repositório: copiar e abrir a pasta; menu "mais ações" da janela estreita --------------------
/** "Caminho copiado" (região viva) por 2 s depois de copiar. */
const pathCopied = ref(false);
let pathTimer: ReturnType<typeof setTimeout> | undefined;
async function copyRepoPath(): Promise<void> {
  try {
    await api.copyText(props.repo.path);
    pathCopied.value = true;
    clearTimeout(pathTimer);
    pathTimer = setTimeout(() => (pathCopied.value = false), 2000);
  } catch (e) {
    error.value = errMsg(e);
  }
}
async function openRepoFolder(): Promise<void> {
  const err = await api.openPath(props.repo.path, '');
  if (err) error.value = err;
}
const more = ref<{ x: number; y: number } | null>(null);
/** Os botões de sincronizar do cabeçalho ficam desligados enquanto o SyncButton trabalha (um por vez). */
const syncBusy = computed(() => !!syncBtn.value?.busy);
/** "Stash" do cabeçalho: guarda todas as alterações (com os arquivos novos), avisa e as telas do repositório leem de novo. */
const stashing = ref(false);
async function quickStash(): Promise<void> {
  if (stashing.value) return;
  stashing.value = true;
  try {
    const e = await api.createStash(props.repo.path, { message: '', includeUntracked: true, keepIndex: false });
    showNotice(t('stash.savedAs', { name: e.message }));
    await onBranchChanged();
  } catch (err) {
    showNotice(errMsg(err));
  } finally {
    stashing.value = false;
  }
}
const moreItems = computed<MenuItem[]>(() => [
  // abaixo de 800 px as ações do cabeçalho moram aqui
  ...(headBand.value === 'narrow'
    ? [
        { id: 'pull', label: t('rv.pull'), disabled: !sync.value?.upstream || syncBusy.value },
        { id: 'push', label: t('rv.push'), disabled: syncBusy.value || !branch.value },
        { id: 'fetch', label: t('rv.fetch'), disabled: syncBusy.value },
        { id: 'stash', label: t('rv.stash'), disabled: !entries.value.length || stashing.value },
        { id: 'sep-sync', separator: true } as MenuItem,
      ]
    : []),
  { id: 'refresh', label: t('rv.refresh') },
  { id: 'terminal', label: t('rv.terminal') },
  { id: 'editor', label: t('rv.editor') },
  { id: 'copy', label: t('rv.copyPath') },
  { id: 'folder', label: t('rv.openFolder') },
]);
// --- menu ··· da barra do diff (#412) --------------------------------------------------------
const diffMore = ref<{ x: number; y: number } | null>(null);
const diffMoreItems = computed<MenuItem[]>(() => {
  const items: MenuItem[] = [];
  if (active.value) {
    const where = [t('rv.fileOf', { i: activeIndex.value + 1, n: ordered.value.length })];
    where.push(curDiff.value >= 0 ? t('rv.diffOf', { i: curDiff.value + 1, n: diffCount.value }) : t('rv.diffCount', { n: diffCount.value }));
    items.push({ id: 'where', label: where.join(' · '), disabled: true });
  }
  items.push(
    { id: 'prevFile', label: t('rv.prevFileTip'), disabled: !nav.value.prevFile },
    { id: 'nextFile', label: t('rv.nextFileTip'), disabled: !nav.value.nextFile },
    { id: 'prevDiff', label: t('rv.prevDiffTip'), disabled: !nav.value.prevDiff },
    { id: 'nextDiff', label: t('rv.nextDiffTip'), disabled: !nav.value.nextDiff },
    { id: 's-src', separator: true },
    ...SOURCES.map((o) => ({ id: `src:${o.id}`, label: `${t('rv.whatToCompare')}: ${t(o.label)}`, checked: source.value === o.id })),
  );
  if (showSplit.value) items.push({ id: 's-opt', separator: true }, { id: 'collapse', label: t('rv.collapseUnchanged'), checked: collapse.value });
  return items;
});
function openDiffMore(ev: MouseEvent): void {
  const r = (ev.currentTarget as HTMLElement).getBoundingClientRect();
  diffMore.value = { x: Math.max(8, r.right - 280), y: r.bottom + 4 };
}
function onDiffMore(id: string): void {
  diffMore.value = null;
  if (id === 'prevFile' || id === 'nextFile') void goFile(id === 'prevFile' ? -1 : 1);
  else if (id === 'prevDiff' || id === 'nextDiff') void goDiff(id === 'prevDiff' ? -1 : 1);
  else if (id === 'collapse') collapse.value = !collapse.value;
  else if (id.startsWith('src:')) source.value = id.slice(4) as Source;
}

function openMore(ev: MouseEvent): void {
  const r = (ev.currentTarget as HTMLElement).getBoundingClientRect();
  more.value = { x: Math.max(8, r.right - 200), y: r.bottom + 4 };
}
function onMore(id: string): void {
  more.value = null;
  if (id === 'pull') void syncBtn.value?.doUpdate('ff');
  else if (id === 'push') void syncBtn.value?.doPush();
  else if (id === 'fetch') void syncBtn.value?.doFetch();
  else if (id === 'stash') void quickStash();
  else if (id === 'refresh') void refresh();
  else if (id === 'terminal' || id === 'editor') void openTool(id);
  else if (id === 'copy') void copyRepoPath();
  else if (id === 'folder') void openRepoFolder();
}
onBeforeUnmount(() => clearTimeout(pathTimer));

// --- aviso com "Desfazer" -------------------------------------------------------------------
/** A branch mudou (troca, criação, merge, pull...): recarrega tudo e avisa o grafo e as ferramentas. */
async function onBranchChanged(): Promise<void> {
  await refresh();
  ws.bump(props.repo.id);
  // depois de trocar de branch, de um push ou de um pull: o PR e a CI podem ter mudado (#312)
  void prBadge.value?.refresh();
  // depois de um merge ou pull, branches que já entraram na base: a dica oferece limpar (#297)
  void tips.offerMerged(props.repo, () => {
    tips.close();
    ws.openTools(props.repo, 'cleanup');
  });
}
/** Merge, rebase ou pull parou por conflitos: o rebase em andamento tem a própria faixa; o merge vai para a tela de conflitos. */
async function onBranchConflict(): Promise<void> {
  await onBranchChanged();
  if (!rebase.value?.inProgress) ws.open('merge', props.repo);
}

/** Os avisos na tela, do mais novo ao mais antigo; cada um some sozinho em 20 s. */
const notices = shallowRef<Notice[]>([]);
const noticeTimers = new Set<ReturnType<typeof setTimeout>>();
let noticeId = 0;
function closeNotice(id: number): void {
  notices.value = notices.value.filter((n) => n.id !== id);
}
function showNotice(text: string, undo?: () => Promise<void>): void {
  const id = ++noticeId;
  notices.value = pushNotice(notices.value, { id, text, undo });
  const timer = setTimeout(() => {
    noticeTimers.delete(timer);
    closeNotice(id);
  }, 20_000);
  noticeTimers.add(timer);
}
async function runUndo(n: Notice): Promise<void> {
  closeNotice(n.id);
  if (n.undo) await act(n.undo);
}

// --- descarte por linha / bloco ---------------------------------------------------------------
async function onDiscardLines(p: { content: string; what: 'linha' | 'bloco' }): Promise<void> {
  const path = active.value;
  const before = sides.value?.newText;
  if (!path || before === undefined) return;
  const enc = sides.value?.encoding; // grava na MESMA codificação em que o arquivo foi lido
  await act(() => api.writeWorkingFile(props.repo.path, path, p.content, enc));
  showNotice(t(p.what === 'linha' ? 'rv.discardedLine' : 'rv.discardedBlock', { path }), () => api.writeWorkingFile(props.repo.path, path, before, enc));
}

// --- stage por linha / bloco (grava só o índice; o disco não muda) -------------------------------
async function onStageLines(p: { content: string; what: 'linha' | 'bloco'; direction: 'stage' | 'unstage' }): Promise<void> {
  const path = active.value;
  const s = sides.value;
  if (!path || !s) return;
  // versão do índice ANTES da mudança, para o "Desfazer": no stage é o lado esquerdo; no unstage, o direito
  const before = p.direction === 'stage' ? s.oldText : s.newText;
  const enc = s.encoding;
  await act(() => api.writeIndexContent(props.repo.path, path, p.content, enc));
  showNotice(
    t(p.what === 'linha' ? (p.direction === 'stage' ? 'rv.stagedLine' : 'rv.unstagedLine') : p.direction === 'stage' ? 'rv.stagedBlock' : 'rv.unstagedBlock', { path }),
    () => api.writeIndexContent(props.repo.path, path, before, enc),
  );
}

// --- descarte de arquivos inteiros -----------------------------------------------------------
const confirm = ref<{ title: string; lines: string[]; label: string; run: () => Promise<void> } | null>(null);

/** Pergunta antes, ou faz direto se a pessoa desligou esta confirmação (a cópia e o Desfazer continuam). */
function askDiscard(paths: string[]): void {
  const files = paths.map((p) => byPath.value.get(p)).filter((e): e is FileEntry => !!e);
  const n = files.length;
  if (!n) return;
  const anyNew = files.some(isUntracked);
  const anyTracked = files.some((e) => !isUntracked(e));
  const anyStaged = files.some(hasStaged);
  confirm.value = {
    title: n === 1 ? t('rv.discard.titleOne') : t('rv.discard.titleMany', { n }),
    lines: [
      n === 1 ? files[0]!.path : t('rv.discard.nFiles', { n }),
      ...(anyTracked ? [anyStaged ? t('rv.discard.backStaged') : t('rv.discard.back')] : []),
      ...(anyNew ? [t('rv.discard.newDeleted')] : []),
      t('rv.discard.backup'),
    ],
    label: t('rv.discard.label'),
    run: async () => {
      const done: { path: string; backup: string }[] = [];
      let failed = '';
      for (const f of files) {
        try {
          const r = await api.discardFile(props.repo.path, f.path, 'all');
          if (r.backup) done.push({ path: f.path, backup: r.backup });
        } catch (e) {
          failed = errMsg(e);
          break;
        }
      }
      if (failed) error.value = failed;
      showNotice(
        n === 1 ? t('rv.discard.doneOne') : t('rv.discard.doneMany', { n }),
        done.length
          ? async () => {
              for (const d of done) await api.restoreBackup(props.repo.path, d.path, d.backup);
            }
          : undefined,
      );
      await refresh(true);
    },
  };
  if (!asksBefore('discard')) void runConfirm();
}

async function runConfirm(): Promise<void> {
  const c = confirm.value;
  confirm.value = null;
  await c?.run();
}

// --- menu de contexto (botão do meio ou direito) --------------------------------------------
const menu = ref<{ x: number; y: number; paths: string[] } | null>(null);

const menuItems = computed<MenuItem[]>(() => {
  const m = menu.value;
  if (!m) return [];
  const files = m.paths.map((p) => byPath.value.get(p)).filter((e): e is FileEntry => !!e);
  const n = files.length;
  const allNew = files.every(isUntracked);
  const anyOut = files.some((e) => checkState(e) !== 'checked');
  const anyIn = files.some(hasStaged);
  const single = n === 1 ? files[0]! : null;
  const isDir = !!single?.path.endsWith('/');
  const ext = single && !isDir && single.path.includes('.') ? single.path.slice(single.path.lastIndexOf('.')) : '';
  const many = n > 1;
  const items: MenuItem[] = [
    {
      id: 'discard',
      danger: true,
      label: allNew
        ? many ? t('rv.menu.deleteNew', { n }) : t('rv.menu.discardNew')
        : many ? t('rv.discard.titleMany', { n }).replace(/\?$/, '…') : t('rv.menu.discard'),
    },
    { id: 's1', separator: true },
  ];
  if (anyOut) items.push({ id: 'include', label: many ? t('rv.menu.include') : t('rv.menu.includeOne') });
  if (anyIn) items.push({ id: 'exclude', label: many ? t('rv.menu.exclude') : t('rv.menu.excludeOne') });
  if (allNew) {
    items.push({ id: 's2', separator: true }, { id: 'ignore', label: t('rv.menu.ignore') });
    if (ext) items.push({ id: 'ignoreExt', label: t('rv.menu.ignoreExt', { ext }) });
  }
  items.push(
    { id: 's3', separator: true },
    { id: 'copyPath', label: many ? t('rv.menu.copyPaths') : t('rv.menu.copyPath') },
    { id: 'copyName', label: many ? t('rv.menu.copyNames') : t('rv.menu.copyName') },
  );
  if (single) {
    if (!allNew && !isDir) items.push({ id: 'history', label: t('rv.menu.history') }, { id: 'blame', label: t('rv.menu.blame') }, { id: 's4', separator: true });
    items.push({ id: 'searchHere', label: isDir ? t('rv.menu.searchDir') : t('rv.menu.searchFile') }, { id: 'reveal', label: t('rv.menu.reveal') }, { id: 'open', label: t('rv.menu.open'), disabled: isDir });
  }
  return items;
});

async function onMenu(id: string): Promise<void> {
  const m = menu.value;
  menu.value = null;
  if (!m) return;
  const paths = m.paths;
  const names = paths.map((p) => p.replace(/\/$/, '').split('/').pop() ?? p);
  try {
    switch (id) {
      case 'discard':
        return askDiscard(paths);
      case 'include':
        return await onToggle(paths.filter((p) => { const e = byPath.value.get(p); return e && checkState(e) !== 'checked'; }), true);
      case 'exclude':
        return await onToggle(paths.filter((p) => { const e = byPath.value.get(p); return e && hasStaged(e); }), false);
      case 'ignore':
        for (const p of paths) await api.addToGitignore(props.repo.path, '/' + p);
        return await refresh();
      case 'ignoreExt': {
        const p = paths[0]!;
        await api.addToGitignore(props.repo.path, '*' + p.slice(p.lastIndexOf('.')));
        return await refresh();
      }
      case 'copyPath':
        return await api.copyText(paths.join('\n'));
      case 'copyName':
        return await api.copyText(names.join('\n'));
      case 'history':
        return ws.openTools(props.repo, 'file', paths[0]!, 'history');
      case 'blame':
        return ws.openTools(props.repo, 'file', paths[0]!, 'blame');
      case 'searchHere': {
        // "Pesquisar aqui": abre a janela de pesquisa já limitada a este arquivo ou a esta pasta
        const p = paths[0]!;
        return search.open(props.repo, '', p.endsWith('/') ? { folder: p.replace(/\/+$/, ''), include: '' } : { include: maskForPath(p), folder: '' });
      }
      case 'reveal':
        return await api.showItemInFolder(props.repo.path, paths[0]!);
      case 'open': {
        const err = await api.openPath(props.repo.path, paths[0]!);
        if (err) error.value = err;
      }
    }
  } catch (e) {
    error.value = errMsg(e);
  }
}

/** Busca automática no remoto (se ligada e se já passou o intervalo). Só relê o resumo do indicador, não a tela toda, e só se trouxe resultado. */
async function maybeAutoFetch(): Promise<void> {
  const path = props.repo.path;
  const before = sync.value;
  if (!(await autoFetch(path, sync.value?.lastFetch))) return;
  const [fresh, cmp] = await Promise.all([api.getRepoSummary(path).catch(() => null), api.compareWithBase(path).catch(() => null)]);
  if (path !== props.repo.path) return;
  if (fresh) sync.value = fresh;
  base.value = cmp;
  // com o app em segundo plano, avisa que chegaram commits novos para a branch atual
  const n = newCommitsFromFetch(before, fresh);
  if (n > 0) void notifyUser({ title: t('notif.newCommitsTitle', { repo: props.repo.name }), body: t('notif.newCommits', { n, branch: fresh?.branch ?? '' }) });
}

const onFocus = () => void refresh().then(maybeAutoFetch);
let offCommands: (() => void) | undefined;
let autoFetchTimer: ReturnType<typeof setInterval> | undefined;

onMounted(() => {
  void refresh().then(maybeAutoFetch);
  window.addEventListener('focus', onFocus);
  autoFetchTimer = setInterval(() => {
    // com as notificações ligadas a busca continua com a janela em segundo plano: é quando o aviso serve
    if (document.visibilityState === 'visible' || notificationsEnabled.value) void maybeAutoFetch();
  }, AUTO_FETCH_TICK_MS);
  offCommands = cmds.register(repoCommands);
});
onBeforeUnmount(() => {
  window.removeEventListener('focus', onFocus);
  clearInterval(autoFetchTimer);
  offCommands?.();
  noticeTimers.forEach((timer) => clearTimeout(timer));
});
watch(() => ws.versions[props.repo.id], () => void refresh());
</script>

<template>
  <div ref="rootEl" class="rv">
    <Teleport defer :to="`[data-rvh='${repo.id}']`">
    <header ref="headEl" class="rv__head" :data-band="headBand">
      <div class="rv__top">
        <div class="rv__id">
          <!-- o nome copia o caminho (que está na dica): o cabeçalho é uma linha só -->
          <GnButton variant="ghost" size="sm" class="rv__name" data-testid="repo-path" :aria-label="t('rv.pathCopyAria', { path: repo.path })" @click="copyRepoPath">
            <strong>{{ repo.name }}</strong><GnTooltip :text="repo.path" />
          </GnButton>
          <span class="rv__copied" role="status" data-testid="path-copied"><Transition name="gn-list"><span v-if="pathCopied" class="rv__copiedtxt">{{ t('rv.pathCopied') }}</span></Transition></span>
          <BranchPicker :repo="repo" :branch="branch" :sync="sync" :base="base" @changed="onBranchChanged" @notice="showNotice($event)" @conflict="onBranchConflict" />
          <SyncButton ref="syncBtn" :repo="repo" :sync="sync" :base="base" @changed="onBranchChanged" @notice="showNotice($event)" @conflict="onBranchConflict" />
          <PrBadge ref="prBadge" :repo="repo" :branch="branch" />
          <GnBadge v-if="repo.isWsl">WSL2</GnBadge>
        </div>
        <!-- ações do repositório: ícone + texto (o texto some abaixo de 1100 px; abaixo de 800 px o grupo vai para o menu "mais") -->
        <div class="rv__btns" role="toolbar" :aria-label="t('rv.actions')" data-testid="repo-actions">
          <GnButton size="sm" variant="ghost" :disabled="!sync?.upstream || !!syncBusy" :aria-label="t('rv.pull')" data-testid="head-pull" @click="syncBtn?.doUpdate('ff')"><GnIcon name="pull" /><span class="rv__lbl">{{ t('rv.pull') }}</span><GnTooltip :text="t('rv.pullTip')" /></GnButton>
          <GnButton size="sm" variant="ghost" :disabled="!!syncBusy || !branch" :aria-label="t('rv.push')" data-testid="head-push" @click="syncBtn?.doPush()"><GnIcon name="push" /><span class="rv__lbl">{{ t('rv.push') }}</span><GnTooltip :text="t('rv.pushTip')" /></GnButton>
          <GnButton size="sm" variant="ghost" :disabled="!!syncBusy" :aria-label="t('rv.fetch')" data-testid="head-fetch" @click="syncBtn?.doFetch()"><GnIcon name="refresh" /><span class="rv__lbl">{{ t('rv.fetch') }}</span><GnTooltip :text="t('rv.fetchTip')" /></GnButton>
          <GnButton size="sm" variant="ghost" :disabled="!entries.length || stashing" :aria-label="t('rv.stash')" data-testid="head-stash" @click="quickStash"><GnIcon name="stash" /><span class="rv__lbl">{{ t('rv.stash') }}</span><GnTooltip :text="t('rv.stashTip')" /></GnButton>
          <span class="rv__sep" aria-hidden="true" />
          <GnIconButton icon="terminal" :label="t('rv.terminal')" :title="t('rv.terminalTip')" data-testid="open-terminal" @click="openTool('terminal')" />
          <GnIconButton icon="code" :label="t('rv.editor')" :title="t('rv.editorTip')" data-testid="open-editor" @click="openTool('editor')" />
        </div>
        <GnIconButton class="rv__more" icon="more" :label="t('rv.moreActions')" aria-haspopup="menu" data-testid="more-actions" @click="openMore" />
      </div>
    </header>

    <p v-if="error" class="rv__error">{{ error }}</p>
    <!-- região viva sempre presente: o leitor de tela anuncia só o aviso que entrou -->
    <TransitionGroup name="gn-list" tag="div" class="rv__notices gn-list" role="status" aria-atomic="false" data-testid="notices">
      <div v-for="n in notices" :key="n.id" class="rv__notice">
        <span>{{ n.text }}</span>
        <GnButton v-if="n.undo" size="sm" tone="warn" @click="runUndo(n)">{{ t('rv.undo') }}</GnButton>
        <GnIconButton icon="x" :label="t('home.close')" @click="closeNotice(n.id)" />
      </div>
    </TransitionGroup>
    </Teleport>

    <div class="rv__main">
      <ToolStripe side="left" :items="leftStripe" @toggle="onStripe" />
      <div ref="bodyEl" class="rv__body" :data-band="bodyBand" :style="{ gridTemplateColumns: columns }">
        <aside v-show="showFiles" class="rv__files">
          <ChangesTree
            :entries="entries"
            :conflicted="conflicted"
            :active-path="active"
            :loading="!ready"
            :expected="expected"
            @open="open"
            @toggle="onToggle"
            @move="onMove"
            @menu="menu = $event"
            @discard="askDiscard"
            @resolve="ws.open('merge', repo)"
          />
        </aside>

        <main ref="diffEl" class="rv__diff" :data-band="diffBand">
          <!-- barra do diff (#412): o arquivo, +/−, lado a lado ou unificado em ícones; navegar, o que comparar e recolher iguais no menu ··· -->
          <div class="rv__toolbar" data-testid="diff-bar">
            <template v-if="active && activeEntry">
              <GnStatusLetter :letter="statusLetter(activeEntry)" />
              <span class="rv__file" data-testid="diff-file">{{ activeEntry.path }}<GnTooltip :text="`${activeEntry.path}\n${statusLabel(statusLetter(activeEntry))} · ${stateText(activeEntry)}`" /></span>
              <span v-if="diffStats" class="stat stat--add" :aria-label="t('rv.added', { n: diffStats.added })">+{{ diffStats.added }}</span>
              <span v-if="diffStats" class="stat stat--del" :aria-label="t('rv.removed', { n: diffStats.removed })">−{{ diffStats.removed }}</span>
              <GnBadge v-if="checkState(activeEntry) === 'partial'" tone="warn">{{ t('tree.partialTag') }}</GnBadge>
              <span v-if="source !== 'head'" class="rv__src" data-testid="diff-source">{{ t(SOURCES.find((o) => o.id === source)!.label) }}<GnTooltip :text="t(SOURCES.find((o) => o.id === source)!.hint)" /></span>
            </template>
            <span v-else class="muted">{{ t('rv.selectFile') }}</span>
            <span class="spacer" />
            <GnSegmented v-model="viewMode" :options="viewOptions" :aria-label="t('rv.viewMode')" data-testid="diff-mode" />
            <GnIconButton icon="more" :label="t('rv.diffMore')" aria-haspopup="menu" data-testid="diff-more" @click="openDiffMore" />
          </div>

          <div v-if="!active || !activeEntry" class="muted placeholder">{{ t('rv.selectFile') }}</div>
          <template v-else>
            <div class="rv__diffbody">
              <SideBySideDiff
                v-if="showSplit && sides"
                ref="splitRef"
                :old-text="sides.oldText"
                :new-text="sides.newText"
                :can-discard="source !== 'staged' && !sides.invalid"
                :stage-action="sides.invalid ? null : stageAction"
                :collapse="collapse"
                :old-label="labels[0]!"
                :new-label="labels[1]!"
                @discard="onDiscardLines"
                @stage-lines="onStageLines"
                @stats="stats = $event"
                @current="curDiff = $event"
              />
              <DiffView v-else ref="unifiedRef" :diff="diffText || t('rv.noDiff')" @current="curDiff = $event" />
            </div>
          </template>
        </main>

        <aside v-show="showCommit" class="rv__commit">
          <CommitForm ref="commitForm" :repo-path="repo.path" :branch="branch" :staged-count="stagedCount" @committed="onCommitted" />
        </aside>
      </div>
      <ToolStripe side="right" :items="rightStripe" @toggle="onStripe" />
    </div>

    <GitLogPanel v-model:open="showLog" :repo-path="repo.path" />

    <ContextMenu v-if="menu" :x="menu.x" :y="menu.y" :items="menuItems" @select="onMenu" @close="menu = null" />
    <ContextMenu v-if="more" :x="more.x" :y="more.y" :items="moreItems" @select="onMore" @close="more = null" />
    <ContextMenu v-if="diffMore" :x="diffMore.x" :y="diffMore.y" :items="diffMoreItems" focus-first @select="onDiffMore" @close="diffMore = null" />
    <ConfirmDialog
      v-if="confirm"
      :title="confirm.title"
      :lines="confirm.lines"
      :confirm-label="confirm.label"
      danger
      @confirm="runConfirm"
      @cancel="confirm = null"
    />
  </div>
</template>

<style scoped lang="scss">
.rv {
  display: flex;
  flex-direction: column;
  height: 100%;
  // cabeçalho comum às visões (#411): uma linha só, acima das abas
  &__head { display: flex; flex-direction: column; padding: 8px 14px; border-bottom: 1px solid var(--gn-border); background: var(--gn-bg); }
  &__top { display: flex; align-items: center; gap: 6px 12px; min-width: 0; min-height: 28px; } // a altura com o botão de sincronizar, que só chega depois da leitura
  &__id {
    display: flex; align-items: center; gap: 8px; min-width: 0; flex: 1 1 380px;
    // na janela mínima o que não cabe é cortado com reticências (a branch e um nome de repositório comprido, que fica inteiro na dica); o botão de
    // sincronização e a marca WSL2 ficam inteiros
    > :deep(.gn-badge) { flex-shrink: 0; }
    > :deep(.ss) { flex-shrink: 0; }
  }
  // o nome é um botão que copia o caminho; parece título, não botão
  &__name.gn-btn {
    flex-shrink: 1; min-width: 72px; max-width: 40%; padding: 0 4px; height: 28px; font-size: 15px; font-weight: 700; color: var(--gn-text);
    strong { display: block; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 700; }
  }
  &__btns { display: flex; align-items: center; gap: 2px; flex-shrink: 0; margin-left: auto; }
  &__sep { width: 1px; height: 18px; margin: 0 6px; background: var(--gn-border); }
  &__more { flex-shrink: 0; }
  &__copied { font-size: 11px; color: var(--gn-success); white-space: nowrap; &:empty { display: none; } }
  // pela largura do CABEÇALHO (width-core.ts): compacto = só o ícone (o nome continua no `aria-label` e no tooltip); estreito = menu "mais"
  &__head:not([data-band='wide']) &__lbl { display: none; }
  &__head[data-band='narrow'] &__btns { display: none; }
  // barra do diff: no estreito saem o +/− e a origem; o caminho encolhe com reticências
  &__diff[data-band='narrow'] &__toolbar :is(.stat, .rv__src) { display: none; }
  &__error { margin: 0; padding: 6px 14px; color: var(--gn-danger); background: color-mix(in srgb, var(--gn-danger) 10%, transparent); white-space: pre-wrap; }
  &__copiedtxt { display: inline-block; white-space: nowrap; }
  &__notices { flex: none; }
  &__notice {
    display: flex; align-items: center; gap: 8px; padding: 5px 14px;
    background: color-mix(in srgb, var(--gn-accent) 14%, transparent); border-bottom: 1px solid var(--gn-border);
    > span { flex: 1; }
  }
  &__main { flex: 1; min-height: 0; display: flex; }
  &__body { flex: 1; min-width: 0; min-height: 0; display: grid; }
  &__files { border-right: 1px solid var(--gn-border); min-width: 0; min-height: 0; overflow: hidden; }
  &__diff { display: flex; flex-direction: column; min-width: 0; min-height: 0; }
  &__toolbar {
    display: flex; align-items: center; gap: 8px; min-height: 40px; padding: 5px 10px; white-space: nowrap;
    border-bottom: 1px solid var(--gn-border); background: var(--gn-surface);
    > * { flex-shrink: 0; }
    > .rv__file { flex-shrink: 1; }
  }
  &__file { min-width: 0; font-family: var(--gn-mono); font-size: 13px; font-weight: 600; color: var(--gn-text); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  &__src { font-size: 11px; color: var(--gn-muted); padding: 1px 6px; border: 1px solid var(--gn-border); border-radius: var(--gn-radius-sm); }
  &__diffbody { flex: 1; min-height: 0; overflow: auto; }
  &__commit { border-left: 1px solid var(--gn-border); overflow: auto; min-width: 0; }
}
.stat { font-family: var(--gn-mono); font-size: 12px; &--add { color: var(--gn-success); } &--del { color: var(--gn-danger); } }
.spacer { flex: 1; }
.muted { color: var(--gn-muted); font-size: 12px; }
.placeholder { padding: 40px; text-align: center; }
</style>
