// Como mostrar o diff de um arquivo (#344): unificado ou lado a lado, com o que mudou DENTRO da linha marcado (palavra por palavra) e o que a busca procurou.
// Tudo sai do texto do `git show`/`git diff` (unificado): o lado a lado não pede ao Git as duas versões do arquivo, só realinha os trechos. Puro (sem Vue nem `window`).
import { wordDiff, type CharRange, type Ranger } from '@git-nexus/git-core/pure';

export type UniKind = 'meta' | 'hunk' | 'ctx' | 'add' | 'del';

/** Uma linha do diff unificado, sem o sinal (`+`, `-`, espaço) e com os números da linha antiga e da nova. */
export interface UniRow {
  kind: UniKind;
  text: string;
  oldNo?: number;
  newNo?: number;
}

const HUNK = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/;

/** Lê o diff unificado linha a linha (no máximo `max` linhas: o resto a tela corta). */
export function parseUnified(diff: string, max = 30_000): UniRow[] {
  const out: UniRow[] = [];
  let inHunk = false;
  let o = 0;
  let n = 0;
  const lines = diff.split('\n');
  if (lines[lines.length - 1] === '') lines.pop();
  for (const raw of lines) {
    if (out.length >= max) break;
    const line = raw.endsWith('\r') ? raw.slice(0, -1) : raw;
    if (line.startsWith('diff --git ')) inHunk = false;
    const h = HUNK.exec(line);
    if (h) {
      inHunk = true;
      o = Number(h[1]);
      n = Number(h[2]);
      out.push({ kind: 'hunk', text: line });
    } else if (inHunk && line.startsWith('+')) out.push({ kind: 'add', text: line.slice(1), newNo: n++ });
    else if (inHunk && line.startsWith('-')) out.push({ kind: 'del', text: line.slice(1), oldNo: o++ });
    else if (inHunk && line.startsWith(' ')) out.push({ kind: 'ctx', text: line.slice(1), oldNo: o++, newNo: n++ });
    else out.push({ kind: 'meta', text: line }); // cabeçalho, "\ No newline at end of file", linha vazia fora de trecho
  }
  return out;
}

/** Os blocos de mudança (linhas `-` seguidas de linhas `+`, sem nada entre elas): as removidas e as adicionadas, em índices de `rows`. */
function changeBlocks(rows: readonly UniRow[]): Array<{ dels: number[]; adds: number[] }> {
  const out: Array<{ dels: number[]; adds: number[] }> = [];
  let cur: { dels: number[]; adds: number[] } | null = null;
  rows.forEach((r, i) => {
    if (r.kind === 'del') {
      if (!cur || cur.adds.length) out.push((cur = { dels: [], adds: [] }));
      cur.dels.push(i);
    } else if (r.kind === 'add') {
      if (!cur) out.push((cur = { dels: [], adds: [] }));
      cur.adds.push(i);
    } else if (r.kind !== 'meta' || !r.text.startsWith('\\')) cur = null; // o aviso de "sem quebra de linha no fim" não separa o bloco
  });
  return out;
}

/** Acima disto (pares de linhas) a marcação por palavra desliga: o custo cresce com cada par e a tela tem de abrir na hora. */
export const MAX_WORD_PAIRS = 2000;

/**
 * Palavra por palavra: em cada bloco de mudança, a 1ª linha removida é comparada com a 1ª adicionada, a 2ª com a 2ª e assim por diante; o que difere
 * dentro de cada par fica marcado. Linha sem par (só removida ou só adicionada) não ganha marca: ela inteira já é a diferença.
 */
export function wordMarks(rows: readonly UniRow[], max = MAX_WORD_PAIRS): Map<number, CharRange[]> {
  const out = new Map<number, CharRange[]>();
  let pairs = 0;
  for (const b of changeBlocks(rows)) {
    const n = Math.min(b.dels.length, b.adds.length);
    for (let k = 0; k < n; k++) {
      if (++pairs > max) return new Map();
      const d = b.dels[k]!;
      const a = b.adds[k]!;
      const w = wordDiff(rows[d]!.text, rows[a]!.text);
      if (w.a.length) out.set(d, w.a);
      if (w.b.length) out.set(a, w.b);
    }
  }
  return out;
}

/** Uma linha da visão lado a lado: índices de `rows` à esquerda (antes) e à direita (depois); trecho e cabeçalho ocupam a largura toda. */
export type SplitRow = { kind: 'meta' | 'hunk'; at: number } | { kind: 'line'; left?: number; right?: number };

/** Realinha o unificado em duas colunas: o contexto dos dois lados, e em cada bloco as removidas à esquerda e as adicionadas à direita, par a par. */
export function splitRows(rows: readonly UniRow[]): SplitRow[] {
  const out: SplitRow[] = [];
  let i = 0;
  while (i < rows.length) {
    const r = rows[i]!;
    if (r.kind === 'meta' || r.kind === 'hunk') out.push({ kind: r.kind, at: i++ });
    else if (r.kind === 'ctx') out.push({ kind: 'line', left: i, right: i++ });
    else {
      const dels: number[] = [];
      const adds: number[] = [];
      while (i < rows.length && rows[i]!.kind === 'del') dels.push(i++);
      while (i < rows.length && rows[i]!.kind === 'add') adds.push(i++);
      for (let k = 0; k < Math.max(dels.length, adds.length); k++) out.push({ kind: 'line', left: dels[k], right: adds[k] });
    }
  }
  return out;
}

/** Um pedaço de texto de uma linha: `hit` = casa com a busca; `word` = mudou dentro da linha. */
export interface Seg {
  text: string;
  hit: boolean;
  word: boolean;
}

/** Corta a linha nos limites das duas marcações (a busca e a palavra), que podem se sobrepor. */
export function segsOf(text: string, hits: ReadonlyArray<readonly [number, number]>, words: readonly CharRange[]): Seg[] {
  if (!hits.length && !words.length) return [{ text, hit: false, word: false }];
  const cuts = new Set<number>([0, text.length]);
  for (const [a, b] of hits) cuts.add(Math.max(0, Math.min(text.length, a))).add(Math.max(0, Math.min(text.length, b)));
  for (const w of words) cuts.add(Math.max(0, Math.min(text.length, w.start))).add(Math.max(0, Math.min(text.length, w.end)));
  const at = [...cuts].sort((x, y) => x - y);
  const out: Seg[] = [];
  for (let k = 0; k < at.length - 1; k++) {
    const a = at[k]!;
    const b = at[k + 1]!;
    if (a === b) continue;
    const hit = hits.some(([x, y]) => x <= a && b <= y);
    const word = words.some((w) => w.start <= a && b <= w.end);
    const last = out[out.length - 1];
    if (last && last.hit === hit && last.word === word) last.text += text.slice(a, b);
    else out.push({ text: text.slice(a, b), hit, word });
  }
  return out;
}

/** Os pedaços de cada linha do diff: a busca só marca linhas `+` e `-` (o resto é contexto), como no diff destacado de sempre. */
export function rowSegs(rows: readonly UniRow[], ranger: Ranger | null, words: ReadonlyMap<number, CharRange[]> | null): Seg[][] {
  return rows.map((r, i) => {
    const changed = r.kind === 'add' || r.kind === 'del';
    const hits = changed && ranger ? ranger.ranges(r.text) : [];
    return segsOf(r.text, hits, (changed && words?.get(i)) || []);
  });
}

/** O sinal que a linha mostra (em texto: nunca só cor). */
export const signOf = (k: UniKind): string => (k === 'add' ? '+' : k === 'del' ? '-' : k === 'ctx' ? ' ' : '');

/** Abaixo desta largura (px) do painel o lado a lado fica apertado demais: a tela mostra o unificado e avisa. */
export const MIN_SPLIT_WIDTH = 640;

// --- todos os arquivos de uma vez (cada um recolhível) -----------------------------------------------------------------------------------------------------------------------
/** Ao abrir "Todos os arquivos", os primeiros já vêm abertos; o resto fica recolhido (cada aberto é um pedido ao Git). */
export const OPEN_FIRST = 10;
/** "Expandir todos" abre no máximo isto (um commit de milhares de arquivos não dispara milhares de pedidos de uma vez). */
export const MAX_OPEN_ALL = 100;
/** Quantos diffs se pedem ao Git ao mesmo tempo. */
export const LOAD_CONCURRENCY = 3;

/** Os arquivos que começam abertos. */
export const initialOpen = (paths: readonly string[]): string[] => paths.slice(0, OPEN_FIRST);
/** Os que "Expandir todos" abre (os primeiros `MAX_OPEN_ALL`) e se o pedido foi cortado. */
export function expandAll(paths: readonly string[]): { open: string[]; capped: boolean } {
  return { open: paths.slice(0, MAX_OPEN_ALL), capped: paths.length > MAX_OPEN_ALL };
}

/**
 * Executa os pedidos de uma fila, no máximo `limit` ao mesmo tempo, na ordem em que entraram. `cancel()` esvazia o que ainda não começou (troca de commit):
 * o que já foi ao Git termina, e quem pediu ignora a resposta.
 */
export function makeQueue(limit = LOAD_CONCURRENCY): { push: (job: () => Promise<void>) => void; cancel: () => void; readonly running: number } {
  const waiting: Array<() => Promise<void>> = [];
  let running = 0;
  const next = (): void => {
    while (running < limit && waiting.length) {
      const job = waiting.shift()!;
      running++;
      void job()
        .catch(() => undefined)
        .finally(() => {
          running--;
          next();
        });
    }
  };
  return {
    push: (job) => {
      waiting.push(job);
      next();
    },
    cancel: () => void waiting.splice(0),
    get running() {
      return running;
    },
  };
}

/** Quantas linhas do começo são o cabeçalho do Git (`diff --git`, `index`, `---`, `+++`, modos): o que vem antes do primeiro trecho, menos o aviso de binário. */
export function headerLength(rows: readonly UniRow[]): number {
  let n = 0;
  while (n < rows.length && rows[n]!.kind === 'meta' && !rows[n]!.text.startsWith('Binary files')) n++;
  return n;
}
