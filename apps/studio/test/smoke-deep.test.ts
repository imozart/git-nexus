import { execFile } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { smokeDeep, smokeDeepEnabled, type SmokeDeepDeps, type SmokeTokenStore } from '../src/entrypoints/smoke-deep';

// git de verdade; o cofre é falso: "cifra" invertendo o texto e grava no mesmo arquivo que o SecureTokenStore usaria
const realGit: SmokeDeepDeps['git'] = (cwd, args) =>
  new Promise((ok, fail) => execFile('git', args, { cwd }, (err, out, errOut) => (err ? fail(new Error(errOut || err.message)) : ok(out))));
const fakeStore = (enc: (s: string) => string, dec: (s: string) => string) => {
  const files = new Map<string, Record<string, string>>();
  return (file: string): SmokeTokenStore => ({
    async setToken(host, token) {
      const { writeFileSync } = await import('node:fs');
      const d = { ...(files.get(file) ?? {}), [host]: enc(token) };
      files.set(file, d);
      writeFileSync(file, JSON.stringify(d));
    },
    async getToken(host) {
      const v = files.get(file)?.[host];
      return v === undefined ? undefined : dec(v);
    },
    async removeToken(host) {
      delete files.get(file)?.[host];
    },
  });
};
const reverse = (s: string) => [...s].reverse().join('');
const deps = (over: Partial<SmokeDeepDeps> = {}): SmokeDeepDeps => ({
  git: realGit,
  store: fakeStore(reverse, reverse),
  encrypted: () => true,
  backend: () => 'gnome_libsecret',
  ...over,
});

describe('teste de fumaça completo (#319)', () => {
  it('só liga com GITNEXUS_SMOKE_DEEP=1', () => {
    expect(smokeDeepEnabled({})).toBe(false);
    expect(smokeDeepEnabled({ GITNEXUS_SMOKE_DEEP: 'true' })).toBe(false);
    expect(smokeDeepEnabled({ GITNEXUS_SMOKE_DEEP: '1' })).toBe(true);
  });

  it('passa com git que faz commit e um cofre que cifra e devolve o token; imprime a versão do git e o cofre', async () => {
    const logs: string[] = [];
    expect(await smokeDeep(deps(), (m) => logs.push(m))).toBe('');
    expect(logs.join()).toMatch(/git version .*; cofre: gnome_libsecret/);
  }, 30_000);

  it('cada falha diz o motivo', async () => {
    expect(await smokeDeep(deps({ git: async () => Promise.reject(new Error('spawn git ENOENT')) }))).toMatch(/o git não roda: spawn git ENOENT/);
    expect(await smokeDeep(deps({ git: async (cwd, a) => (a.includes('commit') ? Promise.reject(new Error('falhou')) : realGit(cwd, a)) }))).toMatch(/repositório temporário/);
    expect(await smokeDeep(deps({ encrypted: () => false }))).toMatch(/não está disponível/);
    expect(await smokeDeep(deps({ backend: () => 'basic_text' }))).toMatch(/basic_text/);
    expect(await smokeDeep(deps({ store: fakeStore((s) => s, (s) => s) }))).toMatch(/sem criptografia/);
    expect(await smokeDeep(deps({ store: fakeStore(reverse, (s) => s) }))).toMatch(/não voltou igual/);
  }, 60_000);
});
