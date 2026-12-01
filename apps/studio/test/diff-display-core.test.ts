import { describe, expect, it } from 'vitest';
import { makeRanger } from '@git-nexus/git-core/pure';
import { MAX_OPEN_ALL, OPEN_FIRST, expandAll, headerLength, initialOpen, makeQueue, parseUnified, rowSegs, segsOf, signOf, splitRows, wordMarks } from '../src/entrypoints/renderer/diff-display-core';

const DIFF = [
  'diff --git a/src/a.ts b/src/a.ts',
  'index 1111111..2222222 100644',
  '--- a/src/a.ts',
  '+++ b/src/a.ts',
  '@@ -1,4 +1,5 @@',
  ' const a = 1;',
  '-const total = soma(a, b);',
  '-log(total);',
  '+const total = somar(a, b, c);',
  '+log(total);',
  '+extra();',
  ' fim();',
  '@@ -10,2 +11,1 @@ function x() {',
  '-sai();',
  ' fica();',
  '\\ No newline at end of file',
  '',
].join('\n');

describe('parseUnified', () => {
  const rows = parseUnified(DIFF);

  it('separa cabeçalho, trechos e linhas, sem o sinal', () => {
    expect(rows.slice(0, 4).every((r) => r.kind === 'meta')).toBe(true);
    expect(rows[4]).toEqual({ kind: 'hunk', text: '@@ -1,4 +1,5 @@' });
    expect(rows[5]).toEqual({ kind: 'ctx', text: 'const a = 1;', oldNo: 1, newNo: 1 });
    expect(rows[6]).toEqual({ kind: 'del', text: 'const total = soma(a, b);', oldNo: 2 });
    expect(rows[8]).toEqual({ kind: 'add', text: 'const total = somar(a, b, c);', newNo: 2 });
  });

  it('numera as linhas pelos cabeçalhos dos trechos', () => {
    const fim = rows.find((r) => r.text === 'fim();')!;
    expect([fim.oldNo, fim.newNo]).toEqual([4, 5]);
    const sai = rows.find((r) => r.text === 'sai();')!;
    expect(sai.oldNo).toBe(10);
    const fica = rows.find((r) => r.text === 'fica();')!;
    expect([fica.oldNo, fica.newNo]).toEqual([11, 11]);
  });

  it('o aviso de "sem quebra de linha no fim" é cabeçalho, e a última quebra não vira uma linha vazia', () => {
    expect(rows[rows.length - 1]).toEqual({ kind: 'meta', text: '\\ No newline at end of file' });
  });

  it('aceita CRLF e corta em `max` linhas', () => {
    expect(parseUnified(DIFF.replace(/\n/g, '\r\n'))).toEqual(rows);
    expect(parseUnified(DIFF, 3)).toHaveLength(3);
  });

  it('um "+++" ou "---" de cabeçalho não é linha adicionada nem removida', () => {
    expect(rows.filter((r) => r.kind === 'add').map((r) => r.text)).toEqual(['const total = somar(a, b, c);', 'log(total);', 'extra();']);
  });
});

describe('headerLength', () => {
  it('o cabeçalho do Git vai até o primeiro trecho', () => {
    expect(headerLength(parseUnified(DIFF))).toBe(4);
  });
  it('em arquivo binário o aviso "Binary files … differ" fica (é o único conteúdo)', () => {
    const rows = parseUnified(['diff --git a/x.bin b/x.bin', 'new file mode 100644', 'index 0000000..69b23c3', 'Binary files /dev/null and b/x.bin differ', ''].join(String.fromCharCode(10)));
    expect(headerLength(rows)).toBe(3);
    expect(rows[3]!.text).toMatch(/^Binary files/);
  });
});

describe('splitRows (lado a lado)', () => {
  const rows = parseUnified(DIFF);
  const split = splitRows(rows);
  const text = (i: number | undefined) => (i === undefined ? null : rows[i]!.text);

  it('contexto dos dois lados, removidas à esquerda e adicionadas à direita, par a par', () => {
    const lines = split.filter((s) => s.kind === 'line').map((s) => (s.kind === 'line' ? [text(s.left), text(s.right)] : null));
    expect(lines.slice(0, 5)).toEqual([
      ['const a = 1;', 'const a = 1;'],
      ['const total = soma(a, b);', 'const total = somar(a, b, c);'],
      ['log(total);', 'log(total);'],
      [null, 'extra();'],
      ['fim();', 'fim();'],
    ]);
    expect(lines.slice(5)).toEqual([
      ['sai();', null],
      ['fica();', 'fica();'],
    ]);
  });

  it('trecho e cabeçalho ocupam a largura toda e guardam o índice da linha (para saltar entre trechos)', () => {
    const hunks = split.filter((s) => s.kind === 'hunk');
    expect(hunks.map((h) => (h.kind === 'hunk' ? rows[h.at]!.text.slice(0, 2) : ''))).toEqual(['@@', '@@']);
  });
});

describe('wordMarks (palavra por palavra)', () => {
  const rows = parseUnified(DIFF);
  const marks = wordMarks(rows);

  it('marca só o que mudou dentro de cada par (removida × a que entrou no lugar)', () => {
    const del = rows.findIndex((r) => r.text === 'const total = soma(a, b);');
    const add = rows.findIndex((r) => r.text === 'const total = somar(a, b, c);');
    const cut = (i: number) => marks.get(i)!.map((m) => rows[i]!.text.slice(m.start, m.end));
    expect(cut(del)).toEqual(['soma']);
    expect(cut(add)).toEqual(['somar', ', c']);
  });

  it('linha igual no par e linha sem par não ganham marca', () => {
    const logs = rows.flatMap((r, i) => (r.text === 'log(total);' ? [i] : []));
    for (const i of logs) expect(marks.has(i)).toBe(false);
    expect(marks.has(rows.findIndex((r) => r.text === 'extra();'))).toBe(false);
    expect(marks.has(rows.findIndex((r) => r.text === 'sai();'))).toBe(false);
  });

  it('acima do limite de pares desliga (a tela abre na hora)', () => {
    expect(wordMarks(rows, 1).size).toBe(0);
  });
});

describe('segsOf e rowSegs', () => {
  it('sem marca, a linha inteira', () => {
    expect(segsOf('abc', [], [])).toEqual([{ text: 'abc', hit: false, word: false }]);
  });

  it('busca e palavra sobrepostas viram pedaços com as duas marcas', () => {
    expect(segsOf('abcdef', [[1, 4]], [{ start: 3, end: 5 }])).toEqual([
      { text: 'a', hit: false, word: false },
      { text: 'bc', hit: true, word: false },
      { text: 'd', hit: true, word: true },
      { text: 'e', hit: false, word: true },
      { text: 'f', hit: false, word: false },
    ]);
  });

  it('a busca só marca linhas + e − (o contexto fica limpo)', () => {
    const rows = parseUnified(DIFF);
    const segs = rowSegs(rows, makeRanger({ text: 'total' }), null);
    const ctx = rows.findIndex((r) => r.kind === 'ctx');
    expect(segs[ctx]!.some((s) => s.hit)).toBe(false);
    const add = rows.findIndex((r) => r.text === 'log(total);' && r.kind === 'add');
    expect(segs[add]!.filter((s) => s.hit).map((s) => s.text)).toEqual(['total']);
  });

  it('o sinal da linha é texto', () => {
    expect([signOf('add'), signOf('del'), signOf('ctx'), signOf('hunk')]).toEqual(['+', '-', ' ', '']);
  });
});

describe('todos os arquivos', () => {
  const paths = Array.from({ length: MAX_OPEN_ALL + 5 }, (_, i) => `f${i}.ts`);

  it('os primeiros abrem sozinhos; "Expandir todos" para no limite e avisa', () => {
    expect(initialOpen(paths)).toHaveLength(OPEN_FIRST);
    expect(initialOpen(paths.slice(0, 2))).toEqual(['f0.ts', 'f1.ts']);
    expect(expandAll(paths)).toEqual({ open: paths.slice(0, MAX_OPEN_ALL), capped: true });
    expect(expandAll(paths.slice(0, 3)).capped).toBe(false);
  });

  it('a fila roda no máximo `limit` pedidos ao mesmo tempo, na ordem, e cancel() descarta o que não começou', async () => {
    const q = makeQueue(2);
    const started: number[] = [];
    const release: Array<() => void> = [];
    for (let i = 0; i < 5; i++)
      q.push(
        () =>
          new Promise<void>((r) => {
            started.push(i);
            release.push(r);
          }),
      );
    expect(started).toEqual([0, 1]);
    expect(q.running).toBe(2);
    release[0]!();
    await new Promise((r) => setTimeout(r, 0));
    expect(started).toEqual([0, 1, 2]);
    q.cancel();
    release[1]!();
    release[2]!();
    await new Promise((r) => setTimeout(r, 0));
    expect(started).toEqual([0, 1, 2]);
    expect(q.running).toBe(0);
  });

  it('um pedido que falha não trava a fila', async () => {
    const q = makeQueue(1);
    const done: string[] = [];
    q.push(() => Promise.reject(new Error('x')));
    q.push(async () => void done.push('b'));
    await new Promise((r) => setTimeout(r, 0));
    expect(done).toEqual(['b']);
  });
});
