import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import {
  DEFAULT_NETWORK,
  applyNetworkEnv,
  certVerdict,
  chromiumProxy,
  curlNoProxy,
  gitConfigPairs,
  networkEnv,
  networkInputError,
  normalizeNetwork,
  pacToProxyUrl,
  parseBypass,
  parseProxyUrl,
  pickNetworkEnv,
  type NetworkSettings,
} from '../src/shared/network';
import { NetworkManager, type NetSession } from '../src/entrypoints/network';

const manual = (proxyUrl: string, bypass = ''): NetworkSettings => ({ ...DEFAULT_NETWORK, proxy: 'manual', proxyUrl, bypass });

describe('rede: endereço do proxy', () => {
  it.each([
    ['proxy.empresa.com.br:8080', 'http://proxy.empresa.com.br:8080'],
    ['http://10.0.0.1:3128', 'http://10.0.0.1:3128'],
    ['HTTPS://Proxy.Empresa:8443/', 'https://proxy.empresa:8443'],
    ['socks5://proxy:1080', 'socks5://proxy:1080'],
    ['  proxy  ', 'http://proxy'],
  ])('%s', (raw, url) => expect(parseProxyUrl(raw)).toEqual({ url }));

  it.each([
    ['', 'empty'],
    ['ftp://proxy:21', 'invalid'],
    ['proxy:8080/caminho', 'invalid'],
    ['pro xy:8080', 'invalid'],
    ['http://ana:segredo@proxy:8080', 'credentials'],
    ['proxy_ruim:8080', 'invalid'],
  ])('recusa %s', (raw, error) => expect(parseProxyUrl(raw)).toEqual({ error }));
});

describe('rede: exceções', () => {
  it('aceita nomes, curingas, IPs e faixas', () => {
    expect(parseBypass('localhost, *.empresa.com.br;10.0.0.0/8 .interno <local> git.x:8443')).toEqual(['localhost', '*.empresa.com.br', '10.0.0.0/8', '.interno', '<local>', 'git.x:8443']);
    expect(parseBypass('')).toEqual([]);
  });
  it('recusa o que não é endereço', () => {
    expect(parseBypass('localhost, http://x')).toBeNull();
    expect(parseBypass('a$b')).toBeNull();
  });
  it('no formato do curl: sem porta, curinga vira ponto, sem <local>', () => {
    expect(curlNoProxy('localhost, *.empresa.com.br, <local>, git.x:8443, *')).toBe('localhost,.empresa.com.br,git.x');
  });
});

describe('rede: validação e leitura', () => {
  it('só o modo manual tem o que validar', () => {
    expect(networkInputError({ proxy: 'system', proxyUrl: 'lixo lixo' })).toBeNull();
    expect(networkInputError({ proxy: 'manual', proxyUrl: '' })).toBe('net.proxyRequired');
    expect(networkInputError({ proxy: 'manual', proxyUrl: 'ftp://x' })).toBe('net.badProxy');
    expect(networkInputError({ proxy: 'manual', proxyUrl: 'http://a:b@x:1' })).toBe('net.proxyCredentials');
    expect(networkInputError({ proxy: 'manual', proxyUrl: 'x:1', bypass: 'http://y' })).toBe('net.badBypass');
    expect(networkInputError({ proxy: 'manual', proxyUrl: 'x:1', bypass: 'y' })).toBeNull();
  });
  it('o que não faz sentido volta ao padrão', () => {
    expect(normalizeNetwork(null)).toEqual(DEFAULT_NETWORK);
    expect(normalizeNetwork({ proxy: 'outro', systemCerts: 'sim' })).toEqual(DEFAULT_NETWORK);
    // manual sem endereço não funciona: fica no do sistema
    expect(normalizeNetwork({ proxy: 'manual', proxyUrl: '' }).proxy).toBe('system');
    expect(normalizeNetwork({ proxy: 'manual', proxyUrl: 'p:1', bypass: 'a;b', systemCerts: true })).toEqual({ proxy: 'manual', proxyUrl: 'http://p:1', bypass: 'a, b', systemCerts: true });
  });
});

describe('rede: Chromium', () => {
  it('proxy da sessão', () => {
    expect(chromiumProxy(DEFAULT_NETWORK)).toEqual({ mode: 'system' });
    expect(chromiumProxy({ ...DEFAULT_NETWORK, proxy: 'none' })).toEqual({ mode: 'direct' });
    expect(chromiumProxy(manual('http://p:1', 'localhost, *.x'))).toEqual({ mode: 'fixed_servers', proxyRules: 'http://p:1', proxyBypassRules: 'localhost,*.x' });
  });
  it('resposta do PAC', () => {
    expect(pacToProxyUrl('DIRECT')).toBeNull();
    expect(pacToProxyUrl('PROXY proxy.empresa:8080; DIRECT')).toBe('http://proxy.empresa:8080');
    expect(pacToProxyUrl('HTTPS p:8443')).toBe('https://p:8443');
    expect(pacToProxyUrl('SOCKS5 s:1080')).toBe('socks5://s:1080');
    expect(pacToProxyUrl('SOCKS s:1080')).toBe('socks4://s:1080');
  });
  it('sem os certificados do sistema, só autoridade pública', () => {
    expect(certVerdict(false, { isIssuedByKnownRoot: true, verificationResult: 'net::OK' })).toBe(-3);
    expect(certVerdict(false, { isIssuedByKnownRoot: false, verificationResult: 'net::OK' })).toBe(-2);
    expect(certVerdict(false, { isIssuedByKnownRoot: false, verificationResult: 'net::ERR_CERT_AUTHORITY_INVALID' })).toBe(-3);
    expect(certVerdict(true, { isIssuedByKnownRoot: false, verificationResult: 'net::OK' })).toBe(-3);
  });
});

describe('rede: Git', () => {
  it('as chaves de cada escolha', () => {
    expect(gitConfigPairs(manual('http://p:1'), null, 'linux')).toEqual([['http.proxy', 'http://p:1']]);
    expect(gitConfigPairs({ ...DEFAULT_NETWORK, proxy: 'none' }, null, 'linux')).toEqual([['http.proxy', '']]);
    expect(gitConfigPairs(DEFAULT_NETWORK, { general: null }, 'win32')).toEqual([]);
    expect(gitConfigPairs({ ...DEFAULT_NETWORK, systemCerts: true }, { general: 'http://pac:8080', hosts: { 'git.interno': null, 'github.com': 'http://pac:8080' } }, 'win32')).toEqual([
      ['http.proxy', 'http://pac:8080'],
      ['http.https://git.interno/.proxy', ''],
      ['http.sslBackend', 'schannel'],
    ]);
    // fora do Windows o Git já usa os certificados do sistema
    expect(gitConfigPairs({ ...DEFAULT_NETWORK, systemCerts: true }, null, 'darwin')).toEqual([]);
  });

  it('as variáveis vão depois das que já existiam e as de proxy saem no manual', () => {
    const base = { GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'core.fsmonitor', GIT_CONFIG_VALUE_0: 'false', HTTPS_PROXY: 'http://velho:1' };
    const env = networkEnv(base, manual('http://p:1', 'localhost, *.x'), null, 'linux');
    expect(env).toMatchObject({ GIT_CONFIG_COUNT: '2', GIT_CONFIG_KEY_0: 'core.fsmonitor', GIT_CONFIG_KEY_1: 'http.proxy', GIT_CONFIG_VALUE_1: 'http://p:1', NO_PROXY: 'localhost,.x' });
    expect('HTTPS_PROXY' in env && env.HTTPS_PROXY === undefined).toBe(true);
    // no do sistema, as variáveis da pessoa ficam
    expect(networkEnv(base, DEFAULT_NETWORK, { general: null }, 'linux')).toEqual(base);
  });

  it('trocar de escolha devolve o ambiente de antes', () => {
    const target: Record<string, string | undefined> = { PATH: '/bin', GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'a.b', GIT_CONFIG_VALUE_0: 'c' };
    const base = pickNetworkEnv(target);
    applyNetworkEnv(target, networkEnv(base, { ...manual('http://p:1'), systemCerts: true }, null, 'win32'));
    expect(target.GIT_CONFIG_COUNT).toBe('3');
    applyNetworkEnv(target, networkEnv(base, DEFAULT_NETWORK, { general: null }, 'win32'));
    expect(target).toEqual({ PATH: '/bin', GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'a.b', GIT_CONFIG_VALUE_0: 'c' });
  });

  it('o git de verdade lê o proxy das variáveis, sem tocar no .gitconfig', () => {
    const home = mkdtempSync(join(tmpdir(), 'gn-net-'));
    try {
      const clean = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^GIT_CONFIG_(COUNT|KEY_|VALUE_)/.test(k)));
      const env = { ...clean, GIT_CONFIG_GLOBAL: join(home, 'cfg'), GIT_CONFIG_NOSYSTEM: '1' };
      applyNetworkEnv(env, networkEnv(pickNetworkEnv(env), manual('http://proxy.empresa:8080'), null, 'win32'));
      const get = (key: string) => execFileSync('git', ['config', '--get', key], { env, encoding: 'utf8', cwd: home }).trim();
      expect(get('http.proxy')).toBe('http://proxy.empresa:8080');
      applyNetworkEnv(env, networkEnv(pickNetworkEnv(clean), { ...DEFAULT_NETWORK, systemCerts: true }, { general: 'http://pac:3128', hosts: { 'git.interno': null } }, 'win32'));
      expect(get('http.sslBackend')).toBe('schannel');
      expect(execFileSync('git', ['config', '--get-urlmatch', 'http.proxy', 'https://git.interno/a/b.git'], { env, encoding: 'utf8', cwd: home }).trim()).toBe('');
      expect(execFileSync('git', ['config', '--get-urlmatch', 'http.proxy', 'https://github.com/a/b.git'], { env, encoding: 'utf8', cwd: home }).trim()).toBe('http://pac:3128');
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });
});

describe('rede: NetworkManager', () => {
  const dir = mkdtempSync(join(tmpdir(), 'gn-netm-'));
  afterAll(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));

  function fakeSession(pac: Record<string, string> = {}) {
    const calls: { proxy: unknown[]; verify: Array<unknown> } = { proxy: [], verify: [] };
    const ses: NetSession = {
      setProxy: async (c) => void calls.proxy.push(c),
      resolveProxy: async (url) => pac[url] ?? 'DIRECT',
      setCertificateVerifyProc: (p) => void calls.verify.push(p),
    };
    return { ses, calls };
  }

  it('aplica, grava e reinicia o worker só quando o ambiente do Git muda', async () => {
    const file = join(dir, 'network.json');
    const { ses, calls } = fakeSession({ 'https://github.com/': 'PROXY pac:8080', 'https://git.interno/': 'DIRECT' });
    const env: Record<string, string | undefined> = { PATH: '/bin' };
    let restarts = 0;
    const m = new NetworkManager({ file, session: () => ses, hosts: () => ['git.interno'], onGitEnvChanged: () => restarts++, env, platform: 'linux', log: () => {} });
    await m.apply();
    expect(m.state().systemProxy).toBe('http://pac:8080');
    expect(env.GIT_CONFIG_VALUE_0).toBe('http://pac:8080');
    expect(env.GIT_CONFIG_KEY_1).toBe('http.https://git.interno/.proxy');
    expect(restarts).toBe(1);
    expect(calls.proxy.at(-1)).toEqual({ mode: 'system' });
    expect(typeof calls.verify.at(-1)).toBe('function');

    await m.apply();
    expect(restarts).toBe(1);

    const s = await m.set({ proxy: 'manual', proxyUrl: 'proxy.empresa:3128', bypass: 'localhost', systemCerts: true });
    expect(s.settings).toEqual({ proxy: 'manual', proxyUrl: 'http://proxy.empresa:3128', bypass: 'localhost', systemCerts: true });
    expect(s.systemProxy).toBeNull();
    expect(env).toMatchObject({ GIT_CONFIG_COUNT: '1', GIT_CONFIG_VALUE_0: 'http://proxy.empresa:3128', NO_PROXY: 'localhost' });
    expect(calls.verify.at(-1)).toBeNull();
    expect(restarts).toBe(2);
    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual(s.settings);

    // a escolha gravada volta na próxima abertura
    const again = new NetworkManager({ file, session: () => ses, hosts: () => [], onGitEnvChanged: () => {}, env: {}, platform: 'linux', log: () => {} });
    expect(again.state().settings.proxyUrl).toBe('http://proxy.empresa:3128');
  });

  it('entrada inválida não grava nem aplica', async () => {
    const file = join(dir, 'n2.json');
    writeFileSync(file, '{ lixo', 'utf8');
    const logs: string[] = [];
    const { ses } = fakeSession();
    const m = new NetworkManager({ file, session: () => ses, hosts: () => [], onGitEnvChanged: () => {}, env: {}, platform: 'linux', log: (x) => logs.push(x) });
    expect(m.state().settings).toEqual(DEFAULT_NETWORK);
    expect(logs[0]).toContain('network.json');
    await expect(m.set({ proxy: 'manual', proxyUrl: 'http://a:b@p:1' })).rejects.toThrow();
    expect(readFileSync(file, 'utf8')).toBe('{ lixo');
  });
});
