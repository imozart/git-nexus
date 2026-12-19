import { contextBridge, ipcRenderer } from 'electron';
import type { AskpassRequest, BatchDoneEvent, BatchItemEvent, BranchCleanupEvent, GroupCleanupEvent, CommitPolicy, ConventionalCommitInput, GitCommandEvent, GitInstallProgress, GitNexusApi, GitProgressEvent, HistoryBatchEvent, HistoryDone, NotifyAction, SearchBatchEvent, SearchDone, SearchIndexInfo, UpdateProgress } from '@git-nexus/git-core/pure';
import { validateCommitMessage } from '@git-nexus/governance-policy';
import { MAIN_METHODS, WORKER_METHODS, channel } from '../shared/channels';
import { titleBarModeFromArgv } from '../shared/title-bar';
import { editionFromArgv } from '../shared/update';

const remote = Object.fromEntries(
  [...WORKER_METHODS, ...MAIN_METHODS].map((m) => [m, (...args: unknown[]) => ipcRenderer.invoke(channel(m), ...args)]),
);

const api = {
  ...remote,
  // Moldura da janela (o processo principal a passa como argumento do renderer): a interface ajusta margens e áreas de arrasto.
  titleBar: titleBarModeFromArgv(process.argv),
  // Edição (estável ou beta), também passada como argumento pelo processo principal (#479).
  edition: editionFromArgv(process.argv),
  // Evento (não é chamada com resposta): progresso do download da atualização.
  onUpdateProgress: (cb: (p: UpdateProgress) => void) => {
    const handler = (_e: unknown, p: UpdateProgress) => cb(p);
    ipcRenderer.on(channel('updateProgress'), handler);
    return () => ipcRenderer.removeListener(channel('updateProgress'), handler);
  },
  // Evento: etapas da instalação automática do Git.
  onGitInstallProgress: (cb: (p: GitInstallProgress) => void) => {
    const handler = (_e: unknown, p: GitInstallProgress) => cb(p);
    ipcRenderer.on(channel('gitInstallProgress'), handler);
    return () => ipcRenderer.removeListener(channel('gitInstallProgress'), handler);
  },
  // Evento: comandos git executados pelo app (aba "Log").
  onGitCommand: (cb: (events: GitCommandEvent[]) => void) => {
    const handler = (_e: unknown, events: GitCommandEvent[]) => cb(events);
    ipcRenderer.on(channel('gitCommands'), handler);
    return () => ipcRenderer.removeListener(channel('gitCommands'), handler);
  },
  // Evento: andamento (porcentagem) das buscas, atualizações e envios.
  onGitProgress: (cb: (e: GitProgressEvent) => void) => {
    const handler = (_e: unknown, p: GitProgressEvent) => cb(p);
    ipcRenderer.on(channel('gitProgress'), handler);
    return () => ipcRenderer.removeListener(channel('gitProgress'), handler);
  },
  // Eventos: lotes de ocorrências e fim de uma busca (`startSearch`).
  onSearchBatch: (cb: (e: SearchBatchEvent) => void) => {
    const handler = (_e: unknown, p: SearchBatchEvent) => cb(p);
    ipcRenderer.on(channel('searchBatch'), handler);
    return () => ipcRenderer.removeListener(channel('searchBatch'), handler);
  },
  onSearchDone: (cb: (e: SearchDone) => void) => {
    const handler = (_e: unknown, p: SearchDone) => cb(p);
    ipcRenderer.on(channel('searchDone'), handler);
    return () => ipcRenderer.removeListener(channel('searchDone'), handler);
  },
  // Eventos: lotes de commits e fim de uma busca na história (`startHistorySearch`).
  onHistoryBatch: (cb: (e: HistoryBatchEvent) => void) => {
    const handler = (_e: unknown, p: HistoryBatchEvent) => cb(p);
    ipcRenderer.on(channel('historyBatch'), handler);
    return () => ipcRenderer.removeListener(channel('historyBatch'), handler);
  },
  onHistoryDone: (cb: (e: HistoryDone) => void) => {
    const handler = (_e: unknown, p: HistoryDone) => cb(p);
    ipcRenderer.on(channel('historyDone'), handler);
    return () => ipcRenderer.removeListener(channel('historyDone'), handler);
  },
  // Evento: o índice de busca de um repositório mudou de estado ou andou (fase 10 da #233).
  onSearchIndex: (cb: (e: SearchIndexInfo) => void) => {
    const handler = (_e: unknown, p: SearchIndexInfo) => cb(p);
    ipcRenderer.on(channel('searchIndex'), handler);
    return () => ipcRenderer.removeListener(channel('searchIndex'), handler);
  },
  // Eventos: andamento de uma ação em lote e o fim dela (`startBatch`).
  onBatchItem: (cb: (e: BatchItemEvent) => void) => {
    const handler = (_e: unknown, p: BatchItemEvent) => cb(p);
    ipcRenderer.on(channel('batchItem'), handler);
    return () => ipcRenderer.removeListener(channel('batchItem'), handler);
  },
  onBatchDone: (cb: (e: BatchDoneEvent) => void) => {
    const handler = (_e: unknown, p: BatchDoneEvent) => cb(p);
    ipcRenderer.on(channel('batchDone'), handler);
    return () => ipcRenderer.removeListener(channel('batchDone'), handler);
  },
  // Evento: andamento de uma limpeza de branches (`cleanBranches`).
  onBranchCleanup: (cb: (e: BranchCleanupEvent) => void) => {
    const handler = (_e: unknown, p: BranchCleanupEvent) => cb(p);
    ipcRenderer.on(channel('branchCleanup'), handler);
    return () => ipcRenderer.removeListener(channel('branchCleanup'), handler);
  },
  // Evento: andamento de uma limpeza em grupo (`cleanGroupBranches`).
  onGroupCleanup: (cb: (e: GroupCleanupEvent) => void) => {
    const handler = (_e: unknown, p: GroupCleanupEvent) => cb(p);
    ipcRenderer.on(channel('groupCleanup'), handler);
    return () => ipcRenderer.removeListener(channel('groupCleanup'), handler);
  },
  // Evento: o git/ssh precisa de uma credencial (usuário, senha, token, frase-senha): a interface mostra o diálogo.
  onAskpassRequest: (cb: (r: AskpassRequest) => void) => {
    const handler = (_e: unknown, r: AskpassRequest) => cb(r);
    ipcRenderer.on(channel('askpass'), handler);
    return () => ipcRenderer.removeListener(channel('askpass'), handler);
  },
  // Evento: a pessoa clicou numa notificação com ação (#313): abrir o repositório e o selo de PR/CI.
  onNotificationClick: (cb: (a: NotifyAction) => void) => {
    const handler = (_e: unknown, a: NotifyAction) => cb(a);
    ipcRenderer.on(channel('notificationClick'), handler);
    return () => ipcRenderer.removeListener(channel('notificationClick'), handler);
  },
  // Síncrono e sem I/O: o linter roda direto no preload para feedback em tempo de digitação.
  validateCommitMessage: (input: ConventionalCommitInput, policy?: CommitPolicy, locale?: 'pt-BR' | 'en') =>
    validateCommitMessage(input, policy, locale),
} as unknown as GitNexusApi;

contextBridge.exposeInMainWorld('gitNexus', api);
