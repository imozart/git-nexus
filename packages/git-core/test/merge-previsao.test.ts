import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import {
  clearPreviewCache,
  isOldGitError,
  kindFromMessage,
  onGitCommand,
  parseMergeTree,
  parsePreviewRequest,
  predictConflicts,
  previewFiles,
  type ConflictPreview,
} from '../src/index.js';

// Previsão de conflito (#298) com Git de verdade. O "oráculo" é o próprio Git: depois de prever, o teste faz o merge, o rebase ou o
// cherry-pick de verdade e compara os arquivos em conflito. Também confere que a previsão não mexe no índice, nos arquivos nem nas branches.

const T = 60_000;
const roots: string[] = [];
// apagar o repositório de 20 mil arquivos demora no Windows
afterAll(() => {
  for (const r of roots) rmSync(r, { recursive: true, force: true });
}, 120_000);

const git = (cwd: string, ...a: string[]): string =>
  execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', '-c', 'core.autocrlf=false', ...a], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
/** Roda o git e devolve a saída mesmo quando ele sai com erro (merge com conflito sai com 1). */
const gitAny = (cwd: string, ...a: string[]): string => {
  try {
    return git(cwd, ...a);
  } catch (e) {
    return String((e as { stdout?: string }).stdout ?? '');
  }
};

function newRepo(): string {
  const root = mkdtempSync(join(tmpdir(), 'gn-previsao-'));
  roots.push(root);
  git(root, 'init', '-q', '-b', 'main');
  git(root, 'config', 'core.autocrlf', 'false');
  return root;
}
function write(repo: string, file: string, text: string): void {
  mkdirSync(dirname(join(repo, file)), { recursive: true });
  writeFileSync(join(repo, file), text);
}
function commit(repo: string, msg: string, files: Record<string, string | null>): void {
  for (const [f, text] of Object.entries(files)) {
    if (text === null) git(repo, 'rm', '-q', f);
    else write(repo, f, text);
  }
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '-m', msg);
}
/** Tudo o que a previsão não pode mudar: o status (índice e arquivos) e as referências. */
const snapshot = (repo: string) => ({ status: git(repo, 'status', '--porcelain=v2', '--branch'), refs: git(repo, 'for-each-ref', '--format=%(refname) %(objectname)'), head: git(repo, 'rev-parse', 'HEAD') });
const unmerged = (repo: string): string[] => gitAny(repo, 'diff', '--name-only', '--diff-filter=U').split('\n').filter(Boolean).sort();
const paths = (p: ConflictPreview): string[] => (p.state === 'conflict' ? p.files.map((f) => f.path).sort() : []);

/** Prevê e confere que nada mudou no repositório. */
async function predictSafely(repo: string, req: Parameters<typeof predictConflicts>[1]): Promise<ConflictPreview> {
  clearPreviewCache();
  const before = snapshot(repo);
  const p = await predictConflicts(repo, req);
  expect(snapshot(repo)).toEqual(before);
  return p;
}

// ---- a saída do merge-tree (sem Git) --------------------------------------------------------------------------------------------------------------------
describe('ler a saída do git merge-tree', () => {
  const S = (n: number) => String(n).repeat(40).slice(0, 40);
  const out = [
    'a'.repeat(40),
    `100644 ${S(1)} 2\tadd.txt`,
    `100644 ${S(2)} 3\tadd.txt`,
    `100644 ${S(3)} 1\tdel.txt`,
    `100644 ${S(4)} 3\tdel.txt`,
    `100644 ${S(5)} 1\tf.txt`,
    `100644 ${S(6)} 2\tf.txt`,
    `100644 ${S(7)} 3\tf.txt`,
    '',
    '1', 'add.txt', 'Auto-merging', 'Auto-merging add.txt\n',
    '1', 'add.txt', 'CONFLICT (contents)', 'CONFLICT (add/add): Merge conflict in add.txt\n',
    '1', 'del.txt', 'CONFLICT (modify/delete)', 'CONFLICT (modify/delete): del.txt deleted in main\n',
    '1', 'f.txt', 'CONFLICT (contents)', 'CONFLICT (content): Merge conflict in f.txt\n',
    '',
  ].join('\0');

  it('a árvore, os estágios e as mensagens', () => {
    const m = parseMergeTree(out);
    expect(m.tree).toBe('a'.repeat(40));
    expect(m.entries).toHaveLength(7);
    expect(m.messages.map((x) => x.type)).toEqual(['Auto-merging', 'CONFLICT (contents)', 'CONFLICT (modify/delete)', 'CONFLICT (contents)']);
  });

  it('um arquivo por caminho, com o tipo e os blobs de cada lado', () => {
    const f = previewFiles(parseMergeTree(out));
    expect(f.map((x) => [x.path, x.kind])).toEqual([
      ['add.txt', 'both-added'],
      ['del.txt', 'modify-delete'],
      ['f.txt', 'content'],
    ]);
    expect(f[2]).toMatchObject({ base: S(5), ours: S(6), theirs: S(7) });
    expect(f[1]!.ours).toBeUndefined();
  });

  it('o tipo de cada mensagem de conflito', () => {
    expect(kindFromMessage('Auto-merging')).toBeNull();
    expect(kindFromMessage('CONFLICT (contents)')).toBe('content');
    expect(kindFromMessage('CONFLICT (binary)')).toBe('binary');
    expect(kindFromMessage('CONFLICT (submodule lacks merge base)')).toBe('submodule');
    expect(kindFromMessage('CONFLICT (add/add)')).toBe('both-added');
    expect(kindFromMessage('CONFLICT (modify/delete)')).toBe('modify-delete');
    expect(kindFromMessage('CONFLICT (rename/delete)')).toBe('rename');
    expect(kindFromMessage('CONFLICT (file/directory)')).toBe('other');
  });

  it('sem conflito, a saída é só a árvore', () => {
    const m = parseMergeTree(`${'b'.repeat(40)}\0`);
    expect(m).toEqual({ tree: 'b'.repeat(40), entries: [], messages: [] });
  });

  it('Git antigo: código 129 ou "unknown option"', () => {
    expect(isOldGitError(129, '')).toBe(true);
    expect(isOldGitError(128, "error: unknown option `write-tree'")).toBe(true);
    expect(isOldGitError(1, '')).toBe(false);
  });

  it('o pedido da tela: só passa o formato certo, e nenhuma revisão vira opção do git', () => {
    expect(parsePreviewRequest({ op: 'merge', target: 'feat/x' })).toEqual({ op: 'merge', target: 'feat/x' });
    expect(parsePreviewRequest({ op: 'merge', target: 'a', ours: 'b' })).toEqual({ op: 'merge', target: 'a', ours: 'b' });
    expect(parsePreviewRequest({ op: 'rebase', onto: 'main' })).toEqual({ op: 'rebase', onto: 'main' });
    expect(parsePreviewRequest({ op: 'cherry-pick', commits: ['abc', 'def'] })).toEqual({ op: 'cherry-pick', commits: ['abc', 'def'] });
    expect(parsePreviewRequest({ op: 'merge', target: '--output=x' })).toBeNull();
    expect(parsePreviewRequest({ op: 'merge', target: '' })).toBeNull();
    expect(parsePreviewRequest({ op: 'cherry-pick', commits: ['a', 7] })).toBeNull();
    expect(parsePreviewRequest({ op: 'reset', target: 'x' })).toBeNull();
    expect(parsePreviewRequest(null)).toBeNull();
  });
});

// ---- merge ----------------------------------------------------------------------------------------------------------------------------------------------
describe('merge: a previsão acerta e o merge de verdade confirma', () => {
  /** Faz o merge de verdade, lê os arquivos em conflito e desfaz. */
  function realMerge(repo: string, target: string): string[] {
    gitAny(repo, 'merge', '--no-commit', '--no-ff', target);
    const u = unmerged(repo);
    gitAny(repo, 'merge', '--abort');
    return u;
  }

  it(
    'merge limpo',
    async () => {
      const r = newRepo();
      commit(r, 'base', { 'a.txt': 'a\n', 'b.txt': 'b\n' });
      git(r, 'switch', '-q', '-c', 'lado');
      commit(r, 'lado', { 'b.txt': 'b do lado\n' });
      git(r, 'switch', '-q', 'main');
      commit(r, 'main', { 'a.txt': 'a da main\n' });
      const p = await predictSafely(r, { op: 'merge', target: 'lado' });
      expect(p).toEqual({ state: 'clean', op: 'merge' });
      expect(realMerge(r, 'lado')).toEqual([]);
    },
    T,
  );

  it(
    'conteúdo, adicionado dos dois lados, alterado × apagado e renomeado × apagado; renomeado × editado mescla sozinho',
    async () => {
      const r = newRepo();
      commit(r, 'base', { 'f.txt': 'a\nb\nc\n', 'ren.txt': 'r1\nr2\nr3\n', 'del.txt': 'k\n', 'rd.txt': 'q1\nq2\nq3\n', 'ok.txt': 'ok\n' });
      git(r, 'switch', '-q', '-c', 'lado');
      commit(r, 'lado', { 'f.txt': 'a\nB do lado\nc\n', 'add.txt': 'novo do lado\n', 'del.txt': 'k mudou\n', 'ren.txt': null, 'ren2.txt': 'r1\nr2\nr3\n', 'rd.txt': null, 'rd2.txt': 'q1\nq2\nq3\n' });
      git(r, 'switch', '-q', 'main');
      commit(r, 'main', { 'f.txt': 'a\nB da main\nc\n', 'add.txt': 'novo da main\n', 'del.txt': null, 'ren.txt': 'r1\nr2 editado\nr3\n', 'rd.txt': null });
      const p = await predictSafely(r, { op: 'merge', target: 'lado' });
      expect(p.state).toBe('conflict');
      const real = realMerge(r, 'lado');
      expect(paths(p)).toEqual(real);
      const kind = (f: string) => (p.state === 'conflict' ? p.files.find((x) => x.path === f)?.kind : undefined);
      expect(kind('f.txt')).toBe('content');
      expect(kind('add.txt')).toBe('both-added');
      expect(kind('del.txt')).toBe('modify-delete');
      expect(paths(p)).not.toContain('ren2.txt'); // renomeado de um lado e editado do outro: o Git junta sozinho
    },
    T,
  );

  it(
    'o alvo já está contido: nada a integrar',
    async () => {
      const r = newRepo();
      commit(r, 'base', { 'a.txt': 'a\n' });
      git(r, 'branch', 'velha');
      commit(r, 'depois', { 'a.txt': 'b\n' });
      expect(await predictSafely(r, { op: 'merge', target: 'velha' })).toEqual({ state: 'clean', op: 'merge', nothing: true });
    },
    T,
  );

  it(
    'histórias sem nada em comum, e revisão desconhecida: diz o motivo',
    async () => {
      const r = newRepo();
      commit(r, 'base', { 'a.txt': 'a\n' });
      git(r, 'switch', '-q', '--orphan', 'solta');
      commit(r, 'solta', { 'z.txt': 'z\n' });
      git(r, 'switch', '-q', 'main');
      expect(await predictSafely(r, { op: 'merge', target: 'solta' })).toMatchObject({ state: 'unavailable', reason: 'unrelated' });
      const p = await predictSafely(r, { op: 'merge', target: 'nao-existe' });
      expect(p).toMatchObject({ state: 'unavailable', reason: 'error' });
      expect(p.state === 'unavailable' && p.message).toMatch(/nao-existe/);
    },
    T,
  );

  it(
    'o resultado fica guardado; um commit novo refaz a conta',
    async () => {
      const r = newRepo();
      commit(r, 'base', { 'f.txt': 'a\n' });
      git(r, 'switch', '-q', '-c', 'lado');
      commit(r, 'lado', { 'f.txt': 'lado\n' });
      git(r, 'switch', '-q', 'main');
      commit(r, 'main', { 'f.txt': 'main\n' });
      clearPreviewCache();
      const runs: string[] = [];
      const off = onGitCommand((e) => e.command.includes('merge-tree') && runs.push(e.command));
      try {
        await predictConflicts(r, { op: 'merge', target: 'lado' });
        await predictConflicts(r, { op: 'merge', target: 'lado' });
        expect(runs).toHaveLength(1);
        commit(r, 'main de novo', { 'g.txt': 'g\n' });
        await predictConflicts(r, { op: 'merge', target: 'lado' });
        expect(runs).toHaveLength(2);
      } finally {
        off();
      }
    },
    T,
  );

  it(
    'cancelar e estourar o tempo: diz o motivo, sem lançar',
    async () => {
      const r = newRepo();
      commit(r, 'base', { 'f.txt': 'a\n' });
      git(r, 'branch', 'lado');
      clearPreviewCache();
      const ctrl = new AbortController();
      ctrl.abort();
      expect(await predictConflicts(r, { op: 'merge', target: 'lado' }, { signal: ctrl.signal })).toMatchObject({ state: 'unavailable', reason: 'aborted' });
      expect(await predictConflicts(r, { op: 'merge', target: 'lado' }, { timeoutMs: 1 })).toMatchObject({ state: 'unavailable', reason: 'timeout' });
    },
    T,
  );
});

// ---- rebase e cherry-pick -------------------------------------------------------------------------------------------------------------------------------
describe('rebase e cherry-pick: commit a commit', () => {
  /** main muda a linha 2 de c.txt; feat tem 7 commits, e o 3º muda a mesma linha. */
  function sevenCommits(): string {
    const r = newRepo();
    commit(r, 'base', { 'c.txt': '1\n2\n3\n' });
    git(r, 'switch', '-q', '-c', 'feat');
    for (let i = 1; i <= 7; i++) commit(r, `feat ${i}`, i === 3 ? { 'c.txt': '1\n2 do feat\n3\n' } : { [`f${i}.txt`]: `${i}\n` });
    git(r, 'switch', '-q', 'main');
    commit(r, 'main', { 'c.txt': '1\n2 da main\n3\n' });
    git(r, 'switch', '-q', 'feat');
    return r;
  }

  it(
    'rebase de 7 commits com conflito no 3º: aponta o 3º, e o rebase de verdade para nele',
    async () => {
      const r = sevenCommits();
      const p = await predictSafely(r, { op: 'rebase', onto: 'main' });
      expect(p.state).toBe('conflict');
      if (p.state !== 'conflict') return;
      expect(p.step).toMatchObject({ index: 3, total: 7, subject: 'feat 3' });
      expect(paths(p)).toEqual(['c.txt']);
      gitAny(r, 'rebase', 'main');
      const gitDir = git(r, 'rev-parse', '--absolute-git-dir');
      expect(readFileSync(join(gitDir, 'rebase-merge', 'msgnum'), 'utf8').trim()).toBe('3');
      expect(git(r, 'rev-parse', 'REBASE_HEAD')).toBe(p.step!.sha);
      expect(unmerged(r)).toEqual(['c.txt']);
      gitAny(r, 'rebase', '--abort');
    },
    T,
  );

  it(
    'rebase limpo: simula todos os commits',
    async () => {
      const r = newRepo();
      commit(r, 'base', { 'c.txt': '1\n' });
      git(r, 'switch', '-q', '-c', 'feat');
      for (let i = 1; i <= 4; i++) commit(r, `feat ${i}`, { [`f${i}.txt`]: `${i}\n` });
      git(r, 'switch', '-q', 'main');
      commit(r, 'main', { 'm.txt': 'm\n' });
      git(r, 'switch', '-q', 'feat');
      expect(await predictSafely(r, { op: 'rebase', onto: 'main' })).toEqual({ state: 'clean', op: 'rebase', steps: 4 });
      gitAny(r, 'rebase', 'main');
      expect(unmerged(r)).toEqual([]);
    },
    T,
  );

  it(
    'cherry-pick limpo, e com conflito no 2º de 3 (o cherry-pick de verdade confirma)',
    async () => {
      const r = sevenCommits();
      const log = git(r, 'log', '--reverse', '--format=%H', 'main..feat').split('\n');
      git(r, 'switch', '-q', 'main');
      // limpo: o 1º e o 2º do feat
      expect(await predictSafely(r, { op: 'cherry-pick', commits: [log[0]!, log[1]!] })).toEqual({ state: 'clean', op: 'cherry-pick', steps: 2 });
      // conflito: o 2º, o 3º (que muda a mesma linha da main) e o 4º
      const p = await predictSafely(r, { op: 'cherry-pick', commits: [log[1]!, log[2]!, log[3]!] });
      expect(p.state).toBe('conflict');
      if (p.state !== 'conflict') return;
      expect(p.step).toMatchObject({ index: 2, total: 3, sha: log[2] });
      gitAny(r, 'cherry-pick', log[1]!, log[2]!, log[3]!);
      expect(git(r, 'rev-parse', 'CHERRY_PICK_HEAD')).toBe(log[2]);
      expect(unmerged(r)).toEqual(paths(p));
      gitAny(r, 'cherry-pick', '--abort');
    },
    T,
  );

  it(
    'nada para aplicar: o branch já está no destino',
    async () => {
      const r = newRepo();
      commit(r, 'base', { 'a.txt': 'a\n' });
      git(r, 'branch', 'feat');
      commit(r, 'main', { 'b.txt': 'b\n' });
      git(r, 'switch', '-q', 'feat');
      expect(await predictSafely(r, { op: 'rebase', onto: 'main' })).toEqual({ state: 'clean', op: 'rebase', nothing: true, steps: 0 });
    },
    T,
  );
});

// ---- desempenho -----------------------------------------------------------------------------------------------------------------------------------------
describe('desempenho', () => {
  it(
    '20 mil arquivos, 300 mudados de cada lado e 50 em conflito: dentro de 5 s',
    async () => {
      const r = newRepo();
      // monta a história pelo fast-import: criar 20 mil arquivos no disco seria lento demais para um teste
      const N = 20_000;
      const blob = (mark: number, text: string) => `blob\nmark :${mark}\ndata ${Buffer.byteLength(text)}\n${text}\n`;
      const parts: string[] = [];
      let mark = 1;
      const baseMarks: number[] = [];
      for (let i = 0; i < N; i++) {
        parts.push(blob(mark, `linha ${i}\n`));
        baseMarks.push(mark++);
      }
      const when = 'T <t@t> 1700000000 +0000';
      const commitCmd = (ref: string, cm: number, msg: string, from: number | null, files: [number, number][]) =>
        `commit ${ref}\nmark :${cm}\ncommitter ${when}\ndata ${msg.length}\n${msg}\n${from ? `from :${from}\n` : ''}${files.map(([m, i]) => `M 100644 :${m} d${Math.floor(i / 1000)}/f${i}.txt\n`).join('')}\n`;
      const baseCommit = mark++;
      parts.push(commitCmd('refs/heads/main', baseCommit, 'base', null, baseMarks.map((m, i) => [m, i])));
      const side = (ref: string, from: number, a: number, b: number, tag: string) => {
        const files: [number, number][] = [];
        for (let i = a; i < b; i++) {
          parts.push(blob(mark, `linha ${i} ${tag}\n`));
          files.push([mark++, i]);
        }
        parts.push(commitCmd(ref, mark++, tag, from, files));
      };
      side('refs/heads/main', baseCommit, 0, 300, 'main');
      side('refs/heads/lado', baseCommit, 250, 550, 'lado');
      execFileSync('git', ['fast-import', '--quiet'], { cwd: r, input: parts.join('') });
      git(r, 'read-tree', 'main');
      git(r, 'checkout-index', '-a', '-f');

      clearPreviewCache();
      const t0 = performance.now();
      const p = await predictConflicts(r, { op: 'merge', target: 'lado' });
      const ms = Math.round(performance.now() - t0);
      console.log(`previsão de merge com ${N} arquivos: ${ms} ms`);
      expect(p.state).toBe('conflict');
      expect(paths(p)).toHaveLength(50);
      expect(ms).toBeLessThan(5000);
    },
    120_000,
  );
});
