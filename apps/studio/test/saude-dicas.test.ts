import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { checkHealthTips, hasFsmonitor, onGitCommand, setHealthOption } from '@git-nexus/git-core';
import type { HealthInfo, HealthTip } from '@git-nexus/git-core/pure';
import { createHandlers } from '../src/worker/handlers';

// Boas práticas com git de verdade (#310). A configuração global e o agendador são de mentira: o teste nunca mexe no computador.
let base: string;
let repo: string;
const ENV = ['GIT_CONFIG_GLOBAL', 'GIT_CONFIG_NOSYSTEM', 'GIT_TEST_MAINT_SCHEDULER'] as const;
const saved: Partial<Record<(typeof ENV)[number], string>> = {};
const git = (cwd: string, ...a: string[]): string => execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@t', '-c', 'protocol.file.allow=always', ...a], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
function put(files: Record<string, string>, add = true): void {
  for (const [f, text] of Object.entries(files)) {
    mkdirSync(join(repo, f, '..'), { recursive: true });
    writeFileSync(join(repo, f), text);
  }
  if (!add) return;
  git(repo, 'add', '-f', '.');
  git(repo, 'commit', '-q', '-m', 'x');
}
const tips = (path = repo): Promise<HealthTip[]> => checkHealthTips(path, new AbortController().signal);
const tip = async (id: HealthTip['id'], path = repo): Promise<HealthTip | undefined> => (await tips(path)).find((x) => x.id === id);

beforeEach(() => {
  base = realpathSync.native(mkdtempSync(join(tmpdir(), 'gitnexus-dicas-')));
  for (const k of ENV) saved[k] = process.env[k];
  process.env.GIT_CONFIG_GLOBAL = join(base, 'global.gitconfig');
  writeFileSync(process.env.GIT_CONFIG_GLOBAL, '');
  process.env.GIT_CONFIG_NOSYSTEM = '1'; // nem a do sistema: o instalador do Git pode ter ligado alguma opção
  // os agendadores que o Git conhece, todos trocados por um comando que não faz nada
  process.env.GIT_TEST_MAINT_SCHEDULER = ['schtasks', 'launchctl', 'crontab', 'systemctl'].map((s) => `${s}:true`).join(',');
  repo = join(base, 'repo');
  mkdirSync(repo);
  git(repo, 'init', '-q', '-b', 'main');
  put({ 'a.txt': 'a\n' });
});
afterEach(() => {
  for (const k of ENV) if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k];
  rmSync(base, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

describe('o que olhar', () => {
  it('repositório em ordem: nenhum aviso, só as opções', async () => {
    const ids = (await tips()).map((x) => x.id);
    expect(ids.filter((x) => !['fsmonitor', 'untrackedCache', 'maintenance'].includes(x))).toEqual([]);
    expect(ids).toEqual(expect.arrayContaining(['untrackedCache', 'maintenance']));
  });
  it('pasta gerada sem .gitignore; com ele, não avisa', async () => {
    put({ 'node_modules/x/index.js': '1' }, false);
    expect(await tip('ignore')).toEqual({ id: 'ignore', sample: 'node_modules' });
    put({ '.gitignore': 'node_modules/\n' }, false);
    expect(await tip('ignore')).toBeUndefined();
  });
  it('arquivos gerados que foram versionados, em qualquer pasta; nomes parecidos não contam', async () => {
    put({ 'src/node_modules_lista.ts': '1', 'dist/app.js': '1', 'docs/target/x.md': '1' });
    expect(await tip('built')).toBeUndefined();
    put({ 'web/node_modules/a.js': '1', 'py/__pycache__/m.pyc': '1', 'Main.class': '1' });
    expect(await tip('built')).toMatchObject({ id: 'built', n: 3, sample: 'Main.class' });
  });
  it('cópia rasa e cópia parcial, e o comando que a tela mostra resolve de verdade', async () => {
    put({ 'b.txt': 'b\n' });
    put({ 'c.txt': 'c\n' });
    git(repo, 'config', 'uploadpack.allowFilter', 'true');
    const url = `file://${repo.startsWith('/') ? '' : '/'}${repo.replace(/\\/g, '/')}`;
    git(base, 'clone', '-q', '--depth', '1', url, 'raso');
    expect((await tips(join(base, 'raso'))).map((x) => x.id)).toContain('shallow');
    git(join(base, 'raso'), 'fetch', '-q', '--unshallow');
    expect((await tips(join(base, 'raso'))).map((x) => x.id)).not.toContain('shallow');

    git(base, 'clone', '-q', '--filter=blob:none', '--no-checkout', url, 'parcial');
    const parcial = join(base, 'parcial');
    const missing = (): number => git(parcial, 'rev-list', '--objects', '--all', '--missing=print').split('\n').filter((l) => l.startsWith('?')).length;
    expect([(await tips(parcial)).some((x) => x.id === 'partial'), missing() > 0]).toEqual([true, true]);
    git(parcial, 'fetch', '-q', '--refetch', '--no-filter');
    expect(missing()).toBe(0);
  }, 60_000);
  it('só lê', async () => {
    const commands: { readOnly: boolean; command: string }[] = [];
    const off = onGitCommand((e) => commands.push(e));
    await tips();
    off();
    expect(commands.filter((c) => !c.readOnly)).toEqual([]);
  });
  it('repositório vazio não quebra', async () => {
    mkdirSync(join(base, 'vazio'));
    git(join(base, 'vazio'), 'init', '-q');
    expect((await tips(join(base, 'vazio'))).some((x) => x.id === 'untrackedCache')).toBe(true);
  });
});

describe('ligar e desligar', () => {
  it('cache de arquivos novos: só neste repositório', async () => {
    expect(await tip('untrackedCache')).toEqual({ id: 'untrackedCache', on: false });
    await setHealthOption(repo, 'untrackedCache', true);
    expect(await tip('untrackedCache')).toEqual({ id: 'untrackedCache', on: true });
    await setHealthOption(repo, 'untrackedCache', false);
    expect(await tip('untrackedCache')).toEqual({ id: 'untrackedCache', on: false });
    expect(readFileSync(process.env.GIT_CONFIG_GLOBAL!, 'utf8')).toBe('');
  });
  it('vigia de arquivos: só onde o Git tem; um programa da pessoa não é trocado', async () => {
    expect([hasFsmonitor('C:\\x', 'win32'), hasFsmonitor('/x', 'darwin'), hasFsmonitor('/x', 'linux'), hasFsmonitor('\\\\wsl$\\Ubuntu\\x', 'win32')]).toEqual([true, true, false, false]);
    if (!hasFsmonitor(repo)) {
      await expect(setHealthOption(repo, 'fsmonitor', true)).rejects.toThrow();
      return;
    }
    await setHealthOption(repo, 'fsmonitor', true);
    expect(git(repo, 'config', '--local', 'core.fsmonitor')).toBe('true');
    await setHealthOption(repo, 'fsmonitor', false);
    expect(await tip('fsmonitor')).toEqual({ id: 'fsmonitor', on: false });
    git(repo, 'config', '--local', 'core.fsmonitor', '.git/hooks/meu-vigia');
    expect(await tip('fsmonitor')).toEqual({ id: 'fsmonitor', on: true, custom: true });
  });
  it('manutenção: liga e desliga só para este repositório', async () => {
    const outro = join(base, 'outro');
    mkdirSync(outro);
    git(outro, 'init', '-q');
    await setHealthOption(outro, 'maintenance', true);
    expect(await tip('maintenance')).toEqual({ id: 'maintenance', on: false });
    await setHealthOption(repo, 'maintenance', true);
    expect(await tip('maintenance')).toEqual({ id: 'maintenance', on: true });
    await setHealthOption(repo, 'maintenance', false);
    expect([await tip('maintenance'), await tip('maintenance', outro)]).toEqual([{ id: 'maintenance', on: false }, { id: 'maintenance', on: true }]);
  }, 30_000);
  it('opção desconhecida é recusada', async () => {
    await expect(setHealthOption(repo, 'core.sshCommand' as never, true)).rejects.toThrow();
    expect(git(repo, 'config', '--local', '--list')).not.toContain('sshcommand');
  });
  it('a medida guarda as dicas, e mudar uma opção as atualiza sem analisar de novo', async () => {
    const h = createHandlers(join(base, 'dados'));
    const first = (await h.analyzeHealth(repo)) as HealthInfo;
    expect(first.tips?.some((x) => x.id === 'untrackedCache' && !x.on)).toBe(true);
    const next = (await h.setHealthOption(repo, 'untrackedCache', true)) as HealthInfo;
    expect([next.at, next.tips?.find((x) => x.id === 'untrackedCache')]).toEqual([first.at, { id: 'untrackedCache', on: true }]);
    expect(await h.getHealth(repo)).toEqual(next);
  }, 30_000);
});
