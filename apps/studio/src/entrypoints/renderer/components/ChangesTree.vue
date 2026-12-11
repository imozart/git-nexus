<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { GnBadge, GnButton, GnIcon, GnSkeleton, GnStatusLetter, GnTooltip } from '@git-nexus/ui-kit';
import type { FileEntry } from '@git-nexus/git-core/pure';
import { CHANGE_GROUPS, checkState, groupEntries, splitPath, statusLabel, statusLetter, type ChangeGroup } from '../changes';
import { t, type MessageKey } from '../i18n';

// Lista de alterações (#412): No commit, Fora do commit e Novos, com a caixa de marcar e a letra do estado em cada linha; "Incluir tudo" e
// "Descartar" no rodapé. Arrastar para um grupo inclui ou tira do commit.
type GroupId = ChangeGroup;
const GROUP_LABEL: Record<GroupId, MessageKey> = { staged: 'tree.staged', unstaged: 'tree.unstaged', untracked: 'tree.untracked' };
const GROUP_EMPTY: Record<GroupId, MessageKey> = { staged: 'tree.emptyStaged', unstaged: 'tree.emptyChanges', untracked: 'tree.emptyNew' };

const props = defineProps<{
  entries: FileEntry[];
  conflicted: string[];
  activePath: string | null;
  /** A primeira carga: cada grupo mostra o formato das linhas, na quantidade esperada. */
  loading?: boolean;
  /** Quantos arquivos se espera em cada grupo (o estado que a tela inicial já leu); sem isso, uma linha. */
  expected?: Record<GroupId, number>;
}>();
const emit = defineEmits<{
  (e: 'open', path: string): void;
  /** Incluir (true) ou remover (false) do commit. */
  (e: 'toggle', paths: string[], include: boolean): void;
  /** Arquivos soltos sobre um grupo (arrastar e soltar). */
  (e: 'move', paths: string[], target: GroupId): void;
  (e: 'menu', p: { x: number; y: number; paths: string[] }): void;
  (e: 'resolve'): void;
  /** Descartar as alterações destes arquivos (a tela confirma). */
  (e: 'discard', paths: string[]): void;
}>();

// Filtro de arquivos (útil com milhares de alterações): vale para o que se vê, inclusive o checkbox do grupo.
const filter = ref('');
const visibleEntries = computed(() => {
  const q = filter.value.trim().toLowerCase();
  return q ? props.entries.filter((e) => e.path.toLowerCase().includes(q)) : props.entries;
});
const groups = computed(() => groupEntries(visibleEntries.value));
const flat = computed(() => CHANGE_GROUPS.flatMap((g) => groups.value[g]));
const byPath = computed(() => new Map(props.entries.map((e) => [e.path, e])));

// ---------------------------------------------------------------- seleção (independente do checkbox)
const selection = ref(new Set<string>());
let anchor: string | null = null;
watch(
  () => props.entries,
  (list) => {
    const alive = new Set(list.map((e) => e.path));
    const next = new Set([...selection.value].filter((p) => alive.has(p)));
    if (next.size !== selection.value.size) selection.value = next;
  },
);

function onRowClick(ev: MouseEvent, e: FileEntry) {
  const additive = ev.ctrlKey || ev.metaKey;
  if (ev.shiftKey && anchor) {
    const a = flat.value.findIndex((x) => x.path === anchor);
    const b = flat.value.findIndex((x) => x.path === e.path);
    const [lo, hi] = a < b ? [a, b] : [b, a];
    const range = flat.value.slice(lo, hi + 1).map((x) => x.path);
    selection.value = new Set(additive ? [...selection.value, ...range] : range);
  } else if (additive) {
    const next = new Set(selection.value);
    if (!next.delete(e.path)) next.add(e.path);
    selection.value = next;
    anchor = e.path;
  } else {
    selection.value = new Set([e.path]);
    anchor = e.path;
  }
  emit('open', e.path);
}

const selectGroup = (g: GroupId) => (selection.value = new Set(groups.value[g].map((e) => e.path)));

// ---------------------------------------------------------------- checkbox
/** Linha dentro de uma seleção múltipla: o checkbox vale para todos os selecionados. */
function toggleRow(e: FileEntry) {
  const include = checkState(e) !== 'checked';
  const paths = selection.value.has(e.path) && selection.value.size > 1 ? [...selection.value] : [e.path];
  emit('toggle', paths, include);
}
// ---------------------------------------------------------------- rodapé
/** "Incluir tudo": o que ainda está fora do commit (inteiro ou em parte). */
const outside = computed(() => props.entries.filter((e) => checkState(e) !== 'checked').map((e) => e.path));
const includeAll = () => outside.value.length && emit('toggle', outside.value, true);
/** "Descartar": os selecionados ou, sem seleção, o arquivo aberto. */
const toDiscard = computed(() => (selection.value.size ? [...selection.value] : props.activePath && byPath.value.has(props.activePath) ? [props.activePath] : []));
const discard = () => toDiscard.value.length && emit('discard', toDiscard.value);

// ---------------------------------------------------------------- menu
function openMenu(ev: MouseEvent, e: FileEntry) {
  if (!selection.value.has(e.path)) {
    selection.value = new Set([e.path]);
    anchor = e.path;
  }
  emit('menu', { x: ev.clientX, y: ev.clientY, paths: [...selection.value] });
}
function openGroupMenu(ev: MouseEvent, g: GroupId) {
  const paths = groups.value[g].map((e) => e.path);
  if (!paths.length) return;
  selection.value = new Set(paths);
  emit('menu', { x: ev.clientX, y: ev.clientY, paths });
}

// ---------------------------------------------------------------- arrastar e soltar
const MIME = 'application/x-gitnexus-files';
const dropOver = ref<GroupId | null>(null);

function onDragStart(ev: DragEvent, e: FileEntry) {
  if (!selection.value.has(e.path)) selection.value = new Set([e.path]);
  const paths = [...selection.value];
  ev.dataTransfer?.setData(MIME, JSON.stringify(paths));
  ev.dataTransfer?.setData('text/plain', paths.join('\n'));
  if (ev.dataTransfer) ev.dataTransfer.effectAllowed = 'move';
}
const isOurs = (ev: DragEvent) => ev.dataTransfer?.types.includes(MIME) ?? false;
function onDragOver(ev: DragEvent, g: GroupId) {
  if (!isOurs(ev)) return;
  ev.preventDefault();
  dropOver.value = g;
}
function onDragLeave(ev: DragEvent, g: GroupId) {
  const to = ev.relatedTarget as Node | null;
  if (!to || !(ev.currentTarget as HTMLElement).contains(to)) if (dropOver.value === g) dropOver.value = null;
}
function onDrop(ev: DragEvent, g: GroupId) {
  dropOver.value = null;
  const raw = ev.dataTransfer?.getData(MIME);
  if (!raw) return;
  ev.preventDefault();
  emit('move', JSON.parse(raw) as string[], g);
}

// ---------------------------------------------------------------- seleção por retângulo (arrastar no espaço vazio)
const root = ref<HTMLElement>();
const band = ref<{ left: number; top: number; width: number; height: number } | null>(null);
let bandOrigin: { x: number; y: number; base: Set<string> } | null = null;

function onBandStart(ev: MouseEvent) {
  if (ev.button !== 0) return;
  if ((ev.target as HTMLElement).closest('.file, .grp__head, button, input, .summary')) return;
  bandOrigin = { x: ev.clientX, y: ev.clientY, base: ev.ctrlKey || ev.metaKey ? new Set(selection.value) : new Set() };
  window.addEventListener('mousemove', onBandMove);
  window.addEventListener('mouseup', onBandEnd);
}
function onBandMove(ev: MouseEvent) {
  if (!bandOrigin) return;
  const left = Math.min(bandOrigin.x, ev.clientX);
  const top = Math.min(bandOrigin.y, ev.clientY);
  const width = Math.abs(ev.clientX - bandOrigin.x);
  const height = Math.abs(ev.clientY - bandOrigin.y);
  if (width < 4 && height < 4) return;
  band.value = { left, top, width, height };
  const next = new Set(bandOrigin.base);
  root.value?.querySelectorAll<HTMLElement>('.file[data-path]').forEach((el) => {
    const r = el.getBoundingClientRect();
    if (r.bottom >= top && r.top <= top + height && r.right >= left && r.left <= left + width) next.add(el.dataset.path!);
  });
  selection.value = next;
}
function onBandEnd() {
  bandOrigin = null;
  band.value = null;
  window.removeEventListener('mousemove', onBandMove);
  window.removeEventListener('mouseup', onBandEnd);
}
onBeforeUnmount(onBandEnd);

// ---------------------------------------------------------------- teclado
function onKey(ev: KeyboardEvent) {
  if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'a') {
    ev.preventDefault();
    selection.value = new Set(flat.value.map((e) => e.path));
  } else if (ev.key === ' ' && selection.value.size) {
    ev.preventDefault();
    const first = byPath.value.get([...selection.value][0]!);
    if (first) emit('toggle', [...selection.value], checkState(first) !== 'checked');
  } else if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
    ev.preventDefault();
    const i = flat.value.findIndex((e) => e.path === props.activePath);
    const next = flat.value[Math.max(0, Math.min(flat.value.length - 1, i + (ev.key === 'ArrowDown' ? 1 : -1)))];
    if (next) {
      selection.value = new Set([next.path]);
      anchor = next.path;
      emit('open', next.path);
    }
  }
}

// ---------------------------------------------------------------- apresentação
const collapsed = ref<Record<GroupId, boolean>>({ staged: false, unstaged: false, untracked: false });
// Só desenha uma janela de linhas por grupo: com milhares de arquivos, desenhar todos custava segundos (e dezenas de
// milhares de nós no DOM). "Mostrar mais" amplia; o filtro e as ações do grupo continuam valendo para TODOS.
const PAGE = 500;
const limit = ref<Record<GroupId, number>>({ staged: PAGE, unstaged: PAGE, untracked: PAGE });
const rows = (g: GroupId) =>
  groups.value[g].slice(0, limit.value[g]).map((e) => ({ e, ...splitPath(e.path), letter: statusLetter(e), state: checkState(e) }));
const hidden = (g: GroupId) => Math.max(0, groups.value[g].length - limit.value[g]);
const showMore = (g: GroupId, all = false) => (limit.value[g] = all ? Number.MAX_SAFE_INTEGER : limit.value[g] + PAGE);
watch(filter, () => (limit.value = { staged: PAGE, unstaged: PAGE, untracked: PAGE }));
// navegar (setas) ou abrir um arquivo além da janela amplia o grupo para ele aparecer
watch(
  () => props.activePath,
  (p) => {
    if (!p) return;
    for (const g of CHANGE_GROUPS) {
      const i = groups.value[g].findIndex((e) => e.path === p);
      if (i >= limit.value[g]) limit.value[g] = i + PAGE;
    }
  },
);

</script>

<template>
  <div class="tree">
  <div ref="root" class="tree__list" tabindex="0" :aria-label="t('tree.label')" @mousedown="onBandStart" @keydown="onKey">
    <span class="gn-sr" role="status">{{ loading ? t('tree.loading') : '' }}</span>
    <input
      v-if="(loading && expected ? expected.staged + expected.unstaged + expected.untracked : entries.length) > 30 || filter"
      v-model="filter"
      class="filter"
      :placeholder="t('tree.filter')"
      :aria-label="t('tree.filter')"
      spellcheck="false"
      @mousedown.stop
      @keydown.stop
    />

    <section v-if="conflicted.length" class="grp">
      <div class="grp__head grp__head--warn">
        <span class="grp__title">{{ t('tree.conflicted') }}</span>
        <span class="grp__count">{{ conflicted.length }}</span>
        <GnButton size="sm" variant="primary" @click="emit('resolve')">{{ t('tree.resolve') }}</GnButton>
      </div>
      <div v-for="f in conflicted" :key="f" class="file file--conflict">
        <GnStatusLetter letter="U" />
        <span class="file__name">{{ splitPath(f).name }}</span>
        <span class="file__dir">{{ splitPath(f).dir }}</span>
      </div>
    </section>

    <section
      v-for="g in CHANGE_GROUPS"
      :key="g"
      class="grp"
      :class="{ 'grp--drop': dropOver === g }"
      :data-group="g"
      @dragover="onDragOver($event, g)"
      @dragleave="onDragLeave($event, g)"
      @drop="onDrop($event, g)"
    >
      <!-- o título recolhe o grupo; o botão do meio ou o direito abrem o menu (incluir ou tirar todos do commit, descartar…) -->
      <button
        type="button"
        class="grp__head"
        :aria-expanded="!collapsed[g]"
        @click="collapsed[g] = !collapsed[g]"
        @dblclick="selectGroup(g)"
        @mousedown.middle.prevent
        @auxclick.middle.prevent="openGroupMenu($event, g)"
        @contextmenu.prevent="openGroupMenu($event, g)"
      >
        <span class="grp__title">{{ t(GROUP_LABEL[g]) }}</span>
        <span class="grp__count" :aria-label="t('tree.files', { n: loading && expected ? expected[g] : groups[g].length })">{{ loading && expected ? expected[g] : groups[g].length }}</span>
      </button>

      <div v-show="!collapsed[g]" :aria-busy="!!loading">
        <template v-if="loading">
          <div v-for="i in Math.min(expected?.[g] ?? 0, PAGE)" :key="i" class="fileskel"><span class="fileskel__cb" aria-hidden="true" /><span class="fileskel__st" aria-hidden="true" /><GnSkeleton /></div>
        </template>
        <div
          v-for="r in rows(g)"
          :key="r.e.path"
          class="file"
          :class="{ 'file--sel': selection.has(r.e.path), 'file--active': activePath === r.e.path }"
          :data-path="r.e.path"
          draggable="true"
          @click="onRowClick($event, r.e)"
          @dragstart="onDragStart($event, r.e)"
          @mousedown.middle.prevent
          @auxclick.middle.prevent="openMenu($event, r.e)"
          @contextmenu.prevent="openMenu($event, r.e)"
        >
          <input
            type="checkbox"
            class="cb"
            :checked="r.state === 'checked'"
            :indeterminate="r.state === 'partial'"
            :aria-label="t(r.state === 'checked' ? 'tree.removeOne' : 'tree.includeOne', { name: r.e.path })"
            @click.stop
            @change="toggleRow(r.e)"
          />
          <GnStatusLetter :letter="r.letter" />
          <span class="file__name" :class="`name--${r.letter === '?' ? 'N' : r.letter}`">{{ r.name }}</span>
          <span class="file__dir">{{ r.dir }}</span>
          <GnBadge v-if="r.state === 'partial'" tone="warn" class="tag">{{ t('tree.partialTag') }}</GnBadge>
          <GnTooltip :text="`${statusLabel(r.letter)} · ${r.state === 'checked' ? t('tree.stateChecked') : r.state === 'partial' ? t('tree.statePartial') : t('tree.statePending')}\n${r.e.path}`" />
        </div>
        <div v-if="hidden(g)" class="more">
          <GnButton size="sm" @click="showMore(g)">{{ t('tree.showMore', { n: Math.min(PAGE, hidden(g)) }) }}</GnButton>
          <GnButton v-if="hidden(g) > PAGE" size="sm" @click="showMore(g, true)">{{ t('tree.showAll', { n: hidden(g) }) }}</GnButton>
        </div>
        <p v-if="loading && !expected?.[g]" class="grp__empty"><GnSkeleton width="45%" /></p>
        <p v-else-if="!loading && !groups[g].length" class="grp__empty">{{ filter ? t('tree.emptyFilter') : t(GROUP_EMPTY[g]) }}</p>
      </div>
    </section>

    <div v-if="band" class="band" :style="{ left: band.left + 'px', top: band.top + 'px', width: band.width + 'px', height: band.height + 'px' }" />
  </div>
  <!-- rodapé discreto: incluir o que falta e descartar a seleção (ou o arquivo aberto) -->
  <div class="tree__foot" data-testid="tree-foot">
    <GnButton size="sm" variant="ghost" :disabled="!outside.length || loading" data-testid="tree-include-all" @click="includeAll">
      <GnIcon name="plus" /> {{ t('tree.includeAllShort') }}<GnTooltip :text="t('tree.includeAllTip', { n: outside.length })" />
    </GnButton>
    <GnButton size="sm" variant="ghost" :disabled="!toDiscard.length" data-testid="tree-discard" @click="discard">
      <GnIcon name="reset" /> {{ t('tree.discard') }}<GnTooltip :text="toDiscard.length > 1 ? t('tree.discardTipMany', { n: toDiscard.length }) : t('tree.discardTip')" />
    </GnButton>
    <span class="tree__sel" role="status">{{ selection.size > 1 ? t('tree.selected', { n: selection.size }) : '' }}</span>
  </div>
  </div>
</template>

<style scoped lang="scss">
.tree { display: flex; flex-direction: column; height: 100%; min-height: 0; }
.tree__list {
  flex: 1;
  min-height: 0;
  overflow: auto;
  outline: none;
  user-select: none;
  position: relative;
  padding: 4px 6px 8px;
  &:focus-visible { box-shadow: inset 0 0 0 2px var(--gn-accent); }
}
.grp {
  margin-top: 4px;
  border-radius: var(--gn-radius);
  &--drop { background: color-mix(in srgb, var(--gn-accent) 12%, transparent); outline: 2px dashed var(--gn-accent); outline-offset: -2px; }
  // o título do grupo: caixa-alta pequena e a contagem à direita, sem borda (#412)
  &__head {
    display: flex;
    align-items: center;
    gap: 6px;
    width: 100%;
    padding: 6px 8px 4px;
    font: inherit;
    text-align: left;
    color: var(--gn-muted);
    background: none;
    border: 0;
    border-radius: var(--gn-radius-sm);
    cursor: pointer;
    &:hover { color: var(--gn-text); }
    &:focus-visible { outline: 2px solid var(--gn-accent); outline-offset: -2px; }
    &[aria-expanded='false'] .grp__title::after { content: ' ›'; }
    &--warn { cursor: default; .grp__title { color: var(--gn-warn); } }
  }
  &__title { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: var(--gn-fs-detail); font-weight: 600; letter-spacing: 0.06em; text-transform: uppercase; }
  &__count { flex: none; min-width: 18px; padding: 0 5px; border-radius: 8px; font-size: 11px; line-height: 16px; text-align: center; font-variant-numeric: tabular-nums; background: var(--gn-surface-2); color: var(--gn-text-2); }
}
.cb { margin: 0; accent-color: var(--gn-accent); cursor: pointer; flex-shrink: 0; }
// a linha do arquivo e a linha que ocupa o lugar dela na primeira carga: a mesma caixa, a mesma altura
.file, .fileskel {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: var(--gn-gap-file) 8px;
  border-radius: var(--gn-radius-sm);
  cursor: default;
  white-space: nowrap;
}
.fileskel__cb { width: 13px; height: 13px; flex-shrink: 0; border-radius: 3px; background: color-mix(in srgb, var(--gn-muted) 20%, transparent); }
.fileskel__st { width: 16px; height: 16px; flex-shrink: 0; border-radius: var(--gn-radius-sm); background: color-mix(in srgb, var(--gn-muted) 26%, transparent); opacity: var(--gn-ind-opacity, 1); }
.file {
  &:hover { background: var(--gn-surface-2); }
  &--sel { background: color-mix(in srgb, var(--gn-accent) 14%, transparent); }
  &--active { background: color-mix(in srgb, var(--gn-accent) 24%, transparent); }
  &--conflict { color: var(--gn-warn); }
  &__name { overflow: hidden; text-overflow: ellipsis; flex-shrink: 0; max-width: 60%; color: var(--gn-text); }
  &__dir { color: var(--gn-muted); font-size: 12px; overflow: hidden; text-overflow: ellipsis; min-width: 0; flex: 1; }
}
// o nome fica na cor do texto; a letra tingida (GnStatusLetter) já diz o estado. Só o apagado continua riscado
.name--D { color: var(--gn-muted); text-decoration: line-through; }
.grp__empty { margin: 0; padding: 2px 8px 6px; font-size: 12px; color: var(--gn-muted); }
.band { position: fixed; z-index: 50; pointer-events: none; background: color-mix(in srgb, var(--gn-accent) 15%, transparent); border: 1px solid var(--gn-accent); }
.filter { display: block; width: calc(100% - 4px); margin: 2px 2px 4px; }
.more { display: flex; flex-wrap: wrap; gap: 6px; padding: 6px 8px; }
.tree__foot {
  display: flex;
  align-items: center;
  gap: 2px;
  padding: 6px 8px;
  border-top: 1px solid var(--gn-border);
  :deep(.gn-btn) { color: var(--gn-text-2); white-space: nowrap; flex-shrink: 0; }
}
.tree__sel { margin-left: auto; font-size: 11px; color: var(--gn-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
</style>
