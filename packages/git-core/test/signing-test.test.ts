// O commit de prova (Configurações > Git): chave SSH de verdade e configuração global isolada. Nada pode ser gravado no repositório da pessoa.
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { testSigning } from '../src/index.js';

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });
const hasSsh = spawnSync('ssh-keygen', ['-?']).error === undefined;

describe.skipIf(!hasSsh)('testSigning', () => {
  let root: string;
  let repo: string;
  let key: string;
  const saved: Record<string, string | undefined> = {};
  const sh = (...a: string[]): string => execFileSync('git', a, { cwd: repo, encoding: 'utf8' }).trim();
  beforeAll(() => {
    root = mkdtempSync(join(tmpdir(), 'gn-sign-'));
    for (const k of ['GIT_CONFIG_GLOBAL', 'GIT_CONFIG_NOSYSTEM']) saved[k] = process.env[k];
    process.env.GIT_CONFIG_GLOBAL = join(root, 'global.gitconfig');
    process.env.GIT_CONFIG_NOSYSTEM = '1';
    key = join(root, 'chave');
    execFileSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-f', key]);
    repo = join(root, 'r');
    execFileSync('git', ['init', '-q', '-b', 'main', repo]);
    for (const [k, v] of [['user.name', 'T'], ['user.email', 't@e.com'], ['gpg.format', 'ssh'], ['user.signingkey', `${key}.pub`], ['core.fsmonitor', 'false']] as const) sh('config', k, v);
  });
  afterAll(() => {
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  });

  it('com a chave certa assina, sem gravar nada no repositório e sem deixar pasta temporária', async () => {
    const before = [sh('count-objects'), readFileSync(join(repo, '.git', 'config'), 'utf8')];
    const left = (): string[] => readdirSync(tmpdir()).filter((n) => n.startsWith('gitnexus-sign-'));
    const temp = left().length;
    expect(await testSigning(repo)).toMatchObject({ ok: true });
    expect([sh('count-objects'), readFileSync(join(repo, '.git', 'config'), 'utf8')]).toEqual(before);
    expect(left().length).toBe(temp);
  });

  it('com uma chave que não existe diz o motivo do Git', async () => {
    writeFileSync(join(root, 'outra.pub'), 'ssh-ed25519 AAAA invalida\n');
    sh('config', 'user.signingkey', join(root, 'nao-existe.pub'));
    const r = await testSigning(repo);
    expect(r.ok).toBe(false);
    expect(r.message.length).toBeGreaterThan(5);
    sh('config', 'user.signingkey', `${key}.pub`);
  });

  it('sem repositório usa a configuração global (aqui, sem chave: falha e explica)', async () => {
    const r = await testSigning(null);
    expect(r.ok).toBe(false);
    expect(r.message).not.toBe('');
  });
});
