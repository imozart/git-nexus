import { defineStore } from 'pinia';
import { computed, ref } from 'vue';
import type { BisectState, HistoryQuery, InProgressKind, RepositoryMeta } from '@git-nexus/git-core/pure';

/** A operação parada no meio de um repositório (a tela do repositório publica depois de cada leitura do status). */
export interface RepoOp {
  kind: InProgressKind | 'rebase' | null;
  /** Arquivos em conflito agora. */
  conflicts: number;
  step?: number;
  total?: number;
  branch?: string;
  /** O que entra e onde entra ("feat/frete → main"), quando dá para saber pelos marcadores do conflito (#414). */
  from?: string;
  into?: string;
  /** Arquivos já resolvidos nesta operação (a faixa mostra "1 de 3 arquivos resolvidos"). */
  resolved?: number;
}

/** Uma aba é a tela inicial, a tela Times (#409) ou UM repositório; as visões do repositório ficam dentro da aba (`RepoViewKind`). */
export type TabKind = 'home' | 'teams' | 'prs' | 'alerts' | 'search' | 'settings' | 'repo';
/** As visões de um repositório: Staging (`repo`), Grafo / Histórico, Conflitos (`merge`) e Ferramentas. */
export type RepoViewKind = 'repo' | 'graph' | 'merge' | 'tools';
export const REPO_VIEWS: readonly RepoViewKind[] = ['repo', 'graph', 'tools', 'merge'];

export interface WorkspaceTab {
  id: string;
  kind: TabKind;
  repo?: RepositoryMeta;
  /** A visão que está na tela (só nas abas de repositório). */
  view?: RepoViewKind;
  /** A visão de antes da atual (para onde voltar quando "Conflitos" some). */
  prev?: RepoViewKind;
  /** As visões já abertas nesta aba: cada uma só é montada na primeira visita e depois mantém o estado (v-show). */
  visited?: RepoViewKind[];
}

export const HOME_TAB = 'home';
/** A tela Times (#409): uma aba fixa, como a inicial, criada na primeira visita e fora da faixa de abas. */
export const TEAMS_TAB = 'teams';
/** A caixa de pull requests (#417): outra aba fixa, como a de Times. */
export const PRS_TAB = 'prs';
/** A central de avisos (#418): outra aba fixa. */
export const ALERTS_TAB = 'alerts';
/** A pesquisa em vários repositórios (#419): outra aba fixa. */
export const SEARCH_TAB = 'search';
/** As configurações (#420): uma página numa aba fixa, não mais uma janela por cima. */
export const SETTINGS_TAB = 'settings';
const VIEW_KEY = 'gitnexus.repoView.';

/** A visão que o repositório tinha na última vez (lembrada entre aberturas do app); `repo` (Staging) se não houver. */
export type BranchRequestAction = 'checkout' | 'merge' | 'rebase' | 'delete' | 'compare' | 'rename' | 'new';
export interface BranchRequest {
  repoId: string;
  action: BranchRequestAction;
  name: string;
  kind: 'local' | 'remote';
  n: number;
}

export function rememberedView(repoId: string): RepoViewKind {
  try {
    const v = localStorage.getItem(VIEW_KEY + repoId);
    return v === 'graph' || v === 'tools' ? v : 'repo'; // "Conflitos" só existe enquanto há operação ou conflito: nunca é a visão lembrada
  } catch {
    return 'repo';
  }
}

export const tabIdOf = (repoId: string): string => `repo:${repoId}`;

export const useWorkspaceStore = defineStore('workspace', () => {
  const tabs = ref<WorkspaceTab[]>([{ id: HOME_TAB, kind: 'home' }]);
  const activeId = ref(HOME_TAB);
  /** Contador por repositório: incrementar força as abas daquele repo a recarregar. */
  const versions = ref<Record<string, number>>({});
  /** Operação em andamento e conflitos por repositório (a tela do repositório publica; o seletor, a faixa e o título da aba leem). */
  const ops = ref<Record<string, RepoOp>>({});
  /** A visão "Conflitos" existe só enquanto há operação parada (merge, rebase, cherry-pick, revert) ou arquivo em conflito. */
  const hasConflictView = (repoId: string): boolean => !!ops.value[repoId]?.kind || (ops.value[repoId]?.conflicts ?? 0) > 0;

  /** Pedido para a aba Ferramentas abrir numa seção (e arquivo) específicos, ex.: "Blame" a partir do menu. */
  /** Pedido para a tela do repositório mostrar ou esconder o Log do Git (a barra de status pede; a RepoView alterna). */
  const logRequest = ref<{ repoId: string; n: number } | null>(null);
  /** A barra lateral do repositório (#411) pede uma ação de branch; o seletor de branch daquele repositório a executa (confirmações e avisos dele). */
  const branchRequest = ref<BranchRequest | null>(null);
  let branchN = 0;
  function requestBranch(repo: RepositoryMeta, action: BranchRequestAction, name: string, kind: 'local' | 'remote'): void {
    branchRequest.value = { repoId: repo.id, action, name, kind, n: ++branchN };
  }
  function toggleLog(repo: RepositoryMeta): void {
    open('repo', repo);
    logRequest.value = { repoId: repo.id, n: (logRequest.value?.n ?? 0) + 1 };
  }

  /** Abre a tela Times (a barra da esquerda, Ctrl+5 e o menu do seletor de time). */
  function openTeams(): void {
    if (!tabs.value.some((x) => x.id === TEAMS_TAB)) tabs.value.push({ id: TEAMS_TAB, kind: 'teams' });
    activeId.value = TEAMS_TAB;
  }

  /** Abre a caixa de pull requests (a barra da esquerda, Ctrl+2 e a paleta). */
  function openPrs(): void {
    if (!tabs.value.some((x) => x.id === PRS_TAB)) tabs.value.push({ id: PRS_TAB, kind: 'prs' });
    activeId.value = PRS_TAB;
  }

  /** Abre a central de avisos (a barra da esquerda, Ctrl+4 e a paleta). */
  function openAlerts(): void {
    if (!tabs.value.some((x) => x.id === ALERTS_TAB)) tabs.value.push({ id: ALERTS_TAB, kind: 'alerts' });
    activeId.value = ALERTS_TAB;
  }

  /** Abre a pesquisa em vários repositórios (a barra da esquerda, Ctrl+3 e a paleta). */
  function openSearch(): void {
    if (!tabs.value.some((x) => x.id === SEARCH_TAB)) tabs.value.push({ id: SEARCH_TAB, kind: 'search' });
    activeId.value = SEARCH_TAB;
  }

  /** Abre a página de configurações (a engrenagem, Ctrl+, e a paleta, pelo store `settings`). */
  function openSettings(): void {
    if (!tabs.value.some((x) => x.id === SETTINGS_TAB)) tabs.value.push({ id: SETTINGS_TAB, kind: 'settings' });
    activeId.value = SETTINGS_TAB;
  }

  const toolsTarget = ref<{ repoId: string; section: string; file?: string; mode?: string; n: number } | null>(null);

  /** Pedido para o grafo abrir já com uma busca na história (da janela de pesquisa, do editor ou da paleta); `n` sobe a cada pedido. */
  const historyTarget = ref<{ repoId: string; query: HistoryQuery; n: number } | null>(null);

  /** Pedido para o grafo abrir a comparação entre `base` e `target` (do seletor de branch ou da lista de tags); `n` sobe a cada pedido. */
  const compareTarget = ref<{ repoId: string; base: string; target: string; n: number } | null>(null);

  /** Pedido para o grafo selecionar um commit (o culpado do bisect, #303); `n` sobe a cada pedido. */
  const graphTarget = ref<{ repoId: string; hash: string; n: number } | null>(null);

  /** A bissecção de cada repositório (a tela do repositório publica junto com o status; a faixa de operação e o painel leem). */
  const bisect = ref<Record<string, BisectState | undefined>>({});

  const active = computed(() => tabs.value.find((t) => t.id === activeId.value));
  /** A visão do repositório da aba ativa (`undefined` na tela inicial). */
  const activeView = computed(() => active.value?.view);

  /** Está na tela agora a visão `view` do repositório `repoId`? (as telas que reagem só quando visíveis usam isto) */
  const isViewActive = (repoId: string, view: RepoViewKind): boolean => activeId.value === tabIdOf(repoId) && tabs.value.find((t) => t.id === activeId.value)?.view === view;

  /** Põe a visão na tela da aba do repositório (cria a aba se preciso). Uma aba por repositório: trocar de visão nunca abre outra aba. */
  function open(view: RepoViewKind, repo: RepositoryMeta): void {
    const id = tabIdOf(repo.id);
    // a visão Staging sempre monta (mesmo escondida): é ela que lê o status e publica a operação em andamento, então um conflito criado fora do app aparece já na abertura
    if (!tabs.value.some((t) => t.id === id)) tabs.value.push({ id, kind: 'repo', repo, view, visited: ['repo'] });
    const tab = tabs.value.find((t) => t.id === id)!; // a versão reativa
    if (tab.view && tab.view !== view) tab.prev = tab.view;
    tab.view = view;
    if (!tab.visited!.includes(view)) tab.visited!.push(view);
    activeId.value = id;
    try {
      localStorage.setItem(VIEW_KEY + repo.id, view);
    } catch {
      /* sem armazenamento: só não lembra */
    }
  }

  /** Abre o repositório (da tela inicial ou da paleta) na visão em que ele estava da última vez. */
  function openRepo(repo: RepositoryMeta): void {
    const existing = tabs.value.find((t) => t.id === tabIdOf(repo.id));
    open(existing?.view ?? rememberedView(repo.id), repo);
  }

  function openTools(repo: RepositoryMeta, section?: string, file?: string, mode?: string): void {
    if (section) toolsTarget.value = { repoId: repo.id, section, file, mode, n: (toolsTarget.value?.n ?? 0) + 1 };
    open('tools', repo);
  }

  /** Abre o histórico do repositório já buscando `query` (texto, opções, máscaras, escopo, ou o trecho de um arquivo). */
  function openHistory(repo: RepositoryMeta, query: HistoryQuery): void {
    historyTarget.value = { repoId: repo.id, query, n: (historyTarget.value?.n ?? 0) + 1 };
    open('graph', repo);
  }

  /** Abre o grafo do repositório já comparando `base` com `target` (#344). */
  function openCompare(repo: RepositoryMeta, base: string, target: string): void {
    compareTarget.value = { repoId: repo.id, base, target, n: (compareTarget.value?.n ?? 0) + 1 };
    open('graph', repo);
  }

  /** Abre o grafo do repositório com o commit selecionado (o diff dele no detalhe). */
  function openCommit(repo: RepositoryMeta, hash: string): void {
    graphTarget.value = { repoId: repo.id, hash, n: (graphTarget.value?.n ?? 0) + 1 };
    open('graph', repo);
  }

  /** Troca a visão dentro da aba ativa (atalhos e seletor). */
  function setView(view: RepoViewKind): void {
    const repo = active.value?.repo;
    if (repo) open(view, repo);
  }

  function close(id: string): void {
    if (id === HOME_TAB || id === TEAMS_TAB || id === PRS_TAB || id === ALERTS_TAB || id === SEARCH_TAB || id === SETTINGS_TAB) return;
    const idx = tabs.value.findIndex((t) => t.id === id);
    if (idx === -1) return;
    delete ops.value[tabs.value[idx]!.repo?.id ?? ''];
    delete bisect.value[tabs.value[idx]!.repo?.id ?? ''];
    tabs.value.splice(idx, 1);
    // a vizinha na faixa (só há abas de repositório nela); sem nenhuma, a tela inicial
    const next = tabs.value.slice(idx).find((x) => x.kind === 'repo') ?? [...tabs.value.slice(0, idx)].reverse().find((x) => x.kind === 'repo');
    if (activeId.value === id) activeId.value = next?.id ?? HOME_TAB;
  }

  /** Fecha a aba de um repositório (ex.: ao removê-lo do catálogo). */
  function closeRepo(repoId: string): void {
    close(tabIdOf(repoId));
  }

  function bump(repoId: string): void {
    versions.value[repoId] = (versions.value[repoId] ?? 0) + 1;
  }

  return { tabs, activeId, active, activeView, versions, ops, hasConflictView, logRequest, toggleLog, branchRequest, requestBranch, openTeams, openPrs, openAlerts, openSearch, openSettings, toolsTarget, historyTarget, compareTarget, graphTarget, bisect, isViewActive, open, openRepo, openTools, openHistory, openCompare, openCommit, setView, close, closeRepo, bump };
});
