// Worktrees com interface (issue #302), com Git de verdade e pastas com espaço e acento:
// - listar, criar (branch existente, -b, destacado, PR), bloquear, mover, remover e podar batem com o `git worktree` direto;
// - branch já aberta em outra pasta é recusada dizendo QUAL pasta, e a lista de branches aponta a pasta (o seletor leva até lá);
// - remover com alterações mostra o que se perde (alterados, novos e ignorados) e só vai com a confirmação;
// - caminho inválido dá erro em texto; a pasta principal nunca se remove.
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import {
  addWorktree,
  checkWorktreePath,
  listBranches,
  listWorktrees,
  moveWorktree,
  parseWorktreePorcelain,
  prRefKind,
  previewWorktreePrune,
  previewWorktreeRemoval,
  pruneWorktrees,
  removeWorktree,
  runGit,
  setWorktreeLock,
  suggestWorktreePath,
  trimTrailingSeparators,
  worktreeFolderName,
} from '../src/index.js';

const dirs: string[] = [];
afterAll(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));
const g = (cwd: string, ...a: string[]) => runGit(cwd, a, { check: false });

/** Uma pasta-mãe com espaço e acento, com o repositório dentro. */
async function setup(): Promise<{ base: string; repo: string }> {
  const tmp = realpathSync.native(mkdtempSync(join(tmpdir(), 'gitnexus-wt-')));
  dirs.push(tmp); // a pasta temporária inteira, não só a com acento dentro dela
  const base = join(tmp, 'pasta com espaço e ação');
  mkdirSync(base, { recursive: true });
  const repo = join(base, 'app');
  mkdirSync(repo);
  await g(repo, 'init', '-b', 'main');
  for (const [k, v] of [['user.email', 't@e.com'], ['user.name', 'T'], ['commit.gpgsign', 'false'], ['core.autocrlf', 'false'], ['core.fsmonitor', 'false']]) await g(repo, 'config', k!, v!); // sem fsmonitor: não deixa daemon vivo
  writeFileSync(join(repo, 'a.txt'), 'a\n');
  writeFileSync(join(repo, '.gitignore'), 'build/\n');
  await g(repo, 'add', '-A');
  await g(repo, 'commit', '-q', '-m', 'base');
  await g(repo, 'branch', 'feat');
  await g(repo, 'branch', 'outra');
  await g(repo, 'tag', 'v1');
  return { base, repo };
}

/** O que o Git diz, direto: caminho (no formato do sistema), branch e marcas. */
async function gitSays(repo: string) {
  const r = await g(repo, 'worktree', 'list', '--porcelain');
  return parseWorktreePorcelain(r.stdout).map((e) => ({ path: join(e.path), branch: e.branch, locked: e.locked, prunable: e.prunable !== null, detached: e.detached }));
}
const norm = (p: string) => (process.platform === 'win32' ? p.toLowerCase() : p);

describe('parte pura', () => {
  it('lê o porcelain: principal, branch, destacado, bloqueado com motivo e podável', () => {
    const out = parseWorktreePorcelain(
      'worktree /r\nHEAD aaa\nbranch refs/heads/main\n\nworktree /r-x\nHEAD bbb\ndetached\nlocked "disco\\texterno"\n\nworktree /r-y\nHEAD ccc\nbranch refs/heads/y\nprunable gitdir file points to non-existent location\n\n',
    );
    expect(out.map((e) => [e.path, e.branch, e.detached, e.locked, e.prunable])).toEqual([
      ['/r', 'main', false, null, null],
      ['/r-x', null, true, 'disco\texterno', null],
      ['/r-y', 'y', false, null, 'gitdir file points to non-existent location'],
    ]);
  });

  it('sugere a pasta ao lado do repositório (ou dentro da pasta-base), com nome que serve de pasta', () => {
    expect(suggestWorktreePath('C:\\proj\\tour-app', 'feat/login')).toBe('C:\\proj\\tour-app-feat-login');
    expect(suggestWorktreePath('/home/u/tour-app', 'fix: a b')).toBe('/home/u/tour-app-fix-a-b');
    expect(suggestWorktreePath('/home/u/tour-app', 'x', '/srv/wt/')).toBe('/srv/wt/tour-app-x');
    expect(suggestWorktreePath('\\\\wsl$\\Ubuntu\\home\\u\\app', 'pr-7')).toBe('\\\\wsl$\\Ubuntu\\home\\u\\app-pr-7');
    expect(worktreeFolderName('--.a//b..--')).toBe('a-b');
    expect(worktreeFolderName('***')).toBe('worktree');
  });

  it('tira as barras do fim sem demorar, mesmo com muitas seguidas', () => {
    expect(trimTrailingSeparators('C:\\a\\b\\/')).toBe('C:\\a\\b');
    expect(trimTrailingSeparators('/srv/wt')).toBe('/srv/wt');
    expect(trimTrailingSeparators('///')).toBe('');
    const t0 = Date.now();
    expect(trimTrailingSeparators('a' + '/'.repeat(100_000) + 'b')).toBe('a' + '/'.repeat(100_000) + 'b');
    expect(trimTrailingSeparators('\\'.repeat(100_000))).toBe('');
    expect(Date.now() - t0).toBeLessThan(200);
  });

  it('reconhece o provedor do PR/MR pelo endereço do origin', () => {
    expect(prRefKind('https://github.com/o/r.git')).toBe('github');
    expect(prRefKind('git@github.com:o/r.git')).toBe('github');
    expect(prRefKind('ssh://git@gitlab.empresa.com.br/o/r.git')).toBe('gitlab');
    expect(prRefKind('https://gitlab.com/o/r')).toBe('gitlab');
    expect(prRefKind('https://bitbucket.org/o/r')).toBeNull();
    expect(prRefKind('')).toBeNull();
  });
});

describe('listar e criar', () => {
  it('cria por branch existente, branch nova (-b), destacado; a lista bate com o git direto', async () => {
    const { base, repo } = await setup();
    const a = await addWorktree(repo, { path: join(base, 'app feat'), mode: 'branch', ref: 'feat' });
    const b = await addWorktree(repo, { path: join(base, 'app-nova'), mode: 'new', ref: 'v1', newBranch: 'nova/coisa' });
    const c = await addWorktree(repo, { path: join(base, 'app-tag'), mode: 'detach', ref: 'v1' });
    expect([a, b, c].map(norm)).toEqual([join(base, 'app feat'), join(base, 'app-nova'), join(base, 'app-tag')].map(norm));
    const ov = await listWorktrees(repo);
    const git = await gitSays(repo);
    expect(ov.items.map((w) => [norm(w.path), w.branch])).toEqual(git.map((w) => [norm(w.path), w.branch]));
    expect(ov.items.map((w) => w.branch)).toEqual(['main', 'feat', 'nova/coisa', null]);
    expect(ov.items[0]!.main && ov.items[0]!.current).toBe(true);
    expect(ov.items.slice(1).every((w) => !w.main && !w.current && w.changes === 0 && !w.missing)).toBe(true);
    expect(ov.items[3]!.subject).toBe('base');
    expect(existsSync(join(base, 'app feat', 'a.txt'))).toBe(true);
    // aberto a partir de um worktree, a lista é a mesma e o "atual" é ele
    const fromWt = await listWorktrees(a);
    expect(fromWt.items.find((w) => w.current)?.branch).toBe('feat');
    expect(norm(fromWt.mainPath)).toBe(norm(repo));
  });

  it('branch já aberta em outra pasta: recusa dizendo qual, e a lista de branches aponta a pasta', async () => {
    const { base, repo } = await setup();
    const a = await addWorktree(repo, { path: join(base, 'app-feat'), mode: 'branch', ref: 'feat' });
    await expect(addWorktree(repo, { path: join(base, 'app-feat2'), mode: 'branch', ref: 'feat' })).rejects.toThrow(/feat/);
    await expect(addWorktree(repo, { path: join(base, 'app-feat2'), mode: 'branch', ref: 'feat' })).rejects.toThrow(join(base, 'app-feat').slice(-20));
    await expect(addWorktree(repo, { path: join(base, 'app-main'), mode: 'branch', ref: 'main' })).rejects.toThrow(/main/);
    const br = await listBranches(repo);
    expect(norm(br.locals.find((b) => b.name === 'feat')!.worktree!)).toBe(norm(a));
    expect(br.locals.find((b) => b.name === 'main')!.worktree).toBeUndefined(); // a atual não leva para lugar nenhum
    expect(br.locals.find((b) => b.name === 'outra')!.worktree).toBeUndefined();
    // o checkout direto também seria recusado pelo Git (é isso que o seletor evita)
    expect((await g(repo, 'checkout', 'feat')).code).not.toBe(0);
  });

  it('caminho inválido dá erro em texto: vazio, relativo, dentro do repositório, pasta com conteúdo; pasta vazia serve', async () => {
    const { base, repo } = await setup();
    expect(await checkWorktreePath(repo, '')).toMatch(/pasta|folder/i);
    expect(await checkWorktreePath(repo, 'relativo/x')).toMatch(/completo|full/i);
    expect(await checkWorktreePath(repo, join(repo, 'sub'))).toMatch(/dentro do repositório|inside the repository/i);
    mkdirSync(join(base, 'cheia'));
    writeFileSync(join(base, 'cheia', 'x'), 'x');
    expect(await checkWorktreePath(repo, join(base, 'cheia'))).toMatch(/não está vazia|not empty/i);
    mkdirSync(join(base, 'vazia'));
    expect(await checkWorktreePath(repo, join(base, 'vazia'))).toBeNull();
    expect(await checkWorktreePath(repo, join(base, 'nova pasta ção'))).toBeNull();
    if (process.platform === 'win32') {
      expect(await checkWorktreePath(repo, '\\\\wsl$\\Ubuntu\\home\\x')).toMatch(/WSL/);
      expect(await checkWorktreePath(repo, join(base, 'a?b'))).toMatch(/Windows/);
    }
    await expect(addWorktree(repo, { path: join(base, 'cheia'), mode: 'detach', ref: 'HEAD' })).rejects.toThrow(/não está vazia|not empty/i);
    await expect(addWorktree(repo, { path: join(base, 'x'), mode: 'detach', ref: '--force' })).rejects.toThrow(/inválida|invalid/i);
    await expect(addWorktree(repo, { path: join(base, 'x'), mode: 'new', ref: 'HEAD', newBranch: 'feat' })).rejects.toThrow(/já existe|already exists/i);
    await expect(addWorktree(repo, { path: join(base, 'x'), mode: 'new', ref: 'HEAD', newBranch: 'a..b' })).rejects.toThrow(/inválido|invalid/i);
    expect(existsSync(join(base, 'x'))).toBe(false);
  });

  it('PR/MR: busca a ref do provedor para uma branch nova e abre o worktree nela', async () => {
    const { base, repo } = await setup();
    // o "servidor": um repositório com refs/pull/7/head, alcançado por um endereço do GitHub (insteadOf)
    const server = join(base, 'server.git');
    await g(base, 'clone', '-q', '--bare', repo, server);
    const tmp = join(base, 'tmp-pr');
    await g(base, 'clone', '-q', server, tmp);
    for (const [k, v] of [['user.email', 't@e.com'], ['user.name', 'T'], ['commit.gpgsign', 'false']]) await g(tmp, 'config', k!, v!);
    writeFileSync(join(tmp, 'pr.txt'), 'do PR\n');
    await g(tmp, 'add', '-A');
    await g(tmp, 'commit', '-q', '-m', 'mudança do PR');
    await g(tmp, 'push', '-q', 'origin', 'HEAD:refs/pull/7/head');
    await g(repo, 'remote', 'add', 'origin', 'https://github.com/dono/app.git');
    await g(repo, 'config', `url.${server.replace(/\\/g, '/')}.insteadOf`, 'https://github.com/dono/app.git');
    expect((await listWorktrees(repo)).prRefs).toBe('github');
    const p = await addWorktree(repo, { path: join(base, 'app-pr-7'), mode: 'pr', ref: '', pr: 7 });
    expect(existsSync(join(p, 'pr.txt'))).toBe(true);
    expect((await listWorktrees(repo)).items.find((w) => w.branch === 'pr-7')).toBeTruthy();
    await expect(addWorktree(repo, { path: join(base, 'app-pr-0'), mode: 'pr', ref: '', pr: 0 })).rejects.toThrow(/inválido|invalid/i);
    await expect(addWorktree(repo, { path: join(base, 'app-pr-9'), mode: 'pr', ref: '', pr: 9 })).rejects.toThrow(/9/);
  });
});

describe('bloquear, mover, remover e podar', () => {
  it('bloquear com motivo segura remover e mover; desbloquear libera; a pasta principal não se mexe', async () => {
    const { base, repo } = await setup();
    const a = await addWorktree(repo, { path: join(base, 'app-feat'), mode: 'branch', ref: 'feat' });
    await setWorktreeLock(repo, a, true, 'disco externo');
    expect((await listWorktrees(repo)).items[1]!.locked).toBe('disco externo');
    expect((await gitSays(repo))[1]!.locked).toBe('disco externo');
    await expect(removeWorktree(repo, a, true)).rejects.toThrow(/bloqueado|locked/i);
    await expect(moveWorktree(repo, a, join(base, 'app-movida'))).rejects.toThrow(/bloqueado|locked/i);
    await setWorktreeLock(repo, a, false);
    expect((await listWorktrees(repo)).items[1]!.locked).toBeNull();
    await expect(removeWorktree(repo, repo, true)).rejects.toThrow(/principal|main/i);
    await expect(moveWorktree(repo, repo, join(base, 'x'))).rejects.toThrow(/principal|main/i);
    await expect(setWorktreeLock(repo, repo, true)).rejects.toThrow(/principal|main/i);
    await expect(removeWorktree(repo, join(base, 'nao-existe'), true)).rejects.toThrow(/não é um worktree|not a worktree/i);
  });

  it('mover leva a pasta para o destino (com espaço) e a lista acompanha', async () => {
    const { base, repo } = await setup();
    const a = await addWorktree(repo, { path: join(base, 'app-feat'), mode: 'branch', ref: 'feat' });
    const to = await moveWorktree(repo, a, join(base, 'movida com espaço'));
    expect(norm(to)).toBe(norm(join(base, 'movida com espaço')));
    expect(existsSync(join(to, 'a.txt')) && !existsSync(a)).toBe(true);
    expect((await gitSays(repo)).map((w) => norm(w.path))).toContain(norm(to));
    await expect(moveWorktree(repo, to, join(repo, 'dentro'))).rejects.toThrow(/dentro do repositório|inside the repository/i);
  });

  it('remover com alterações: a prévia mostra alterados, novos e ignorados; sem confirmar não remove; confirmando, remove', async () => {
    const { base, repo } = await setup();
    const a = await addWorktree(repo, { path: join(base, 'app-feat'), mode: 'branch', ref: 'feat' });
    writeFileSync(join(a, 'a.txt'), 'mudou\n');
    writeFileSync(join(a, 'novo.txt'), 'n\n');
    mkdirSync(join(a, 'build'));
    writeFileSync(join(a, 'build', 'out.js'), 'x');
    expect((await listWorktrees(repo)).items[1]!.changes).toBe(2);
    const pv = await previewWorktreeRemoval(repo, a);
    expect(pv.changes).toEqual(expect.arrayContaining([' M a.txt', '?? novo.txt']));
    expect(pv.changes.some((l) => l.startsWith('!! build/'))).toBe(true); // `build/` ou `build/out.js`, conforme o status.showUntrackedFiles
    expect(pv.main || pv.missing).toBe(false);
    await expect(removeWorktree(repo, a, false)).rejects.toThrow();
    expect(existsSync(join(a, 'novo.txt'))).toBe(true); // nada se perdeu
    await removeWorktree(repo, a, true);
    expect(existsSync(a)).toBe(false);
    expect((await gitSays(repo)).length).toBe(1);
    // limpo: remove sem confirmação extra
    const b = await addWorktree(repo, { path: join(base, 'app-outra'), mode: 'branch', ref: 'outra' });
    expect((await previewWorktreeRemoval(repo, b)).changes).toEqual([]);
    await removeWorktree(repo, b, false);
    expect(existsSync(b)).toBe(false);
  });

  it('pasta apagada fora do Git: aparece como ausente e removível; a poda mostra antes e apaga só a entrada órfã', async () => {
    const { base, repo } = await setup();
    const a = await addWorktree(repo, { path: join(base, 'app-feat'), mode: 'branch', ref: 'feat' });
    const b = await addWorktree(repo, { path: join(base, 'app-outra'), mode: 'branch', ref: 'outra' });
    rmSync(a, { recursive: true, force: true });
    const ov = await listWorktrees(repo);
    const gone = ov.items.find((w) => w.branch === 'feat')!;
    expect(gone.missing && gone.prunable !== null && gone.changes === null).toBe(true);
    expect(ov.items.find((w) => w.branch === 'outra')!.missing).toBe(false);
    const dry = await previewWorktreePrune(repo);
    expect(dry.length).toBe(1);
    expect(dry[0]).toMatch(/app-feat/);
    expect((await gitSays(repo)).length).toBe(3); // a prévia não podou nada
    expect(await pruneWorktrees(repo)).toBe(1);
    const after = await gitSays(repo);
    expect(after.map((w) => w.branch)).toEqual(['main', 'outra']);
    expect(existsSync(b)).toBe(true);
    expect(await previewWorktreePrune(repo)).toEqual([]);
  });
});
