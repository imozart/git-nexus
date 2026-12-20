import type { RepoGroupAction, RepoGroups } from '../repo-groups.js';
import type { BatchAction, BatchDoneEvent, BatchItemEvent, BatchPlanItem } from '../batch-pure.js';
import type { BranchCleanupEvent, BranchRestoreResult, CleanupList, CleanupOptions, CleanupRecord, CleanupRunDone, CleanupTarget, GroupCleanupEvent, GroupCleanupItem, GroupCleanupRecord, GroupCleanupRepo, GroupCleanupRun, GroupUndoResult } from '../branch-cleanup-pure.js';
import type { HealthBrief, HealthInfo, HealthOption, HealthOptimized } from '../health-pure.js';
import type { GroupsExport, GroupsImportPlan } from '../repo-groups-file.js';
import type { AskpassRequest } from '../askpass-pure.js';
import type { HistoryFilter } from '../history-filter.js';
import type { CommitGraphResult } from '../commit-graph-rule.js';
import type { EncodingChoice, FileEncoding, FileEncodingInfo } from '../file-encoding.js';

/** Operação parada no meio que o app sabe continuar ou abortar (o rebase tem o painel próprio). */
export type InProgressKind = 'merge' | 'cherry-pick' | 'revert';

/** Uma tag local. `hash` é o COMMIT para o qual ela aponta (também nas anotadas). */
export interface TagInfo {
  name: string;
  hash: string;
  /** Data da tag (anotada) ou do commit (leve), em segundos. */
  date: number;
  subject: string;
  annotated: boolean;
  /** Só nas anotadas: quem criou e o texto completo. */
  tagger?: string;
  message?: string;
}

export interface CreateTagInput {
  name: string;
  /** Commit, branch ou outra tag. Padrão: o commit atual. */
  target?: string;
  /** Com texto, a tag é anotada (guarda autor, data e mensagem); sem, é leve. */
  message?: string;
}

/** Tags que existem no remoto (consulta a rede). */
export interface RemoteTags {
  ok: boolean;
  remote: string;
  names: string[];
  message?: string;
}

/** Veja `getAmendInfo`. */
export interface AmendInfo {
  hasHead: boolean;
  message: string;
  pushed: boolean;
  isMerge: boolean;
}

export interface RepositoryMeta {
  id: string;
  name: string;
  path: string;
  isWsl: boolean;
  lastOpenedAt: number;
}

/** Por id do catálogo: quem divide o mesmo repositório (worktrees) tem a mesma `key`. `main`: é a pasta principal. Quem está sozinho não aparece. */
export type RepoFamilies = Record<string, { key: string; main: boolean }>;

export type ConventionalCommitType =
  | 'feat'
  | 'fix'
  | 'docs'
  | 'style'
  | 'refactor'
  | 'perf'
  | 'test'
  | 'build'
  | 'ci'
  | 'chore';

export interface ConventionalCommitInput {
  type: ConventionalCommitType;
  scope?: string;
  ticketNumber?: string;
  subject: string;
  body?: string;
  breakingChanges?: string;
}

/**
 * Natureza do conflito, pelos estágios do índice (1 = base, 2 = ours, 3 = theirs):
 * - `text`: os dois lados têm o arquivo e é texto (o resolvedor linha a linha);
 * - `both-added`: adicionado nos dois lados com conteúdos diferentes (texto, com a base vazia);
 * - `deleted`: um lado apagou (ou moveu) o arquivo e o outro não: manter ou apagar;
 * - `both-deleted`: apagado nos dois lados (sobra só a base; costuma ser o rastro de uma renomeação nos dois lados);
 * - `binary`: binário nos dois lados (escolhe-se um deles);
 * - `lfs`: ponteiro do Git LFS (escolhe-se um deles, sem editar);
 * - `mode`: tipo ou modo do arquivo diferente nos dois lados (comum, executável, link simbólico): escolhe-se um deles;
 * - `submodule`: submódulo apontando para commits diferentes.
 */
export type ConflictKind = 'text' | 'both-added' | 'deleted' | 'both-deleted' | 'binary' | 'lfs' | 'mode' | 'submodule';

/** Previsão de conflito (#298): o que integrar. O lado "nosso" é o HEAD, a não ser que `ours` diga outro (comparação de dois branches). */
export type ConflictPreviewRequest =
  | { op: 'merge'; target: string; ours?: string }
  | { op: 'rebase'; onto: string }
  | { op: 'cherry-pick'; commits: string[] };

/** O tipo do conflito previsto, lido das mensagens do `git merge-tree`. */
export type PreviewConflictKind = 'content' | 'both-added' | 'modify-delete' | 'rename' | 'binary' | 'submodule' | 'other';

export interface PreviewConflictFile {
  path: string;
  kind: PreviewConflictKind;
  /** Os blobs de cada lado, quando existem (para mostrar o diff sem tocar no repositório). */
  base?: string;
  ours?: string;
  theirs?: string;
}

/** Em rebase e cherry-pick: o commit em que o primeiro conflito aparece. */
export interface PreviewStep {
  /** 1 = o primeiro commit aplicado. */
  index: number;
  total: number;
  sha: string;
  subject: string;
}

/** Por que não deu para prever. Nunca é um "talvez": ou o Git respondeu, ou o app diz o motivo. */
export type PreviewUnavailable = 'old-git' | 'unrelated' | 'timeout' | 'aborted' | 'error';

export type ConflictPreview =
  | { state: 'clean'; op: ConflictPreviewRequest['op']; /** Nada a integrar (já contido, ou nenhum commit para aplicar). */ nothing?: boolean; /** Commits simulados (rebase e cherry-pick). */ steps?: number }
  | { state: 'conflict'; op: ConflictPreviewRequest['op']; files: PreviewConflictFile[]; step?: PreviewStep }
  | { state: 'unavailable'; op: ConflictPreviewRequest['op']; reason: PreviewUnavailable; /** Versão mínima do Git, quando `reason` é `old-git`. */ needs?: string; message?: string };

/** O que um lado do conflito guarda (um estágio do índice). Só entra nos tipos que não são texto. */
export interface ConflictSide {
  /** Modo do Git: `100644`, `100755`, `120000` (link simbólico) ou `160000` (submódulo). */
  mode: string;
  /** Identidade do conteúdo: o blob, ou o commit do submódulo. */
  sha: string;
  /** Tamanho em bytes (não existe para submódulo). */
  size?: number;
  /** Data do último commit daquele lado que tocou o arquivo (ISO 8601), quando se sabe. */
  date?: string;
  /** Assunto do commit (submódulo) ou `oid`/tamanho do ponteiro (LFS), para o usuário reconhecer a versão. */
  detail?: string;
}

export interface MergeConflictBlock {
  filePath: string;
  ours: string;
  base: string;
  theirs: string;
  hasUnresolvedMarkers: boolean;
  /** Conteúdo atual do arquivo no working tree (com marcadores de conflito), quando legível. */
  workingContent?: string;
  /** Natureza do conflito; ausente = `text`. Nos tipos que não são texto, `ours`/`base`/`theirs` vêm vazios. */
  kind?: ConflictKind;
  /** As três versões como o índice as guarda (só nos tipos que não são texto). Lado ausente = apagado/inexistente ali. */
  sides?: { base?: ConflictSide; ours?: ConflictSide; theirs?: ConflictSide };
  /** Renomeação/movimento: outros caminhos ainda em conflito com o mesmo conteúdo de origem (ex.: renomeado para dois nomes). */
  relatedPaths?: string[];
  /** O arquivo foi preenchido pelo Git com uma resolução gravada (`rerere`), mas segue em conflito no índice; `recordedAt` = quando foi gravada (ISO). */
  rerere?: { recordedAt: string };
}

/** O `rerere` neste repositório: ligado (por qualquer configuração) e se a chave está no `.git/config` do próprio repositório. */
export interface RerereState {
  enabled: boolean;
  local: boolean;
}

export type LockManager = 'pnpm' | 'npm' | 'yarn' | 'composer' | 'cargo' | 'poetry' | 'bundler';

/** O que dá para fazer com um lockfile em conflito (#304), antes de rodar qualquer coisa. */
export interface LockfilePlan {
  /** Caminho do lockfile no repositório. */
  path: string;
  manager: LockManager;
  /** O executável (`pnpm`, `npm`, `bundle`…). */
  bin: string;
  /** Caminho do manifesto que o lockfile segue (`package.json`, `Cargo.toml`…). */
  manifestPath: string;
  /** O manifesto ainda está em conflito (resolva-o primeiro: o lockfile é gerado a partir dele). */
  manifestPending: boolean;
  /** O comando que vai rodar, como texto (para mostrar e copiar). */
  command: string;
  /** Pasta (no repositório) onde o comando roda; `''` é a raiz. */
  dir: string;
  /** O executável foi achado no PATH. */
  available: boolean;
  /** A versão que o executável diz ter (`null` se não achou ou não respondeu). */
  version: string | null;
  /** A versão pedida pelo `packageManager` do package.json (`pnpm@12`), quando é outra versão principal que a instalada ou não há instalada. */
  required: string | null;
  /** O `.gitnexus.json` do time não deixa regenerar (`lockfiles.regenerate: false`). */
  blockedByPolicy: boolean;
}

/** O resultado de regenerar um lockfile: o arquivo fica no disco, ainda em conflito no índice, até a pessoa marcar como resolvido. */
export interface LockfileRegenResult {
  ok: boolean;
  /** Código de saída do gerenciador (-1: não rodou, estourou o tempo ou foi cancelado). */
  code: number;
  command: string;
  /** Saída do gerenciador (sem segredos, cortada). */
  output: string;
  /** Diferença do lockfile regenerado para o lado de partida (cortada). */
  diff: string;
  /** Linhas acrescentadas e removidas em relação ao lado de partida. */
  added: number;
  removed: number;
  /** O motivo, quando não rodou ou falhou: `missing` (sem o executável), `policy`, `manifest` (manifesto em conflito), `timeout`, `failed`. */
  reason?: 'missing' | 'policy' | 'manifest' | 'timeout' | 'failed';
}

// ---- worktrees (#302) ---------------------------------------------------------------------------------------------------------------------------------------------

/** Um worktree do repositório (`git worktree list`), com o que a tela precisa para decidir. */
export interface WorktreeInfo {
  /** A pasta, como o app a abre (num repositório do WSL, `\\wsl$\distro\...`). */
  path: string;
  /** Hash completo do HEAD ('' sem commit). */
  head: string;
  subject: string;
  /** Nome curto da branch; `null` com HEAD destacado. */
  branch: string | null;
  /** A pasta principal (a do `.git`): não se remove, não se move, não se bloqueia. */
  main: boolean;
  /** A pasta do repositório aberto agora. */
  current: boolean;
  bare: boolean;
  /** Bloqueado (`git worktree lock`): o motivo ('' sem motivo); `null` se não está. */
  locked: string | null;
  /** O Git o podaria (`prunable`): o motivo; `null` se não. */
  prunable: string | null;
  /** A pasta não existe mais (apagada fora do Git). */
  missing: boolean;
  /** Arquivos alterados ou novos; `null` quando não deu para ler (pasta ausente). */
  changes: number | null;
}

export interface WorktreeOverview {
  items: WorktreeInfo[];
  /** A pasta principal (os worktrees novos nascem ao lado dela). */
  mainPath: string;
  /** Como buscar um PR/MR do `origin`: `github` (`pull/N/head`), `gitlab` (`merge-requests/N/head`) ou `null` (provedor não reconhecido). */
  prRefs: 'github' | 'gitlab' | null;
  /** Repositório no WSL: os worktrees ficam na mesma distro. */
  wsl: boolean;
}

/** `branch`: uma branch local que não está aberta em outra pasta; `new`: branch nova (`-b`) a partir de `ref`; `detach`: commit/tag destacado; `pr`: PR/MR. */
export type WorktreeAddMode = 'branch' | 'new' | 'detach' | 'pr';

export interface WorktreeAddInput {
  path: string;
  mode: WorktreeAddMode;
  /** `branch`: a branch; `new`: o ponto de partida; `detach`: commit, tag ou branch; `pr`: não usado. */
  ref: string;
  /** `new` e `pr`: o nome da branch nova (no `pr`, padrão `pr-<n>`). */
  newBranch?: string;
  /** `pr`: o número do PR/MR. */
  pr?: number;
}

/** O que se perde ao remover um worktree (`git status` dele, com os ignorados, que o `git worktree remove` também apaga). */
export interface WorktreeRemovalPreview {
  path: string;
  /** `XY caminho` do `git status --porcelain` (`!!` = ignorado, `??` = novo). Cortado em 300. */
  changes: string[];
  truncated: boolean;
  missing: boolean;
  locked: string | null;
  main: boolean;
}

// ---- bisect (#303) ------------------------------------------------------------------------------------------------------------------------------------------------

export interface BisectCommit {
  hash: string;
  short: string;
  subject: string;
  author: string;
  /** ISO 8601. */
  date: string;
}

/** Um passo da bissecção automática: o commit, o código de saída do comando e o que virou. */
export interface BisectRunStep {
  hash: string;
  code: number;
  verdict: 'good' | 'bad' | 'skip' | 'stop';
  ms: number;
}

/** A bissecção automática (`git bisect run`, conduzida pelo app): roda no worker e a tela lê o andamento. */
export interface BisectRunState {
  running: boolean;
  command: string;
  /** Limite por passo, em segundos. */
  timeout: number;
  /** A saída do comando (os últimos ~200 kB), passo a passo. */
  output: string;
  steps: BisectRunStep[];
  /** Por que parou antes do fim (código ≥ 128, tempo esgotado, Parar). */
  stopped?: 'code' | 'timeout' | 'user' | 'error';
  error?: string;
}

export interface BisectState {
  active: boolean;
  /** De onde a bissecção começou (branch ou hash): Encerrar volta para ele. */
  original: string;
  /** Os termos (padrão `bad`/`good`; `git bisect start --term-new/--term-old` muda). */
  terms: { bad: string; good: string };
  bad: string | null;
  good: string[];
  skipped: string[];
  /** O commit em teste (o HEAD). */
  current: BisectCommit | null;
  /** Commits que ainda podem ser o culpado, contando o ruim e sem os pulados. */
  remaining: number;
  /** Passos que faltam (aproximado: log₂ do que resta). */
  steps: number;
  /** Achou: o primeiro commit ruim, com os arquivos. */
  culprit: (BisectCommit & { files: string[]; message: string }) | null;
  /** Só sobraram commits pulados: o defeito está num destes. */
  ambiguous: BisectCommit[];
  /** O app guardou as alterações num stash ao começar: Encerrar as devolve. */
  stashed: boolean;
  /** `git bisect log`. */
  log: string;
  /** Marcas que dá para desfazer (as feitas depois do começo). */
  undoable: number;
  run: BisectRunState | null;
}

export interface BisectStartInput {
  /** O commit ruim (padrão HEAD). */
  bad: string;
  /** Um ou mais commits bons. */
  good: string[];
  /** Há alterações não commitadas: guardar num stash e devolver ao encerrar. */
  stash?: boolean;
}

/** Uma resolução gravada pelo `rerere` (#305): uma pasta de `rr-cache`. */
export interface RerereEntry {
  /** O id do conflito (nome da pasta). */
  id: string;
  /** `resolved`: tem a resolução (`postimage`); `pending`: o Git viu o conflito e ainda não gravou como ele foi resolvido. */
  state: 'resolved' | 'pending';
  /** Arquivo(s) em que o conflito está agora, quando o Git os registra (`MERGE_RR`). O Git não guarda o nome do arquivo na resolução. */
  paths: string[];
  /** Quando foi gravada (ISO): a data da resolução ou, pendente, a do conflito. */
  at: string;
  /** Último uso (ISO): a data que o `git rerere gc` considera. */
  usedAt: string;
  /** Tamanho total da pasta, em bytes. */
  size: number;
  /** Quantas variantes (o mesmo conflito resolvido de jeitos diferentes em arquivos diferentes). */
  variants: number;
  /** Prévia: o diff do conflito para a resolução (cortado). Pendente: o próprio conflito. */
  preview: string;
}

export interface RerereOverview {
  /** `rerere.enabled` neste repositório e `rerere.autoupdate` (com o Git já pondo no índice o que resolveu). */
  enabled: boolean;
  local: boolean;
  autoupdate: boolean;
  entries: RerereEntry[];
  /** Quantas o `git rerere gc` apagaria agora, e os prazos (dias) que ele usa. */
  prunable: number;
  resolvedDays: number;
  unresolvedDays: number;
}

export interface GitNexusIPC {
  // Gestão de Pastas e Repositórios Portáteis
  scanDirectories(rootPaths: string[]): Promise<RepositoryMeta[]>;
  getKnownRepositories(): Promise<RepositoryMeta[]>;
  addRepositoryPath(path: string): Promise<RepositoryMeta>;
  /** A última medida da saúde do repositório, ou null se nunca foi feita. Não roda o Git. */
  getHealth(repoPath: string): Promise<HealthInfo | null>;
  /** A última medida de cada repositório do catálogo (por id); quem nunca foi medido não vem. Não roda o Git. */
  getHealthOverview(): Promise<Record<string, HealthBrief>>;
  /** Mede tamanhos, objetos e commits (só lê). */
  analyzeHealth(repoPath: string): Promise<HealthInfo>;
  /** Procura os maiores arquivos de toda a história (só lê) e devolve a medida com eles. */
  findBigFiles(repoPath: string): Promise<HealthInfo>;
  /** Liga ou desliga uma opção do Git neste repositório e devolve a medida com as dicas atualizadas. */
  setHealthOption(repoPath: string, option: HealthOption, on: boolean): Promise<HealthInfo>;
  /** Compacta com `git gc`, sem apagar nada nem mexer na história, e mede de novo. */
  optimizeRepo(repoPath: string): Promise<HealthOptimized>;
  /** Para a medida ou a otimização em andamento. */
  stopHealth(repoPath: string): Promise<void>;
  /** Ações em lote: o que cada repositório do catálogo vai fazer. Não altera nada. */
  planBatch(repoIds: string[], action: BatchAction): Promise<BatchPlanItem[]>;
  /** Roda o lote e devolve na hora; o andamento chega por `onBatchItem` e o fim por `onBatchDone`. O `id` é de quem chama. */
  startBatch(repoIds: string[], action: BatchAction, id: string): Promise<void>;
  /** Tira da fila um repositório (ou todos os que não começaram). Quem está rodando termina, menos em analisar e otimizar, que param na hora sem estragar nada. */
  stopBatch(id: string, repoId?: string): Promise<void>;
  /** Limpar branches (#297): a prévia. Soma as protegidas do `.gitnexus.json` às de `opts.protected`. Só lê, a não ser o `fetch --prune`, se pedido. */
  listCleanableBranches(repoPath: string, opts: CleanupOptions): Promise<CleanupList>;
  /**
   * Previsão de conflito (#298): calcula o merge em memória (`git merge-tree --write-tree`), sem tocar no índice, no diretório de trabalho
   * nem nas referências. Rebase e cherry-pick são simulados commit a commit. Uma previsão por vez por repositório: a nova cancela a anterior.
   */
  predictConflicts(repoPath: string, req: ConflictPreviewRequest): Promise<ConflictPreview>;
  /** Cancela a previsão em andamento do repositório (volta `unavailable` com `aborted`). */
  stopPredictConflicts(repoPath: string): Promise<void>;
  /** Apaga as escolhidas. Antes grava o relatório de restauração na pasta de dados. O andamento chega por `onBranchCleanup`. O `id` é de quem chama. */
  cleanBranches(repoPath: string, targets: CleanupTarget[], base: string, id: string): Promise<CleanupRunDone>;
  /** Para a limpeza `id`: a que já está sendo apagada termina, e o resto não é apagado. */
  stopCleanBranches(id: string): Promise<void>;
  /** As limpezas feitas neste repositório (as 20 mais novas), para o histórico de operações. */
  listBranchCleanups(repoPath: string): Promise<CleanupRecord[]>;
  /** Desfaz uma limpeza: recria as locais (`local`) ou republica as remotas (`remote`), no mesmo SHA. Cada parte só uma vez. */
  undoBranchCleanup(repoPath: string, id: string, kind: 'local' | 'remote'): Promise<BranchRestoreResult[]>;
  /** Limpeza em grupo (#309): a prévia de cada repositório, com a base e as protegidas de cada um. Um repositório com problema não para os outros. */
  planGroupCleanup(repoIds: string[], opts: Omit<CleanupOptions, 'base' | 'remote'>): Promise<GroupCleanupRepo[]>;
  /**
   * Apaga as escolhidas em cada repositório. Antes grava o relatório único do grupo. Até dois repositórios ao mesmo tempo, nunca dois do mesmo
   * servidor. O andamento chega por `onGroupCleanup`. Cada repositório ganha a sua entrada no histórico de operações.
   */
  cleanGroupBranches(items: GroupCleanupItem[], group: string, id: string): Promise<GroupCleanupRun>;
  /** Para a limpeza em grupo `id`: o que já começou num repositório termina, e o resto não é apagado. */
  stopGroupCleanup(id: string): Promise<void>;
  /** As limpezas de grupo feitas (as 20 mais novas). */
  listGroupCleanups(): Promise<GroupCleanupRecord[]>;
  /** Desfaz a limpeza inteira de um grupo: as locais (`local`) ou as remotas (`remote`) de todos os repositórios. */
  undoGroupCleanup(id: string, group: string, kind: 'local' | 'remote'): Promise<GroupUndoResult[]>;
  /** Quais repositórios do catálogo são worktrees do mesmo repositório. */
  getRepoFamilies(): Promise<RepoFamilies>;
  /** Grupos e favoritos do catálogo. */
  getRepoGroups(): Promise<RepoGroups>;
  /** Muda os grupos ou os favoritos (uma mudança por vez) e devolve como ficou. */
  changeRepoGroups(action: RepoGroupAction): Promise<RepoGroups>;
  /** O conteúdo do arquivo de grupos. `root` nulo: usa a pasta em comum dos repositórios. Só lê. */
  exportRepoGroups(root: string | null): Promise<GroupsExport>;
  /** Casa um arquivo de grupos com o catálogo e, com `root`, com os repositórios dentro dela. Não grava nada. */
  planRepoGroupsImport(text: string, root: string | null): Promise<GroupsImportPlan>;
  /** Grava: `paths[i]` é o repositório daqui para o item `i` do arquivo (nulo: fica de fora). Quem não está no catálogo entra nele. */
  importRepoGroups(text: string, paths: (string | null)[], favorites: boolean): Promise<RepoGroups>;

  // Times (#409): o arquivo .gitnexus-time.json de cada time, o time em uso e a política do time como padrão
  /** Os times importados e o que está em uso (null: Pessoal). */
  getTeams(): Promise<TeamsState>;
  /** Entra num time: `path` é o arquivo do time ou uma pasta (um repositório, por exemplo) com ele na raiz. Recusa, explicando, um arquivo com problema grave. */
  importTeam(path: string): Promise<TeamsImport>;
  /** Lê de novo o arquivo de cada time; o que mudou passa a valer. Um arquivo que sumiu ou estragou mantém a última versão boa (e diz o motivo). */
  refreshTeams(): Promise<TeamsRefresh>;
  /** Troca o time em uso (null: Pessoal). Os grupos e a política de cada um continuam guardados. */
  setActiveTeam(id: string | null): Promise<TeamsState>;
  /** Sai do time (o arquivo não é apagado). */
  removeTeam(id: string): Promise<TeamsState>;
  /**
   * Grava `.gitnexus-time.json` na pasta `dir`: o arquivo do time `id` ou, com `id` nulo, um time novo chamado `name` com os grupos de Pessoal
   * (os endereços vêm dos remotos). Nunca grava por cima de um arquivo que existe. Devolve o caminho gravado.
   */
  exportTeam(id: string | null, dir: string, name?: string): Promise<{ path: string }>;
  /** Como os commits deste repositório são assinados (commit.gpgsign, gpg.format, user.signingkey). */
  getSigningInfo(repoPath: string): Promise<SigningInfo>;
  /** As chaves editáveis do `git config` nos escopos global e do repositório (`repoPath` null: só o global). */
  getGitConfig(repoPath: string | null): Promise<GitConfigEntry[]>;
  /** Grava (ou remove, com `value` null) uma chave do `git config`; recusa chaves fora da lista e valores inválidos. */
  setGitConfig(repoPath: string | null, scope: GitConfigScope, key: GitConfigKey, value: string | null): Promise<void>;
  /** Situação do Git LFS: se o repositório usa, quais arquivos e se estão baixados ou só como ponteiro. */
  getLfsInfo(repoPath: string): Promise<LfsInfo>;
  /** O que o repositório usa (LFS, submódulos) e os contadores das Ferramentas (stash, submódulos pendentes). */
  getToolsUsage(repoPath: string): Promise<ToolsUsage>;
  /** `git lfs pull`: baixa os arquivos LFS que são só ponteiro (todos, ou só os `paths`). */
  pullLfs(repoPath: string, paths?: string[]): Promise<BranchActionResult>;
  /** Submódulos do repositório com o estado de cada um (vazio se não há). */
  getSubmodules(repoPath: string): Promise<SubmoduleInfo[]>;
  /** Inicializa (baixa) submódulos ainda não inicializados; sem `paths`, todos. */
  initSubmodules(repoPath: string, paths?: string[]): Promise<BranchActionResult>;
  /** Leva submódulos ao commit que o repositório registra; pula, explicando, os com alterações locais ou commits próprios. */
  updateSubmodules(repoPath: string, paths?: string[]): Promise<BranchActionResult>;
  /** Responde a um pedido de credencial do git/ssh (`null` = cancelou). A resposta nunca é registrada em log. */
  askpassAnswer(id: string, answer: string | null): Promise<void>;
  /**
   * Começa uma busca v2 (escopos, máscaras, colunas, contexto, várias linhas) e volta na hora: os resultados chegam em lotes por `onSearchBatch` e o fim por
   * `onSearchDone`. O `id` é escolhido por quem chama (assim nenhum lote se perde antes de a resposta chegar) e só uma busca por id corre: reusar o id cancela a anterior.
   */
  startSearch(repoPath: string, query: SearchQuery, id: string): Promise<void>;
  /**
   * Busca em vários repositórios ao mesmo tempo (fase 8 da #233). A lista vem SÓ do catálogo do app (os ids de `getKnownRepositories`): o que não está nele volta em
   * `rejected` e nunca roda. O worker orquestra (concorrência limitada, limite por repositório e global) e volta na hora; os lotes e o fim de cada repositório chegam
   * pelos mesmos `onSearchBatch`/`onSearchDone`, com o id `<id>#<repoId>` e o `repoId`. A falha de um repositório não derruba os outros.
   */
  startMultiSearch(repoIds: string[], query: SearchQuery, id: string, opts?: MultiSearchOptions): Promise<MultiSearchStarted>;
  /** Cancela uma busca. Com o id de uma busca em vários repositórios cancela todos; com `<id>#<repoId>` cancela só aquele repositório (os outros seguem). */
  cancelSearch(id: string): Promise<void>;
  /** O estado do índice de busca do repositório (fase 10). Se uma construção ficou pela metade quando o app fechou, retoma. */
  /** `warm`: a janela de pesquisa abriu; o índice se adianta para a primeira busca (#321). */
  getSearchIndex(repoPath: string, opts?: { warm?: boolean }): Promise<SearchIndexInfo>;
  /** Muda o modo (`auto`, `always`, `never`) e/ou o limite de disco (MB) do índice do repositório. */
  configureSearchIndex(repoPath: string, patch: { mode?: SearchIndexMode | null; limitMB?: number | null }): Promise<SearchIndexInfo>;
  /** O padrão geral do índice (Configurações > Busca): vale nos repositórios sem escolha própria. */
  getSearchIndexDefaults(): Promise<SearchIndexDefaults>;
  setSearchIndexDefaults(defaults: SearchIndexDefaults): Promise<SearchIndexDefaults>;
  /** Os índices que existem no disco e quanto cada um ocupa. */
  listSearchIndexes(): Promise<{ repoPath: string; bytes: number }[]>;
  /** Apaga todos os índices; devolve quantos. Não toca nos repositórios. */
  deleteAllSearchIndexes(): Promise<number>;
  /** Assina um commit de prova numa pasta temporária, com a configuração do repositório (ou a global). */
  testSigning(repoPath: string | null): Promise<{ ok: boolean; message: string }>;
  /** Constrói, pausa, retoma, cancela, reconstrói ou apaga o índice (`dismiss`: "agora não" na proposta). O andamento chega por `onSearchIndex`. */
  controlSearchIndex(repoPath: string, action: SearchIndexAction): Promise<SearchIndexInfo>;
  /**
   * Busca na história (fase 9 da #233): quando um texto entrou ou saiu (`-S`), linhas alteradas que casam (`-G`), mensagem (`--grep`) ou a história de um trecho
   * (`-L`). Volta na hora; os commits chegam em lotes por `onHistoryBatch` (cada um com o selo entrou/saiu/mudou e os arquivos) e o fim por `onHistoryDone`
   * (com `nextSkip` quando há mais páginas). O `id` é de quem chama: reusá-lo cancela a anterior, e `cancelSearch(id)` encerra o `git log` de verdade.
   */
  startHistorySearch(repoPath: string, query: HistoryQuery, id: string): Promise<void>;
  /** O arquivo como estava num commit (até 2 MB; binário e grande demais voltam sem o texto). */
  getFileAtRevision(repoPath: string, hash: string, file: string): Promise<FileAtRevision>;
  /** `git clone` para `<pasta>/<nome>` (nome padrão: o da URL) e já cataloga o repositório. O andamento chega por `onGitProgress` (`op: 'clone'`). */
  cloneRepository(input: CloneInput): Promise<RepositoryMeta>;
  /** `git init` em `<pasta>/<nome>` com branch inicial e `.gitignore` opcionais, e já cataloga o repositório. */
  initRepository(input: InitInput): Promise<InitResult & { repo: RepositoryMeta }>;

  // Execução Git via UtilityProcess
  getGitStatus(repoPath: string): Promise<{ branch: string; staged: string[]; unstaged: string[] }>;
  validateCommitMessage(input: ConventionalCommitInput): { isValid: boolean; errors: string[] };
  executeCommit(repoPath: string, input: ConventionalCommitInput): Promise<{ commitHash: string }>;

  // Resolução 3-Way
  getMergeConflicts(repoPath: string): Promise<MergeConflictBlock[]>;
  resolveConflictFile(repoPath: string, filePath: string, mergedContent: string): Promise<boolean>;
  /** Arquivos já resolvidos que o Git ainda deixa reabrir (a operação não terminou). */
  getResolvedConflictFiles(repoPath: string): Promise<string[]>;
  /** Recria o conflito original de um arquivo resolvido (`git checkout -m`). */
  reopenConflict(repoPath: string, filePath: string): Promise<boolean>;
  /**
   * Resolve o arquivo ficando com um dos lados como o índice o guarda (estágio 2 = `ours`, 3 = `theirs`): o conteúdo e o modo daquele lado,
   * ou, se aquele lado apagou o arquivo, a remoção. Serve a apagado, binário, modo, submódulo e ponteiro do LFS.
   */
  resolveConflictSide(repoPath: string, filePath: string, side: 'ours' | 'theirs'): Promise<boolean>;
  /** Copia as quatro versões de um conflito de texto para uma pasta temporária, para o mesclador externo. Quem abre o programa é `openMergeTool`. */
  prepareMergeTool(repoPath: string, filePath: string): Promise<{ id: string; files: MergeToolFiles }>;
  /** O que o mesclador salvou até agora; `null` se a cópia não existe mais ou o conflito mudou. */
  readMergeTool(id: string): Promise<MergeToolResult | null>;
  /** Apaga a cópia. */
  closeMergeTool(id: string): Promise<void>;
  /** Imagem raster de um lado do conflito (só até 5 MB), em base64 para a tela decodificar; `null` se não for imagem ou o lado não existir. */
  getConflictImage(repoPath: string, filePath: string, side: 'base' | 'ours' | 'theirs'): Promise<{ mime: string; base64: string } | null>;
  /**
   * O último commit que mexeu nas linhas `from`..`to` (1-based, na versão daquele lado: `ours` = HEAD, `theirs` = o commit que chega), para
   * decidir sabendo quem mexeu e por quê. `null` se o lado não existe, o trecho está fora do arquivo ou o Git não achou.
   */
  getConflictHistory(repoPath: string, filePath: string, side: 'ours' | 'theirs', from: number, to: number): Promise<ConflictHistoryEntry | null>;
  /** Se o `rerere` (resolução gravada pelo Git) está ligado neste repositório. */
  getRerereState(repoPath: string): Promise<RerereState>;
  /** Liga/desliga o `rerere` só neste repositório (`git config --local rerere.enabled`). */
  setRerereEnabled(repoPath: string, enabled: boolean): Promise<RerereState>;
  /** Esquece a resolução gravada de um arquivo e devolve o conflito original (com os marcadores). `false` se não havia o que esquecer. */
  forgetRerere(repoPath: string, filePath: string): Promise<boolean>;
  /** Grava no `rerere` as resoluções já marcadas como resolvidas; devolve os caminhos gravados (vazio com o `rerere` desligado). */
  recordRerere(repoPath: string): Promise<string[]>;
  /** As resoluções gravadas (`rr-cache`), o estado do `rerere` e quantas a poda apagaria (#305). */
  getRerereOverview(repoPath: string): Promise<RerereOverview>;
  /** Esquece resoluções gravadas pelo id; sem ids, esquece todas. Devolve quantas apagou. */
  forgetRerereEntries(repoPath: string, ids: string[] | null): Promise<number>;
  /** Roda `git rerere` agora: reaplica as resoluções gravadas aos conflitos atuais. Devolve os arquivos resolvidos. */
  reapplyRerere(repoPath: string): Promise<string[]>;
  /** `git rerere gc`: apaga as resoluções velhas (prazos do `gc.rerereResolved`/`gc.rerereUnresolved`). Devolve quantas apagou. */
  pruneRerere(repoPath: string): Promise<number>;
  /** Liga/desliga o `rerere.autoupdate` só neste repositório. */
  setRerereAutoupdate(repoPath: string, on: boolean): Promise<RerereOverview>;
  /** O que dá para fazer com o lockfile em conflito: gerenciador, comando, se está instalado, se o manifesto já foi resolvido (#304). `null` se não é lockfile. */
  getLockfilePlan(repoPath: string, filePath: string): Promise<LockfilePlan | null>;
  /** Regenera o lockfile partindo de um lado (`git checkout --ours|--theirs`) e rodando o gerenciador. Não marca como resolvido. */
  regenerateLockfile(repoPath: string, filePath: string, start: 'ours' | 'theirs'): Promise<LockfileRegenResult>;
  /** Marca o lockfile regenerado como resolvido (`git add`). Recusa se o arquivo ainda tem marcadores de conflito. */
  acceptLockfile(repoPath: string, filePath: string): Promise<boolean>;
  /** Os worktrees do repositório, com estado (alterações, bloqueado, removível, pasta ausente) (#302). */
  listWorktrees(repoPath: string): Promise<WorktreeOverview>;
  /** Confere a pasta de um worktree novo (ou do destino de mover): o motivo da recusa, em texto, ou `null` se serve. */
  checkWorktreePath(repoPath: string, path: string): Promise<string | null>;
  /** Cria o worktree; devolve a pasta. Branch já aberta em outra pasta é recusada dizendo qual. */
  addWorktree(repoPath: string, input: WorktreeAddInput): Promise<string>;
  /** O que se perde ao remover (alterações, novos e ignorados). */
  previewWorktreeRemoval(repoPath: string, path: string): Promise<WorktreeRemovalPreview>;
  /** `git worktree remove` (`force` só depois de a pessoa ver a prévia e confirmar). Nunca a pasta principal. */
  removeWorktree(repoPath: string, path: string, force: boolean): Promise<void>;
  /** Bloqueia (com motivo) ou desbloqueia. */
  setWorktreeLock(repoPath: string, path: string, locked: boolean, reason?: string): Promise<void>;
  /** `git worktree move`; devolve a pasta nova. */
  moveWorktree(repoPath: string, path: string, to: string): Promise<string>;
  /** O que `git worktree prune` podaria (uma linha por entrada, com o motivo do Git). */
  previewWorktreePrune(repoPath: string): Promise<string[]>;
  /** `git worktree prune`; devolve quantas entradas podou. */
  pruneWorktrees(repoPath: string): Promise<number>;
  /** A bissecção em andamento (iniciada no app ou no terminal) (#303). */
  getBisectState(repoPath: string): Promise<BisectState>;
  /** `git bisect start <ruim> <bons…>` (com stash das alterações, se pedido). */
  startBisect(repoPath: string, input: BisectStartInput): Promise<BisectState>;
  /** Marca o commit em teste como bom, ruim ou pulado. */
  markBisect(repoPath: string, verdict: 'good' | 'bad' | 'skip'): Promise<BisectState>;
  /** Desfaz a última marca (refaz o `git bisect log` sem ela). */
  undoBisect(repoPath: string): Promise<BisectState>;
  /** `git bisect reset`: volta para onde começou e devolve o stash do app. Devolve um aviso se o stash não voltou limpo. */
  resetBisect(repoPath: string): Promise<{ warning: string | null }>;
  /** Começa a bissecção automática com o comando (código 0 bom, 125 pular, 1–127 ruim; ≥ 128 para). */
  startBisectRun(repoPath: string, command: string, timeoutSec: number): Promise<void>;
  /** Para a bissecção automática (encerra o comando do passo). */
  stopBisectRun(repoPath: string): Promise<void>;
}

/** O último commit que mexeu num trecho do arquivo (histórico do trecho, sob demanda). */
export interface ConflictHistoryEntry {
  hash: string;
  author: string;
  /** ISO 8601. */
  date: string;
  subject: string;
}

// ---------------------------------------------------------------------------------------
// Extensões do contrato (compatíveis com GitNexusIPC; parâmetros novos são opcionais).
// ---------------------------------------------------------------------------------------

/** Política de governança dos commits (configurável na UI). */
export interface CommitPolicy {
  maxSubjectLength: number;
  scopeRequired: boolean;
  ticketRequired: boolean;
  /** Regex (sem âncoras obrigatórias; é aplicada como correspondência total). */
  ticketPattern: string;
  /** Restringe os tipos aceitos (padrão: todos). Vem da política do time. */
  types?: ConventionalCommitType[];
  /** Lista fechada de escopos permitidos (padrão: qualquer escopo válido). */
  scopes?: string[];
  /** Preenche o ticket automaticamente a partir do nome da branch (ex.: feat/PROJ-123-login). */
  ticketFromBranch?: boolean;
}

/** Modo do scanner de segredos: `warn` avisa e permite seguir; `block` impede o commit. */
export type SecretsMode = 'warn' | 'block' | 'off';

export interface SecretsConfig {
  mode: SecretsMode;
  /** Globs de caminhos ignorados pelo scanner (ex.: `test/fixtures/**`). */
  ignorePaths: string[];
  /** Tamanho (MB) a partir do qual um arquivo em stage gera aviso. 0 desliga. */
  maxFileSizeMb: number;
}

/** Conteúdo do `.gitnexus.json` na raiz do repositório (política versionada junto com o código). */
export interface RepoConfig {
  commit: Partial<CommitPolicy>;
  secrets: Partial<SecretsConfig>;
}

export interface RepoPolicyInfo {
  /** O repositório tem `.gitnexus.json`. */
  found: boolean;
  /** Política efetiva do time (vazia se não houver arquivo). */
  commit: Partial<CommitPolicy>;
  secrets: SecretsConfig;
  /** Branches que a limpeza nunca apaga (`branches.protected`), além das de sempre. */
  branches: { protected: string[] };
  /** `lockfiles.regenerate`: o time deixa o app rodar o gerenciador para regenerar um lockfile em conflito (padrão: sim). */
  lockfiles: { regenerate: boolean };
  /** Problemas encontrados ao ler o arquivo (JSON inválido, campo desconhecido, regex inválida…). */
  errors: string[];
  /** De onde veio (#409): o `.gitnexus.json` do repositório, o arquivo do time (o repositório é do time e não tem arquivo próprio) ou nenhum. */
  source?: 'repo' | 'team' | null;
  /** O nome do time, quando a política é a do time. */
  team?: string;
}

/** Um repositório do time e o clone dele nesta máquina (`repoId` nulo: não está no catálogo). */
export interface TeamRepoInfo {
  name: string;
  url: string;
  key: string;
  repoId: string | null;
}
/** Um time importado, pronto para a tela (#409). Nunca traz token nem senha: o arquivo do time não os aceita. */
export interface TeamInfo {
  id: string;
  name: string;
  description: string;
  /** De onde o arquivo é lido: o próprio arquivo ou uma pasta com ele na raiz. */
  source: { kind: 'file' | 'folder'; path: string };
  /** Quando o arquivo foi lido com mudança pela última vez (ISO). */
  updatedAt: string;
  groups: { name: string; repos: TeamRepoInfo[] }[];
  policy: { commit: Partial<CommitPolicy>; secrets: SecretsConfig; branches: { protected: string[] }; lockfiles: { regenerate: boolean } };
  accounts: { host: string; provider: 'github' | 'gitlab' | null; org: string }[];
  people: { name: string; role: string }[];
  /** Partes do arquivo ignoradas, com o motivo. */
  problems: string[];
  /** A última leitura falhou (o arquivo sumiu ou ficou com problema grave): vale a versão anterior, e este é o motivo. */
  stale: string | null;
}
export interface TeamsState {
  /** O time em uso; null: Pessoal. */
  active: string | null;
  teams: TeamInfo[];
}
export interface TeamsImport extends TeamsState {
  /** O id do time importado (ou atualizado, se já estava na lista). */
  imported: string;
}
export interface TeamsRefresh extends TeamsState {
  /** Os nomes dos times cujo arquivo mudou. */
  changed: string[];
}

export type OperationKind = 'commit' | 'amend' | 'checkout' | 'merge' | 'pull' | 'reset' | 'rebase' | 'cherry-pick' | 'revert' | 'stash-drop' | 'other';

/** Uma operação do histórico (reflog do HEAD), da mais nova para a mais antiga. */
export interface GitOperation {
  /** Identificador (posição no reflog + hash + hora): o hash sozinho se repete, ex.: checkout logo após um commit. */
  id: string;
  /** Hash do HEAD DEPOIS da operação. */
  hash: string;
  shortHash: string;
  /** epoch em segundos */
  date: number;
  kind: OperationKind;
  summary: string;
  /** Hash do HEAD imediatamente ANTES da operação. */
  prevHash?: string;
  /** Em trocas de branch: de onde se veio. */
  fromBranch?: string;
  undoable: boolean;
  /** Por que não dá para desfazer (quando `undoable` é false). */
  undoReason?: string;
  /** Stash apagado pelo app (#301): não mexe no HEAD; desfazer o devolve à lista, sem afetar as outras operações. */
  stash?: { hash: string; message: string };
}

export interface UndoResult {
  message: string;
}

/** Uma entrada do stash (shelf). */
export interface StashEntry {
  /** Posição (0 = mais recente). */
  index: number;
  /** `stash@{n}` */
  ref: string;
  hash: string;
  /** epoch em segundos */
  date: number;
  branch: string;
  /** Nome dado pelo usuário ou, sem nome, o assunto do commit em que foi criado. */
  message: string;
  /** Tem nome (criado com mensagem) em vez do WIP padrão. */
  named: boolean;
}

export interface StashFile {
  path: string;
  /** A, M ou D (para os não rastreados, sempre A). */
  status: string;
  untracked: boolean;
}

/** Stash apagado que o Git ainda guarda (achado pelo `git fsck`), para recuperar (#301). */
export interface DroppedStash {
  hash: string;
  /** epoch em segundos */
  date: number;
  branch: string;
  message: string;
  files: StashFile[];
  /** Apagado pelo GitNexus: o app guardou o conteúdo (não depende do `gc`) e recuperar devolve a mensagem original. */
  kept?: boolean;
}
export interface DroppedStashes {
  entries: DroppedStash[];
  /** Commits soltos examinados (os que não são stash ficam de fora). */
  scanned: number;
}

/** O que aplicar o stash vai fazer agora (#301), conferido contra o `git stash apply`. */
export interface StashApplyPreview {
  /** Arquivos que o stash muda (rastreados e não rastreados). */
  files: StashFile[];
  /** Alterados aqui E no stash: o Git recusa aplicar (nada muda) até você guardar ou descartar essas alterações. */
  localChanges: string[];
  /** Não rastreados do stash que já existem no disco: o Git recusa aplicar. */
  untrackedOverwrite: string[];
  /** Arquivos que vão entrar em conflito (o código mudou desde o stash). */
  conflicts: string[];
  /** O Git vai recusar (`localChanges` ou `untrackedOverwrite`). */
  blocked: boolean;
  /** O commit em que o stash foi criado não é o HEAD atual. */
  baseMoved: boolean;
}

/** Resumo de um stash para a confirmação de apagar (#301). */
export interface StashSummary {
  files: number;
  added: number;
  removed: number;
  date: number;
  branch: string;
  message: string;
}

export type FixupKind = 'fixup' | 'squash' | 'amend';
/** Um commit que pode receber um fixup (#300). */
export interface FixupCandidate {
  hash: string;
  shortHash: string;
  subject: string;
  /** epoch em segundos */
  date: number;
  /** Já está num remoto: juntar o fixup reescreve história publicada (push --force). */
  published: boolean;
  /** Arquivos do stage que este commit também mudou. */
  touched: string[];
}
export interface FixupSuggestion {
  hash: string;
  /** Arquivos do stage que o commit sugerido mudou. */
  files: string[];
  /** Fração das linhas alteradas que o `git blame` atribui a este commit (0 a 1). */
  share: number;
}
export interface FixupCandidates {
  candidates: FixupCandidate[];
  suggestion: FixupSuggestion | null;
  staged: string[];
  /** A lista inclui os commits publicados. */
  all: boolean;
  /** Git ≥ 2.32 (`amend!`). */
  amendSupported: boolean;
}
export interface FixupRequest {
  target: string;
  kind: FixupKind;
  /** squash: texto a acrescentar; amend: a nova mensagem inteira do alvo. */
  message?: string;
  sign?: boolean;
}
export interface AutosquashPlan {
  /** Commits `fixup!`/`squash!`/`amend!` ainda não juntados. */
  pending: number;
  /** O commit a partir do qual o rebase reescreve (`null` = desde o primeiro commit). */
  base: string | null;
  items: Array<{ hash: string; subject: string; folded: Array<{ hash: string; subject: string; kind: FixupKind }>; newMessage?: string }>;
  /** Fixups sem alvo no trecho: ficam como estão. */
  orphans: Array<{ hash: string; subject: string }>;
  /** Há commit publicado no trecho: pede confirmação e avisa do push --force. */
  published: boolean;
  /** Por que não dá para juntar agora. */
  blocked: 'dirty' | 'busy' | 'merges' | 'detached' | null;
}

export interface CreateStashInput {
  message?: string;
  includeUntracked?: boolean;
  keepIndex?: boolean;
  paths?: string[];
}

export interface StashApplyResult {
  conflicts: boolean;
  message: string;
}

export type HistorySearchMode = 'message' | 'content' | 'regex';

/** Filtros da busca no histórico. */
export interface HistorySearch {
  text?: string;
  /** message = texto na mensagem; content = commits que adicionam/removem o texto (pickaxe); regex = linhas alteradas que casam. */
  mode?: HistorySearchMode;
  author?: string;
  /** Só commits que tocam este caminho. */
  path?: string;
  /** Datas aceitas pelo git (ex.: 2026-01-31, "2 weeks ago"). */
  since?: string;
  until?: string;
}

// ---------------------------------------------------------------- busca na história v2 (fase 9 da #233)

/**
 * O que a busca na história procura: `pickaxe` = quando o texto ENTROU ou SAIU (`git log -S`: o commit muda o número de ocorrências), `lines` = linhas
 * alteradas que casam (`-G`), `message` = texto na mensagem do commit (`--grep`) e `range` = a história de um trecho de um arquivo (`git log -L`, que
 * acompanha o trecho e as renomeações).
 */
export type HistoryMode = 'pickaxe' | 'lines' | 'message' | 'range';

/** Onde procurar: o branch atual (HEAD), todos (branches, remotos e tags, sem o stash), um branch/tag/commit, um intervalo `A..B` ou só as tags. */
export type HistoryScope = 'current' | 'all' | 'branch' | 'range' | 'tags';

export interface HistoryQuery {
  /** O texto (ou expressão) procurado. Pode ficar vazio quando há autor, período ou caminho (e em `range`). */
  text: string;
  mode?: HistoryMode;
  /** `text` é expressão regular (POSIX estendida no Git; a contagem e o destaque usam a mesma expressão no JavaScript). */
  regex?: boolean;
  /** Padrão: não diferencia maiúsculas (igual à pesquisa no repositório). */
  caseSensitive?: boolean;
  /** Palavra inteira: o Git não tem isso no `-S`/`-G`, então o núcleo confere no próprio diff. */
  wholeWord?: boolean;
  scope?: HistoryScope;
  /** O branch, a tag ou o commit de `branch`; `A..B` de `range`. */
  revision?: string;
  author?: string;
  /** Datas aceitas pelo Git ("2026-01-31", "2 weeks ago"). */
  since?: string;
  until?: string;
  /** Máscaras de arquivo (`*.ts, !*.test.ts`) ou um caminho; igual à pesquisa no repositório. */
  include?: string;
  /** Pasta (relativa à raiz) a que a busca fica restrita. */
  folder?: string;
  /** Segue as renomeações do arquivo (`--follow`): só com UM arquivo (sem máscara). */
  follow?: boolean;
  /** Só em `range`: o arquivo e as linhas (de 1, inclusive). */
  lines?: { file: string; start: number; end: number };
  /** Quantos commits pular (para "carregar mais"; use o `nextSkip` do fim da busca anterior). */
  skip?: number;
  /** Commits por página (padrão 200, no máximo 1000). */
  limit?: number;
  timeoutMs?: number;
}

/**
 * Como o texto aparece no commit: `added` = só entrou (+), `removed` = só saiu (−), `changed` = entrou e saiu no mesmo commit, `message` = achado na
 * mensagem, `unknown` = o Git achou mas o diff não deu para contar (binário, ou expressão que só o Git entende).
 */
export type HistoryKind = 'added' | 'removed' | 'changed' | 'message' | 'unknown';

export interface HistoryFileHit {
  path: string;
  /** Nome antigo, quando o arquivo foi renomeado ou copiado neste commit. */
  oldPath?: string;
  /** A, M, D, R, C ou T. */
  status: string;
  /** Ocorrências que entraram e saíram NESTE arquivo (em `range`, as linhas `+`/`-` do trecho). */
  added: number;
  removed: number;
  binary?: boolean;
}

export interface HistoryHit extends CommitInfo {
  kind: HistoryKind;
  /** Total de ocorrências que entraram (+) e saíram (−) neste commit, nos arquivos que a busca tocou. */
  added: number;
  removed: number;
  files: HistoryFileHit[];
  /** Arquivos além dos listados (a lista é cortada em 50). */
  filesMore?: number;
  /** Só em `range`: o diff do trecho naquele commit (cortado em 20 mil caracteres). */
  patch?: string;
  patchTruncated?: boolean;
}

export interface HistoryBatchEvent {
  id: string;
  hits: HistoryHit[];
  /** Commits examinados até agora (estimativa pela ordem da história; ausente com `follow` ou `range`). */
  examined?: number;
}

/** O fim de uma busca na história (concluída, com mais páginas, cortada pelo tempo, cancelada ou com erro). */
export interface HistoryDone {
  id: string;
  ok: boolean;
  message?: string;
  /** Categoria do erro, para a tela dizer em linguagem de gente. */
  reason?: 'noRevision' | 'noCommits' | 'badRegex' | 'badPath' | 'noGit';
  /** Commits devolvidos nesta página. */
  count: number;
  /** Commits examinados e, quando se sabe, quantos há no escopo. */
  examined?: number;
  total?: number;
  cancelled: boolean;
  /** Há mais commits do que os devolvidos (página cheia ou tempo): peça de novo com `skip: nextSkip`. */
  truncated: boolean;
  truncatedReason?: 'limit' | 'time';
  nextSkip?: number;
  ms: number;
}

/** Um arquivo como estava num commit. `exists` = false: ainda não existia ou já tinha sido apagado; `tooBig`/`binary` = não vem o texto. */
export interface FileAtRevision {
  exists: boolean;
  text: string;
  size: number;
  tooBig: boolean;
  binary: boolean;
}

export interface CommitFile {
  /** A, M, D, T, R (renomeado), C (copiado)… */
  status: string;
  path: string;
  /** O nome antigo, quando renomeado ou copiado. */
  oldPath?: string;
  /** Linhas acrescentadas e removidas (ausentes quando o Git não contou). */
  added?: number;
  removed?: number;
  binary?: boolean;
}

/** Assinatura do commit: `good` (verificada), `bad` (inválida, expirada ou revogada), `unknown` (não deu para verificar) ou `none` (sem assinatura). */
export type CommitSignature = 'good' | 'bad' | 'unknown' | 'none';

export interface CommitDetail {
  hash: string;
  /** Mensagem completa (assunto + corpo). */
  message: string;
  files: CommitFile[];
  signature: CommitSignature;
}

export type CompareMode = 'three' | 'two';

export interface CompareOk {
  ok: true;
  base: string;
  target: string;
  baseHash: string;
  targetHash: string;
  /** O ancestral comum (`null` se os dois não têm história em comum). */
  mergeBase: string | null;
  /** O que o alvo tem a mais (`base..alvo`) e a menos (`alvo..base`). */
  ahead: CommitInfo[];
  behind: CommitInfo[];
  aheadCount: number;
  behindCount: number;
  files: CommitFile[];
  filesTotal: number;
  filesTruncated: boolean;
  mode: CompareMode;
}
export type CompareResult = CompareOk | { ok: false; error: { code: 'badRevision' | 'notFound'; value: string } };

/** Os branches e as tags que contêm um commit. */
export interface CommitRefs {
  branches: string[];
  tags: string[];
  truncated: boolean;
}

/** Uma linha do blame: quem alterou por último e em qual commit. */
export interface BlameLine {
  line: number;
  hash: string;
  shortHash: string;
  author: string;
  /** epoch em segundos */
  date: number;
  summary: string;
  text: string;
}

/** Resumo de um repositório para o painel: branch, sincronização com o upstream e pendências. */
/** Qual editor ou terminal usar: `auto`, o id de um programa detectado ou `custom` com o comando escrito pela pessoa. */
export interface ExternalToolChoice {
  id: string;
  command?: string;
}

/** As quatro versões que o mesclador externo recebe (cópias numa pasta temporária). `merged` começa como o arquivo em conflito e é onde o programa salva. */
export interface MergeToolFiles {
  base: string;
  local: string;
  remote: string;
  merged: string;
}
/** O que o mesclador salvou: o texto, se mudou desde que abriu e se ainda há marcadores de conflito. */
export interface MergeToolResult {
  text: string;
  changed: boolean;
  unresolved: boolean;
}

export interface RepoSummary {
  branch: string;
  detached: boolean;
  upstream: string | null;
  /** O upstream está configurado, mas a branch remota foi apagada. */
  gone: boolean;
  /** Última vez que o repositório buscou do remoto (ms desde 1970, pelo `FETCH_HEAD`); null se nunca buscou ou não deu para ler. */
  lastFetch: number | null;
  /** Commits locais ainda não enviados / commits do remoto ainda não trazidos. */
  ahead: number;
  behind: number;
  staged: number;
  unstaged: number;
  untracked: number;
  conflicted: number;
  /** O commit do HEAD (assunto, autor, quando em ms desde 1970); null num repositório sem commits. */
  lastCommit: { subject: string; author: string; date: number } | null;
  /** Quantos stashes o repositório guarda. */
  stash: number;
}

export interface SyncResult {
  ok: boolean;
  message: string;
}

/** Uma branch local ou remota. `name` é a referência completa (`feat/x` ou `origin/feat/x`); `short` é o nome sem o remoto. */
export interface BranchInfo {
  name: string;
  short: string;
  kind: 'local' | 'remote';
  /** Só nas remotas: de qual remoto (origin). */
  remote?: string;
  current: boolean;
  /** Só nas locais: a remota que ela acompanha. */
  upstream: string | null;
  ahead: number;
  behind: number;
  /** A remota que ela acompanhava foi apagada. */
  gone: boolean;
  /** Hash curto do último commit e data (segundos desde 1970). */
  hash: string;
  date: number;
  subject: string;
  /** Só nas locais: a pasta de OUTRO worktree onde ela está aberta (o checkout aqui seria recusado; o app leva até lá). */
  worktree?: string;
}

export interface BranchList {
  /** Branch atual ('' com HEAD desanexado). */
  current: string;
  detached: boolean;
  /** Hash curto do HEAD (útil quando está desanexado). */
  head: string;
  locals: BranchInfo[];
  remotes: BranchInfo[];
  remoteNames: string[];
  /** Locais visitadas há pouco (reflog), da mais recente para a mais antiga, sem a atual. */
  recent: string[];
  /** Tags mais novas primeiro (para sugerir no "ir para tag ou commit"). */
  tags: string[];
  /** A branch principal do remoto (origin/main): onde nasce uma branch "a partir da mais recente". */
  defaultRemoteBranch: string | null;
}

export interface CreateBranchInput {
  name: string;
  /** Branch local, remota (origin/main), tag, hash ou HEAD. */
  base: string;
  /** Busca a base no remoto antes de criar (a branch nasce da versão mais recente). */
  fetch?: boolean;
  /** Troca para a nova branch (padrão: sim). */
  checkout?: boolean;
}

export type PullMode = 'rebase' | 'merge';

/**
 * A branch atual em relação à branch principal do remoto (origin/main), que o app já usa como "a versão mais recente" ao criar branches.
 * `ahead` = commits só da atual; `behind` = commits da base que a atual ainda não tem.
 */
export interface BaseComparison {
  /** Referência completa da base (origin/main). */
  base: string;
  /** Nome sem o remoto (main). */
  short: string;
  ahead: number;
  behind: number;
}

/** Resultado de uma operação de branch: nunca lança para o que a pessoa pode resolver (conflito, nome em uso, alterações locais). */
export interface BranchActionResult {
  ok: boolean;
  message: string;
  /** Aviso que não impediu o resultado (ex.: sem rede, usou a cópia local). */
  warning?: string;
  /** Merge, rebase ou pull parou por conflitos e ficou em andamento. */
  conflicted?: boolean;
  /** Exclusão recusada porque a branch tem commits que não estão em outra: só com confirmação (`force`). */
  needsForce?: boolean;
}

export type RebaseAction = 'pick' | 'reword' | 'squash' | 'fixup' | 'drop';

/** Um passo do rebase interativo, na ordem em que será aplicado (do mais antigo ao mais novo). */
export interface RebaseItem {
  hash: string;
  action: RebaseAction;
  /** Nova mensagem: obrigatória em `reword`; em `pick` (ou no grupo de squash/fixup) substitui a mensagem final. */
  message?: string;
}

export interface RebaseCommit extends CommitInfo {
  /** Já está em alguma branch remota: reescrever exigirá push --force. */
  published: boolean;
}

export interface RebasePlan {
  /** Commit-base completo (não é reescrito). */
  base: string;
  branch: string;
  /** Do mais antigo para o mais novo. */
  commits: RebaseCommit[];
  hasMerges: boolean;
}

export interface RebaseState {
  inProgress: boolean;
  step: number;
  total: number;
  branch: string;
  /** Arquivos em conflito no passo atual. */
  conflicted: string[];
}

export interface RebaseResult {
  status: 'done' | 'stopped' | 'aborted';
  message: string;
  /** Referência com o estado anterior ao rebase. */
  backup?: string;
  state: RebaseState;
}

export type BumpChoice = 'auto' | 'major' | 'minor' | 'patch';

export interface ReleaseCommit {
  hash: string;
  short: string;
  type: string;
  scope: string;
  title: string;
  breaking: boolean;
  breakingNote: string | null;
  pr: string | null;
  ticket: string | null;
  author: string;
}

export interface ReleaseSection {
  id: string;
  title: string;
  items: ReleaseCommit[];
}

/** Próxima versão e changelog calculados a partir das tags vX.Y.Z e dos Conventional Commits desde a última. */
export interface ReleaseInfo {
  branch: string;
  /** Última tag vX.Y.Z (null se ainda não há). */
  previous: string | null;
  /** Próxima versão sugerida (sem o "v"). */
  version: string;
  bump: 'initial' | 'major' | 'minor' | 'patch';
  hasTags: boolean;
  /** A tag da próxima versão já existe (não dá para criá-la de novo). */
  tagExists: boolean;
  /** Sem tags: a versão veio do package.json da raiz. */
  initialFromPackage: boolean;
  commitCount: number;
  sections: ReleaseSection[];
  /** Changelog em Markdown (só as seções). */
  markdown: string;
}

/** Resultado da verificação de atualização (consulta às releases públicas do GitHub). */
export interface UpdateInfo {
  status: 'up-to-date' | 'available' | 'unavailable';
  /** Versão em uso. */
  current: string;
  /** Última versão publicada (sem o "v"). */
  latest?: string;
  /** Página da release. */
  url?: string;
  /** Pacote sugerido para este sistema (instalador, ZIP portátil, DMG ou AppImage) e seu nome. */
  downloadUrl?: string;
  assetName?: string;
  /** Notas da release (Markdown). */
  notes?: string;
  publishedAt?: string;
  /** Motivo, quando `unavailable`. */
  message?: string;
  /** `SHA256SUMS.txt` da release (necessário para instalar sem sair do app). */
  sumsUrl?: string;
  /** O que "Atualizar agora" faz aqui: `installer` (Windows), `portable` (ZIP no Windows), `appimage` (Linux) ou `manual` (só abre o download). */
  install?: 'installer' | 'appimage' | 'portable' | 'manual';
}

/** Um commit na lista "o que chega / o que sai" do painel de sincronização. */
export interface SyncCommit {
  /** Hash curto. */
  hash: string;
  subject: string;
  author: string;
  /** Segundos desde 1970. */
  date: number;
}

/** Commits que o upstream tem e a branch não (`incoming`) e o contrário (`outgoing`), os mais recentes primeiro, até `SYNC_COMMITS_LIMIT`. */
export interface SyncCommits {
  incoming: SyncCommit[];
  outgoing: SyncCommit[];
}

/** Pedido de clone: de onde, em que pasta e (opcional) com que nome de pasta e branch. */
export interface CloneInput {
  url: string;
  /** Pasta-mãe (já existente): o repositório é criado dentro dela. */
  parentDir: string;
  /** Nome da pasta do repositório; vazio = o nome que vem da URL. */
  name?: string;
  /** Branch a baixar; vazio = a padrão do remoto. */
  branch?: string;
}

/** Pedido de repositório novo (`git init`). */
export interface InitInput {
  /** Pasta escolhida (já existente). */
  parentDir: string;
  /** Se informado, cria esta subpasta dentro da escolhida; vazio = inicia na própria pasta escolhida. */
  name?: string;
  /** Branch inicial (padrão: main). */
  branch?: string;
  /** Modelo de `.gitignore` (`none`, `node`, `java`, ...). */
  gitignore?: string;
}

export interface InitResult {
  path: string;
  /** `written` = criou o .gitignore; `exists` = a pasta já tinha um e ele foi mantido; `none` = não pedido. */
  gitignore: 'written' | 'exists' | 'none';
}

/** Situação de um submódulo: `outdated` = o commit em que ele está difere do que o repositório registra (típico depois de um pull). */
export type SubmoduleState = 'ok' | 'uninitialized' | 'outdated' | 'conflict';

export interface SubmoduleInfo {
  /** Nome no `.gitmodules`. */
  name: string;
  path: string;
  url: string;
  branch?: string;
  state: SubmoduleState;
  /** Commit em que o submódulo está agora. */
  sha: string;
  /** Saída do `git describe` (ex.: `v1.2-3-gabc123`), quando existe. */
  describe?: string;
  /** Tem alterações locais não commitadas. */
  dirty: boolean;
}

/** O que o repositório usa, para a visão Ferramentas decidir o que mostrar e o que recolher (barato: arquivos, nada de rede). */
export interface ToolsUsage {
  /** Algum `.gitattributes` tem `filter=lfs`. */
  lfs: boolean;
  /** Existe `.gitmodules`. */
  submodules: boolean;
  /** Quantos submódulos não estão em dia (não inicializados, desatualizados ou em conflito). */
  submodulesPending: number;
  /** Quantos stashes há. */
  stash: number;
}

/** Um arquivo controlado pelo Git LFS: `pointer` = só o ponteiro (conteúdo ainda não baixado), `downloaded` = conteúdo na pasta, `missing` = não está na pasta. */
export interface LfsFile {
  path: string;
  state: 'pointer' | 'downloaded' | 'missing';
  /** Tamanho do conteúdo real (do ponteiro) ou do arquivo baixado, em bytes. */
  size?: number;
  oid?: string;
}

export interface LfsInfo {
  /** Algum .gitattributes do repositório tem `filter=lfs`. */
  enabled: boolean;
  /** O comando `git lfs` existe neste computador (necessário para baixar). */
  installed: boolean;
  version?: string;
  /** Padrões do .gitattributes com o filtro (ex.: `*.psd`). */
  patterns: string[];
  files: LfsFile[];
  /** Quantos arquivos o LFS controla (pode ser maior que `files.length`). */
  total: number;
  /** Quantos dos listados ainda são só o ponteiro. */
  pointers: number;
  /** Há mais arquivos LFS do que os listados. */
  truncated: boolean;
}

export type SigningFormat = 'openpgp' | 'ssh' | 'x509';

/** Como os commits do repositório são assinados (configuração do git). */
export interface SigningInfo {
  /** `commit.gpgsign` está ligado: o git assina todo commit sozinho. */
  enabled: boolean;
  format: SigningFormat;
  /** `user.signingkey` (id da chave GPG, ou caminho/conteúdo da chave SSH), se configurada. */
  key: string | null;
}

/** As chaves do `git config` que as Configurações do app editam (lista fixa; veja `git-config.ts`). */
export type GitConfigKey = 'user.name' | 'user.email' | 'user.signingkey' | 'gpg.format' | 'commit.gpgsign' | 'pull.rebase' | 'init.defaultBranch' | 'core.autocrlf' | 'rerere.enabled' | 'rerere.autoupdate' | 'merge.conflictStyle' | 'core.editor';
export type GitConfigScope = 'global' | 'local';
/** Uma chave nos dois escopos e o valor efetivo (o que o Git usa naquele repositório); `null` = não definida. */
export interface GitConfigEntry {
  key: GitConfigKey;
  global: string | null;
  local: string | null;
  value: string | null;
}

/** Onde a busca v2 procura. */
export type SearchScope =
  /** Arquivos rastreados e os novos ainda não ignorados (o padrão). */
  | 'worktree'
  /** Só os versionados. */
  | 'tracked'
  /** Só os arquivos alterados (modificados, no stage ou novos). */
  | 'changed'
  /** O conteúdo do que está no stage (índice). */
  | 'staged'
  /** O conteúdo de um branch, tag ou commit (`SearchQuery.revision`). */
  | 'revision';

/** Pedido da busca v2 (núcleo `searchRepository`). */
export interface SearchQuery {
  pattern: string;
  /** O texto é uma expressão regular (PCRE2 quando o Git suporta, senão a estendida); senão, é procurado como está. */
  regex?: boolean;
  caseSensitive?: boolean;
  wholeWord?: boolean;
  /** A expressão pode atravessar linhas (`
`): os arquivos candidatos saem do `git grep` e o núcleo varre o conteúdo. Liga sozinho no texto com quebra de linha. */
  multiline?: boolean;
  scope?: SearchScope;
  /** Branch, tag ou commit, quando `scope` é `revision`. */
  revision?: string;
  /** Máscaras de arquivo separadas por vírgula ou espaço; `!` exclui: `*.ts, *.vue, !*.test.ts, !dist/`. Sem barra, vale em qualquer pasta. */
  include?: string;
  /** Só dentro desta pasta (caminho relativo à raiz, com `/`); as máscaras valem dentro dela. Vazio = o repositório todo. */
  folder?: string;
  /** Inclui os arquivos ignorados pelo `.gitignore` (padrão: não). */
  includeIgnored?: boolean;
  /** Inclui os arquivos novos ainda não versionados (padrão: sim, no escopo `worktree`). */
  includeUntracked?: boolean;
  /** Entra nos submódulos (`--recurse-submodules`, padrão: não). */
  includeSubmodules?: boolean;
  /** Linhas de contexto antes e depois de cada ocorrência (0 a 5). */
  contextBefore?: number;
  contextAfter?: number;
  /** Ocorrências por página (padrão 1000, no máximo 5000) e quantas pular. */
  limit?: number;
  offset?: number;
  /** Tempo máximo da busca em milissegundos (padrão 60 000). */
  timeoutMs?: number;
}

export interface SearchContextLine {
  line: number;
  text: string;
}

/** Uma linha com ocorrências (várias na mesma linha viram uma só entrada). */
export interface SearchHit {
  /** Caminho relativo à raiz do repositório, com `/`. */
  file: string;
  /** 1 = primeira linha (a primeira linha da ocorrência, na busca de várias linhas). */
  line: number;
  /** Última linha da ocorrência, quando ela atravessa linhas. */
  endLine?: number;
  /** A linha, cortada em torno da ocorrência quando é longa. */
  text: string;
  /** Há mais texto antes / depois do trecho mostrado (aparece como reticências). */
  clippedStart?: boolean;
  clippedEnd?: boolean;
  /** Trechos `[início, fim)` achados, em colunas do `text` mostrado (UTF-16), de cada ocorrência da linha. */
  ranges: Array<[number, number]>;
  before: SearchContextLine[];
  after: SearchContextLine[];
}

export interface SearchBatchEvent {
  id: string;
  /** Só na busca em vários repositórios: o dono das ocorrências. */
  repoId?: string;
  hits: SearchHit[];
}

/** Ajustes da busca em vários repositórios (os padrões servem para quase todo uso). */
export interface MultiSearchOptions {
  /** Repositórios rodando ao mesmo tempo (padrão: metade dos núcleos, entre 1 e 4). */
  concurrency?: number;
  /** Ocorrências por repositório (padrão 1000). */
  perRepoLimit?: number;
  /** Ocorrências no total (padrão 5000): passou disso, o que ainda roda é parado e o que não começou não roda. */
  globalLimit?: number;
}

/** O que o worker aceitou de uma busca em vários repositórios. */
export interface MultiSearchStarted {
  /** Os repositórios do catálogo que vão rodar, na ordem pedida, com o id do evento de cada um. */
  repos: Array<{ repoId: string; id: string }>;
  /** Ids que não estão no catálogo do app: recusados. */
  rejected: string[];
}

export interface SearchSkipped {
  file: string;
  /** `binary`: casa, mas é binário; `large`: acima do limite de tamanho (só na busca de várias linhas). */
  reason: 'binary' | 'large';
}

/** O resumo de uma busca: o que foi olhado, o que foi deixado de fora e se foi cortada (nunca em silêncio). */
export interface SearchDone {
  id: string;
  ok: boolean;
  /** Quando `ok` é false: por que a busca não rodou (expressão inválida, revisão que não existe...). */
  message?: string;
  /** Só na busca em vários repositórios: o dono do resultado. */
  repoId?: string;
  /**
   * Categoria do motivo, na busca em vários repositórios: `unavailable` (a pasta sumiu ou o disco não está), `noGit` (Git ausente), `noRevision` (o repositório
   * não tem a revisão pedida: não é erro) e `globalLimit` (o limite global foi atingido antes de ele rodar).
   */
  reason?: 'unavailable' | 'noGit' | 'noRevision' | 'globalLimit';
  /** Dialeto da expressão usado de fato (o destaque e a substituição usam o mesmo). */
  dialect: 'fixed' | 'pcre' | 'extended' | 'javascript';
  /** Ocorrências (linhas) devolvidas nesta página e em quantos arquivos. */
  hits: number;
  files: number;
  /** Arquivos olhados (estimativa pelo índice do Git; vazio quando não dá para saber). */
  filesLooked?: number;
  skipped: SearchSkipped[];
  cancelled: boolean;
  /** Havia mais ocorrências do que as devolvidas. */
  truncated: boolean;
  truncatedReason?: 'limit' | 'time';
  /** `offset` para pedir a próxima página, quando `truncated` por limite. */
  nextOffset?: number;
  /** A busca usou o índice de busca (fase 10): o resultado é o mesmo, só mais rápido. `candidates` = arquivos que o Git precisou conferir. */
  accelerated?: { candidates: number; builtAt: number; updatedAt: number };
  ms: number;
}

/** Como o índice de busca de um repositório é usado: `auto` propõe quando vale a pena, `always` mantém sempre, `never` nunca usa nem atualiza. */
export type SearchIndexMode = 'auto' | 'always' | 'never';
/** `none` = sem índice; `building` = construindo ou atualizando; `paused` = pausado (continua de onde parou); `ready` = pronto; `error` = parou (ver `message`). */
export type SearchIndexState = 'none' | 'building' | 'paused' | 'ready' | 'error';
/** Por que o app propõe acelerar as buscas: muitos arquivos, muito texto ou buscas lentas. */
export type SearchIndexReason = 'files' | 'size' | 'slow';

/** O estado do índice de busca de um repositório (fase 10 da #233). */
export interface SearchIndexInfo {
  repoPath: string;
  mode: SearchIndexMode;
  /** O repositório tem escolha própria de modo ou de limite (senão segue o padrão geral). */
  ownMode: boolean;
  ownLimit: boolean;
  state: SearchIndexState;
  /** Arquivos que o índice conhece / arquivos que ele sempre manda conferir (binário, grande demais, atalho). */
  files: number;
  alwaysChecked: number;
  /** Tamanho no disco e o limite configurado (bytes). */
  bytes: number;
  limitBytes: number;
  /** Quando o índice ficou completo pela primeira vez e quando foi atualizado pela última vez (ms desde 1970). */
  builtAt?: number;
  updatedAt?: number;
  /** Andamento enquanto constrói ou atualiza. */
  progress?: { done: number; total: number };
  /** Mensagem de erro ou aviso (já traduzida). */
  message?: string;
  /** A regra de ativação pede o índice (modo `auto`, ainda sem índice): a interface propõe "Acelerar as buscas neste repositório". */
  suggest?: SearchIndexReason;
  /** O que a regra mediu: arquivos do repositório, texto dele (bytes), mediana das últimas buscas (ms) e quantas entram nela. */
  measured: { files?: number; textBytes?: number; medianMs?: number; samples: number };
}

/** O padrão geral do índice de busca e a regra que propõe criá-lo. */
export interface SearchIndexDefaults {
  mode: SearchIndexMode;
  limitMB: number;
  rule: { files: number; textBytes: number; slowMs: number };
}

export type SearchIndexAction = 'build' | 'pause' | 'resume' | 'cancel' | 'rebuild' | 'delete' | 'dismiss';

/** Fim de linha de um texto: só LF, só CRLF, misto (inclui CR solto) ou nenhum. */
export type Eol = 'lf' | 'crlf' | 'mixed' | 'none';

/** Um arquivo do working tree lido para a janela de pesquisa (que o edita no mesmo lugar). */
export interface WorkingFileInfo {
  exists: boolean;
  /** Tem byte 0 (e não é UTF-16): não é texto. */
  binary: boolean;
  /** Acima do limite de edição (2 MB): só leitura, e o texto não vem. */
  tooLarge: boolean;
  /** O texto como está no disco (com os fins de linha originais). Vazio se `binary`, `tooLarge` ou `!exists`. */
  text: string;
  encoding: FileEncoding;
  detectedEncoding: FileEncoding;
  /** O arquivo não sobrevive a uma ida e volta nesta codificação: editar e gravar o corromperia. */
  invalid: boolean;
  eol: Eol;
  size: number;
  mtimeMs: number;
  /** SHA-1 dos bytes do disco: a impressão que a gravação confere antes de sobrescrever. */
  hash: string;
}

/** A impressão do arquivo no disco: o que a janela compara para saber se ele mudou por fora. */
export interface WorkingFileStamp {
  size: number;
  mtimeMs: number;
  hash: string;
}

export interface SaveOptions {
  encoding?: EncodingChoice;
  /** O hash lido com o arquivo; `null` = o arquivo não existia (criar). Se o disco não bate com ele, nada é gravado (`changed`). */
  expectHash: string | null;
  /** Grava mesmo que o arquivo tenha mudado por fora (a pessoa escolheu sobrescrever). */
  force?: boolean;
  /** Id do lote de uma substituição em vários arquivos: antes de gravar, guarda uma cópia do que estava no disco (na pasta de dados, por lote). */
  backup?: string;
}

export type SaveResult =
  | { ok: true; stamp: WorkingFileStamp; /** o que estava no disco foi copiado para o lote `backup` antes de gravar */ backedUp?: boolean }
  /** `changed`: mudou por fora desde a leitura; `unencodable`: um caractere não existe na codificação; `failed`: erro do sistema de arquivos. */
  | { ok: false; reason: 'changed' | 'unencodable' | 'failed'; message: string; char?: string; stamp?: WorkingFileStamp };

/** O resultado de devolver um arquivo à cópia de segurança de uma substituição: só volta se o disco ainda é o que a substituição gravou. */
export type RestoreResult =
  | { ok: true; stamp: WorkingFileStamp }
  | { ok: false; reason: 'changed' | 'missing' | 'failed'; message: string };

/** Quantos commits de cada lado o painel de sincronização lista. O resto vira "e mais N" (o total vem do adiante/atrás). */
export const SYNC_COMMITS_LIMIT = 20;

/** Como atualizar a branch com o remoto: só avançar (fast-forward), mesclar ou reaplicar os commits locais (rebase). */
export type UpdateMethod = 'ff' | 'merge' | 'rebase';

/** Andamento de uma operação com o remoto (fetch, pull, push), lido da saída `--progress` do git. `percent` é null quando o git não informa número. */
export interface GitProgressEvent {
  repoPath: string;
  op: 'fetch' | 'pull' | 'push' | 'clone';
  /** Etapa do git em inglês, já normalizada: "Receiving objects", "Resolving deltas"… */
  phase: string;
  percent: number | null;
}

/** Quem pediu o comando: `user` (um botão, comando ou atalho) ou `background` (o app por conta própria: status, busca automática, índice de busca...). */
export type GitOrigin = 'user' | 'background';

/** Um comando git executado pelo app (alimenta a aba "Log"). Sem segredos: o texto já passou por `redactSecrets`. */
export interface GitCommandEvent {
  id: number;
  /** Quem pediu. Sem informação (quem executa não disse), vale `background`. */
  origin: GitOrigin;
  /** Caminho do repositório em que rodou, como o app o recebeu. */
  repoPath: string;
  /** Ex.: `git status --porcelain=v2 -z`. */
  command: string;
  /** Só consulta (status, log, diff...); `false` = pode alterar o repositório. */
  readOnly: boolean;
  /** Quando começou (ms desde 1970). */
  startedAt: number;
  durationMs: number;
  /** Código de saída (-1 = o git nem chegou a iniciar). */
  code: number;
  /** Saída do git (stderr + stdout), cortada; só vem em comandos que alteram ou que falharam. */
  output?: string;
}

/** Progresso do download da atualização (`total` = 0 quando o servidor não informa o tamanho). */
export interface UpdateProgress {
  done: number;
  total: number;
  /** `download` (padrão) → `prepare`: pacote já conferido, extraindo os arquivos (ZIP portátil); sem percentual. */
  stage?: 'download' | 'prepare';
}

/** Código do erro das chamadas que precisam do Git quando ele não está disponível (o app inteiro fica bloqueado até instalá-lo). */
export const GIT_UNAVAILABLE = 'GIT_UNAVAILABLE';

/** `ok`: Git encontrado e aceito · `missing`: não está instalado · `outdated`: abaixo da versão mínima suportada. */
export type GitAvailabilityStatus = 'ok' | 'missing' | 'outdated';

/** Como a instalação automática é feita neste sistema (`manual`: o app só orienta e abre a página oficial). */
export type GitInstallMethod = 'windows-installer' | 'homebrew' | 'command-line-tools' | 'source-build' | 'manual';

/** Situação do Git neste computador. */
export interface GitAvailability {
  status: GitAvailabilityStatus;
  /** Executável encontrado (`git` quando vem do PATH ou o caminho absoluto). */
  path?: string;
  /** Versão encontrada, por exemplo `2.47.1`. */
  version?: string;
  /** Versão mínima exigida, quando há. */
  minVersion?: string;
  /** O executável em uso foi escolhido pela pessoa (Configurações > Git). */
  custom?: boolean;
  /** Como o app instalaria o Git aqui. */
  method: GitInstallMethod;
  /** Dá para instalar sem sair do app (`method` != `manual`). */
  canInstall: boolean;
}

/** Etapas da instalação do Git (a interface mostra uma mensagem para cada uma). */
export type GitInstallStep = 'finding' | 'downloading' | 'verifying' | 'dependencies' | 'building' | 'installing' | 'validating' | 'done';

/** Andamento da instalação: `total` = 0 (ou ausente) quando não há percentual (etapa indeterminada). */
export interface GitInstallProgress {
  step: GitInstallStep;
  done?: number;
  total?: number;
  /** Versão que está sendo instalada, quando já se sabe. */
  version?: string;
  /** Linha curta do que está acontecendo (por exemplo a última linha do `make`). */
  detail?: string;
  method?: GitInstallMethod;
}

/** CHANGELOG.md que acompanha o app (Markdown gerado pelo pipeline de release) e a versão em uso. */
export interface ChangelogData {
  markdown: string;
  /** Versão do app em execução (para destacar "em uso" na lista). */
  version: string;
}

/** Resultado do download verificado: o arquivo conferido com o SHA-256 da release, pronto para instalar. */
export interface UpdateDownload {
  version: string;
  assetName: string;
  sha256: string;
}

export type ProviderKind = 'github' | 'gitlab';
export type ChangeRequestState = 'open' | 'merged' | 'closed';

/** Pull request (GitHub) ou merge request (GitLab). */
export interface ChangeRequest {
  number: number;
  title: string;
  author: string;
  state: ChangeRequestState;
  draft: boolean;
  sourceBranch: string;
  targetBranch: string;
  /** Commit mais recente da branch de origem (para consultar o CI). */
  sha: string;
  url: string;
  createdAt: string;
  updatedAt: string;
  /** Quem foi chamado para revisar e ainda não revisou (a listagem do provedor já traz; sem ninguém, o campo não vem). */
  requested?: string[];
}

/** As revisões de um PR/MR da lista e o conflito com a base, consultados um a um em segundo plano (#416). */
export interface ChangeRequestReview {
  reviewers: PrReviewer[];
  review: 'approved' | 'changes' | 'none';
  /** `null`: o provedor ainda está calculando. */
  conflict: boolean | null;
}

/** Um PR/MR aberto na caixa de pull requests (#417): o da lista, com o CI, as revisões e o conflito já consultados. */
export interface InboxItem extends ChangeRequest {
  ci: CiState;
  reviewers: PrReviewer[];
  review: 'approved' | 'changes' | 'none';
  /** `null`: o provedor ainda está calculando (ou não disse). */
  conflict: boolean | null;
}

/** Os PRs/MRs abertos de um repositório para a caixa (#417). `off`: sem integração (nenhum pedido saiu); `error`: o provedor falhou. */
export type InboxRepoResult =
  | { state: 'off'; reason: 'noRemote' | 'unknownHost' | 'noToken'; host?: string }
  | { state: 'error'; code: string; message: string; host: string; retryAt?: number }
  | { state: 'ok'; kind: ProviderKind; host: string; projectPath: string; webUrl: string; login?: string; items: InboxItem[] };

export type CiState = 'success' | 'failure' | 'pending' | 'none';

export interface CiCheck {
  name: string;
  state: CiState;
  url?: string;
  /** Quanto o check levou (ou está levando), quando o provedor diz. */
  durationMs?: number;
}

export interface CiStatus {
  state: CiState;
  checks: CiCheck[];
}

/** O que abrir quando a pessoa clica numa notificação (#313): o repositório e, nele, o selo de PR/CI. */
export interface NotifyAction {
  repoId: string;
  target: 'prBadge';
}

/** O que um revisor disse do PR/MR: aprovou, pediu mudanças, só comentou ou ainda não revisou. */
export type ReviewState = 'approved' | 'changes' | 'commented' | 'pending';

export interface PrReviewer {
  login: string;
  state: ReviewState;
}

/** O PR/MR do branch atual, com o que decide o próximo passo (#312). */
export interface BranchPr {
  number: number;
  title: string;
  author: string;
  url: string;
  state: ChangeRequestState;
  draft: boolean;
  targetBranch: string;
  sha: string;
  reviewers: PrReviewer[];
  /** O resumo das revisões: mudanças pedidas pesa mais que aprovado. */
  review: 'approved' | 'changes' | 'none';
  /** Conflito com a base. `null`: o provedor ainda está calculando. */
  conflict: boolean | null;
  /** Conversas de revisão ainda não resolvidas. `null`: o provedor não disse. */
  unresolved: number | null;
}

/** PR/MR e CI de um branch, para o selo do cabeçalho. */
export interface BranchStatus {
  kind: ProviderKind;
  branch: string;
  /** O branch existe no remoto. Sem isso não há PR nem CI para buscar. */
  published: boolean;
  pr: BranchPr | null;
  ci: CiStatus;
  /** O commit em que a CI foi consultada (o do PR, ou o publicado do branch). Vazio: nenhum. Os avisos usam ele para avisar uma vez por execução (#313). */
  ciSha?: string;
  /** Quando a consulta terminou (ms desde 1970). */
  checkedAt: number;
}

/** Por que a consulta falhou: cada caso tem o seu texto na tela, nunca um erro genérico. */
export type BranchStatusCode = 'offline' | 'auth' | 'forbidden' | 'notFound' | 'rateLimited' | 'other';

/**
 * Resultado de `branchStatus`. `off`: não há integração (sem remoto, host desconhecido, sem token ou HEAD desanexado) e nenhum pedido foi feito.
 * `error.retryAt`: o provedor pediu para esperar até essa hora (ms desde 1970).
 */
export type BranchStatusResult =
  | { state: 'off'; reason: 'noRemote' | 'unknownHost' | 'noToken' | 'detached' }
  | { state: 'ok'; status: BranchStatus }
  | { state: 'error'; code: BranchStatusCode; message: string; retryAt?: number };

/** O que o app sabe sobre o remoto do repositório (provedor, conta e branches). */
export interface HostingInfo {
  supported: boolean;
  /** Por que não é suportado (sem remoto, provedor desconhecido…). */
  reason?: string;
  kind?: ProviderKind;
  host?: string;
  projectPath?: string;
  webUrl?: string;
  /** O host não é github.com nem parece GitLab: a pessoa precisa dizer qual é o provedor. */
  needsKind: boolean;
  /** Há token guardado para este host (o token nunca volta para a interface). */
  hasToken: boolean;
  /** A conta do token (para "Meus" e "Para eu revisar"). Sem resposta do provedor, não vem. */
  login?: string;
  /** O token fica criptografado pelo sistema (DPAPI/Keychain/libsecret). `false` = só na memória, até fechar o app. */
  secureStorage: boolean;
  remote?: string;
  currentBranch: string;
  defaultBranch: string;
  branches: string[];
}

// ---- Contas de GitHub e GitLab (Configurações › Contas e integrações, #420). O token nunca aparece aqui.
/** O que se guarda de uma conta, fora o token (que fica cifrado à parte). */
export interface AccountMeta {
  kind?: ProviderKind;
  /** `http` só quando a pessoa digitou `http://` (servidor interno sem HTTPS). */
  scheme?: 'http' | 'https';
  login?: string;
  /** Quando o token vence (ISO), se o provedor disser. `null` = o provedor disse que não vence. */
  expiresAt?: string | null;
  /** Os escopos do token, quando o provedor os mostra. */
  scopes?: string[];
  /** A versão do servidor de uma instância própria (GitLab 17.2, GitHub Enterprise 3.12). */
  version?: string;
  /** Último teste (ms desde 1970) e o resultado: sem `error` = deu certo. */
  checkedAt?: number;
  error?: AccountErrorCode;
}

export type AccountErrorCode = 'auth' | 'forbidden' | 'offline' | 'rateLimited' | 'other';

/** Uma linha da lista de contas, como vai para a tela. */
export interface HostingAccount extends AccountMeta {
  host: string;
  /** O token está cifrado pelo sistema (`false` = só na memória, até fechar o app). */
  secure: boolean;
}

/** O resultado de "Testar": a conta como ficou e, se falhou, a mensagem pronta. */
export interface AccountCheck {
  account: HostingAccount;
  ok: boolean;
  message?: string;
}

/** Rede da empresa (#420): proxy e certificados, aplicados ao Git e às chamadas aos provedores. */
export type ProxyMode = 'system' | 'manual' | 'none';

export interface NetworkSettings {
  /** `system`: o que o sistema diz (inclusive PAC); `manual`: o endereço abaixo; `none`: sempre direto, ignorando o sistema. */
  proxy: ProxyMode;
  /** O proxy manual, já normalizado (`http://proxy.empresa.com.br:8080`). */
  proxyUrl: string;
  /** Endereços que não passam pelo proxy manual, separados por vírgula (`localhost, *.empresa.com.br`). */
  bypass: string;
  /** Confiar nos certificados instalados no sistema (as autoridades internas da empresa) nas conexões HTTPS. */
  systemCerts: boolean;
}

/** O que a tela mostra junto da escolha: a escolha e o proxy que o sistema indica agora (`null` = direto). */
export interface NetworkState {
  settings: NetworkSettings;
  systemProxy: string | null;
  platform: string;
}

export interface ConnectAccountInput {
  /** O que a pessoa digitou: `github.com`, `gitlab.empresa.com.br`, `https://ghe.empresa.com.br/` ou `http://10.0.0.5:8080`. */
  server: string;
  kind: ProviderKind;
  token: string;
}

export interface ChangeRequestSuggestion {
  title: string;
  /** Descrição em Markdown montada dos Conventional Commits. */
  body: string;
  head: string;
  base: string;
  commits: Array<{ short: string; subject: string }>;
  /** A branch de origem já existe no remoto. */
  headPublished: boolean;
}

export interface CreateChangeRequestInput {
  title: string;
  body: string;
  base: string;
  head: string;
  draft?: boolean;
  /** Envia a branch (push -u) antes de criar. */
  push?: boolean;
}

export interface CreatedChangeRequest {
  url: string;
  number: number;
  pushed: boolean;
}

export type SecretFindingKind = 'secret' | 'sensitive-file' | 'large-file';

export interface SecretFinding {
  kind: SecretFindingKind;
  file: string;
  /** Linha (1-based) no arquivo novo; ausente para arquivos inteiros. */
  line?: number;
  /** Nome da regra (ex.: "Chave de acesso AWS"). */
  rule: string;
  /** Trecho mascarado: nunca contém o segredo completo. */
  preview: string;
}

export interface SecretScanResult {
  mode: SecretsMode;
  findings: SecretFinding[];
}

export interface CommitResult {
  commitHash: string;
  /** stdout/stderr do git e dos hooks locais. */
  output: string;
}

export interface CommitInfo {
  hash: string;
  shortHash: string;
  parents: string[];
  refs: string[];
  author: string;
  /** E-mail do autor (dá a cor estável do avatar na lista do Grafo). */
  authorEmail?: string;
  /** Só quando o repositório tem remotos: o commit ainda NÃO é alcançável de nenhum deles (não foi publicado). Sem remotos, fica de fora (não há o que comparar). */
  local?: boolean;
  /** epoch em segundos */
  date: number;
  subject: string;
}

/** Conteúdo das duas versões de um arquivo para o diff lado a lado. */
export interface FileSides {
  /** Versão base (HEAD ou índice, conforme o modo). Vazio se o arquivo é novo. */
  oldText: string;
  /** Versão alterada (working tree ou índice, conforme o modo). Vazio se foi removido. */
  newText: string;
  binary: boolean;
  tooLarge: boolean;
  isNew: boolean;
  isDeleted: boolean;
  /** Caminho é um diretório (não rastreado) — não há diff de linhas. */
  isDirectory: boolean;
  /** Codificação com que as duas versões foram lidas (e com que as gravações do diff regravam o arquivo). */
  encoding: FileEncoding;
  /** O que a detecção automática concluiu. */
  detectedEncoding: FileEncoding;
  /** Há bytes que não existem em `encoding`: o texto tem "�" e gravar o arquivo o corromperia. */
  invalid: boolean;
}

export type DiscardScope = 'worktree' | 'all';

/** Uma linha do `git status --porcelain`: X = índice, Y = working tree (espaço = sem mudança, `?` = não rastreado). */
export interface FileEntry {
  path: string;
  x: string;
  y: string;
  /** Caminho anterior, em renomeações/cópias. */
  origPath?: string;
}

/**
 * Quais versões comparar:
 *  - `head`   : último commit x working tree (padrão: tudo que mudou localmente)
 *  - `index`  : índice x working tree (o que ainda não está em stage)
 *  - `staged` : último commit x índice (o que vai no commit)
 */
export type DiffMode = 'head' | 'index' | 'staged';

export interface GitNexusApi extends GitNexusIPC {
  getGitStatus(repoPath: string): Promise<{
    branch: string;
    staged: string[];
    unstaged: string[];
    untracked: string[];
    entries: FileEntry[];
  }>;
  validateCommitMessage(
    input: ConventionalCommitInput,
    policy?: CommitPolicy,
    locale?: 'pt-BR' | 'en',
  ): { isValid: boolean; errors: string[] };
  /** Idioma das mensagens de erro/aviso geradas pelo núcleo (a interface avisa ao trocar de idioma). */
  setLocale(locale: string): Promise<void>;
  /** `sign`: `true` assina (`-S`), `false` não assina mesmo com `commit.gpgsign` ligado, ausente segue a configuração do git. */
  executeCommit(
    repoPath: string,
    input: ConventionalCommitInput,
    policy?: CommitPolicy,
    sign?: boolean,
  ): Promise<CommitResult>;

  /** Dados para emendar o último commit (mensagem atual, se já foi enviado, se é merge). */
  getAmendInfo(repoPath: string): Promise<AmendInfo>;
  /** Emenda o último commit com o stage atual e a mensagem validada (`git commit --amend`). */
  executeAmend(repoPath: string, input: ConventionalCommitInput, localPolicy?: CommitPolicy, sign?: boolean): Promise<CommitResult>;

  /** Aplica UM commit na branch atual (cherry-pick). Para por conflitos sem lançar erro (`conflicted`). */
  cherryPickCommit(repoPath: string, hash: string): Promise<BranchActionResult>;
  /** Aplica VÁRIOS commits na branch atual, na ordem dada, numa sequência só (continuar aplica os que faltam; abortar desfaz todos). */
  cherryPickCommits(repoPath: string, hashes: string[]): Promise<BranchActionResult>;
  /** Cria um commit que desfaz o commit dado (revert), sem reescrever o histórico. */
  revertCommit(repoPath: string, hash: string): Promise<BranchActionResult>;
  /**
   * Envio forçado SEGURO (`--force-with-lease`), para depois de reescrever o histórico (rebase, amend). Recusa se o remoto recebeu commits que
   * esta cópia não viu; nunca na branch principal ou de release; nunca sem upstream.
   */
  pushWithLease(repoPath: string): Promise<BranchActionResult>;
  /** Operação parada no meio (cherry-pick, revert ou merge) ou `null`. */
  getInProgress(repoPath: string): Promise<InProgressKind | null>;
  /** Continua a operação parada, depois de resolver os conflitos. */
  continueOperation(repoPath: string): Promise<BranchActionResult>;
  /** Abandona a operação parada e volta ao estado de antes. */
  abortOperation(repoPath: string): Promise<BranchActionResult>;

  /** Tags locais, da mais nova para a mais antiga. */
  listTags(repoPath: string): Promise<TagInfo[]>;
  /** Tags do remoto (rede): `ok: false` se não foi possível consultar. */
  listRemoteTags(repoPath: string): Promise<RemoteTags>;
  /** Cria uma tag (anotada se tiver mensagem). */
  createTag(repoPath: string, input: CreateTagInput): Promise<BranchActionResult>;
  /** Apaga a tag local; com `remote`, apaga no remoto. */
  deleteTag(repoPath: string, name: string, remote?: boolean): Promise<BranchActionResult>;
  /** Envia uma tag (ou todas, sem nome) ao remoto, sem forçar. */
  pushTag(repoPath: string, name?: string): Promise<BranchActionResult>;

  /** Abre o diálogo nativo de seleção de pastas. */
  pickDirectories(): Promise<string[]>;
  removeRepository(id: string): Promise<void>;
  touchRepository(id: string): Promise<void>;
  stageFiles(repoPath: string, files: string[]): Promise<void>;
  unstageFiles(repoPath: string, files: string[]): Promise<void>;
  /** `'head'` = diff de tudo que mudou localmente (último commit x disco). */
  getFileDiff(repoPath: string, file: string, staged: boolean | 'head', encoding?: EncodingChoice): Promise<string>;
  getHistory(repoPath: string, limit?: number, skip?: number, filter?: HistoryFilter): Promise<CommitInfo[]>;
  /** Quantos commits o filtro mostra e quantos o repositório tem ao todo (o "N de M" do Grafo). */
  getHistoryCount(repoPath: string, filter?: HistoryFilter): Promise<{ count: number; total: number }>;
  /** Escreve o commit-graph do Git em repositório grande (`total` commits) que ainda não o tem, uma vez por sessão (#290): a 1ª página do Grafo fica rápida. */
  ensureCommitGraph(repoPath: string, total: number): Promise<CommitGraphResult>;
  /** Os autores do repositório, mais ativos primeiro (no máximo 200), para o autocompletar do filtro de autor. */
  getAuthors(repoPath: string): Promise<Array<{ name: string; email: string; count: number }>>;

  // Diff lado a lado e descarte de alterações
  /** `mode` booleano é aceito por compatibilidade: false = `index`, true = `staged`. */
  getFileSides(repoPath: string, file: string, mode: DiffMode | boolean, encoding?: EncodingChoice): Promise<FileSides>;
  /** Codificação do arquivo (a detectada ou a pedida), para o rodapé; também no diff unificado. */
  getFileEncoding(repoPath: string, file: string, mode: DiffMode | boolean, encoding?: EncodingChoice): Promise<FileEncodingInfo>;
  /**
   * Regrava o arquivo do working tree (descarte por linha/bloco). Não faz `git add`. Grava na codificação do arquivo
   * (`encoding` ou a detectada, com o BOM); se um caractere não existir nela, recusa sem alterar o arquivo.
   */
  writeWorkingFile(repoPath: string, file: string, content: string, encoding?: EncodingChoice): Promise<void>;
  /** Lê o arquivo do working tree para edição: texto na codificação detectada, fim de linha e a impressão do disco (tamanho, data, hash). */
  readWorkingFile(repoPath: string, file: string, encoding?: EncodingChoice): Promise<WorkingFileInfo>;
  /** A impressão do arquivo no disco agora (`null` se não existe): a janela pergunta "mudou por fora?" sem reler o texto. */
  stampWorkingFile(repoPath: string, file: string): Promise<WorkingFileStamp | null>;
  /**
   * Grava o arquivo de forma atômica (temporário + rename), na codificação dele, mantendo o modo; recusa (e não grava) se um caractere não existe
   * na codificação ou se o arquivo mudou por fora desde a leitura (`expectHash`), a menos que `force`.
   */
  saveWorkingFile(repoPath: string, file: string, content: string, opts: SaveOptions): Promise<SaveResult>;
  /**
   * Desfaz a gravação de uma substituição: devolve o arquivo à cópia de segurança do lote `backupId`, mas só se o disco ainda tem o hash que a substituição gravou
   * (`expectHash`); se a pessoa mexeu no arquivo depois, nada é sobrescrito (`changed`).
   */
  restoreWorkingFile(repoPath: string, backupId: string, file: string, expectHash: string): Promise<RestoreResult>;
  /** Grava o conteúdo como versão do arquivo no ÍNDICE (stage por linha/trecho), sem alterar o disco. Mesma regra de codificação. */
  writeIndexContent(repoPath: string, file: string, content: string, encoding?: EncodingChoice): Promise<void>;
  /**
   * Descarta alterações do arquivo por completo. `worktree` = só as não staged; `all` = staged + working tree.
   * Antes de apagar, guarda uma cópia do arquivo (retornada em `backup`) para permitir desfazer.
   */
  discardFile(repoPath: string, file: string, scope: DiscardScope): Promise<{ backup: string | null }>;
  restoreBackup(repoPath: string, file: string, backup: string): Promise<void>;
  addToGitignore(repoPath: string, pattern: string): Promise<void>;

  // Política do time (.gitnexus.json) e proteção contra vazamento de segredos
  getRepoPolicy(repoPath: string): Promise<RepoPolicyInfo>;
  /** Grava/atualiza `.gitnexus.json` na raiz do repositório (para o time versionar). */
  saveRepoConfig(repoPath: string, config: RepoConfig): Promise<void>;
  /** Examina o que está em stage (linhas adicionadas, nomes e tamanhos de arquivo). */
  scanStagedSecrets(repoPath: string): Promise<SecretScanResult>;

  // Histórico de operações (reflog) com desfazer
  getOperations(repoPath: string, limit?: number): Promise<GitOperation[]>;
  /** Volta ao estado anterior à operação `id` (e às mais novas). */
  undoOperation(repoPath: string, id: string): Promise<UndoResult>;

  // Versão e changelog (mesmo núcleo do pipeline de release)
  getReleaseInfo(repoPath: string, bump?: BumpChoice): Promise<ReleaseInfo>;
  /** Cria a tag anotada vX.Y.Z no HEAD (local). */
  createReleaseTag(repoPath: string, version: string, notes?: string): Promise<{ tag: string }>;
  /** Insere a versão no topo do CHANGELOG.md. */
  writeChangelog(repoPath: string, version: string, markdown: string): Promise<{ path: string }>;

  // Rebase interativo visual
  getRebasePlan(repoPath: string, base: string): Promise<RebasePlan>;
  getRebaseState(repoPath: string): Promise<RebaseState>;
  startRebase(repoPath: string, base: string, items: RebaseItem[]): Promise<RebaseResult>;
  continueRebase(repoPath: string): Promise<RebaseResult>;
  skipRebase(repoPath: string): Promise<RebaseResult>;
  abortRebase(repoPath: string): Promise<RebaseResult>;

  // Painel de repositórios: resumo, fetch e pull (somente fast-forward)
  getRepoSummary(repoPath: string): Promise<RepoSummary>;
  /** `silent`: busca em segundo plano ou em lote, que nunca pede credenciais (falha logo). Sem ele, o app pergunta usuário/senha quando o git pede. */
  fetchRepo(repoPath: string, silent?: boolean): Promise<SyncResult>;
  pullRepo(repoPath: string, silent?: boolean): Promise<SyncResult>;

  // Branches: listar, trocar, criar, excluir, merge, rebase e pull
  listBranches(repoPath: string): Promise<BranchList>;
  /** Adiante/atrás da branch atual em relação à base do remoto; null se não se aplica (é a própria base, HEAD desanexado, sem remoto). */
  compareWithBase(repoPath: string): Promise<BaseComparison | null>;
  checkoutBranch(repoPath: string, ref: string, kind: 'local' | 'remote'): Promise<BranchActionResult>;
  checkoutRevision(repoPath: string, rev: string): Promise<BranchActionResult>;
  createBranch(repoPath: string, input: CreateBranchInput): Promise<BranchActionResult>;
  deleteBranch(repoPath: string, name: string, force?: boolean): Promise<BranchActionResult>;
  /** `git branch -m <de> <para>` numa branch local (#411). */
  renameBranch(repoPath: string, from: string, to: string): Promise<BranchActionResult>;
  mergeBranch(repoPath: string, ref: string): Promise<BranchActionResult>;
  rebaseOntoBranch(repoPath: string, ref: string): Promise<BranchActionResult>;
  pullBranch(repoPath: string, remoteRef: string, mode: PullMode): Promise<BranchActionResult>;
  /** Os commits que chegam e os que saem em relação ao upstream (sem upstream: os que ainda não existem em nenhum remoto). */
  getSyncCommits(repoPath: string): Promise<SyncCommits>;
  /** Envia a branch atual (push simples, NUNCA forçado); sem upstream, publica criando o upstream no remoto padrão. */
  pushRepo(repoPath: string): Promise<BranchActionResult>;
  /** Busca no remoto e atualiza a branch atual, guardando e devolvendo as alterações locais (autostash). */
  updateRepo(repoPath: string, method: UpdateMethod): Promise<BranchActionResult>;

  // Busca no histórico, histórico de arquivo, detalhe de commit e blame
  searchHistory(repoPath: string, query: HistorySearch, limit?: number): Promise<CommitInfo[]>;
  getFileHistory(repoPath: string, file: string, limit?: number): Promise<CommitInfo[]>;
  listTrackedFiles(repoPath: string): Promise<string[]>;
  getCommitDetail(repoPath: string, hash: string): Promise<CommitDetail>;
  /** Branches e tags que contêm o commit (sob demanda). */
  getCommitRefs(repoPath: string, hash: string): Promise<CommitRefs>;
  /** Compara duas revisões (#295): commits a mais e a menos, arquivos e contagem. Revisão inválida volta como `ok: false`, sem lançar. */
  compareRevisions(repoPath: string, base: string, target: string, mode?: CompareMode): Promise<CompareResult>;
  /** O diff de um arquivo da comparação (pelos hashes que `compareRevisions` devolveu). */
  getCompareFileDiff(repoPath: string, baseHash: string, targetHash: string, mode: CompareMode, file: string, oldPath?: string): Promise<string>;
  getCommitFileDiff(repoPath: string, hash: string, file: string): Promise<string>;
  /** Autoria linha a linha (`rev` opcional; padrão: arquivo no disco). */
  getBlame(repoPath: string, file: string, rev?: string): Promise<BlameLine[]>;

  // Stash / shelf com nome e restauração parcial
  listStashes(repoPath: string): Promise<StashEntry[]>;
  createStash(repoPath: string, input: CreateStashInput): Promise<StashEntry>;
  getStashFiles(repoPath: string, ref: string): Promise<StashFile[]>;
  getStashFileDiff(repoPath: string, ref: string, file: string): Promise<string>;
  /** `drop` = pop: remove o stash se aplicar sem conflitos. */
  applyStash(repoPath: string, ref: string, drop?: boolean): Promise<StashApplyResult>;
  /** Traz só alguns arquivos do stash; recusa se tiverem alterações locais, salvo `overwrite`. */
  restoreStashFiles(repoPath: string, ref: string, files: string[], overwrite?: boolean): Promise<void>;
  /** Apaga e guarda o conteúdo para desfazer pelo histórico de operações (#301). */
  dropStash(repoPath: string, ref: string): Promise<void>;
  renameStash(repoPath: string, ref: string, message: string): Promise<void>;
  getStashSummary(repoPath: string, ref: string): Promise<StashSummary>;
  previewStashApply(repoPath: string, ref: string): Promise<StashApplyPreview>;
  /** `git stash branch`: cria a branch no commit do stash, aplica e apaga o stash. */
  stashToBranch(repoPath: string, ref: string, branch: string): Promise<void>;
  findDroppedStashes(repoPath: string): Promise<DroppedStashes>;
  recoverStash(repoPath: string, hash: string): Promise<StashEntry>;

  // Commits fixup e autosquash guiado (#300)
  getFixupCandidates(repoPath: string, all?: boolean): Promise<FixupCandidates>;
  executeFixupCommit(repoPath: string, req: FixupRequest, localPolicy?: CommitPolicy): Promise<{ commitHash: string; output: string }>;
  getAutosquashPlan(repoPath: string): Promise<AutosquashPlan>;
  runAutosquash(repoPath: string, confirmPublished?: boolean): Promise<RebaseResult>;

  // GitHub / GitLab (inclusive instâncias próprias): PRs/MRs, status de CI e criação a partir dos commits
  hostingInfo(repoPath: string): Promise<HostingInfo>;
  /** Valida o token no provedor e o guarda criptografado (`kind` só é necessário para hosts não reconhecidos). */
  hostingSaveToken(repoPath: string, token: string, kind?: ProviderKind): Promise<{ login: string }>;
  hostingRemoveToken(repoPath: string): Promise<void>;
  /** Os servidores com conta conectada no app (só os nomes, nunca o token). */
  hostingHosts(): Promise<string[]>;
  /** As contas conectadas, com o que se sabe de cada uma (conta, validade, último teste), nunca o token (#420). */
  hostingAccounts(): Promise<HostingAccount[]>;
  /** "Conectar conta" das Configurações: valida o token no servidor e só então o guarda. Não precisa de repositório. */
  hostingConnect(input: ConnectAccountInput): Promise<HostingAccount>;
  /** "Testar": confere o token guardado no servidor. A falha volta como resultado, com a mensagem. */
  hostingTestAccount(host: string): Promise<AccountCheck>;
  /** Apaga o token e o que se sabia da conta. */
  hostingDisconnect(host: string): Promise<void>;
  /** A rede da empresa como está e o proxy que o sistema indica agora (#420). */
  networkSettings(): Promise<NetworkState>;
  /** Grava e aplica: as próximas chamadas aos provedores e os próximos comandos do Git já usam a rede nova. */
  setNetworkSettings(settings: NetworkSettings): Promise<NetworkState>;
  listChangeRequests(repoPath: string, state: ChangeRequestState): Promise<ChangeRequest[]>;
  getCiStatus(repoPath: string, sha: string): Promise<CiStatus>;
  getChangeRequestReview(repoPath: string, number: number): Promise<ChangeRequestReview>;
  /** Os PRs/MRs abertos do repositório, com CI, revisões e conflito, para a caixa de pull requests (#417). */
  prInbox(repoPath: string): Promise<InboxRepoResult>;
  /** PR/MR e CI de um branch (padrão: o atual). Sem integração não faz pedido nenhum; os erros voltam como resultado, não como exceção. */
  branchStatus(repoPath: string, branch?: string): Promise<BranchStatusResult>;
  /** `head`: a branch de origem (padrão: a atual), por exemplo o alvo de uma comparação. */
  suggestChangeRequest(repoPath: string, base: string, head?: string): Promise<ChangeRequestSuggestion>;
  createChangeRequest(repoPath: string, input: CreateChangeRequestInput): Promise<CreatedChangeRequest>;
  /** Abre no navegador uma página do mesmo host do remoto (PR, MR, pipeline). */
  hostingOpen(repoPath: string, url: string): Promise<void>;

  // Git do computador: o app inteiro depende dele (veja entrypoints/git-install.ts)
  /** Situação atual do Git (detectada na abertura). Sem Git, as demais chamadas recusam com o erro `GIT_UNAVAILABLE`. */
  getGitAvailability(): Promise<GitAvailability>;
  /** Procura o Git de novo (por exemplo depois de a pessoa instalá-lo por fora). */
  recheckGit(): Promise<GitAvailability>;
  /** Escolhe o executável do Git numa janela do sistema (`null` = a pessoa cancelou). */
  pickGitExecutable(): Promise<GitAvailability | null>;
  /** Volta a usar o Git detectado. */
  clearGitExecutable(): Promise<GitAvailability>;
  /** Baixa a última versão do site oficial, confere a integridade e instala por usuário; acompanhe por `onGitInstallProgress`. */
  installGit(): Promise<GitAvailability>;
  /** Cancela a instalação, se ainda for seguro (antes de a instalação propriamente dita começar). */
  cancelGitInstall(): Promise<void>;
  /** Abre a página oficial de download do Git no navegador (endereço fixo, sem parâmetro). */
  openGitDownloadPage(): Promise<void>;
  /** Acompanha as etapas da instalação do Git; devolve a função que cancela a assinatura. */
  onGitInstallProgress(cb: (p: GitInstallProgress) => void): () => void;

  // Atualização: consulta a última release e abre o download no navegador
  /** Procura no canal da edição em uso (#479): a beta, só betas; a estável, só estáveis. */
  checkForUpdate(): Promise<UpdateInfo>;
  /** Abre uma página/arquivo da release no navegador (só endereços do GitHub do projeto). */
  openExternal(url: string): Promise<void>;
  /** Baixa o pacote da última release e confere o SHA-256 contra o `SHA256SUMS.txt` da mesma release. Só vale se `install` != manual. */
  downloadUpdate(): Promise<UpdateDownload>;
  /** Instala o pacote baixado e reinicia o app (Windows: instalador silencioso; Linux: troca o AppImage). */
  installUpdate(): Promise<void>;
  /** Acompanha o progresso do download; devolve a função que cancela a assinatura. */
  onUpdateProgress(cb: (p: UpdateProgress) => void): () => void;
  /** Lê o CHANGELOG.md empacotado com o app (vazio se o arquivo não existir). */
  getChangelog(): Promise<ChangelogData>;
  /** Recebe cada comando git que o app executa (aba "Log"); devolve a função que cancela a assinatura. */
  onGitCommand(cb: (events: GitCommandEvent[]) => void): () => void;
  /** Recebe o andamento (porcentagem) das buscas, atualizações e envios; devolve a função que cancela a assinatura. */
  onGitProgress(cb: (e: GitProgressEvent) => void): () => void;
  /** Lote de ocorrências de uma busca em andamento (`startSearch`). */
  onSearchBatch(cb: (e: SearchBatchEvent) => void): () => void;
  /** Fim de uma busca (concluída, cortada, cancelada ou com erro). */
  onSearchDone(cb: (e: SearchDone) => void): () => void;
  onBatchItem(cb: (e: BatchItemEvent) => void): () => void;
  onBatchDone(cb: (e: BatchDoneEvent) => void): () => void;
  /** O andamento de uma limpeza de branches (`cleanBranches`). */
  onBranchCleanup(cb: (e: BranchCleanupEvent) => void): () => void;
  /** O andamento de uma limpeza em grupo (`cleanGroupBranches`). */
  onGroupCleanup(cb: (e: GroupCleanupEvent) => void): () => void;
  /** Lotes e fim de uma busca na história (`startHistorySearch`). */
  onHistoryBatch(cb: (e: HistoryBatchEvent) => void): () => void;
  onHistoryDone(cb: (e: HistoryDone) => void): () => void;
  /** O índice de busca de um repositório mudou de estado ou andou (construção, atualização, pausa, erro). */
  onSearchIndex(cb: (e: SearchIndexInfo) => void): () => void;
  /** O git/ssh precisa de usuário, senha, token ou frase-senha: a interface mostra o diálogo e responde com `askpassAnswer`. */
  onAskpassRequest(cb: (r: AskpassRequest) => void): () => void;
  /** A pessoa clicou numa notificação que tinha `action` (#313). */
  onNotificationClick(cb: (a: NotifyAction) => void): () => void;

  // Integração com o sistema (processo principal)
  copyText(text: string): Promise<void>;
  /** Abre um terminal na pasta do repositório (Windows Terminal/PowerShell, Terminal do macOS, emulador do Linux). Devolve o programa usado. */
  openInTerminal(repoPath: string, choice?: ExternalToolChoice): Promise<{ app: string }>;
  /** Abre a pasta do repositório no editor (VS Code ou VSCodium, se instalado). Devolve o programa usado. */
  openInEditor(repoPath: string, choice?: ExternalToolChoice): Promise<{ app: string }>;
  /** Editores, terminais e mescladores encontrados neste computador (Configurações > Ferramentas externas). */
  listExternalTools(): Promise<{ editors: { id: string; name: string }[]; terminals: { id: string; name: string }[]; mergers: { id: string; name: string }[] }>;
  /** Abre um arquivo em conflito no mesclador externo, numa cópia. Devolve o programa e o número da cópia (`readMergeTool`). */
  openMergeTool(repoPath: string, filePath: string, choice?: ExternalToolChoice): Promise<{ app: string; id: string }>;
  /** Abre a ferramenta escolhida na pasta de dados do app (o mesclador, com um conflito de exemplo), para conferir se funciona. Um comando próprio pede a permissão da pessoa na primeira vez. */
  testExternalTool(kind: 'editor' | 'terminal' | 'merge', choice: ExternalToolChoice): Promise<{ app: string }>;
  /**
   * Mostra uma notificação do sistema (clicar nela traz a janela do app para a frente). Devolve se o sistema a mostrou.
   * `action`: o que abrir no clique (o repositório e o selo de PR/CI, #313); o clique chega pela interface em `onNotificationClick`.
   */
  notify(input: { title: string; body: string; action?: NotifyAction }): Promise<boolean>;
  /** Avisos ainda não vistos (#313): o número no ícone do app (macOS e Linux) ou um ponto sobre o ícone na barra de tarefas (Windows). 0 apaga. */
  setAttention(input: { count: number; label: string }): Promise<boolean>;
  /** Tarefas da interface para o progresso no ícone do app (barra de tarefas, Dock), sempre por inteiro. `failed`: uma acabou de falhar. Devolve se o sistema mostra. */
  setTaskbarProgress(input: { enabled: boolean; tasks: { id: string; percent: number | null }[]; failed: boolean }): Promise<boolean>;
  /** Zoom da interface: aumenta, diminui ou volta a 100 %. Devolve o fator novo (1 = 100 %). Também por Ctrl/⌘ + = / - / 0. */
  setZoom(action: 'in' | 'out' | 'reset' | number): Promise<number>;
  /** O zoom de agora (1 = 100 %). */
  getZoom(): Promise<number>;
  /** Liga ou desliga as ferramentas de desenvolvedor (#483): com elas desligadas, o atalho e `openDevTools` não fazem nada. */
  setDevTools(on: boolean): Promise<boolean>;
  /** Abre o Inspecionar (DevTools) da janela, numa janela à parte. Devolve false com a opção desligada. */
  openDevTools(): Promise<boolean>;
  /** Cores da faixa de abas para o overlay dos botões da janela (Windows e Linux); a interface as informa a cada troca de tema. Devolve false onde não há overlay. */
  setTitleBar(colors: { color: string; symbolColor: string }): Promise<boolean>;
  /** Material da janela (Mica no Windows 11, vibrancy no macOS) na faixa de abas. Devolve se ficou ligado e, sem suporte, o motivo. */
  setWindowMaterial(input: { pref: 'auto' | 'off'; theme: 'dark' | 'light' | 'system' }): Promise<{ active: boolean; kind: 'mica' | 'vibrancy' | null; blocked: 'platform' | 'old' | 'frame' | 'transparency' | null }>;
  /** Moldura da janela: `overlay` (Windows/Linux, botões nativos sobre as abas), `inset` (macOS, semáforo à esquerda) ou `native` (moldura do sistema). */
  readonly titleBar: 'overlay' | 'inset' | 'native';
  /** Edição em uso (#479): a beta é outro app, instalado ao lado da estável, com pasta e dados próprios. */
  readonly edition: 'stable' | 'beta';
  /** Registra no log do app (`gitnexus-app.log`) um erro inesperado da interface. Devolve o caminho do arquivo. */
  logRendererError(message: string, stack?: string): Promise<{ logFile: string }>;
  showItemInFolder(repoPath: string, file: string): Promise<void>;
  openPath(repoPath: string, file: string): Promise<string>;
  /** Abre a pasta de dados do app ou a dos logs no gerenciador de arquivos; devolve a mensagem de erro (vazia se abriu). */
  openAppFolder(which: 'data' | 'logs'): Promise<string>;
}
