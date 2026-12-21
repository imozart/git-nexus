import { execFile, spawn } from 'node:child_process';
import { accessSync, constants, cpSync, existsSync } from 'node:fs';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { release as osRelease } from 'node:os';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { BrowserWindow, Menu, Notification, app, clipboard, dialog, ipcMain, nativeImage, net, safeStorage, screen, nativeTheme, session, shell, utilityProcess, type UtilityProcess } from 'electron';
import { setMessageLocale, tm } from '@git-nexus/git-core';
import { WORKER_METHODS, channel, type UtilityEvent, type UtilityRequest, type UtilityResponse } from '../shared/channels';
import { APP_NAMES, EDITION_ARG, editionOf, importedFromStable, isAllowedUpdateUrl, type UpdateChannel } from '../shared/update';
import { GIT_UNAVAILABLE, type GitAvailability, type MergeToolFiles } from '@git-nexus/git-core/pure';
import { BREW_PATHS, GIT_DOWNLOAD_URL, GIT_FREE_WORKER_METHODS, effectiveMinGitVersion, installMethod } from '../shared/git-install';
import { detectGit, gitEnvFor, realDetectDeps, realExec } from './git-detect';
import { installGit, realRun } from './git-install';
import { GitManager } from './git-manager';
import { checkGitPath, readGitPath, writeGitPath } from './git-path';
import { checkForUpdate } from './update';
import { WINDOWS_INSTALLER_ARGS, cleanupUpdateFiles, downloadVerified, isReadyFile, prepareStage, replaceAppImage, startPortableSwap } from './installer';
import { editorLaunches, launchFirst, launchesFor, listInstalled, mergeLaunches, terminalLaunches, type SpawnFn } from './external-tools';
import { ToolApprovals } from './tool-approvals';
import { parseChoice, type ToolKind } from '../shared/tool-command';
import { fitWindowState, readWindowState, writeWindowState } from './window-state';
import { ZOOM_STEPS, clampZoom, isZoomAction, stepZoom, zoomActionForKey } from './zoom';
import { isDevToolsKey } from '../shared/devtools';
import { TITLE_BAR_ARG, TITLE_BAR_COLORS, overlayHeight, parseTitleBarColors, titleBarMode, titleBarWindowOptions } from '../shared/title-bar';
import { APP_LOG_NAME, UPDATE_LOG_NAME, createUpdateLog, describeError } from './update-log';
import { HostingService } from '../worker/hosting-service';
import { SecureTokenStore } from './hosting-store';
import { NetworkManager, type NetSession } from './network';
import { attachSmoke, smokeEnabled } from './smoke';
import { smokeDeep, smokeDeepEnabled } from './smoke-deep';
import { Taskbar } from './taskbar';
import { parseMaterialInput, windowMaterial, type MaterialState, type MaterialTheme } from '../shared/window-material';
import { parseTaskbarInput } from '../shared/taskbar';
import { attentionMode, dotBitmap, parseAttentionInput, parseNotifyInput } from '../shared/notify';
import { cycleArgs, runUpdateCycle } from './cycle';

// --- Portabilidade: dados ao lado do executável, nada no registro/AppData ---------------
// Modo portátil: AppImage e ZIP/tar.gz (descompactados em pasta gravável).
// Versões instaladas (instalador NSIS, .deb/.rpm, .app em /Applications) usam o diretório padrão do SO.
function isWritable(dir: string): boolean {
  try {
    accessSync(dir, constants.W_OK);
    return true;
  } catch {
    return false;
  }
}

function resolveDataDir(): string | null {
  if (process.env.GITNEXUS_DATA_DIR) return process.env.GITNEXUS_DATA_DIR; // override explícito
  if (!app.isPackaged) return join(__dirname, '..', '.dev-data'); // desenvolvimento
  if (process.env.APPIMAGE) {
    const dir = dirname(process.env.APPIMAGE);
    return isWritable(dir) ? join(dir, 'GitNexusData') : null;
  }

  const exe = app.getPath('exe');
  // Pasta que contém o executável (no macOS, a pasta que contém o .app).
  const base = process.platform === 'darwin' ? resolve(exe, '..', '..', '..', '..') : dirname(exe);
  const installed =
    process.platform === 'win32'
      ? existsSync(join(base, `Uninstall ${app.getName()}.exe`)) // gerado pelo instalador NSIS
      : process.platform === 'darwin'
        ? base === '/Applications' || base === join(homedir(), 'Applications')
        : /^\/(usr|opt)(\/|$)/.test(base); // .deb / .rpm
  if (existsSync(join(base, 'GitNexusData'))) return join(base, 'GitNexusData'); // opt-in explícito
  return !installed && isWritable(base) ? join(base, 'GitNexusData') : null;
}
const portableDir = resolveDataDir();
const dataDir = portableDir ?? app.getPath('userData');
/** Estável ou beta, pela versão (#479). A beta empacotada se chama "GitNexus Beta": outra pasta de instalação e outra de dados. */
const edition: UpdateChannel = editionOf(app.getVersion());
// Primeira abertura da beta instalada: começa com os dados da estável (repositórios, grupos, configurações), copiados uma vez.
// Depois cada uma segue com os seus. Caches, travas, logs e downloads ficam de fora; uma falha só deixa a beta começar do zero.
if (app.isPackaged && edition === 'beta' && portableDir === null && !existsSync(dataDir)) {
  const stableDir = join(app.getPath('appData'), APP_NAMES.stable);
  if (existsSync(stableDir) && resolve(stableDir) !== resolve(dataDir)) {
    try {
      cpSync(stableDir, dataDir, { recursive: true, filter: (src) => importedFromStable(relative(stableDir, src)) });
    } catch {
      /* começa do zero */
    }
  }
}
/** Rodando como app portátil (dados ao lado do executável): a atualização sugerida é o ZIP/AppImage, não o instalador. */
const isPortable = app.isPackaged && portableDir !== null;
app.setPath('userData', dataDir);

// Log geral de erros (`<dados>/logs/gitnexus-app.log`): exceções não tratadas do main, do worker e da interface, e processos que caíram.
// Antes elas viravam silêncio ou o diálogo nativo, sem rastro para diagnosticar.
const appLog = createUpdateLog(join(dataDir, 'logs', APP_LOG_NAME));
const crashText = (e: unknown) => `${describeError(e)}${e instanceof Error && e.stack ? `\n${e.stack}` : ''}`;
process.on('uncaughtException', (e) => appLog(`main: exceção não tratada: ${crashText(e)}`));
process.on('unhandledRejection', (e) => appLog(`main: promessa rejeitada sem tratamento: ${crashText(e)}`));
app.on('render-process-gone', (_e, _wc, d) => appLog(`interface encerrou: ${d.reason} (código ${d.exitCode})`));
app.on('child-process-gone', (_e, d) => appLog(`processo ${d.type}${d.name ? ` (${d.name})` : ''} encerrou: ${d.reason} (código ${d.exitCode})`));

// --- UtilityProcess: todo trabalho pesado de Git ----------------------------------------
let worker: UtilityProcess | null = null;
let nextId = 1;
const pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();

/** Progresso no ícone do app (barra de tarefas, Dock). */
const taskbar = new Taskbar(() => BrowserWindow.getAllWindows(), process.platform);

/** O teste de carga do índice roda com o mesmo valor (`search-index-load.yml`), para medir como o app. */
const WORKER_V8_FLAGS = '--max-semi-space-size=4';

function startWorker(): UtilityProcess {
  const w = utilityProcess.fork(join(__dirname, 'utility.cjs'), [], {
    env: { ...process.env, GITNEXUS_DATA_DIR: dataDir },
    serviceName: 'gitnexus-git-worker',
    // geração jovem do V8 pequena: na construção rápida do índice de busca ela crescia até ~200 MB reservados (o pico da construção de 100 mil
    // arquivos ia de ~300 para ~450 MB), sem ganho de velocidade (#322)
    execArgv: [WORKER_V8_FLAGS],
  });
  w.on('message', (msg: UtilityResponse | UtilityEvent) => {
    if ('event' in msg) {
      if (msg.event === 'appError') return void appLog(`${msg.data.source}: ${msg.data.message}${msg.data.stack ? `\n${msg.data.stack}` : ''}`);
      // eventos espontâneos do worker, repassados a todas as janelas: comandos git (aba "Log") e andamento de fetch/pull/push
      const ch = msg.event === 'gitProgress' ? 'gitProgress' : msg.event === 'askpass' ? 'askpass' : msg.event === 'searchBatch' ? 'searchBatch' : msg.event === 'searchDone' ? 'searchDone' : msg.event === 'historyBatch' ? 'historyBatch' : msg.event === 'historyDone' ? 'historyDone' : msg.event === 'searchIndex' ? 'searchIndex' : msg.event === 'batchItem' ? 'batchItem' : msg.event === 'batchDone' ? 'batchDone' : msg.event === 'branchCleanup' ? 'branchCleanup' : msg.event === 'groupCleanup' ? 'groupCleanup' : 'gitCommands';
      if (msg.event === 'searchIndex') taskbar.onIndex(msg.data);
      for (const win of BrowserWindow.getAllWindows()) if (!win.isDestroyed()) win.webContents.send(channel(ch), msg.data);
      return;
    }
    const p = pending.get(msg.id);
    if (!p) return;
    pending.delete(msg.id);
    if (msg.ok) p.resolve(msg.result);
    else p.reject(new Error(msg.error));
    if (staleWorker && !pending.size) restartWorkerWhenIdle();
  });
  w.on('exit', (code) => {
    if (worker !== null && worker !== w) return; // um worker trocado (rede nova) saiu depois de o novo abrir: o novo segue
    if (code !== 0) appLog(`worker do git encerrou com código ${code}; as chamadas pendentes falharam`);
    for (const p of pending.values()) p.reject(new Error('Processo utilitário encerrou.'));
    pending.clear();
    worker = null;
    staleWorker = false;
    taskbar.workerGone();
  });
  return w;
}

/** O ambiente do Git mudou (a rede da empresa): o worker é reiniciado assim que não houver chamada em andamento, para não derrubar nenhuma. */
let staleWorker = false;
function restartWorkerWhenIdle(): void {
  staleWorker = !!worker && pending.size > 0;
  if (staleWorker || !worker) return;
  const old = worker;
  worker = null; // a próxima chamada já abre outro, com o ambiente novo
  old.kill();
}

async function callWorker(method: UtilityRequest['method'], args: unknown[]): Promise<unknown> {
  // o primeiro worker só abre com a rede aplicada: ele herda as variáveis do Git
  await network.ready;
  worker ??= startWorker();
  const id = nextId++;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    worker!.postMessage({ id, method, args } satisfies UtilityRequest);
  });
}

// --- Git do computador: sem ele o app inteiro fica bloqueado (a interface mostra o aviso e a instalação; veja git-manager.ts) ---
const gitPathFile = join(dataDir, 'git-path.json');
let customGit = readGitPath(gitPathFile);
/** O ambiente de antes de o app apontar para algum Git: trocar (ou tirar) o escolhido recomeça daqui. */
const pathKey = Object.keys(process.env).find((k) => k.toLowerCase() === 'path') ?? 'PATH';
const cleanGitEnv = { path: process.env[pathKey], git: process.env.GITNEXUS_GIT_PATH };
const gitManager = new GitManager({
  custom: () => customGit,
  detect: () => detectGit({ ...realDetectDeps(dataDir), custom: customGit }),
  method: () => installMethod(process.platform, process.arch, { brew: BREW_PATHS.find((p) => existsSync(p)) ?? null, flatpak: Boolean(process.env.FLATPAK_ID) }),
  min: effectiveMinGitVersion(process.env),
  log: appLog,
  onFound: (found) => {
    // o worker (e o que o git chama) passa a usar o Git encontrado; um worker já aberto é reiniciado na próxima chamada
    const env = gitEnvFor(found.path, process.env);
    const changed = Object.entries(env).some(([k, v]) => process.env[k] !== v);
    Object.assign(process.env, env);
    if (changed) worker?.kill();
  },
  install: (emit, signal) =>
    installGit({
      platform: process.platform,
      arch: process.arch,
      env: process.env,
      dataDir,
      fetchImpl: fetch,
      exec: realExec,
      run: realRun,
      exists: existsSync,
      detect: () => detectGit({ ...realDetectDeps(dataDir), custom: customGit }),
      emit,
      log: appLog,
      signal,
    }),
});

/** Recusa a chamada enquanto o Git faltar. O bloqueio é AQUI (e não só na sobreposição): atalho, arrastar e soltar e a linha de comando não furam. */
async function requireGit(): Promise<void> {
  await gitManager.ready;
  if (gitManager.isBlocked()) throw new Error(`${GIT_UNAVAILABLE}: ${tm('git.err.unavailable')}`);
}
const needsGit =
  <A extends unknown[], R>(fn: (...a: A) => R) =>
  async (...a: A): Promise<Awaited<R>> => {
    await requireGit();
    return await fn(...a);
  };

ipcMain.handle(channel('getGitAvailability'), async () => {
  await gitManager.ready;
  return gitManager.availability();
});
ipcMain.handle(channel('recheckGit'), () => gitManager.refresh());
async function useGit(path: string | undefined): Promise<GitAvailability> {
  customGit = path;
  writeGitPath(gitPathFile, path);
  if (cleanGitEnv.path !== undefined) process.env[pathKey] = cleanGitEnv.path;
  if (cleanGitEnv.git === undefined) delete process.env.GITNEXUS_GIT_PATH;
  else process.env.GITNEXUS_GIT_PATH = cleanGitEnv.git;
  worker?.kill(); // a próxima chamada abre um worker com o Git novo
  return gitManager.refresh();
}
ipcMain.handle(channel('pickGitExecutable'), async (e) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  const opts = { title: tm('git.pickTitle'), properties: ['openFile'] as 'openFile'[], ...(process.platform === 'win32' ? { filters: [{ name: 'git.exe', extensions: ['exe'] }] } : {}) };
  const r = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts);
  const path = r.canceled ? undefined : r.filePaths[0];
  if (!path) return null;
  const min = effectiveMinGitVersion(process.env);
  const c = await checkGitPath(path, realExec, min);
  if (!c.ok) throw new Error(c.reason === 'tooOld' ? tm('git.err.tooOld', { version: c.version, min: min ?? '' }) : tm('git.err.notGit'));
  return useGit(path);
});
ipcMain.handle(channel('clearGitExecutable'), () => useGit(undefined));
ipcMain.handle(channel('installGit'), async (e) => {
  try {
    return await gitManager.install((p) => {
      if (!e.sender.isDestroyed()) e.sender.send(channel('gitInstallProgress'), p);
    });
  } catch (err) {
    appLog(`git-install: ERRO: ${describeError(err)}${err instanceof Error && err.stack ? `\n${err.stack}` : ''}`);
    throw new Error(`${err instanceof Error ? err.message : String(err)} ${tm('git.err.logHint')}${appLog.file}`);
  }
});
ipcMain.handle(channel('cancelGitInstall'), () => gitManager.cancel());
ipcMain.handle(channel('openGitDownloadPage'), () => shell.openExternal(GIT_DOWNLOAD_URL)); // endereço fixo, sem parâmetro da interface

for (const m of WORKER_METHODS) {
  ipcMain.handle(channel(m), async (_e, ...args: unknown[]) => {
    if (m === 'setLocale') setMessageLocale(String(args[0])); // o processo principal tem as próprias mensagens
    if (!GIT_FREE_WORKER_METHODS.has(m)) await requireGit();
    return callWorker(m, args);
  });
}

ipcMain.handle(channel('pickDirectories'), async (e) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  const opts = { title: 'Selecionar pastas', properties: ['openDirectory', 'multiSelections'] as ('openDirectory' | 'multiSelections')[] };
  const r = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts);
  return r.canceled ? [] : r.filePaths;
});

// --- GitHub / GitLab: tokens criptografados pelo sistema (safeStorage); as chamadas à API acontecem aqui, nunca no renderer ---
const tokenStore = new SecureTokenStore(join(dataDir, 'hosting.json'));
// a rede da empresa (#420): proxy e certificados valem para as chamadas aos provedores (net.fetch, na sessão padrão) e para o Git (variáveis do worker)
const network = new NetworkManager({
  file: join(dataDir, 'network.json'),
  session: () => session.defaultSession as unknown as NetSession,
  hosts: () => tokenStore.connectedHosts(),
  onGitEnvChanged: restartWorkerWhenIdle,
  env: process.env,
  platform: process.platform,
  log: appLog,
});
void app.whenReady().then(() => network.apply());
const netFetch = (async (url: string, init?: RequestInit) => {
  await network.ready;
  return net.fetch(url, init);
}) as unknown as typeof fetch;
const hosting = new HostingService(tokenStore, netFetch);
ipcMain.handle(channel('networkSettings'), async () => {
  await network.ready;
  return network.state();
});
ipcMain.handle(channel('setNetworkSettings'), (_e: unknown, s: unknown) => network.set(s));
// as contas esperadas pelo time (#409) aparecem como conectadas ou não: só os nomes dos servidores
ipcMain.handle(channel('hostingHosts'), () => tokenStore.connectedHosts());
// as contas das Configurações (#420): nenhum destes devolve o token
ipcMain.handle(channel('hostingAccounts'), () => hosting.accounts());
ipcMain.handle(channel('hostingConnect'), async (_e: unknown, input: { server?: unknown; kind?: unknown; token?: unknown }) => {
  const acc = await hosting.connectAccount({ server: String(input?.server ?? ''), kind: input?.kind === 'gitlab' ? 'gitlab' : 'github', token: String(input?.token ?? '') });
  void network.apply(); // no proxy do sistema, o servidor novo é perguntado ao PAC
  return acc;
});
ipcMain.handle(channel('hostingTestAccount'), (_e: unknown, host: string) => hosting.testAccount(String(host)));
ipcMain.handle(channel('hostingDisconnect'), (_e: unknown, host: string) => hosting.disconnectAccount(String(host)));
ipcMain.handle(channel('hostingInfo'), needsGit((_e: unknown, repoPath: string) => hosting.hostingInfo(String(repoPath))));
ipcMain.handle(
  channel('hostingSaveToken'),
  needsGit((_e: unknown, repoPath: string, token: string, kind?: 'github' | 'gitlab') => hosting.saveToken(String(repoPath), String(token), kind === 'github' || kind === 'gitlab' ? kind : undefined)),
);
ipcMain.handle(channel('hostingRemoveToken'), needsGit((_e: unknown, repoPath: string) => hosting.removeToken(String(repoPath))));
ipcMain.handle(
  channel('listChangeRequests'),
  needsGit((_e: unknown, repoPath: string, state: 'open' | 'merged' | 'closed') => hosting.listChangeRequests(String(repoPath), state === 'merged' || state === 'closed' ? state : 'open')),
);
ipcMain.handle(channel('getCiStatus'), needsGit((_e: unknown, repoPath: string, sha: string) => hosting.getCiStatus(String(repoPath), String(sha))));
ipcMain.handle(channel('getChangeRequestReview'), needsGit((_e: unknown, repoPath: string, n: number) => hosting.getChangeRequestReview(String(repoPath), Number(n))));
ipcMain.handle(channel('prInbox'), needsGit((_e: unknown, repoPath: string) => hosting.prInbox(String(repoPath))));
ipcMain.handle(channel('branchStatus'), needsGit((_e: unknown, repoPath: string, branch?: string) => hosting.branchStatus(String(repoPath), typeof branch === 'string' ? branch : undefined)));
ipcMain.handle(channel('suggestChangeRequest'), needsGit((_e: unknown, repoPath: string, base: string, head?: string) => hosting.suggestChangeRequest(String(repoPath), String(base), head === undefined ? undefined : String(head))));
ipcMain.handle(
  channel('createChangeRequest'),
  needsGit((_e: unknown, repoPath: string, input: Parameters<HostingService['createChangeRequest']>[1]) => hosting.createChangeRequest(String(repoPath), input)),
);
ipcMain.handle(
  channel('hostingOpen'),
  needsGit(async (_e: unknown, repoPath: string, url: string) => {
    if (!(await hosting.isAllowedUrl(String(repoPath), String(url)))) throw new Error(tm('Endereço não permitido.', 'Address not allowed.'));
    await shell.openExternal(String(url));
  }),
);

/** Pasta do executável (no AppImage, a pasta do arquivo .AppImage). */
const exeDir = process.env.APPIMAGE ? dirname(process.env.APPIMAGE) : dirname(process.execPath);
/**
 * Onde a atualização é baixada e preparada: na MESMA pasta do executável (assim a troca é só renomear, no mesmo volume, e
 * nada fica espalhado). Se ela não for gravável, cai na pasta de dados. Tudo o que o updater cria tem o prefixo `gnupdate-`.
 */
const updateDir = app.isPackaged && isWritable(exeDir) ? exeDir : join(dataDir, 'updates');

// Log da atualização, para TODAS as instalações (instalador, ZIP portátil, AppImage…): `<dados>/logs/gitnexus-update.log`.
// No modo portátil isso é `GitNexusData/logs/`, ao lado do executável. O script de troca (que roda depois que o app fecha) escreve no mesmo arquivo.
const updateLog = createUpdateLog(join(dataDir, 'logs', UPDATE_LOG_NAME));

function updateContext() {
  return {
    current: app.getVersion(),
    platform: process.platform,
    arch: process.arch,
    portable: isPortable,
    appImage: Boolean(process.env.APPIMAGE),
    writable: app.isPackaged && isWritable(exeDir),
  };
}

/** Linha de contexto: o que mais ajuda a entender por que a atualização de uma máquina se comporta diferente da de outra. */
function describeContext(): string {
  const c = updateContext();
  return [
    `versão ${c.current}`,
    `${c.platform}/${c.arch}`,
    `instalação: ${isPortable ? 'portátil' : c.appImage ? 'AppImage' : 'instalada'}`,
    `pasta do app gravável: ${c.writable}`,
    `executável: ${process.execPath}`,
    `pasta de atualização: ${updateDir}`,
    `dados: ${dataDir}`,
    `electron ${process.versions.electron}, node ${process.versions.node}`,
  ].join(' | ');
}

/** Registra a falha (com o código do sistema e a pilha) e a devolve já apontando para o arquivo de log. */
function failWithLog(step: string, e: unknown): Error {
  updateLog(`${step}: ERRO: ${describeError(e)}${e instanceof Error && e.stack ? `\n${e.stack}` : ''}`);
  const base = e instanceof Error ? e.message : String(e);
  return new Error(`${base} ${tm('Detalhes no log: ', 'Details in the log: ')}${updateLog.file}`);
}

// Restos de uma atualização anterior (pacote baixado, pasta de preparo, backup da troca) saem a cada abertura do app.
// O registro desta abertura mostra, depois de uma troca, em que versão o app subiu (compare com o fim do atualizador).
// (No ciclo de teste do CI, GITNEXUS_UPDATE_CYCLE, os restos ficam para o próprio teste: veja cycle.ts.)
if (app.isPackaged && !cycleArgs()) {
  updateLog(`app iniciado: ${describeContext()}`);
  void Promise.all([cleanupUpdateFiles(exeDir, updateLog), cleanupUpdateFiles(join(dataDir, 'updates'), updateLog)]).then(([a, b]) => {
    const removed = [...a, ...b];
    if (removed.length) updateLog(`limpeza ao abrir: removidos ${removed.join(', ')}`);
  });
}

/** O canal é a edição em uso (#479): a beta procura só betas, e a estável, só estáveis. O download confere a mesma release que foi oferecida. */
const updateChannel: UpdateChannel = edition;
ipcMain.handle(channel('checkForUpdate'), () => {
  // Em desenvolvimento a versão do app não é a de uma release: não faz sentido comparar (a menos que se force por variável).
  if (!app.isPackaged && !process.env.GITNEXUS_UPDATE_REPO) {
    return { status: 'unavailable', current: app.getVersion(), message: tm('Verificação desativada em desenvolvimento.', 'Update check is disabled in development.') };
  }
  return checkForUpdate({ ...updateContext(), channel: updateChannel }).then(
    (r) => {
      updateLog(`verificação: ${r.status}${r.latest ? `, última ${r.latest}` : ''}${r.assetName ? `, pacote ${r.assetName}` : ''}${r.install ? `, instalação ${r.install}` : ''}${r.message ? `, ${r.message}` : ''}`);
      return r;
    },
    (e: unknown) => {
      updateLog(`verificação: ERRO: ${describeError(e)}`);
      throw e;
    },
  );
});

// Atualização sem sair do app. O renderer não informa endereço nenhum: o processo principal consulta a release de novo,
// baixa só o pacote que ele mesmo escolheu e confere o SHA-256 contra o SHA256SUMS.txt da mesma release.
let downloadedUpdate: { file: string; kind: 'installer' | 'appimage' | 'portable'; version: string; stage?: string } | null = null;
ipcMain.handle(channel('downloadUpdate'), async (e) => {
  updateLog(`==== atualização: baixar ==== ${describeContext()}`);
  try {
    const info = await checkForUpdate({ ...updateContext(), channel: updateChannel });
    updateLog(`release: status ${info.status}, última ${info.latest ?? '?'}, pacote ${info.assetName ?? '?'}, instalação ${info.install ?? '?'}`);
    if (info.status !== 'available' || !info.downloadUrl || !info.assetName || !info.sumsUrl || !info.latest) throw new Error(tm('Não há atualização para baixar.', 'There is no update to download.'));
    if (info.install !== 'installer' && info.install !== 'appimage' && info.install !== 'portable') throw new Error(tm('Este pacote precisa ser instalado manualmente.', 'This package must be installed manually.'));
    const r = await downloadVerified({
      url: info.downloadUrl,
      name: info.assetName,
      sumsUrl: info.sumsUrl,
      destDir: updateDir,
      log: updateLog,
      onProgress: (p) => {
        if (!e.sender.isDestroyed()) e.sender.send(channel('updateProgress'), p);
      },
    });
    let stage: string | undefined;
    if (info.install === 'portable') {
      // Pacote conferido: extrai agora, com o app aberto, para que o reinício seja só a troca de pastas.
      if (!e.sender.isDestroyed()) e.sender.send(channel('updateProgress'), { done: 0, total: 0, stage: 'prepare' });
      stage = await prepareStage(r.file, updateDir, basename(process.execPath), updateLog);
    }
    downloadedUpdate = { file: r.file, kind: info.install, version: info.latest, stage };
    updateLog(`atualização ${info.latest} baixada e conferida; aguardando a confirmação para instalar`);
    return { version: info.latest, assetName: info.assetName, sha256: r.sha256 };
  } catch (err) {
    throw failWithLog('baixar', err);
  }
});
async function installDownloadedUpdate(): Promise<void> {
  const u = downloadedUpdate;
  if (!u || !(await isReadyFile(u.file))) throw new Error(tm('Baixe a atualização antes de instalar.', 'Download the update before installing.'));
  updateLog(`==== atualização: instalar ${u.version} (${u.kind}) ==== pacote ${u.file}`);
  if (u.kind === 'installer') {
    // Instalador NSIS em modo silencioso (por usuário, sem administrador): atualiza no mesmo lugar e reabre o app.
    // Espera o processo realmente nascer: se não nascer (bloqueio, arquivo sumido), o app NÃO fecha e a pessoa é avisada.
    updateLog(`instalador: executando ${u.file} ${WINDOWS_INSTALLER_ARGS.join(' ')}`);
    const child = spawn(u.file, [...WINDOWS_INSTALLER_ARGS], { detached: true, stdio: 'ignore' });
    await new Promise<void>((resolve, reject) => {
      child.once('spawn', resolve);
      child.once('error', reject);
    });
    child.unref();
    updateLog(`instalador: iniciado (pid ${child.pid}); o app vai fechar e o instalador reabre a versão nova`);
    app.quit();
    return;
  }
  if (u.kind === 'portable') {
    if (!u.stage) throw new Error(tm('A atualização não foi preparada.', 'The update was not prepared.'));
    // O próprio executável, em modo Node, espera o app fechar, troca os arquivos (com rollback), apaga o pacote e reabre o app.
    // Só fechamos depois que ele provar que iniciou; se não iniciar, o app continua aberto e a pessoa é avisada.
    try {
      await startPortableSwap({
        pid: process.pid,
        stageDir: u.stage,
        cleanup: [join(updateDir, '.gnupdate-stage'), u.file],
        appDir: dirname(process.execPath),
        exe: basename(process.execPath),
        workDir: updateDir,
        logFile: updateLog.file,
        log: updateLog,
      });
    } catch (e) {
      throw new Error(tm('Não foi possível iniciar o atualizador. Baixe a atualização manualmente. ', 'Could not start the updater. Download the update manually. ') + (e as Error).message);
    }
    app.quit();
    return;
  }
  const target = process.env.APPIMAGE;
  if (!target) throw new Error(tm('O AppImage atual não foi identificado.', 'The current AppImage could not be identified.'));
  await replaceAppImage(u.file, target, updateLog);
  updateLog(`appimage: reiniciando ${target}`);
  app.relaunch({ execPath: target, args: [] });
  app.quit();
}
ipcMain.handle(channel('installUpdate'), async () => {
  try {
    await installDownloadedUpdate();
  } catch (err) {
    throw failWithLog('instalar', err);
  }
});
// "Novidades": o CHANGELOG.md vai junto do app (extraResources); em desenvolvimento é o da raiz do repositório.
ipcMain.handle(channel('getChangelog'), async () => {
  const file = app.isPackaged ? join(process.resourcesPath, 'CHANGELOG.md') : join(__dirname, '..', '..', '..', 'CHANGELOG.md');
  const markdown = await readFile(file, 'utf8').catch(() => '');
  return { markdown: markdown.slice(0, 2 * 1024 * 1024), version: app.getVersion() };
});
ipcMain.handle(channel('openExternal'), async (_e, url: string) => {
  if (!isAllowedUpdateUrl(String(url))) throw new Error(tm('Endereço não permitido.', 'Address not allowed.'));
  await shell.openExternal(String(url));
});
ipcMain.handle(channel('copyText'), (_e, text: string) => clipboard.writeText(String(text)));
ipcMain.handle(channel('logRendererError'), (_e, message: string, stack?: string) => {
  appLog(`interface: ${String(message).slice(0, 2000)}${stack ? `\n${String(stack).slice(0, 4000)}` : ''}`);
  return { logFile: appLog.file };
});
ipcMain.handle(
  channel('showItemInFolder'),
  needsGit((_e: unknown, repoPath: string, file: string) => shell.showItemInFolder(join(repoPath, file.replace(/\/$/, '')))),
);
ipcMain.handle(
  channel('openPath'),
  needsGit((_e: unknown, repoPath: string, file: string) => shell.openPath(join(repoPath, file.replace(/\/$/, '')))),
);

ipcMain.handle(channel('openAppFolder'), (_e, which: 'data' | 'logs') => shell.openPath(which === 'logs' ? join(dataDir, 'logs') : dataDir));

// --- Janela ---------------------------------------------------------------------------
/** Ícone da janela (barra de tarefas no Linux e execução em desenvolvimento). No Windows/macOS o do executável já vale. */
function windowIcon(): string | undefined {
  const file = app.isPackaged ? join(process.resourcesPath, 'icon.png') : join(__dirname, '..', 'build', 'icon.png');
  return existsSync(file) ? file : undefined;
}

/** Zoom atual da interface e como gravá-lo junto com o estado da janela (preenchido por `createWindow`). */
let currentZoom = 1;
let saveWindowState: () => void = () => undefined;

/** Moldura desta execução (Windows/Linux: botões nativos sobre as abas; macOS: semáforo à esquerda; GITNEXUS_NATIVE_FRAME=1: moldura do sistema). */
const frameMode = titleBarMode(process.platform, process.env);

/** Cores do overlay (as do tema da interface, que ela informa) e a altura que acompanha o zoom: os botões nativos têm de ficar na altura da faixa de abas. */
let overlayColors: { color: string; symbolColor: string } = TITLE_BAR_COLORS.dark;
let materialOn = false;
function syncTitleBarOverlay(win: BrowserWindow | null): boolean {
  if (frameMode !== 'overlay' || !win || win.isDestroyed()) return false;
  try {
    // com o material, o fundo dos botões é transparente: aparece a nossa faixa, que já está por baixo
    win.setTitleBarOverlay({ ...overlayColors, ...(materialOn ? { color: '#00000000' } : {}), height: overlayHeight(currentZoom) });
    return true;
  } catch (e) {
    appLog(`barra de título: o overlay não pôde ser ajustado: ${describeError(e)}`); // gerenciador de janelas sem suporte: a moldura padrão segue
    return false;
  }
}

function applyZoom(wc: Electron.WebContents, factor: number): number {
  currentZoom = clampZoom(factor);
  if (!wc.isDestroyed()) wc.setZoomFactor(currentZoom);
  syncTitleBarOverlay(BrowserWindow.fromWebContents(wc));
  saveWindowState();
  return currentZoom;
}

// --- Abrir o repositório no terminal / no editor: sem shell (veja external-tools.ts). Um comando escrito pela pessoa só roda com a permissão dela (tool-approvals.ts) ---
const approvals = new ToolApprovals(join(dataDir, 'external-tools.json'), async (kind, command) => {
  const win = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0];
  const options = {
    type: 'warning' as const,
    title: APP_NAMES[edition],
    message: kind === 'editor' ? tm('tools.askEditor') : kind === 'merge' ? tm('tools.askMerge') : tm('tools.askTerminal'),
    detail: `${command}\n\n${tm('tools.askDetail')}`,
    buttons: [tm('tools.cancel'), tm('tools.allow')],
    defaultId: 0,
    cancelId: 0,
    noLink: true,
  };
  const r = await (win ? dialog.showMessageBox(win, options) : dialog.showMessageBox(options));
  return r.response === 1;
});
const toolLaunches = (kind: ToolKind, dir: string, files?: MergeToolFiles) =>
  files ? mergeLaunches(process.platform, files, process.env, existsSync) : (kind === 'editor' ? editorLaunches(process.platform, dir, process.env, existsSync) : terminalLaunches(process.platform, dir));
/** Abre a ferramenta na pasta. A escolha vem da interface: é lida e conferida de novo aqui. */
async function openTool(kind: ToolKind, dir: string, input: unknown, files?: MergeToolFiles): Promise<{ app: string }> {
  const choice = parseChoice(JSON.stringify(input ?? null));
  const options = launchesFor(kind, choice, toolLaunches(kind, dir, files), dir, files);
  if (choice.id === 'custom') {
    if (!options.length) throw new Error(tm('tools.err.invalid'));
    if (!(await approvals.allowed(kind, choice.command ?? ''))) throw new Error(tm('tools.err.denied'));
  }
  const app = await launchFirst(options, spawn as unknown as SpawnFn);
  if (app) return { app };
  if (choice.id !== 'auto') throw new Error(tm('tools.err.launch'));
  throw new Error(kind === 'editor' ? tm('tools.err.noEditor') : kind === 'merge' ? tm('tools.err.noMerge') : tm('tools.err.noTerminal'));
}
async function repoFolder(repoPath: unknown): Promise<string> {
  const dir = resolve(String(repoPath ?? ''));
  const info = await stat(dir).catch(() => null);
  // só pastas que são repositórios (têm .git): a interface não pode mandar abrir qualquer lugar
  if (!info?.isDirectory() || !existsSync(join(dir, '.git'))) throw new Error(tm('Pasta de repositório inválida.', 'Invalid repository folder.'));
  return dir;
}
ipcMain.handle(channel('openInTerminal'), needsGit(async (_e: unknown, repoPath: string, choice: unknown) => openTool('terminal', await repoFolder(repoPath), choice)));
ipcMain.handle(channel('openInEditor'), needsGit(async (_e: unknown, repoPath: string, choice: unknown) => openTool('editor', await repoFolder(repoPath), choice)));
ipcMain.handle(channel('listExternalTools'), () => ({
  editors: listInstalled(toolLaunches('editor', dataDir), process.platform, process.env, existsSync),
  terminals: listInstalled(toolLaunches('terminal', dataDir), process.platform, process.env, existsSync),
  mergers: listInstalled(toolLaunches('merge', dataDir, sampleMerge()), process.platform, process.env, existsSync),
}));
/** Um conflito de exemplo, para o "Testar" do mesclador (e para listar os programas sem preparar nada). */
const sampleMerge = (): MergeToolFiles => {
  const at = (part: string) => join(dataDir, 'merge-test', `sample.${part}.txt`);
  return { base: at('BASE'), local: at('LOCAL'), remote: at('REMOTE'), merged: at('RESULT') };
};
async function testMergeTool(choice: unknown): Promise<{ app: string }> {
  const f = sampleMerge();
  await mkdir(join(dataDir, 'merge-test'), { recursive: true });
  await Promise.all([
    writeFile(f.base, 'a\nb\nc\n'),
    writeFile(f.local, 'a\nlocal\nc\n'),
    writeFile(f.remote, 'a\nremote\nc\n'),
    writeFile(f.merged, 'a\n<<<<<<< local\nlocal\n=======\nremote\n>>>>>>> remote\nc\n'),
  ]);
  return openTool('merge', dataDir, choice, f);
}
ipcMain.handle(channel('testExternalTool'), (_e, kind: unknown, choice: unknown) => (kind === 'merge' ? testMergeTool(choice) : openTool(kind === 'terminal' ? 'terminal' : 'editor', dataDir, choice)));
// os caminhos vêm do worker, nunca da interface: ela só diz o repositório e o arquivo
ipcMain.handle(
  channel('openMergeTool'),
  needsGit(async (_e: unknown, repoPath: string, filePath: unknown, choice: unknown) => {
    const dir = await repoFolder(repoPath);
    const { id, files } = (await callWorker('prepareMergeTool', [dir, String(filePath)])) as { id: string; files: MergeToolFiles };
    try {
      return { ...(await openTool('merge', dir, choice, files)), id };
    } catch (e) {
      await callWorker('closeMergeTool', [id]); // não abriu: a cópia não serve para nada
      throw e;
    }
  }),
);

// --- Notificações do sistema (a interface decide QUANDO avisar; aqui só se mostra) ---
// Guarda as notificações abertas: sem uma referência o coletor de lixo pode apagá-las antes do clique.
const openNotifications = new Set<Notification>();
ipcMain.handle(channel('notify'), (e, input: unknown) => {
  if (!Notification.isSupported()) return false;
  const { title, body, action } = parseNotifyInput(input);
  const n = new Notification({ title, body });
  const win = BrowserWindow.fromWebContents(e.sender);
  n.on('click', () => {
    if (!win || win.isDestroyed()) return;
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
    // com ação (#313): a interface abre o repositório e o selo de PR/CI
    if (action) win.webContents.send(channel('notificationClick'), action);
  });
  n.on('close', () => openNotifications.delete(n));
  openNotifications.add(n);
  n.show();
  return true;
});

// Avisos não vistos (#313): número no ícone (macOS, Linux) ou um ponto sobre o ícone na barra de tarefas (Windows).
let attentionDot: Electron.NativeImage | null = null;
ipcMain.handle(channel('setAttention'), (_e, input: unknown) => {
  const a = parseAttentionInput(input);
  if (!a) throw new Error(tm('window.err.attention'));
  const mode = attentionMode(process.platform);
  if (mode === 'badge') return app.setBadgeCount(a.count);
  if (mode === 'none') return false;
  attentionDot ??= nativeImage.createFromBitmap(dotBitmap(16), { width: 16, height: 16 });
  for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.setOverlayIcon(a.count ? attentionDot : null, a.count ? a.label : '');
  return true;
});

// Progresso no ícone do app: a interface informa as tarefas dela; as do índice vêm do worker (taskbar.ts).
ipcMain.handle(channel('setTaskbarProgress'), (_e, input: unknown) => {
  const parsed = parseTaskbarInput(input);
  if (!parsed) throw new Error(tm('window.err.taskbar'));
  taskbar.setUi(parsed);
  return taskbar.supported;
});

// Zoom pelos comandos da paleta: a interface só pede a ação; quem sabe o fator atual é este processo.
ipcMain.handle(channel('getZoom'), () => currentZoom);

// Inspecionar (#483): só com "Ferramentas de desenvolvedor" ligada em Configurações › Avançado (desligada por padrão).
let devToolsAllowed = false;
const openDevToolsOf = (wc: Electron.WebContents): boolean => {
  if (!devToolsAllowed) return false;
  if (!wc.isDevToolsOpened()) wc.openDevTools({ mode: 'detach' });
  return true;
};
ipcMain.handle(channel('setDevTools'), (_e, on: unknown) => (devToolsAllowed = on === true));
ipcMain.handle(channel('openDevTools'), (e) => openDevToolsOf(e.sender));
ipcMain.handle(channel('setZoom'), (e, action: unknown) => {
  // um valor da lista (Configurações > Aparência)
  if (typeof action === 'number' && (ZOOM_STEPS as readonly number[]).includes(action)) return applyZoom(e.sender, action);
  if (!isZoomAction(action)) throw new Error(tm('Ação de zoom inválida.', 'Invalid zoom action.'));
  return applyZoom(e.sender, stepZoom(currentZoom, action));
});

// A interface informa as cores da faixa de abas a cada troca de tema; o overlay dos botões da janela as acompanha.
ipcMain.handle(channel('setTitleBar'), (e, input: unknown) => {
  const colors = parseTitleBarColors(input);
  if (!colors) throw new Error(tm('window.err.titleBarColors'));
  overlayColors = colors;
  return syncTitleBarOverlay(BrowserWindow.fromWebContents(e.sender));
});

// --- Material da janela (Mica no Windows 11, vibrancy no macOS): só a faixa de abas da interface deixa ver o que está atrás ---
function setMaterial(win: BrowserWindow, state: MaterialState, theme: MaterialTheme): void {
  // o tom do Mica e da vibrancy segue o tema do app, e não o do sistema
  nativeTheme.themeSource = state.active ? theme : 'system';
  if (state.active === materialOn) return;
  materialOn = state.active;
  win.setBackgroundColor(state.active ? '#00000000' : '#16171b');
  if (process.platform === 'win32') win.setBackgroundMaterial(state.active ? 'mica' : 'none');
  else if (process.platform === 'darwin') win.setVibrancy(state.active ? 'sidebar' : null);
  syncTitleBarOverlay(win);
}
ipcMain.handle(channel('setWindowMaterial'), (e, input: unknown): MaterialState => {
  const req = parseMaterialInput(input);
  if (!req) throw new Error(tm('window.err.material'));
  const win = BrowserWindow.fromWebContents(e.sender);
  const reduced = nativeTheme.prefersReducedTransparency || nativeTheme.shouldUseHighContrastColors || nativeTheme.inForcedColorsMode === true;
  const state = windowMaterial({ platform: process.platform, release: osRelease(), nativeFrame: frameMode === 'native', reduced }, req.pref);
  if (!win || win.isDestroyed()) return { ...state, active: false };
  try {
    setMaterial(win, state, req.theme);
    return state;
  } catch (err) {
    appLog(`material da janela: ${describeError(err)}`);
    return { ...state, active: false };
  }
});

function createWindow(): void {
  // Sem o menu padrão (Windows/Linux, app empacotado): ele reservaria Ctrl+W, Ctrl+R e o DevTools, que colidem com os atalhos do app.
  // No macOS o menu é mantido (precisa dele para copiar/colar e sair).
  if (app.isPackaged && process.platform !== 'darwin') Menu.setApplicationMenu(null);
  // tamanho, posição e maximizado da última vez, ajustados às telas de agora (o monitor pode não existir mais)
  const stateFile = join(dataDir, 'window-state.json');
  const saved = fitWindowState(readWindowState(stateFile), screen.getAllDisplays().map((d) => d.workArea));
  materialOn = false; // janela nova nasce opaca; a interface pede o material ao carregar
  const win = new BrowserWindow({
    ...(saved.x !== undefined && saved.y !== undefined ? { x: saved.x, y: saved.y } : {}),
    width: saved.width,
    height: saved.height,
    minWidth: 960,
    minHeight: 600,
    title: APP_NAMES[edition],
    backgroundColor: '#16171b',
    icon: windowIcon(),
    autoHideMenuBar: true,
    ...titleBarWindowOptions(frameMode, saved.zoom ?? 1, overlayColors),
    webPreferences: {
      additionalArguments: [`${TITLE_BAR_ARG}${frameMode}`, `${EDITION_ARG}${edition}`],
      preload: join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  if (saved.maximized) win.maximize();
  let rememberTimer: ReturnType<typeof setTimeout> | undefined;
  const remember = (): void => {
    clearTimeout(rememberTimer);
    if (win.isDestroyed() || win.isMinimized() || win.isFullScreen()) return;
    // `getNormalBounds` é o tamanho de janela normal, mesmo com ela maximizada (ao desmaximizar volta a ele)
    writeWindowState(stateFile, { ...win.getNormalBounds(), maximized: win.isMaximized(), ...(currentZoom !== 1 ? { zoom: currentZoom } : {}) });
  };
  saveWindowState = remember;
  // zoom lembrado, e o teclado (sem o menu padrão não há atalhos): Ctrl/⌘ + = (ou +), -, 0
  currentZoom = saved.zoom ?? 1;
  win.webContents.on('dom-ready', () => win.webContents.setZoomFactor(currentZoom));
  win.webContents.on('before-input-event', (ev, input) => {
    if (input.type !== 'keyDown') return;
    if (devToolsAllowed && isDevToolsKey(input, process.platform)) {
      ev.preventDefault();
      openDevToolsOf(win.webContents);
      return;
    }
    const action = zoomActionForKey(input.key, { control: input.control, meta: input.meta, alt: input.alt });
    if (!action) return;
    ev.preventDefault();
    applyZoom(win.webContents, stepZoom(currentZoom, action));
  });
  const rememberSoon = (): void => {
    clearTimeout(rememberTimer);
    rememberTimer = setTimeout(remember, 400);
  };
  win.on('resize', rememberSoon);
  win.on('move', rememberSoon);
  win.on('maximize', remember);
  win.on('unmaximize', remember);
  win.on('close', remember);
  // Progresso no ícone: recarregar ou cair encerra as tarefas da interface; clicar ou digitar apaga o vermelho de uma falha
  win.webContents.on('did-start-navigation', (d) => {
    if (d.isMainFrame && !d.isSameDocument) taskbar.uiGone();
  });
  win.webContents.on('render-process-gone', () => taskbar.uiGone());
  win.webContents.on('input-event', (_e, input) => {
    if (input.type === 'mouseDown' || input.type === 'keyDown' || input.type === 'rawKeyDown') taskbar.acknowledge();
  });
  // Links externos abrem no navegador; a janela nunca navega para fora do app.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (ev, url) => {
    if (!url.startsWith('file:') && !url.startsWith(process.env.VITE_DEV_SERVER_URL ?? 'file:')) ev.preventDefault();
  });

  // Só no CI (GITNEXUS_SMOKE=1): confere que o app empacotado abre e responde, e sai com 0/1 (veja smoke.ts). Com GITNEXUS_SMOKE_DEEP=1 também roda
  // o git que o app usa num repositório temporário e guarda um token no cofre (smoke-deep.ts; o flatpak.yml usa isso dentro do sandbox).
  if (smokeEnabled()) {
    const deep = smokeDeepEnabled()
      ? () =>
          smokeDeep({
            git: (cwd, args) =>
              new Promise((ok, fail) =>
                execFile(process.env.GITNEXUS_GIT_PATH || 'git', args, { cwd, windowsHide: true }, (err, stdout, stderr) => (err ? fail(new Error(stderr || err.message)) : ok(stdout))),
              ),
            store: (file) => new SecureTokenStore(file),
            encrypted: () => safeStorage.isEncryptionAvailable(),
            backend: () => (process.platform === 'linux' ? safeStorage.getSelectedStorageBackend() : 'sistema'),
          })
      : undefined;
    attachSmoke(win, (code) => app.exit(code), undefined, deep);
  }

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) void win.loadURL(devUrl);
  else void win.loadFile(join(__dirname, 'renderer', 'index.html'));
}

const cycle = cycleArgs();
if (cycle) {
  // Só no CI (GITNEXUS_UPDATE_CYCLE): não abre janela; roda o ciclo de atualização do portátil e sai (veja cycle.ts).
  void app.whenReady().then(() => runUpdateCycle(cycle, process.execPath, process.pid, (code) => app.exit(code)));
} else if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    const [w] = BrowserWindow.getAllWindows();
    if (w) {
      if (w.isMinimized()) w.restore();
      w.focus();
    }
  });
  app.whenReady().then(() => {
    createWindow();
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });
}
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
app.on('before-quit', () => worker?.kill());
