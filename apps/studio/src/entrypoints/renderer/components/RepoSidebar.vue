<script setup lang="ts">
// Barra lateral do repositório (#411): Locais, Remotas, Pull requests, Tags, Stashes e Worktrees, com a contagem e um filtro no topo, sempre à
// vista ao lado das visões. Clicar numa branch troca (com confirmação se há alterações); o menu de contexto dela compara, faz merge, rebase,
// renomeia e apaga. Quem executa as ações de branch é o seletor de branch do cabeçalho (ws.requestBranch): as regras, as confirmações e os
// avisos são os mesmos. A barra dobra até ficar só com os ícones, muda de largura pela borda e lembra as duas coisas.
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useElementWidth } from '../use-element-width';
import { GnButton, GnIcon, GnIconButton, GnTooltip, type GnIconName } from '@git-nexus/ui-kit';
import type { BranchList, ChangeRequest, RepositoryMeta, StashEntry, TagInfo, WorktreeInfo } from '@git-nexus/git-core/pure';
import { api } from '../api';
import { t, type MessageKey } from '../i18n';
import { useWorkspaceStore, type BranchRequestAction } from '../stores/workspace';
import { openWorktreeFolder } from '../worktree-open';
import {
  DEFAULT_SIDEBAR,
  HIDE_BELOW,
  RAIL_BELOW,
  SIDEBAR_MAX,
  SIDEBAR_MIN,
  clampWidth,
  parseSidebarPrefs,
  sidebarSections,
  type SidebarPrefs,
  type SidebarRow,
  type SidebarSectionId,
} from '../repo-sidebar-core';
import ConfirmDialog from './ConfirmDialog.vue';
import ContextMenu, { type MenuItem } from './ContextMenu.vue';

const props = defineProps<{ repo: RepositoryMeta }>();
const ws = useWorkspaceStore();

const KEY = 'gitnexus.repoSidebar';
const prefs = ref<SidebarPrefs>(parseSidebarPrefs(localStorage.getItem(KEY)));
watch(prefs, (p) => localStorage.setItem(KEY, JSON.stringify(p)), { deep: true });

const SECTION: Record<SidebarSectionId, { label: MessageKey; icon: GnIconName }> = {
  local: { label: 'rsb.local', icon: 'git-branch' },
  remote: { label: 'rsb.remote', icon: 'cloud' },
  prs: { label: 'rsb.prs', icon: 'pull-request' },
  tags: { label: 'rsb.tags', icon: 'tag' },
  stashes: { label: 'rsb.stashes', icon: 'stash' },
  worktrees: { label: 'rsb.worktrees', icon: 'folder' },
};

// ---------------------------------------------------------------- dados
const branches = ref<BranchList | null>(null);
const prs = ref<ChangeRequest[] | null>(null);
const tags = ref<TagInfo[]>([]);
const stashes = ref<StashEntry[]>([]);
const worktrees = ref<WorktreeInfo[]>([]);
const loaded = ref(false);

/** Cada lista vem sozinha: uma que falha (sem remoto, sem conta) não esconde as outras. */
async function load(): Promise<void> {
  const path = props.repo.path;
  const [b, tg, st, wt] = await Promise.allSettled([api.listBranches(path), api.listTags(path), api.listStashes(path), api.listWorktrees(path)]);
  if (b.status === 'fulfilled') branches.value = b.value;
  tags.value = tg.status === 'fulfilled' ? tg.value : [];
  stashes.value = st.status === 'fulfilled' ? st.value : [];
  worktrees.value = wt.status === 'fulfilled' ? wt.value.items.filter((w) => !w.current && !w.bare) : [];
  loaded.value = true;
  void loadPrs();
}
/** Pull requests só com o servidor conhecido e uma conta guardada; sem isso a seção não aparece (o painel de PRs explica como conectar). */
async function loadPrs(): Promise<void> {
  try {
    const info = await api.hostingInfo(props.repo.path);
    prs.value = info.supported && info.hasToken ? await api.listChangeRequests(props.repo.path, 'open') : null;
  } catch {
    prs.value = null;
  }
}
onMounted(() => void load());
watch(() => ws.versions[props.repo.id], () => void load());

// ---------------------------------------------------------------- filtro e seções
const query = ref('');
const more = ref(new Set<SidebarSectionId>());
const sections = computed(() =>
  sidebarSections({ branches: branches.value, prs: prs.value, tags: tags.value, stashes: stashes.value, worktrees: worktrees.value }, query.value, more.value),
);
const isClosed = (id: SidebarSectionId) => prefs.value.closed.includes(id) && !query.value.trim();
function toggleSection(id: SidebarSectionId): void {
  const c = prefs.value.closed;
  prefs.value.closed = c.includes(id) ? c.filter((x) => x !== id) : [...c, id];
}
function showMore(id: SidebarSectionId): void {
  more.value = new Set([...more.value, id]);
}

// ---------------------------------------------------------------- dobrar e largura
const rootEl = ref<HTMLElement>();
// a largura da área do repositório (o pai da barra), que não depende da barra: sem laço de redimensionamento
const hostEl = ref<HTMLElement | null>(null);
onMounted(() => (hostEl.value = rootEl.value?.parentElement ?? null));
const hostWidth = useElementWidth(hostEl);
/** Área estreita: só os ícones, sem mexer na preferência. "Abrir" mostra a barra inteira até dobrá-la de novo ou a área mudar de faixa. */
const narrow = computed(() => hostWidth.value > 0 && hostWidth.value < RAIL_BELOW);
const gone = computed(() => hostWidth.value > 0 && hostWidth.value < HIDE_BELOW);
const peek = ref(false);
watch(narrow, () => (peek.value = false));
const collapsed = computed(() => (narrow.value ? !peek.value : prefs.value.collapsed));
function toggleCollapsed(): void {
  if (narrow.value) peek.value = !peek.value;
  else prefs.value.collapsed = !prefs.value.collapsed;
}
/** Na barra dobrada, o ícone de uma seção abre a barra e leva o foco ao título dela. */
async function openSection(id: SidebarSectionId): Promise<void> {
  if (narrow.value) peek.value = true;
  else prefs.value.collapsed = false;
  prefs.value.closed = prefs.value.closed.filter((x) => x !== id);
  await nextTick();
  rootEl.value?.querySelector<HTMLElement>(`[data-section-head="${id}"]`)?.focus();
}
let drag: { x: number; w: number } | null = null;
function onResizeStart(e: PointerEvent): void {
  drag = { x: e.clientX, w: prefs.value.width };
  (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
}
function onResizeMove(e: PointerEvent): void {
  if (drag) prefs.value.width = clampWidth(drag.w + e.clientX - drag.x);
}
function onResizeEnd(): void {
  drag = null;
}
function onResizeKey(e: KeyboardEvent): void {
  const step = e.shiftKey ? 48 : 16;
  const to = e.key === 'ArrowLeft' ? prefs.value.width - step : e.key === 'ArrowRight' ? prefs.value.width + step : e.key === 'Home' ? SIDEBAR_MIN : e.key === 'End' ? SIDEBAR_MAX : null;
  if (to === null) return;
  e.preventDefault();
  prefs.value.width = clampWidth(to);
}

// ---------------------------------------------------------------- teclado: um item da lista por vez no Tab, as setas andam
const focusKey = ref<string | null>(null);
const flatRows = computed(() => sections.value.filter((s) => !isClosed(s.id)).flatMap((s) => s.rows));
const tabbable = computed(() => (flatRows.value.some((r) => r.key === focusKey.value) ? focusKey.value : (flatRows.value[0]?.key ?? null)));
function rowEl(key: string): HTMLElement | null {
  return rootEl.value?.querySelector<HTMLElement>(`[data-row="${CSS.escape(key)}"]`) ?? null;
}
function onRowKey(e: KeyboardEvent, row: SidebarRow): void {
  const list = flatRows.value;
  const i = list.findIndex((r) => r.key === row.key);
  const to = e.key === 'ArrowDown' ? i + 1 : e.key === 'ArrowUp' ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? list.length - 1 : -1;
  if ((e.key === 'F10' && e.shiftKey) || e.key === 'ContextMenu') {
    e.preventDefault();
    openMenu(row, e.currentTarget as HTMLElement);
    return;
  }
  if (to < 0 || to >= list.length) return;
  e.preventDefault();
  focusKey.value = list[to]!.key;
  rowEl(list[to]!.key)?.focus();
}

// ---------------------------------------------------------------- ações
const confirmSwitch = ref<{ name: string; kind: 'local' | 'remote'; n: number } | null>(null);
/** Trocar de branch: com alterações na pasta, confirma antes (elas vão junto, se o Git deixar). */
async function checkout(name: string, kind: 'local' | 'remote'): Promise<void> {
  const s = await api.getRepoSummary(props.repo.path).catch(() => null);
  const n = s ? s.staged + s.unstaged + s.untracked : 0;
  if (n > 0) confirmSwitch.value = { name, kind, n };
  else ws.requestBranch(props.repo, 'checkout', name, kind);
}
function doConfirmSwitch(): void {
  const c = confirmSwitch.value;
  confirmSwitch.value = null;
  if (c) ws.requestBranch(props.repo, 'checkout', c.name, c.kind);
}
function activate(row: SidebarRow): void {
  focusKey.value = row.key;
  if (row.section === 'local') {
    if (!row.current) void checkout(row.ref, 'local');
  } else if (row.section === 'remote') void checkout(row.ref, 'remote');
  else if (row.section === 'prs') ws.openTools(props.repo, 'hosting');
  else if (row.section === 'tags') ws.openCommit(props.repo, row.ref);
  else if (row.section === 'stashes') ws.openTools(props.repo, 'stash');
  else if (row.section === 'worktrees') void openWorktreeFolder(row.ref);
}

const menu = ref<{ x: number; y: number; row: SidebarRow } | null>(null);
function openMenu(row: SidebarRow, el: HTMLElement | null, ev?: MouseEvent): void {
  const r = el?.getBoundingClientRect();
  menu.value = { x: ev?.clientX ?? (r ? r.left + 24 : 80), y: ev?.clientY ?? (r ? r.bottom : 80), row };
}
const menuItems = computed<MenuItem[]>(() => {
  const row = menu.value?.row;
  if (!row) return [];
  if (row.section === 'local' || row.section === 'remote') {
    const here = !!row.current;
    const local = row.section === 'local';
    return [
      { id: 'checkout', label: t('rsb.checkout'), disabled: here },
      { id: 'new', label: t('rsb.newFrom') },
      { id: 'sep1', separator: true },
      { id: 'compare', label: t('rsb.compare'), disabled: here },
      { id: 'merge', label: t('rsb.merge'), disabled: here },
      { id: 'rebase', label: t('rsb.rebase'), disabled: here },
      ...(local
        ? [{ id: 'sep2', separator: true } as MenuItem, { id: 'rename', label: t('rsb.rename') }, { id: 'delete', label: t('rsb.delete'), disabled: here, danger: true } as MenuItem]
        : []),
    ];
  }
  if (row.section === 'tags') return [{ id: 'open', label: t('rsb.openTag') }];
  if (row.section === 'stashes') return [{ id: 'open', label: t('rsb.openStash') }];
  if (row.section === 'prs') return [{ id: 'open', label: t('rsb.openPrs') }];
  return [{ id: 'open', label: t('rsb.openWorktree') }];
});
function onMenu(id: string): void {
  const row = menu.value?.row;
  menu.value = null;
  if (!row) return;
  if (id === 'open' || id === 'checkout') return activate(row);
  ws.requestBranch(props.repo, id as BranchRequestAction, row.ref, row.section === 'remote' ? 'remote' : 'local');
}

const rowIcon = (row: SidebarRow): GnIconName => (row.section === 'local' && row.current ? 'check' : SECTION[row.section].icon);
const rowLabel = (row: SidebarRow): string =>
  row.section === 'local'
    ? t(row.current ? 'rsb.rowCurrent' : 'rsb.rowLocal', { name: row.label })
    : row.section === 'remote'
      ? t('rsb.rowRemote', { name: row.label })
      : row.label;

onBeforeUnmount(() => (drag = null));
</script>

<template>
  <nav
    ref="rootEl"
    class="rsb"
    :class="{ 'rsb--collapsed': collapsed, 'rsb--gone': gone }"
    :style="collapsed ? undefined : { width: prefs.width + 'px' }"
    :aria-label="t('rsb.label')"
    data-testid="repo-sidebar"
    :data-collapsed="collapsed ? 'true' : 'false'"
    :data-narrow="narrow ? 'true' : undefined"
  >
    <!-- dobrada: um ícone por seção, com a contagem; o clique abre a barra na seção -->
    <template v-if="collapsed">
      <GnIconButton icon="sidebar-expand" :label="t('rsb.expand')" data-testid="rsb-toggle" @click="toggleCollapsed" />
      <GnButton
        v-for="s in sections"
        :key="s.id"
        variant="ghost"
        size="sm"
        class="rsb__rail"
        :aria-label="t('rsb.railItem', { label: t(SECTION[s.id].label), n: s.total })"
        :data-rail="s.id"
        @click="openSection(s.id)"
      >
        <GnIcon :name="SECTION[s.id].icon" /><span class="rsb__railn" aria-hidden="true">{{ s.total }}</span><GnTooltip :text="t('rsb.railItem', { label: t(SECTION[s.id].label), n: s.total })" />
      </GnButton>
    </template>

    <template v-else>
      <div class="rsb__top">
        <label class="rsb__find">
          <GnIcon name="filter" />
          <input v-model="query" type="text" :placeholder="t('rsb.filter')" :aria-label="t('rsb.filter')" spellcheck="false" autocomplete="off" data-testid="rsb-filter" @keydown.esc="query = ''" />
        </label>
        <GnIconButton icon="sidebar-collapse" :label="t('rsb.collapse')" data-testid="rsb-toggle" @click="toggleCollapsed" />
      </div>

      <div class="rsb__scroll" :aria-busy="!loaded">
        <section v-for="s in sections" :key="s.id" class="rsb__sec" :data-section="s.id" :aria-labelledby="`rsb-${repo.id}-${s.id}`">
          <h3 class="rsb__h">
            <GnButton
              :id="`rsb-${repo.id}-${s.id}`"
              variant="ghost"
              size="sm"
              class="rsb__head"
              :aria-expanded="!isClosed(s.id)"
              :data-section-head="s.id"
              @click="toggleSection(s.id)"
            >
              <span class="rsb__title">{{ t(SECTION[s.id].label) }}</span>
              <span class="rsb__count" :aria-label="t('rsb.count', { n: s.total })">{{ s.total }}</span>
            </GnButton>
          </h3>
          <ul v-if="!isClosed(s.id)" class="rsb__list" role="list">
            <li v-for="row in s.rows" :key="row.key">
              <GnButton
                variant="ghost"
                size="sm"
                class="rsb__row"
                :class="{ 'rsb__row--current': row.current }"
                :tabindex="row.key === tabbable ? 0 : -1"
                :aria-current="row.current ? 'true' : undefined"
                :aria-label="rowLabel(row)"
                aria-haspopup="menu"
                :data-row="row.key"
                @click="activate(row)"
                @contextmenu.prevent="openMenu(row, $event.currentTarget as HTMLElement, $event)"
                @keydown="onRowKey($event, row)"
                @focus="focusKey = row.key"
              >
                <GnIcon :name="rowIcon(row)" />
                <span class="rsb__name">{{ row.label }}</span>
                <span v-if="row.hint" class="rsb__hint" aria-hidden="true">{{ row.hint }}</span>
                <GnTooltip :text="row.hint ? `${row.label} · ${row.hint}` : row.label" />
              </GnButton>
            </li>
            <li v-if="!s.rows.length" class="rsb__empty">{{ query.trim() ? t('rsb.noMatch') : t('rsb.none') }}</li>
            <li v-if="s.hidden">
              <GnButton variant="ghost" size="sm" class="rsb__more" :data-more="s.id" @click="showMore(s.id)">{{ t('rsb.more', { n: s.hidden }) }}</GnButton>
            </li>
          </ul>
        </section>
      </div>

      <!-- a borda muda a largura: arrastar, ou as setas com o foco nela -->
      <div
        class="rsb__resize"
        role="separator"
        tabindex="0"
        aria-orientation="vertical"
        :aria-label="t('rsb.resize')"
        :aria-valuenow="prefs.width"
        :aria-valuemin="SIDEBAR_MIN"
        :aria-valuemax="SIDEBAR_MAX"
        data-testid="rsb-resize"
        @pointerdown="onResizeStart"
        @pointermove="onResizeMove"
        @pointerup="onResizeEnd"
        @pointercancel="onResizeEnd"
        @dblclick="prefs.width = DEFAULT_SIDEBAR.width"
        @keydown="onResizeKey"
      />
    </template>

    <ContextMenu v-if="menu" :x="menu.x" :y="menu.y" :items="menuItems" focus-first @select="onMenu" @close="menu = null" />
    <ConfirmDialog
      v-if="confirmSwitch"
      :title="t('rsb.switchTitle', { name: confirmSwitch.name })"
      :lines="[t('rsb.switchText', { n: confirmSwitch.n })]"
      :confirm-label="t('rsb.switch')"
      @confirm="doConfirmSwitch"
      @cancel="confirmSwitch = null"
    />
  </nav>
</template>

<style scoped lang="scss">
.rsb {
  position: relative;
  display: flex;
  flex-direction: column;
  flex: none;
  min-height: 0;
  background: var(--gn-bg);
  border-right: 1px solid var(--gn-border);
  &--gone { display: none; }
  &--collapsed { width: 44px; align-items: center; gap: 4px; padding: 8px 0; }
  &__top { display: flex; align-items: center; gap: 4px; padding: 8px 8px 6px; }
  &__find {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 6px;
    height: 28px;
    padding: 0 8px;
    border: 1px solid var(--gn-border);
    border-radius: var(--gn-radius);
    background: var(--gn-surface);
    color: var(--gn-muted);
    --gn-icon-size: 14px;
    &:focus-within { border-color: var(--gn-accent); }
    input { flex: 1; min-width: 0; border: 0; outline: 0; background: none; color: var(--gn-text); font: inherit; font-size: var(--gn-fs-ui); }
  }
  &__scroll { flex: 1; min-height: 0; overflow: auto; padding: 0 6px 10px; }
  &__sec { margin-top: 6px; }
  &__h { margin: 0; font: inherit; }
  &__head.gn-btn {
    width: 100%;
    justify-content: space-between;
    padding: 4px 8px;
    font-size: var(--gn-fs-detail);
    font-weight: 600;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--gn-muted);
  }
  &__count { font-variant-numeric: tabular-nums; font-weight: 500; }
  &__list { list-style: none; margin: 0; padding: 0; }
  &__row.gn-btn {
    width: 100%;
    justify-content: flex-start;
    gap: 8px;
    padding: 4px 8px;
    font-weight: 400;
    color: var(--gn-text-2);
    --gn-icon-size: 14px;
    :deep(svg) { flex: none; color: var(--gn-muted); }
  }
  &__row--current.gn-btn { color: var(--gn-text); font-weight: 600; background: color-mix(in srgb, var(--gn-accent) 14%, transparent); :deep(svg) { color: var(--gn-accent); } }
  &__name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; text-align: left; }
  &__hint { flex: none; font-size: var(--gn-fs-detail); color: var(--gn-muted); font-variant-numeric: tabular-nums; }
  &__empty { padding: 4px 8px; font-size: var(--gn-fs-detail); color: var(--gn-muted); }
  &__more.gn-btn { padding: 2px 8px; font-size: var(--gn-fs-detail); color: var(--gn-accent); }
  &__rail.gn-btn { position: relative; width: 34px; height: 34px; padding: 0; justify-content: center; color: var(--gn-text-2); --gn-icon-size: 16px; }
  &__railn { position: absolute; right: 1px; bottom: 1px; min-width: 14px; padding: 0 3px; border-radius: 7px; font-size: 10px; line-height: 14px; background: var(--gn-surface-2); color: var(--gn-muted); }
  &__resize {
    position: absolute;
    top: 0;
    right: -3px;
    bottom: 0;
    width: 6px;
    cursor: col-resize;
    z-index: 2;
    &:hover { background: var(--gn-accent); }
    // foco visível pelo teclado: contorno, não só a cor
    &:focus-visible { background: var(--gn-accent); outline: 2px solid var(--gn-accent); outline-offset: 1px; }
  }
}
</style>
