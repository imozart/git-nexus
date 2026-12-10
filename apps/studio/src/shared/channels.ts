import type { AskpassRequest, BatchDoneEvent, BatchItemEvent, BranchCleanupEvent, GroupCleanupEvent, GitCommandEvent, GitNexusApi, GitProgressEvent, HistoryBatchEvent, HistoryDone, SearchBatchEvent, SearchDone, SearchIndexInfo } from '@git-nexus/git-core/pure';

/** Métodos executados no UtilityProcess (trabalho pesado de Git / disco). */
export const WORKER_METHODS = [
  'scanDirectories',
  'getKnownRepositories',
  'addRepositoryPath',
  'getHealth',
  'getHealthOverview',
  'listCleanableBranches',
  'predictConflicts',
  'stopPredictConflicts',
  'cleanBranches',
  'stopCleanBranches',
  'listBranchCleanups',
  'undoBranchCleanup',
  'planGroupCleanup',
  'cleanGroupBranches',
  'stopGroupCleanup',
  'listGroupCleanups',
  'undoGroupCleanup',
  'analyzeHealth',
  'findBigFiles',
  'setHealthOption',
  'optimizeRepo',
  'stopHealth',
  'planBatch',
  'startBatch',
  'stopBatch',
  'getRepoFamilies',
  'getRepoGroups',
  'changeRepoGroups',
  'exportRepoGroups',
  'planRepoGroupsImport',
  'importRepoGroups',
  'getSigningInfo',
  'getGitConfig',
  'setGitConfig',
  'getLfsInfo',
  'getToolsUsage',
  'pullLfs',
  'getSubmodules',
  'initSubmodules',
  'updateSubmodules',
  'askpassAnswer',
  'startSearch',
  'startMultiSearch',
  'cancelSearch',
  'getSearchIndex',
  'getSearchIndexDefaults',
  'setSearchIndexDefaults',
  'listSearchIndexes',
  'deleteAllSearchIndexes',
  'testSigning',
  'configureSearchIndex',
  'controlSearchIndex',
  'cloneRepository',
  'initRepository',
  'removeRepository',
  'touchRepository',
  'getGitStatus',
  'stageFiles',
  'unstageFiles',
  'getFileDiff',
  'getHistory',
  'getHistoryCount',
  'ensureCommitGraph',
  'getAuthors',
  'getFileSides',
  'getFileEncoding',
  'writeWorkingFile',
  'readWorkingFile',
  'stampWorkingFile',
  'saveWorkingFile',
  'restoreWorkingFile',
  'writeIndexContent',
  'discardFile',
  'restoreBackup',
  'addToGitignore',
  'setLocale',
  'executeCommit',
  'getAmendInfo',
  'listTags',
  'listRemoteTags',
  'createTag',
  'deleteTag',
  'pushTag',
  'cherryPickCommit',
  'cherryPickCommits',
  'pushWithLease',
  'revertCommit',
  'getInProgress',
  'continueOperation',
  'abortOperation',
  'executeAmend',
  'getReleaseInfo',
  'createReleaseTag',
  'writeChangelog',
  'getRebasePlan',
  'getRebaseState',
  'startRebase',
  'continueRebase',
  'skipRebase',
  'abortRebase',
  'getRepoSummary',
  'fetchRepo',
  'pullRepo',
  'searchHistory',
  'startHistorySearch',
  'getFileAtRevision',
  'getFileHistory',
  'listTrackedFiles',
  'getCommitDetail',
  'getCommitRefs',
  'compareRevisions',
  'getCompareFileDiff',
  'getCommitFileDiff',
  'getBlame',
  'listStashes',
  'createStash',
  'getStashFiles',
  'getStashFileDiff',
  'applyStash',
  'restoreStashFiles',
  'dropStash',
  'renameStash',
  'getOperations',
  'undoOperation',
  'getRepoPolicy',
  'saveRepoConfig',
  'scanStagedSecrets',
  'getMergeConflicts',
  'resolveConflictFile',
  'getResolvedConflictFiles',
  'reopenConflict',
  'resolveConflictSide',
  'prepareMergeTool',
  'readMergeTool',
  'closeMergeTool',
  'getConflictImage',
  'getConflictHistory',
  'getRerereState',
  'setRerereEnabled',
  'forgetRerere',
  'recordRerere',
  'getRerereOverview',
  'forgetRerereEntries',
  'reapplyRerere',
  'pruneRerere',
  'setRerereAutoupdate',
  'getLockfilePlan',
  'regenerateLockfile',
  'acceptLockfile',
  'getStashSummary',
  'previewStashApply',
  'stashToBranch',
  'findDroppedStashes',
  'recoverStash',
  'getFixupCandidates',
  'executeFixupCommit',
  'getAutosquashPlan',
  'runAutosquash',
  'listWorktrees',
  'checkWorktreePath',
  'addWorktree',
  'previewWorktreeRemoval',
  'removeWorktree',
  'setWorktreeLock',
  'moveWorktree',
  'previewWorktreePrune',
  'pruneWorktrees',
  'getBisectState',
  'startBisect',
  'markBisect',
  'undoBisect',
  'resetBisect',
  'startBisectRun',
  'stopBisectRun',
  'listBranches',
  'compareWithBase',
  'getSyncCommits',
  'pushRepo',
  'updateRepo',
  'checkoutBranch',
  'checkoutRevision',
  'createBranch',
  'deleteBranch',
  'mergeBranch',
  'rebaseOntoBranch',
  'pullBranch',
] as const satisfies readonly (keyof GitNexusApi)[];
export type WorkerMethod = (typeof WORKER_METHODS)[number];

/** Métodos tratados pelo processo principal (APIs nativas do Electron). */
export const MAIN_METHODS = ['pickDirectories', 'copyText', 'openInTerminal', 'openInEditor', 'listExternalTools', 'testExternalTool', 'openMergeTool', 'notify', 'setAttention', 'setTaskbarProgress', 'setZoom', 'getZoom', 'setTitleBar', 'setWindowMaterial', 'logRendererError', 'showItemInFolder', 'openPath', 'openAppFolder', 'checkForUpdate', 'openExternal', 'downloadUpdate', 'installUpdate', 'getChangelog', 'hostingInfo', 'hostingSaveToken', 'hostingRemoveToken', 'listChangeRequests', 'getCiStatus', 'branchStatus', 'suggestChangeRequest', 'createChangeRequest', 'hostingOpen', 'getGitAvailability', 'recheckGit', 'pickGitExecutable', 'clearGitExecutable', 'installGit', 'cancelGitInstall', 'openGitDownloadPage'] as const satisfies readonly (keyof GitNexusApi)[];
export type MainMethod = (typeof MAIN_METHODS)[number];

export const channel = (m: string) => `gitnexus:${m}`;

export interface UtilityRequest {
  id: number;
  method: WorkerMethod;
  args: unknown[];
}

export type UtilityResponse = { id: number; ok: true; result: unknown } | { id: number; ok: false; error: string };

/** Mensagem espontânea do worker (sem pedido): lote de comandos git executados, para a aba "Log". */
export type UtilityEvent =
  | { event: 'gitCommands'; data: GitCommandEvent[] }
  | { event: 'gitProgress'; data: GitProgressEvent }
  /** Lote de ocorrências de uma busca em andamento e o fim dela (`startSearch`). */
  | { event: 'searchBatch'; data: SearchBatchEvent }
  | { event: 'searchDone'; data: SearchDone }
  /** Lotes de commits de uma busca na história em andamento e o fim dela (`startHistorySearch`). */
  | { event: 'historyBatch'; data: HistoryBatchEvent }
  | { event: 'historyDone'; data: HistoryDone }
  /** O índice de busca de um repositório mudou de estado ou andou (construção, atualização, pausa, erro). */
  | { event: 'searchIndex'; data: SearchIndexInfo }
  /** Ações em lote: o andamento de um repositório e o fim do lote. */
  | { event: 'batchItem'; data: BatchItemEvent }
  | { event: 'batchDone'; data: BatchDoneEvent }
  /** Limpar branches: o andamento, uma branch por vez. */
  | { event: 'branchCleanup'; data: BranchCleanupEvent }
  | { event: 'groupCleanup'; data: GroupCleanupEvent }
  /** O git/ssh pediu uma credencial: o processo principal repassa à interface, que mostra o diálogo. */
  | { event: 'askpass'; data: AskpassRequest }
  /** Exceção não tratada dentro do worker: o processo principal a registra no log do app. */
  | { event: 'appError'; data: { source: string; message: string; stack?: string } };

/** Prefixo usado para sinalizar rejeição de commit por hook (carrega a saída do hook). */
export const HOOK_REJECTED_PREFIX = 'GITNEXUS_COMMIT_REJECTED\n';
