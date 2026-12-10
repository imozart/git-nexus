// Bisect guiado (issue #303), com Git de verdade num repositório de 100 commits com um defeito conhecido:
// - a bissecção manual (Bom/Ruim/Pular) e a automática chegam ao MESMO culpado que o `git bisect run` direto, inclusive com um commit pulado;
// - só sobrando pulados, o resultado é ambíguo (a lista), como no Git;
// - Encerrar e Desfazer devolvem o branch original; recusa começar sujo (ou guarda num stash e devolve ao encerrar);
// - uma bissecção começada no terminal é lida e controlada pelo app;
// - o comando automático respeita o limite de tempo, para com código ≥ 128 e com Parar.
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import {
  bisectVerdict,
  getBisectState,
  logWithoutLastMark,
  markBisect,
  resetBisect,
  runGit,
  splitBisectArgs,
  startBisect,
  startBisectRun,
  stopBisectRun,
  undoBisect,
  waitBisectRun,
} from '../src/index.js';

const dirs: string[] = [];
afterAll(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));
const g = (cwd: string, ...a: string[]) => runGit(cwd, a, { check: false });

/** Um diretório de trabalho com os scripts de teste (fora do repositório). */
const work = realpathSync.native(mkdtempSync(join(tmpdir(), 'gitnexus-bisect-t-')));
dirs.push(work);
const script = (name: string, body: string): string => {
  const p = join(work, name);
  writeFileSync(p, body);
  return p;
};
/** O teste do projeto: o arquivo `status` diz se o commit tem o defeito (`bug`), não compila (`skip`) ou está bom. */
const CHECK = script('check.js', "const s = require('fs').readFileSync('status', 'utf8').trim(); process.exit(s === 'bug' ? 1 : s === 'skip' ? 125 : 0);\n");
const SLEEP = script('sleep.js', 'setTimeout(() => {}, 60000);\n');
const EXIT200 = script('exit200.js', 'process.exit(200);\n');
const node = (p: string) => `node "${p}"`;

/**
 * `n` commits (via fast-import: rápido no Windows): o defeito entra no commit `bugAt` (1-based) e fica; os commits de `skips` "não compilam".
 * Devolve o repositório e os hashes na ordem (o índice 0 é o commit 1).
 */
async function history(n: number, bugAt: number, skips: number[] = []): Promise<{ repo: string; c: string[] }> {
  const repo = realpathSync.native(mkdtempSync(join(tmpdir(), 'gitnexus-bisect-')));
  dirs.push(repo);
  await g(repo, 'init', '-q', '-b', 'main');
  for (const [k, v] of [['user.email', 't@e.com'], ['user.name', 'T'], ['commit.gpgsign', 'false'], ['core.autocrlf', 'false'], ['core.fsmonitor', 'false']]) await g(repo, 'config', k!, v!); // sem fsmonitor: não deixa daemon vivo
  let s = '';
  for (let i = 1; i <= n; i++) {
    const status = skips.includes(i) ? 'skip' : i >= bugAt ? 'bug' : 'ok';
    const data = `${status}\n`;
    const app = `versão ${i}\n`;
    const msg = `commit ${i}`;
    s += `commit refs/heads/main\nmark :${i}\ncommitter T <t@e.com> ${1_700_000_000 + i * 60} +0000\ndata ${Buffer.byteLength(msg)}\n${msg}\n`;
    if (i > 1) s += `from :${i - 1}\n`;
    s += `M 100644 inline status\ndata ${Buffer.byteLength(data)}\n${data}M 100644 inline app.txt\ndata ${Buffer.byteLength(app)}\n${app}\n`;
  }
  await runGit(repo, ['fast-import', '--quiet'], { stdin: s });
  await g(repo, 'checkout', '-q', '-f', 'main');
  const c = (await g(repo, 'rev-list', '--reverse', 'main')).stdout.trim().split('\n');
  return { repo, c };
}

/** O culpado segundo o `git bisect run` de verdade, num clone (para não mexer no repositório do teste). */
async function gitSaysCulprit(repo: string, good: string): Promise<{ first: string | null; output: string }> {
  const clone = realpathSync.native(mkdtempSync(join(tmpdir(), 'gitnexus-bisect-c-')));
  dirs.push(clone);
  await g(tmpdir(), 'clone', '-q', repo, clone);
  await g(clone, 'bisect', 'start', 'HEAD', good);
  const r = await g(clone, 'bisect', 'run', 'node', CHECK);
  const out = r.stdout + r.stderr;
  return { first: /([0-9a-f]{40}) is the first '?bad'? commit/.exec(out)?.[1] ?? null, output: out };
}

/** A bissecção manual: lê o `status` do commit em teste e marca como uma pessoa marcaria. */
async function manual(repo: string): Promise<Awaited<ReturnType<typeof getBisectState>>> {
  let st = await getBisectState(repo);
  for (let i = 0; i < 40 && st.active && !st.culprit && !st.ambiguous.length; i++) {
    const s = readFileSync(join(repo, 'status'), 'utf8').trim();
    st = await markBisect(repo, s === 'bug' ? 'bad' : s === 'skip' ? 'skip' : 'good');
  }
  return st;
}

describe('parte pura', () => {
  it('lê as palavras com as aspas do Git', () => {
    expect(splitBisectArgs("git bisect start 'HEAD' 'v1' '--' 'a b' 'it'\\''s'")).toEqual(['git', 'bisect', 'start', 'HEAD', 'v1', '--', 'a b', "it's"]);
    expect(splitBisectArgs("''")).toEqual(['']);
  });

  it('o log sem a última marca, com as revisões do começo trocadas pelos hashes', () => {
    const h = (c: string) => c.repeat(40);
    const log = `# bad: [${h('b')}] ruim\n# good: [${h('a')}] bom\ngit bisect start 'HEAD' 'v1'\n# good: [${h('c')}] x\ngit bisect good ${h('c')}\n# skip: [${h('d')}] y\ngit bisect skip ${h('d')}\n`;
    expect(logWithoutLastMark(log, { bad: 'bad', good: 'good' })).toBe(`git bisect start '${h('b')}' '${h('a')}'\ngit bisect good ${h('c')}\n`);
    expect(logWithoutLastMark(`# bad: [${h('b')}] r\n# good: [${h('a')}] b\ngit bisect start 'HEAD' 'v1'\n`, { bad: 'bad', good: 'good' })).toBeNull();
    // com caminhos depois do "--": ficam como estão
    expect(logWithoutLastMark(`# bad: [${h('b')}] r\n# good: [${h('a')}] b\ngit bisect start 'HEAD' 'v1' '--' 'src'\ngit bisect bad ${h('c')}\n`, { bad: 'bad', good: 'good' })).toBe(
      `git bisect start '${h('b')}' '${h('a')}' '--' 'src'\n`,
    );
  });

  it('códigos de saída como o git bisect run: 0 bom, 125 pular, 1–127 ruim, o resto para', () => {
    expect([0, 1, 125, 127, 128, 200, -1].map(bisectVerdict)).toEqual(['good', 'bad', 'skip', 'bad', 'stop', 'stop', 'stop']);
  });
});

// cada teste no seu repositório: rodam juntos (no Windows cada `git` custa caro, e em fila o arquivo passava de 2 min)
describe.concurrent('manual e automática chegam ao mesmo culpado do git bisect run', () => {
  it('100 commits, defeito no 63: manual = automática = git', async () => {
    const { repo, c } = await history(100, 63);
    const git = await gitSaysCulprit(repo, c[0]!);
    expect(git.first).toBe(c[62]);

    let st = await startBisect(repo, { bad: 'HEAD', good: [c[0]!] });
    expect(st.active && st.remaining === 99 && st.steps === 7 && st.original === 'main').toBe(true);
    st = await manual(repo);
    expect(st.culprit?.hash).toBe(git.first);
    expect(st.culprit?.subject).toBe('commit 63');
    expect(st.culprit?.files).toEqual(['app.txt', 'status']);
    expect(st.log).toMatch(/first bad commit|first 'bad' commit/);
    await resetBisect(repo);

    await startBisect(repo, { bad: 'main', good: [c[0]!] });
    await startBisectRun(repo, node(CHECK), 60);
    const run = await waitBisectRun(repo);
    expect(run?.running).toBe(false);
    expect(run?.stopped).toBeUndefined();
    expect(run?.steps.length).toBeGreaterThan(4);
    expect(run?.steps.every((s) => s.verdict === (s.code === 0 ? 'good' : 'bad'))).toBe(true);
    expect(run?.output).toContain('$ node');
    expect((await getBisectState(repo)).culprit?.hash).toBe(git.first);
    await resetBisect(repo);
    expect((await g(repo, 'symbolic-ref', '--short', 'HEAD')).stdout.trim()).toBe('main');
  }, 120_000);

  it('com um commit pulado no meio, os dois ainda batem com o git', async () => {
    const { repo, c } = await history(40, 30, [19, 20, 21]); // pulados em volta do meio: a primeira escolha do Git cai neles
    const git = await gitSaysCulprit(repo, c[0]!);
    expect(git.first).toBe(c[29]);
    await startBisect(repo, { bad: 'HEAD', good: [c[0]!] });
    expect((await manual(repo)).culprit?.hash).toBe(git.first);
    await resetBisect(repo);
    await startBisect(repo, { bad: 'HEAD', good: [c[0]!] });
    await startBisectRun(repo, node(CHECK), 60);
    await waitBisectRun(repo);
    expect((await getBisectState(repo)).culprit?.hash).toBe(git.first);
    await resetBisect(repo);
  }, 120_000);

  it('só sobram pulados: resultado ambíguo, com os mesmos commits que o git lista', async () => {
    const { repo, c } = await history(12, 7, [6]);
    const git = await gitSaysCulprit(repo, c[0]!);
    expect(git.first).toBeNull();
    await startBisect(repo, { bad: 'HEAD', good: [c[0]!] });
    const st = await manual(repo);
    expect(st.culprit).toBeNull();
    expect(st.ambiguous.map((x) => x.hash).sort()).toEqual([c[5]!, c[6]!].sort());
    for (const x of st.ambiguous) expect(git.output).toContain(x.hash);
    await resetBisect(repo);
  }, 60_000);
});

// cada teste no seu repositório: rodam juntos (no Windows cada `git` custa caro, e em fila o arquivo passava de 2 min)
describe.concurrent('segurança: encerrar, desfazer, alterações', () => {
  it('a automática com um comando entre aspas (node -e "…") termina no culpado', async () => {
    const { repo, c } = await history(20, 13);
    await startBisect(repo, { bad: 'HEAD', good: [c[2]!] });
    await startBisectRun(repo, `node -e "process.exit(require('fs').readFileSync('status','utf8').includes('bug') ? 1 : 0)"`, 30);
    const run = await waitBisectRun(repo, 50_000);
    expect(run?.running).toBe(false);
    expect(run?.stopped ?? null).toBeNull();
    expect((await getBisectState(repo)).culprit?.hash).toBe(c[12]);
    await resetBisect(repo);
  }, 60_000);

  it('começando por uma tag e guardando as alterações num stash, a primeira marca já pode ser desfeita', async () => {
    const { repo, c } = await history(20, 13);
    await g(repo, 'tag', 'v1.0', c[2]!);
    writeFileSync(join(repo, 'app.txt'), 'mexido\n');
    await startBisect(repo, { bad: 'HEAD', good: ['v1.0'], stash: true });
    const s1 = await markBisect(repo, 'good');
    expect(s1.undoable).toBe(1);
    await resetBisect(repo);
  }, 60_000);

  it('Desfazer volta a marca (mesmo commit em teste) e Encerrar ainda volta para o branch original', async () => {
    const { repo, c } = await history(40, 30);
    await startBisect(repo, { bad: 'HEAD', good: [c[0]!] });
    const s1 = await markBisect(repo, 'good');
    const s2 = await markBisect(repo, 'bad');
    expect(s2.undoable).toBe(2);
    const u = await undoBisect(repo);
    expect(u.current?.hash).toBe(s1.current?.hash);
    expect(u.good.sort()).toEqual(s1.good.sort());
    expect(u.bad).toBe(s1.bad);
    expect(u.undoable).toBe(1);
    expect(u.original).toBe('main');
    await undoBisect(repo);
    await expect(undoBisect(repo)).rejects.toThrow(/desfazer|undo/i);
    await resetBisect(repo);
    expect((await g(repo, 'symbolic-ref', '--short', 'HEAD')).stdout.trim()).toBe('main');
    expect((await g(repo, 'status', '--porcelain')).stdout.trim()).toBe('');
    expect((await getBisectState(repo)).active).toBe(false);
  }, 60_000);

  it('recusa começar com alterações; com o stash do app, guarda e devolve ao encerrar', async () => {
    const { repo, c } = await history(20, 10);
    writeFileSync(join(repo, 'app.txt'), 'mexido\n');
    await expect(startBisect(repo, { bad: 'HEAD', good: [c[0]!] })).rejects.toThrow(/alterações|changes/i);
    expect((await getBisectState(repo)).active).toBe(false);
    const st = await startBisect(repo, { bad: 'HEAD', good: [c[0]!], stash: true });
    expect(st.active && st.stashed).toBe(true);
    await markBisect(repo, 'good');
    const r = await resetBisect(repo);
    expect(r.warning).toBeNull();
    expect(readFileSync(join(repo, 'app.txt'), 'utf8')).toBe('mexido\n');
    expect((await g(repo, 'stash', 'list')).stdout.trim()).toBe('');
    expect((await g(repo, 'symbolic-ref', '--short', 'HEAD')).stdout.trim()).toBe('main');
  }, 60_000);

  it('recusa revisão desconhecida, opção disfarçada e bom = ruim', async () => {
    const { repo, c } = await history(5, 3);
    await expect(startBisect(repo, { bad: 'HEAD', good: ['nao-existe'] })).rejects.toThrow(/nao-existe/);
    await expect(startBisect(repo, { bad: '--help', good: [c[0]!] })).rejects.toThrow(/desconhecida|unknown/i);
    await expect(startBisect(repo, { bad: 'HEAD', good: [] })).rejects.toThrow(/bom|good/i);
    await expect(startBisect(repo, { bad: 'HEAD', good: ['main'] })).rejects.toThrow(/mesmo|same/i);
    expect((await getBisectState(repo)).active).toBe(false);
  });

  it('bom "há N dias" vira o último commit antes da data; sem commit tão antigo, diz isso', async () => {
    const { repo, c } = await history(10, 99); // commits de 2023, sem defeito
    for (const i of [1, 2, 3]) {
      writeFileSync(join(repo, 'status'), 'bug\n');
      writeFileSync(join(repo, 'app.txt'), `hoje ${i}\n`);
      await g(repo, 'commit', '-qam', `hoje ${i}`); // data de agora
    }
    const st = await startBisect(repo, { bad: 'HEAD', good: ['before:1'] });
    expect(st.good).toEqual([c[9]]);
    expect(st.remaining).toBe(3);
    await resetBisect(repo);
    await expect(startBisect(repo, { bad: 'HEAD', good: ['before:99999'] })).rejects.toThrow(/antes de|before/i);
    expect((await getBisectState(repo)).active).toBe(false);
  }, 60_000);

  it('bissecção começada no terminal: o app lê e controla', async () => {
    const { repo, c } = await history(30, 20);
    await g(repo, 'bisect', 'start', 'HEAD', c[0]!);
    const st = await getBisectState(repo);
    expect(st.active && !!st.current && st.remaining === 29 && st.undoable === 0).toBe(true);
    expect(st.original).toBe('main');
    expect((await manual(repo)).culprit?.hash).toBe(c[19]);
    await resetBisect(repo);
    expect((await g(repo, 'symbolic-ref', '--short', 'HEAD')).stdout.trim()).toBe('main');
  }, 60_000);
});

// cada teste no seu repositório: rodam juntos (no Windows cada `git` custa caro, e em fila o arquivo passava de 2 min)
describe.concurrent('automática: tempo, código e Parar', () => {
  it('passa do limite de tempo: para sem marcar', async () => {
    const { repo, c } = await history(10, 5);
    const before = await startBisect(repo, { bad: 'HEAD', good: [c[0]!] });
    await startBisectRun(repo, node(SLEEP), 5);
    const run = await waitBisectRun(repo, 30_000);
    expect(run?.stopped).toBe('timeout');
    const st = await getBisectState(repo);
    expect(st.current?.hash).toBe(before.current?.hash);
    expect(st.undoable).toBe(0);
    await resetBisect(repo);
  }, 40_000);

  it('código 200 para (como o git bisect run), e Parar encerra o comando do passo', async () => {
    const { repo, c } = await history(10, 5);
    await startBisect(repo, { bad: 'HEAD', good: [c[0]!] });
    await startBisectRun(repo, node(EXIT200), 30);
    const run = await waitBisectRun(repo);
    expect(run?.stopped).toBe('code');
    expect(run?.steps[0]?.code).toBe(200);
    await startBisectRun(repo, node(SLEEP), 120);
    await expect(startBisectRun(repo, node(CHECK), 30)).rejects.toThrow(/rodando|running/i);
    await expect(markBisect(repo, 'good')).rejects.toThrow(/rodando|running/i);
    await new Promise((r) => setTimeout(r, 400));
    const t0 = Date.now();
    await stopBisectRun(repo);
    const stopped = await waitBisectRun(repo, 20_000);
    expect(stopped?.stopped).toBe('user');
    expect(Date.now() - t0).toBeLessThan(15_000);
    expect((await getBisectState(repo)).undoable).toBe(0);
    await resetBisect(repo);
  }, 60_000);
});
