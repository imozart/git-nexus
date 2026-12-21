// Índice de busca (#322): ler o conteúdo dos arquivos limpos direto do Git (`git cat-file --batch`), em vez de abrir um por um no disco. No
// Windows, cada arquivo aberto passa pelo antivírus: a construção de 100 mil arquivos ficava em ~150 arquivos por segundo com o disco frio. Um
// processo do Git lê o pacote inteiro de uma vez. A regra de ouro continua: o índice guarda o que o disco tem, e só se lê do Git o que, no disco,
// é byte a byte o blob (arquivo limpo, sem conversão nem filtro) ou o blob com o fim de linha convertido de um jeito que o tamanho do arquivo
// confirma (`core.autocrlf`, atributos `text` e `eol`). O resto continua vindo do disco.
import { StringDecoder } from 'node:string_decoder';
import type { GitResult, GitRunOptions } from './runner.js';

export type RunGit = (args: string[], opts?: GitRunOptions) => Promise<GitResult>;

/** Os atributos que fazem o arquivo no disco ser diferente do blob (fim de linha, filtros como o do LFS, `$Id$`, outra codificação). */
export const CONTENT_ATTRS = ['text', 'eol', 'filter', 'ident', 'working-tree-encoding'] as const;
/** Dos `CONTENT_ATTRS`, os que só mexem no fim de linha: dá para refazer a partir do blob. Os outros (filtro, `$Id$`, codificação) só o Git sabe refazer. */
const EOL_ATTRS = new Set<string>(['text', 'eol']);
const NEUTRAL = new Set(['unspecified', 'unset']);
/** Sem buscar nada na rede: num clone parcial, o que falta fica para o disco. */
const NO_FETCH = { GIT_NO_LAZY_FETCH: '1' };

/** Um valor da configuração do Git que quer dizer "não" (ou vazio). Para `core.autocrlf`: com `true` ou `input`, o disco e o blob podem diferir no fim de linha mesmo com o arquivo limpo. */
export function gitFalse(value: string): boolean {
  const v = value.trim().toLowerCase();
  return v === '' || v === 'false' || v === 'no' || v === 'off' || v === '0';
}

/** Lê registros separados por NUL de uma saída que chega em pedaços (sem partir um caractere UTF-8 ao meio). */
function nulRecords(each: (rec: string) => void): { push: (chunk: Buffer) => void } {
  const dec = new StringDecoder('utf8');
  let buf = '';
  return {
    push(chunk) {
      buf += dec.write(chunk);
      let start = 0;
      for (let at = buf.indexOf('\0'); at >= 0; at = buf.indexOf('\0', start)) {
        each(buf.slice(start, at));
        start = at + 1;
      }
      buf = buf.slice(start);
    },
  };
}

/** O que dá para ler do Git: `raw`, igual ao blob; `eol`, o blob com o fim de linha que o disco tiver (`onDisk` diz qual, pelo tamanho). */
export interface GitReadable {
  raw: Set<string>;
  eol: Set<string>;
}

/**
 * Dos `paths`, os que dá para ler do Git (nada num clone parcial: lá, ler o blob pode buscá-lo na rede):
 * - `raw`: sem conversão nenhuma (`core.autocrlf` desligado e nenhum dos `CONTENT_ATTRS` definido);
 * - `eol`: só o fim de linha pode mudar (`core.autocrlf` ligado, ou `text`/`eol` definidos), sem filtro, `ident` nem outra codificação.
 * Qualquer falha devolve os dois vazios: tudo vem do disco, como antes.
 */
export async function gitReadable(run: RunGit, paths: string[], signal?: AbortSignal): Promise<GitReadable> {
  const out: GitReadable = { raw: new Set(), eol: new Set() };
  if (!paths.length) return out;
  const cfg = await run(['config', '--get-regexp', '^(core\\.autocrlf|extensions\\.partialclone|remote\\..*\\.promisor)$'], { check: false, signal });
  if (cfg.aborted || (cfg.code !== 0 && cfg.code !== 1)) return out;
  // vem um valor por nível (sistema, usuário, repositório), na ordem em que o Git os lê: vale o último
  let autocrlf = '';
  for (const line of cfg.stdout.split('\n')) {
    if (!line) continue;
    const sp = line.indexOf(' ');
    const key = (sp < 0 ? line : line.slice(0, sp)).toLowerCase();
    const value = sp < 0 ? '' : line.slice(sp + 1);
    if (key === 'core.autocrlf') autocrlf = value;
    else if (key === 'extensions.partialclone' || (key.endsWith('.promisor') && !gitFalse(value))) return out;
  }
  const crlf = !gitFalse(autocrlf);
  const opaque = new Set<string>();
  const eolSet = new Set<string>();
  const triple: string[] = [];
  const rd = nulRecords((rec) => {
    triple.push(rec);
    if (triple.length < 3) return;
    if (!NEUTRAL.has(triple[2]!)) (EOL_ATTRS.has(triple[1]!) ? eolSet : opaque).add(triple[0]!);
    triple.length = 0;
  });
  const r = await run(['check-attr', '-z', '--stdin', ...CONTENT_ATTRS], { check: false, signal, stdin: paths.join('\0') + '\0', discardStdout: true, onStdout: rd.push });
  if (r.aborted || r.code !== 0) return out;
  for (const p of paths) if (!opaque.has(p)) (crlf || eolSet.has(p) ? out.eol : out.raw).add(p);
  return out;
}

/**
 * O tamanho que o Git anotou de cada arquivo no disco (`ls-files --debug`, sem abrir nenhum: no Windows, `stat` em 100 mil arquivos leva segundos).
 * Para um arquivo que o `status` dá como limpo, é o tamanho dele no disco: se o tamanho muda, o Git o dá como modificado sem nem olhar o conteúdo,
 * mesmo que só o fim de linha tenha mudado. Uma entrada "talvez mexida" o Git anota com 0, e aí o arquivo vem do disco.
 */
export async function indexSizes(run: RunGit, signal?: AbortSignal): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  const r = await run(['ls-files', '-z', '--debug'], { check: false, signal });
  if (r.aborted || r.code !== 0) return out;
  // `caminho\0` e, depois dele, as linhas de depuração, que terminam em `size: N\tflags: X\n`; o próximo caminho vem colado nelas
  const parts = r.stdout.split('\0');
  let path = parts[0]!;
  for (let i = 1; i < parts.length; i++) {
    const m = /size: (\d+)\tflags: [0-9a-f]+\n/.exec(parts[i]!);
    if (!m) break;
    out.set(path, Number(m[1]));
    path = parts[i]!.slice(m.index + m[0].length);
  }
  return out;
}

/**
 * O que o disco tem, a partir do blob e do tamanho do arquivo limpo no disco. Com o fim de linha convertido, o arquivo limpo é o blob com `\r`
 * antes de alguns dos `\n` sozinhos: o tamanho diz quantos. Nenhum é o blob; todos, o blob em CRLF. No meio-termo, `null` (vem do disco).
 */
export function asOnDisk(blob: Buffer, size: number): { bytes: Buffer; converted: boolean } | null {
  if (size === blob.length) return { bytes: blob, converted: false };
  let lone = 0;
  for (let at = blob.indexOf(10); at >= 0; at = blob.indexOf(10, at + 1)) if (at === 0 || blob[at - 1] !== 13) lone++;
  if (!lone || size !== blob.length + lone) return null;
  const bytes = Buffer.allocUnsafe(size);
  let w = 0;
  let from = 0;
  for (let at = blob.indexOf(10); at >= 0; at = blob.indexOf(10, at + 1)) {
    if (at > 0 && blob[at - 1] === 13) continue;
    w += blob.copy(bytes, w, from, at);
    bytes[w++] = 13;
    from = at;
  }
  blob.copy(bytes, w, from);
  return { bytes, converted: true };
}

/** O tamanho de cada blob (`cat-file --batch-check`), sem ler o conteúdo. Blob que falta fica de fora. */
export async function blobSizes(run: RunGit, blobs: string[], signal?: AbortSignal): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  if (!blobs.length) return out;
  const dec = new StringDecoder('utf8');
  let buf = '';
  const line = (l: string) => {
    const [oid, type, size] = l.split(' ');
    if (type === 'blob' && oid && size) out.set(oid, Number(size));
  };
  const r = await run(['cat-file', '--batch-check=%(objectname) %(objecttype) %(objectsize)'], {
    check: false,
    signal,
    env: NO_FETCH,
    stdin: blobs.join('\n') + '\n',
    discardStdout: true,
    onStdout: (chunk) => {
      buf += dec.write(chunk);
      let start = 0;
      for (let at = buf.indexOf('\n'); at >= 0; at = buf.indexOf('\n', start)) {
        line(buf.slice(start, at));
        start = at + 1;
      }
      buf = buf.slice(start);
    },
  });
  if (r.aborted || r.code !== 0) out.clear();
  return out;
}

/**
 * O conteúdo de cada blob, na ordem pedida (`cat-file --batch`): `each(i, bytes)` para o i-ésimo, com `null` se ele falta. Cada conteúdo é
 * entregue assim que chega inteiro e não fica guardado. Devolve quantos foram entregues (menos que `blobs.length` se o processo falhou no meio).
 */
export async function readBlobs(run: RunGit, blobs: string[], each: (i: number, bytes: Buffer | null) => void, signal?: AbortSignal): Promise<number> {
  if (!blobs.length) return 0;
  let i = 0;
  let head: Buffer[] = [];
  let body: Buffer | null = null;
  let got = 0;
  let skipNewline = false;
  const take = (chunk: Buffer) => {
    let at = 0;
    while (at < chunk.length && i < blobs.length) {
      if (skipNewline) {
        at++; // o `\n` depois do conteúdo
        skipNewline = false;
        continue;
      }
      if (body) {
        const n = Math.min(body.length - got, chunk.length - at);
        chunk.copy(body, got, at, at + n);
        got += n;
        at += n;
        if (got === body.length) {
          each(i++, body);
          body = null;
          skipNewline = true;
        }
        continue;
      }
      const nl = chunk.indexOf(10, at);
      if (nl < 0) {
        head.push(chunk.subarray(at));
        return;
      }
      head.push(chunk.subarray(at, nl));
      const text = Buffer.concat(head).toString('utf8');
      head = [];
      at = nl + 1;
      const [, type, size] = text.split(' ');
      if (type === 'blob' && size !== undefined) {
        body = Buffer.allocUnsafe(Number(size));
        got = 0;
        if (body.length === 0) {
          each(i++, body);
          body = null;
          skipNewline = true;
        }
      } else each(i++, null); // "<nome> missing" ou outro tipo
    }
  };
  const r = await run(['cat-file', '--batch'], { check: false, signal, env: NO_FETCH, stdin: blobs.join('\n') + '\n', discardStdout: true, onStdout: take });
  return r.aborted || r.code !== 0 ? Math.min(i, blobs.length) : i;
}
