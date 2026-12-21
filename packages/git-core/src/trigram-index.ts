// Índice de trigramas (fase 10 da #233): o armazenamento em disco. Um índice é uma lista de SEGMENTOS imutáveis; cada segmento tem três arquivos:
//   seg-N.dict   cabeçalho de 16 bytes + um registro de 16 bytes por trigrama, em ordem (trigrama, posição e tamanho da lista no .post, soma de verificação)
//   seg-N.post   as listas de arquivos de cada trigrama (diferenças em varint), lidas por posição: nunca carregadas por inteiro
//   seg-N.docs   os caminhos dos arquivos do segmento (JSON), o número do arquivo é a posição na lista
// Atualizar o índice cria um segmento novo e pequeno; quando há segmentos demais, `mergeSegments` junta vários num só.
import { open, readFile, rename, rm, stat, writeFile, type FileHandle } from 'node:fs/promises';
import { join } from 'node:path';
import { CorruptIndexError, checksum, decodePostings } from './trigram-index-pure.js';

const MAGIC = 0x4e544e47; // "GNTN"
const VERSION = 1;
const HEADER = 16;
const REC = 16;
/** Cada número de arquivo cabe em 24 bits dentro do segmento (um segmento tem poucos milhares de arquivos). */
export const DOC_BITS = 24;
const DOC_MAX = 2 ** DOC_BITS;

export interface DictRecord {
  key: number;
  off: number;
  len: number;
  crc: number;
}

// ---------------------------------------------------------------- cache do dicionário (as chaves ficam na memória enquanto o índice é usado)

const DICT_CACHE_BYTES = 192 * 1024 * 1024;
const dictCache = new Map<string, Buffer>();
let dictCacheBytes = 0;

function cacheDict(path: string, buf: Buffer): void {
  if (buf.length > DICT_CACHE_BYTES / 2) return; // um dicionário gigante não fica na memória: é lido por posição
  dropDict(path);
  dictCache.set(path, buf);
  dictCacheBytes += buf.length;
  for (const [k, v] of dictCache) {
    if (dictCacheBytes <= DICT_CACHE_BYTES) break;
    if (k === path) continue;
    dictCache.delete(k);
    dictCacheBytes -= v.length;
  }
}

function dropDict(path: string): void {
  const old = dictCache.get(path);
  if (old) {
    dictCache.delete(path);
    dictCacheBytes -= old.length;
  }
}

/** Esquece os dicionários guardados na memória (todos, ou os de uma pasta de índice). */
export function clearDictCache(dirPrefix?: string): void {
  for (const k of [...dictCache.keys()]) if (!dirPrefix || k.startsWith(dirPrefix)) dropDict(k);
}

// ---------------------------------------------------------------- escrita em fluxo

class Sink {
  private buf = Buffer.allocUnsafe(1 << 22);
  n = 0;
  constructor(private readonly fh: FileHandle, public pos: number) {}

  /** Há `k` bytes livres (sem esperar nada: o laço de escrita só espera quando precisa gravar). */
  fits(k: number): boolean {
    return this.buf.length - this.n >= k;
  }
  /** Garante `k` bytes livres; se não cabem, grava o que há (só no começo de um registro). */
  async ensure(k: number): Promise<void> {
    if (this.buf.length - this.n >= k) return;
    await this.flush();
    if (this.buf.length < k) this.buf = Buffer.allocUnsafe(k);
  }
  async flush(): Promise<void> {
    if (!this.n) return;
    await this.fh.write(this.buf, 0, this.n, this.pos);
    this.pos += this.n;
    this.n = 0;
  }
  /** Número inteiro sem sinal (até 2^31) em varint, direto no buffer (sem alocar: são dezenas de milhões por índice). */
  varint(v: number): void {
    while (v >= 0x80) {
      this.buf[this.n++] = (v & 0x7f) | 0x80;
      v >>>= 7;
    }
    this.buf[this.n++] = v;
  }
  u32(v: number): void {
    this.buf.writeUInt32LE(v >>> 0, this.n);
    this.n += 4;
  }
  /** Copia `src[from..]` como está. */
  bytes(src: Uint8Array, from: number): void {
    this.buf.set(src.subarray(from), this.n);
    this.n += src.length - from;
  }
  /** Posição, no arquivo, do próximo byte. */
  get at(): number {
    return this.pos + this.n;
  }
  bytesFrom(start: number): Buffer {
    return this.buf.subarray(start, this.n);
  }
}

/**
 * Espaço de trabalho da ordenação, reaproveitado entre os lotes de uma construção: sem ele, cada lote alocava listas novas do tamanho do lote, e na
 * construção rápida o coletor de lixo não as devolvia a tempo (o pico de memória subia ~150 MB em 100 mil arquivos). Só cresce. São duas listas do
 * tamanho do lote (trigramas e arquivos) e duas do tamanho do maior balde (a 2ª passada), não quatro do tamanho do lote: a diferença paga a memória dos
 * workers da coleta (`trigram-workers.ts`).
 */
export class SortScratch {
  private k: Uint32Array<ArrayBuffer> = new Uint32Array(0);
  private d16: Uint16Array<ArrayBuffer> = new Uint16Array(0);
  private d32: Uint32Array<ArrayBuffer> = new Uint32Array(0);
  private tk: Uint32Array<ArrayBuffer> = new Uint32Array(0);
  private td: Uint32Array<ArrayBuffer> = new Uint32Array(0);

  /** As listas do resultado, com `n` posições (o arquivo em 16 bits enquanto couber). */
  take(n: number, wide: boolean): { keys: Uint32Array<ArrayBuffer>; docs: Uint16Array<ArrayBuffer> | Uint32Array<ArrayBuffer> } {
    // 25% de folga: o próximo lote, um pouco maior, não realoca
    if (this.k.length < n) this.k = new Uint32Array(Math.ceil(n * 1.25));
    if (wide) {
      if (this.d32.length < n) this.d32 = new Uint32Array(this.k.length);
      return { keys: this.k.subarray(0, n), docs: this.d32.subarray(0, n) };
    }
    if (this.d16.length < n) this.d16 = new Uint16Array(this.k.length);
    return { keys: this.k.subarray(0, n), docs: this.d16.subarray(0, n) };
  }

  /** A área de um balde na 2ª passada. */
  temp(n: number): { tk: Uint32Array<ArrayBuffer>; td: Uint32Array<ArrayBuffer> } {
    if (this.tk.length < n) {
      this.tk = new Uint32Array(Math.ceil(n * 1.25));
      this.td = new Uint32Array(this.tk.length);
    }
    return { tk: this.tk, td: this.td };
  }
}

/** Balde até este tamanho: ordenação por inserção (estável), sem zerar a contagem de 4096 posições. */
const SMALL_BUCKET = 32;

/**
 * Ordena os pares (trigrama, arquivo) por trigrama sem perder a ordem dos arquivos: `keySets[d]` são os trigramas (distintos) do arquivo `d`,
 * na ordem dos arquivos, e a ordenação por contagem (estável) os deixa por trigrama e, dentro de cada um, por arquivo. A 1ª passada separa pelos
 * 12 bits de cima, lendo direto das listas de cada arquivo; a 2ª ordena cada balde pelos 12 bits de baixo, numa área do tamanho do balde.
 * É várias vezes mais rápida que ordenar números com comparação, e era a maior parte do tempo de CPU da construção (#322). A primeira passada
 * esvazia as listas (`keySets.length = 0`): quem chama não deve guardar outra referência a elas. As listas devolvidas são vistas de `scratch` e
 * valem até a próxima ordenação com ele.
 */
export function sortKeySets(keySets: Uint32Array[], scratch: SortScratch = new SortScratch()): { keys: Uint32Array<ArrayBuffer>; docs: Uint16Array<ArrayBuffer> | Uint32Array<ArrayBuffer> } {
  const docCount = keySets.length;
  const wide = docCount > 0x10000;
  let n = 0;
  for (const k of keySets) n += k.length;
  const { keys: ka, docs: da } = scratch.take(n, wide);
  // 1ª passada: os 12 bits de cima, das listas de cada arquivo (na ordem dos arquivos: cada balde já sai com os arquivos em ordem)
  const start = new Uint32Array(4097);
  for (const ks of keySets) for (let i = 0; i < ks.length; i++) start[(ks[i]! >>> 12) + 1]!++;
  for (let b = 0; b < 4096; b++) start[b + 1]! += start[b]!;
  const at = start.slice(0, 4096);
  for (let d = 0; d < docCount; d++) {
    const ks = keySets[d]!;
    for (let i = 0; i < ks.length; i++) {
      const k = ks[i]!;
      const p = at[k >>> 12]!++;
      ka[p] = k;
      da[p] = d;
    }
  }
  keySets.length = 0;
  // 2ª passada: cada balde pelos 12 bits de baixo (os de cima são iguais dentro dele)
  let biggest = 0;
  for (let b = 0; b < 4096; b++) biggest = Math.max(biggest, start[b + 1]! - start[b]!);
  const { tk, td } = scratch.temp(biggest);
  const count = new Uint32Array(4097);
  for (let b = 0; b < 4096; b++) {
    const s = start[b]!;
    const e = start[b + 1]!;
    const len = e - s;
    if (len < 2) continue;
    if (len <= SMALL_BUCKET) {
      for (let i = s + 1; i < e; i++) {
        const k = ka[i]!;
        const d = da[i]!;
        let j = i - 1;
        while (j >= s && ka[j]! > k) {
          ka[j + 1] = ka[j]!;
          da[j + 1] = da[j]!;
          j--;
        }
        ka[j + 1] = k;
        da[j + 1] = d;
      }
      continue;
    }
    count.fill(0);
    for (let i = s; i < e; i++) count[(ka[i]! & 4095) + 1]!++;
    for (let c = 0; c < 4096; c++) count[c + 1]! += count[c]!;
    for (let i = s; i < e; i++) {
      const k = ka[i]!;
      const p = count[k & 4095]!++;
      tk[p] = k;
      td[p] = da[i]!;
    }
    ka.set(tk.subarray(0, len), s);
    da.set(td.subarray(0, len), s);
  }
  return { keys: ka, docs: da };
}

/** Escreve um segmento: `keySets[d]` são os trigramas (distintos) do arquivo `docs[d]`; a lista é esvaziada aqui (ver `sortKeySets`). Devolve o que o `Segment` precisa. */
export async function writeSegment(dir: string, id: number, docs: string[], keySets: Uint32Array[], scratch?: SortScratch): Promise<Segment> {
  if (docs.length >= DOC_MAX) throw new Error('segmento com arquivos demais');
  if (keySets.length !== docs.length) throw new Error('trigramas e arquivos em número diferente');
  const { keys, docs: owners } = sortKeySets(keySets, scratch);
  const base = join(dir, `seg-${id}`);
  const post = await open(`${base}.post.tmp`, 'w');
  const dict = await open(`${base}.dict.tmp`, 'w');
  let keyCount = 0;
  try {
    const ps = new Sink(post, 0);
    const ds = new Sink(dict, HEADER);
    await ps.ensure(8);
    ps.u32(MAGIC);
    ps.u32(VERSION);
    let i = 0;
    while (i < keys.length) {
      const key = keys[i]!;
      let j = i;
      while (j < keys.length && keys[j] === key) j++;
      const need = (j - i) * 5 + 8;
      if (!ps.fits(need)) await ps.ensure(need);
      const start = ps.n;
      const off = ps.at;
      let prev = 0;
      for (let k = i; k < j; k++) {
        const d = owners[k]!;
        ps.varint(d - prev);
        prev = d;
      }
      const bytes = ps.bytesFrom(start);
      const crc = checksum(bytes);
      const len = ps.at - off;
      if (!ds.fits(REC)) await ds.ensure(REC);
      ds.u32(key);
      ds.u32(off);
      ds.u32(len);
      ds.u32(crc);
      keyCount++;
      i = j;
    }
    await ps.flush();
    await ds.flush();
    const head = Buffer.alloc(HEADER);
    head.writeUInt32LE(MAGIC, 0);
    head.writeUInt32LE(VERSION, 4);
    head.writeUInt32LE(keyCount, 8);
    head.writeUInt32LE(docs.length, 12);
    await dict.write(head, 0, HEADER, 0);
  } finally {
    await post.close();
    await dict.close();
  }
  await writeFile(`${base}.docs.tmp`, JSON.stringify(docs), 'utf8');
  // só no fim viram arquivos do segmento (um segmento pela metade nunca é lido: o meta.json é quem diz quais valem)
  await rename(`${base}.post.tmp`, `${base}.post`);
  await rename(`${base}.dict.tmp`, `${base}.dict`);
  await rename(`${base}.docs.tmp`, `${base}.docs`);
  return Segment.open(dir, id);
}

// ---------------------------------------------------------------- leitura

export class Segment {
  private constructor(
    readonly dir: string,
    readonly id: number,
    readonly keyCount: number,
    readonly docCount: number,
    readonly bytes: number,
  ) {}

  get base(): string {
    return join(this.dir, `seg-${this.id}`);
  }
  get files(): string[] {
    return [`${this.base}.dict`, `${this.base}.post`, `${this.base}.docs`];
  }

  /** Abre o segmento conferindo o cabeçalho e o tamanho dos arquivos. Lança `CorruptIndexError` se não confere. */
  static async open(dir: string, id: number): Promise<Segment> {
    const base = join(dir, `seg-${id}`);
    let head: Buffer;
    let dictSize: number;
    let postSize: number;
    let docsSize: number;
    try {
      const fh = await open(`${base}.dict`, 'r');
      try {
        head = Buffer.alloc(HEADER);
        const { bytesRead } = await fh.read(head, 0, HEADER, 0);
        if (bytesRead < HEADER) throw new CorruptIndexError('dicionário sem cabeçalho');
        dictSize = (await fh.stat()).size;
      } finally {
        await fh.close();
      }
      postSize = (await stat(`${base}.post`)).size;
      docsSize = (await stat(`${base}.docs`)).size;
    } catch (e) {
      if (e instanceof CorruptIndexError) throw e;
      throw new CorruptIndexError(`segmento ${id} ausente ou ilegível`);
    }
    if (head.readUInt32LE(0) !== MAGIC || head.readUInt32LE(4) !== VERSION) throw new CorruptIndexError('formato desconhecido');
    const keyCount = head.readUInt32LE(8);
    const docCount = head.readUInt32LE(12);
    if (dictSize !== HEADER + keyCount * REC || postSize < 8) throw new CorruptIndexError('tamanho do dicionário');
    return new Segment(dir, id, keyCount, docCount, dictSize + postSize + docsSize);
  }

  /** O dicionário inteiro (as chaves ficam em memória enquanto couberem no cache). */
  async dict(): Promise<Buffer> {
    const path = `${this.base}.dict`;
    const hit = dictCache.get(path);
    if (hit) {
      // mais usado por último: sai do fim da fila de descarte
      dictCache.delete(path);
      dictCache.set(path, hit);
      return hit;
    }
    const buf = await readFile(path);
    if (buf.length !== HEADER + this.keyCount * REC) throw new CorruptIndexError('dicionário mudou de tamanho');
    cacheDict(path, buf);
    return buf;
  }

  /** O registro do trigrama (busca binária no dicionário) ou `null` se nenhum arquivo do segmento o tem. */
  static find(dict: Buffer, keyCount: number, key: number): DictRecord | null {
    let lo = 0;
    let hi = keyCount - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const at = HEADER + mid * REC;
      const k = dict.readUInt32LE(at);
      if (k === key) return { key: k, off: dict.readUInt32LE(at + 4), len: dict.readUInt32LE(at + 8), crc: dict.readUInt32LE(at + 12) };
      if (k < key) lo = mid + 1;
      else hi = mid - 1;
    }
    return null;
  }

  /** Registro de ordem `i` (para juntar segmentos). */
  static record(dict: Buffer, i: number): DictRecord {
    const at = HEADER + i * REC;
    return { key: dict.readUInt32LE(at), off: dict.readUInt32LE(at + 4), len: dict.readUInt32LE(at + 8), crc: dict.readUInt32LE(at + 12) };
  }

  /** A lista de arquivos do registro, lida por posição e conferida (soma de verificação, ordem, limite). */
  async postings(fh: FileHandle, rec: DictRecord): Promise<Uint32Array> {
    const buf = Buffer.allocUnsafe(rec.len);
    const { bytesRead } = await fh.read(buf, 0, rec.len, rec.off);
    if (bytesRead !== rec.len) throw new CorruptIndexError('lista cortada');
    return this.decode(buf, rec);
  }

  decode(buf: Uint8Array, rec: DictRecord): Uint32Array {
    if (checksum(buf) !== rec.crc) throw new CorruptIndexError('soma de verificação');
    return decodePostings(buf, this.docCount);
  }

  openPostings(): Promise<FileHandle> {
    return open(`${this.base}.post`, 'r');
  }

  async docs(): Promise<string[]> {
    let list: unknown;
    try {
      list = JSON.parse(await readFile(`${this.base}.docs`, 'utf8'));
    } catch {
      throw new CorruptIndexError('lista de arquivos');
    }
    if (!Array.isArray(list) || list.length !== this.docCount) throw new CorruptIndexError('lista de arquivos com tamanho errado');
    return list as string[];
  }

  /** Apaga os arquivos do segmento. */
  async remove(): Promise<void> {
    for (const f of this.files) {
      dropDict(f);
      await rm(f, { force: true });
    }
  }
}

// ---------------------------------------------------------------- juntar segmentos

/** Leitor sequencial das listas de um segmento (as posições sobem, então uma janela grande evita uma leitura por trigrama). */
class SequentialPostings {
  private win: Buffer = Buffer.alloc(0);
  private winAt = 0;
  constructor(private readonly fh: FileHandle) {}
  /** O trecho, se ele já está na janela lida (sem esperar nada: a junção pede milhões deles); senão `null`, e quem chama usa `read`. */
  peek(off: number, len: number): Buffer | null {
    if (off < this.winAt || off + len > this.winAt + this.win.length) return null;
    return this.win.subarray(off - this.winAt, off - this.winAt + len);
  }
  async read(off: number, len: number): Promise<Buffer> {
    if (off < this.winAt || off + len > this.winAt + this.win.length) {
      const size = Math.max(len, 4 * 1024 * 1024);
      const b = Buffer.allocUnsafe(size);
      const { bytesRead } = await this.fh.read(b, 0, size, off);
      this.win = b.subarray(0, bytesRead);
      this.winAt = off;
      if (this.win.length < len) throw new CorruptIndexError('lista cortada');
    }
    return this.win.subarray(off - this.winAt, off - this.winAt + len);
  }
}

export interface SegmentMergeResult {
  segment: Segment;
  /** Para cada segmento de entrada, o novo número de cada arquivo (`-1` = não vive mais). */
  remap: Map<number, Int32Array>;
}

/**
 * O primeiro número de uma lista, o último (a soma das diferenças) e onde começa a segunda diferença, sem montar a lista. Confere como `decodePostings`:
 * lista cortada, diferença zero (fora de ordem) e número além de `docCount` lançam `CorruptIndexError`.
 */
export function spanOf(bytes: Uint8Array, docCount: number): { first: number; last: number; next: number } {
  if (!bytes.length || bytes[bytes.length - 1]! >= 0x80) throw new CorruptIndexError('lista cortada');
  let i = 0;
  let last = 0;
  let first = -1;
  let next = 0;
  while (i < bytes.length) {
    let v = 0;
    let mul = 1;
    for (;;) {
      const b = bytes[i++]!;
      v += (b & 0x7f) * mul;
      if (b < 0x80) break;
      mul *= 128;
      if (mul > 128 ** 5) throw new CorruptIndexError('número grande demais');
    }
    if (first < 0) {
      first = v;
      next = i;
    } else if (v === 0) throw new CorruptIndexError('lista fora de ordem');
    last += v;
  }
  if (last >= docCount) throw new CorruptIndexError('lista fora de ordem');
  return { first, last, next };
}

/**
 * Junta `inputs` num segmento novo `newId`. `live(seg, local, path)` diz se o arquivo ainda vale (o manifesto ainda aponta para aquele segmento): os que não
 * valem somem. Os arquivos são renumerados na ordem das entradas, então as listas continuam crescentes sem reordenar.
 */
export async function mergeSegments(dir: string, inputs: Segment[], newId: number, live: (seg: Segment, local: number, path: string) => boolean): Promise<SegmentMergeResult> {
  const remap = new Map<number, Int32Array>();
  const docs: string[] = [];
  /** Por entrada: com todos os arquivos valendo, o número novo é o antigo mais este deslocamento (#322); com algum morto, `null`. */
  const shift: Array<number | null> = [];
  for (const seg of inputs) {
    const list = await seg.docs();
    const map = new Int32Array(list.length).fill(-1);
    const first = docs.length;
    list.forEach((p, i) => {
      if (live(seg, i, p)) {
        map[i] = docs.length;
        docs.push(p);
      }
    });
    remap.set(seg.id, map);
    shift.push(docs.length - first === list.length ? first : null);
  }
  const base = join(dir, `seg-${newId}`);
  const post = await open(`${base}.post.tmp`, 'w');
  const dict = await open(`${base}.dict.tmp`, 'w');
  const handles: FileHandle[] = [];
  let keyCount = 0;
  try {
    const dicts = await Promise.all(inputs.map((s) => s.dict()));
    const readers: SequentialPostings[] = [];
    for (const s of inputs) {
      const fh = await s.openPostings();
      handles.push(fh);
      readers.push(new SequentialPostings(fh));
    }
    const at = inputs.map(() => 0);
    const ps = new Sink(post, 0);
    const ds = new Sink(dict, HEADER);
    await ps.ensure(8);
    ps.u32(MAGIC);
    ps.u32(VERSION);
    for (;;) {
      let min = Infinity;
      for (let s = 0; s < inputs.length; s++) {
        if (at[s]! < inputs[s]!.keyCount) min = Math.min(min, dicts[s]!.readUInt32LE(HEADER + at[s]! * REC));
      }
      if (min === Infinity) break;
      // a lista nova sai pedaço a pedaço, uma entrada de cada vez (os números novos crescem de uma entrada para a próxima), com a soma de
      // verificação feita junto
      const off = ps.at;
      let prev = 0;
      let wrote = false;
      let crc = checksum(new Uint8Array(0)); // a soma de uma lista vazia: o ponto de partida
      for (let s = 0; s < inputs.length; s++) {
        if (at[s]! >= inputs[s]!.keyCount) continue;
        const rec = Segment.record(dicts[s]!, at[s]!);
        if (rec.key !== min) continue;
        at[s] = at[s]! + 1;
        const seg = inputs[s]!;
        const buf = readers[s]!.peek(rec.off, rec.len) ?? (await readers[s]!.read(rec.off, rec.len));
        if (checksum(buf) !== rec.crc) throw new CorruptIndexError('soma de verificação');
        const base = shift[s]!;
        if (base !== null) {
          // todos valem (#322): só o primeiro número muda (as diferenças seguintes são as mesmas), então o resto é copiado como está. Basta
          // somar as diferenças para saber o último, que é de onde parte a entrada seguinte
          const { first, last, next } = spanOf(buf, seg.docCount);
          if (!ps.fits(5 + buf.length - next)) await ps.ensure(5 + buf.length - next);
          const start = ps.n;
          ps.varint(first + base - prev);
          ps.bytes(buf, next);
          crc = checksum(ps.bytesFrom(start), 0, ps.n - start, crc);
          prev = last + base;
          wrote = true;
          continue;
        }
        const ids = decodePostings(buf, seg.docCount);
        const map = remap.get(seg.id)!;
        if (!ps.fits(ids.length * 5)) await ps.ensure(ids.length * 5);
        const start = ps.n;
        for (let k = 0; k < ids.length; k++) {
          const n = map[ids[k]!]!;
          if (n < 0) continue;
          ps.varint(n - prev);
          prev = n;
          wrote = true;
        }
        if (ps.n > start) crc = checksum(ps.bytesFrom(start), 0, ps.n - start, crc);
      }
      if (!wrote) continue; // todos os arquivos desse trigrama morreram
      const len = ps.at - off;
      if (!ds.fits(REC)) await ds.ensure(REC);
      ds.u32(min);
      ds.u32(off);
      ds.u32(len);
      ds.u32(crc);
      keyCount++;
    }
    await ps.flush();
    await ds.flush();
    const head = Buffer.alloc(HEADER);
    head.writeUInt32LE(MAGIC, 0);
    head.writeUInt32LE(VERSION, 4);
    head.writeUInt32LE(keyCount, 8);
    head.writeUInt32LE(docs.length, 12);
    await dict.write(head, 0, HEADER, 0);
  } finally {
    for (const h of handles) await h.close();
    await post.close();
    await dict.close();
  }
  await writeFile(`${base}.docs.tmp`, JSON.stringify(docs), 'utf8');
  await rename(`${base}.post.tmp`, `${base}.post`);
  await rename(`${base}.dict.tmp`, `${base}.dict`);
  await rename(`${base}.docs.tmp`, `${base}.docs`);
  return { segment: await Segment.open(dir, newId), remap };
}
