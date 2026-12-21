// WSL2 de verdade (#318): o fluxo do app num repositório DENTRO de uma distribuição, aberto pelo caminho `\\wsl$\<distro>\...` (o git roda lá dentro
// via `wsl.exe`, e os arquivos são lidos e gravados pelo Windows, pelo 9P). Só roda no Windows e com `GN_WSL_DISTROS=Debian,Ubuntu` (as
// distribuições a usar, com o `git` instalado); sem a variável, o arquivo inteiro é pulado. `GN_WSL_TERMINATE=1` também desliga a distribuição
// antes de um passo, para conferir que ela volta sozinha (derruba o que estiver aberto nela: só numa distribuição de teste).
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { win32 } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  CommitRejectedError,
  SearchIndexes,
  applyStash,
  checkoutBranch,
  commit,
  createBranch,
  createStash,
  fetchRepo,
  getFileDiff,
  getGitStatus,
  getHistory,
  getMergeConflicts,
  getRebaseState,
  listBranches,
  listStashes,
  pullRepo,
  pushRepo,
  recordResolutions,
  resolveConflictFile,
  runGit,
  scanDirectories,
  searchHistoryStream,
  searchRepository,
  setRerereEnabled,
  stageFiles,
  startRebase,
  unstageFiles,
} from '../src/index.js';

const DISTROS = (process.env.GN_WSL_DISTROS ?? '')
  .split(',')
  .map((d) => d.trim())
  .filter(Boolean);
const enabled = process.platform === 'win32' && DISTROS.length > 0;
const join = win32.join;

/** Um comando de shell dentro da distribuição (fora do app: só para montar e desmontar o cenário). */
const sh = (distro: string, script: string): string => execFileSync('wsl.exe', ['-d', distro, '--exec', 'sh', '-c', script], { encoding: 'utf8' });

// sem distribuição (Linux, macOS ou Windows sem GN_WSL_DISTROS) o arquivo ainda precisa de uma suíte, senão o vitest acusa "No test suite found"
describe.skipIf(enabled)('WSL2 de verdade (#318)', () => {
  it.skip('precisa do Windows com GN_WSL_DISTROS=<distro>[,...] (ver docs/ROTEIRO-WSL.md)', () => {});
});

describe.skipIf(!enabled).each(DISTROS)('WSL2 de verdade: %s (#318)', (distro) => {
  const name = `gn-wsl-${process.pid}-${Date.now().toString(36)}`;
  // /var/tmp e não /tmp: o /tmp da distribuição é apagado quando ela desliga (o teste da distribuição desligada precisa do repositório depois)
  const linuxRoot = `/var/tmp/${name}`;
  const root = `\\\\wsl$\\${distro}\\var\\tmp\\${name}`;
  // espaço e acento no caminho: passam pelo `--cd` do wsl.exe e pelo 9P
  const repo = join(root, 'projetos', 'app ação');
  const git = (...a: string[]) => runGit(repo, a);

  beforeAll(async () => {
    sh(distro, `mkdir -p '${linuxRoot}/projetos/app ação' && git init -q --bare -b main '${linuxRoot}/remoto.git'`);
    await git('init', '-q', '-b', 'main');
    for (const [k, v] of [['user.name', 'Teste'], ['user.email', 'teste@example.com'], ['commit.gpgsign', 'false'], ['core.autocrlf', 'false']]) await git('config', k, v);
    writeFileSync(join(repo, 'a.txt'), 'linha1\nlinha2\nlinha3\n');
    await git('add', '.');
    await git('commit', '-qm', 'init');
    await git('remote', 'add', 'origin', `${linuxRoot}/remoto.git`);
  }, 60_000);

  afterAll(() => {
    sh(distro, `rm -rf '${linuxRoot}'`);
  });

  it('o git roda dentro da distribuição (o de lá, não o do Windows)', async () => {
    const r = await git('-c', 'alias.onde=!uname -s', 'onde');
    expect(r.stdout.trim()).toBe('Linux');
  });

  it('as variáveis de ambiente do app chegam ao git dentro da distribuição (WSLENV)', async () => {
    const r = await runGit(repo, ['-c', 'alias.amb=!printf "%s|%s" "$GN_WSL_PROBE" "$GIT_TERMINAL_PROMPT"', 'amb'], { env: { GN_WSL_PROBE: 'chegou' } });
    expect(r.stdout).toBe('chegou|0');
  });

  it('varre a pasta raiz pelo caminho \\\\wsl$ e acha o repositório', async () => {
    const found = await scanDirectories([root]);
    expect(found.map((r) => r.name)).toEqual(['app ação']);
    expect(found[0]!.isWsl).toBe(true);
  }, 60_000);

  it('status, stage/unstage e diff, com acento no nome do arquivo', async () => {
    writeFileSync(join(repo, 'a.txt'), 'linha1\nLINHA2\nlinha3\n');
    writeFileSync(join(repo, 'ação.txt'), 'oi\n');
    let s = await getGitStatus(repo);
    expect(s.branch).toBe('main');
    expect(s.unstaged.sort()).toEqual(['a.txt', 'ação.txt']);
    expect(await getFileDiff(repo, 'a.txt', false)).toContain('+LINHA2');
    await stageFiles(repo, ['a.txt', 'ação.txt']);
    s = await getGitStatus(repo);
    expect(s.staged.sort()).toEqual(['a.txt', 'ação.txt']);
    await unstageFiles(repo, ['a.txt']);
    expect((await getGitStatus(repo)).staged).toEqual(['ação.txt']);
    await stageFiles(repo, ['a.txt']);
  });

  it('commit com hash e histórico; o hook da distribuição que rejeita mostra a saída', async () => {
    const ok = await commit(repo, 'feat: arquivos novos\n');
    expect(ok.commitHash).toMatch(/^[0-9a-f]{40}$/);
    expect((await getHistory(repo))[0]!.subject).toBe('feat: arquivos novos');
    sh(distro, `printf '#!/bin/sh\\necho "HOOK-BLOQUEOU: fora do padrao" >&2\\nexit 1\\n' > '${linuxRoot}/projetos/app ação/.git/hooks/commit-msg' && chmod +x '${linuxRoot}/projetos/app ação/.git/hooks/commit-msg'`);
    writeFileSync(join(repo, 'c.txt'), 'c\n');
    await stageFiles(repo, ['c.txt']);
    const err = await commit(repo, 'qualquer coisa\n').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(CommitRejectedError);
    expect((err as CommitRejectedError).hookOutput).toContain('HOOK-BLOQUEOU');
    sh(distro, `rm '${linuxRoot}/projetos/app ação/.git/hooks/commit-msg'`);
    await commit(repo, 'chore: c\n');
  });

  it('push, fetch e pull com um remoto (no próprio sistema de arquivos da distribuição)', async () => {
    await git('push', '-q', '-u', 'origin', 'main');
    writeFileSync(join(repo, 'd.txt'), 'd\n');
    await stageFiles(repo, ['d.txt']);
    await commit(repo, 'feat: d\n');
    const push = await pushRepo(repo);
    expect(push.ok, push.message).toBe(true);
    // outro clone avança o remoto; o app busca e puxa
    sh(distro, `cd '${linuxRoot}' && git clone -q remoto.git outro && cd outro && git -c user.name=O -c user.email=o@e.com commit -q --allow-empty -m 'feat: do outro' && git push -q`);
    const fetched = await fetchRepo(repo);
    expect(fetched.ok, fetched.message).toBe(true);
    const pulled = await pullRepo(repo);
    expect(pulled.ok, pulled.message).toBe(true);
    expect((await getHistory(repo))[0]!.subject).toBe('feat: do outro');
  }, 60_000);

  it('branches e stash', async () => {
    const created = await createBranch(repo, { name: 'feat/wsl', base: 'main' });
    expect(created.ok, created.message).toBe(true);
    expect((await listBranches(repo)).locals.map((b) => b.short)).toContain('feat/wsl');
    writeFileSync(join(repo, 'a.txt'), 'guardado\n');
    await createStash(repo, { message: 'wip no wsl' });
    expect((await getGitStatus(repo)).unstaged).toEqual([]);
    const stashes = await listStashes(repo);
    expect(stashes[0]!.message).toContain('wip no wsl');
    await applyStash(repo, stashes[0]!.ref, true);
    expect(readFileSync(join(repo, 'a.txt'), 'utf8')).toBe('guardado\n');
    await git('checkout', '--', 'a.txt');
    const back = await checkoutBranch(repo, 'main', 'local');
    expect(back.ok, back.message).toBe(true);
  });

  it('rebase interativo: renomeia um commit (os arquivos do roteiro ficam onde o git da distribuição os lê)', async () => {
    const head = (await git('rev-parse', 'HEAD')).stdout.trim();
    const r = await startRebase(repo, 'HEAD~1', [{ hash: head, action: 'reword', message: 'feat: renomeado no wsl' }]);
    expect(r.status, r.message).toBe('done');
    expect((await getHistory(repo))[0]!.subject).toBe('feat: renomeado no wsl');
    expect((await getRebaseState(repo)).inProgress).toBe(false);
    // nada do roteiro ficou para trás no repositório
    expect((await git('status', '--porcelain')).stdout).toBe('');
  });

  it('conflito de merge: lê os três lados e grava a resolução', async () => {
    await git('checkout', '-q', '-b', 'outra');
    writeFileSync(join(repo, 'a.txt'), 'linha1\nTHEIRS\nlinha3\n');
    await git('commit', '-qam', 'theirs');
    await git('checkout', '-q', 'main');
    writeFileSync(join(repo, 'a.txt'), 'linha1\nOURS\nlinha3\n');
    await git('commit', '-qam', 'ours');
    expect((await runGit(repo, ['merge', 'outra'], { check: false })).code).not.toBe(0);
    const conflicts = await getMergeConflicts(repo);
    expect(conflicts.map((c) => c.filePath)).toEqual(['a.txt']);
    expect(conflicts[0]!.ours).toContain('OURS');
    expect(conflicts[0]!.theirs).toContain('THEIRS');
    expect(await resolveConflictFile(repo, 'a.txt', 'linha1\nOURS+THEIRS\nlinha3\n')).toBe(true);
    expect(await getMergeConflicts(repo)).toHaveLength(0);
    await git('commit', '-qm', 'merge resolvido');
  });

  it('distribuição que não existe: a mensagem explica (não é o texto cru do wsl.exe)', async () => {
    const r = await runGit(`\\\\wsl$\\GnNaoExiste${process.pid}\\tmp`, ['status'], { check: false });
    expect(r.code).not.toBe(0);
    expect(r.stderr).toContain(`GnNaoExiste${process.pid}`);
    expect(r.stderr).toMatch(/wsl -l -v/);
  });

  it('rerere: a resolução gravada é reconhecida quando o Git a aplica de novo (as três versões vão para onde o git da distribuição as lê)', async () => {
    await setRerereEnabled(repo, true);
    await git('checkout', '-q', '-b', 'rr-outra');
    writeFileSync(join(repo, 'r.txt'), 'x\nDA-OUTRA\nz\n');
    await git('add', 'r.txt');
    await git('commit', '-qm', 'rr outra');
    await git('checkout', '-q', 'main');
    writeFileSync(join(repo, 'r.txt'), 'x\nDA-MAIN\nz\n');
    await git('add', 'r.txt');
    await git('commit', '-qm', 'rr main');
    await runGit(repo, ['merge', 'rr-outra'], { check: false });
    expect(await resolveConflictFile(repo, 'r.txt', 'x\ndecidido\nz\n')).toBe(true);
    expect(await recordResolutions(repo)).toEqual(['r.txt']);
    await runGit(repo, ['merge', '--abort'], { check: false });
    await git('reset', '-q', '--hard');
    await runGit(repo, ['merge', 'rr-outra'], { check: false });
    const [block] = await getMergeConflicts(repo);
    expect(block!.hasUnresolvedMarkers).toBe(false);
    expect(block!.rerere?.recordedAt).toMatch(/^\d{4}-\d\d-\d\dT/);
    // nada da pasta de trabalho ficou para trás
    expect(sh(distro, `ls -a '${linuxRoot}/projetos/app ação/.git' | grep -c '^gnrr-' || true`).trim()).toBe('0');
    await runGit(repo, ['merge', '--abort'], { check: false });
    await setRerereEnabled(repo, false);
  }, 60_000);

  it('busca no conteúdo (git grep na distribuição) e na história; sem índice de busca no WSL', async () => {
    const plain = await searchRepository(repo, { pattern: 'OURS+THEIRS' });
    expect(plain.hits.map((h) => h.file)).toEqual(['a.txt']);
    const idx = new SearchIndexes(join(process.env.TEMP ?? '.', `${name}-idx`), () => undefined, {}, 0, null);
    try {
      const withIdx = await searchRepository(repo, { pattern: 'OURS+THEIRS' }, { accelerator: idx });
      expect(withIdx.hits.map((h) => h.file)).toEqual(['a.txt']);
      expect(withIdx.done.accelerated).toBeFalsy();
    } finally {
      await idx.disposeAll();
    }
    const hist = await searchHistoryStream(repo, { text: 'renomeado no wsl', mode: 'message' });
    expect(hist.hits.map((h) => h.subject)).toEqual(['feat: renomeado no wsl']);
  }, 60_000);

  it.runIf(process.env.GN_WSL_TERMINATE === '1')('com a distribuição desligada, o primeiro comando a liga de novo', async () => {
    execFileSync('wsl.exe', ['--terminate', distro]);
    const t0 = Date.now();
    expect((await getGitStatus(repo)).branch).toBe('main');
    console.log(`WSL ${distro}: status com a distribuição desligada levou ${Date.now() - t0} ms`);
  }, 120_000);
});
