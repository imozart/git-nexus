<script setup lang="ts">
// Pesquisa em vários repositórios (#419): a área "Pesquisa" da barra da esquerda (Ctrl+3). O campo grande com Aa / ab / .*, as abas Código,
// Histórico e Arquivos com a contagem, os resultados agrupados por arquivo com o repositório num selo e o trecho destacado; ao lado, onde procurar
// (os grupos), os filtros e o estado do índice. Clicar numa linha abre a janela de pesquisa do repositório naquele arquivo (lá se edita e substitui).
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import { GnBadge, GnButton, GnEmptyState, GnIcon, GnSearchField, GnSegmented, GnTooltip } from '@git-nexus/ui-kit';
import type { HistoryHit, RepositoryMeta, SearchHit, SearchIndexInfo } from '@git-nexus/git-core/pure';
import { api } from '../api';
import { t } from '../i18n';
import { pieces } from '../search-window-core';
import {
  SEARCH_VIEW_KEY,
  codeQuery,
  codeTotals,
  groupByFile,
  groupCounts,
  hitCount,
  historyQuery,
  indexSummary,
  matchFiles,
  mergeHistory,
  readViewPrefs,
  reposInScope,
  textMatcher,
  type SearchTab,
} from '../search-view-core';
import { useRepositoriesStore } from '../stores/repositories';
import { useSearchStore } from '../stores/search';
import { useSettingsStore } from '../stores/settings';
import { SEARCH_TAB, useWorkspaceStore } from '../stores/workspace';

const repos = useRepositoriesStore();
const search = useSearchStore();
const settings = useSettingsStore();
const ws = useWorkspaceStore();

function loadPrefs() {
  try {
    return readViewPrefs(JSON.parse(localStorage.getItem(SEARCH_VIEW_KEY) ?? '{}'));
  } catch {
    return readViewPrefs(null);
  }
}
const prefs = reactive(loadPrefs());
watch(prefs, () => {
  try {
    localStorage.setItem(SEARCH_VIEW_KEY, JSON.stringify(prefs));
  } catch {
    /* sem armazenamento: só não lembra */
  }
});

const catalog = ref<RepositoryMeta[]>([]);
const scope = computed(() => reposInScope(catalog.value, repos.groups, prefs.groupIds));
const counts = computed(() => groupCounts(catalog.value, repos.groups));
const byId = computed(() => new Map(catalog.value.map((r) => [r.id, r])));

// ---------- a busca ----------
const code = ref<Array<{ repo: RepositoryMeta; hits: SearchHit[] }>>([]);
const history = ref<Array<{ repo: RepositoryMeta; hits: HistoryHit[] }>>([]);
const files = ref<Array<{ repo: RepositoryMeta; path: string }>>([]);
const running = ref(0);
const searched = ref('');
const ms = ref<number | null>(null);
const cut = ref(false);
const failed = ref(0);
const regexError = ref('');
let seq = 0;
let codeId = '';
let histId = '';
let startedAt = 0;
let codeLeft = 0;
const tracked = new Map<string, string[]>();
const offs: Array<() => void> = [];

const groups = computed(() => groupByFile(code.value));
const totals = computed(() => codeTotals(groups.value));
const commits = computed(() => mergeHistory(history.value));

async function run(): Promise<void> {
  const my = ++seq;
  void stop();
  code.value = [];
  history.value = [];
  files.value = [];
  cut.value = false;
  failed.value = 0;
  ms.value = null;
  regexError.value = '';
  const pattern = prefs.pattern;
  searched.value = pattern.trim() ? pattern : '';
  if (!pattern.trim()) return;
  if (prefs.regex && !textMatcher(prefs)) {
    regexError.value = t('find.regexError', { msg: '' }).replace(/:\s*$/, '');
    return;
  }
  const list = scope.value;
  if (!list.length) return;
  startedAt = performance.now();
  // código: os repositórios em paralelo (o worker limita a concorrência)
  codeId = `pv-${my}`;
  running.value++;
  try {
    const st = await api.startMultiSearch(
      list.map((r) => r.id),
      codeQuery(prefs),
      codeId,
    );
    codeLeft = st.repos.length;
    failed.value += st.rejected.length;
    if (!codeLeft) running.value--;
  } catch {
    running.value--;
    failed.value = list.length;
  }
  // arquivos: a lista versionada de cada repositório (guardada na sessão)
  void (async () => {
    running.value++;
    const out: Array<{ repo: RepositoryMeta; path: string }> = [];
    for (const r of list) {
      if (my !== seq) break;
      let paths = tracked.get(r.id);
      if (!paths) {
        try {
          paths = await api.listTrackedFiles(r.path);
        } catch {
          paths = [];
        }
        tracked.set(r.id, paths);
      }
      for (const p of matchFiles(paths, prefs)) out.push({ repo: r, path: p });
      if (out.length >= 300) break;
    }
    if (my === seq) files.value = out.slice(0, 300);
    running.value--;
  })();
  // história: um repositório de cada vez (o pickaxe percorre a história toda), até 20 repositórios
  void (async () => {
    running.value++;
    histId = `pvh-${my}`;
    for (const r of list.slice(0, 20)) {
      if (my !== seq) break;
      await new Promise<void>((done) => {
        const id = `${histId}#${r.id}`;
        const hits: HistoryHit[] = [];
        const offB = api.onHistoryBatch((e) => {
          if (e.id === id) hits.push(...e.hits);
        });
        const offD = api.onHistoryDone((e) => {
          if (e.id !== id) return;
          offB();
          offD();
          if (my === seq && hits.length) history.value = [...history.value, { repo: r, hits }];
          done();
        });
        api.startHistorySearch(r.path, { ...historyQuery(prefs), timeoutMs: 15_000 }, id).catch(() => (offB(), offD(), done()));
      });
    }
    running.value--;
  })();
  void loadIndex(list);
}

async function stop(): Promise<void> {
  const ids = [codeId, histId].filter(Boolean);
  codeId = '';
  histId = '';
  running.value = 0;
  for (const id of ids) await api.cancelSearch(id).catch(() => undefined);
}

let timer: ReturnType<typeof setTimeout> | undefined;
watch(
  () => [prefs.pattern, prefs.caseSensitive, prefs.wholeWord, prefs.regex, prefs.include, prefs.exclude, prefs.revision, prefs.groupIds.join()],
  () => {
    clearTimeout(timer);
    timer = setTimeout(() => void run(), 400);
  },
);

// ---------- o índice ----------
const index = ref<SearchIndexInfo[]>([]);
async function loadIndex(list: RepositoryMeta[]): Promise<void> {
  const infos = await Promise.all(list.slice(0, 50).map((r) => api.getSearchIndex(r.path).catch(() => null)));
  index.value = infos.filter((x): x is SearchIndexInfo => !!x);
}
const idx = computed(() => indexSummary(index.value));

onMounted(async () => {
  offs.push(
    api.onSearchBatch((e) => {
      if (!codeId || !e.id.startsWith(`${codeId}#`) || !e.repoId || !e.hits.length) return;
      const repo = byId.value.get(e.repoId);
      if (!repo) return;
      const at = code.value.findIndex((x) => x.repo.id === repo.id);
      if (at < 0) code.value = [...code.value, { repo, hits: [...e.hits] }];
      else code.value = code.value.map((x, i) => (i === at ? { repo, hits: [...x.hits, ...e.hits] } : x));
    }),
    api.onSearchDone((e) => {
      if (!codeId || !e.id.startsWith(`${codeId}#`)) return;
      if (!e.ok && !e.cancelled && e.reason !== 'noRevision') failed.value++;
      if (e.truncated) cut.value = true;
      if (--codeLeft <= 0) {
        running.value = Math.max(0, running.value - 1);
        ms.value = Math.round(performance.now() - startedAt);
      }
    }),
  );
  try {
    catalog.value = await api.getKnownRepositories();
  } catch {
    catalog.value = [];
  }
  if (prefs.pattern.trim()) void run();
  focusField();
});
onBeforeUnmount(() => {
  clearTimeout(timer);
  void stop();
  offs.forEach((off) => off());
});

// a tela pode ser aberta de novo com outro catálogo (um repositório novo): recarrega ao voltar a ela
const rootEl = ref<HTMLElement>();
/** Ao abrir a tela, o foco vai ao campo (dá para digitar direto depois do Ctrl+3). */
const focusField = () => void nextTick(() => rootEl.value?.querySelector<HTMLElement>('[data-testid="pv-field"] textarea, [data-testid="pv-field"] input')?.focus());
watch(
  () => ws.activeId,
  async (id) => {
    if (id !== SEARCH_TAB) return;
    focusField();
    try {
      catalog.value = await api.getKnownRepositories();
    } catch {
      /* fica o que havia */
    }
  },
);

// ---------- o que a tela mostra ----------
const tabOptions = computed(() => [
  { value: 'code' as SearchTab, label: t('pv.tab.code', { n: totals.value.hits }) },
  { value: 'history' as SearchTab, label: t('pv.tab.history', { n: commits.value.length }) },
  { value: 'files' as SearchTab, label: t('pv.tab.files', { n: files.value.length }) },
]);
const summary = computed(() => {
  if (running.value && !totals.value.hits) return t('pv.searching', { n: scope.value.length });
  if (prefs.tab === 'history') return t('pv.summary.history', { n: commits.value.length });
  if (prefs.tab === 'files') return t('pv.summary.files', { n: files.value.length });
  return t('pv.summary.code', totals.value);
});
const empty = computed(() => {
  if (!searched.value) return t('pv.emptyStart');
  if (!scope.value.length) return t('pv.noRepos');
  if (running.value) return '';
  const n = prefs.tab === 'code' ? groups.value.length : prefs.tab === 'history' ? commits.value.length : files.value.length;
  return n ? '' : t('pv.emptyNone');
});
const fileHits = (n: number) => (n === 1 ? t('pv.hit1') : t('pv.hits', { n }));
const shortDate = (s: number) => new Date(s * 1000).toLocaleDateString(undefined, { day: '2-digit', month: 'short', year: 'numeric' });
const KIND_TONE: Record<string, 'success' | 'danger' | 'accent' | 'neutral'> = { added: 'success', removed: 'danger', changed: 'accent', message: 'neutral', unknown: 'neutral' };

/** "Todos os repositórios": marcar desmarca os grupos; já marcado, continua marcado (é o que vale sem grupo). */
function allClick(e: MouseEvent): void {
  if (!prefs.groupIds.length) e.preventDefault();
  else prefs.groupIds = [];
}
function toggleGroup(id: string): void {
  prefs.groupIds = prefs.groupIds.includes(id) ? prefs.groupIds.filter((x) => x !== id) : [...prefs.groupIds, id];
}

// ---------- abrir ----------
function openHit(repoId: string, file: string, line: number): void {
  const repo = byId.value.get(repoId);
  if (!repo) return;
  ws.openRepo(repo);
  search.open(repo, prefs.pattern, {
    include: file,
    scope: prefs.revision ? 'revision' : 'worktree',
    revision: prefs.revision,
    caseSensitive: prefs.caseSensitive,
    wholeWord: prefs.wholeWord,
    regex: prefs.regex,
    repoIds: [repo.id],
    line,
  });
}
function openReplace(): void {
  const list = scope.value;
  const first = list[0];
  if (!first) return;
  search.open(
    first,
    prefs.pattern,
    { include: [prefs.include, prefs.exclude.split(/[,\s]+/).filter(Boolean).map((x) => (x.startsWith('!') ? x : `!${x}`)).join(', ')].filter(Boolean).join(', '), scope: prefs.revision ? 'revision' : 'worktree', revision: prefs.revision, caseSensitive: prefs.caseSensitive, wholeWord: prefs.wholeWord, regex: prefs.regex, repoIds: list.map((r) => r.id) },
    true,
  );
}

// teclado: as setas andam entre as linhas da lista
const listEl = ref<HTMLElement>();
function onListKey(e: KeyboardEvent): void {
  if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
  const items = [...(listEl.value?.querySelectorAll<HTMLElement>('[data-pv-item]') ?? [])];
  const i = items.indexOf(document.activeElement as HTMLElement);
  if (i < 0) return;
  e.preventDefault();
  const to = e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1 : Math.min(items.length - 1, Math.max(0, i + (e.key === 'ArrowDown' ? 1 : -1)));
  items[to]?.focus();
}
</script>

<template>
  <div ref="rootEl" class="pvw">
    <div class="pv" data-testid="search-view">
      <header class="pv__head">
        <h1 class="pv__title">{{ t('pv.title') }}</h1>
        <p class="pv__intro">{{ t('pv.intro') }}</p>
      </header>
      <div class="pv__bar">
        <GnSearchField
          v-model="prefs.pattern"
          v-model:case-sensitive="prefs.caseSensitive"
          v-model:whole-word="prefs.wholeWord"
          v-model:regex="prefs.regex"
          class="pv__field"
          :label="t('pv.field')"
          :placeholder="t('pv.placeholder')"
          :labels="{ clear: t('find.clear'), caseSensitive: t('find.case'), wholeWord: t('find.word'), regex: t('find.regex') }"
          :error="regexError"
          data-testid="pv-field"
          @enter="run"
        />
        <GnButton :disabled="!prefs.pattern.trim() || !scope.length" data-testid="pv-replace" @click="openReplace"><GnIcon name="arrows-swap" />{{ t('pv.replace') }}<GnTooltip :text="t('pv.replaceTip')" /></GnButton>
      </div>
      <div class="pv__tabsrow">
        <GnSegmented v-model="prefs.tab" :options="tabOptions" :aria-label="t('pv.tabs')" data-testid="pv-tabs" />
        <span class="pv__summary" role="status" aria-live="polite" data-testid="pv-summary">{{ searched ? summary : '' }}</span>
      </div>

      <div class="pv__grid">
        <section ref="listEl" class="pv__main" :aria-label="t('pv.title')" @keydown="onListKey">
          <GnEmptyState v-if="empty" icon="search" :heading="empty" data-testid="pv-empty" />
          <p v-if="cut && prefs.tab === 'code'" class="pv__note" data-testid="pv-cut">{{ t('pv.cut') }}</p>
          <p v-if="failed" class="pv__note pv__note--warn" data-testid="pv-failed">{{ t('pv.failed', { n: failed }) }}</p>

          <template v-if="prefs.tab === 'code'">
            <article v-for="g in groups" :key="g.key" class="pv__file" data-testid="pv-file" :data-repo="g.repoName" :data-file="g.file">
              <div class="pv__fhead">
                <GnIcon name="file" class="pv__ficon" />
                <span class="pv__path">{{ g.file }}</span>
                <GnBadge tone="accent" data-testid="pv-repo">{{ g.repoName }}</GnBadge>
                <span class="pv__count">{{ fileHits(g.hits.reduce((n, h) => n + hitCount(h), 0)) }}</span>
              </div>
              <GnButton
                v-for="h in g.hits"
                :key="h.line"
                variant="ghost"
                class="pv__line"
                data-pv-item
                data-testid="pv-line"
                :aria-label="t('pv.lineLabel', { file: g.file, line: h.line, text: h.text.trim() })"
                @click="openHit(g.repoId, g.file, h.line)"
              >
                <span class="pv__ln" aria-hidden="true">{{ h.line }}</span>
                <span class="pv__code" aria-hidden="true"><template v-for="(p, i) in pieces(h)" :key="i"><mark v-if="p.hit" class="pv__mark">{{ p.text }}</mark><template v-else>{{ p.text }}</template></template></span>
              </GnButton>
            </article>
          </template>

          <template v-else-if="prefs.tab === 'history'">
            <GnButton
              v-for="c in commits"
              :key="c.repoId + c.hash"
              variant="ghost"
              class="pv__commit"
              data-pv-item
              data-testid="pv-commit"
              :aria-label="t('pv.openCommit', { hash: c.shortHash, repo: c.repoName }) + ': ' + c.subject"
              @click="byId.get(c.repoId) && ws.openCommit(byId.get(c.repoId)!, c.hash)"
            >
              <GnBadge :tone="KIND_TONE[c.kind] ?? 'neutral'">{{ t(('hs.kind.' + c.kind) as 'hs.kind.added') }}</GnBadge>
              <span class="pv__hash">{{ c.shortHash }}</span>
              <span class="pv__subject">{{ c.subject }}</span>
              <GnBadge tone="accent">{{ c.repoName }}</GnBadge>
              <span class="pv__meta">{{ c.author }} · {{ shortDate(c.date) }}</span>
            </GnButton>
            <p v-if="commits.length" class="pv__note">{{ t('pv.historyMore') }}</p>
          </template>

          <template v-else>
            <GnButton
              v-for="f in files"
              :key="f.repo.id + f.path"
              variant="ghost"
              class="pv__fileitem"
              data-pv-item
              data-testid="pv-fileitem"
              :aria-label="t('pv.openFile', { file: f.path, repo: f.repo.name })"
              @click="ws.openTools(f.repo, 'file', f.path)"
            >
              <GnIcon name="file" class="pv__ficon" />
              <span class="pv__path">{{ f.path }}</span>
              <GnBadge tone="accent">{{ f.repo.name }}</GnBadge>
            </GnButton>
          </template>
        </section>

        <aside class="pv__side" data-testid="pv-side">
          <h2 class="pv__h2">{{ t('pv.where') }}</h2>
          <label class="pv__check" data-testid="pv-all">
            <input type="checkbox" :checked="!prefs.groupIds.length" @click="allClick" />
            <span>{{ t('pv.allRepos') }}</span><span class="pv__n">{{ catalog.length }}</span>
          </label>
          <label v-for="g in repos.groups.groups" :key="g.id" class="pv__check" data-testid="pv-group" :data-group="g.name">
            <input type="checkbox" :checked="prefs.groupIds.includes(g.id)" @change="toggleGroup(g.id)" />
            <span>{{ g.name }}</span><span class="pv__n">{{ counts.get(g.id) ?? 0 }}</span>
          </label>
          <p class="pv__hint">{{ t('pv.whereHint') }}</p>

          <h2 class="pv__h2">{{ t('pv.filters') }}</h2>
          <label class="pv__fl">{{ t('pv.include') }}<input v-model.lazy="prefs.include" class="pv__input" :placeholder="t('pv.includePh')" spellcheck="false" data-testid="pv-include" /></label>
          <label class="pv__fl">{{ t('pv.exclude') }}<input v-model.lazy="prefs.exclude" class="pv__input" :placeholder="t('pv.excludePh')" spellcheck="false" data-testid="pv-exclude" /></label>
          <label class="pv__fl">{{ t('pv.revision') }}<input v-model.lazy.trim="prefs.revision" class="pv__input" :placeholder="t('pv.revisionPh')" spellcheck="false" data-testid="pv-revision" /></label>

          <div class="pv__index" data-testid="pv-index">
            <GnIcon name="heartbeat" class="pv__iicon" />
            <p>
              <template v-if="idx.ready">{{ t('pv.index.ready', idx) }}</template>
              <template v-else-if="idx.building">{{ t('pv.index.building', { n: idx.building }) }}</template>
              <template v-else>{{ t('pv.index.none') }}</template>
              <template v-if="ms !== null">{{ ' ' + t('pv.index.ms', { ms }) }}</template>
              <br />
              <GnButton variant="ghost" size="sm" class="pv__ilink" data-testid="pv-index-settings" @click="settings.open('search')">{{ t('pv.index.settings') }}</GnButton>
            </p>
          </div>
        </aside>
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
.pvw { container-type: inline-size; height: 100%; overflow: auto; }
.pv { padding: 24px 26px 32px; display: flex; flex-direction: column; gap: 14px; }
.pv__title { margin: 0; font-size: 20px; }
.pv__intro { margin: 4px 0 0; color: var(--gn-muted); font-size: 12px; }
.pv__bar { display: flex; align-items: flex-start; gap: 10px; }
.pv__field { flex: 1; min-width: 0; }
.pv__tabsrow { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
.pv__summary { margin-left: auto; color: var(--gn-muted); font-size: 11px; }
.pv__grid { display: grid; grid-template-columns: minmax(0, 1fr) 320px; gap: 16px; align-items: start; }
.pv__main { display: flex; flex-direction: column; gap: 10px; min-width: 0; }
.pv__empty, .pv__note { margin: 0; color: var(--gn-muted); font-size: 12px; }
.pv__note--warn { color: var(--gn-t-amber); }
.pv__file { border: 1px solid var(--gn-border); border-radius: var(--gn-radius-lg); background: var(--gn-surface); overflow: hidden; }
.pv__fhead { display: flex; align-items: center; gap: 8px; padding: 9px 12px; border-bottom: 1px solid var(--gn-border); background: var(--gn-bg); }
.pv__ficon { color: var(--gn-muted); flex: none; }
.pv__path { font-weight: 600; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pv__count { margin-left: auto; color: var(--gn-muted); font-size: 11px; white-space: nowrap; }
.pv__line { display: flex; width: 100%; justify-content: flex-start; gap: 12px; padding: 5px 12px; border-radius: 0; font-family: var(--gn-mono); font-weight: 400; text-align: left; }
.pv__ln { color: var(--gn-muted); min-width: 3ch; text-align: right; flex: none; }
.pv__code { white-space: pre; overflow: hidden; text-overflow: ellipsis; min-width: 0; }
.pv__mark { background: color-mix(in srgb, var(--gn-warn) 35%, transparent); color: inherit; border-radius: 2px; outline: 1px solid color-mix(in srgb, var(--gn-warn) 60%, transparent); }
.pv__commit, .pv__fileitem { display: flex; width: 100%; justify-content: flex-start; gap: 10px; padding: 8px 12px; border: 1px solid var(--gn-border); border-radius: var(--gn-radius-lg); background: var(--gn-surface); font-weight: 400; text-align: left; }
.pv__hash { font-family: var(--gn-mono); color: var(--gn-muted); flex: none; }
.pv__subject { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 600; }
.pv__meta { color: var(--gn-muted); font-size: 11px; white-space: nowrap; }
.pv__side { border: 1px solid var(--gn-border); border-radius: var(--gn-radius-lg); background: var(--gn-surface); padding: 14px 16px; display: flex; flex-direction: column; gap: 8px; }
.pv__h2 { margin: 4px 0 2px; font-size: 13px; }
.pv__check { display: flex; align-items: center; gap: 8px; cursor: pointer; font-size: 12px; }
.pv__n { color: var(--gn-muted); font-size: 11px; }
.pv__hint { margin: 0; color: var(--gn-muted); font-size: 11px; }
.pv__fl { display: flex; flex-direction: column; gap: 4px; font-size: 11px; color: var(--gn-muted); }
.pv__input { font-family: var(--gn-mono); }
.pv__index { display: flex; gap: 8px; padding: 10px; border-radius: var(--gn-radius); background: var(--gn-bg); font-size: 11px; color: var(--gn-muted); p { margin: 0; } }
.pv__iicon { color: var(--gn-t-amber); flex: none; }
.pv__ilink { margin-top: 4px; padding-left: 0; }
@container (max-width: 860px) {
  .pv__grid { grid-template-columns: minmax(0, 1fr); }
}
</style>
