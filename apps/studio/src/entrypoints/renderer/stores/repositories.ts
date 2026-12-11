import { defineStore } from 'pinia';
import { computed, ref, watch } from 'vue';
import { MAX_REPO_GROUPS, emptyRepoGroups, setsNotInGroups, type RepoFamilies, type RepoGroupAction, type RepoGroups, type RepoSummary, type RepositoryMeta } from '@git-nexus/git-core/pure';
import { api, errMsg } from '../api';
import { t } from '../i18n';
import { clearSavedSets, savedSets, saveSets } from '../multi-search-core';
import { startTaskbarTask } from '../taskbar';
import { cardCount, familyHealth, safeToPull, filterRepos, homeSections, needsAttention as summaryNeedsAttention, nextSort, parseHomePrefs, sortRepos, type HomeDensity, type HomeFilter, type HomeHealth, type HomeSort, type HomeView } from '../home-core';

const HOME_PREFS_KEY = 'gitnexus.home';
/** Quantos repositórios havia da última vez: é quanto espaço a lista reserva enquanto o catálogo carrega. */
const HOME_COUNT_KEY = 'gitnexus.homeCount';
/** Quantos repositórios resumem ao mesmo tempo (cada resumo roda dois processos curtos do git): com 200 repositórios, 6 por vez mantém a tela fluida. */
const SUMMARY_CONCURRENCY = 6;
/** Quanto a lista espera para saber quem é worktree de quem; depois disso aparece sem juntar, e junta quando a resposta chega. */
const FAMILIES_WAIT = 500;

export const useRepositoriesStore = defineStore('repositories', () => {
  const repos = ref<RepositoryMeta[]>([]);
  const query = ref('');
  /** A primeira leitura do catálogo terminou (antes disso, "catálogo vazio" seria um falso aviso). */
  const loaded = ref(false);
  /** Não deu para ler o catálogo: para de mostrar a lista carregando. */
  const loadFailed = ref(false);
  const expected = Math.min(50, Math.max(0, Math.floor(Number((typeof localStorage === 'undefined' ? null : localStorage.getItem(HOME_COUNT_KEY)) ?? 0)) || 0));
  const busy = ref(false);
  const message = ref<{ kind: 'info' | 'error'; text: string } | null>(null);
  /** Diálogo de clonar / criar repositório aberto na tela inicial (a paleta de comandos também o abre). */
  const createDialog = ref<'clone' | 'init' | null>(null);
  /** O endereço que o diálogo de clonar abre preenchido (um repositório do time que não está nesta máquina, #409). */
  const cloneUrl = ref('');
  /** Os repositórios do time em uso (#409): a tela inicial mostra só eles. Null: Pessoal, todos. */
  const teamScope = ref<ReadonlySet<string> | null>(null);
  /** Em quais repositórios o diálogo de ações em lote está aberto (a paleta também o abre). */
  const batch = ref<RepositoryMeta[] | null>(null);
  /** Limpar branches de vários repositórios (#309): quais, e o nome que vai no relatório (o grupo, ou "Seleção"). */
  const cleanupGroup = ref<{ repos: RepositoryMeta[]; group: string } | null>(null);

  // Como a lista aparece (ordem, filtros e densidade): lembrado entre as aberturas, como as demais preferências.
  const saved = parseHomePrefs(typeof localStorage === 'undefined' ? null : localStorage.getItem(HOME_PREFS_KEY));
  const sort = ref<HomeSort>(saved.sort);
  const dir = ref(saved.dir);
  const density = ref<HomeDensity>(saved.density);
  const filters = ref<HomeFilter[]>(saved.filters);
  const view = ref<HomeView>(saved.view);
  const collapsed = ref<string[]>(saved.collapsed);
  const opened = ref<string[]>(saved.opened);
  const families = ref<RepoFamilies>({});
  watch([sort, dir, density, filters, view, collapsed, opened], () => {
    if (typeof localStorage !== 'undefined') localStorage.setItem(HOME_PREFS_KEY, JSON.stringify({ sort: sort.value, dir: dir.value, density: density.value, filters: filters.value, view: view.value, collapsed: collapsed.value, opened: opened.value }));
  });
  watch(() => [loaded.value, cardCount(repos.value, families.value)] as const, ([ok, n]) => {
    if (ok && typeof localStorage !== 'undefined') localStorage.setItem(HOME_COUNT_KEY, String(n));
  });
  /** Escolhe a ordenação (a mesma de novo inverte a direção). */
  function setSort(s: HomeSort): void {
    const n = nextSort({ sort: sort.value, dir: dir.value }, s);
    sort.value = n.sort;
    dir.value = n.dir;
  }
  function toggleFilter(f: HomeFilter): void {
    filters.value = filters.value.includes(f) ? filters.value.filter((x) => x !== f) : [...filters.value, f];
  }

  /** A lista como aparece: filtrada e ordenada. */
  const scoped = computed(() => (teamScope.value ? repos.value.filter((r) => teamScope.value!.has(r.id)) : repos.value));
  const filtered = computed(() => sortRepos(filterRepos(scoped.value, summaries.value, filters.value, query.value, health.value), summaries.value, sort.value, dir.value, health.value));

  // --- saúde (#310): só a última medida guardada; nada é calculado aqui ---
  const measured = ref<HomeHealth>({});
  const health = computed(() => familyHealth(measured.value, families.value));
  async function loadHealth(): Promise<void> {
    measured.value = await api.getHealthOverview().catch(() => measured.value);
  }

  // --- grupos e favoritos (o worker guarda; a interface mostra o que ele devolve) ---
  const groups = ref<RepoGroups>(emptyRepoGroups());
  const isFavorite = (id: string): boolean => groups.value.favorites.includes(id);
  /** A lista dividida em seções (favoritos, grupos…), conforme a visão escolhida. */
  /** O grupo escolhido na lateral (#410): a visão Grupos mostra só ele. Null: todos os grupos. */
  const groupFocus = ref<string | null>(null);
  const sections = computed(() => homeSections(filtered.value, groups.value, view.value, !!query.value.trim() || filters.value.length > 0, groupFocus.value));
  async function changeGroups(action: RepoGroupAction): Promise<void> {
    groups.value = await api.changeRepoGroups(action);
  }
  let setsMoved: Promise<void> | null = null;
  /** Os conjuntos que a pesquisa guardava antes dos grupos viram grupos. Só saem das preferências depois de gravados; o que não deu fica para a próxima abertura. */
  async function moveSavedSets(): Promise<void> {
    const sets = savedSets();
    if (!sets.length) return;
    try {
      const g = await api.changeRepoGroups({ type: 'importSets', sets });
      const left = setsNotInGroups(g, sets);
      if (left.length) saveSets(left);
      else clearSavedSets();
      const done = sets.length - left.length;
      const text = [done ? t('groups.sets.moved', { n: done }) : '', left.length ? t('groups.sets.left', { n: left.length, max: MAX_REPO_GROUPS }) : ''].filter(Boolean).join(' ');
      message.value = { kind: left.length ? 'error' : 'info', text };
    } catch (e) {
      message.value = { kind: 'error', text: t('groups.sets.failed', { error: errMsg(e) }) };
    }
  }
  async function loadGroups(): Promise<void> {
    await (setsMoved ??= moveSavedSets());
    groups.value = await api.getRepoGroups();
  }
  function toggleSection(key: string): void {
    collapsed.value = collapsed.value.includes(key) ? collapsed.value.filter((k) => k !== key) : [...collapsed.value, key];
  }

  /** Mostra ou esconde os worktrees de um repositório. */
  function toggleFamily(key: string): void {
    opened.value = opened.value.includes(key) ? opened.value.filter((k) => k !== key) : [...opened.value, key];
  }
  async function loadFamilies(): Promise<void> {
    families.value = await api.getRepoFamilies().catch(() => families.value);
  }

  async function load(): Promise<void> {
    try {
      const wait = new Promise<void>((done) => setTimeout(done, FAMILIES_WAIT));
      const [list] = await Promise.all([api.getKnownRepositories(), loadGroups().catch(() => undefined), loadHealth(), Promise.race([loadFamilies(), wait])]);
      repos.value = list;
    } catch (e) {
      loadFailed.value = true;
      throw e;
    }
    loaded.value = true;
    void refreshSummaries();
  }

  // --- painel: estado de cada repositório ---------------------------------------------------------
  type Summary = RepoSummary | { error: string };
  const summaries = ref<Record<string, Summary>>({});
  /** Repositórios com uma operação (status/fetch/pull) em andamento. */
  const working = ref<Record<string, string>>({});
  const progress = ref<{ label: string; done: number; total: number } | null>(null);
  const report = ref<{ title: string; items: { name: string; ok: boolean; text: string }[] } | null>(null);

  /** Roda `fn` sobre os itens, `n` por vez. */
  async function pool<T>(items: T[], n: number, fn: (x: T) => Promise<void>): Promise<void> {
    let i = 0;
    await Promise.all(
      Array.from({ length: Math.min(n, items.length) }, async () => {
        while (i < items.length) await fn(items[i++]!);
      }),
    );
  }

  async function summarize(r: RepositoryMeta): Promise<void> {
    try {
      summaries.value[r.id] = await api.getRepoSummary(r.path);
    } catch (e) {
      summaries.value[r.id] = { error: errMsg(e) };
    }
  }

  async function refreshSummaries(): Promise<void> {
    await pool([...repos.value], SUMMARY_CONCURRENCY, summarize);
  }

  /** Precisa de atenção: alterações locais, commits para enviar/receber ou conflitos. */
  const needsAttention = (r: RepositoryMeta) => summaryNeedsAttention(summaries.value[r.id]);

  /** `silent`: em lote (vários repositórios) nunca abre diálogo de credencial; o botão da linha, sim. */
  async function syncOne(r: RepositoryMeta, kind: 'fetch' | 'pull', silent = false): Promise<{ ok: boolean; message: string }> {
    working.value[r.id] = kind;
    try {
      const res = kind === 'fetch' ? await api.fetchRepo(r.path, silent) : await api.pullRepo(r.path, silent);
      await summarize(r);
      return res;
    } catch (e) {
      return { ok: false, message: errMsg(e) };
    } finally {
      delete working.value[r.id];
    }
  }

  async function runBatch(title: string, list: RepositoryMeta[], kind: 'fetch' | 'pull'): Promise<void> {
    if (!list.length) {
      report.value = { title, items: [] };
      return;
    }
    const items: { name: string; ok: boolean; text: string }[] = [];
    progress.value = { label: title, done: 0, total: list.length };
    const icon = startTaskbarTask('batch');
    try {
      await pool(list, 4, async (r) => {
        const res = await syncOne(r, kind, true);
        items.push({ name: r.name, ok: res.ok, text: res.message });
        progress.value!.done++;
        icon.update((progress.value!.done / list.length) * 100);
      });
    } finally {
      icon.end(items.length < list.length || items.some((i) => !i.ok));
    }
    progress.value = null;
    report.value = { title, items: items.sort((a, b) => Number(a.ok) - Number(b.ok) || a.name.localeCompare(b.name)) };
  }

  const fetchAll = () => runBatch(t('batch.fetch'), [...repos.value], 'fetch');

  /** Pull só onde é seguro: tem upstream, está atrás, não está à frente (sem divergência) e a árvore está limpa. `list`: só nesses (a faixa de dica de um grupo). */
  function pullSafe(list: RepositoryMeta[] = repos.value): Promise<void> {
    return runBatch(t('batch.pull'), list.filter((r) => safeToPull(summaries.value[r.id])), 'pull');
  }
  /** Busca em vários (a barra da seleção, #410). */
  const fetchSome = (list: RepositoryMeta[]) => runBatch(t('batch.fetch'), list, 'fetch');

  async function run<T>(fn: () => Promise<T>): Promise<T | undefined> {
    busy.value = true;
    message.value = null;
    try {
      return await fn();
    } catch (e) {
      message.value = { kind: 'error', text: errMsg(e) };
    } finally {
      busy.value = false;
    }
  }

  async function scanRoots(): Promise<void> {
    const dirs = await api.pickDirectories();
    if (dirs.length === 0) return;
    await scanPaths(dirs);
  }

  async function scanPaths(dirs: string[]): Promise<void> {
    const found = await run(() => api.scanDirectories(dirs));
    if (found) {
      message.value = { kind: 'info', text: t('repos.found', { n: found.length }) };
      await load();
    }
  }

  async function addRepository(): Promise<void> {
    const dirs = await api.pickDirectories();
    for (const d of dirs) await addPath(d);
  }

  async function addPath(path: string): Promise<void> {
    const meta = await run(() => api.addRepositoryPath(path.trim()));
    if (meta) {
      message.value = { kind: 'info', text: t('repos.added', { name: meta.name }) };
      await load();
    }
  }

  async function remove(id: string): Promise<void> {
    await run(() => api.removeRepository(id));
    await load();
  }

  async function touch(id: string): Promise<void> {
    await api.touchRepository(id);
    await load();
  }

  return { groupFocus, fetchSome, cloneUrl, teamScope, scoped, health, loadHealth, groups, view, collapsed, sections, isFavorite, changeGroups, loadGroups, toggleSection, families, opened, toggleFamily, loaded, loadFailed, expected, createDialog, batch, cleanupGroup, summaries, working, progress, report, sort, dir, density, filters, setSort, toggleFilter, needsAttention, refreshSummaries, fetchAll, pullSafe, syncOne, repos, query, busy, message, filtered, load, scanRoots, scanPaths, addRepository, addPath, remove, touch };
});
