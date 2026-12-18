// Rede da empresa (#420), no processo principal: guarda a escolha em `network.json` e a aplica em dois lugares. As chamadas aos provedores vão pelo
// `net.fetch` do Electron (a rede do Chromium: proxy do sistema com PAC, certificados do sistema), na sessão configurada aqui. O Git recebe as
// mesmas escolhas por variáveis de ambiente (veja `shared/network.ts`), herdadas pelo worker: quando elas mudam, o worker é reiniciado.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { tm } from '@git-nexus/git-core';
import {
  applyNetworkEnv,
  certVerdict,
  chromiumProxy,
  networkEnv,
  normalizeNetwork,
  networkInputError,
  pacToProxyUrl,
  pickNetworkEnv,
  type NetworkSettings,
  type NetworkState,
  type SystemProxies,
} from '../shared/network';

/** A parte da sessão do Electron que a rede usa (o teste passa uma falsa). */
export interface NetSession {
  setProxy(config: ReturnType<typeof chromiumProxy>): Promise<void>;
  resolveProxy(url: string): Promise<string>;
  setCertificateVerifyProc(proc: ((req: { isIssuedByKnownRoot: boolean; verificationResult: string }, cb: (v: number) => void) => void) | null): void;
}

export interface NetworkDeps {
  file: string;
  session: () => NetSession;
  /** Os servidores com conta conectada: no proxy do sistema, cada um é perguntado (o PAC pode mandar os internos direto). */
  hosts: () => string[];
  /** As variáveis do Git mudaram: o worker tem de ser reiniciado para herdá-las. */
  onGitEnvChanged: () => void;
  env: Record<string, string | undefined>;
  platform: string;
  log: (msg: string) => void;
}

/** A mensagem pronta do que impede gravar a escolha (`null` = pode gravar). Também usada pelo harness de UI. */
export function networkInputMessage(input: unknown): string | null {
  const bad = networkInputError(input);
  if (bad === 'net.proxyRequired') return tm('net.proxyRequired');
  if (bad === 'net.badProxy') return tm('net.badProxy');
  if (bad === 'net.proxyCredentials') return tm('net.proxyCredentials');
  if (bad === 'net.badBypass') return tm('net.badBypass');
  return null;
}

/** Servidor público perguntado para o proxy geral do Git. */
const PROBE_URL = 'https://github.com/';

export class NetworkManager {
  private settings: NetworkSettings;
  private systemProxy: string | null = null;
  /** As variáveis da rede como estavam antes de o app aplicar as suas. */
  private readonly base: Record<string, string | undefined>;
  private applying: Promise<void> = Promise.resolve();

  constructor(private readonly deps: NetworkDeps) {
    this.base = pickNetworkEnv(deps.env);
    let raw: unknown = {};
    try {
      if (existsSync(deps.file)) raw = JSON.parse(readFileSync(deps.file, 'utf8'));
    } catch (e) {
      deps.log(`network.json ilegível; vale o padrão: ${(e as Error).message}`);
    }
    this.settings = normalizeNetwork(raw);
  }

  /** Aplica a escolha atual (na abertura, depois de `app.whenReady`). As chamadas seguintes esperam por esta. */
  apply(): Promise<void> {
    this.applying = this.applying.then(() => this.doApply()).catch((e) => this.deps.log(`rede: falha ao aplicar: ${(e as Error).message}`));
    return this.applying;
  }

  /** Espera a aplicação em andamento (o worker e as chamadas aos provedores não saem antes). */
  get ready(): Promise<void> {
    return this.applying;
  }

  state(): NetworkState {
    return { settings: { ...this.settings }, systemProxy: this.systemProxy, platform: this.deps.platform };
  }

  /** Valida, grava e aplica. Endereço do proxy ou exceção inválidos voltam como erro (com a mensagem pronta) e nada muda. */
  async set(input: unknown): Promise<NetworkState> {
    const bad = networkInputMessage(input);
    if (bad) throw new Error(bad);
    const next = normalizeNetwork(input);
    writeFileSync(this.deps.file, JSON.stringify(next, null, 2) + '\n', 'utf8');
    this.settings = next;
    await this.apply();
    return this.state();
  }

  private async doApply(): Promise<void> {
    const s = this.settings;
    const ses = this.deps.session();
    await ses.setProxy(chromiumProxy(s));
    ses.setCertificateVerifyProc(s.systemCerts ? null : (req, cb) => cb(certVerdict(false, req)));
    let sys: SystemProxies | null = null;
    if (s.proxy === 'system') {
      const ask = async (url: string) => pacToProxyUrl(await ses.resolveProxy(url).catch(() => 'DIRECT'));
      const general = await ask(PROBE_URL);
      const hosts: Record<string, string | null> = {};
      for (const h of this.deps.hosts()) hosts[h] = await ask(`https://${h}/`);
      sys = { general, hosts };
    }
    this.systemProxy = sys?.general ?? null;
    const next = networkEnv(this.base, s, sys, this.deps.platform);
    const snap = () => JSON.stringify(Object.entries(pickNetworkEnv(this.deps.env)).sort(([a], [b]) => a.localeCompare(b)));
    const before = snap();
    applyNetworkEnv(this.deps.env, next);
    if (snap() !== before) this.deps.onGitEnvChanged();
  }
}
