// Rede da empresa (#420): a regra pura do proxy e dos certificados. Sem Electron e sem disco, para valer igual no processo principal (que aplica)
// e na tela (que mostra e valida). Duas saídas: a configuração do Chromium (chamadas aos provedores, por `net.fetch`) e as variáveis de ambiente do Git
// (`GIT_CONFIG_COUNT`/`KEY`/`VALUE`): o Git do app passa a usar o proxy sem que o `.gitconfig` da pessoa seja tocado.
import type { NetworkSettings, ProxyMode } from '@git-nexus/git-core/pure';

export type { NetworkSettings, NetworkState, ProxyMode } from '@git-nexus/git-core/pure';

/** O padrão não muda nada do que o Git e o app já faziam: o proxy do sistema e os certificados públicos. */
export const DEFAULT_NETWORK: NetworkSettings = { proxy: 'system', proxyUrl: '', bypass: '', systemCerts: false };

export const PROXY_MODES: readonly ProxyMode[] = ['system', 'manual', 'none'];

export type ProxyUrlError = 'empty' | 'invalid' | 'credentials';

const PROXY_SCHEMES = ['http', 'https', 'socks4', 'socks5'];
const HOST = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*$|^\d{1,3}(?:\.\d{1,3}){3}$|^\[[0-9a-f:.]+\]$/i;

/** `proxy.empresa:8080`, `http://10.0.0.1:3128` ou `socks5://proxy:1080` → o endereço completo. Usuário e senha no endereço são recusados: ficariam num arquivo aberto. */
export function parseProxyUrl(raw: string): { url: string } | { error: ProxyUrlError } {
  const s = raw.trim();
  if (!s) return { error: 'empty' };
  if (s.length > 300 || /\s/.test(s)) return { error: 'invalid' };
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(s) ? s : `http://${s}`;
  let u: URL;
  try {
    u = new URL(withScheme);
  } catch {
    return { error: 'invalid' };
  }
  const scheme = u.protocol.slice(0, -1).toLowerCase();
  if (!PROXY_SCHEMES.includes(scheme)) return { error: 'invalid' };
  if (u.username || u.password) return { error: 'credentials' };
  if (!u.hostname || !HOST.test(u.hostname) || (u.pathname !== '/' && u.pathname !== '') || u.search || u.hash) return { error: 'invalid' };
  return { url: `${scheme}://${u.host}` };
}

const BYPASS_ITEM = /^(?:<local>|\*|(?:\*\.|\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)*(?::\d{1,5})?|\d{1,3}(?:\.\d{1,3}){3}(?:\/\d{1,2})?)$/i;

/** As exceções do proxy manual: separadas por vírgula, ponto e vírgula ou espaço. `null` = alguma é inválida. */
export function parseBypass(raw: string): string[] | null {
  const items = raw.split(/[,;\s]+/).filter(Boolean);
  if (items.length > 100) return null;
  return items.every((x) => x.length <= 253 && BYPASS_ITEM.test(x)) ? items : null;
}

/** O que impede gravar a escolha (só o proxy manual tem o que validar): a chave da mensagem, ou `null`. */
export function networkInputError(input: unknown): 'net.proxyRequired' | 'net.badProxy' | 'net.proxyCredentials' | 'net.badBypass' | null {
  const o = input && typeof input === 'object' ? (input as Record<string, unknown>) : {};
  if (o.proxy !== 'manual') return null;
  const p = parseProxyUrl(String(o.proxyUrl ?? ''));
  if ('error' in p) return p.error === 'empty' ? 'net.proxyRequired' : p.error === 'credentials' ? 'net.proxyCredentials' : 'net.badProxy';
  return parseBypass(String(o.bypass ?? '')) === null ? 'net.badBypass' : null;
}

/** Lê o que veio do disco (ou da tela): o que faltar ou não fizer sentido volta ao padrão. */
export function normalizeNetwork(raw: unknown): NetworkSettings {
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const proxy = PROXY_MODES.includes(o.proxy as ProxyMode) ? (o.proxy as ProxyMode) : DEFAULT_NETWORK.proxy;
  const parsed = typeof o.proxyUrl === 'string' ? parseProxyUrl(o.proxyUrl) : { error: 'empty' as const };
  const proxyUrl = 'url' in parsed ? parsed.url : '';
  const bypassList = typeof o.bypass === 'string' ? parseBypass(o.bypass) : [];
  const bypass = (bypassList ?? []).join(', ');
  // manual sem endereço válido não tem como funcionar: vale o do sistema
  return { proxy: proxy === 'manual' && !proxyUrl ? 'system' : proxy, proxyUrl, bypass, systemCerts: o.systemCerts === true };
}

/** A configuração de proxy do Chromium (`session.setProxy`), usada pelas chamadas aos provedores. */
export function chromiumProxy(s: NetworkSettings): { mode: 'system' | 'direct' | 'fixed_servers'; proxyRules?: string; proxyBypassRules?: string } {
  if (s.proxy === 'none') return { mode: 'direct' };
  if (s.proxy === 'manual' && s.proxyUrl) return { mode: 'fixed_servers', proxyRules: s.proxyUrl, proxyBypassRules: (parseBypass(s.bypass) ?? []).join(',') };
  return { mode: 'system' };
}

/** A resposta de `session.resolveProxy` (`PROXY host:porta; DIRECT`) → o endereço do primeiro proxy, ou `null` quando é direto. */
export function pacToProxyUrl(result: string): string | null {
  const first = result.split(';')[0]!.trim();
  const m = /^(PROXY|HTTPS|SOCKS5?|SOCKS4)\s+(\S+)$/i.exec(first);
  if (!m) return null;
  const kind = m[1]!.toUpperCase();
  const scheme = kind === 'PROXY' ? 'http' : kind === 'HTTPS' ? 'https' : kind === 'SOCKS4' || kind === 'SOCKS' ? 'socks4' : 'socks5';
  const p = parseProxyUrl(`${scheme}://${m[2]}`);
  return 'url' in p ? p.url : null;
}

/** As exceções no formato do `no_proxy` do curl (o Git usa o curl): `*.x` vira `.x`, sem porta; `<local>` e `*` não têm equivalente. */
export function curlNoProxy(bypass: string): string {
  return (parseBypass(bypass) ?? [])
    .filter((x) => x !== '<local>' && x !== '*')
    .map((x) => (x.startsWith('*.') ? x.slice(1) : x).replace(/:\d+$/, ''))
    .join(',');
}

/** O proxy do sistema, perguntado por servidor (o PAC pode dizer um para cada): `general` vale para todos; `hosts`, para os que diferem dele. */
export interface SystemProxies {
  general: string | null;
  hosts?: Record<string, string | null>;
}

/** As chaves de configuração do Git que a escolha pede, na ordem em que entram. */
export function gitConfigPairs(s: NetworkSettings, sys: SystemProxies | null, platform: string): Array<[string, string]> {
  const pairs: Array<[string, string]> = [];
  if (s.proxy === 'manual' && s.proxyUrl) pairs.push(['http.proxy', s.proxyUrl]);
  // vazio desliga o proxy no Git (inclusive o de um `.gitconfig`)
  else if (s.proxy === 'none') pairs.push(['http.proxy', '']);
  else if (sys) {
    if (sys.general) pairs.push(['http.proxy', sys.general]);
    for (const [host, url] of Object.entries(sys.hosts ?? {}).sort(([a], [b]) => a.localeCompare(b))) {
      if (url !== sys.general && /^[a-z0-9.:[\]-]+$/i.test(host)) pairs.push([`http.https://${host}/.proxy`, url ?? '']);
    }
  }
  // no Windows o Git usa o OpenSSL com a lista própria; o schannel lê o repositório de certificados do Windows (os da empresa estão lá)
  if (s.systemCerts && platform === 'win32') pairs.push(['http.sslBackend', 'schannel']);
  return pairs;
}

const PROXY_VARS = ['HTTP_PROXY', 'http_proxy', 'HTTPS_PROXY', 'https_proxy', 'ALL_PROXY', 'all_proxy'];
const NO_PROXY_VARS = ['NO_PROXY', 'no_proxy'];

/** As variáveis que a rede controla: o processo principal guarda as de antes de aplicar e as devolve a cada troca. */
export const isNetworkEnvKey = (k: string): boolean => /^GIT_CONFIG_(?:COUNT|KEY_\d+|VALUE_\d+)$/.test(k) || PROXY_VARS.includes(k) || NO_PROXY_VARS.includes(k);

type Env = Record<string, string | undefined>;

/**
 * As variáveis do Git para a escolha, a partir das de antes (`base`, só as de `isNetworkEnvKey`). Entradas `undefined` são para apagar. As chaves
 * novas vão DEPOIS das que já existiam em `GIT_CONFIG_COUNT` (o teste de interface e quem chamou o app podem ter as suas).
 */
export function networkEnv(base: Env, s: NetworkSettings, sys: SystemProxies | null, platform: string): Env {
  const out: Env = { ...base };
  if (s.proxy !== 'system') {
    for (const k of PROXY_VARS) out[k] = undefined;
    for (const k of NO_PROXY_VARS) out[k] = undefined;
  }
  const noProxy = s.proxy === 'manual' ? curlNoProxy(s.bypass) : '';
  if (noProxy) out.NO_PROXY = out.no_proxy = noProxy;
  const pairs = gitConfigPairs(s, sys, platform);
  const n0 = Number(base.GIT_CONFIG_COUNT) || 0;
  pairs.forEach(([k, v], i) => {
    out[`GIT_CONFIG_KEY_${n0 + i}`] = k;
    out[`GIT_CONFIG_VALUE_${n0 + i}`] = v;
  });
  if (pairs.length) out.GIT_CONFIG_COUNT = String(n0 + pairs.length);
  return out;
}

/** Troca, em `target` (o `process.env`), as variáveis da rede pelas de `next`: as que sumiram são apagadas. */
export function applyNetworkEnv(target: Env, next: Env): void {
  for (const k of Object.keys(target)) if (isNetworkEnvKey(k) && !(k in next)) delete target[k];
  for (const [k, v] of Object.entries(next)) {
    if (v === undefined) delete target[k];
    else target[k] = v;
  }
}

/** As variáveis da rede em `env` (o retrato de antes de o app aplicar a sua). */
export const pickNetworkEnv = (env: Env): Env => Object.fromEntries(Object.entries(env).filter(([k]) => isNetworkEnvKey(k)));

/**
 * `certificate-verify-proc` do Chromium sem os certificados do sistema: só aceita o que termina numa autoridade pública conhecida.
 * -3 = vale a verificação do próprio Chromium; -2 = recusa.
 */
export const certVerdict = (systemCerts: boolean, req: { isIssuedByKnownRoot: boolean; verificationResult: string }): -2 | -3 =>
  systemCerts || req.verificationResult !== 'net::OK' || req.isIssuedByKnownRoot ? -3 : -2;
