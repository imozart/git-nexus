<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, triggerRef, watch } from 'vue';
import { GnBadge, GnButton, GnDialog, GnIcon, GnIconButton, GnSegmented, GnSkeleton, GnTooltip, rowsThatFit } from '@git-nexus/ui-kit';
import { createGraphBuilder, filterBreaksGraph, parseFixupSubject, wantsCommitGraph, type HistoryFilter, type CommitInfo, type FileAtRevision, type GraphRow, type HistoryHit, type HistoryQuery, type RepoSummary, type RepositoryMeta } from '@git-nexus/git-core/pure';
import { api, errMsg } from '../api';
import { asksBefore } from '../prefs';
import { useWorkspaceStore } from '../stores/workspace';
import { useBand } from '../use-element-width';
import { GRAPH_LIMITS } from '../width-core';
import { dateLocale, t, type MessageKey } from '../i18n';
import { KIND_KEY, KIND_TONE, kindNumbers, rangerFor } from '../history-search-core';
import {
  COLUMN_DEFAULT, COLUMN_IDS, COLUMN_MAX, COLUMN_MIN, LANE_COLORS, ROW_HEIGHT,
  abbreviateChips, avatarOf, clampWidth, commitState, fitColumns, gridTemplate, laneMetrics, nearEnd, parseColumnPrefs, parseDensity, parseRefs, scrollToRow, visibleRange,
  type ColumnId, type ColumnPrefs, type Density, type RefChip,
} from '../graph-core';
import { parseGraphFilter } from '../graph-filter-core';
import { SPLIT_LIMITS, Visited, clampSize, parseSplit, resized, withOrient, type SplitPrefs } from '../commit-detail-core';
import { useCommandsStore } from '../stores/commands';
import { agoText } from '../sync';
import { theme } from '../theme';
import CommitDetailPane from '../components/CommitDetailPane.vue';
import ComparePanel from '../components/ComparePanel.vue';
import ConfirmDialog from '../components/ConfirmDialog.vue';
import ConflictForecast from '../components/ConflictForecast.vue';
import CodeEditor from '../components/CodeEditor.vue';
import ContextMenu, { type MenuItem } from '../components/ContextMenu.vue';
import GraphFilters from '../components/GraphFilters.vue';
import HistorySearch from '../components/HistorySearch.vue';
import SyncIndicator from '../components/SyncIndicator.vue';

const props = defineProps<{ repo: RepositoryMeta }>();
const ws = useWorkspaceStore();

// --- o histórico, página a página -----------------------------------------------------------------------------------------------------------------------------------
// A primeira página (200) aparece logo; o resto vem ao rolar. O traçado das lanes é calculado aos poucos (`createGraphBuilder`), nunca de uma vez.
const PAGE_FIRST = 200;
const PAGE = 2000;
const RELOAD_MAX = 4000;
const commits = shallowRef<CommitInfo[]>([]);
const rows = shallowRef<GraphRow[]>([]);
/** Selo "fixup de abc1234" (#300): o alvo é o commit mais novo, abaixo do fixup, com aquele assunto (ou aquele hash), como o Git procura. */
const fixupTargets = computed(() => {
  const out = new Map<string, { kind: string; target: string }>();
  const list = commits.value;
  list.forEach((c, i) => {
    const fx = parseFixupSubject(c.subject);
    if (!fx) return;
    let target = '';
    for (let j = i + 1; j < list.length && !target; j++) {
      const o = list[j]!;
      if (o.subject === fx.target || (/^[0-9a-f]{4,64}$/i.test(fx.target) && o.hash.startsWith(fx.target.toLowerCase()))) target = o.shortHash;
    }
    out.set(c.hash, { kind: fx.kind, target });
  });
  return out;
});
const lanes = ref(1);
const hasMore = ref(false);
const error = ref('');
const loading = ref(true); // a carga começa ao montar: sem um quadro de "sem commits" antes dela
const selectedHash = ref('');
/** O filtro do Grafo (branches, autor, período, pasta, merges...), lembrado por repositório. Vale no Git, não aqui: a lista é recarregada com ele. */
const FILTER_KEY = `gitnexus.graphFilter.${props.repo.id}`;
const filter = ref<HistoryFilter>(parseGraphFilter(localStorage.getItem(FILTER_KEY)));
/** Autor e "sem merges" tiram commits do meio sem religar os pais: a lista os mostra sem o traçado (como o resultado de uma busca). */
const broken = computed(() => filterBreaksGraph(filter.value));
/** Quantos commits o filtro mostra e quantos o repositório tem ("N de M"). */
const counts = ref<{ count: number; total: number } | null>(null);
/** O filtro como objeto simples (o IPC não leva o proxy reativo). */
const plainFilter = (): HistoryFilter => JSON.parse(JSON.stringify(filter.value)) as HistoryFilter;
let builder = createGraphBuilder();
let generation = 0;
let loadingMore = false;

/** Quem é remoto (origin...) para os chips, e o estado do branch atual em relação ao remoto (↑ ↓ na linha do HEAD). */
const remotes = ref<string[]>(['origin']);
const summary = ref<RepoSummary | null>(null);

async function load(reset = false): Promise<void> {
  const mine = ++generation;
  loading.value = true;
  error.value = '';
  try {
    // recarregar depois de uma ação não joga a pessoa de volta ao topo: refaz o que já estava carregado (até um limite), a primeira vez só a primeira página
    const want = reset ? PAGE_FIRST : Math.min(Math.max(commits.value.length, PAGE_FIRST), RELOAD_MAX);
    const page = await api.getHistory(props.repo.path, want, 0, plainFilter());
    if (mine !== generation) return;
    builder = createGraphBuilder();
    if (!broken.value) builder.append(page);
    commits.value = page;
    rows.value = builder.rows;
    lanes.value = builder.lanes;
    hasMore.value = page.length >= want;
    triggerRef(rows);
    void api
      .getHistoryCount(props.repo.path, plainFilter())
      .then((c) => {
        if (mine === generation) counts.value = c;
        // repositório grande sem o commit-graph do Git: o worker o escreve uma vez, e a próxima abertura (e as próximas páginas) já vêm rápidas (#290)
        if (wantsCommitGraph(c.total)) void api.ensureCommitGraph(props.repo.path, c.total).catch(() => undefined);
      })
      .catch(() => (counts.value = null));
    void api.listBranches(props.repo.path).then((b) => b.remoteNames.length && (remotes.value = b.remoteNames)).catch(() => undefined);
    void api.getRepoSummary(props.repo.path).then((s) => (summary.value = s)).catch(() => (summary.value = null));
  } catch (e) {
    error.value = errMsg(e);
  } finally {
    if (mine === generation) loading.value = false;
  }
}

/** Próxima página, quando a rolagem chega perto do fim do que está carregado. */
async function loadMore(): Promise<void> {
  if (loadingMore || !hasMore.value || hits.value) return;
  loadingMore = true;
  const mine = generation;
  try {
    const page = await api.getHistory(props.repo.path, PAGE, commits.value.length, plainFilter());
    if (mine !== generation) return;
    if (!page.length) {
      hasMore.value = false;
      return;
    }
    if (!broken.value) builder.append(page);
    for (const c of page) commits.value.push(c);
    lanes.value = builder.lanes;
    hasMore.value = page.length >= PAGE;
    triggerRef(commits);
    triggerRef(rows);
  } catch (e) {
    error.value = errMsg(e);
  } finally {
    loadingMore = false;
  }
}

// --- busca na história (fase 9 da #233): o painel manda os commits achados, a lista os mostra ------------------------
/** Resultado da busca (sem o desenho do grafo: o conjunto filtrado não forma linhas contínuas). `null` = nenhuma busca na tela. */
const hits = ref<HistoryHit[] | null>(null);
/** O pedido da busca que está na tela: o destaque do diff usa o mesmo texto e as mesmas opções. */
const active = ref<HistoryQuery | null>(null);
const searching = ref(false);
/** Um pedido de fora (janela de pesquisa, editor, paleta) para este repositório. */
const target = computed(() => (ws.historyTarget && ws.historyTarget.repoId === props.repo.id ? ws.historyTarget : null));
const shown = computed<CommitInfo[]>(() => hits.value ?? commits.value);
const selected = computed(() => shown.value.find((c) => c.hash === selectedHash.value));
const selIndex = computed(() => (selectedHash.value ? shown.value.findIndex((c) => c.hash === selectedHash.value) : -1));
const hitOf = (c: CommitInfo | undefined): HistoryHit | undefined => (c && 'kind' in c ? (c as HistoryHit) : undefined);
const selectedHit = computed(() => hitOf(selected.value));
const ranger = computed(() => (active.value ? rangerFor(active.value) : null));
/** O selo só aparece quando a busca tem texto (uma busca só por autor ou período não tem "entrou/saiu"). */
const showKind = (h: HistoryHit): boolean => !!active.value?.text || active.value?.mode === 'range' || h.kind === 'message';
const kindText = (h: HistoryHit): string => `${t(KIND_KEY[h.kind])}${kindNumbers(h) ? ' ' + kindNumbers(h) : ''}`;
const KIND_TIP = { added: 'hs.kindTip.added', removed: 'hs.kindTip.removed', changed: 'hs.kindTip.changed', message: 'hs.kindTip.message', unknown: 'hs.kindTip.unknown' } as const;

// --- colunas, densidade e o traçado --------------------------------------------------------------------------------------------------------------------------------
const COLS_KEY = `gitnexus.graphCols.${props.repo.id}`;
const DENSITY_KEY = 'gitnexus.graphDensity';
const colPrefs = ref<ColumnPrefs>(parseColumnPrefs(localStorage.getItem(COLS_KEY)));
watch(colPrefs, (p) => localStorage.setItem(COLS_KEY, JSON.stringify(p)), { deep: true });
const density = ref<Density>(parseDensity(localStorage.getItem(DENSITY_KEY)));
watch(density, (d) => localStorage.setItem(DENSITY_KEY, d));
const rowH = computed(() => ROW_HEIGHT[density.value]);
const metrics = computed(() => laneMetrics(lanes.value));
/** Sem traçado numa busca (o conjunto achado não forma linhas contínuas): a coluna some. */
const graphW = computed(() => (hits.value || broken.value ? 0 : metrics.value.graphW));
/** Largura da área da lista (muda com a janela e com o detalhe aberto ao lado): as colunas que não cabem saem da direita para a esquerda. */
const mainW = ref(1000);
const visible = computed(() => fitColumns(colPrefs.value, graphW.value, mainW.value));
const grid = computed(() => gridTemplate(colPrefs.value, graphW.value, visible.value));
const COL_LABEL: Record<ColumnId, MessageKey> = { author: 'gv.col.author', date: 'gv.col.date', hash: 'gv.col.hash' };
const DENSITY_LABEL: Record<Density, MessageKey> = { compact: 'gv.density.compact', comfortable: 'gv.density.comfortable' };
const densityOptions = computed(() => (['compact', 'comfortable'] as Density[]).map((d) => ({ value: d, label: t(DENSITY_LABEL[d]) })));
const laneColor = (lane: number): string => LANE_COLORS[theme.value][lane % LANE_COLORS[theme.value].length]!;
const lx = (lane: number): number => lane * metrics.value.colW + metrics.value.colW / 2 + 2;
/** Curva suave entre dois pontos de lanes (cruzamentos sem quina). */
const curve = (x1: number, y1: number, x2: number, y2: number): string => (x1 === x2 ? `M${x1} ${y1}L${x2} ${y2}` : `M${x1} ${y1}C${x1} ${(y1 + y2) / 2} ${x2} ${(y1 + y2) / 2} ${x2} ${y2}`);

// redimensionar: arrastar a divisória, setas (com o foco nela) ou duplo clique (volta ao padrão)
let drag: { id: ColumnId; x: number; w: number } | null = null;
function gripDown(e: PointerEvent, id: ColumnId): void {
  drag = { id, x: e.clientX, w: colPrefs.value.widths[id] };
  (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
}
function gripMove(e: PointerEvent): void {
  if (drag) colPrefs.value.widths[drag.id] = clampWidth(drag.id, drag.w + (drag.x - e.clientX)); // a divisória fica à esquerda da coluna: arrastar para a esquerda alarga
}
const gripUp = (): void => {
  drag = null;
};
function gripKey(e: KeyboardEvent, id: ColumnId): void {
  const step = e.shiftKey ? 32 : 8;
  const d = e.key === 'ArrowLeft' ? step : e.key === 'ArrowRight' ? -step : 0;
  if (e.key === 'Home' || e.key === 'Enter') colPrefs.value.widths[id] = COLUMN_DEFAULT[id];
  else if (!d) return;
  else colPrefs.value.widths[id] = clampWidth(id, colPrefs.value.widths[id] + d);
  e.preventDefault();
}
const gripReset = (id: ColumnId): void => {
  colPrefs.value.widths[id] = COLUMN_DEFAULT[id];
};

// --- lista virtual -----------------------------------------------------------------------------------------------------------------------------------------------------
const listEl = ref<HTMLElement>();
const scrollTop = ref(0);
const viewportH = ref(600);
const range = computed(() => visibleRange(scrollTop.value, viewportH.value, rowH.value, shown.value.length));
const windowItems = computed(() => shown.value.slice(range.value.start, range.value.end));
const offsetY = computed(() => range.value.start * rowH.value);
/** Nada para mostrar ainda (primeira carga, ou busca na história sem resultado até agora): a lista mostra o formato do que vem. */
const headEl = ref<HTMLElement>();
const headBand = useBand(headEl, GRAPH_LIMITS);
const waiting = computed(() => !shown.value.length && !error.value && (hits.value ? searching.value : loading.value));
let ro: ResizeObserver | undefined;
function onScroll(): void {
  // sem requestAnimationFrame: o evento de rolagem já vem no ritmo dos quadros, e a janela precisa acompanhar mesmo com a página em segundo plano
  scrollTop.value = listEl.value?.scrollTop ?? 0;
  if (!hits.value && nearEnd(range.value, commits.value.length)) void loadMore();
}
onMounted(() => {
  void load();
  if (typeof ResizeObserver !== 'undefined' && listEl.value) {
    ro = new ResizeObserver(() => {
      viewportH.value = listEl.value?.clientHeight ?? 600;
      mainW.value = listEl.value?.clientWidth ?? 1000;
    });
    ro.observe(listEl.value);
  }
});
onBeforeUnmount(() => {
  ro?.disconnect();
});
watch(() => ws.versions[props.repo.id], () => load());
// mudar o filtro: grava e recomeça da primeira página
watch(
  filter,
  (v) => {
    if (Object.keys(v).length) localStorage.setItem(FILTER_KEY, JSON.stringify(v));
    else localStorage.removeItem(FILTER_KEY);
    selectedHash.value = '';
    void load(true);
  },
  { deep: true },
);
// mudar a lista (busca na história ou voltar dela) começa do topo
watch(hits, () => {
  if (listEl.value) listEl.value.scrollTop = 0;
  scrollTop.value = 0;
});

function reveal(index: number): void {
  const el = listEl.value;
  if (!el || index < 0) return;
  const to = scrollToRow(index, el.scrollTop, el.clientHeight, rowH.value);
  if (to !== null) {
    el.scrollTop = to;
    scrollTop.value = to;
  }
}
async function select(index: number): Promise<void> {
  const c = shown.value[Math.max(0, Math.min(shown.value.length - 1, index))];
  if (!c) return;
  selectedHash.value = c.hash;
  await nextTick();
  reveal(selIndex.value);
  if (!hits.value && nearEnd(range.value, commits.value.length)) void loadMore();
}

/** Setas, Home, End, PgUp e PgDn movem a seleção; Enter leva o foco ao detalhe; Ctrl+C copia o hash; Menu / Shift+F10 abre o menu da linha. */
function onListKey(e: KeyboardEvent): void {
  const page = Math.max(1, Math.floor((listEl.value?.clientHeight ?? 400) / rowH.value) - 1);
  const i = selIndex.value;
  const move = (to: number) => {
    e.preventDefault();
    void select(to);
  };
  if (e.altKey && e.key === 'ArrowLeft') {
    e.preventDefault();
    goBack();
  } else if (e.key === 'Escape' && (marked.value || (split.value.open && selected.value))) {
    e.preventDefault();
    if (marked.value) marked.value = '';
    else split.value.open = false;
  } else if (e.key === 'Tab' && !e.shiftKey && split.value.open && document.querySelector<HTMLElement>('.gv__detail [data-testid="cf-list"]')) {
    e.preventDefault();
    document.querySelector<HTMLElement>('.gv__detail [data-testid="cf-list"]')?.focus();
  } else if (!e.ctrlKey && !e.metaKey && !e.altKey && (e.key === 'j' || e.key === 'k')) move(i < 0 ? 0 : i + (e.key === 'j' ? 1 : -1));
  else if (e.key === 'ArrowDown') move(i < 0 ? 0 : i + 1);
  else if (e.key === 'ArrowUp') move(i < 0 ? 0 : i - 1);
  else if (e.key === 'PageDown') move(i + page);
  else if (e.key === 'PageUp') move(i - page);
  else if (e.key === 'Home') move(0);
  else if (e.key === 'End') move(shown.value.length - 1);
  else if (e.key === 'Enter' && selected.value) {
    e.preventDefault();
    document.querySelector<HTMLElement>('[data-testid="gv-detail"]')?.focus();
  } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c' && selected.value && !window.getSelection()?.toString()) {
    e.preventDefault();
    void copyHashOf(selected.value);
  } else if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
    e.preventDefault();
    const row = listEl.value?.querySelector<HTMLElement>('.row--on');
    const r = (row ?? listEl.value)?.getBoundingClientRect();
    if (selected.value && r) menu.value = { x: r.left + 40, y: r.bottom, commit: selected.value };
  }
}

// --- o que cada linha mostra ---------------------------------------------------------------------------------------------------------------------------------------------
const chipsOf = (c: CommitInfo) => abbreviateChips(parseRefs(c.refs, remotes.value));
const hiddenText = (hidden: RefChip[]): string => hidden.map((x) => x.full).join('\n');
const isHeadRow = (c: CommitInfo): boolean => c.refs.some((r) => r === 'HEAD' || r.startsWith('HEAD -> '));
// Os formatadores de data, um por idioma: `toLocaleString` com opções cria um `Intl.DateTimeFormat` a cada chamada, e a lista formata duas datas por
// linha a cada quadro de rolagem (medido no #290: era o maior custo da rolagem).
const shortFmt = computed(() => new Intl.DateTimeFormat(dateLocale.value, { day: '2-digit', month: '2-digit', year: '2-digit' }));
const fullFmt = computed(() => new Intl.DateTimeFormat(dateLocale.value, { dateStyle: 'full', timeStyle: 'long' }));
/** Data curta: relativa até uma semana ("há 3 h"), depois o dia; o tooltip leva a data inteira com o fuso. */
function whenText(sec: number): string {
  const ms = sec * 1000;
  return Date.now() - ms < 7 * 86_400_000 ? agoText(ms) : shortFmt.value.format(ms); // curta (19/11/26): cabe na coluna
}
const fullDate = (sec: number): string => fullFmt.value.format(sec * 1000);
const stateText = (c: CommitInfo): string => {
  const st = commitState(c);
  return [st.merge ? t('gv.state.merge', { parents: c.parents.map((p) => p.slice(0, 7)).join(', ') }) : '', st.published === null ? '' : st.published ? t('gv.state.published') : t('gv.state.local')].filter(Boolean).join(' · ');
};
/** O nome da linha para o leitor de tela: assunto, autor, quando, referências e estado, tudo em texto. */
function rowAria(c: CommitInfo): string {
  const h = hitOf(c);
  const kind = h && showKind(h) ? `${t(KIND_KEY[h.kind])}${kindNumbers(h) ? ' ' + kindNumbers(h) : ''}. ` : '';
  const refs = parseRefs(c.refs, remotes.value).map((x) => x.full).join(', ');
  return `${kind}${c.subject}, ${c.author}, ${whenText(c.date)}${refs ? `, ${refs}` : ''}${stateText(c) ? `, ${stateText(c)}` : ''}`;
}
const avatarStyle = (c: CommitInfo) => ({ background: `hsl(${avatarOf(c.author, c.authorEmail).hue} 52% 36%)` });

// --- detalhe fixo ao lado da lista (#293): divisão arrastável, lembrada por repositório -----------------------------------------------------------
const SPLIT_KEY = `gitnexus.graphSplit.${props.repo.id}`;
const split = ref<SplitPrefs>(parseSplit(localStorage.getItem(SPLIT_KEY)));
watch(split, (p) => localStorage.setItem(SPLIT_KEY, JSON.stringify(p)), { deep: true });
const splitOptions = computed(() => [
  { value: 'side', label: t('gv.split.side') },
  { value: 'bottom', label: t('gv.split.bottom') },
]);
const detailStyle = computed(() => (split.value.orient === 'side' ? { width: split.value.size + 'px' } : { height: split.value.size + 'px' }));
let sepFrom: { pos: number; size: number } | null = null;
const sepPos = (e: PointerEvent): number => (split.value.orient === 'side' ? e.clientX : e.clientY);
function sepDown(e: PointerEvent): void {
  sepFrom = { pos: sepPos(e), size: split.value.size };
  (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
}
function sepMove(e: PointerEvent): void {
  if (sepFrom) split.value = { ...split.value, size: clampSize(split.value.orient, sepFrom.size + (sepFrom.pos - sepPos(e))) };
}
const sepUp = (): void => void (sepFrom = null);
/** Setas movem a divisória (Shift de 32 em 32), Enter ou duplo clique voltam ao padrão. */
function sepKey(e: KeyboardEvent): void {
  const step = e.shiftKey ? 32 : 16;
  const grow = split.value.orient === 'side' ? 'ArrowLeft' : 'ArrowUp';
  const shrink = split.value.orient === 'side' ? 'ArrowRight' : 'ArrowDown';
  if (e.key === grow) split.value = resized(split.value, step);
  else if (e.key === shrink) split.value = resized(split.value, -step);
  else if (e.key === 'Enter') split.value = { ...split.value, size: SPLIT_LIMITS[split.value.orient].def };
  else return;
  e.preventDefault();
}
const sepReset = (): void => void (split.value = { ...split.value, size: SPLIT_LIMITS[split.value.orient].def });

// os commits visitados (Alt+← volta ao anterior) e o detalhe reabre ao escolher outro commit
const visited = new Visited();
watch(selectedHash, (h) => {
  if (!h) return;
  if (!split.value.open) split.value.open = true;
  visited.visit(h);
});
function goBack(): void {
  const h = visited.back();
  const i = h ? shown.value.findIndex((c) => c.hash === h) : -1;
  if (i >= 0) void select(i);
}
/** Ir ao commit pai pelo detalhe; se o filtro esconde o pai, avisa em vez de ficar parado. */
function jump(h: string): void {
  const i = shown.value.findIndex((c) => c.hash === h);
  if (i >= 0) void select(i);
  else {
    note.value = t('gv.parentHidden');
    clearTimeout(noteTimer);
    noteTimer = setTimeout(() => (note.value = ''), 2600);
  }
}

// --- comparar duas revisões (#295) -----------------------------------------------------------------------------------------------------------------------------------------
const compare = ref<{ base: string; target: string } | null>(null);
// pedido de fora (seletor de branch, lista de tags): abre a comparação e consome o pedido; `n` no :key do painel refaz a consulta se a comparação já estava aberta
const compareKey = ref(0);
watch(
  () => ws.compareTarget,
  (r) => {
    if (!r || r.repoId !== props.repo.id) return;
    compare.value = { base: r.base, target: r.target };
    compareKey.value = r.n;
    ws.compareTarget = null;
  },
  { immediate: true },
);
/** O primeiro commit marcado com Ctrl+clique: o segundo Ctrl+clique abre a comparação entre os dois. */
const marked = ref('');
function onRowClick(e: MouseEvent, c: CommitInfo): void {
  if (!(e.ctrlKey || e.metaKey)) {
    selectedHash.value = c.hash;
    return;
  }
  e.preventDefault();
  if (!marked.value) {
    marked.value = c.hash;
    note.value = t('gv.marked', { hash: c.shortHash });
  } else if (marked.value === c.hash) {
    marked.value = '';
    note.value = '';
  } else {
    compare.value = { base: marked.value, target: c.hash };
    marked.value = '';
    note.value = '';
  }
}
const cmds = useCommandsStore();
const offCmds = cmds.register(() => [
  {
    id: 'gv.compare',
    title: t('cmp.cmd'),
    group: t('rv.graph'),
    keywords: 'comparar compare diff revisões branches tags',
    when: () => ws.isViewActive(props.repo.id, 'graph'),
    run: () => (compare.value = { base: 'HEAD', target: selected.value?.shortHash ?? '' }),
  },
]);
onBeforeUnmount(() => offCmds());

// --- copiar ------------------------------------------------------------------------------------------------------------------------------------------------------------------
/** Aviso curto ("Hash copiado ✓") que some sozinho. */
const note = ref('');
let noteTimer: ReturnType<typeof setTimeout> | undefined;
function say(key: MessageKey): void {
  note.value = t(key);
  clearTimeout(noteTimer);
  noteTimer = setTimeout(() => (note.value = ''), 1800);
}
onBeforeUnmount(() => clearTimeout(noteTimer));

// --- selecionar um commit pedido de fora (o culpado do bisect, #303) --------------------------------------------------------------------------------------------------
// espera a primeira página e, se o commit não está nela, carrega as próximas (até um limite de tempo); sem achar, avisa em vez de ficar parado
let seekToken = 0;
async function seekCommit(hash: string): Promise<void> {
  const mine = ++seekToken;
  const until = Date.now() + 15_000;
  while (Date.now() < until && mine === seekToken) {
    if (loading.value) {
      await new Promise((r) => setTimeout(r, 80));
      continue;
    }
    const at = shown.value.findIndex((c) => c.hash === hash);
    if (at >= 0) return void (await select(at));
    if (hits.value || !hasMore.value) break;
    await loadMore();
    await new Promise((r) => setTimeout(r, 30)); // outra carga em curso faz o loadMore voltar na hora: sem isto o laço giraria em vão
  }
  if (mine === seekToken) say('gv.commitNotFound');
}
watch(
  () => ws.graphTarget,
  (r) => {
    if (!r || r.repoId !== props.repo.id) return;
    ws.graphTarget = null;
    void seekCommit(r.hash);
  },
  { immediate: true },
);
async function copyHashOf(c: CommitInfo): Promise<void> {
  await api.copyText(c.hash).catch(() => undefined);
  say('gv.copiedHash');
}
async function copyHash(): Promise<void> {
  if (selected.value) await copyHashOf(selected.value);
}

// --- arquivo nesta versão -----------------------------------------------------------------------
const fileAt = ref<{ hash: string; file: string; data: FileAtRevision | null; error: string } | null>(null);
async function openFileAt(file: string, at?: string): Promise<void> {
  const hash = at ?? selectedHash.value;
  fileAt.value = { hash, file, data: null, error: '' };
  try {
    const data = await api.getFileAtRevision(props.repo.path, hash, file);
    if (fileAt.value?.hash === hash && fileAt.value.file === file) fileAt.value.data = data;
  } catch (e) {
    if (fileAt.value) fileAt.value.error = errMsg(e);
  }
}
/** Onde a busca casa no arquivo daquela versão (o editor marca; no máximo 3000 trechos). */
const fileAtMarks = computed(() => {
  const text = fileAt.value?.data?.text;
  const r = ranger.value;
  if (!text || !r) return [];
  const out: Array<{ line: number; from: number; to: number }> = [];
  const lines = text.split('\n');
  for (let i = 0; i < lines.length && out.length < 3000; i++) for (const [from, to] of r.ranges(lines[i]!.replace(/\r$/, ''))) out.push({ line: i + 1, from, to });
  return out;
});
const fileAtMessage = computed(() => {
  const d = fileAt.value?.data;
  if (!d) return '';
  if (!d.exists) return t('hs.fileAtGone');
  return d.tooBig || d.binary ? t('hs.fileAtBig') : '';
});

// --- cherry-pick e revert do commit selecionado ---------------------------------------------
const ask = ref<{ kind: 'cherry-pick' | 'revert'; hash: string; subject: string } | null>(null);
const opBusy = ref(false);
const opNotice = ref<{ ok: boolean; text: string } | null>(null);

/** Pergunta antes, ou faz direto se a pessoa desligou esta confirmação. */
function askCommitOp(kind: 'cherry-pick' | 'revert', hash: string, subject: string): void {
  ask.value = { kind, hash, subject };
  if (!asksBefore('commitOps')) void runCommitOp();
}
async function runCommitOp(): Promise<void> {
  const a = ask.value;
  ask.value = null;
  if (!a) return;
  opBusy.value = true;
  opNotice.value = null;
  try {
    const r = await (a.kind === 'cherry-pick' ? api.cherryPickCommit : api.revertCommit)(props.repo.path, a.hash);
    opNotice.value = { ok: r.ok, text: r.message };
    ws.bump(props.repo.id); // a tela do repositório e o grafo recarregam
    if (r.conflicted) ws.open('merge', props.repo); // parou por conflitos: leva a pessoa até eles
  } catch (e) {
    opNotice.value = { ok: false, text: errMsg(e) };
  } finally {
    opBusy.value = false;
  }
}

// --- menu da linha (botão direito, tecla Menu ou Shift+F10) e o menu das colunas -------------------------------------------------
const menu = ref<{ x: number; y: number; commit: CommitInfo } | null>(null);
const colMenu = ref<{ x: number; y: number } | null>(null);
const menuItems = computed<MenuItem[]>(() => [
  { id: 'copyHash', label: t('hs.copyHash') },
  { id: 'copyMessage', label: t('gv.menu.copyMessage') },
  { id: 'sep1', separator: true },
  { id: 'branch', label: t('gv.menu.branchHere') },
  { id: 'tag', label: t('gv.tagHere') },
  { id: 'rebase', label: t('gv.rebaseHere') },
  { id: 'sep2', separator: true },
  { id: 'cmpHead', label: t('gv.cmpHead') },
  { id: 'cmpWith', label: t('gv.cmpWith') },
  { id: 'sep3', separator: true },
  { id: 'cherry', label: t('gv.cherryPick') },
  { id: 'revert', label: t('gv.revert') },
  { id: 'sep4', separator: true },
  { id: 'bisect', label: t('gv.menu.bisect') },
]);
const colMenuItems = computed<MenuItem[]>(() => [
  ...COLUMN_IDS.map((id) => ({ id: `col:${id}`, label: `${colPrefs.value.hidden.includes(id) ? '    ' : '✓  '}${t(COL_LABEL[id])}` })),
  { id: 'sep', separator: true },
  { id: 'reset', label: t('gv.col.reset') },
]);
function openRowMenu(e: MouseEvent, c: CommitInfo): void {
  selectedHash.value = c.hash;
  menu.value = { x: e.clientX, y: e.clientY, commit: c };
}
function openColMenu(e: MouseEvent): void {
  const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
  colMenu.value = { x: Math.max(8, r.right - 220), y: r.bottom + 4 };
}
async function onMenu(id: string): Promise<void> {
  const c = menu.value?.commit;
  menu.value = null;
  if (!c) return;
  if (id === 'copyHash') await copyHashOf(c);
  else if (id === 'copyMessage') {
    await api.copyText(c.subject).catch(() => undefined);
    say('gv.copiedMessage');
  } else if (id === 'branch') branchAsk.value = { commit: c, name: '', error: '', busy: false };
  else if (id === 'tag') ws.openTools(props.repo, 'tags', c.hash);
  else if (id === 'rebase') ws.openTools(props.repo, 'rebase', c.hash);
  else if (id === 'cmpHead') compare.value = { base: 'HEAD', target: c.hash };
  else if (id === 'cmpWith') compare.value = { base: c.hash, target: '' };
  else if (id === 'cherry') askCommitOp('cherry-pick', c.hash, c.subject);
  else if (id === 'revert') askCommitOp('revert', c.hash, c.subject);
  else if (id === 'bisect') ws.openTools(props.repo, 'bisect', c.hash); // este commit é o ruim (#303)
}
function onColMenu(id: string): void {
  colMenu.value = null;
  if (id === 'reset') colPrefs.value = parseColumnPrefs(null);
  else if (id.startsWith('col:')) {
    const col = id.slice(4) as ColumnId;
    const hidden = colPrefs.value.hidden;
    colPrefs.value.hidden = hidden.includes(col) ? hidden.filter((x) => x !== col) : [...hidden, col];
  }
}

// --- criar branch aqui ---------------------------------------------------------------------------------------------------------------------------------------------------
const branchAsk = ref<{ commit: CommitInfo; name: string; error: string; busy: boolean } | null>(null);
async function createBranchHere(): Promise<void> {
  const a = branchAsk.value;
  if (!a || !a.name.trim() || a.busy) return;
  a.busy = true;
  a.error = '';
  try {
    const r = await api.createBranch(props.repo.path, { name: a.name.trim(), base: a.commit.hash, checkout: false });
    if (!r.ok) {
      a.error = r.message;
      return;
    }
    opNotice.value = { ok: true, text: r.message };
    branchAsk.value = null;
    ws.bump(props.repo.id);
  } catch (e) {
    a.error = errMsg(e);
  } finally {
    if (branchAsk.value) branchAsk.value.busy = false;
  }
}
</script>

<template>
  <div class="gv">
    <header ref="headEl" class="gv__head" :data-band="headBand">
      <strong class="gv__name">{{ repo.name }}<GnTooltip :text="repo.name" /></strong>
      <span class="muted" :style="waiting && !hits ? { visibility: 'hidden' } : undefined" data-testid="gv-count">{{ hits ? t('gv.results', { n: hits.length }) : counts ? t('gv.commitsOf', { n: counts.count, total: counts.total }) : t('gv.commitsAll', { n: commits.length }) }}{{ !hits && !counts && hasMore ? '+' : '' }}</span>
      <GraphFilters v-model="filter" :repo-path="repo.path" :repo-id="repo.id" />
      <Transition name="gn-list"><span v-if="note" class="gv__note" role="status">{{ note }}</span></Transition>
      <span class="spacer" />
      <GnButton size="sm" data-testid="gv-compare" @click="compare = { base: 'HEAD', target: selected?.shortHash ?? '' }">{{ t('cmp.open') }}<GnTooltip :text="t('cmp.openTip')" /></GnButton>
      <GnSegmented :model-value="split.orient" :options="splitOptions" :aria-label="t('gv.split')" data-testid="gv-split" @update:model-value="split = withOrient(split, $event as 'side' | 'bottom')" />
      <GnButton size="sm" :aria-pressed="split.open" data-testid="gv-detail-toggle" @click="split.open = !split.open">{{ split.open ? t('gv.detailHide') : t('gv.detailShow') }}</GnButton>
      <GnSegmented v-model="density" :options="densityOptions" :aria-label="t('gv.density')" :title="t('gv.density')" data-testid="gv-density" />
      <GnButton size="sm" :disabled="loading" :aria-label="t('rv.refresh')" @click="load"><GnIcon name="refresh" /><span class="gv__lbl">{{ t('rv.refresh') }}</span><GnTooltip v-if="headBand !== 'wide'" :text="t('rv.refresh')" /></GnButton>
      <GnButton size="sm" tone="accent" :aria-label="t('gv.backToStaging')" @click="ws.open('repo', repo)"><GnIcon name="left" /><span class="gv__lbl">{{ t('gv.backToStaging') }}</span><GnTooltip v-if="headBand !== 'wide'" :text="t('gv.backToStaging')" /></GnButton>
    </header>
    <HistorySearch v-model:hits="hits" v-model:active="active" v-model:running="searching" :repo="repo" :target="target" :selected="selectedHash" @select="(h: string) => (selectedHash = h)" @consumed="ws.historyTarget = null" />
    <p v-if="error" class="err">{{ error }}</p>
    <p v-else-if="hits && !hits.length && !searching" class="muted empty" data-testid="gv-nomatch">{{ t('gv.noMatch') }}</p>
    <p v-else-if="!commits.length && !loading && !hits" class="muted empty">{{ t('gv.noCommits') }}</p>

    <ComparePanel
      v-if="compare"
      :key="compareKey"
      :repo="repo"
      :base="compare.base"
      :target="compare.target"
      @close="compare = null"
      @cherry-pick="(h: string, sub: string) => askCommitOp('cherry-pick', h, sub)"
      @revert="(h: string, sub: string) => askCommitOp('revert', h, sub)"
      @file-at="(h: string, p: string) => openFileAt(p, h)"
      @file-history="(p: string) => ws.openTools(repo, 'file', p, 'history')"
      @blame="(p: string) => ws.openTools(repo, 'file', p, 'blame')"
      @changed="ws.bump(repo.id)"
      @conflict="ws.open('merge', repo)"
    />
    <span class="gn-sr" role="status">{{ waiting ? t('gv.loading') : '' }}</span>
    <div v-show="!compare" class="gv__body" :class="`gv__body--${split.orient}`">
      <div class="gv__main">
        <!-- cabeçalho das colunas: as divisórias redimensionam (arrastar, setas, duplo clique) e o menu liga e desliga colunas -->
        <div class="gv__cols" :style="{ gridTemplateColumns: grid }" data-testid="gv-cols" @contextmenu.prevent="openColMenu">
          <span class="gv__colh">{{ hits ? '' : t('gv.col.graph') }}</span>
          <span class="gv__colh">{{ t('gv.col.message') }}</span>
          <span v-for="id in visible" :key="id" class="gv__colh gv__colh--r" :data-col="id">
            <span
              class="gv__grip"
              role="separator"
              aria-orientation="vertical"
              tabindex="0"
              :aria-label="t('gv.col.resize', { col: t(COL_LABEL[id]) })"
              :aria-valuenow="colPrefs.widths[id]"
              :aria-valuemin="COLUMN_MIN[id]"
              :aria-valuemax="COLUMN_MAX[id]"
              :data-grip="id"
              @pointerdown.prevent="gripDown($event, id)"
              @pointermove="gripMove"
              @pointerup="gripUp"
              @pointercancel="gripUp"
              @keydown="gripKey($event, id)"
              @dblclick="gripReset(id)"
            />
            {{ t(COL_LABEL[id]) }}
          </span>
          <GnIconButton class="gv__colmenu" icon="more" :label="t('gv.col.menu')" data-testid="gv-colmenu" @click="openColMenu" />
        </div>

        <div
          ref="listEl"
          class="gv__list"
          role="listbox"
          tabindex="0"
          :aria-label="t('gv.list')"
          :aria-activedescendant="selected && windowItems.includes(selected) ? `gv-opt-${selected.hash}` : undefined"
          :aria-busy="waiting"
          data-testid="gv-list"
          @scroll.passive="onScroll"
          @keydown="onListKey"
        >
          <GnSkeleton v-if="waiting" variant="row" :rows="rowsThatFit(viewportH, rowH)" :row-height="rowH" :columns="grid" :cells="2 + visible.length" data-testid="gv-skeleton" />
          <div class="gv__spacer" :style="{ height: shown.length * rowH + 'px' }">
            <div class="gv__win" :style="{ transform: `translateY(${offsetY}px)` }">
              <div
                v-for="(c, k) in windowItems"
                :id="`gv-opt-${c.hash}`"
                :key="c.hash"
                class="row"
                :class="{ 'row--on': c.hash === selectedHash, 'row--head': isHeadRow(c), 'row--local': commitState(c).published === false, 'row--mark': c.hash === marked }"
                :style="{ height: rowH + 'px', gridTemplateColumns: grid }"
                role="option"
                :aria-selected="c.hash === selectedHash"
                :aria-label="rowAria(c)"
                data-testid="gv-row"
                :data-hash="c.hash"
                @click="onRowClick($event, c)"
                @contextmenu.prevent="openRowMenu($event, c)"
              >
                <span class="row__g">
                  <svg v-if="!hits && rows[range.start + k]" class="row__graph" :width="graphW" :height="rowH" aria-hidden="true">
                    <g fill="none" :stroke-width="c.hash === selectedHash ? 3 : 2">
                      <path v-for="lane in rows[range.start + k]!.through" :key="'t' + lane" :d="`M${lx(lane)} 0L${lx(lane)} ${rowH}`" :stroke="laneColor(lane)" />
                      <path v-for="(s, j) in rows[range.start + k]!.incoming" :key="'i' + j" :d="curve(lx(s.from), 0, lx(s.to), rowH / 2)" :stroke="laneColor(s.from)" />
                      <path v-for="(s, j) in rows[range.start + k]!.outgoing" :key="'o' + j" :d="curve(lx(s.from), rowH / 2, lx(s.to), rowH)" :stroke="laneColor(s.to)" />
                    </g>
                    <!-- o merge é um anel (dois pais), o commit comum é um disco cheio; o selecionado cresce -->
                    <circle
                      v-if="commitState(c).merge"
                      :cx="lx(rows[range.start + k]!.lane)" :cy="rowH / 2" :r="c.hash === selectedHash ? 6.5 : 5"
                      fill="var(--gn-surface)" :stroke="laneColor(rows[range.start + k]!.lane)" stroke-width="2.2"
                    />
                    <circle
                      v-else
                      :cx="lx(rows[range.start + k]!.lane)" :cy="rowH / 2" :r="c.hash === selectedHash ? 6 : 4.5"
                      :fill="laneColor(rows[range.start + k]!.lane)" stroke="var(--gn-surface)" stroke-width="1.5"
                    />
                  </svg>
                </span>
                <span class="row__text">
                  <GnBadge v-if="hitOf(c) && showKind(hitOf(c)!)" :tone="KIND_TONE[hitOf(c)!.kind]" class="row__kind" data-testid="gv-kind" :data-kind="hitOf(c)!.kind">
                    {{ kindText(hitOf(c)!) }}<GnTooltip :text="t(KIND_TIP[hitOf(c)!.kind])" />
                  </GnBadge>
                  <span v-for="chip in chipsOf(c).shown" :key="chip.kind + chip.label" class="chip" :class="`chip--${chip.kind}`" :data-chip="chip.kind">
                    <GnIcon v-if="chip.kind === 'tag'" name="tag" class="chip__ic" />
                    <span v-else-if="chip.kind === 'local'" class="chip__ic" aria-hidden="true">⎇</span>
                    <span v-else-if="chip.kind === 'head'" class="chip__head">HEAD</span>
                    {{ chip.label }}<GnTooltip :text="chip.full" />
                  </span>
                  <span v-if="chipsOf(c).hidden.length" class="chip chip--more" data-testid="gv-chip-more">+{{ chipsOf(c).hidden.length }}<GnTooltip :text="hiddenText(chipsOf(c).hidden)" /></span>
                  <SyncIndicator v-if="isHeadRow(c) && summary && !hits" :sync="summary" hide-no-upstream />
                  <span v-if="commitState(c).merge" class="row__merge">merge<GnTooltip :text="stateText(c)" /></span>
                  <GnBadge v-if="fixupTargets.get(c.hash)" tone="accent" data-testid="gv-fixup">{{ fixupTargets.get(c.hash)!.target ? t('fixup.badge', { kind: fixupTargets.get(c.hash)!.kind, hash: fixupTargets.get(c.hash)!.target }) : `${fixupTargets.get(c.hash)!.kind}!` }}<GnTooltip :text="t('fixup.badgeTip')" /></GnBadge>
                  <span class="row__subject">{{ c.subject }}</span>
                </span>
                <span v-if="visible.includes('author')" class="row__author muted">
                  <span class="avatar" :style="avatarStyle(c)" aria-hidden="true">{{ avatarOf(c.author, c.authorEmail).initials }}</span>
                  <span class="row__name">{{ c.author }}</span>
                </span>
                <span v-if="visible.includes('date')" class="row__meta muted" data-testid="gv-date">{{ whenText(c.date) }}<GnTooltip :text="fullDate(c.date)" /></span>
                <span v-if="visible.includes('hash')" class="row__hash muted" data-testid="gv-hash" @click.stop="copyHashOf(c)">
                  <GnIcon v-if="commitState(c).published === false" name="up" class="row__st row__st--local" />
                  <GnIcon v-else-if="commitState(c).published === true" name="check" class="row__st" />
                  {{ c.shortHash }}<GnTooltip :text="[stateText(c), t('gv.hashCopy')].filter(Boolean).join(' · ')" />
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div
        v-if="split.open"
        class="gv__sep"
        role="separator"
        :aria-orientation="split.orient === 'side' ? 'vertical' : 'horizontal'"
        tabindex="0"
        :aria-label="t('gv.splitResize')"
        :aria-valuenow="split.size"
        :aria-valuemin="SPLIT_LIMITS[split.orient].min"
        :aria-valuemax="SPLIT_LIMITS[split.orient].max"
        data-testid="gv-sep"
        @pointerdown.prevent="sepDown"
        @pointermove="sepMove"
        @pointerup="sepUp"
        @pointercancel="sepUp"
        @keydown="sepKey"
        @dblclick="sepReset"
      />
      <CommitDetailPane
        v-if="split.open"
        class="gv__detail"
        :style="detailStyle"
        :repo="repo"
        :commit="selected ?? null"
        :hit="selectedHit ?? null"
        :active="active"
        :busy="opBusy"
        :notice="opNotice"
        @jump="jump"
        @copy-hash="copyHash"
        @cherry-pick="selected && askCommitOp('cherry-pick', selected.hash, selected.subject)"
        @revert="selected && askCommitOp('revert', selected.hash, selected.subject)"
        @rebase="selected && ws.openTools(repo, 'rebase', selected.hash)"
        @tag="selected && ws.openTools(repo, 'tags', selected.hash)"
        @file-at="(p: string) => openFileAt(p)"
        @file-history="(p: string) => ws.openTools(repo, 'file', p, 'history')"
        @blame="(p: string) => ws.openTools(repo, 'file', p, 'blame')"
        @error="(m: string) => (error = m)"
      />
    </div>
    <ContextMenu v-if="menu" focus-first :x="menu.x" :y="menu.y" :items="menuItems" @select="onMenu" @close="menu = null" />
    <ContextMenu v-if="colMenu" focus-first :x="colMenu.x" :y="colMenu.y" :items="colMenuItems" @select="onColMenu" @close="colMenu = null" />
    <GnDialog v-if="branchAsk" width="min(420px, 92vw)" labelledby="gv-branch-title" initial-focus='[data-testid="gv-branch-name"]' @close="branchAsk = null">
      <form class="gv__bd" data-testid="gv-branch-dialog" @submit.prevent="createBranchHere">
        <h3 id="gv-branch-title">{{ t('gv.branchTitle') }}</h3>
        <p class="muted">{{ branchAsk.commit.shortHash }} — {{ branchAsk.commit.subject }}</p>
        <input v-model="branchAsk.name" type="text" :placeholder="t('gv.branchName')" :aria-label="t('gv.branchName')" data-testid="gv-branch-name" />
        <p v-if="branchAsk.error" class="err" role="alert">{{ branchAsk.error }}</p>
        <div class="gv__bd-btns">
          <GnButton type="button" @click="branchAsk = null">{{ t('home.close') }}</GnButton>
          <GnButton type="submit" variant="primary" :disabled="!branchAsk.name.trim() || branchAsk.busy" data-testid="gv-branch-create">{{ t('gv.branchCreate') }}</GnButton>
        </div>
      </form>
    </GnDialog>
    <ConfirmDialog
      v-if="ask"
      :title="t(ask.kind === 'cherry-pick' ? 'gv.cherryPickTitle' : 'gv.revertTitle')"
      :lines="[`${ask.hash.slice(0, 7)} — ${ask.subject}`, t(ask.kind === 'cherry-pick' ? 'gv.cherryPickBody' : 'gv.revertBody')]"
      :confirm-label="t(ask.kind === 'cherry-pick' ? 'gv.cherryPick' : 'gv.revert')"
      @confirm="runCommitOp"
      @cancel="ask = null"
    >
      <ConflictForecast v-if="ask.kind === 'cherry-pick'" :repo-path="repo.path" :request="{ op: 'cherry-pick', commits: [ask.hash] }" />
    </ConfirmDialog>
    <GnDialog v-if="fileAt" width="min(1100px, 94vw)" max-height="88vh" :label="t('hs.fileAtTitle', { file: fileAt.file, hash: fileAt.hash.slice(0, 7) })" @close="fileAt = null">
      <div class="gv__fa" data-testid="gv-file-at-dialog">
        <header class="gv__fa-head">
          <strong class="mono">{{ t('hs.fileAtTitle', { file: fileAt.file, hash: fileAt.hash.slice(0, 7) }) }}</strong>
          <span class="spacer" />
          <GnButton size="sm" data-testid="gv-file-at-close" @click="fileAt = null">{{ t('hs.close') }}</GnButton>
        </header>
        <p v-if="fileAt.error" class="err" role="alert">{{ fileAt.error }}</p>
        <p v-else-if="fileAtMessage" class="muted empty" role="status">{{ fileAtMessage }}</p>
        <div v-else-if="fileAt.data" class="gv__fa-body">
          <CodeEditor :model-value="fileAt.data.text" read-only :filename="fileAt.file" :marks="fileAtMarks" />
        </div>
      </div>
    </GnDialog>
  </div>
</template>

<style scoped lang="scss">
.gv {
  display: flex; flex-direction: column; height: 100%;
  // a barra quebra por item (nunca no meio de um texto); compacta: os dois últimos botões ficam só com o ícone
  &__head { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; padding: 8px 14px; border-bottom: 1px solid var(--gn-border); white-space: nowrap; }
  &__head:not([data-band='wide']) &__lbl { display: none; }
  &__head[data-band='narrow'] { gap: 6px; }
  // nome comprido: reticências em vez de empurrar a barra para outra linha (o nome inteiro fica na dica). Também na faixa larga: com o texto
  // de 12,5 px (#405), um nome longo sozinho passava a barra de 1500 px para duas linhas
  &__name { max-width: 280px; overflow: hidden; text-overflow: ellipsis; }
  &__head:not([data-band='wide']) &__name { max-width: 160px; }
  &__note { font-size: 11px; color: var(--gn-success); }
  &__body { flex: 1; min-height: 0; display: flex; &--bottom { flex-direction: column; } }
  &__main { flex: 1; min-width: 0; display: flex; flex-direction: column; }
  // o cabeçalho tem a mesma grade da linha: as colunas alinham sem somar larguras na mão
  &__cols { position: relative; display: grid; align-items: center; column-gap: 8px; padding: 0 12px 0 0; height: 26px; flex: none; font-size: 11px; color: var(--gn-muted); background: var(--gn-surface); border-bottom: 1px solid var(--gn-border); }
  &__colh { position: relative; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; &:nth-child(2) { padding-left: 4px; } }
  &__colmenu { position: absolute; right: 2px; top: 0; }
  // a divisória redimensiona: fica no limite esquerdo da coluna (arrastar para a esquerda alarga) e acende no foco e ao passar o mouse
  &__grip { position: absolute; left: -7px; top: 0; bottom: 0; width: 10px; cursor: col-resize; touch-action: none; &::after { content: ''; position: absolute; left: 4px; top: 5px; bottom: 5px; width: 2px; border-radius: 1px; background: var(--gn-border); } &:hover::after, &:focus-visible::after { background: var(--gn-accent); } &:focus-visible { outline: none; } }
  &__list { flex: 1; overflow: auto; min-width: 0; outline: none; &:focus-visible { box-shadow: inset 0 0 0 2px var(--gn-accent); } }
  &__spacer { position: relative; }
  &__win { position: absolute; left: 0; right: 0; top: 0; will-change: transform; }
  &__rb { margin-top: 10px; }
  &__hit { margin-top: 10px; }
  &__ci { display: flex; align-items: center; gap: 8px; margin-top: 10px; }
  &__msg { white-space: pre-wrap; font-family: var(--gn-mono); font-size: 12px; background: var(--gn-bg); padding: 8px 10px; border-radius: var(--gn-radius); margin: 10px 0 0; }
  &__files { list-style: none; margin: 6px 0 0; padding: 0; li { display: flex; align-items: center; gap: 6px; padding: 3px 4px; cursor: pointer; font-size: 12px; border-radius: 4px; &:hover, &.on { background: var(--gn-surface-2); } &.touched .gv__fpath { font-weight: 600; } } }
  &__fpath { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-family: var(--gn-mono); }
  &__cnt { font-family: var(--gn-mono); font-size: 11px; color: var(--gn-muted); white-space: nowrap; }
  &__diff { margin: 8px 0 0; padding: 8px 10px; background: var(--gn-bg); border: 1px solid var(--gn-border); border-radius: var(--gn-radius); font-family: var(--gn-mono); font-size: 11.5px; overflow: auto; max-height: 340px; .a { color: var(--gn-success); } .d { color: var(--gn-danger); } .h { color: var(--gn-accent); } }
  /* o que a busca procurou: fundo E sublinhado (nunca só cor) */
  &__m { background: color-mix(in srgb, var(--gn-warn) 38%, transparent); color: inherit; text-decoration: underline; text-underline-offset: 2px; border-radius: 2px; }
  &__ops { display: flex; gap: 8px; margin-top: 8px; }
  &__opnote { margin: 8px 0 0; padding: 6px 10px; font-size: 12px; border-radius: var(--gn-radius); border: 1px solid var(--gn-border); &--ok { color: var(--gn-success); border-color: var(--gn-success); } &--err { color: var(--gn-warn); border-color: var(--gn-warn); } }
  &__detail { flex: none; &:focus-visible { box-shadow: inset 0 0 0 2px var(--gn-accent); } }
  &__body--side &__detail { border-left: 1px solid var(--gn-border); }
  &__body--bottom &__detail { border-top: 1px solid var(--gn-border); }
  // a divisória: arrasta, setas e duplo clique; acende no foco e ao passar o mouse
  &__sep { flex: none; position: relative; touch-action: none; outline: none; background: transparent;
    &::after { content: ''; position: absolute; background: var(--gn-border); border-radius: 1px; }
    &:hover::after, &:focus-visible::after { background: var(--gn-accent); } }
  &__body--side &__sep { width: 7px; margin: 0 -3px; cursor: col-resize; z-index: 1; &::after { left: 3px; top: 0; bottom: 0; width: 1px; } &:hover::after, &:focus-visible::after { width: 3px; left: 2px; } }
  &__body--bottom &__sep { height: 7px; margin: -3px 0; cursor: row-resize; z-index: 1; &::after { top: 3px; left: 0; right: 0; height: 1px; } &:hover::after, &:focus-visible::after { height: 3px; top: 2px; } }
  &__fa { display: flex; flex-direction: column; height: 76vh; min-height: 0; }
  &__fa-head { display: flex; align-items: center; gap: 10px; padding: 10px 14px; border-bottom: 1px solid var(--gn-border); }
  &__fa-body { flex: 1; min-height: 0; }
  &__bd { display: grid; gap: 10px; padding: 16px 18px; h3 { margin: 0; font-size: 15px; } p { margin: 0; } &-btns { display: flex; justify-content: flex-end; gap: 8px; } }
}
.spacer { flex: 1; }
.muted { color: var(--gn-muted); }
.err { color: var(--gn-danger); padding: 8px 14px; margin: 0; }
.empty { padding: 30px; text-align: center; }
// uma linha = uma grade com as mesmas colunas do cabeçalho
.row {
  display: grid; align-items: center; column-gap: 8px; padding-right: 12px; cursor: pointer; box-sizing: border-box;
  &:hover { background: var(--gn-surface-2); }
  &--on { background: color-mix(in srgb, var(--gn-accent) 20%, transparent); box-shadow: inset 3px 0 0 var(--gn-accent); }
  &--head .row__subject { font-weight: 600; }
  &--mark { outline: 2px dashed var(--gn-accent); outline-offset: -2px; }
  &__g { display: block; overflow: hidden; height: 100%; }
  &__graph { display: block; }
  &__text { min-width: 0; display: flex; align-items: center; gap: 6px; overflow: hidden; }
  &__kind { flex-shrink: 0; font-family: var(--gn-mono); }
  &__subject { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }
  &__merge { flex-shrink: 0; font-size: 10px; padding: 0 5px; border: 1px solid var(--gn-muted); border-radius: 999px; color: var(--gn-muted); }
  &__author { display: flex; align-items: center; gap: 6px; min-width: 0; font-size: 12px; }
  &__name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  &__meta { font-size: 11px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  &__hash { display: flex; align-items: center; gap: 4px; font-family: var(--gn-mono); font-size: 11.5px; white-space: nowrap; cursor: copy; &:hover { color: var(--gn-text); } }
  &__st { width: 12px; height: 12px; flex-shrink: 0; &--local { color: var(--gn-warn); } }
}
.avatar { display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; width: 18px; height: 18px; border-radius: 50%; font-size: 9px; font-weight: 700; color: var(--gn-on-accent); }
// chips: o tipo se lê pela FORMA e por um sinal em texto, nunca só pela cor (cheio = local, tracejado = remoto, etiqueta = tag, HEAD em destaque forte)
.chip {
  display: inline-flex; align-items: center; gap: 3px; flex-shrink: 0; max-width: 180px; padding: 0 6px; font-size: 11px; line-height: 17px; border-radius: 999px; border: 1px solid var(--gn-border); white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  &__ic { width: 11px; height: 11px; font-size: 10px; }
  &__head { font-size: 9px; font-weight: 800; letter-spacing: 0.04em; padding-right: 3px; border-right: 1px solid color-mix(in srgb, var(--gn-on-accent) 50%, transparent); margin-right: 1px; }
  &--head { background: var(--gn-accent-solid); border-color: var(--gn-accent-solid); color: var(--gn-on-accent); font-weight: 600; }
  &--local { background: color-mix(in srgb, var(--gn-accent) 18%, transparent); border-color: var(--gn-accent); color: var(--gn-text); }
  &--remote { background: transparent; border-style: dashed; border-color: var(--gn-muted); color: var(--gn-muted); }
  &--tag { background: color-mix(in srgb, var(--gn-warn) 16%, transparent); border-color: var(--gn-warn); color: var(--gn-text); }
  &--more { background: var(--gn-surface-2); color: var(--gn-muted); }
}
dl { display: grid; grid-template-columns: 60px 1fr; gap: 6px 10px; margin: 0; }
dt { color: var(--gn-muted); }
dd { margin: 0; word-break: break-all; }
.mono { font-family: var(--gn-mono); font-size: 12px; }
</style>
