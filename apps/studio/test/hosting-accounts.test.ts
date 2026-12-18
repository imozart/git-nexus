import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ProviderKind } from '@git-nexus/git-core';
import { HostingService, type TokenStore } from '../src/worker/hosting-service';
import {
  accountDetail,
  accountStatus,
  daysLeft,
  githubExpiry,
  githubScopes,
  gitlabExpiry,
  kindLabelKey,
  parseServer,
  primaryAction,
  sortAccounts,
  type AccountMeta,
  type HostingAccount,
} from '../src/shared/hosting-accounts';

// Contas de GitHub e GitLab nas Configurações (#420): a regra pura (servidor digitado, situação, linha de detalhe, validade) e o serviço contra um
// provedor simulado (conectar sem repositório, testar, desconectar; o token nunca volta).

const NOW = Date.parse('2026-12-17T12:00:00Z');
const inDays = (n: number) => new Date(NOW + n * 86_400_000).toISOString();

describe('parseServer', () => {
  it('aceita nome, nome com porta e endereço; descarta caminho, barra e usuário', () => {
    expect(parseServer('github.com')).toEqual({ host: 'github.com', scheme: 'https' });
    expect(parseServer('  GitLab.Empresa.com.br ')).toEqual({ host: 'gitlab.empresa.com.br', scheme: 'https' });
    expect(parseServer('https://ghe.empresa.com.br/')).toEqual({ host: 'ghe.empresa.com.br', scheme: 'https' });
    expect(parseServer('https://ana@ghe.empresa.com.br/org/repo')).toEqual({ host: 'ghe.empresa.com.br', scheme: 'https' });
    expect(parseServer('http://10.0.0.5:8080')).toEqual({ host: '10.0.0.5:8080', scheme: 'http' });
    expect(parseServer('git.local:8443')).toEqual({ host: 'git.local:8443', scheme: 'https' });
  });
  it('recusa vazio, espaço e outro protocolo', () => {
    for (const s of ['', '   ', 'git hub.com', 'ssh://git@github.com', 'ftp://x.com', 'https://']) expect(parseServer(s), s).toBeNull();
  });
});

describe('situação da conta', () => {
  it('na ordem de quem precisa de ação', () => {
    expect(accountStatus({ error: 'auth', expiresAt: inDays(30) }, NOW)).toBe('invalid');
    expect(accountStatus({ expiresAt: inDays(-1) }, NOW)).toBe('expired');
    expect(accountStatus({ expiresAt: inDays(6) }, NOW)).toBe('expiring');
    expect(accountStatus({ expiresAt: inDays(7) }, NOW)).toBe('expiring');
    expect(accountStatus({ expiresAt: inDays(8) }, NOW)).toBe('connected');
    expect(accountStatus({ error: 'offline' }, NOW)).toBe('unreachable');
    expect(accountStatus({ expiresAt: null }, NOW)).toBe('connected');
    expect(accountStatus({}, NOW)).toBe('connected');
  });
  it('o botão: Renovar quando o token não serve ou vence logo; Testar nos outros casos', () => {
    expect(['invalid', 'expired', 'expiring', 'unreachable', 'connected'].map((s) => primaryAction(s as never))).toEqual(['renew', 'renew', 'renew', 'test', 'test']);
  });
  it('dias até vencer arredondam para cima; sem data, null', () => {
    expect(daysLeft(inDays(0.2), NOW)).toBe(1);
    expect(daysLeft(inDays(-0.5), NOW)).toBe(-0);
    expect(daysLeft(undefined, NOW)).toBeNull();
    expect(daysLeft('não é data', NOW)).toBeNull();
  });
  it('a lista: quem precisa de ação primeiro, depois pelo servidor', () => {
    const a = (host: string, m: AccountMeta = {}): HostingAccount => ({ host, secure: true, ...m });
    const list = [a('github.com'), a('b.empresa', { expiresAt: inDays(3) }), a('a.empresa'), a('c.empresa', { error: 'auth' })];
    expect(sortAccounts(list, NOW).map((x) => x.host)).toEqual(['c.empresa', 'b.empresa', 'a.empresa', 'github.com']);
  });
});

describe('linha de detalhe e tipo de servidor', () => {
  it('o tipo pelo servidor', () => {
    expect(kindLabelKey('github', 'github.com')).toBe('acc.kind.github');
    expect(kindLabelKey('github', 'ghe.empresa.com.br')).toBe('acc.kind.ghe');
    expect(kindLabelKey('gitlab', 'gitlab.com')).toBe('acc.kind.gitlab');
    expect(kindLabelKey('gitlab', 'gitlab.empresa.com.br:8443')).toBe('acc.kind.gitlabOwn');
    expect(kindLabelKey(undefined, 'x')).toBe('acc.kind.unknown');
  });
  it('conta, instância própria com versão, onde o token fica e a validade', () => {
    const keys = (a: HostingAccount) => accountDetail(a, NOW).map((p) => p.key + (p.params ? JSON.stringify(p.params) : ''));
    expect(keys({ host: 'github.com', kind: 'github', login: 'ana', secure: true, expiresAt: inDays(6) })).toEqual(['acc.detail.login{"login":"ana"}', 'acc.detail.secure', 'acc.detail.expiresIn{"n":6}']);
    expect(keys({ host: 'gitlab.empresa', kind: 'gitlab', login: 'anunes', version: '17.2.1', secure: false, expiresAt: null })).toEqual([
      'acc.detail.login{"login":"anunes"}',
      'acc.kind.gitlabOwnVersion{"version":"17.2.1"}',
      'acc.detail.memory',
      'acc.detail.noExpiry',
    ]);
    expect(keys({ host: 'ghe.x', kind: 'github', secure: true, expiresAt: inDays(1) })).toEqual(['acc.kind.ghe', 'acc.detail.secure', 'acc.detail.expiresTomorrow']);
    expect(keys({ host: 'github.com', kind: 'github', secure: true, expiresAt: inDays(-2) })).toEqual(['acc.detail.secure', 'acc.detail.expired']);
  });
});

describe('validade e escopos que o provedor manda', () => {
  it('GitHub: cabeçalho de validade em UTC ou com fuso; escopos', () => {
    expect(githubExpiry('2027-01-31 12:00:00 UTC')).toBe('2027-01-31T12:00:00.000Z');
    expect(githubExpiry('2027-01-31 12:00:00 -0300')).toBe('2027-01-31T15:00:00.000Z');
    expect(githubExpiry(null)).toBeUndefined();
    expect(githubExpiry('amanhã')).toBeUndefined();
    expect(githubScopes('repo, read:org')).toEqual(['repo', 'read:org']);
    expect(githubScopes('')).toBeUndefined();
  });
  it('GitLab: vence no fim do dia; null = não vence', () => {
    expect(gitlabExpiry('2027-01-31')).toBe('2027-01-31T23:59:59.000Z');
    expect(gitlabExpiry(null)).toBeNull();
    expect(gitlabExpiry(42)).toBeUndefined();
  });
});

class MemStore implements TokenStore {
  tokens = new Map<string, string>();
  kinds = new Map<string, ProviderKind>();
  metas = new Map<string, AccountMeta>();
  getToken = async (h: string) => this.tokens.get(h);
  setToken = async (h: string, t: string) => void this.tokens.set(h, t);
  removeToken = async (h: string) => void this.tokens.delete(h);
  getKind = async (h: string) => this.kinds.get(h);
  setKind = async (h: string, k: ProviderKind) => void this.kinds.set(h, k);
  secure = () => true;
  hosts = () => [...this.tokens.keys()].sort();
  getMeta = async (h: string) => this.metas.get(h) ?? {};
  setMeta = async (h: string, m: AccountMeta) => void this.metas.set(h, m);
}

let server: Server;
let host = '';
/** O token que o servidor aceita agora (troca no meio de um teste para simular o token revogado). */
const valid = new Set(['Bearer gh-ok', 'gl-ok']);

beforeAll(async () => {
  server = createServer((req, res) => {
    const auth = (req.headers.authorization ?? (req.headers['private-token'] as string | undefined)) as string | undefined;
    const send = (data: unknown, status = 200, headers: Record<string, string> = {}) => {
      res.writeHead(status, { 'Content-Type': 'application/json', ...headers });
      res.end(JSON.stringify(data));
    };
    if (!auth || !valid.has(auth)) return send({ message: 'Bad credentials' }, 401);
    const u = req.url!;
    if (u === '/api/v3/user') return send({ login: 'ana-nunes' }, 200, { 'github-authentication-token-expiration': '2026-12-23 12:00:00 UTC', 'x-oauth-scopes': 'repo, read:org' });
    if (u === '/api/v3/meta') return send({ installed_version: '3.12.4' });
    if (u === '/api/v4/user') return send({ username: 'anunes' });
    if (u === '/api/v4/personal_access_tokens/self') return send({ expires_at: '2027-06-30', scopes: ['read_api'] });
    if (u === '/api/v4/version') return send({ version: '17.2.1-ee' });
    return send({ message: 'Not Found' }, 404);
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  host = `127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => server.close());

describe('HostingService: contas', () => {
  it('conecta um GitHub Enterprise sem repositório: guarda a conta, a validade, os escopos e a versão; nunca devolve o token', async () => {
    const store = new MemStore();
    const svc = new HostingService(store, fetch, () => NOW);
    const acc = await svc.connectAccount({ server: `http://${host}/`, kind: 'github', token: 'gh-ok' });
    expect(acc).toMatchObject({ host, kind: 'github', scheme: 'http', login: 'ana-nunes', expiresAt: '2026-12-23T12:00:00.000Z', scopes: ['repo', 'read:org'], version: '3.12.4', secure: true, checkedAt: NOW });
    expect(JSON.stringify(acc)).not.toContain('gh-ok');
    expect(store.tokens.get(host)).toBe('gh-ok');
    expect(accountStatus(acc, NOW)).toBe('expiring');
    expect(JSON.stringify(await svc.accounts())).not.toContain('gh-ok');
    expect((await svc.accounts()).map((a) => a.host)).toEqual([host]);
  });

  it('GitLab: a validade vem de /personal_access_tokens/self e a versão sem o sufixo', async () => {
    const svc = new HostingService(new MemStore(), fetch, () => NOW);
    const acc = await svc.connectAccount({ server: `http://${host}`, kind: 'gitlab', token: 'gl-ok' });
    expect(acc).toMatchObject({ kind: 'gitlab', login: 'anunes', expiresAt: '2027-06-30T23:59:59.000Z', scopes: ['read_api'], version: '17.2.1' });
  });

  it('token errado ou servidor inválido: nada é guardado, e a mensagem não traz o token', async () => {
    const store = new MemStore();
    const svc = new HostingService(store, fetch, () => NOW);
    await expect(svc.connectAccount({ server: `http://${host}`, kind: 'github', token: 'tok-errado' })).rejects.toThrow(/Token inválido|Invalid/);
    await expect(svc.connectAccount({ server: `http://${host}`, kind: 'github', token: 'tok-errado' })).rejects.not.toThrow(/tok-errado/);
    await expect(svc.connectAccount({ server: 'não é servidor', kind: 'github', token: 'gh-ok' })).rejects.toThrow();
    await expect(svc.connectAccount({ server: `http://${host}`, kind: 'github', token: 'com espaço' })).rejects.toThrow();
    expect(store.tokens.size).toBe(0);
    expect(store.metas.size).toBe(0);
  });

  it('Testar: dá certo, depois o token é revogado (fica "inválido", sem exceção) e Renovar volta a valer', async () => {
    const store = new MemStore();
    let now = NOW;
    const svc = new HostingService(store, fetch, () => now);
    await svc.connectAccount({ server: `http://${host}`, kind: 'github', token: 'gh-ok' });
    now += 1000;
    const ok = await svc.testAccount(host);
    expect(ok).toMatchObject({ ok: true, account: { login: 'ana-nunes', checkedAt: now, scheme: 'http' } });
    expect(ok.account.error).toBeUndefined();
    valid.delete('Bearer gh-ok');
    try {
      const bad = await svc.testAccount(host);
      expect(bad.ok).toBe(false);
      expect(bad.account.error).toBe('auth');
      expect(bad.account.login).toBe('ana-nunes'); // o que se sabia continua
      expect(accountStatus(bad.account, now)).toBe('invalid');
      expect(bad.message).not.toContain('gh-ok');
    } finally {
      valid.add('Bearer gh-ok');
    }
    // Renovar manda o endereço com o esquema guardado (a tela monta `http://host` para um servidor http)
    const renewed = await svc.connectAccount({ server: `http://${host}`, kind: 'github', token: 'gh-ok' });
    expect(renewed).toMatchObject({ scheme: 'http', login: 'ana-nunes' });
    expect(renewed.error).toBeUndefined();
  });

  it('Testar sem conta é erro; desconectar apaga o token e o que se sabia', async () => {
    const store = new MemStore();
    const svc = new HostingService(store, fetch, () => NOW);
    await expect(svc.testAccount('nada.com')).rejects.toThrow();
    await svc.connectAccount({ server: `http://${host}`, kind: 'gitlab', token: 'gl-ok' });
    await svc.disconnectAccount(host.toUpperCase());
    expect(store.tokens.size).toBe(0);
    expect(await store.getMeta(host)).toEqual({});
    expect(await svc.accounts()).toEqual([]);
  });

  it('servidor fora do ar: o teste anota "sem resposta" e não apaga a conta', async () => {
    const store = new MemStore();
    const svc = new HostingService(store, fetch, () => NOW);
    await store.setToken('127.0.0.1:1', 'gh-ok');
    await store.setKind('127.0.0.1:1', 'github');
    await store.setMeta('127.0.0.1:1', { scheme: 'http', login: 'ana' });
    const r = await svc.testAccount('127.0.0.1:1');
    expect(r).toMatchObject({ ok: false, account: { error: 'offline', login: 'ana' } });
    expect(accountStatus(r.account, NOW)).toBe('unreachable');
    expect(store.tokens.size).toBe(1);
  });
});
