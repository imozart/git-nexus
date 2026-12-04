import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { deleteBranches, listCleanableBranches, onGitCommand, restoreBranches, type CleanupCandidate, type CleanupTarget } from '../src/index.js';

// Limpar branches mergeadas (#297) com Git de verdade e um remoto "bare" local: classificar, proteger, apagar, relatório e restaurar.
let base: string;
let repo: string;
let bare: string;
const git = (cwd: string, ...a: string[]): string =>
  execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', '-c', 'core.autocrlf=false', ...a], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const bareGit = (...a: string[]): string => git(base, `--git-dir=${bare}`, ...a);
function commit(file: string, text: string, msg = file): void {
  writeFileSync(join(repo, file), text);
  git(repo, 'add', '.');
  git(repo, 'commit', '-q', '-m', msg);
}
const sha = (ref: string): string => git(repo, 'rev-parse', ref);
/** O SHA da branch no servidor, ou vazio se ela não existe lá. */
const remoteSha = (name: string): string => {
  try {
    return bareGit('rev-parse', '-q', '--verify', `refs/heads/${name}`);
  } catch {
    return '';
  }
};
const has = (ref: string): boolean => {
  try {
    git(repo, 'rev-parse', '-q', '--verify', ref);
    return true;
  } catch {
    return false;
  }
};
const by = (list: CleanupCandidate[], kind: 'local' | 'remote', name: string): CleanupCandidate => list.find((b) => b.kind === kind && b.name === name)!;
const target = (b: CleanupCandidate): CleanupTarget => ({ kind: b.kind, name: b.name, ...(b.remote ? { remote: b.remote } : {}), sha: b.sha, reason: b.reason ?? 'merged' });

beforeAll(() => {
  base = realpathSync.native(mkdtempSync(join(tmpdir(), 'gitnexus-limpeza-')));
  bare = join(base, 'remoto.git');
  repo = join(base, 'repo');
  git(base, 'init', '-q', '--bare', '-b', 'main', bare);
  git(base, 'clone', '-q', bare, repo);
  commit('a.txt', 'um\n');
  git(repo, 'push', '-q', '-u', 'origin', 'main');
  git(repo, 'remote', 'set-head', 'origin', 'main');
  const branch = (name: string, ...files: string[]): void => {
    git(repo, 'switch', '-q', '-c', name, 'main');
    for (const f of files) commit(f, `${name} ${f}\n`);
    git(repo, 'switch', '-q', 'main');
  };
  // mergeada por merge commit, por squash e por rebase (os commits copiados para a main); uma que não entrou; uma protegida; uma em outro worktree
  branch('feat/merge', 'm1.txt');
  git(repo, 'merge', '-q', '--no-ff', '-m', 'merge feat/merge', 'feat/merge');
  branch('feat/squash', 's1.txt', 's2.txt');
  git(repo, 'merge', '-q', '--squash', 'feat/squash');
  git(repo, 'commit', '-q', '-m', 'squash feat/squash');
  branch('feat/rebase', 'r1.txt', 'r2.txt');
  // a main anda antes: sem isso, numa máquina rápida a cópia sai no mesmo segundo e é o MESMO commit (mesmo SHA), e a branch fica "mergeada"
  commit('base-anda.txt', 'outra coisa\n');
  git(repo, 'cherry-pick', 'main..feat/rebase');
  expect(git(repo, 'rev-parse', 'main')).not.toBe(git(repo, 'rev-parse', 'feat/rebase'));
  branch('feat/aberta', 'x.txt');
  branch('release/1.0', 'rel.txt');
  git(repo, 'merge', '-q', '--no-ff', '-m', 'merge release', 'release/1.0');
  branch('feat/wt', 'wt.txt');
  git(repo, 'merge', '-q', '--no-ff', '-m', 'merge wt', 'feat/wt');
  git(repo, 'worktree', 'add', '-q', join(base, 'wt'), 'feat/wt');
  // a que foi publicada e apagada no servidor (fica "gone"), com um commit que agora só existe aqui
  branch('feat/sumiu', 'g.txt');
  git(repo, 'push', '-q', '-u', 'origin', 'feat/sumiu');
  bareGit('branch', '-D', 'feat/sumiu');
  git(repo, 'push', '-q', 'origin', 'main', 'feat/merge', 'feat/squash', 'feat/aberta', 'release/1.0');
}, 60_000);
afterAll(() => rmSync(base, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));

describe('a prévia', () => {
  it('classifica cada uma, e bate com git branch --merged e git cherry', async () => {
    const commands: { readOnly: boolean; command: string }[] = [];
    const off = onGitCommand((e) => commands.push(e));
    const l = await listCleanableBranches(repo, { scope: 'both', includeSquashed: true, prune: false });
    off();
    expect(l.base).toBe('origin/main');
    const locals = Object.fromEntries(l.branches.filter((b) => b.kind === 'local').map((b) => [b.name, b.reason]));
    expect(locals).toEqual({ 'feat/aberta': null, 'feat/merge': 'merged', 'feat/rebase': 'equivalent', 'feat/squash': 'equivalent', 'feat/sumiu': null, 'feat/wt': 'merged', main: 'merged', 'release/1.0': 'merged' });
    // oráculo: o que o próprio Git diz
    const merged = git(repo, 'branch', '--merged', 'origin/main', '--format=%(refname:short)').split('\n').sort();
    expect(Object.keys(locals).filter((n) => locals[n] === 'merged').sort()).toEqual(merged);
    expect(git(repo, 'cherry', 'origin/main', 'feat/rebase').split('\n').every((x) => x.startsWith('-'))).toBe(true);
    expect(git(repo, 'cherry', 'origin/main', 'feat/squash').split('\n').every((x) => x.startsWith('+'))).toBe(true); // o squash só aparece comparando o conteúdo
    expect(commands.every((c) => c.readOnly)).toBe(true);
  }, 30_000);
  it('sem "squash ou rebase", as equivalentes ficam de fora', async () => {
    const l = await listCleanableBranches(repo, { scope: 'local', includeSquashed: false });
    expect([by(l.branches, 'local', 'feat/squash').reason, by(l.branches, 'local', 'feat/rebase').reason]).toEqual([null, null]);
  });
  it('protegidas e em uso nunca são seguras; commit não publicado vem com alerta', async () => {
    const l = await listCleanableBranches(repo, { scope: 'both', includeSquashed: true, protected: ['feat/merge'] });
    const b = (kind: 'local' | 'remote', n: string) => [by(l.branches, kind, n).block, by(l.branches, kind, n).safe];
    expect(b('local', 'main')).toEqual(['current', false]);
    expect(b('local', 'release/1.0')).toEqual(['protected', false]);
    expect(b('local', 'feat/wt')).toEqual(['worktree', false]);
    expect(b('local', 'feat/merge')).toEqual(['protected', false]); // a lista do time
    expect(b('remote', 'main')).toEqual(['base', false]);
    expect(b('remote', 'feat/merge')).toEqual(['protected', false]);
    expect(b('local', 'feat/squash')).toEqual([null, true]);
    expect(b('remote', 'feat/squash')).toEqual([null, true]);
    // rebase: o conteúdo já está na base, mas os commits dela (com outros SHA) nunca foram publicados
    expect([by(l.branches, 'local', 'feat/rebase').unpublished, by(l.branches, 'local', 'feat/rebase').safe]).toEqual([2, false]);
    expect(by(l.branches, 'remote', 'feat/aberta').reason).toBeNull();
  });
  it('fetch --prune acha a local cujo upstream sumiu; o commit dela só existe aqui, então vem com alerta', async () => {
    const l = await listCleanableBranches(repo, { scope: 'local', includeSquashed: true, prune: true });
    expect(l.pruneError).toBeUndefined();
    const g = by(l.branches, 'local', 'feat/sumiu');
    expect([g.reason, g.unpublished, g.safe]).toEqual(['gone', 1, false]);
  });
  it('base escolhida, base que não existe e remoto que não existe', async () => {
    expect((await listCleanableBranches(repo, { scope: 'local', includeSquashed: false, base: 'main' })).base).toBe('main');
    await expect(listCleanableBranches(repo, { scope: 'local', includeSquashed: false, base: 'nada' })).rejects.toThrow(/Não achei a base nada/);
    await expect(listCleanableBranches(repo, { scope: 'remote', includeSquashed: false, remote: 'outro' })).rejects.toThrow(/O remoto outro não existe/);
  });
});

describe('apagar, o relatório e restaurar', () => {
  it('o relatório é gravado antes da primeira exclusão, e o comando de cada linha traz a branch de volta no mesmo SHA', async () => {
    const l = await listCleanableBranches(repo, { scope: 'both', includeSquashed: true });
    const chosen = [by(l.branches, 'local', 'feat/merge'), by(l.branches, 'local', 'feat/squash'), by(l.branches, 'remote', 'feat/merge'), by(l.branches, 'remote', 'feat/squash')];
    const before = chosen.map((b) => b.sha);
    const reportPath = join(base, 'dados', 'branch-cleanup', 'repo', 'r1.md');
    let reportFirst: boolean | null = null;
    const run = await deleteBranches(repo, chosen.map(target), {
      reportPath,
      base: l.base,
      onProgress: () => {
        reportFirst ??= existsSync(reportPath) && !has('refs/heads/feat/merge') ? true : existsSync(reportPath);
      },
    });
    expect(reportFirst).toBe(true);
    expect(run.results.map((r) => `${r.target.kind}:${r.target.name}:${r.state}`)).toEqual(['local:feat/merge:deleted', 'local:feat/squash:deleted', 'remote:feat/merge:deleted', 'remote:feat/squash:deleted']);
    expect([has('refs/heads/feat/merge'), has('refs/heads/feat/squash'), remoteSha('feat/merge') === '', has('refs/remotes/origin/feat/merge')]).toEqual([false, false, true, false]);
    // cada linha do relatório: o comando funciona como está escrito
    const report = readFileSync(reportPath, 'utf8');
    const cmds = [...report.matchAll(/\| `(git [^`]+)` \|$/gm)].map((m) => m[1]!);
    expect(cmds).toHaveLength(4);
    for (const c of cmds) git(repo, ...c.split(' ').slice(1));
    expect([sha('feat/merge'), sha('feat/squash'), remoteSha('feat/merge'), remoteSha('feat/squash')]).toEqual(before);
  }, 30_000);
  it('restaurar pelo app: mesmo SHA, local e remota; a que já existe não é tocada', async () => {
    const l = await listCleanableBranches(repo, { scope: 'both', includeSquashed: true });
    const chosen = [by(l.branches, 'local', 'feat/merge'), by(l.branches, 'remote', 'feat/merge')].map(target);
    await deleteBranches(repo, chosen, { reportPath: join(base, 'dados', 'r2.md'), base: l.base });
    expect([has('refs/heads/feat/merge'), remoteSha('feat/merge') === '']).toEqual([false, true]);
    const back = await restoreBranches(repo, chosen);
    expect(back.map((r) => r.ok)).toEqual([true, true]);
    expect([sha('feat/merge'), remoteSha('feat/merge')]).toEqual(chosen.map((c) => c.sha));
    const again = await restoreBranches(repo, chosen);
    expect(again.map((r) => [r.ok, r.message])).toEqual([[false, 'já existe uma branch com esse nome'], [false, 'já existe uma branch com esse nome']]);
  }, 30_000);
  it('o Git recusa a que não está mergeada; a que mudou desde a prévia não é apagada, aqui nem no servidor', async () => {
    const l = await listCleanableBranches(repo, { scope: 'both', includeSquashed: true });
    const aberta = by(l.branches, 'local', 'feat/aberta');
    const remota = by(l.branches, 'remote', 'feat/aberta');
    // alguém publica um commit novo na remota, e a local anda
    const other = join(base, 'outro');
    git(base, 'clone', '-q', bare, other);
    git(other, 'switch', '-q', 'feat/aberta');
    writeFileSync(join(other, 'novo.txt'), 'novo\n');
    git(other, 'add', '.');
    git(other, 'commit', '-q', '-m', 'novo');
    git(other, 'push', '-q');
    const run = await deleteBranches(repo, [{ ...target(aberta), reason: 'merged' }, { ...target(remota), reason: 'merged' }], { reportPath: join(base, 'dados', 'r3.md'), base: l.base });
    expect(run.results.map((r) => [r.state, r.message])).toEqual([
      ['refused', 'o Git recusou: ela tem commits que não estão em outra branch'],
      ['changed', 'mudou no servidor desde a prévia: não foi apagada'],
    ]);
    expect([has('refs/heads/feat/aberta'), remoteSha('feat/aberta') !== '']).toEqual([true, true]);
    git(repo, 'branch', '-f', 'feat/merge', 'feat/merge~1');
    const moved = await deleteBranches(repo, [{ kind: 'local', name: 'feat/merge', sha: by(l.branches, 'local', 'feat/merge').sha, reason: 'merged' }], { reportPath: join(base, 'dados', 'r4.md'), base: l.base });
    expect(moved.results[0]!.state).toBe('changed');
    git(repo, 'branch', '-f', 'feat/merge', by(l.branches, 'local', 'feat/merge').sha);
  }, 30_000);
  it('Parar: o relatório sai do mesmo jeito, e nada é apagado', async () => {
    const l = await listCleanableBranches(repo, { scope: 'both', includeSquashed: true });
    const ac = new AbortController();
    ac.abort();
    const reportPath = join(base, 'dados', 'r5.md');
    const run = await deleteBranches(repo, [by(l.branches, 'local', 'feat/merge'), by(l.branches, 'remote', 'feat/merge')].map(target), { reportPath, base: l.base, signal: ac.signal });
    expect(run.results.map((r) => r.state)).toEqual(['stopped', 'stopped']);
    expect([existsSync(reportPath), has('refs/heads/feat/merge'), remoteSha('feat/merge') !== '']).toEqual([true, true, true]);
  });
  it('nome ou SHA inválido: recusa antes de gravar qualquer coisa', async () => {
    const reportPath = join(base, 'dados', 'r6.md');
    await expect(deleteBranches(repo, [{ kind: 'local', name: '-D', sha: 'a'.repeat(40), reason: 'merged' }], { reportPath, base: 'main' })).rejects.toThrow(/Branch inválida/);
    await expect(deleteBranches(repo, [{ kind: 'local', name: 'feat/merge', sha: 'HEAD', reason: 'merged' }], { reportPath, base: 'main' })).rejects.toThrow(/Branch inválida/);
    expect(existsSync(reportPath)).toBe(false);
  });
});
