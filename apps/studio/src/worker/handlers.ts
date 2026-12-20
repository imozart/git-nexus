// Handlers do processo utilitário (sem dependência do Electron: testáveis em Node puro).
import { withOrigins } from './origin';
import { createHash, randomUUID } from 'node:crypto';
import { access, mkdir, readdir, readFile, rename, writeFile } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';
import {
  CommitRejectedError,
  abortOperation,
  cloneRepository,
  getActiveAskpass,
  getSigningInfo,
  testSigning,
  getGitConfig,
  setGitConfig,
  getLfsInfo,
  getToolsUsage,
  pullLfs,
  getSubmodules,
  initSubmodules,
  updateSubmodules,
  initRepository,
  createTag,
  deleteTag,
  listRemoteTags,
  listTags,
  pushTag,
  pushWithLease,
  amendCommit,
  cherryPickCommit,
  cherryPickCommits,
  continueOperation,
  getInProgress,
  revertCommit,
  getAmendInfo,
  checkoutBranch,
  checkoutRevision,
  createBranch,
  deleteBranch,
  renameBranch,
  listBranches,
  mergeBranch,
  pullBranch,
  compareWithBase,
  getSyncCommits,
  pushRepo,
  updateRepo,
  rebaseOntoBranch,
  abortRebase,
  addToGitignore,
  applyStash,
  commit,
  continueRebase,
  createStash,
  dropStash,
  getStashSummary,
  previewStashApply,
  stashToBranch,
  findDroppedStashes,
  recoverStash,
  getFixupCandidates,
  commitFixup,
  getAutosquashPlan,
  runAutosquash,
  listWorktrees,
  checkWorktreePath,
  addWorktree,
  previewWorktreeRemoval,
  removeWorktree,
  setWorktreeLock,
  moveWorktree,
  previewWorktreePrune,
  pruneWorktrees,
  getBisectState,
  startBisect,
  markBisect,
  undoBisect,
  resetBisect,
  startBisectRun,
  stopBisectRun,
  buildFixupMessage,
  getBlame,
  getCommitDetail,
  getCommitRefs,
  compareRevisions,
  getCompareFileDiff,
  type CompareMode,
  getCommitFileDiff,
  getFileHistory,
  getStashFileDiff,
  getStashFiles,
  listStashes,
  listTrackedFiles,
  renameStash,
  restoreStashFiles,
  discardFile,
  fetchRepo,
  getFileSides,
  getFileEncoding,
  restoreBackup,
  writeIndexContent,
  writeWorkingFile,
  readWorkingFile,
  stampWorkingFile,
  saveWorkingFile,
  restoreWorkingFile,
  pruneBackups,
  getFileDiff,
  getGitStatus,
  getHistory,
  getHistoryCount,
  ensureCommitGraph,
  getAuthors,
  type HistoryFilter,
  getMergeConflicts,
  reopenConflict,
  resolveConflictSide,
  prepareMergeTool,
  readMergeTool,
  closeMergeTool,
  getConflictImage,
  getConflictHistory,
  getRerereState,
  setRerereEnabled,
  forgetRecordedResolution,
  recordResolutions,
  getRerereOverview,
  forgetRerereEntries,
  reapplyRerere,
  pruneRerere,
  setRerereAutoupdate,
  getLockfilePlan,
  regenerateLockfile,
  acceptLockfile,
  resolvedConflictFiles,
  getOperations,
  getRebasePlan,
  getRebaseState,
  getRepoSummary,
  isWslPath,
  pullRepo,
  resolveConflictFile,
  runGit,
  scanDirectories,
  scanStagedSecrets,
  searchHistory,
  skipRebase,
  stageFiles,
  startRebase,
  toRepositoryMeta,
  undoOperation,
  unstageFiles,
  type BumpChoice,
  type GitConfigKey,
  type GitConfigScope,
  type CommitPolicy,
  type FixupRequest,
  type CloneInput,
  type InitInput,
  type CreateBranchInput,
  type WorktreeAddInput,
  type BisectStartInput,
  type CreateStashInput,
  type PullMode,
  type UpdateMethod,
  type HistorySearch,
  type HistoryQuery,
  type HistoryBatchEvent,
  type HistoryDone,
  searchHistoryStream,
  getFileAtRevision,
  type CreateTagInput,
  type DiffMode,
  type SaveOptions,
  type DiscardScope,
  type EncodingChoice,
  type ConventionalCommitInput,
  type RebaseItem,
  type RepoConfig,
  type RepoPolicyInfo,
  type RepositoryMeta,
  type SearchBatchEvent,
  type SearchDone,
  type SearchQuery,
  type SecretScanResult,
  searchRepository,
  applyRepoGroupAction,
  dropFromRepoGroups,
  parseRepoGroups,
  checkBatchAction,
  commonGitDir,
  planBatch,
  runBatchOne,
  HealthStopped,
  formatBytes,
  getMessageLocale,
  type AskpassSession,
  type BatchAction,
  type HealthOption,
  type BatchDoneEvent,
  type BatchItemEvent,
  type BatchPlanItem,
  repoFamilies,
  buildGroupsFile,
  matchGroupsFile,
  parseGroupsFile,
  remoteKey,
  type RepoGroupAction,
  type GroupsImportPlan,
  type RepoGroups,
  tm,
  SearchIndexes,
  type IndexRule,
  type SearchIndexAction,
  type SearchIndexInfo,
  type SearchIndexMode,
  type MultiSearchOptions,
  type MultiSearchStarted,
  setMessageLocale,
  deleteBranches,
  listCleanableBranches,
  predictConflicts,
  parsePreviewRequest,
  type ConflictPreviewRequest,
  parseCleanupRecord,
  parseGroupCleanupRecord,
  groupCleanupReport,
  isRateLimited,
  remoteHost,
  restoreBranches,
  type GroupCleanupEvent,
  type GroupCleanupItem,
  type GroupCleanupRecord,
  type GroupCleanupRepo,
  type GroupCleanupRepoResult,
  type GroupCleanupRun,
  type GroupUndoResult,
  type BranchRestoreResult,
  type CleanupRecord,
  type BranchCleanupEvent,
  type CleanupOptions,
  type CleanupRunDone,
  type CleanupTarget,
} from '@git-nexus/git-core';
import {
  DEFAULT_POLICY,
  DEFAULT_SECRETS,
  REPO_CONFIG_FILE,
  formatCommitMessage,
  mergePolicy,
  parseRepoConfig,
  validateCommitMessage,
  validateFixupMessage,
} from '@git-nexus/governance-policy';
import { HOOK_REJECTED_PREFIX, type WorkerMethod } from '../shared/channels';
import { createReleaseTag, getReleaseInfo, writeChangelog } from './release';
import { createTeams } from './teams';
import { createBatchRunner } from './batch-runner';
import { createHealthStore } from './health-store';
import { createMultiSearcher, defaultConcurrency, MAX_REPOS, subId } from './multi-search';

/**
 * Lê o `.gitnexus.json` da raiz do repositório. Sem ele, vale a política do time do repositório (#409), se `teamPolicy` a achar;
 * sem nenhuma das duas, não há política do time.
 */
export async function readRepoPolicy(repoPath: string, teamPolicy?: (repoPath: string) => Promise<Pick<RepoPolicyInfo, 'commit' | 'secrets' | 'branches' | 'lockfiles' | 'team'> | null>): Promise<RepoPolicyInfo> {
  let text: string;
  try {
    text = await readFile(join(repoPath, REPO_CONFIG_FILE), 'utf8');
  } catch {
    const team = teamPolicy ? await teamPolicy(repoPath).catch(() => null) : null;
    if (team) return { found: true, ...team, errors: [], source: 'team' };
    return { found: false, commit: {}, secrets: { ...DEFAULT_SECRETS, ignorePaths: [] }, branches: { protected: [] }, lockfiles: { regenerate: true }, errors: [], source: null };
  }
  const p = parseRepoConfig(text.replace(/^﻿/, ''));
  return { found: true, commit: p.commit, secrets: p.secrets, branches: p.branches, lockfiles: p.lockfiles, errors: p.errors, source: 'repo' };
}

/** O pedido de worktree que veio da tela, só com os campos e tipos esperados. */
function worktreeInput(input: WorktreeAddInput): WorktreeAddInput {
  const mode = (['branch', 'new', 'detach', 'pr'] as const).find((m) => m === input?.mode) ?? 'branch';
  return {
    path: String(input?.path ?? ''),
    mode,
    ref: String(input?.ref ?? ''),
    ...(typeof input?.newBranch === 'string' ? { newBranch: input.newBranch } : {}),
    ...(input?.pr !== undefined ? { pr: Number(input.pr) } : {}),
  };
}

/** Evento espontâneo do worker que não é resposta a um pedido (lotes e fim de uma busca). */
export type HandlerEvent =
  | { event: 'searchBatch'; data: SearchBatchEvent }
  | { event: 'searchDone'; data: SearchDone }
  | { event: 'historyBatch'; data: HistoryBatchEvent }
  | { event: 'historyDone'; data: HistoryDone }
  | { event: 'searchIndex'; data: SearchIndexInfo }
  | { event: 'batchItem'; data: BatchItemEvent }
  | { event: 'batchDone'; data: BatchDoneEvent }
  | { event: 'branchCleanup'; data: BranchCleanupEvent }
  | { event: 'groupCleanup'; data: GroupCleanupEvent };

export function createHandlers(dataDir: string, emit: (e: HandlerEvent) => void = () => undefined, opts: { indexRule?: Partial<IndexRule>; rateWaitMs?: number } = {}): Record<WorkerMethod, (...args: any[]) => Promise<unknown>> {
  /** Buscas em andamento: `cancelSearch` e uma busca nova com o mesmo id encerram o processo do git de verdade. */
  const searches = new Map<string, AbortController>();
  /** Limpezas de branches em andamento (#297): `stopCleanBranches` para a que tem o id. */
  const cleanups = new Map<string, AbortController>();
  /** Previsão de conflito em andamento por repositório (#298): a nova cancela a anterior. */
  const previews = new Map<string, AbortController>();
  /** A pasta dos relatórios e registros de limpeza de um repositório: o nome dele e um pedaço do hash do caminho, para dois "api" não se misturarem. */
  const cleanupDir = (repoPath: string): string =>
    join(dataDir, 'branch-cleanup', `${basename(repoPath).replace(/[^\w.-]+/g, '_').slice(0, 60) || 'repo'}-${createHash('sha1').update(resolve(repoPath)).digest('hex').slice(0, 8)}`);
  /** Guarda, ao lado do relatório, o que foi apagado de fato: é o que o histórico de operações desfaz. Nada apagado: nada guardado. */
  async function saveCleanupRecord(repoPath: string, stamp: string, base: string, report: string, results: readonly { state: string; target: CleanupTarget }[]): Promise<boolean> {
    const deleted = results.filter((r) => r.state === 'deleted').map((r) => r.target);
    if (!deleted.length) return false;
    const record: CleanupRecord = { id: stamp, at: new Date().toISOString(), base, report, deleted, undone: {} };
    await mkdir(cleanupDir(repoPath), { recursive: true });
    await writeFile(join(cleanupDir(repoPath), `${stamp}.json`), JSON.stringify(record, null, 2), 'utf8');
    return true;
  }
  /** Desfaz uma parte (locais ou remotas) de uma limpeza guardada. Cada parte só uma vez. */
  async function undoRecord(repoPath: string, id: string, kind: 'local' | 'remote'): Promise<BranchRestoreResult[]> {
    if (!/^[\w-]+$/.test(id) || (kind !== 'local' && kind !== 'remote')) throw new Error(tm('cleanup.undo.gone'));
    const file = join(cleanupDir(repoPath), `${id}.json`);
    const record = parseCleanupRecord(await readFile(file, 'utf8').then(JSON.parse).catch(() => null));
    if (!record) throw new Error(tm('cleanup.undo.gone'));
    if (record.undone[kind]) throw new Error(tm('cleanup.undo.already'));
    const results = await restoreBranches(repoPath, record.deleted.filter((t) => t.kind === kind));
    record.undone[kind] = new Date().toISOString();
    await writeFile(file, JSON.stringify(record, null, 2), 'utf8');
    return results;
  }
  /** Limpezas de grupo em andamento (#309): `stopGroupCleanup` para a que tem o id. */
  const groupCleanups = new Map<string, AbortController>();
  /** A pasta dos relatórios de um grupo. */
  const groupDir = (group: string): string => join(dataDir, 'branch-cleanup', `grupo-${group.replace(/[^\w.-]+/g, '_').slice(0, 60) || 'grupo'}`);
  /** Quanto esperar quando o servidor pede (limite de pedidos). Os testes usam pouco. */
  const rateWaitMs = opts.rateWaitMs ?? 60_000;
  /** Buscas na história em andamento (fase 9 da #233): o mesmo id reiniciado ou `cancelSearch` encerram o `git log` de verdade. */
  const histories = new Map<string, AbortController>();
  /** Índices de busca persistentes (fase 10 da #233): um por repositório, na pasta de dados. As buscas os consultam; a construção corre em segundo plano neste worker. */
  const indexes = new SearchIndexes(join(dataDir, 'search-index'), (info) => emit({ event: 'searchIndex', data: info }), opts.indexRule);
  /** Buscas em vários repositórios (fase 8 da #233): o orquestrador cuida de concorrência, limites e cancelamento por repositório. */
  const multi = createMultiSearcher({
    run: (path, query, hooks) => searchRepository(path, query, { ...hooks, accelerator: indexes }),
    exists: (path) => access(path).then(() => true, () => false),
    emit,
  });
  const health = createHealthStore(dataDir);
  /** Lotes de analisar e otimizar (#310) em andamento: ao contrário dos outros, dá para parar quem já está rodando. */
  const healthBatches = new Map<string, { stopped: boolean; paths: Set<string> }>();
  async function runHealthBatch(path: string, action: Extract<BatchAction, { type: 'analyze' | 'optimize' }>, id: string): Promise<Pick<BatchItemEvent, 'state' | 'text' | 'commands'>> {
    const job = healthBatches.get(id);
    const p = await planBatch(path, action);
    if (job?.stopped) return { state: 'stopped' };
    if (!p.run) return { state: 'skipped', text: p.text, commands: [] };
    const size = (n: number): string => formatBytes(n, getMessageLocale());
    try {
      job?.paths.add(path);
      if (action.type === 'optimize') {
        const r = await health.optimize(path);
        const values = { before: size(r.before), after: size(r.after) };
        // com muitos arquivos pequenos o pacote pode ocupar um pouco mais: o ganho é de velocidade
        return { state: 'ok', text: r.after < r.before ? tm('batch.done.optimize', values) : tm('batch.done.joined', values), commands: p.commands };
      }
      const h = await health.analyze(path);
      const values = { size: size(h.gitBytes) };
      return { state: 'ok', text: h.reasons.length ? tm('batch.done.worth', values) : tm('batch.done.analyze', values), commands: [] };
    } catch (e) {
      if (e instanceof HealthStopped && !e.timeout) return { state: 'stopped', text: e.message, commands: p.commands };
      throw e;
    } finally {
      job?.paths.delete(path);
    }
  }
  /** Ações em lote (#308). */
  /** As credenciais digitadas num lote valem só para ele, e só na memória. */
  const batchSessions = new Map<string, AskpassSession>();
  const batches = createBatchRunner<BatchAction>({ run: (path, action, id) => (action.type === 'analyze' || action.type === 'optimize' ? runHealthBatch(path, action, id) : runBatchOne(path, action, batchSessions.get(id))), lockKey: async (path) => (await commonGitDir(path))?.dir ?? path, emit });
  const storeFile = join(dataDir, 'repositories.json');
  /** Cópias de segurança das substituições em vários arquivos: uma pasta por lote, na pasta de dados (o id vem da interface, então só aceita o formato esperado). */
  const replacedDir = (id: string): string => {
    if (!/^[A-Za-z0-9-]{8,64}$/.test(id)) throw new Error('id de cópia inválido');
    return join(dataDir, 'replaced', id);
  };
  let lastPrune = 0;
  const pruneReplacedOnce = (): void => {
    if (Date.now() - lastPrune < 3_600_000) return; // no máximo uma vez por hora
    lastPrune = Date.now();
    void pruneBackups(join(dataDir, 'replaced'), 30 * 24 * 3_600_000);
  };

  // Serializa gravações para não corromper o JSON com chamadas concorrentes.
  let queue: Promise<unknown> = Promise.resolve();
  function serial<T>(fn: () => Promise<T>): Promise<T> {
    const next = queue.then(fn, fn);
    queue = next.catch(() => undefined);
    return next;
  }

  async function loadRepos(): Promise<RepositoryMeta[]> {
    try {
      return JSON.parse(await readFile(storeFile, 'utf8')) as RepositoryMeta[];
    } catch {
      return [];
    }
  }

  async function saveRepos(repos: RepositoryMeta[]): Promise<void> {
    await mkdir(dataDir, { recursive: true });
    const tmp = storeFile + '.tmp';
    await writeFile(tmp, JSON.stringify(repos, null, 2), 'utf8');
    await rename(tmp, storeFile);
  }

  /** Grupos e favoritos: arquivo próprio, para um problema nele nunca atingir o catálogo. */
  const groupsFile = join(dataDir, 'repo-groups.json');
  async function loadGroups(): Promise<{ data: RepoGroups; newer: boolean }> {
    let text: string;
    try {
      text = await readFile(groupsFile, 'utf8');
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return parseRepoGroups(null);
      throw e; // sem poder ler, gravar por cima apagaria os grupos
    }
    try {
      return parseRepoGroups(JSON.parse(text));
    } catch {
      await rename(groupsFile, `${groupsFile}.bad`).catch(() => undefined); // estragado: guarda a cópia e recomeça
      return parseRepoGroups(null);
    }
  }
  async function saveGroups(d: RepoGroups): Promise<RepoGroups> {
    await mkdir(dataDir, { recursive: true });
    const tmp = groupsFile + '.tmp';
    await writeFile(tmp, JSON.stringify(d, null, 2), 'utf8');
    await rename(tmp, groupsFile);
    return d;
  }

  const upsert = (found: RepositoryMeta[]) =>
    serial(async () => {
      const known = new Map((await loadRepos()).map((r) => [r.id, r]));
      for (const r of found) known.set(r.id, { ...r, lastOpenedAt: known.get(r.id)?.lastOpenedAt ?? 0 });
      await saveRepos([...known.values()]);
    });

  const sorted = (repos: RepositoryMeta[]) =>
    [...repos].sort((a, b) => b.lastOpenedAt - a.lastOpenedAt || a.name.localeCompare(b.name));

  /** Valida que a pasta é um repositório, normaliza para a raiz e cataloga. */
  async function register(path: string): Promise<RepositoryMeta> {
    await runGit(path, ['rev-parse', '--git-dir']); // valida que é um repositório
    // Para caminhos locais normaliza para a raiz do repositório; em WSL (UNC) mantém o caminho informado.
    const { stdout } = await runGit(path, ['rev-parse', '--show-toplevel']);
    const meta = toRepositoryMeta(isWslPath(path) ? path : resolve(stdout.trim() || path));
    await upsert([meta]);
    return meta;
  }

  /** Os endereços dos remotos de um repositório, em forma de chave e com o `origin` primeiro. Sem acesso à pasta: nenhum. */
  async function remotesOf(path: string): Promise<string[]> {
    const r = await runGit(path, ['config', '--local', '--get-regexp', '^remote\\..*\\.url$'], { check: false }).catch(() => null);
    const list = (r?.stdout ?? '').split('\n').flatMap((l) => {
      const at = l.indexOf(' ');
      const key = at > 0 ? remoteKey(l.slice(at + 1)) : null;
      return key ? [{ key, first: l.slice(0, at) === 'remote.origin.url' }] : [];
    });
    return [...new Set(list.sort((a, b) => Number(b.first) - Number(a.first)).map((x) => x.key))];
  }
  /** Times (#409): os grupos, a política e as contas de cada time. */
  const teams = createTeams({ dataDir, loadRepos, remotesOf, personalGroups: async () => (await serial(loadGroups)).data });
  /** A política do repositório: o `.gitnexus.json` dele ou, sem ele, a do time a que o repositório pertence. */
  const policyOf = (repoPath: string): Promise<RepoPolicyInfo> => readRepoPolicy(repoPath, teams.policyFor);
  async function remotesOfAll(repos: readonly RepositoryMeta[]): Promise<Record<string, string[]>> {
    const out: Record<string, string[]> = {};
    let i = 0;
    await Promise.all(
      Array.from({ length: Math.min(6, repos.length) }, async () => {
        while (i < repos.length) {
          const r = repos[i++]!;
          out[r.id] = await remotesOf(r.path);
        }
      }),
    );
    return out;
  }

  /** Os repositórios do catálogo com estes ids, na ordem pedida. Um id que não está nele nunca roda. */
  async function fromCatalog(repoIds: unknown): Promise<RepositoryMeta[]> {
    const catalog = new Map((await loadRepos()).map((r) => [r.id, r]));
    return [...new Set((Array.isArray(repoIds) ? repoIds : []).map(String))].flatMap((i) => catalog.get(i) ?? []);
  }

  const methods = {
    scanDirectories: async (roots: string[]) => {
      const found = await scanDirectories(roots);
      await upsert(found);
      return found;
    },
    getKnownRepositories: async () => sorted(await loadRepos()),
    addRepositoryPath: register,
    getHealth: (repoPath: string) => health.get(String(repoPath)),
    getHealthOverview: async () => health.overview(await loadRepos()),
    analyzeHealth: (repoPath: string) => health.analyze(String(repoPath)),
    findBigFiles: (repoPath: string) => health.bigFiles(String(repoPath)),
    setHealthOption: (repoPath: string, option: HealthOption, on: boolean) => health.option(String(repoPath), option, on === true),
    optimizeRepo: (repoPath: string) => health.optimize(String(repoPath)),
    stopHealth: async (repoPath: string) => health.stop(String(repoPath)),
    planBatch: async (repoIds: string[], action: BatchAction): Promise<BatchPlanItem[]> => {
      await checkBatchAction(action);
      const repos = await fromCatalog(repoIds);
      const out: BatchPlanItem[] = [];
      let i = 0;
      const worker = async (): Promise<void> => {
        while (i < repos.length) {
          const at = i++;
          const p = await planBatch(repos[at]!.path, action).catch((e: unknown) => ({ run: false, text: e instanceof Error ? e.message : String(e), commands: [] }));
          out[at] = { repoId: repos[at]!.id, ...p };
        }
      };
      await Promise.all(Array.from({ length: defaultConcurrency() }, worker));
      if (action.type !== 'optimize') return out;
      // worktrees dividem o mesmo `.git`: compactar um já compacta todos
      const seen = new Map<string, string>();
      for (const [k, p] of out.entries()) {
        if (!p.run) continue;
        const r = repos[k]!;
        const key = (await commonGitDir(r.path).catch(() => null))?.dir ?? r.path;
        const name = seen.get(key);
        if (name === undefined) seen.set(key, r.name);
        else out[k] = { repoId: r.id, run: false, text: tm('batch.skip.sameRepo', { name }), commands: [] };
      }
      return out;
    },
    startBatch: async (repoIds: string[], action: BatchAction, id: string) => {
      await checkBatchAction(action);
      const repos = await fromCatalog(repoIds);
      const key = String(id);
      const session = batchSessions.has(key) ? undefined : getActiveAskpass()?.session();
      if (session) batchSessions.set(key, session);
      const isHealth = action.type === 'analyze' || action.type === 'optimize';
      if (isHealth && !healthBatches.has(key)) healthBatches.set(key, { stopped: false, paths: new Set() });
      void batches
        // compactar já usa o processador todo: um por vez
        .start(repos, action, key, action.type === 'optimize' ? 1 : action.type === 'analyze' ? 2 : undefined)
        .catch(() => undefined)
        .finally(() => {
          if (isHealth) healthBatches.delete(key);
          if (!session) return;
          session.close();
          batchSessions.delete(key);
        });
    },
    predictConflicts: async (repoPath: string, raw: ConflictPreviewRequest) => {
      const req = parsePreviewRequest(raw);
      if (!req) return { state: 'unavailable', op: 'merge', reason: 'error', message: tm('preview.badRequest') } as const;
      const key = String(repoPath);
      previews.get(key)?.abort();
      const ctrl = new AbortController();
      previews.set(key, ctrl);
      try {
        return await predictConflicts(repoPath, req, { signal: ctrl.signal });
      } finally {
        if (previews.get(key) === ctrl) previews.delete(key);
      }
    },
    stopPredictConflicts: async (repoPath: string) => {
      previews.get(String(repoPath))?.abort();
    },
    listCleanableBranches: async (repoPath: string, opts: CleanupOptions) => {
      const team = (await policyOf(repoPath)).branches.protected;
      return listCleanableBranches(repoPath, { ...opts, protected: [...team, ...(Array.isArray(opts?.protected) ? opts.protected : [])] });
    },
    cleanBranches: async (repoPath: string, targets: CleanupTarget[], base: string, id: string): Promise<CleanupRunDone> => {
      const key = String(id);
      cleanups.get(key)?.abort();
      const ac = new AbortController();
      cleanups.set(key, ac);
      try {
        const stamp = new Date().toISOString().replace(/[:.]/g, '-');
        const run = await deleteBranches(repoPath, targets, {
          reportPath: join(cleanupDir(repoPath), `${stamp}.md`),
          base: String(base),
          signal: ac.signal,
          onProgress: (result, done, total) => emit({ event: 'branchCleanup', data: { id: key, result, done, total } }),
        });
        await saveCleanupRecord(repoPath, stamp, String(base), run.report, run.results);
        return { ...run, reportText: await readFile(run.report, 'utf8') };
      } finally {
        if (cleanups.get(key) === ac) cleanups.delete(key);
      }
    },
    stopCleanBranches: async (id: string) => {
      cleanups.get(String(id))?.abort();
    },
    listBranchCleanups: async (repoPath: string): Promise<CleanupRecord[]> => {
      const dir = cleanupDir(repoPath);
      const names = await readdir(dir).catch(() => [] as string[]);
      const out: CleanupRecord[] = [];
      for (const n of names.filter((x) => x.endsWith('.json'))) {
        const r = parseCleanupRecord(await readFile(join(dir, n), 'utf8').then(JSON.parse).catch(() => null));
        if (r) out.push(r);
      }
      return out.sort((a, b) => b.at.localeCompare(a.at)).slice(0, 20);
    },
    undoBranchCleanup: (repoPath: string, id: string, kind: 'local' | 'remote'): Promise<BranchRestoreResult[]> => serial(() => undoRecord(repoPath, String(id), kind)),
    // --- limpeza em grupo (#309): cada repositório com a sua base e as suas proteções ---
    planGroupCleanup: async (repoIds: string[], opts: Omit<CleanupOptions, 'base' | 'remote'>): Promise<GroupCleanupRepo[]> => {
      const repos = await fromCatalog(repoIds);
      const out: GroupCleanupRepo[] = [];
      const extra = Array.isArray(opts?.protected) ? opts.protected : [];
      let i = 0;
      const worker = async (): Promise<void> => {
        while (i < repos.length) {
          const at = i++;
          const r = repos[at]!;
          try {
            await access(r.path).catch(() => {
              throw new Error(tm('cleanup.group.missing'));
            });
            const team = (await policyOf(r.path)).branches.protected;
            const ask = (scope: CleanupOptions['scope']) => listCleanableBranches(r.path, { scope, includeSquashed: !!opts?.includeSquashed, prune: !!opts?.prune, protected: [...team, ...extra] });
            // "as duas" num repositório sem remoto: vale só a parte local
            const list = await ask(opts?.scope ?? 'local').catch((e: unknown) => (opts?.scope === 'both' ? ask('local') : Promise.reject(e)));
            out[at] = { repoId: r.id, name: r.name, path: r.path, list };
          } catch (e) {
            out[at] = { repoId: r.id, name: r.name, path: r.path, error: e instanceof Error ? e.message : String(e) };
          }
        }
      };
      await Promise.all(Array.from({ length: Math.min(3, repos.length) }, worker));
      return out;
    },
    cleanGroupBranches: async (items: GroupCleanupItem[], group: string, id: string): Promise<GroupCleanupRun> => {
      const key = String(id);
      groupCleanups.get(key)?.abort();
      const ac = new AbortController();
      groupCleanups.set(key, ac);
      try {
        const catalog = new Map((await loadRepos()).map((r) => [r.id, r]));
        const list = (Array.isArray(items) ? items : []).flatMap((it) => {
          const repo = catalog.get(String(it?.repoId));
          return repo && Array.isArray(it.targets) && it.targets.length ? [{ repo, base: String(it.base ?? ''), targets: it.targets }] : [];
        });
        const name = String(group ?? '').trim() || 'grupo';
        const stamp = new Date().toISOString().replace(/[:.]/g, '-');
        // o relatório único sai antes da primeira exclusão, com todos os repositórios
        await mkdir(groupDir(name), { recursive: true });
        const report = join(groupDir(name), `${stamp}.md`);
        await writeFile(report, groupCleanupReport(list.map((x) => ({ name: x.repo.name, path: x.repo.path, base: x.base, targets: x.targets })), { group: name, at: new Date() }), 'utf8');
        // o servidor de cada um que apaga remotas: dois do mesmo servidor nunca ao mesmo tempo
        const hosts = new Map<string, string>();
        for (const x of list) {
          const remote = x.targets.find((t) => t.kind === 'remote')?.remote;
          if (!remote) continue;
          const url = await runGit(x.repo.path, ['remote', 'get-url', remote], { check: false }).catch(() => null);
          hosts.set(x.repo.id, remoteHost(url?.stdout.trim() || remote));
        }
        const results: GroupCleanupRepoResult[] = list.map((x) => ({ repoId: x.repo.id, name: x.repo.name, results: [] }));
        const records: GroupCleanupRecord['repos'] = [];
        const runOne = async (x: (typeof list)[number], out: GroupCleanupRepoResult): Promise<void> => {
          const ev = (e: Omit<GroupCleanupEvent, 'id' | 'repoId'>): void => emit({ event: 'groupCleanup', data: { id: key, repoId: x.repo.id, ...e } });
          if (ac.signal.aborted) {
            out.results = x.targets.map((t) => ({ target: t, state: 'stopped' as const, message: tm('cleanup.state.stopped') }));
            ev({ state: 'stopped' });
            return;
          }
          ev({ state: 'running' });
          try {
            await access(x.repo.path).catch(() => {
              throw new Error(tm('cleanup.group.missing'));
            });
            const del = (targets: CleanupTarget[], suffix: string) =>
              deleteBranches(x.repo.path, targets, { reportPath: join(cleanupDir(x.repo.path), `${stamp}${suffix}.md`), base: x.base, signal: ac.signal, onProgress: (result) => ev({ result }) });
            let all = (await del(x.targets, '')).results;
            // o servidor pediu para esperar: espera e tenta de novo, uma vez, só as que ele recusou por isso
            const limited = all.filter((r) => r.target.kind === 'remote' && (r.state === 'failed' || r.state === 'refused') && isRateLimited(r.message));
            if (limited.length && !ac.signal.aborted) {
              ev({ state: 'waiting', message: tm('cleanup.group.waiting') });
              await new Promise<void>((res) => {
                const tmr = setTimeout(res, rateWaitMs);
                ac.signal.addEventListener('abort', () => (clearTimeout(tmr), res()), { once: true });
              });
              if (!ac.signal.aborted) {
                const again = (await del(limited.map((r) => r.target), '-2')).results;
                all = all.map((r) => again.find((a) => a.target.kind === r.target.kind && a.target.name === r.target.name) ?? r);
              }
            }
            out.results = all;
            if (await saveCleanupRecord(x.repo.path, stamp, x.base, report, all)) records.push({ repoId: x.repo.id, name: x.repo.name, path: x.repo.path, record: stamp });
            ev({ state: all.some((r) => r.state === 'failed') ? 'failed' : all.some((r) => r.state === 'stopped') ? 'stopped' : 'done' });
          } catch (e) {
            out.error = e instanceof Error ? e.message : String(e);
            out.results = x.targets.map((t) => ({ target: t, state: 'failed' as const, message: out.error! }));
            ev({ state: 'failed', message: out.error });
          }
        };
        // até dois repositórios ao mesmo tempo, nunca dois que apagam no mesmo servidor (os limites do provedor)
        await new Promise<void>((done) => {
          const pending = list.map((_, k) => k);
          const busy = new Set<string>();
          let active = 0;
          const pump = (): void => {
            if (!pending.length && !active) return done();
            for (let k = 0; k < pending.length && active < 2; ) {
              const at = pending[k]!;
              const host = hosts.get(list[at]!.repo.id);
              if (host && busy.has(host)) {
                k++;
                continue;
              }
              pending.splice(k, 1);
              active++;
              if (host) busy.add(host);
              void runOne(list[at]!, results[at]!).finally(() => {
                active--;
                if (host) busy.delete(host);
                pump();
              });
            }
          };
          pump();
        });
        if (records.length) {
          const rec: GroupCleanupRecord = { id: stamp, at: new Date().toISOString(), group: name, report, repos: records };
          await writeFile(join(groupDir(name), `${stamp}.json`), JSON.stringify(rec, null, 2), 'utf8');
        }
        return { report, reportText: await readFile(report, 'utf8'), repos: results };
      } finally {
        if (groupCleanups.get(key) === ac) groupCleanups.delete(key);
      }
    },
    stopGroupCleanup: async (id: string) => {
      groupCleanups.get(String(id))?.abort();
    },
    /** As limpezas de grupo feitas (as 20 mais novas), de todos os grupos. */
    listGroupCleanups: async (): Promise<GroupCleanupRecord[]> => {
      const root = join(dataDir, 'branch-cleanup');
      const dirs = (await readdir(root).catch(() => [] as string[])).filter((d) => d.startsWith('grupo-'));
      const out: GroupCleanupRecord[] = [];
      for (const d of dirs)
        for (const n of (await readdir(join(root, d)).catch(() => [] as string[])).filter((x) => x.endsWith('.json'))) {
          const r = parseGroupCleanupRecord(await readFile(join(root, d, n), 'utf8').then(JSON.parse).catch(() => null));
          if (r) out.push(r);
        }
      return out.sort((a, b) => b.at.localeCompare(a.at)).slice(0, 20);
    },
    /** Desfaz a limpeza inteira do grupo: em cada repositório, a parte pedida que ainda não foi desfeita. A falha de um não para os outros. */
    undoGroupCleanup: (id: string, group: string, kind: 'local' | 'remote'): Promise<GroupUndoResult[]> =>
      serial(async () => {
        if (!/^[\w-]+$/.test(String(id))) throw new Error(tm('cleanup.undo.groupGone'));
        const rec = parseGroupCleanupRecord(await readFile(join(groupDir(String(group ?? '').trim() || 'grupo'), `${id}.json`), 'utf8').then(JSON.parse).catch(() => null));
        if (!rec) throw new Error(tm('cleanup.undo.groupGone'));
        const out: GroupUndoResult[] = [];
        for (const r of rec.repos) {
          try {
            out.push({ repoId: r.repoId, name: r.name, results: await undoRecord(r.path, r.record, kind) });
          } catch (e) {
            // a parte já desfeita (pelo histórico do próprio repositório) não é erro
            const msg = e instanceof Error ? e.message : String(e);
            out.push({ repoId: r.repoId, name: r.name, results: [], ...(msg === tm('cleanup.undo.already') ? {} : { error: msg }) });
          }
        }
        return out;
      }),
    stopBatch: async (id: string, repoId?: string | null) => {
      batches.stop(String(id), repoId == null ? undefined : String(repoId));
      const job = repoId == null ? healthBatches.get(String(id)) : undefined;
      if (!job) return;
      job.stopped = true;
      for (const path of job.paths) health.stop(path);
    },
    getRepoFamilies: async () => repoFamilies(await loadRepos()),
    // com um time em uso, a tela inicial mostra os grupos do time (vêm do arquivo dele); os de Pessoal ficam guardados como estão
    getRepoGroups: async () => (await teams.activeGroups()) ?? (await serial(async () => (await loadGroups()).data)),
    changeRepoGroups: async (action: RepoGroupAction) => {
      // os conjuntos antigos da pesquisa sempre viram grupos de Pessoal (a migração roda uma vez, com qualquer time em uso)
      const team = action.type === 'importSets' ? null : await teams.activeGroups();
      if (team) {
        if (action.type !== 'favorite') throw new Error(tm('team.err.groupsReadOnly'));
        await teams.favorite(action.repoId, action.on);
        return (await teams.activeGroups()) ?? team;
      }
      return serial(async () => {
        const { data, newer } = await loadGroups();
        if (newer) throw new Error(tm('groups.err.newer'));
        return saveGroups(applyRepoGroupAction(data, action, randomUUID));
      });
    },
    getTeams: () => teams.state(),
    importTeam: (path: string) => teams.importTeam(String(path ?? '')),
    refreshTeams: () => teams.refreshTeams(),
    setActiveTeam: (id: string | null) => teams.setActive(id === null ? null : String(id)),
    removeTeam: (id: string) => teams.remove(String(id)),
    exportTeam: (id: string | null, dir: string, name?: string) => teams.exportTeam(id === null ? null : String(id), String(dir ?? ''), name === undefined ? undefined : String(name)),
    exportRepoGroups: async (root: string | null) => {
      const { data } = await serial(loadGroups);
      const used = new Set([...data.favorites, ...data.groups.flatMap((g) => g.repoIds)]);
      const list = (await loadRepos()).filter((r) => used.has(r.id));
      return buildGroupsFile(data, list, await remotesOfAll(list), root);
    },
    planRepoGroupsImport: async (text: string, root: string | null): Promise<GroupsImportPlan> => {
      const file = parseGroupsFile(String(text));
      const known = await loadRepos();
      const ids = new Set(known.map((r) => r.id));
      const found = root ? (await scanDirectories([resolve(root)])).filter((r) => !ids.has(r.id)) : [];
      const all = [...known, ...found];
      const remotes = await remotesOfAll(all);
      const locals = all.map((r) => ({ name: r.name, path: r.path, remotes: remotes[r.id] ?? [], known: ids.has(r.id) }));
      return { file, locals, matches: matchGroupsFile(file, locals, root ? resolve(root) : '') };
    },
    importRepoGroups: async (text: string, paths: (string | null)[], favorites: boolean): Promise<RepoGroups> => {
      const file = parseGroupsFile(String(text));
      const now = await serial(loadGroups);
      if (now.newer) throw new Error(tm('groups.err.newer'));
      const byPath = new Map((await loadRepos()).map((r) => [r.path, r.id]));
      const chosen = file.repos.map((_, i) => (typeof paths?.[i] === 'string' && paths[i] ? paths[i]! : null));
      const action = (idOf: (path: string) => string): RepoGroupAction => {
        const repoIds = (at: number[]): string[] => at.flatMap((i) => (chosen[i] ? [idOf(chosen[i]!)] : []));
        const groups = file.groups.map((g) => ({ name: g.name, repoIds: repoIds(g.repos), empty: !g.repos.length })).filter((g) => g.empty || g.repoIds.length);
        return { type: 'merge', groups, favorites: favorites ? repoIds(file.favorites) : [] };
      };
      // confere antes de mexer no catálogo: se os grupos não couberem, nada muda
      applyRepoGroupAction(now.data, action((p) => p), randomUUID);
      for (const p of new Set(chosen)) if (p && !byPath.has(p)) byPath.set(p, (await register(p)).id);
      return methods.changeRepoGroups(action((p) => byPath.get(p)!));
    },
    getSigningInfo: (repoPath: string) => getSigningInfo(repoPath),
    getGitConfig: (repoPath: string | null) => getGitConfig(repoPath),
    setGitConfig: (repoPath: string | null, scope: GitConfigScope, key: GitConfigKey, value: string | null) => setGitConfig(repoPath, scope, key, value),
    getLfsInfo: (repoPath: string) => getLfsInfo(repoPath),
    getToolsUsage: (repoPath: string) => getToolsUsage(repoPath),
    pullLfs: (repoPath: string, paths?: string[]) => pullLfs(repoPath, paths),
    getSubmodules: (repoPath: string) => getSubmodules(repoPath),
    initSubmodules: (repoPath: string, paths?: string[]) => initSubmodules(repoPath, paths),
    updateSubmodules: (repoPath: string, paths?: string[]) => updateSubmodules(repoPath, paths),
    // a resposta de um diálogo de credencial segue direto para a ponte (nunca é registrada em log)
    askpassAnswer: async (id: string, answer: string | null) => getActiveAskpass()?.answer(String(id), answer === null ? null : String(answer)),
    startSearch: async (repoPath: string, query: SearchQuery, id: string) => {
      const key = String(id);
      searches.get(key)?.abort();
      const ctl = new AbortController();
      searches.set(key, ctl);
      void indexes.info(repoPath).catch(() => undefined); // retoma o que ficou pela metade e mede o repositório (uma vez)
      void searchRepository(repoPath, query, { id: key, signal: ctl.signal, accelerator: indexes, onBatch: (hits) => emit({ event: 'searchBatch', data: { id: key, hits } }) })
        .then(({ done }) => emit({ event: 'searchDone', data: done }))
        .catch((e: unknown) => emit({ event: 'searchDone', data: { id: key, ok: false, message: e instanceof Error ? e.message : String(e), dialect: 'fixed', hits: 0, files: 0, skipped: [], cancelled: false, truncated: false, ms: 0 } }))
        .finally(() => {
          if (searches.get(key) === ctl) searches.delete(key);
        });
    },
    startHistorySearch: async (repoPath: string, query: HistoryQuery, id: string) => {
      const key = String(id);
      histories.get(key)?.abort();
      const ctl = new AbortController();
      histories.set(key, ctl);
      void searchHistoryStream(repoPath, query, { id: key, signal: ctl.signal, onBatch: (hits, examined) => emit({ event: 'historyBatch', data: { id: key, hits, ...(examined !== undefined ? { examined } : {}) } }) })
        .then(({ done }) => emit({ event: 'historyDone', data: done }))
        .catch((e: unknown) => emit({ event: 'historyDone', data: { id: key, ok: false, message: e instanceof Error ? e.message : String(e), count: 0, cancelled: false, truncated: false, ms: 0 } }))
        .finally(() => {
          if (histories.get(key) === ctl) histories.delete(key);
        });
    },
    startMultiSearch: async (repoIds: string[], query: SearchQuery, id: string, opts?: MultiSearchOptions): Promise<MultiSearchStarted> => {
      // a lista vem SÓ do catálogo do app: um id que não está nele (ou um caminho digitado no lugar do id) nunca roda
      const catalog = new Map((await loadRepos()).map((r) => [r.id, r]));
      const ids = [...new Set((Array.isArray(repoIds) ? repoIds : []).map(String))].slice(0, MAX_REPOS);
      const repos = ids.map((i) => catalog.get(i)).filter((r): r is RepositoryMeta => !!r);
      const key = String(id);
      multi.start(repos, query, key, opts);
      return { repos: repos.map((r) => ({ repoId: r.id, id: subId(key, r.id) })), rejected: ids.filter((i) => !catalog.has(i)) };
    },
    getSearchIndex: (repoPath: string, opts?: { warm?: boolean }) => indexes.info(String(repoPath), { warm: opts?.warm === true }),
    getSearchIndexDefaults: async () => indexes.defaults,
    setSearchIndexDefaults: (defaults: unknown) => indexes.setDefaults(defaults),
    listSearchIndexes: () => indexes.list(),
    deleteAllSearchIndexes: () => indexes.deleteAll(),
    testSigning: (repoPath: string | null) => testSigning(repoPath === null ? null : String(repoPath)),
    configureSearchIndex: (repoPath: string, patch: { mode?: SearchIndexMode | null; limitMB?: number | null }) => indexes.configure(String(repoPath), { ...(patch?.mode || patch?.mode === null ? { mode: patch.mode } : {}), ...(patch?.limitMB === null || typeof patch?.limitMB === 'number' ? { limitMB: patch.limitMB } : {}) }),
    controlSearchIndex: async (repoPath: string, action: SearchIndexAction) => {
      if (!['build', 'pause', 'resume', 'cancel', 'rebuild', 'delete', 'dismiss'].includes(action)) throw new Error('ação inválida');
      return indexes.control(String(repoPath), action);
    },
    cancelSearch: async (id: string) => {
      searches.get(String(id))?.abort();
      histories.get(String(id))?.abort();
      multi.cancel(String(id));
    },
    cloneRepository: async (input: CloneInput) => register((await cloneRepository(input)).path),
    initRepository: async (input: InitInput) => {
      const r = await initRepository(input);
      return { ...r, repo: await register(r.path) };
    },
    removeRepository: (id: string) =>
      serial(async () => {
        const all = await loadRepos();
        await saveRepos(all.filter((r) => r.id !== id));
        const g = await loadGroups().catch(() => null);
        if (g && !g.newer) await saveGroups(dropFromRepoGroups(g.data, id)).catch(() => undefined);
        // o índice de busca sai junto com o repositório
        const gone = all.find((r) => r.id === id);
        if (gone) await indexes.drop(gone.path).catch(() => undefined);
        if (gone) await health.drop(gone.path).catch(() => undefined);
      }),
    touchRepository: (id: string) =>
      serial(async () =>
        saveRepos((await loadRepos()).map((r) => (r.id === id ? { ...r, lastOpenedAt: Date.now() } : r))),
      ),
    getGitStatus: (repoPath: string) => getGitStatus(repoPath),
    stageFiles: (repoPath: string, files: string[]) => stageFiles(repoPath, files),
    unstageFiles: (repoPath: string, files: string[]) => unstageFiles(repoPath, files),
    getFileDiff: (repoPath: string, file: string, staged: boolean | 'head', encoding?: EncodingChoice) => getFileDiff(repoPath, file, staged, encoding),
    getHistory: (repoPath: string, limit?: number, skip?: number, filter?: HistoryFilter) => getHistory(repoPath, limit, skip, filter),
    getHistoryCount: (repoPath: string, filter?: HistoryFilter) => getHistoryCount(repoPath, filter),
    ensureCommitGraph: (repoPath: string, total: number) => ensureCommitGraph(repoPath, Number(total) || 0),
    getAuthors: (repoPath: string) => getAuthors(repoPath),
    getFileSides: (repoPath: string, file: string, mode: DiffMode | boolean, encoding?: EncodingChoice) => getFileSides(repoPath, file, mode, encoding),
    getFileEncoding: (repoPath: string, file: string, mode: DiffMode | boolean, encoding?: EncodingChoice) => getFileEncoding(repoPath, file, mode, encoding),
    writeWorkingFile: (repoPath: string, file: string, content: string, encoding?: EncodingChoice) => writeWorkingFile(repoPath, file, content, encoding),
    readWorkingFile: (repoPath: string, file: string, encoding?: EncodingChoice) => readWorkingFile(repoPath, file, encoding),
    stampWorkingFile: (repoPath: string, file: string) => stampWorkingFile(repoPath, file),
    saveWorkingFile: (repoPath: string, file: string, content: string, opts: SaveOptions) => {
      if (!opts.backup) return saveWorkingFile(repoPath, file, content, opts);
      const root = replacedDir(opts.backup);
      pruneReplacedOnce();
      return saveWorkingFile(repoPath, file, content, opts, root);
    },
    restoreWorkingFile: (repoPath: string, backupId: string, file: string, expectHash: string) => restoreWorkingFile(repoPath, replacedDir(backupId), file, expectHash),
    writeIndexContent: (repoPath: string, file: string, content: string, encoding?: EncodingChoice) => writeIndexContent(repoPath, file, content, encoding),
    discardFile: (repoPath: string, file: string, scope: DiscardScope) =>
      discardFile(repoPath, file, scope, join(dataDir, 'discarded', new Date().toISOString().replace(/[:.]/g, '-'))),
    restoreBackup: (repoPath: string, file: string, backup: string) => restoreBackup(repoPath, file, backup),
    addToGitignore: (repoPath: string, pattern: string) => addToGitignore(repoPath, pattern),
    getReleaseInfo: (repoPath: string, bump?: BumpChoice) => getReleaseInfo(repoPath, bump),
    createReleaseTag: (repoPath: string, version: string, notes?: string) => createReleaseTag(repoPath, version, notes),
    writeChangelog: (repoPath: string, version: string, markdown: string) => writeChangelog(repoPath, version, markdown),
    getRebasePlan: (repoPath: string, base: string) => getRebasePlan(repoPath, base),
    getRebaseState: (repoPath: string) => getRebaseState(repoPath),
    startRebase: (repoPath: string, base: string, items: RebaseItem[]) => startRebase(repoPath, base, items.map((i) => ({ ...i }))),
    continueRebase: (repoPath: string) => continueRebase(repoPath),
    skipRebase: (repoPath: string) => skipRebase(repoPath),
    abortRebase: (repoPath: string) => abortRebase(repoPath),
    getRepoSummary: (repoPath: string) => getRepoSummary(repoPath),
    fetchRepo: (repoPath: string, silent?: boolean) => fetchRepo(repoPath, silent === true),
    pullRepo: (repoPath: string, silent?: boolean) => pullRepo(repoPath, silent === true),
    searchHistory: (repoPath: string, query: HistorySearch, limit?: number) => searchHistory(repoPath, query, limit),
    getFileHistory: (repoPath: string, file: string, limit?: number) => getFileHistory(repoPath, file, limit),
    listTrackedFiles: (repoPath: string) => listTrackedFiles(repoPath),
    getCommitDetail: (repoPath: string, hash: string) => getCommitDetail(repoPath, hash),
    getCommitRefs: (repoPath: string, hash: string) => getCommitRefs(repoPath, hash),
    compareRevisions: (repoPath: string, base: string, target: string, mode?: CompareMode) => compareRevisions(repoPath, base, target, mode),
    getCompareFileDiff: (repoPath: string, baseHash: string, targetHash: string, mode: CompareMode, file: string, oldPath?: string) => getCompareFileDiff(repoPath, baseHash, targetHash, mode, file, oldPath),
    getCommitFileDiff: (repoPath: string, hash: string, file: string) => getCommitFileDiff(repoPath, hash, file),
    getFileAtRevision: (repoPath: string, hash: string, file: string) => getFileAtRevision(repoPath, hash, file),
    getBlame: (repoPath: string, file: string, rev?: string) => getBlame(repoPath, file, rev),
    listStashes: (repoPath: string) => listStashes(repoPath),
    createStash: (repoPath: string, input: CreateStashInput) => createStash(repoPath, input),
    getStashFiles: (repoPath: string, ref: string) => getStashFiles(repoPath, ref),
    getStashFileDiff: (repoPath: string, ref: string, file: string) => getStashFileDiff(repoPath, ref, file),
    applyStash: (repoPath: string, ref: string, drop?: boolean) => applyStash(repoPath, ref, drop),
    restoreStashFiles: (repoPath: string, ref: string, files: string[], overwrite?: boolean) =>
      restoreStashFiles(repoPath, ref, [...files], overwrite),
    dropStash: (repoPath: string, ref: string) => dropStash(repoPath, ref),
    renameStash: (repoPath: string, ref: string, message: string) => renameStash(repoPath, ref, message),
    getStashSummary: (repoPath: string, ref: string) => getStashSummary(repoPath, String(ref)),
    previewStashApply: (repoPath: string, ref: string) => previewStashApply(repoPath, String(ref)),
    stashToBranch: (repoPath: string, ref: string, branch: string) => stashToBranch(repoPath, String(ref), String(branch)),
    findDroppedStashes: (repoPath: string) => findDroppedStashes(repoPath),
    recoverStash: (repoPath: string, hash: string) => recoverStash(repoPath, String(hash)),
    getFixupCandidates: (repoPath: string, all?: boolean) => getFixupCandidates(repoPath, all === true),
    executeFixupCommit: async (repoPath: string, req: FixupRequest, localPolicy?: CommitPolicy) => {
      const kind = req?.kind;
      if (kind !== 'fixup' && kind !== 'squash' && kind !== 'amend') throw new Error('invalid kind');
      const clean: FixupRequest = { target: String(req.target), kind, ...(typeof req.message === 'string' ? { message: req.message } : {}), ...(typeof req.sign === 'boolean' ? { sign: req.sign } : {}) };
      // a nova mensagem do amend! segue as regras do time (.gitnexus.json prevalece), como o commit comum
      const team = (await policyOf(repoPath)).commit;
      const policy = mergePolicy(localPolicy ?? DEFAULT_POLICY, team);
      const v = validateFixupMessage(buildFixupMessage(kind, 'x', clean.message), policy);
      if (!v.isValid) throw new Error(v.errors.join('\n'));
      try {
        return await commitFixup(repoPath, clean);
      } catch (e) {
        if (e instanceof CommitRejectedError) throw new Error(HOOK_REJECTED_PREFIX + (e.hookOutput || e.message));
        throw e;
      }
    },
    getAutosquashPlan: (repoPath: string) => getAutosquashPlan(repoPath),
    runAutosquash: (repoPath: string, confirmPublished?: boolean) => runAutosquash(repoPath, confirmPublished === true),
    listWorktrees: (repoPath: string) => listWorktrees(repoPath),
    checkWorktreePath: (repoPath: string, path: string) => checkWorktreePath(repoPath, String(path ?? '')),
    addWorktree: (repoPath: string, input: WorktreeAddInput) => addWorktree(repoPath, worktreeInput(input)),
    previewWorktreeRemoval: (repoPath: string, path: string) => previewWorktreeRemoval(repoPath, String(path ?? '')),
    removeWorktree: (repoPath: string, path: string, force: boolean) => removeWorktree(repoPath, String(path ?? ''), force === true),
    setWorktreeLock: (repoPath: string, path: string, locked: boolean, reason?: string) =>
      setWorktreeLock(repoPath, String(path ?? ''), locked === true, typeof reason === 'string' ? reason.slice(0, 200) : undefined),
    moveWorktree: (repoPath: string, path: string, to: string) => moveWorktree(repoPath, String(path ?? ''), String(to ?? '')),
    previewWorktreePrune: (repoPath: string) => previewWorktreePrune(repoPath),
    pruneWorktrees: (repoPath: string) => pruneWorktrees(repoPath),
    getBisectState: (repoPath: string) => getBisectState(repoPath),
    startBisect: (repoPath: string, input: BisectStartInput) =>
      startBisect(repoPath, {
        bad: String(input?.bad ?? 'HEAD'),
        good: Array.isArray(input?.good) ? input.good.map((x) => String(x ?? '')) : [],
        stash: input?.stash === true,
      }),
    markBisect: (repoPath: string, verdict: 'good' | 'bad' | 'skip') => markBisect(repoPath, verdict),
    undoBisect: (repoPath: string) => undoBisect(repoPath),
    resetBisect: (repoPath: string) => resetBisect(repoPath),
    startBisectRun: (repoPath: string, command: string, timeoutSec: number) => startBisectRun(repoPath, String(command ?? ''), Number(timeoutSec)),
    stopBisectRun: (repoPath: string) => stopBisectRun(repoPath),
    getOperations: (repoPath: string, limit?: number) => getOperations(repoPath, limit),
    undoOperation: (repoPath: string, id: string) => undoOperation(repoPath, id),
    getRepoPolicy: (repoPath: string) => policyOf(repoPath),
    saveRepoConfig: async (repoPath: string, config: RepoConfig) => {
      // Só grava campos conhecidos e já validados; o arquivo é pensado para ser versionado pelo time.
      const clean = parseRepoConfig(JSON.stringify(config));
      if (clean.errors.length) throw new Error(clean.errors.join('\n'));
      const body = { commit: config.commit ?? {}, ...(config.secrets && Object.keys(config.secrets).length ? { secrets: config.secrets } : {}) };
      await writeFile(join(repoPath, REPO_CONFIG_FILE), JSON.stringify(body, null, 2) + '\n', 'utf8');
    },
    scanStagedSecrets: async (repoPath: string): Promise<SecretScanResult> => {
      const { secrets } = await policyOf(repoPath);
      return { mode: secrets.mode, findings: await scanStagedSecrets(repoPath, secrets) };
    },
    setLocale: async (locale: string) => {
      setMessageLocale(locale);
    },
    executeCommit: async (repoPath: string, input: ConventionalCommitInput, localPolicy?: CommitPolicy, sign?: boolean) => {
      // A política do time (.gitnexus.json) é obrigatória: sobrepõe o que a interface enviou.
      const team = (await policyOf(repoPath)).commit;
      const policy = mergePolicy(localPolicy ?? DEFAULT_POLICY, team);
      const v = validateCommitMessage(input, policy);
      if (!v.isValid) throw new Error(v.errors.join('\n'));
      try {
        return await commit(repoPath, formatCommitMessage(input), { sign: typeof sign === 'boolean' ? sign : undefined });
      } catch (e) {
        if (e instanceof CommitRejectedError) throw new Error(HOOK_REJECTED_PREFIX + (e.hookOutput || e.message));
        throw e;
      }
    },
    getAmendInfo: (repoPath: string) => getAmendInfo(repoPath),
    listTags: (repoPath: string) => listTags(repoPath),
    listRemoteTags: (repoPath: string) => listRemoteTags(repoPath),
    createTag: (repoPath: string, input: CreateTagInput) => createTag(repoPath, input),
    deleteTag: (repoPath: string, name: string, remote?: boolean) => deleteTag(repoPath, name, remote),
    pushTag: (repoPath: string, name?: string) => pushTag(repoPath, name),
    cherryPickCommit: (repoPath: string, hash: string) => cherryPickCommit(repoPath, hash),
    cherryPickCommits: (repoPath: string, hashes: string[]) => cherryPickCommits(repoPath, Array.isArray(hashes) ? hashes.map(String) : []),
    pushWithLease: (repoPath: string) => pushWithLease(repoPath),
    revertCommit: (repoPath: string, hash: string) => revertCommit(repoPath, hash),
    getInProgress: (repoPath: string) => getInProgress(repoPath),
    continueOperation: (repoPath: string) => continueOperation(repoPath),
    abortOperation: (repoPath: string) => abortOperation(repoPath),
    executeAmend: async (repoPath: string, input: ConventionalCommitInput, localPolicy?: CommitPolicy, sign?: boolean) => {
      // mesma regra do commit: a política do time (.gitnexus.json) prevalece
      const team = (await policyOf(repoPath)).commit;
      const policy = mergePolicy(localPolicy ?? DEFAULT_POLICY, team);
      const v = validateCommitMessage(input, policy);
      if (!v.isValid) throw new Error(v.errors.join('\n'));
      try {
        return await amendCommit(repoPath, formatCommitMessage(input), { sign: typeof sign === 'boolean' ? sign : undefined });
      } catch (e) {
        if (e instanceof CommitRejectedError) throw new Error(HOOK_REJECTED_PREFIX + (e.hookOutput || e.message));
        throw e;
      }
    },
    getMergeConflicts: (repoPath: string) => getMergeConflicts(repoPath),
    resolveConflictFile: (repoPath: string, filePath: string, merged: string) =>
      resolveConflictFile(repoPath, filePath, merged),
    getResolvedConflictFiles: (repoPath: string) => resolvedConflictFiles(repoPath),
    reopenConflict: (repoPath: string, filePath: string) => reopenConflict(repoPath, filePath),
    resolveConflictSide: (repoPath: string, filePath: string, side: 'ours' | 'theirs') => resolveConflictSide(repoPath, filePath, side),
    prepareMergeTool: (repoPath: string, filePath: string) => prepareMergeTool(repoPath, filePath),
    readMergeTool: (id: string) => readMergeTool(String(id)),
    closeMergeTool: (id: string) => closeMergeTool(String(id)),
    getConflictImage: (repoPath: string, filePath: string, side: 'base' | 'ours' | 'theirs') => getConflictImage(repoPath, filePath, side),
    getConflictHistory: (repoPath: string, filePath: string, side: 'ours' | 'theirs', from: number, to: number) => getConflictHistory(repoPath, filePath, side, from, to),
    getRerereState: (repoPath: string) => getRerereState(repoPath),
    setRerereEnabled: (repoPath: string, enabled: boolean) => setRerereEnabled(repoPath, enabled),
    forgetRerere: (repoPath: string, filePath: string) => forgetRecordedResolution(repoPath, filePath),
    recordRerere: (repoPath: string) => recordResolutions(repoPath),
    getRerereOverview: (repoPath: string) => getRerereOverview(repoPath),
    forgetRerereEntries: (repoPath: string, ids: unknown) => forgetRerereEntries(repoPath, Array.isArray(ids) ? ids.filter((x): x is string => typeof x === 'string') : null),
    reapplyRerere: (repoPath: string) => reapplyRerere(repoPath),
    pruneRerere: (repoPath: string) => pruneRerere(repoPath),
    setRerereAutoupdate: (repoPath: string, on: boolean) => setRerereAutoupdate(repoPath, on === true),
    getLockfilePlan: async (repoPath: string, filePath: string) => getLockfilePlan(repoPath, String(filePath), { allowed: (await policyOf(repoPath)).lockfiles.regenerate }),
    regenerateLockfile: async (repoPath: string, filePath: string, start: 'ours' | 'theirs') =>
      regenerateLockfile(repoPath, String(filePath), start === 'theirs' ? 'theirs' : 'ours', { allowed: (await policyOf(repoPath)).lockfiles.regenerate }),
    acceptLockfile: (repoPath: string, filePath: string) => acceptLockfile(repoPath, String(filePath)),
    listBranches: (repoPath: string) => listBranches(repoPath),
    compareWithBase: (repoPath: string) => compareWithBase(repoPath),
    getSyncCommits: (repoPath: string) => getSyncCommits(repoPath),
    pushRepo: (repoPath: string) => pushRepo(repoPath),
    updateRepo: (repoPath: string, method: UpdateMethod) => updateRepo(repoPath, method),
    checkoutBranch: (repoPath: string, ref: string, kind: 'local' | 'remote') => checkoutBranch(repoPath, ref, kind),
    checkoutRevision: (repoPath: string, rev: string) => checkoutRevision(repoPath, rev),
    createBranch: (repoPath: string, input: CreateBranchInput) => createBranch(repoPath, input),
    deleteBranch: (repoPath: string, name: string, force?: boolean) => deleteBranch(repoPath, name, force),
    renameBranch: (repoPath: string, from: string, to: string) => renameBranch(repoPath, from, to),
    mergeBranch: (repoPath: string, ref: string) => mergeBranch(repoPath, ref),
    rebaseOntoBranch: (repoPath: string, ref: string) => rebaseOntoBranch(repoPath, ref),
    pullBranch: (repoPath: string, remoteRef: string, mode: PullMode) => pullBranch(repoPath, remoteRef, mode),
  };
  return withOrigins(methods);
}
