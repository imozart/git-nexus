// Índice de busca (#322): ler o conteúdo dos arquivos limpos direto do Git (`git cat-file --batch`), em vez de abrir um por um no disco. No
// Windows, cada arquivo aberto passa pelo antivírus: a construção de 100 mil arquivos ficava em ~150 arquivos por segundo com o disco frio. Um
// processo do Git lê o pacote inteiro de uma vez. A regra de ouro continua: o índice guarda o que o disco tem, e só se lê do Git o que, no disco,
// é byte a byte o blob (arquivo limpo, sem conversão de fim de linha nem filtro). O resto continua vindo do disco.
import { StringDecoder } from 'node:string_decoder';
import type { GitResult, GitRunOptions } from './runner.js';

export type RunGit = (args: string[], opts?: GitRunOptions) => Promise<GitResult>;

/** Os atributos que fazem o arquivo no disco ser diferente do blob (fim de linha, filtros como o do LFS, `$Id$`, outra codificação). */
export const CONTENT_ATTRS = ['text', 'eol', 'filter', 'ident', 'working-tree-encoding'] as const;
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

/**
 * Dos `paths`, os que o Git entrega sem conversão nenhuma: `core.autocrlf` desligado, nenhum dos `CONTENT_ATTRS` definido e o repositório não é um
 * clone parcial (lá, ler o blob pode buscá-lo na rede). Qualquer falha devolve o conjunto vazio: tudo vem do disco, como antes.
 */
export async function plainPaths(run: RunGit, paths: string[], signal?: AbortSignal): Promise<Set<string>> {
  const out = new Set<string>();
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
  if (!gitFalse(autocrlf)) return out;
  const bad = new Set<string>();
  const triple: string[] = [];
  const rd = nulRecords((rec) => {
    triple.push(rec);
    if (triple.length < 3) return;
    if (!NEUTRAL.has(triple[2]!)) bad.add(triple[0]!);
    triple.length = 0;
  });
  const r = await run(['check-attr', '-z', '--stdin', ...CONTENT_ATTRS], { check: false, signal, stdin: paths.join('\0') + '\0', discardStdout: true, onStdout: rd.push });
  if (r.aborted || r.code !== 0) return out;
  for (const p of paths) if (!bad.has(p)) out.add(p);
  return out;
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
