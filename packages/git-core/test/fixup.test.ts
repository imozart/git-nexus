// Commits fixup e autosquash guiado (issue #300), com Git de verdade:
// - a prévia (planAutosquash) bate com o todo que o próprio `git rebase -i --autosquash` monta;
// - "Juntar agora" dá o mesmo histórico (árvores e mensagens) que o autosquash feito à mão num clone;
// - a sugestão acerta o alvo em 5 cenários conhecidos e não sugere quando não há resposta confiável;
// - publicado pede confirmação; o hook commit-msg roda; árvore suja e conflito são tratados.
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { validateFixupMessage } from '../../governance-policy/src/index.js';
import {
  abortRebase,
  buildFixupMessage,
  commitFixup,
  CommitRejectedError,
  getAutosquashPlan,
  getFixupCandidates,
  getRebaseState,
  parseFixupSubject,
  planAutosquash,
  runAutosquash,
  runGit,
  stagedLineRanges,
} from '../src/index.js';

const dirs: string[] = [];
afterAll(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));
const g = (cwd: string, ...a: string[]) => runGit(cwd, a, { check: false });
const tmp = (p: string) => {
  const d = mkdtempSync(join(tmpdir(), p));
  dirs.push(d);
  return d;
};
const slash = (p: string) => p.replace(/\\/g, '/');
const lines = (n: number, f: (i: number) => string) => Array.from({ length: n }, (_, i) => f(i + 1)).join('\n') + '\n';

async function init(r: string): Promise<void> {
  await g(r, 'init', '-b', 'main');
  for (const [k, v] of [['user.email', 't@e.com'], ['user.name', 'T'], ['commit.gpgsign', 'false'], ['core.autocrlf', 'false']]) await g(r, 'config', k!, v!);
}
/** Troca as linhas `from..to` (1-based) de um arquivo. */
function edit(file: string, from: number, to: number, tag: string): void {
  const l = readFileSync(file, 'utf8').split('\n');
  for (let i = from; i <= to; i++) l[i - 1] = `${tag} ${i}`;
  writeFileSync(file, l.join('\n'));
}
async function commitAll(r: string, msg: string): Promise<string> {
  await g(r, 'add', '-A');
  await g(r, 'commit', '-q', '-m', msg);
  return (await g(r, 'rev-parse', 'HEAD')).stdout.trim();
}

describe('reconhecer e montar a mensagem', () => {
  it('prefixos, repetidos e o tipo do primeiro', () => {
    expect(parseFixupSubject('fixup! feat: a')).toEqual({ kind: 'fixup', target: 'feat: a' });
    expect(parseFixupSubject('squash! fixup! feat: a')).toEqual({ kind: 'squash', target: 'feat: a' });
    expect(parseFixupSubject('amend! feat: a')?.kind).toBe('amend');
    expect(parseFixupSubject('feat: fixup! a')).toBeNull();
    expect(parseFixupSubject('fixup! ')).toBeNull();
    expect(buildFixupMessage('fixup', 'feat: a', 'ignorado')).toBe('fixup! feat: a\n');
    expect(buildFixupMessage('squash', 'feat: a', 'mais texto')).toBe('squash! feat: a\n\nmais texto\n');
    expect(buildFixupMessage('amend', 'feat: a', 'feat: nova mensagem')).toBe('amend! feat: a\n\nfeat: nova mensagem\n');
  });

  it('o linter aceita fixup!/squash!/amend! por regra própria; o amend! segue as regras do time', () => {
    const p = { maxSubjectLength: 72, scopeRequired: false, ticketRequired: false, ticketPattern: '[A-Z]+-\\d+', ticketFromBranch: false };
    expect(validateFixupMessage('fixup! feat: qualquer assunto, mesmo longo e com ponto.', p).isValid).toBe(true);
    expect(validateFixupMessage('squash! feat: a\n\ntexto livre', p).isValid).toBe(true);
    expect(validateFixupMessage('amend! feat: a\n\nfix(ui): corrige o botão', p).isValid).toBe(true);
    expect(validateFixupMessage('amend! feat: a\n\nqualquer coisa', p).isValid).toBe(false);
    expect(validateFixupMessage('amend! feat: a', p).isValid).toBe(false);
    expect(validateFixupMessage('fixup! feat: a\n\ntexto', p).isValid).toBe(false);
    expect(validateFixupMessage('feat: a', p).isValid).toBe(false);
  });

  it('faixas do -U0: alteração, inserção pura (as vizinhas) e arquivo apagado', () => {
    const diff = ['diff --git a/x b/x', '--- a/x', '+++ b/x', '@@ -3,2 +3,2 @@', '-a', '+b', '@@ -7,0 +8 @@', '+novo', 'diff --git a/n b/n', '--- /dev/null', '+++ b/n', '@@ -0,0 +1 @@', '+z'].join('\n');
    expect([...stagedLineRanges(diff).entries()]).toEqual([['x', [[3, 4], [7, 8]]]]);
  });
});

/** Repositório com uma base publicada (num remoto) e três commits locais A, B e C. */
async function branchRepo(): Promise<{ r: string; base: string; A: string; B: string; C: string }> {
  const remote = tmp('gitnexus-fx-remote-');
  await g(remote, 'init', '--bare', '-b', 'main');
  const r = tmp('gitnexus-fx-');
  await init(r);
  writeFileSync(join(r, 'f.txt'), lines(30, (i) => `base ${i}`));
  writeFileSync(join(r, 'g.txt'), lines(10, (i) => `g ${i}`));
  const base = await commitAll(r, 'chore: base');
  await g(r, 'remote', 'add', 'origin', remote);
  await g(r, 'push', '-q', 'origin', 'main');
  await g(r, 'checkout', '-q', '-b', 'feat/x');
  edit(join(r, 'f.txt'), 3, 5, 'A');
  const A = await commitAll(r, 'feat: parte A');
  edit(join(r, 'f.txt'), 12, 14, 'B');
  writeFileSync(join(r, 'h.txt'), lines(6, (i) => `h ${i}`));
  const B = await commitAll(r, 'feat: parte B');
  edit(join(r, 'f.txt'), 22, 24, 'C');
  const C = await commitAll(r, 'feat: parte C');
  return { r, base, A, B, C };
}

describe('a sugestão do alvo', () => {
  const scenario = async (change: (r: string) => void) => {
    const repo = await branchRepo();
    change(repo.r);
    await g(repo.r, 'add', '-A');
    return { ...repo, res: await getFixupCandidates(repo.r) };
  };

  it('lista só os não publicados (e todos, se pedido), com os arquivos do stage que cada um mudou', async () => {
    const { res, A, B, C, base } = await scenario((r) => edit(join(r, 'f.txt'), 13, 13, 'x'));
    expect(res.candidates.map((c) => c.hash)).toEqual([C, B, A]);
    expect(res.candidates.every((c) => !c.published && c.touched.includes('f.txt'))).toBe(true);
    expect(res.staged).toEqual(['f.txt']);
    const every = await getFixupCandidates((await branchRepo()).r, true);
    expect(every.all).toBe(true);
    expect(every.candidates.at(-1)).toMatchObject({ published: true, subject: 'chore: base' });
    void base;
  }, 60_000);

  // 5 cenários em que o alvo é conhecido
  it('1. alterar uma linha escrita por B sugere B', async () => {
    const { res, B } = await scenario((r) => edit(join(r, 'f.txt'), 13, 13, 'x'));
    expect(res.suggestion).toMatchObject({ hash: B, files: ['f.txt'] });
  }, 60_000);
  it('2. alterar linhas de A sugere A', async () => {
    const { res, A } = await scenario((r) => edit(join(r, 'f.txt'), 3, 4, 'x'));
    expect(res.suggestion?.hash).toBe(A);
  }, 60_000);
  it('3. inserir entre duas linhas de B (inserção pura) sugere B', async () => {
    const { res, B } = await scenario((r) => {
      const l = readFileSync(join(r, 'f.txt'), 'utf8').split('\n');
      l.splice(12, 0, 'linha nova');
      writeFileSync(join(r, 'f.txt'), l.join('\n'));
    });
    expect(res.suggestion?.hash).toBe(B);
  }, 60_000);
  it('4. mexer no arquivo que B criou sugere B', async () => {
    const { res, B } = await scenario((r) => edit(join(r, 'h.txt'), 2, 3, 'x'));
    expect(res.suggestion).toMatchObject({ hash: B, files: ['h.txt'] });
  }, 60_000);
  it('5. maioria das linhas de C (3 de C e 1 de A) sugere C', async () => {
    const { res, C } = await scenario((r) => {
      edit(join(r, 'f.txt'), 22, 24, 'x');
      edit(join(r, 'f.txt'), 4, 4, 'x');
    });
    expect(res.suggestion?.hash).toBe(C);
    expect(res.suggestion!.share).toBeCloseTo(0.75, 2);
  }, 60_000);

  // sem resposta confiável: não sugere
  it('um fixup! pendente não é alvo; as linhas que ele escreveu contam para o alvo dele', async () => {
    const repo = await branchRepo();
    edit(join(repo.r, 'f.txt'), 12, 14, 'fixB');
    await g(repo.r, 'add', '-A');
    await commitFixup(repo.r, { target: repo.B, kind: 'fixup' });
    edit(join(repo.r, 'f.txt'), 13, 13, 'de novo');
    await g(repo.r, 'add', '-A');
    const res = await getFixupCandidates(repo.r);
    expect(res.candidates.map((c) => c.subject)).toEqual(['feat: parte C', 'feat: parte B', 'feat: parte A']);
    expect(res.suggestion?.hash).toBe(repo.B);
  }, 60_000);

  it('linhas da base publicada: não sugere (o autor não está entre os candidatos)', async () => {
    const { res } = await scenario((r) => edit(join(r, 'f.txt'), 8, 9, 'x'));
    expect(res.suggestion).toBeNull();
  }, 60_000);
  it('metade de A e metade de B: não sugere', async () => {
    const { res } = await scenario((r) => {
      edit(join(r, 'f.txt'), 4, 4, 'x');
      edit(join(r, 'f.txt'), 13, 13, 'x');
    });
    expect(res.suggestion).toBeNull();
  }, 60_000);
  it('só arquivo novo: não sugere', async () => {
    const { res } = await scenario((r) => writeFileSync(join(r, 'novo.txt'), 'oi\n'));
    expect(res.suggestion).toBeNull();
    expect(res.candidates.every((c) => c.touched.length === 0)).toBe(true);
  }, 60_000);
});

/** Lê o todo que o próprio Git monta (num clone): o editor de sequência copia o arquivo e deixa o rebase seguir. */
async function gitTodo(r: string, base: string): Promise<string[]> {
  const out = join(tmp('gitnexus-fx-todo-'), 'todo.txt');
  const res = await runGit(r, ['-c', 'core.editor=true', 'rebase', '-i', '--autosquash', base], {
    check: false,
    env: { GIT_SEQUENCE_EDITOR: `f() { cp "$1" "${slash(out)}"; }; f`, GIT_EDITOR: 'true' },
  });
  expect(res.code).toBe(0);
  return readFileSync(out, 'utf8')
    .split('\n')
    .filter((l) => l && !l.startsWith('#'))
    .map((l) => {
      const parts = l.split(' ');
      const flagC = parts[1] === '-C';
      const action = flagC ? 'fixup -C' : parts[0]!;
      const rest = parts.slice(flagC ? 3 : 2);
      if (rest[0] === '#') rest.shift(); // Git novo: "pick <hash> # <assunto>"
      return `${action} ${rest.join(' ')}`;
    });
}

/** O histórico de `base` até HEAD: árvore e mensagem de cada commit. */
async function history(r: string, base: string): Promise<string[]> {
  const out = (await g(r, 'log', '--reverse', '--format=%T%x1f%B%x1e', `${base}..HEAD`)).stdout;
  return out.split('\x1e').map((x) => x.trim()).filter(Boolean);
}

describe('juntar os fixups (autosquash guiado)', () => {
  async function withFixups() {
    const repo = await branchRepo();
    const { r, A, B, C } = repo;
    edit(join(r, 'f.txt'), 4, 4, 'fixA');
    await g(r, 'add', '-A');
    await commitFixup(r, { target: A, kind: 'fixup' });
    edit(join(r, 'f.txt'), 13, 13, 'sqB');
    await g(r, 'add', '-A');
    await commitFixup(r, { target: B, kind: 'squash', message: 'detalhe a mais em B' });
    edit(join(r, 'f.txt'), 23, 23, 'amC');
    await g(r, 'add', '-A');
    await commitFixup(r, { target: C, kind: 'amend', message: 'feat: parte C, revista' });
    edit(join(r, 'f.txt'), 5, 5, 'fixA2');
    await g(r, 'add', '-A');
    await commitFixup(r, { target: A, kind: 'fixup' });
    return repo;
  }

  it('cria os commits fixup!/squash!/amend! com o assunto do alvo', async () => {
    const { r } = await withFixups();
    const subjects = (await g(r, 'log', '-4', '--reverse', '--format=%s')).stdout.trim().split('\n');
    expect(subjects).toEqual(['fixup! feat: parte A', 'squash! feat: parte B', 'amend! feat: parte C', 'fixup! feat: parte A']);
  }, 60_000);

  it('a prévia é o todo do Git, e "Juntar agora" dá o mesmo histórico do autosquash feito à mão', async () => {
    const { r, base } = await withFixups();
    const plan = await getAutosquashPlan(r);
    expect(plan).toMatchObject({ pending: 4, base, published: false, blocked: null, orphans: [] });
    expect(plan.items.map((i) => [i.subject, i.folded.map((f) => f.kind)])).toEqual([
      ['feat: parte A', ['fixup', 'fixup']],
      ['feat: parte B', ['squash']],
      ['feat: parte C', ['amend']],
    ]);
    expect(plan.items[2]!.newMessage).toBe('feat: parte C, revista');

    // o oráculo: um clone com o mesmo histórico, juntado pelo Git
    const clone = tmp('gitnexus-fx-clone-');
    await g(clone, 'clone', '-q', '-b', 'feat/x', r, '.');
    for (const [k, v] of [['user.email', 't@e.com'], ['user.name', 'T'], ['commit.gpgsign', 'false']]) await g(clone, 'config', k!, v!);
    const todo = await gitTodo(clone, base);
    const ours = plan.items.flatMap((i) => [`pick ${i.subject}`, ...i.folded.map((f) => `${f.kind === 'amend' ? 'fixup -C' : f.kind} ${f.subject}`)]);
    expect(ours).toEqual(todo);

    const res = await runAutosquash(r);
    expect(res.status).toBe('done');
    expect(res.backup).toMatch(/^refs\/gitnexus\/rebase-backup\/feat\/x\//);
    expect(await history(r, base)).toEqual(await history(clone, base));
    expect((await g(r, 'log', '--format=%s', `${base}..HEAD`)).stdout.trim().split('\n')).toEqual(['feat: parte C, revista', 'feat: parte B', 'feat: parte A']);
    expect((await getAutosquashPlan(r)).pending).toBe(0);
  }, 120_000);

  it('trecho com commit publicado exige confirmação', async () => {
    const { r } = await withFixups();
    await g(r, 'push', '-q', 'origin', 'feat/x~2:refs/heads/feat/x'); // A e B publicados
    const plan = await getAutosquashPlan(r);
    expect(plan.published).toBe(true);
    await expect(runAutosquash(r)).rejects.toThrow();
    expect((await runAutosquash(r, true)).status).toBe('done');
  }, 120_000);

  it('alterações não commitadas bloqueiam, sem mexer em nada', async () => {
    const { r } = await withFixups();
    edit(join(r, 'g.txt'), 1, 1, 'sujo');
    const head = (await g(r, 'rev-parse', 'HEAD')).stdout;
    expect((await getAutosquashPlan(r)).blocked).toBe('dirty');
    await expect(runAutosquash(r)).rejects.toThrow();
    expect((await g(r, 'rev-parse', 'HEAD')).stdout).toBe(head);
  }, 60_000);

  it('conflito ao juntar: o rebase para, como no rebase interativo, e dá para abortar', async () => {
    const { r, A } = await branchRepo();
    edit(join(r, 'f.txt'), 3, 3, 'C-de-novo'); // um commit depois de A mexe na mesma linha
    await commitAll(r, 'feat: mexe em 3 de novo');
    edit(join(r, 'f.txt'), 3, 3, 'conserto');
    await g(r, 'add', '-A');
    await commitFixup(r, { target: A, kind: 'fixup' });
    const head = (await g(r, 'rev-parse', 'HEAD')).stdout;
    const res = await runAutosquash(r);
    expect(res.status).toBe('stopped');
    expect((await getRebaseState(r)).conflicted).toEqual(['f.txt']);
    await abortRebase(r);
    expect((await g(r, 'rev-parse', 'HEAD')).stdout).toBe(head);
  }, 60_000);

  it('o hook commit-msg do repositório roda: se recusa o fixup!, o commit não acontece', async () => {
    const { r, A } = await branchRepo();
    const hook = join(r, '.git', 'hooks', 'commit-msg');
    writeFileSync(hook, '#!/bin/sh\nif head -1 "$1" | grep -q "^fixup! "; then echo "o time não aceita fixup!"; exit 1; fi\n');
    chmodSync(hook, 0o755);
    edit(join(r, 'f.txt'), 4, 4, 'x');
    await g(r, 'add', '-A');
    const head = (await g(r, 'rev-parse', 'HEAD')).stdout;
    const err = await commitFixup(r, { target: A, kind: 'fixup' }).catch((e) => e);
    expect(err).toBeInstanceOf(CommitRejectedError);
    expect((err as CommitRejectedError).hookOutput).toContain('o time não aceita fixup!');
    expect((await g(r, 'rev-parse', 'HEAD')).stdout).toBe(head);
  }, 60_000);

  it('alvo fora da branch e sem nada no stage são recusados', async () => {
    const { r, A } = await branchRepo();
    await expect(commitFixup(r, { target: A, kind: 'fixup' })).rejects.toThrow(); // nada no stage
    await expect(commitFixup(r, { target: 'naoehash', kind: 'fixup' })).rejects.toThrow();
    await g(r, 'checkout', '-q', 'main');
    await g(r, 'checkout', '-q', '-b', 'outra');
    edit(join(r, 'g.txt'), 1, 1, 'x');
    await g(r, 'add', '-A');
    await expect(commitFixup(r, { target: A, kind: 'fixup' })).rejects.toThrow();
  }, 60_000);

  it('amend! sem nada no stage só troca a mensagem', async () => {
    const { r, base, C } = await branchRepo();
    await commitFixup(r, { target: C, kind: 'amend', message: 'feat: C com outro nome' });
    expect((await runAutosquash(r)).status).toBe('done');
    expect((await g(r, 'log', '-1', '--format=%s')).stdout.trim()).toBe('feat: C com outro nome');
    expect((await g(r, 'rev-list', '--count', `${base}..HEAD`)).stdout.trim()).toBe('3');
  }, 60_000);
});

describe('planAutosquash (sem Git)', () => {
  it('fixup sem alvo fica onde está; alvo por hash e por começo do assunto; fixup de fixup vai para o alvo original', () => {
    const c = (hash: string, subject: string) => ({ hash, subject });
    const { items, orphans } = planAutosquash([
      c('aaaa1111', 'feat: login com e-mail'),
      c('bbbb2222', 'feat: tela'),
      c('cccc3333', 'fixup! aaaa1111'),
      c('dddd4444', 'fixup! feat: login'),
      c('eeee5555', 'fixup! nada disso'),
      c('ffff6666', 'fixup! fixup! feat: tela'),
    ]);
    expect(items.map((i) => [i.hash, i.folded.map((f) => f.hash)])).toEqual([
      ['aaaa1111', ['cccc3333', 'dddd4444']],
      ['bbbb2222', ['ffff6666']],
      ['eeee5555', []],
    ]);
    expect(orphans.map((o) => o.hash)).toEqual(['eeee5555']);
  });
});
