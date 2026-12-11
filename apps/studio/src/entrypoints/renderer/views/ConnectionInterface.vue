<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue';
import { GnBadge, GnButton, GnChip, GnIcon, GnIconButton, GnSegmented, GnSkeleton, GnTooltip } from '@git-nexus/ui-kit';
import { MAX_GROUP_NAME, formatBytes, freeGroupName, nameLength, syncState, type HealthBrief, type RepoGroup, type RepoGroupAction, type RepoGroups, type RepoSummary, type RepositoryMeta } from '@git-nexus/git-core/pure';
import { api, errMsg } from '../api';
import { HOME_DENSITIES, HOME_FILTERS, HOME_SORTS, HOME_VIEWS, changesOf, defaultDir, homeRows, rowTargets, sectionTotals, type HomeDensity, type HomeFilter, type HomeRow, type HomeSection, type HomeSort, type HomeView } from '../home-core';
import { dateLocale, t, type MessageKey } from '../i18n';
import { agoText, lastFetchText } from '../sync';
import { chosen } from '../external-tools';
import { useRepositoriesStore } from '../stores/repositories';
import { HOME_TAB, useWorkspaceStore } from '../stores/workspace';
import { useTeamsStore } from '../stores/teams';
import { teamCounts } from '../teams-core';
import BatchDialog from '../components/BatchDialog.vue';
import GroupCleanupDialog from '../components/GroupCleanupDialog.vue';
import ChangelogDialog from '../components/ChangelogDialog.vue';
import ComboBox from '../components/ComboBox.vue';
import ConfirmDialog from '../components/ConfirmDialog.vue';
import ContextMenu, { type MenuItem } from '../components/ContextMenu.vue';
import RepoCreateDialog from '../components/RepoCreateDialog.vue';
import RepoGroupsDialog from '../components/RepoGroupsDialog.vue';
import RepoGroupsTransfer from '../components/RepoGroupsTransfer.vue';
import { GROUP_DRAG_TYPE, REPO_DRAG_TYPE, cardMakesGroup, dropAction, dropTargets, groupMoveIndex, newGroupAction, readDrag, type DropTarget, type RepoDrag } from '../repo-drag-core';
import SyncIndicator from '../components/SyncIndicator.vue';

const store = useRepositoriesStore();
const ws = useWorkspaceStore();
const teams = useTeamsStore();
/** Com um time em uso (#409), a tela inicial mostra só os repositórios dele: quantos estão nesta máquina. */
const teamHere = computed(() => (teams.active ? teamCounts(teams.active) : { here: 0, total: 0 }));
const manualPath = ref('');
const showChangelog = ref(false);

onMounted(() => store.load());
// voltou de um repositório: pode ter analisado ou otimizado lá
watch(() => ws.activeId, (id) => { if (id === HOME_TAB) void store.loadHealth(); });

async function open(repo: RepositoryMeta): Promise<void> {
  ws.openRepo(repo);
  await store.touch(repo.id);
}

/** Clonou ou criou: atualiza a lista, abre o repositório numa aba e avisa (com a observação, se houver). */
async function created(v: { repo: RepositoryMeta; note?: string }, mode: 'clone' | 'init'): Promise<void> {
  store.createDialog = null;
  await store.load();
  store.message = { kind: 'info', text: [t(mode === 'clone' ? 'clone.done' : 'create.done', { name: v.repo.name }), v.note].filter(Boolean).join(' ') };
  await open(v.repo);
}

async function remove(repo: RepositoryMeta): Promise<void> {
  ws.closeRepo(repo.id);
  await store.remove(repo.id);
}

/** Buscar de um repositório: mostra o resultado (antes a falha, por exemplo de autenticação, ficava muda; só o Pull avisava). */
async function fetchOne(r: RepositoryMeta): Promise<void> {
  const res = await store.syncOne(r, 'fetch');
  store.message = { kind: res.ok ? 'info' : 'error', text: `${r.name}: ${res.message}` };
}

async function pullOne(r: RepositoryMeta): Promise<void> {
  const res = await store.syncOne(r, 'pull');
  store.message = { kind: res.ok ? 'info' : 'error', text: `${r.name}: ${res.message}` };
}

async function addManual(): Promise<void> {
  const p = manualPath.value.trim();
  if (!p) return;
  await store.addPath(p);
  if (store.message?.kind === 'info') manualPath.value = '';
}

/** Resumo pronto do repositório (ou `null` enquanto carrega / se deu erro). */
const sum = (r: RepositoryMeta): RepoSummary | null => {
  const s = store.summaries[r.id];
  return s && !('error' in s) ? s : null;
};
const sumError = (r: RepositoryMeta): string => {
  const s = store.summaries[r.id];
  return s && 'error' in s ? s.error : '';
};

const fmt = (ts: number) => (ts ? new Date(ts).toLocaleString(dateLocale.value) : t('home.neverOpened'));
/** "Última busca…: há 12 min · 25/11/2026 14:30": a linha discreta do pé do cartão. */
const footText = (r: RepositoryMeta): string => [lastFetchText(sum(r)), fmt(r.lastOpenedAt)].filter(Boolean).join(' · ');
const commitTip = (s: RepoSummary): string => (s.lastCommit ? `${s.lastCommit.subject}\n${s.lastCommit.author} · ${new Date(s.lastCommit.date).toLocaleString(dateLocale.value)}` : '');

// --- saúde (#310): a última medida de cada um ---
const health = (r: RepositoryMeta): HealthBrief | undefined => store.health[r.id];
/** O tamanho só aparece quando a lista está ordenada por ele: no dia a dia o cartão fica como sempre foi. */
const showSize = computed(() => store.sort === 'size' || store.sort === 'gain');
const healthTip = (h: HealthBrief): string => t('home.health.tip', { size: formatBytes(h.gitBytes, dateLocale.value), loose: formatBytes(h.looseBytes, dateLocale.value), when: new Date(h.at).toLocaleString(dateLocale.value) });
async function openHealth(r: RepositoryMeta): Promise<void> {
  ws.openTools(r, 'health');
  await store.touch(r.id);
}

// --- ordem, filtros e densidade ----------------------------------------------------------------------------------------------------------------
const SORT_KEYS: Record<HomeSort, MessageKey> = {
  opened: 'home.sort.opened',
  name: 'home.sort.name',
  branch: 'home.sort.branch',
  changes: 'home.sort.changes',
  behind: 'home.sort.behind',
  activity: 'home.sort.activity',
  size: 'home.sort.size',
  gain: 'home.sort.gain',
};
const FILTER_KEYS: Record<HomeFilter, MessageKey> = {
  pending: 'home.onlyPending',
  behind: 'home.f.behind',
  'no-upstream': 'home.f.noUpstream',
  conflict: 'home.f.conflict',
  optimize: 'home.f.optimize',
};
const DENSITY_KEYS: Record<HomeDensity, MessageKey> = { comfortable: 'home.density.comfortable', compact: 'home.density.compact', table: 'home.density.table' };
const sortOptions = computed(() => HOME_SORTS.map((s) => ({ value: s, label: t(SORT_KEYS[s]) })));
const densityOptions = computed(() => HOME_DENSITIES.map((d) => ({ value: d, label: t(DENSITY_KEYS[d]) })));
const dirLabel = computed(() => t(store.dir === 'asc' ? 'home.dir.asc' : 'home.dir.desc'));
/** Outra ordenação pelo seletor: começa na direção natural dela (nomes de A a Z; o resto, o maior primeiro). */
function pickSort(v: string): void {
  store.sort = v as HomeSort;
  store.dir = defaultDir(store.sort);
}

/** Colunas do modo Tabela: o cabeçalho de cada uma que dá para ordenar é um botão. */
const COLUMNS: { key: string; sort?: HomeSort; label: MessageKey; cls: string }[] = [
  { key: 'name', sort: 'name', label: 'home.col.name', cls: 'name' },
  { key: 'branch', sort: 'branch', label: 'home.col.branch', cls: 'branch' },
  { key: 'changes', sort: 'changes', label: 'home.col.changes', cls: 'state' },
  { key: 'remote', sort: 'behind', label: 'home.col.remote', cls: 'sync' },
  { key: 'commit', label: 'home.col.commit', cls: 'commit' },
  { key: 'activity', sort: 'activity', label: 'home.col.activity', cls: 'age' },
];
const ariaSort = (c: { sort?: HomeSort }): string => (c.sort && c.sort === store.sort ? (store.dir === 'asc' ? 'ascending' : 'descending') : 'none');

// Com centenas de repositórios, montar todos os cartões de uma vez trava a tela por meio segundo: monta os primeiros já e o resto em fatias, uma por vez.
const CHUNK = 40;
const shown = ref(CHUNK);
/** As seções com os repositórios que já podem ser montados: a conta das fatias passa de uma seção para a outra, e o que está recolhido não conta. */
const parts = computed(() => {
  let left = shown.value;
  return store.sections.map((s) => {
    const open = !titled.value || !store.collapsed.includes(s.key);
    const rows = open ? homeRows(s.repos, store.families, store.opened).slice(0, left) : [];
    left -= rows.length;
    return { ...s, open, rows };
  });
});
const rows = computed(() => parts.value.flatMap((p) => p.rows));
const rowTotal = computed(() => store.sections.reduce((n, s) => n + s.repos.length, 0));
/** Com uma seção só, e que não é de grupo nem de favoritos, a lista fica como sempre foi: sem título. */
const titled = computed(() => store.view === 'groups' || store.sections.some((s) => s.kind !== 'rest'));
/** O catálogo ainda não chegou: a lista mostra o formato dos cartões, na quantidade da última vez. */
const catalogLoading = computed(() => !store.loaded && !store.loadFailed);
const listBusy = computed(() => catalogLoading.value || rows.value.some((w) => !store.summaries[w.repo.id]));
let timer: ReturnType<typeof setTimeout> | undefined;
function grow(): void {
  clearTimeout(timer);
  if (shown.value >= rowTotal.value) return;
  timer = setTimeout(() => {
    shown.value += CHUNK;
    grow();
  }, 16);
}
watch(rowTotal, grow, { immediate: true });
onBeforeUnmount(() => clearTimeout(timer));

/** Quantos repositórios diferentes estão na lista (um que está em dois grupos conta uma vez). */
const shownCount = computed(() => new Set(store.sections.flatMap((s) => s.repos.map((r) => r.id))).size);
const countText = computed(() => t('home.count', { n: shownCount.value, total: store.scoped.length }));

// --- favoritos e grupos ------------------------------------------------------------------------------------------------------------------------------
const VIEW_KEYS: Record<HomeView, MessageKey> = { all: 'home.view.all', groups: 'home.view.groups', favorites: 'home.view.favorites' };
const viewOptions = computed(() => HOME_VIEWS.map((v) => ({ value: v, label: t(VIEW_KEYS[v]) })));
const sectionName = (s: HomeSection): string => (s.group ? s.group.name : t(s.kind === 'favorites' ? 'home.sec.favorites' : s.kind === 'ungrouped' ? 'home.sec.ungrouped' : 'home.sec.rest'));
/** "6 repositórios · 2 com alterações · 1 atrás" */
function sectionText(s: HomeSection): string {
  const n = sectionTotals(s.repos, store.summaries);
  return [t('home.sec.total', { n: n.total }), n.changed ? t('home.sec.changed', { n: n.changed }) : '', n.behind ? t('home.sec.behind', { n: n.behind }) : ''].filter(Boolean).join(' · ');
}
async function change(action: RepoGroupAction): Promise<boolean> {
  try {
    await store.changeGroups(action);
    return true;
  } catch (e) {
    store.message = { kind: 'error', text: errMsg(e) };
    return false;
  }
}
/** A estrela de um cartão vale para todos os worktrees dele (quando estão juntos). */
const starred = (w: HomeRow): boolean => rowTargets(w).every((r) => store.isFavorite(r.id));
async function star(w: HomeRow): Promise<void> {
  const on = !starred(w);
  for (const r of rowTargets(w)) if (store.isFavorite(r.id) !== on && !(await change({ type: 'favorite', repoId: r.id, on }))) return;
}

// --- worktrees do mesmo repositório num cartão só ---
const wtMenu = ref<{ x: number; y: number; row: HomeRow } | null>(null);
function openWtMenu(e: MouseEvent, row: HomeRow): void {
  const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
  wtMenu.value = { x: r.left, y: r.bottom + 4, row };
}
/** "tour-fix · fix/login · 2 alterações" */
function wtLabel(r: RepositoryMeta): string {
  const s = sum(r);
  return [r.name, s?.branch, s && changesOf(s) ? t('home.changes', { n: changesOf(s) }) : '', s?.conflicted ? t('home.conflicts', { n: s.conflicted }) : ''].filter(Boolean).join(' · ');
}
const wtItems = computed<MenuItem[]>(() => [
  ...(wtMenu.value?.row.members ?? []).map((r) => ({ id: r.id, label: wtLabel(r) })),
  { id: 'sep', separator: true },
  { id: 'toggle', label: t(wtMenu.value?.row.open ? 'home.wt.hide' : 'home.wt.show') },
]);
async function onWtMenu(id: string): Promise<void> {
  const row = wtMenu.value?.row;
  wtMenu.value = null;
  if (id === 'toggle') store.toggleFamily(row!.family!);
  else {
    const r = row?.members?.find((x) => x.id === id);
    if (r) await open(r);
  }
}
/** Quantos worktrees que o cartão fechado não mostra têm alterações ou conflitos. */
const wtChanged = (w: HomeRow): number => (w.open ? 0 : (w.members ?? []).slice(1).filter((r) => { const s = sum(r); return !!s && changesOf(s) + s.conflicted > 0; }).length);
const wtTip = (w: HomeRow): string => [t('home.wt.tip'), wtChanged(w) ? t('home.wt.changed', { n: wtChanged(w) }) : ''].filter(Boolean).join(' ');
/** Diálogo de grupos aberto: de um repositório, de um grupo (renomear) ou de um grupo novo. */
const dialog = ref<{ repos?: RepositoryMeta[]; group?: RepoGroup } | null>(null);

// --- selecionar vários: um clique no cartão marca em vez de abrir ---
const selecting = ref(false);
const selected = ref<string[]>([]);
/** Só o que existe no catálogo e aparece na lista agora: o que a busca ou o filtro escondeu não é alterado sem a pessoa ver. */
const picked = computed(() => {
  const visible = new Set(store.sections.flatMap((s) => s.repos.map((r) => r.id)));
  return store.repos.filter((r) => visible.has(r.id) && selected.value.includes(r.id));
});
function toggleSelecting(): void {
  selecting.value = !selecting.value;
  selected.value = [];
}
const isPicked = (w: HomeRow): boolean => rowTargets(w).every((r) => selected.value.includes(r.id));
const isPartly = (w: HomeRow): boolean => !isPicked(w) && rowTargets(w).some((r) => selected.value.includes(r.id));
function toggleSelected(w: HomeRow): void {
  const ids = rowTargets(w).map((r) => r.id);
  selected.value = isPicked(w) ? selected.value.filter((x) => !ids.includes(x)) : [...new Set([...selected.value, ...ids])];
}
const selectAll = (): void => {
  selected.value = [...new Set(store.sections.flatMap((s) => s.repos.map((r) => r.id)))];
};
const onCard = (w: HomeRow): unknown => (selecting.value ? toggleSelected(w) : open(w.repo));

// --- arrastar pela alça (#385): para um grupo, sobre outro cartão (cria um grupo) ou em "Novo grupo", com o mouse ou o teclado ---
/** O que está sendo arrastado (fora do Vue: o dragover vem logo depois do dragstart). */
let current: RepoDrag | null = null;
/** Os cartões que estão sendo arrastados: ficam transparentes, e a área "Novo grupo" aparece. */
const dragIds = ref<string[]>([]);
/**
 * Onde vai cair: a chave da seção, `card:<id>` ou `new`; o que acontece se soltar ali; e, ao mudar a ordem dos grupos, se a linha fica antes ou depois.
 * Fica fora do Vue: a cada movimento do mouse o Vue refaria a lista inteira (200 cartões levam 80 ms). Quem desenha é `paint`, com uma folha de estilo.
 */
let over: string | null = null;
let overText = '';
let overSide: 'before' | 'after' | null = null;
const connEl = ref<HTMLElement | null>(null);
const dragStatus = ref<HTMLElement | null>(null);
const markStyle = typeof document === 'undefined' ? null : document.createElement('style');
let markCss = '';
/** Texto como string do CSS (o `content` do aviso). */
const cssText = (s: string): string => `"${s.replace(/[\\"]/g, '\\$&').replace(/\n/g, '\\A ')}"`;
const cssAttr = (s: string): string => s.replace(/[\\"]/g, '\\$&');
const HINT = 'position:absolute;z-index:2;padding:2px 8px;border-radius:var(--gn-radius);background:var(--gn-accent-solid);color:var(--gn-on-accent);font-size:12px;white-space:nowrap;pointer-events:none;';
/** Desenha o destino: a moldura (ou a linha) e o aviso. Também deixa o destino em `data-over` da tela, para os testes. */
function paint(): void {
  const root = connEl.value;
  if (root) {
    if (over) Object.assign(root.dataset, { over, overText, overSide: overSide ?? '' });
    else for (const k of ['over', 'overText', 'overSide']) delete root.dataset[k];
  }
  let css = '';
  const text = cssText(overText);
  if (over === 'new') css = '.conn .newzone{border-color:var(--gn-accent);color:var(--gn-text);background:color-mix(in srgb,var(--gn-accent) 10%,transparent)}';
  else if (over?.startsWith('card:')) {
    const s = `.conn li.repo[data-id="${cssAttr(over.slice(5))}"]`;
    // a sombra por dentro: o cartão corta o que passa da borda
    css = `${s}{position:relative;box-shadow:inset 0 0 0 2px var(--gn-accent)}${s}::after{content:${text};${HINT}top:50%;right:12px;transform:translateY(-50%)}`;
  } else if (over) {
    const s = `.conn .sec[data-section="${cssAttr(over)}"]`;
    css = overSide
      ? `${s}{position:relative}${s}::before{content:'';position:absolute;left:0;right:0;height:3px;border-radius:2px;background:var(--gn-accent);pointer-events:none;${overSide === 'after' ? 'bottom' : 'top'}:-9px}${s}::after{content:${text};${HINT}top:4px;right:44px}`
      : `${s}{position:relative}${s}::after{content:'';position:absolute;inset:0;border:2px dashed var(--gn-accent);border-radius:var(--gn-radius);pointer-events:none}${s}::before{content:${text};${HINT}top:4px;right:44px}`;
  }
  if (markStyle && css !== markCss) markStyle.textContent = markCss = css;
}
/** O que o leitor de tela ouve (também fora do Vue). */
function say(text: string): void {
  if (dragStatus.value) dragStatus.value.textContent = text;
}
onMounted(() => {
  if (markStyle) document.head.appendChild(markStyle);
});
onBeforeUnmount(() => markStyle?.remove());
const ghost = ref<HTMLElement | null>(null);
let openTimer: ReturnType<typeof setTimeout> | undefined;
/** O que sai deste cartão: ele, ou todos os selecionados, se ele é um deles. */
function dragOf(w: HomeRow, s: HomeSection): RepoDrag {
  const many = selecting.value && selected.value.includes(w.repo.id) && picked.value.length > 1;
  return { ids: (many ? picked.value : rowTargets(w)).map((x) => x.id), from: s.group?.id };
}
/** "api" ou "3 repositórios". */
const dragName = (d: RepoDrag): string => (d.ids.length === 1 ? (store.repos.find((r) => r.id === d.ids[0])?.name ?? '') : t('home.sec.total', { n: d.ids.length }));
function onDragStart(e: DragEvent, w: HomeRow, s: HomeSection): void {
  const d = dragOf(w, s);
  current = d;
  say('');
  e.dataTransfer?.setData(REPO_DRAG_TYPE, JSON.stringify(d));
  if (e.dataTransfer) e.dataTransfer.effectAllowed = 'copyMove';
  // a cópia pequena que segue o mouse: "api" ou "3 repositórios"
  if (ghost.value && e.dataTransfer) {
    ghost.value.textContent = d.ids.length > rowTargets(w).length ? t('home.sec.total', { n: d.ids.length }) : w.repo.name;
    e.dataTransfer.setDragImage(ghost.value, 12, 12);
  }
  // a tela muda só depois: mexer nela durante o dragstart pode cancelar o arraste no Chromium
  setTimeout(() => {
    if (current === d) dragIds.value = d.ids;
  });
}
function leave(): void {
  over = null;
  overText = '';
  overSide = null;
  paint();
  if (!kbd.value) say('');
  clearTimeout(openTimer);
  openTimer = undefined;
}
function onDragEnd(): void {
  current = null;
  kbd.value = null;
  dragIds.value = [];
  leave();
}
/** Com Ctrl (⌥ no macOS) o repositório fica também no grupo de onde saiu. */
const keeps = (e: DragEvent | KeyboardEvent): boolean => e.ctrlKey || e.altKey;
/** Marca o destino e diz o que acontece ao soltar ali. */
function point(key: string, text: string, side: 'before' | 'after' | null = null): void {
  if (over !== key) leave();
  over = key;
  overText = text;
  overSide = side;
  paint();
  if (!kbd.value) say(text);
}
function mark(e: DragEvent, key: string, text: string): void {
  e.preventDefault();
  if (e.dataTransfer) e.dataTransfer.dropEffect = keeps(e) ? 'copy' : 'move';
  point(key, text);
}
/** O que acontece ao soltar na seção, dito antes de soltar. */
function sectionHint(s: HomeSection, keep: boolean): string {
  if (s.kind === 'favorites') return t('home.drop.star');
  if (s.kind === 'ungrouped') return t('home.drop.out');
  return t(current?.from && !keep ? 'home.drop.move' : 'home.drop.add', { group: sectionName(s) });
}
function onDragOver(e: DragEvent, s: HomeSection): void {
  if (movingGroup) return onGroupOver(e, s);
  if (!current || !dropAction(current, s, keeps(e))) return;
  mark(e, s.key, sectionHint(s, keeps(e)));
  // grupo recolhido: parar em cima dele por 1 segundo o abre
  if (titled.value && store.collapsed.includes(s.key) && !openTimer) {
    openTimer = setTimeout(() => {
      openTimer = undefined;
      if (over === s.key && store.collapsed.includes(s.key)) store.toggleSection(s.key);
    }, 1000);
  }
}
function onDragLeave(e: DragEvent, key: string): void {
  if (over === key && !(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node | null)) leave();
}
async function onDrop(e: DragEvent, s: HomeSection): Promise<void> {
  if (movingGroup) return onGroupDrop(e, s);
  const d = current && readDrag(e.dataTransfer?.getData(REPO_DRAG_TYPE), store.repos);
  const keep = keeps(e);
  onDragEnd();
  if (!d || !dropAction(d, s, keep)) return;
  e.preventDefault();
  await dropOnSection(d, s, keep);
}
/** Solta na seção: mostra o que mudou e oferece Desfazer. Devolve se mudou. */
async function dropOnSection(d: RepoDrag, s: HomeSection, keep: boolean): Promise<boolean> {
  const actions = dropAction(d, s, keep);
  if (!actions) return false;
  const before = snap();
  for (const a of actions) if (!(await change(a))) return false;
  const name = dragName(d);
  undoable(before, s.kind === 'ungrouped' ? t('groups.dropped.out', { name }) : t('groups.dropped.in', { name, group: sectionName(s) }));
  return true;
}
/** O cartão de baixo, se soltar ali cria um grupo com os dois. */
const cardTarget = (w: HomeRow, s: HomeSection): string[] | null => {
  const target = rowTargets(w).map((r) => r.id);
  return current && cardMakesGroup(s.kind) && newGroupAction(current, '', false, target) ? target : null;
};
function onCardOver(e: DragEvent, w: HomeRow, s: HomeSection): void {
  if (!cardTarget(w, s)) return; // vale a seção
  e.stopPropagation();
  mark(e, `card:${w.repo.id}`, t('home.drop.card', { name: w.repo.name }));
}
async function onCardDrop(e: DragEvent, w: HomeRow, s: HomeSection): Promise<void> {
  const target = cardTarget(w, s);
  if (!target) return;
  e.preventDefault();
  e.stopPropagation();
  const d = readDrag(e.dataTransfer?.getData(REPO_DRAG_TYPE), store.repos);
  const keep = keeps(e);
  onDragEnd();
  if (d) await dropNew(d, keep, target);
}
function onNewOver(e: DragEvent): void {
  if (current) mark(e, 'new', t('home.drop.newHint'));
}
async function onNewDrop(e: DragEvent): Promise<void> {
  e.preventDefault();
  const d = current && readDrag(e.dataTransfer?.getData(REPO_DRAG_TYPE), store.repos);
  const keep = keeps(e);
  onDragEnd();
  if (d) await dropNew(d, keep, []);
}
/** Um grupo novo com o que foi arrastado (e o cartão de baixo): mostra a visão Grupos e já abre o nome para editar. */
async function dropNew(d: RepoDrag, keep: boolean, target: string[]): Promise<void> {
  const before = snap();
  const action = newGroupAction(d, freeGroupName(before, t('groups.new')), keep, target);
  if (!action || action.type !== 'create' || !(await change(action))) return;
  const g = store.groups.groups.find((x) => !before.groups.some((b) => b.id === x.id));
  const view = store.view;
  store.view = 'groups';
  undoable(before, t('groups.created', { group: action.name, n: action.repoIds?.length ?? 0 }), view, !!g);
  if (g && undo.value) undo.value.created = { id: g.id, n: action.repoIds?.length ?? 0 };
  if (g) await startEdit(g.id, true);
}

// --- arrastar pelo teclado: Espaço pega, as setas escolhem o destino, Espaço ou Enter solta, Esc cancela ---
/** O repositório pego pelo teclado e os destinos. `shallowRef`: andar entre os destinos não refaz a lista. */
const kbd = shallowRef<{ list: DropTarget[]; name: string; repoId: string } | null>(null);
let kbdAt = 0;
function targetHint(x: DropTarget): string {
  if (x.kind === 'new') return t('home.drop.newHint');
  if (x.kind === 'card') return t('home.drop.card', { name: x.name });
  const s = store.sections.find((y) => y.key === x.key);
  return s ? sectionHint(s, false) : '';
}
/** O elemento do destino na tela, para rolar até ele. */
function targetEl(x: DropTarget): HTMLElement | null {
  if (x.kind === 'new') return document.querySelector('[data-testid="home-new-zone"]');
  if (x.kind === 'card') return document.querySelector(`li.repo[data-id="${CSS.escape(x.key.slice(5))}"]`);
  return document.querySelector(`.sec[data-section="${CSS.escape(x.key)}"]`);
}
function showTarget(i: number, first = false): void {
  const k = kbd.value;
  const x = k?.list[i];
  if (!k || !x) return;
  kbdAt = i;
  point(x.key, targetHint(x));
  const at = t('home.kbd.at', { name: k.name, where: overText, i: i + 1, n: k.list.length });
  say(first ? `${t('home.kbd.picked', { name: k.name })} ${at}` : at);
  targetEl(x)?.scrollIntoView({ block: 'nearest' });
}
async function onGripKey(e: KeyboardEvent, w: HomeRow, s: HomeSection): Promise<void> {
  const k = kbd.value;
  if (!k) {
    if (e.key !== ' ' && e.key !== 'Enter') return;
    e.preventDefault();
    const d = dragOf(w, s);
    current = d;
    dragIds.value = d.ids;
    const list = dropTargets(d, parts.value.map((p) => ({ section: p, cards: p.rows.map((r) => ({ id: r.repo.id, name: r.repo.name, ids: rowTargets(r).map((x) => x.id) })) })));
    kbd.value = { list, name: dragName(d), repoId: w.repo.id };
    await nextTick(); // a área "Novo grupo" aparece
    showTarget(0, true);
    return;
  }
  if (e.key === 'ArrowDown' || e.key === 'ArrowRight' || e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
    e.preventDefault();
    const fwd = e.key === 'ArrowDown' || e.key === 'ArrowRight';
    showTarget(Math.max(0, Math.min(k.list.length - 1, kbdAt + (fwd ? 1 : -1))));
  } else if (e.key === ' ' || e.key === 'Enter') {
    e.preventDefault();
    await kbdDrop(keeps(e));
  } else if (e.key === 'Escape') {
    e.preventDefault();
    e.stopPropagation();
    cancelKbd();
  } else if (e.key === 'Tab') cancelKbd();
}
function cancelKbd(): void {
  const k = kbd.value;
  onDragEnd();
  if (k) say(t('home.kbd.cancel', { name: k.name }));
}
async function kbdDrop(keep: boolean): Promise<void> {
  const k = kbd.value;
  const d = current;
  const x = k?.list[kbdAt];
  onDragEnd();
  say('');
  if (!k || !d || !x) return;
  if (x.kind !== 'section') return dropNew(d, keep, x.kind === 'card' ? x.ids : []);
  const s = store.sections.find((y) => y.key === x.key);
  if (!s || !(await dropOnSection(d, s, keep))) return;
  // o foco volta à alça do repositório, agora no lugar novo
  await nextTick();
  (document.querySelector<HTMLElement>(`.sec[data-section="${CSS.escape(s.key)}"] li.repo[data-id="${CSS.escape(k.repoId)}"] [data-testid="home-grip"]`)
    ?? document.querySelector<HTMLElement>(`li.repo[data-id="${CSS.escape(k.repoId)}"] [data-testid="home-grip"]`))?.focus();
}

// --- mudar a ordem dos grupos pela alça do título: arrastando, ou pelas setas ---
/** O grupo sendo arrastado (fora do Vue, como `current`). */
let movingGroup: { id: string; name: string } | null = null;
const groupOrder = (): string[] => store.groups.groups.map((g) => g.id);
function onGroupDragStart(e: DragEvent, s: HomeSection): void {
  if (!s.group) return;
  e.stopPropagation();
  const g = { id: s.group.id, name: s.group.name };
  movingGroup = g;
  e.dataTransfer?.setData(GROUP_DRAG_TYPE, g.id);
  if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
  if (ghost.value && e.dataTransfer) {
    ghost.value.textContent = g.name;
    e.dataTransfer.setDragImage(ghost.value, 12, 12);
  }
}
function onGroupDragEnd(): void {
  movingGroup = null;
  leave();
}
/** A posição final ao soltar sobre a seção `s` (na metade de cima, antes dela; na de baixo, depois), ou null. */
function groupTarget(e: DragEvent, s: HomeSection): { index: number; after: boolean } | null {
  if (!movingGroup || !s.group) return null;
  const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
  const after = e.clientY > r.top + r.height / 2;
  const index = groupMoveIndex(groupOrder(), movingGroup.id, s.group.id, after);
  return index === null ? null : { index, after };
}
function onGroupOver(e: DragEvent, s: HomeSection): void {
  const to = groupTarget(e, s);
  if (!to) {
    if (over === s.key) leave();
    return;
  }
  e.preventDefault();
  if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
  point(s.key, t('groups.drag.to', { i: to.index + 1 }), to.after ? 'after' : 'before');
}
async function onGroupDrop(e: DragEvent, s: HomeSection): Promise<void> {
  const to = groupTarget(e, s);
  const g = movingGroup;
  onGroupDragEnd();
  if (!to || !g) return;
  e.preventDefault();
  const before = snap();
  if (await change({ type: 'moveTo', id: g.id, index: to.index })) undoable(before, t('groups.moved', { name: g.name, i: to.index + 1 }));
}
/** Pelo teclado: ↑ e ↓ na alça do título sobem e descem o grupo uma posição. */
async function onGroupGripKey(e: KeyboardEvent, s: HomeSection): Promise<void> {
  if (!s.group || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
  e.preventDefault();
  const { id, name } = s.group;
  const order = groupOrder();
  const to = order.indexOf(id) + (e.key === 'ArrowUp' ? -1 : 1);
  if (to < 0 || to >= order.length || !(await change({ type: 'moveTo', id, index: to }))) return;
  say(t('groups.drag.moved', { name, i: to + 1, n: order.length }));
  // o Vue moveu a seção de lugar: o foco volta à alça dela
  await nextTick();
  document.querySelector<HTMLElement>(`.sec[data-section="${CSS.escape(s.key)}"] [data-testid="home-group-grip"]`)?.focus();
}

// --- a dica de primeira vez: com 3 repositórios ou mais e nenhum grupo; "Entendi" e não volta ---
const TIP_KEY = 'gitnexus.groupsTip';
const tipSeen = ref((() => {
  try {
    return localStorage.getItem(TIP_KEY) === '1';
  } catch {
    return false;
  }
})());
function seeTip(): void {
  tipSeen.value = true;
  try {
    localStorage.setItem(TIP_KEY, '1');
  } catch {
    /* sem armazenamento: some só nesta sessão */
  }
}
const showTip = computed(() => !tipSeen.value && store.loaded && store.repos.length >= 3 && !store.groups.groups.length);
// quem já criou um grupo (por qualquer caminho) não precisa mais da dica, nem se apagar os grupos depois
watch(() => store.groups.groups.length, (n) => {
  if (n && !tipSeen.value) seeTip();
});

// --- desfazer o último arraste ---
/** Uma cópia simples (o estado do Pinia é reativo, e o IPC não aceita esse tipo de objeto). */
const snap = (): RepoGroups => JSON.parse(JSON.stringify(store.groups)) as RepoGroups;
/** `created`: o grupo novo, para o aviso dizer o nome que a pessoa deu. */
const undo = ref<{ text: string; before: RepoGroups; after: RepoGroups; view: HomeView; created?: { id: string; n: number } } | null>(null);
let undoTimer: ReturnType<typeof setTimeout> | undefined;
const UNDO_MS = 10_000;
function armUndo(): void {
  clearTimeout(undoTimer);
  undoTimer = setTimeout(() => (undo.value = null), UNDO_MS);
}
/** `wait`: o nome do grupo novo está aberto; o tempo de Desfazer só começa quando a pessoa termina o nome. */
function undoable(before: RepoGroups, text: string, view: HomeView = store.view, wait = false): void {
  store.message = null;
  undo.value = { text, before, after: snap(), view };
  if (wait) clearTimeout(undoTimer);
  else armUndo();
}
async function runUndo(): Promise<void> {
  const u = undo.value;
  undo.value = null;
  clearTimeout(undoTimer);
  if (!u || !(await change({ type: 'restore', data: u.before, expect: u.after }))) return;
  store.view = u.view;
  store.message = { kind: 'info', text: t('home.undone') };
}

// --- nome do grupo ali mesmo: clique duplo no nome, o lápis ou Renomear no menu do grupo ---
const EMOJIS = ['💰', '🛒', '📦', '🔧', '📱', '🌐', '🧪', '📚', '🚀', '⭐'];
const editingId = ref<string | null>(null);
const editText = ref('');
const editError = ref('');
/** O grupo acabou de ser criado arrastando: ao terminar o nome, o Desfazer passa a valer também para ele. */
let editFresh = false;
let saving = false;
let nameInput: HTMLInputElement | null = null;
const setNameInput = (el: unknown): void => {
  nameInput = el instanceof HTMLInputElement ? el : null;
};
/** Caracteres visíveis: um emoji conta como 1. */
const nameCount = computed(() => nameLength(editText.value.trim()));
async function startEdit(id: string, fresh = false): Promise<void> {
  const g = store.groups.groups.find((x) => x.id === id);
  if (!g) return;
  editingId.value = id;
  editText.value = g.name;
  editError.value = '';
  editFresh = fresh;
  await nextTick();
  nameInput?.scrollIntoView({ block: 'nearest' });
  nameInput?.focus();
  nameInput?.select();
}
/** Fecha o campo. O nome do grupo novo entra no Desfazer, e o aviso passa a dizer o nome dado. */
function finishEdit(): void {
  editingId.value = null;
  emojiMenu.value = null;
  const u = undo.value;
  if (editFresh && u) {
    u.after = snap();
    const g = u.created && store.groups.groups.find((x) => x.id === u.created!.id);
    if (g) u.text = t('groups.created', { group: g.name, n: u.created!.n });
    armUndo();
  }
  editFresh = false;
}
/** Enter ou clicar fora: grava. Nome vazio, repetido ou longo demais não grava, e o motivo aparece embaixo do campo. */
async function saveName(): Promise<void> {
  const id = editingId.value;
  if (!id || saving) return;
  if (store.groups.groups.find((g) => g.id === id)?.name === editText.value.trim()) return finishEdit();
  saving = true;
  try {
    await store.changeGroups({ type: 'rename', id, name: editText.value });
    finishEdit();
  } catch (e) {
    editError.value = errMsg(e);
    nameInput?.focus();
  } finally {
    saving = false;
  }
}
/** O foco saiu do campo e do botão de emoji (e a lista de emojis não está aberta): grava, como clicar fora. */
function onEditFocusOut(e: FocusEvent): void {
  if (emojiMenu.value || saving) return;
  const to = e.relatedTarget as Node | null;
  if (to && (e.currentTarget as HTMLElement).contains(to)) return;
  void saveName();
}
const emojiMenu = ref<{ x: number; y: number } | null>(null);
/** O atalho do sistema para os outros emojis (no Linux não há um só). */
const emojiKeys = computed(() => (/Windows/i.test(navigator.userAgent) ? t('groups.emoji.keysWin') : /Mac OS/i.test(navigator.userAgent) ? t('groups.emoji.keysMac') : ''));
const emojiItems = computed<MenuItem[]>(() => [
  ...EMOJIS.map((e) => ({ id: e, label: e })),
  ...(emojiKeys.value ? [{ id: 'sep', separator: true }, { id: 'more', label: t('groups.emoji.more', { keys: emojiKeys.value }), disabled: true }] : []),
]);
function openEmoji(e: MouseEvent): void {
  const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
  emojiMenu.value = { x: r.left, y: r.bottom + 4 };
}
/** Põe o emoji onde está o cursor (no lugar do que está selecionado), seguido de um espaço (o que sobrar no fim sai ao salvar). */
async function onEmoji(id: string): Promise<void> {
  emojiMenu.value = null;
  let caret = -1;
  if (EMOJIS.includes(id)) {
    const v = editText.value;
    const from = nameInput?.selectionStart ?? v.length;
    const to = nameInput?.selectionEnd ?? from;
    const after = v.slice(to);
    const add = id + (after.startsWith(' ') ? '' : ' ');
    editText.value = v.slice(0, from) + add + after;
    editError.value = '';
    caret = from + add.length;
  }
  await nextTick();
  nameInput?.focus();
  if (caret >= 0) nameInput?.setSelectionRange(caret, caret);
}
onBeforeUnmount(() => {
  clearTimeout(undoTimer);
  clearTimeout(openTimer);
});
const removing = ref<RepoGroup | null>(null);
/** Exportar ou importar grupos. */
const transfer = ref<'export' | 'import' | null>(null);
const viewMenu = ref<{ x: number; y: number } | null>(null);
const viewItems = computed<MenuItem[]>(() => [
  { id: 'export', label: t('groups.export.menu'), disabled: !store.groups.groups.length && !store.groups.favorites.length },
  { id: 'import', label: t('groups.import.menu') },
]);
function openViewMenu(e: MouseEvent): void {
  const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
  viewMenu.value = { x: Math.max(8, r.right - 200), y: r.bottom + 4 };
}
function onViewMenu(id: string): void {
  viewMenu.value = null;
  transfer.value = id === 'export' ? 'export' : 'import';
}
const groupMenu = ref<{ x: number; y: number; group: RepoGroup; index: number } | null>(null);
/** Os repositórios de um grupo que aparecem na lista (a busca e os filtros valem). */
const groupRepos = (g?: RepoGroup): RepositoryMeta[] => store.sections.find((s) => s.group && s.group.id === g?.id)?.repos ?? [];
/** Ações em lote: nos selecionados, se há; senão em tudo o que a lista mostra. */
function openBatch(): void {
  store.batch = picked.value.length ? picked.value : [...new Set(store.sections.flatMap((s) => s.repos))];
}
const groupItems = computed<MenuItem[]>(() => [
  { id: 'batch', label: t('batch.menu'), disabled: !groupRepos(groupMenu.value?.group).length },
  { id: 'cleanup', label: t('gc.menu'), disabled: !groupRepos(groupMenu.value?.group).length },
  { id: 'batchSep', separator: true },
  { id: 'rename', label: t('groups.rename') },
  { id: 'up', label: t('groups.up'), disabled: groupMenu.value?.index === 0 },
  { id: 'down', label: t('groups.down'), disabled: groupMenu.value?.index === store.groups.groups.length - 1 },
  { id: 'sep', separator: true },
  { id: 'delete', label: t('groups.delete'), danger: true },
]);
function openGroupMenu(e: MouseEvent, s: HomeSection): void {
  const group = store.groups.groups.find((g) => g.id === s.group?.id);
  if (!group) return;
  const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
  groupMenu.value = { x: Math.max(8, r.right - 200), y: r.bottom + 4, group, index: s.group!.index };
}
async function onGroupMenu(id: string): Promise<void> {
  const m = groupMenu.value;
  groupMenu.value = null;
  if (!m) return;
  if (id === 'batch') store.batch = groupRepos(m.group);
  else if (id === 'cleanup') store.cleanupGroup = { repos: groupRepos(m.group), group: m.group.name };
  else if (id === 'rename') await startEdit(m.group.id);
  else if (id === 'delete') removing.value = m.group;
  else await change({ type: 'move', id: m.group.id, by: id === 'up' ? -1 : 1 });
}
async function removeGroup(): Promise<void> {
  const g = removing.value;
  removing.value = null;
  if (g) await change({ type: 'delete', id: g.id });
}

// --- menu "mais" de cada repositório ---------------------------------------------------------------------------------------------------------------
const menu = ref<{ x: number; y: number; row: HomeRow } | null>(null);
const menuItems = computed<MenuItem[]>(() => [
  { id: 'folder', label: t('home.openFolder') },
  { id: 'terminal', label: t('home.openTerminal') },
  { id: 'copy', label: t('home.copyPath') },
  { id: 'sep0', separator: true },
  { id: 'star', label: t(menu.value && starred(menu.value.row) ? 'home.unstar' : 'home.star') },
  { id: 'groups', label: t('home.groups') },
  { id: 'sep', separator: true },
  { id: 'remove', label: menu.value && rowTargets(menu.value.row).length > 1 ? t('home.wt.removeOne', { name: menu.value.row.repo.name }) : t('home.removeMenu'), danger: true },
]);
function openMenu(e: MouseEvent, row: HomeRow): void {
  const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
  menu.value = { x: Math.max(8, r.right - 200), y: r.bottom + 4, row };
}
async function onMenu(id: string): Promise<void> {
  const row = menu.value?.row;
  menu.value = null;
  if (!row) return;
  const r = row.repo;
  try {
    if (id === 'star') await star(row);
    else if (id === 'groups') dialog.value = { repos: rowTargets(row) };
    else if (id === 'folder') await api.showItemInFolder(r.path, '');
    else if (id === 'terminal') await api.openInTerminal(r.path, chosen('terminal'));
    else if (id === 'copy') {
      await api.copyText(r.path);
      store.message = { kind: 'info', text: t('home.pathCopied') };
    } else if (id === 'remove') await remove(r);
  } catch (e) {
    store.message = { kind: 'error', text: `${r.name}: ${errMsg(e)}` };
  }
}
</script>

<template>
  <div ref="connEl" class="conn">
    <header class="conn__head">
      <div>
        <h1>{{ t('home.title') }}</h1>
        <p class="muted">{{ t('home.subtitle') }}</p>
      </div>
      <div class="conn__actions" data-tour="repos">
        <GnButton variant="primary" :disabled="store.busy" @click="store.addRepository()">{{ t('home.add') }}</GnButton>
        <GnButton :disabled="store.busy" data-testid="home-clone" @click="store.createDialog = 'clone'">{{ t('home.clone') }}<GnTooltip :text="t('clone.tip')" /></GnButton>
        <GnButton :disabled="store.busy" data-testid="home-new" @click="store.createDialog = 'init'">{{ t('home.new') }}<GnTooltip :text="t('create.tip')" /></GnButton>
        <GnButton :disabled="store.busy" @click="store.scanRoots()">{{ t('home.scan') }}</GnButton>
        <GnButton @click="showChangelog = true">{{ t('home.changelog') }}<GnTooltip :text="t('home.changelogTitle')" /></GnButton>
      </div>
    </header>

    <p v-if="teams.active" class="conn__team" role="status" data-testid="home-team">
      <GnIcon name="users" />
      <span>{{ t('home.team', { name: teams.active.name, here: teamHere.here, total: teamHere.total }) }}</span>
      <GnButton size="sm" variant="ghost" data-testid="home-team-open" @click="ws.openTeams()">{{ t('home.teamOpen') }}</GnButton>
    </p>

    <form class="conn__manual" @submit.prevent="addManual">
      <input v-model="manualPath" :placeholder="t('home.pathPlaceholder')" />
      <GnButton type="submit" :disabled="store.busy || !manualPath.trim()">{{ t('home.addPath') }}</GnButton>
    </form>

    <div v-if="store.repos.length || (catalogLoading && store.expected)" class="conn__bar">
      <input v-model="store.query" class="conn__search" :placeholder="t('home.search')" :aria-label="t('home.search')" />
      <div class="conn__sort" data-testid="home-sort">
        <span class="muted conn__lbl">{{ t('home.sortBy') }}</span>
        <ComboBox class="conn__sortbox" :options="sortOptions" :model-value="store.sort" :aria-label="t('home.sortBy')" @update:model-value="pickSort" />
        <GnIconButton :icon="store.dir === 'asc' ? 'up' : 'down'" :label="dirLabel" :title="t('home.dirToggle', { dir: dirLabel })" data-testid="home-dir" @click="store.dir = store.dir === 'asc' ? 'desc' : 'asc'" />
      </div>
      <GnSegmented :model-value="store.view" :options="viewOptions" :aria-label="t('home.view')" data-testid="home-view" @update:model-value="store.view = $event as HomeView" />
      <GnSegmented :model-value="store.density" :options="densityOptions" :aria-label="t('home.density')" :title="t('home.density')" data-testid="home-density" @update:model-value="store.density = $event as HomeDensity" />
    </div>
    <div v-if="store.repos.length || (catalogLoading && store.expected)" class="conn__bar conn__bar--filters">
      <div class="conn__chips" role="group" :aria-label="t('home.filter')">
        <GnChip v-for="f in HOME_FILTERS" :key="f" :model-value="store.filters.includes(f)" :data-filter="f" @update:model-value="store.toggleFilter(f)">{{ t(FILTER_KEYS[f]) }}</GnChip>
      </div>
      <span class="muted conn__count" :style="catalogLoading ? { visibility: 'hidden' } : undefined" role="status" data-testid="home-count">{{ countText }}</span>
      <span class="conn__grow" />
      <GnChip :model-value="selecting" data-testid="home-select" @update:model-value="toggleSelecting">{{ t('home.select') }}</GnChip>
      <GnButton v-if="store.view === 'groups'" size="sm" data-testid="home-new-group" @click="dialog = {}">{{ t('groups.newBtn') }}</GnButton>
      <GnIconButton v-if="store.view === 'groups'" icon="more" :label="t('groups.moreAll')" data-testid="home-groups-more" @click="openViewMenu" />
      <GnButton size="sm" :disabled="!rowTotal" data-testid="home-batch" @click="openBatch">{{ t('batch.menu') }}<GnTooltip :text="t('batch.tip')" /></GnButton>
      <GnButton size="sm" :disabled="!!store.progress" @click="store.refreshSummaries()">{{ t('home.refreshStatus') }}</GnButton>
      <GnButton size="sm" tone="accent" :disabled="!!store.progress" @click="store.fetchAll()">{{ t('home.fetchAll') }}<GnTooltip :text="t('home.fetchAllTitle')" /></GnButton>
      <GnButton size="sm" variant="primary" :disabled="!!store.progress" @click="store.pullSafe()">
        {{ t('home.pullSafe') }}
        <GnTooltip :text="t('home.pullSafeTitle')" />
      </GnButton>
    </div>
    <div v-if="selecting" class="conn__bar conn__pick" role="group" :aria-label="t('home.select')" data-testid="home-pick">
      <span role="status" data-testid="home-picked">{{ t('home.picked', { n: picked.length }) }}</span>
      <GnButton size="sm" data-testid="home-pick-all" @click="selectAll">{{ t('home.pickAll') }}</GnButton>
      <GnButton size="sm" :disabled="!picked.length" data-testid="home-pick-none" @click="selected = []">{{ t('home.pickNone') }}</GnButton>
      <GnButton size="sm" variant="primary" :disabled="!picked.length" data-testid="home-pick-groups" @click="dialog = { repos: picked }">{{ t('home.groups') }}</GnButton>
      <span class="conn__grow" />
      <GnButton size="sm" @click="toggleSelecting">{{ t('home.pickDone') }}</GnButton>
    </div>
    <p v-if="store.progress" class="muted">{{ t('home.progress', { label: store.progress.label, done: store.progress.done, total: store.progress.total }) }}</p>
    <div v-if="store.report" class="report">
      <div class="report__head">
        <strong>{{ store.report.title }}</strong>
        <GnButton size="sm" @click="store.report = null">{{ t('home.close') }}</GnButton>
      </div>
      <p v-if="!store.report.items.length" class="muted">{{ t('home.nothingToDo') }}</p>
      <ul>
        <li v-for="it in store.report.items" :key="it.name" :class="it.ok ? 'ok' : 'bad'">
          <GnIcon :name="it.ok ? 'check' : 'x'" /> <strong>{{ it.name }}</strong> — {{ it.text }}
        </li>
      </ul>
    </div>

    <p v-if="store.busy" class="muted">{{ t('home.busy') }}</p>
    <p v-if="store.message" :class="['msg', `msg--${store.message.kind}`]">{{ store.message.text }}</p>
    <div v-if="undo" class="msg msg--info msg--undo" role="status" data-testid="home-undo">
      <span>{{ undo.text }}</span>
      <GnButton size="sm" data-testid="home-undo-btn" @click="runUndo">{{ t('home.undo') }}</GnButton>
    </div>

    <!-- catálogo vazio: as formas de começar (também é a porta do primeiro uso guiado) -->
    <section v-if="store.loaded && !store.repos.length && !store.busy" class="start" data-testid="home-start" :aria-label="t('home.empty')">
      <p class="start__lead">{{ t('home.empty') }} {{ t('home.start.hint') }}</p>
      <div class="start__grid">
        <div class="start__card">
          <strong>{{ t('home.start.add.title') }}</strong>
          <p class="muted">{{ t('home.start.add.desc') }}</p>
          <GnButton variant="primary" :disabled="store.busy" data-testid="home-start-add" @click="store.addRepository()">{{ t('home.add') }}</GnButton>
        </div>
        <div class="start__card">
          <strong>{{ t('home.start.clone.title') }}</strong>
          <p class="muted">{{ t('home.start.clone.desc') }}</p>
          <GnButton data-testid="home-start-clone" @click="store.createDialog = 'clone'">{{ t('home.clone') }}</GnButton>
        </div>
        <div class="start__card">
          <strong>{{ t('home.start.scan.title') }}</strong>
          <p class="muted">{{ t('home.start.scan.desc') }}</p>
          <GnButton data-testid="home-start-scan" @click="store.scanRoots()">{{ t('home.scan') }}</GnButton>
        </div>
        <div class="start__card">
          <strong>{{ t('home.start.groups.title') }}</strong>
          <p class="muted">{{ t('home.start.groups.desc') }}</p>
          <GnButton data-testid="home-start-groups" @click="transfer = 'import'">{{ t('groups.import.menu') }}</GnButton>
        </div>
      </div>
    </section>
    <p v-else-if="store.loaded && store.view === 'favorites' && !store.groups.favorites.length && !store.busy" class="muted empty" data-testid="home-no-favorites">{{ t('home.noFavorites') }}</p>
    <p v-else-if="store.loaded && !rowTotal && !store.busy" class="muted empty">{{ t('home.noMatch') }}</p>

    <div v-if="showTip" class="firsttip" role="note" data-testid="home-groups-tip">
      <GnIcon name="grip" />
      <span>{{ t('home.groupsTip') }}</span>
      <GnButton size="sm" data-testid="home-groups-tip-ok" @click="seeTip">{{ t('home.groupsTipOk') }}</GnButton>
    </div>
    <span class="gn-sr" role="status">{{ catalogLoading ? t('home.loading') : '' }}</span>
    <div v-if="store.sections.length || (catalogLoading && store.expected)" class="conn__wrap">
      <!-- cabeçalho do modo Tabela: cada coluna ordenável é um botão (a ordem também está no seletor acima, para quem não usa a tabela) -->
      <div v-if="store.density === 'table'" class="conn__thead" data-testid="home-thead">
        <template v-for="c in COLUMNS" :key="c.key">
          <GnButton v-if="c.sort" size="sm" variant="ghost" :class="['th', `th--${c.cls}`]" :aria-label="t('home.sortCol', { col: t(c.label) })" :data-sort-col="c.sort" :aria-description="ariaSort(c)" @click="store.setSort(c.sort)">
            {{ t(c.label) }}<span v-if="c.sort === store.sort" class="th__arrow" aria-hidden="true"><GnIcon :name="store.dir === 'asc' ? 'up' : 'down'" /></span>
          </GnButton>
          <span v-else :class="['th', `th--${c.cls}`]">{{ t(c.label) }}</span>
        </template>
        <span class="th th--btns" />
      </div>

      <!-- os mesmos cartões, sem dados: o CSS de cada densidade dá a altura -->
      <div v-if="catalogLoading" class="conn__list" :class="`conn__list--${store.density}`" aria-hidden="true" data-testid="home-skeleton">
        <div v-for="i in store.expected" :key="i" class="repo">
          <span class="repo__grip" />
          <div class="repo__main">
            <div class="repo__c repo__c--name"><strong class="repo__skname"><GnSkeleton width="100%" /></strong></div>
            <div class="repo__c repo__c--branch"><GnBadge class="repo__skbadge" aria-hidden="true">&nbsp;</GnBadge></div>
            <div class="repo__c repo__c--sync" />
            <div class="repo__c repo__c--state repo__state"><GnBadge class="repo__skbadge" aria-hidden="true">&nbsp;</GnBadge></div>
            <div class="repo__c repo__c--commit"><GnSkeleton width="45%" /></div>
            <div class="repo__c repo__c--age"><GnSkeleton v-if="store.density !== 'comfortable'" width="70%" /></div>
            <div class="repo__foot"><span class="repo__path"><GnSkeleton width="30%" /></span></div>
          </div>
          <div class="repo__btns repo__btns--skel"><GnButton size="sm" tabindex="-1" disabled>{{ t('home.open') }}</GnButton><GnButton size="sm" tabindex="-1" disabled>{{ t('home.fetch') }}</GnButton></div>
        </div>
      </div>
      <template v-else>
      <component :is="titled ? 'section' : 'div'" v-for="p in parts" :key="p.key" class="sec" :aria-label="titled ? sectionName(p) : undefined" :data-section="p.key" :data-group="p.group?.name" @dragover="onDragOver($event, p)" @dragleave="onDragLeave($event, p.key)" @drop="onDrop($event, p)">
      <header v-if="titled" class="sec__head" :class="{ 'sec__head--err': p.group && editingId === p.group.id && editError }">
        <form v-if="p.group && editingId === p.group.id" class="sec__edit" data-testid="home-group-edit" @submit.prevent="saveName" @focusout="onEditFocusOut" @keydown.esc.prevent.stop="finishEdit">
          <input :ref="setNameInput" v-model="editText" class="sec__input" :aria-label="t('groups.name')" :aria-invalid="!!editError" :aria-describedby="editError ? 'home-group-err' : 'home-group-count'" spellcheck="false" autocomplete="off" data-testid="home-group-name" @input="editError = ''" />
          <GnIconButton icon="smile" :label="t('groups.emoji.pick')" aria-haspopup="menu" data-testid="home-group-emoji" @mousedown.prevent @click="openEmoji" />
          <span id="home-group-count" class="muted sec__count" :class="{ 'sec__count--over': nameCount > MAX_GROUP_NAME }" data-testid="home-group-count">{{ t('groups.nameCount', { n: nameCount, max: MAX_GROUP_NAME }) }}</span>
        </form>
        <template v-else>
          <GnIconButton v-if="p.group" icon="grip" class="sec__grip" draggable="true" :label="t('groups.drag.label', { name: p.group.name })" :title="t('groups.drag.tip')" data-testid="home-group-grip" @dragstart="onGroupDragStart($event, p)" @dragend="onGroupDragEnd" @keydown="onGroupGripKey($event, p)" />
          <GnButton size="sm" variant="ghost" class="sec__toggle" :aria-expanded="p.open" data-testid="home-section" @click="store.toggleSection(p.key)" @dblclick="p.group && startEdit(p.group.id)"><GnIcon :name="p.open ? 'chevron-down' : 'chevron-right'" /> <strong>{{ sectionName(p) }}</strong></GnButton>
          <GnIconButton v-if="p.group" icon="pencil" class="sec__pencil" :label="t('groups.renameOf', { name: p.group.name })" :title="t('groups.renameTip')" data-testid="home-group-rename" @click="startEdit(p.group.id)" />
        </template>
        <span class="muted sec__sum" data-testid="home-section-sum">{{ sectionText(p) }}</span>
        <GnIconButton v-if="p.group" icon="more" :label="t('groups.more', { name: p.group.name })" data-testid="home-group-more" @click="openGroupMenu($event, p)" />
        <!-- na linha de baixo: o resumo e o menu continuam ao lado do campo -->
        <p v-if="p.group && editingId === p.group.id && editError" id="home-group-err" class="sec__err" role="alert" data-testid="home-group-error">{{ editError }}</p>
      </header>
      <p v-if="p.open && p.group && !p.repos.length" class="muted sec__empty">{{ t('groups.empty') }}</p>
      <ul v-if="p.open && p.repos.length" class="conn__list" :class="`conn__list--${store.density}`" :aria-label="titled ? sectionName(p) : t('home.title')" :aria-busy="listBusy" data-testid="home-list">
        <li
          v-for="w in p.rows"
          :key="w.repo.id"
          class="repo"
          :class="{ 'repo--picked': selecting && isPicked(w), 'repo--child': w.child, 'repo--dragging': rowTargets(w).some((x) => dragIds.includes(x.id)) }"
          :data-repo="w.repo.name"
          :data-id="w.repo.id"
          @dblclick="selecting || open(w.repo)"
          @dragover="onCardOver($event, w, p)"
          @dragleave="onDragLeave($event, `card:${w.repo.id}`)"
          @drop="onCardDrop($event, w, p)"
        >
          <template v-for="r in [w.repo]" :key="r.id">
          <!-- só a alça arrasta: o resto do cartão continua abrindo o repositório. Pelo teclado: Espaço na alça pega, as setas escolhem, Espaço solta -->
          <GnIconButton icon="grip" class="repo__grip" draggable="true" :label="t('home.drag.label', { name: r.name })" :title="t('home.drag.tip')" :aria-pressed="kbd?.repoId === r.id ? 'true' : undefined" data-testid="home-grip" @dragstart="onDragStart($event, w, p)" @dragend="onDragEnd" @click.stop @dblclick.stop @keydown="onGripKey($event, w, p)" @blur="kbd && cancelKbd()" />
          <input v-if="selecting" type="checkbox" class="repo__pick" :checked="isPicked(w)" :indeterminate="isPartly(w)" :aria-label="t('home.pickOne', { name: r.name })" @change="toggleSelected(w)" />
          <div class="repo__main" @click="onCard(w)">
            <div class="repo__c repo__c--name">
              <strong>{{ r.name }}</strong>
              <GnBadge v-if="r.isWsl" tone="accent">WSL2</GnBadge>
              <GnButton v-if="w.members" size="sm" class="repo__wt" :tone="wtChanged(w) ? 'warn' : 'neutral'" aria-haspopup="menu" :aria-label="t('home.wt.label', { name: r.name, n: w.members.length })" :aria-description="wtTip(w)" data-testid="home-worktrees" @click.stop="openWtMenu($event, w)" @dblclick.stop><GnIcon name="git-branch" />{{ w.members.length }}<span class="repo__wtword">worktrees</span><GnTooltip :text="wtTip(w)" /></GnButton>
            </div>
            <div class="repo__c repo__c--branch">
              <GnBadge v-if="!sum(r) && !sumError(r)" class="repo__skbadge" aria-hidden="true">&nbsp;</GnBadge>
              <GnBadge v-else-if="sum(r)" tone="accent" icon="git-branch">{{ sum(r)!.branch }}<GnTooltip :text="sum(r)!.upstream ? t('home.upstream', { name: sum(r)!.upstream ?? '' }) : t('home.noUpstream')" /></GnBadge>
            </div>
            <div class="repo__c repo__c--sync"><SyncIndicator v-if="sum(r)" :sync="sum(r)!" hide-no-upstream /></div>
            <div class="repo__c repo__c--state repo__state">
              <template v-if="sum(r)">
                <GnBadge v-if="changesOf(sum(r)!)" tone="warn" icon="point">{{ t('home.changes', { n: changesOf(sum(r)!) }) }}<GnTooltip :text="t('home.changesTitle')" /></GnBadge>
                <GnBadge v-if="sum(r)!.conflicted" tone="danger" icon="alert">{{ t('home.conflicts', { n: sum(r)!.conflicted }) }}</GnBadge>
                <GnBadge v-if="sum(r)!.stash" tone="neutral" data-testid="home-stash">{{ t('home.stash', { n: sum(r)!.stash }) }}</GnBadge>
                <GnBadge v-if="!sum(r)!.upstream && !sum(r)!.detached" tone="neutral">{{ t('home.noUpstreamBadge') }}</GnBadge>
                <GnBadge v-if="syncState(sum(r)!) === 'in-sync' && !changesOf(sum(r)!) && !sum(r)!.conflicted" tone="success">{{ t('home.upToDate') }}</GnBadge>
              </template>
              <span v-else-if="sumError(r)" class="state-err">{{ t('home.noStatus') }}<GnTooltip :text="sumError(r)" /></span>
              <template v-else><span class="gn-sr">{{ t('home.loadingStatus') }}</span><GnBadge class="repo__skbadge" aria-hidden="true">&nbsp;</GnBadge></template>
              <template v-if="showSize">
                <GnBadge v-if="health(r)" tone="neutral" data-testid="home-size">{{ formatBytes(health(r)!.gitBytes, dateLocale) }}<GnTooltip :text="healthTip(health(r)!)" /></GnBadge>
                <span v-else class="muted repo__none" data-testid="home-no-size">{{ t('home.health.none') }}<GnTooltip :text="t('home.health.noneTip')" /></span>
              </template>
              <GnButton v-if="health(r)?.reasons.length" size="sm" class="repo__wt" :aria-label="t('home.health.open', { name: r.name })" :aria-description="healthTip(health(r)!)" data-testid="home-health" @click.stop="openHealth(r)" @dblclick.stop>{{ t('home.health.worth') }}<GnTooltip :text="healthTip(health(r)!)" /></GnButton>
              <span v-if="store.working[r.id]" class="muted">{{ store.working[r.id] === 'fetch' ? t('home.fetching') : t('home.updating') }}</span>
            </div>
            <div class="repo__c repo__c--commit" data-testid="home-commit">
              <template v-if="sum(r)">
                <template v-if="sum(r)!.lastCommit">
                  <span class="repo__msg">{{ sum(r)!.lastCommit!.subject }}</span>
                  <span class="repo__by">{{ t('home.commitBy', { author: sum(r)!.lastCommit!.author, when: agoText(sum(r)!.lastCommit!.date) }) }}</span>
                  <GnTooltip :text="commitTip(sum(r)!)" />
                </template>
                <span v-else class="muted">{{ t('home.noCommits') }}</span>
              </template>
              <GnSkeleton v-else-if="!sumError(r)" width="45%" />
            </div>
            <div class="repo__c repo__c--age muted" data-testid="home-age">{{ sum(r)?.lastCommit ? agoText(sum(r)!.lastCommit!.date) : '' }}</div>
            <div class="repo__foot">
              <span class="repo__path"><bdi dir="ltr">{{ r.path }}</bdi><GnTooltip :text="r.path" /></span>
              <span class="muted repo__time">{{ footText(r) }}</span>
            </div>
          </div>
          <div class="repo__btns">
            <GnButton size="sm" tone="accent" @click="open(r)">{{ t('home.open') }}</GnButton>
            <GnButton size="sm" :disabled="!!store.working[r.id]" @click="fetchOne(r)">{{ t('home.fetch') }}<GnTooltip :text="t('home.fetchTitle')" /></GnButton>
            <GnButton size="sm" tone="accent" :disabled="!!store.working[r.id] || !sum(r)?.upstream" @click="pullOne(r)">{{ t('home.pull') }}<GnTooltip :text="t('home.pullTitle')" /></GnButton>
            <GnIconButton icon="star" class="repo__star" :class="{ 'repo__star--on': starred(w) }" :label="t('home.favorite', { name: r.name })" :title="t(starred(w) ? 'home.unstar' : 'home.star')" :aria-pressed="starred(w)" data-testid="home-star" @click.stop="star(w)" />
            <GnIconButton icon="more" :label="t('home.more')" data-testid="home-more" @click.stop="openMenu($event, w)" />
          </div>
          </template>
        </li>
      </ul>
      </component>
      <div v-if="dragIds.length" class="newzone" data-testid="home-new-zone" @dragover="onNewOver" @dragleave="onDragLeave($event, 'new')" @drop="onNewDrop"><GnIcon name="plus" /> {{ t('home.drop.new') }}</div>
      </template>
    </div>
    <!-- o texto vem de `say` (fora do Vue) -->
    <span ref="dragStatus" class="gn-sr" role="status" data-testid="home-drag-status" />
    <div ref="ghost" class="ghost" aria-hidden="true" />
    <ContextMenu v-if="groupMenu" focus-first :x="groupMenu.x" :y="groupMenu.y" :items="groupItems" @select="onGroupMenu" @close="groupMenu = null" />
    <ContextMenu v-if="wtMenu" focus-first :x="wtMenu.x" :y="wtMenu.y" :items="wtItems" @select="onWtMenu" @close="wtMenu = null" />
    <ContextMenu v-if="viewMenu" focus-first :x="viewMenu.x" :y="viewMenu.y" :items="viewItems" @select="onViewMenu" @close="viewMenu = null" />
    <BatchDialog v-if="store.batch" :repos="store.batch" @close="store.batch = null" />
    <GroupCleanupDialog v-if="store.cleanupGroup" :repos="store.cleanupGroup.repos" :group="store.cleanupGroup.group" @close="store.cleanupGroup = null" />
    <RepoGroupsTransfer v-if="transfer" :mode="transfer" @close="transfer = null" />
    <ContextMenu v-if="emojiMenu" focus-first :grid="5" :x="emojiMenu.x" :y="emojiMenu.y" :items="emojiItems" @select="onEmoji" @close="onEmoji('')" />
    <RepoGroupsDialog v-if="dialog" :repos="dialog.repos" :group="dialog.group" @close="dialog = null" />
    <ConfirmDialog v-if="removing" :title="t('groups.deleteTitle', { name: removing.name })" :lines="[t('groups.deleteText')]" :confirm-label="t('groups.delete')" danger @confirm="removeGroup" @cancel="removing = null" />
    <ContextMenu v-if="menu" focus-first :x="menu.x" :y="menu.y" :items="menuItems" @select="onMenu" @close="menu = null" />
    <ChangelogDialog v-if="showChangelog" @close="showChangelog = false" />
    <RepoCreateDialog v-if="store.createDialog" :mode="store.createDialog" :initial-url="store.cloneUrl" @cancel="(store.createDialog = null), (store.cloneUrl = '')" @done="(created($event, store.createDialog!), (store.cloneUrl = ''))" />
  </div>
</template>

<style scoped lang="scss">
// A tela cresce com a janela (até ~1400 px): em monitor largo não sobra uma coluna estreita com as laterais vazias.
.conn {
  padding: 20px 28px;
  max-width: 1400px;
  margin: 0 auto;
  h1 { margin: 0 0 4px; font-size: 20px; }
  &__head { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 16px; align-items: flex-start; margin-bottom: 14px; }
  &__actions { display: flex; flex-wrap: wrap; gap: 8px; }
  &__manual { display: flex; gap: 8px; margin-bottom: 10px; input { flex: 1; } }
  &__team { display: flex; align-items: center; gap: var(--gn-space-2); margin: 0 0 10px; padding: var(--gn-space-2) var(--gn-space-3); border-radius: var(--gn-radius); background: color-mix(in srgb, var(--gn-teal) 12%, transparent); color: var(--gn-text); span { flex: 1; } }
  &__bar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-bottom: 10px; }
  &__bar--filters { margin-bottom: 12px; }
  &__pick { padding: 6px 10px; border: 1px solid var(--gn-border); border-radius: var(--gn-radius); font-size: 12px; }
  &__search { flex: 1; min-width: 220px; }
  &__sort { display: inline-flex; align-items: center; gap: 6px; }
  &__lbl { font-size: 12px; }
  &__sortbox { min-width: 170px; }
  &__chips { display: inline-flex; flex-wrap: wrap; gap: 6px; }
  &__count { font-size: 12px; }
  &__grow { flex: 1; }
  // a rolagem lateral corta o que passa das bordas: 8 px de folga (sem mudar o lugar de nada) para a linha de onde o grupo arrastado cai
  &__wrap { overflow-x: auto; padding: 8px 0; margin: -8px 0; }
  &__list { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; }
}
.sec {
  & + & { margin-top: 14px; }
  &__head { display: flex; align-items: center; gap: 4px 8px; margin-bottom: 6px; min-width: 0; }
  // só quando há um erro no nome: ele desce para a linha de baixo (sem isso, um nome longo cortaria com reticências)
  &__head--err { flex-wrap: wrap; }
  &__toggle { min-width: 0; padding-left: 2px; strong { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } }
  &__sum { font-size: 12px; white-space: nowrap; }
  // grupo vazio: a moldura tracejada mostra onde soltar
  &__empty { padding: 14px; margin-bottom: 4px; font-size: 12px; text-align: center; border: 1px dashed var(--gn-border); border-radius: var(--gn-radius); }
  // a alça do título: muda a ordem dos grupos
  &__grip.gn-btn { cursor: grab; color: var(--gn-muted); opacity: 0.45; &:active { cursor: grabbing; } }
  &__head:hover &__grip.gn-btn, &__grip.gn-btn:focus-visible { opacity: 1; }
  // o lápis: discreto, forte ao passar o mouse no título ou com o foco nele
  &__pencil { opacity: 0.5; }
  &__head:hover &__pencil, &__pencil:focus-visible { opacity: 1; }
  // o nome sendo trocado, no lugar do título
  &__edit { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 6px; min-width: 0; }
  &__input { width: min(340px, 60vw); font-weight: 600; }
  &__count { font-size: 11px; white-space: nowrap; margin-right: 10px; }
  &__count--over { color: var(--gn-danger); }
  &__err { flex: 1 0 100%; margin: 0; font-size: 12px; color: var(--gn-danger); }
  // onde o arrastado vai cair (a moldura, a linha entre grupos e o aviso): desenhado por `paint`, numa folha de estilo à parte
}
// aparece só enquanto arrasta: soltar aqui cria um grupo
.newzone {
  margin-top: 14px; padding: 14px; text-align: center; color: var(--gn-muted);
  border: 2px dashed var(--gn-border); border-radius: var(--gn-radius);
}
// a cópia pequena que segue o mouse: fora da tela, só serve de imagem para o arraste
// a dica de primeira vez, no topo da lista
.firsttip {
  display: flex; align-items: center; gap: 10px; padding: 8px 12px; margin-bottom: 10px; font-size: 12px;
  border: 1px solid var(--gn-accent); border-radius: var(--gn-radius); background: color-mix(in srgb, var(--gn-accent) 8%, transparent);
  span { flex: 1; }
}
.ghost { position: fixed; top: -100px; left: 0; padding: 4px 10px; border-radius: var(--gn-radius); background: var(--gn-surface-2); border: 1px solid var(--gn-accent); color: var(--gn-text); font-size: 12px; white-space: nowrap; pointer-events: none; }
.muted { color: var(--gn-muted); margin: 0; }
.state-err { color: var(--gn-danger); font-size: 12px; }
.report {
  border: 1px solid var(--gn-border); border-radius: var(--gn-radius); padding: 8px 12px; margin-bottom: 12px; background: var(--gn-bg);
  &__head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px; }
  ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 2px; font-size: 12px; max-height: 180px; overflow: auto; }
  .ok { color: var(--gn-success); }
  .bad { color: var(--gn-danger); }
}
.empty { padding: 30px 0; text-align: center; }
.msg {
  padding: 7px 10px;
  border-radius: var(--gn-radius);
  margin: 0 0 10px;
  white-space: pre-wrap;
  &--info { background: color-mix(in srgb, var(--gn-success) 12%, transparent); color: var(--gn-success); }
  &--undo { display: flex; align-items: center; gap: 10px; }
  &--error { background: color-mix(in srgb, var(--gn-danger) 12%, transparent); color: var(--gn-danger); }
}

// --- catálogo vazio ---------------------------------------------------------------------------------------------------------------------------
.start {
  padding: 28px 0;
  &__lead { text-align: center; margin: 0 0 16px; color: var(--gn-muted); }
  &__grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 12px; }
  &__card {
    display: flex; flex-direction: column; align-items: flex-start; gap: 6px; padding: 14px 16px;
    background: var(--gn-surface-2); border: 1px solid var(--gn-border); border-radius: var(--gn-radius-lg);
    p { flex: 1; font-size: 12px; margin-bottom: 6px; }
  }
}

// --- um cartão por repositório (as três densidades usam o mesmo HTML; só o CSS muda) ------------------------------------------
.repo {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  padding: 10px 14px;
  background: var(--gn-surface-2);
  border: 1px solid var(--gn-border);
  border-radius: var(--gn-radius);
  // com centenas de repositórios, o navegador só desenha o que está na tela (o tamanho estimado mantém a barra de rolagem estável)
  content-visibility: auto;
  contain-intrinsic-size: auto 92px;
  // o mouse em cima clareia meio degrau (o degrau inteiro é o dos botões discretos de dentro do cartão)
  &:hover { background: color-mix(in srgb, var(--gn-hover) 50%, var(--gn-surface-2)); }
  &__main { flex: 1; min-width: 0; cursor: pointer; }
  &__pick { flex: none; margin: 0; cursor: pointer; }
  &--picked { border-color: var(--gn-accent); }
  // um worktree à mostra, abaixo do cartão do repositório dele
  &--child { margin-left: 22px; }
  // a alça: discreta, forte ao passar o mouse ou com o foco; só ela arrasta. Ocupa 8 px (18 - 8 - 2), mais o espaço do cartão
  &__grip { flex: none; align-self: stretch; width: 18px; margin: -4px -2px -4px -8px; }
  &__grip.gn-btn.gn-icon-btn { // .gn-icon-btn: ganha do tamanho mínimo do kit (a alça é estreita de propósito)
    min-width: 18px; padding: 0; justify-content: center; color: var(--gn-muted); opacity: 0.45; cursor: grab;
    &:hover, &:focus-visible { opacity: 1; color: var(--gn-text); }
    &:active { cursor: grabbing; }
  }
  &:hover &__grip.gn-btn { opacity: 0.8; }
  &--dragging { opacity: 0.4; }
  &__wt { flex-shrink: 0; gap: 4px; font-weight: 400; }
  &__btns { display: flex; flex-shrink: 0; gap: 6px; }
  &__btns--skel { visibility: hidden; }
  &__none { font-size: 12px; white-space: nowrap; }
  &__star--on { color: var(--gn-warn); :deep(svg) { fill: currentColor; } }
  &__path .gn-skel { direction: ltr; }
  &__skname { display: inline-block; width: 120px; }
  // o selo com um espaço no lugar do texto: a linha de base (e a altura da linha) é a do selo de verdade
  &__skbadge { width: 84px; border-color: transparent !important; background: color-mix(in srgb, var(--gn-muted) 26%, transparent); opacity: var(--gn-ind-opacity, 1); }
  &__c { min-width: 0; }
  &__state { display: flex; flex-wrap: wrap; align-items: center; gap: 5px; }
  &__msg { color: var(--gn-text); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }
  &__by { color: var(--gn-muted); white-space: nowrap; flex-shrink: 0; }
  &__foot { display: flex; align-items: baseline; gap: 12px; }
  // o caminho corta o COMEÇO (o que identifica é o fim: a pasta do projeto); o <bdi dir="ltr"> mantém a ordem certa dos trechos
  &__path { flex: 1; min-width: 0; direction: rtl; text-align: left; font-family: var(--gn-mono); font-size: 12px; color: var(--gn-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  &__time { font-size: 11px; flex-shrink: 0; white-space: nowrap; }
}

// confortável (padrão): linha 1 nome, branch, sincronização e selos; linha 2 último commit; linha 3 caminho e "última busca"
.conn__list--comfortable .repo__main {
  display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px;
  .repo__c--name { display: inline-flex; align-items: center; gap: 6px; }
  .repo__c--commit { flex: 1 0 100%; display: flex; gap: 6px; font-size: 12px; }
  .repo__c--age { display: none; }
  .repo__foot { flex: 1 0 100%; }
  .repo__c:empty { display: none; }
}

// compacto: uma linha por repositório
.conn__list--compact {
  gap: 4px;
  .repo { padding: 5px 12px; contain-intrinsic-size: auto 38px; }
  .repo__main { display: flex; align-items: center; gap: 4px 10px; }
  .repo__wtword { display: none; }
  .repo__c--name { display: inline-flex; align-items: center; gap: 6px; flex: 0 0 190px; overflow: hidden; strong { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } }
  .repo__c--state { flex: 0 1 auto; flex-wrap: nowrap; }
  .repo__c--commit { flex: 1 1 0; display: flex; font-size: 12px; }
  .repo__by, .repo__foot { display: none; }
  .repo__c--age { flex: 0 0 104px; text-align: right; font-size: 12px; white-space: nowrap; }
  .repo__c:empty { display: none; }
}

// tabela: colunas alinhadas, com cabeçalho que ordena. Em janela estreita rola na horizontal em vez de espremer.
$cols: minmax(150px, 1.2fr) minmax(100px, 0.8fr) minmax(210px, 1.5fr) minmax(70px, 0.5fr) minmax(170px, 1.6fr) minmax(100px, 0.6fr);
.conn__thead {
  display: grid; grid-template-columns: $cols 284px; align-items: center; gap: 0 10px; min-width: 1172px;
  // a alça ocupa 8 px, mais o espaço de 10 px: o cabeçalho começa 18 px depois, para as colunas ficarem alinhadas
  padding: 0 15px 0 33px; margin-bottom: 4px; font-size: 12px; color: var(--gn-muted);
  // o cabeçalho é texto que se clica, não uma fileira de botões com moldura
  .th { text-align: left; justify-content: flex-start; padding: 2px 0; border: none; background: none; color: var(--gn-muted); font-size: 12px; min-width: 0; }
  button.th:hover:not(:disabled) { background: none; color: var(--gn-text); }
  .th__arrow { margin-left: 4px; display: inline-flex; vertical-align: middle; color: var(--gn-accent); --gn-icon-size: 12px; }
}
.conn__list--table {
  gap: 2px; min-width: 1172px;
  .repo { padding: 6px 14px; gap: 10px; contain-intrinsic-size: auto 42px; }
  .repo__main { display: grid; grid-template-columns: $cols; align-items: center; gap: 0 10px; }
  .repo__btns { flex: 0 0 284px; }
  .repo__wtword { display: none; }
  // sem recuo: as colunas continuam alinhadas com o cabeçalho
  .repo--child { margin-left: 0; box-shadow: inset 3px 0 0 var(--gn-accent); }
  // no HTML o selo de sincronização vem antes dos selos de estado (leitura do cartão); a coluna "Alterações" vem antes de "Remoto"
  .repo__c--state { order: 3; }
  .repo__c--sync { order: 4; }
  .repo__c--commit { order: 5; }
  .repo__c--age { order: 6; }
  .repo__c--name { display: inline-flex; align-items: center; gap: 6px; overflow: hidden; strong { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } }
  .repo__c--commit { display: flex; font-size: 12px; overflow: hidden; }
  .repo__by, .repo__foot { display: none; }
  .repo__c--age { font-size: 12px; white-space: nowrap; }
  .repo__c--state { flex-wrap: nowrap; overflow: hidden; }
}
</style>
