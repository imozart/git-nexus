// Índice de busca persistente (fase 10 da #233): o gerenciador. Constrói e atualiza, em segundo plano, um índice de trigramas do que está no disco de cada repositório
// e responde, antes de cada busca, "quais arquivos podem conter este texto?". O `git grep` continua sendo quem acha e confere: o índice só encurta a lista de
// arquivos que ele lê. Por isso o resultado é IDÊNTICO ao da busca sem índice (mesmos acertos, mesma ordem, mesma lista de binários):
//   - o índice vale para o que está limpo (o disco é igual ao que o Git tem, `git ls-files -s`); o que está sujo (`git status`), o que ainda não entrou no índice e o
//     que o índice nunca guarda (binário, grande demais, atalho) é sempre conferido direto, junto com os candidatos;
//   - qualquer dúvida (índice corrompido, arquivo fora do UTF-8, máscara estranha, expressão que a análise não entende) devolve `null` e a busca roda como sempre.
import { createHash, randomInt } from 'node:crypto';
import { lstat, mkdir, open, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { readFileSync, realpathSync } from 'node:fs';
import { isAbsolute, join, resolve } from 'node:path';
import { tm } from './messages.js';
import { resolveInsideRepo } from './paths.js';
import { runGit as runGitCmd, withGitOrigin, type GitRunOptions } from './runner.js';

/** O índice nunca é uma ação da pessoa, mesmo quando uma busca dela o põe para andar: seus comandos entram no log como segundo plano. */
const runGit = (repoPath: string, args: string[], opts?: GitRunOptions) => withGitOrigin('background', () => runGitCmd(repoPath, args, opts));
import type { NormalizedQuery } from './search-pure.js';
import { untrackedOrder, type AccelCandidates, type AccelExtra, type SearchAccelerator } from './search-run.js';
import { INDEX_RULE, suggestIndex, type IndexRule } from './search-index-pure.js';
import { Segment, SortScratch, clearDictCache, mergeSegments, writeSegment } from './trigram-index.js';
import { ReadPace, runPool } from './read-pace.js';
import { CollectPool } from './trigram-workers.js';
import { asOnDisk, blobSizes, gitReadable, indexSizes, readBlobs, type GitReadable } from './index-blobs.js';
import {
  CorruptIndexError,
  TrigramCollector,
  intersect,
  maskMatcher,
  masksAreSimple,
  planTrigrams,
  sortGitPaths,
} from './trigram-index-pure.js';
import { parseWslPath } from './wsl.js';
import { setTimeout as wait } from 'node:timers/promises';
import { DirtyCache, systemWatch, type WatchFn } from './dirty-watch.js';
import { clampLimitMB, parseIndexDefaults } from './search-index-defaults.js';
import type { SearchDone, SearchIndexAction, SearchIndexDefaults, SearchIndexInfo, SearchIndexMode, SearchIndexState } from './types/ipc.js';

/** Arquivos maiores que isto não entram no índice: o Git os confere sempre (poucos, e ler um deles custa mais que guardar o índice dele). */
export const INDEX_MAX_FILE_BYTES = 2 * 1024 * 1024;
const BATCH_FILES = 4000;
const BATCH_BYTES = 12 * 1024 * 1024;
const MAX_SEGMENTS = 8;
const MERGE_COUNT = 4;
/**
 * Construção em vários lotes (#322): nenhuma junção no meio, o que regravava os mesmos dados várias vezes. Só um teto, para um repositório enorme não
 * acumular centenas de segmentos (ao bater nele, os menores viram um)...
 */
const BULK_MAX_SEGMENTS = 48;
/** ... e, no fim, tudo vira no máximo isto, numa passada só (cada byte regravado uma vez): sobram vagas para as atualizações antes da próxima junção. */
const BULK_TARGET = 4;
const CHECKPOINT_MS = 10_000;
/** A gravação no meio da construção não passa de ~5% do tempo: o intervalo cresce com o que a última custou (o manifesto de 100 mil arquivos tem ~15 MB). */
const CHECKPOINT_SHARE = 20;
/** A partir de quantos arquivos a ler vale pedir o conteúdo ao Git (#322): são três processos a mais, que numa atualização pequena custam mais que ler do disco. */
const GIT_READ_MIN = 1000;
const DEFAULT_LIMIT_MB = 2048;
/** Mais candidatos que isto (e que a fração abaixo dos arquivos do repositório): o índice não ajuda, a busca roda como sempre. */
const MAX_CANDIDATES_FLOOR = 3000;
const MAX_CANDIDATES_FRACTION = 0.35;
const STALE_CAP = 5000;
const KEEP_RECENT = 10;
const TREE_MEASURE_TTL = 24 * 3_600_000;
const DISMISS_TTL = 7 * 24 * 3_600_000;
const SAMPLE_EVERY_MS = 60_000;
const SAMPLE_FILES = 6;
const OBSOLETE_DELAY_MS = 60_000;
const MEASURE_DELAY_MS = 3000;
/** Intervalo mínimo (padrão) entre o começo de duas atualizações: uma busca atrás da outra não faz uma atualização para cada. */
const SYNC_MIN_GAP_MS = 5000;
/** Validade do `git status` guardado sob observação (#321): cobre uma sequência de buscas; a partir da metade, uma conferência em segundo plano o renova. */
const DIRTY_TTL_MS = 10_000;
/**
 * Registro de mudanças do manifesto (#322): uma atualização pequena acrescenta as linhas que mudaram (`manifest-<rev>.log`) em vez de regravar o manifesto
 * inteiro. Ele é regravado (e o registro zera) quando o registro passa disto ou de uma fração dos arquivos, e sempre que a junção de segmentos renumera tudo.
 */
const LOG_MIN_LINES = 2000;
const LOG_FRACTION = 0.1;
/** Linha de comando do Windows: ~32 mil caracteres no total; os arquivos de uma execução do `git grep` ficam abaixo disto. */


/** Um arquivo no manifesto: segmento, número no segmento (-1 = nunca vai ao índice), blob, 1 = sempre conferido, resumo do conteúdo lido. */
type Entry = [seg: number, doc: number, blob: string, always: number, hash: string];

interface Meta {
  v: 1;
  repo: string;
  mode: SearchIndexMode;
  /** A pessoa escolheu o modo / o limite NESTE repositório (senão vale o padrão geral). Ausente = gravado por uma versão antiga. */
  ownMode?: boolean;
  ownLimit?: boolean;
  state: SearchIndexState;
  paused: boolean;
  limitMB: number;
  rev: number;
  nextSeg: number;
  segs: number[];
  builtAt?: number;
  updatedAt?: number;
  /** Tamanho e data do arquivo `index` do Git quando o manifesto foi conferido com ele pela última vez. */
  sig?: IndexSig;
  /** Bytes válidos do registro de mudanças `manifest-<rev>.log` (o que passa disto é de uma gravação interrompida) e quantas linhas são. Ausente = sem registro. */
  log?: number;
  logLines?: number;
  /** Arquivos que o manifesto não cobre (ou cobre com outro blob) naquele momento: o Git os confere direto. */
  stale: string[];
  files: number;
  alwaysChecked: number;
  bytes: number;
  recent: number[];
  treeFiles?: number;
  treeBytes?: number;
  treeAt?: number;
  dismissedAt?: number;
  message?: string;
  invalidations: number;
}

/** O caminho de verdade do repositório (a mesma pasta pode chegar com o nome curto do Windows, `IAGO~1`, ou com outra caixa): um índice só por pasta. */
const canon = new Map<string, string>();
function canonical(repoPath: string): string {
  let c = canon.get(repoPath);
  if (c === undefined) {
    try {
      c = realpathSync.native(repoPath);
    } catch {
      c = resolve(repoPath);
    }
    canon.set(repoPath, c);
  }
  return c;
}

/** A pasta do índice de um repositório (um nome só, derivado do caminho de verdade). */
export function indexKey(repoPath: string): string {
  let p = canonical(repoPath);
  if (process.platform === 'win32') p = p.toLowerCase();
  return createHash('sha1').update(p).digest('hex').slice(0, 20);
}

const blankMeta = (repo: string): Meta => ({ v: 1, repo, mode: 'auto', state: 'none', paused: false, limitMB: DEFAULT_LIMIT_MB, rev: 0, nextSeg: 1, segs: [], stale: [], files: 0, alwaysChecked: 0, bytes: 0, recent: [], invalidations: 0 });

// ---------------------------------------------------------------- Git

/** `flagged`: o Git foi mandado ignorar o disco deste arquivo (`assume-unchanged` ou `skip-worktree`): o `status` não vê as mudanças dele, então o índice nunca confia nele. */
interface ListedFile {
  mode: string;
  blob: string;
  flagged: boolean;
}

/** Marca no manifesto: o arquivo é "sempre conferir" porque o Git o marcou, não por ser grande ou atalho. */
const FLAG_HASH = 'flag';
/** O manifesto está em dia com o que o Git lista? (mesmo blob, e a marca "sempre conferir" vinda do Git igual) */
const needsUpdate = (e: Entry | undefined, f: ListedFile): boolean => !e || e[2] !== f.blob || (f.flagged && e[4] !== FLAG_HASH) || (!f.flagged && e[4] === FLAG_HASH);

/** `git ls-files -s`: o que o Git tem (estágio 0, sem submódulos). `unsafe` = algum caminho não é UTF-8 válido (o índice não o enxerga direito). */
async function listIndex(repoPath: string, signal?: AbortSignal): Promise<{ files: Map<string, ListedFile>; unsafe: boolean } | null> {
  const r = await runGit(repoPath, ['ls-files', '-s', '-v', '-z'], { check: false, signal });
  if (r.aborted || r.code !== 0) return null;
  const files = new Map<string, ListedFile>();
  let unsafe = false;
  for (const rec of r.stdout.split('\0')) {
    const tab = rec.indexOf('\t');
    if (tab < 0) continue;
    const [tag, mode, blob, stage] = rec.slice(0, tab).split(' ');
    if (stage !== '0' || mode === '160000') continue;
    const path = rec.slice(tab + 1);
    if (path.includes('�')) unsafe = true;
    files.set(path, { mode: mode!, blob: blob!, flagged: tag !== 'H' });
  }
  return { files, unsafe };
}

interface Dirty {
  /** Modificados, apagados, novos no índice ou em conflito: tudo o que o Git rastreia e o disco já não confere com ele. */
  tracked: Set<string>;
  /** Fora do Git e fora do `.gitignore`. */
  untracked: Set<string>;
  unsafe: boolean;
}

/** `git status`: o que mudou no disco. Sem travar o `index` do Git (`GIT_OPTIONAL_LOCKS=0`): o usuário pode estar usando o repositório ao mesmo tempo. */
async function dirtyPaths(repoPath: string, signal?: AbortSignal): Promise<Dirty | null> {
  const r = await runGit(repoPath, ['status', '--porcelain=v1', '-z', '--untracked-files=all', '--no-renames', '--ignore-submodules=all'], { check: false, signal, env: { GIT_OPTIONAL_LOCKS: '0' } });
  if (r.aborted || r.code !== 0) return null;
  const out: Dirty = { tracked: new Set(), untracked: new Set(), unsafe: false };
  for (const rec of r.stdout.split('\0')) {
    if (rec.length < 4) continue;
    const path = rec.slice(3);
    if (path.includes('�')) out.unsafe = true;
    (rec.startsWith('??') ? out.untracked : out.tracked).add(path);
  }
  return out;
}

const sameSet = (a: Set<string>, b: Set<string>): boolean => a.size === b.size && [...a].every((p) => b.has(p));
const sameDirty = (a: Dirty, b: Dirty): boolean => a.unsafe === b.unsafe && sameSet(a.tracked, b.tracked) && sameSet(a.untracked, b.untracked);

/** Onde está o arquivo `index` do Git (certo também em worktrees e submódulos). */
async function gitIndexFile(repoPath: string): Promise<string | null> {
  const r = await runGit(repoPath, ['rev-parse', '--git-path', 'index'], { check: false });
  const p = r.stdout.trim();
  if (r.code !== 0 || !p) return null;
  return isAbsolute(p) ? p : resolve(repoPath, p);
}

const hashOf = (bytes: Uint8Array): string => createHash('sha1').update(bytes).digest('hex').slice(0, 16);
/**
 * O nome que o Git daria a este conteúdo (`git hash-object`): `blob <tamanho>\0` + bytes, em SHA-1 ou SHA-256 conforme o tamanho do nome que ele já tem.
 * Igual ao blob do `ls-files` = o que se leu do disco é exatamente o conteúdo do commit (sem filtro nem conversão de fim de linha no meio).
 */
export function gitBlobId(bytes: Uint8Array, like: string): string | null {
  const algo = like.length === 40 ? 'sha1' : like.length === 64 ? 'sha256' : null;
  if (!algo) return null;
  return createHash(algo).update(`blob ${bytes.length}\0`).update(bytes).digest('hex');
}
/** O que a leitura de um arquivo dá ao índice: `always` (o Git o confere sempre) ou os trigramas e o resumo do conteúdo. */
type ReadResult = { always: true } | { always: false; keys: Uint32Array; hash: string; size: number; exact: boolean };
/** Tamanho, data e número do arquivo `index` do Git: o Git o grava num arquivo novo e o renomeia, então o número muda a cada gravação mesmo quando o tamanho e a data (em sistemas de data grossa) não mudam. */
interface IndexSig {
  size: number;
  mtimeMs: number;
  ino: number;
}
const sameSig = (a: IndexSig | undefined, b: IndexSig): boolean => !!a && a.size === b.size && a.mtimeMs === b.mtimeMs && a.ino === b.ino;

// ---------------------------------------------------------------- índice de um repositório

class RepoIndex {
  meta: Meta;
  manifest: Map<string, Entry> | null = null;
  segs: Segment[] = [];
  private docs = new Map<number, string[]>();
  private loading: Promise<void> | null = null;
  private resumeChecked = false;
  task: Promise<void> | null = null;
  private ctl: AbortController | null = null;
  private progress: { done: number; total: number } | undefined;
  private gitIndex: string | null | undefined;
  private lastCheckpoint = 0;
  private checkpointCost = 0;
  private lastEmit = 0;
  private lastSample = 0;
  private lastSync = 0;
  private metaTimer: NodeJS.Timeout | null = null;
  private treeMeasuring = false;
  private measureTimer: NodeJS.Timeout | null = null;
  private syncTimer: NodeJS.Timeout | null = null;
  /** Sobe quando juntar segmentos troca os arquivos e renumera o manifesto: uma consulta que começou antes não pode misturar os dois estados. */
  private gen = 0;
  private rebuildPending = false;
  private rebuilding: Promise<void> | null = null;
  /** Depois de um índice que não conferia com o disco, as próximas construções leem tudo do disco (#322): se o defeito veio da leitura pelo Git, não se repete. */
  private diskOnly = false;
  /** Apagamentos em andamento: até acabar, a memória ainda mostra o índice velho e a pasta está pela metade, então ninguém o consulta nem começa a atualizá-lo. */
  private erasing = 0;
  /** Sobe cada vez que o índice é apagado: o defeito achado por uma consulta que começou ANTES (com os arquivos velhos) não é do índice novo e não o apaga. */
  private epoch = 0;
  /** Sobe a cada mudança do manifesto (arquivo tirado, trocado ou acrescentado): a consulta calcula o que está "atrasado" ANTES de ler o índice e, se o manifesto mudou no meio, não confia no resultado. */
  private mver = 0;
  private lastSuggest: string | undefined;
  /** Trabalhos soltos (amostragem, medição, reconstrução): `dispose` espera por eles antes de soltar a pasta do repositório. */
  private readonly bg = new Set<Promise<unknown>>();
  /** O último `git status` da busca, guardado enquanto a pasta está sob observação e nada mudou nela (#321). */
  private dirtyCache: DirtyCache<Dirty> | null = null;
  private verifying = false;
  /** O aquecimento ao abrir a janela de pesquisa (uma vez por abertura do repositório). */
  private warming: Promise<void> | null = null;
  /** O que mudou no manifesto desde a última gravação (`null` = saiu), para o registro de mudanças; `full` = só regravando inteiro. */
  private pending = new Map<string, Entry | null>();
  private full = true;
  /** Tamanho do manifesto completo gravado (para o tamanho do índice no disco). */
  private baseBytes = 0;
  /** Quanto cada etapa da última construção ou atualização levou, em ms (#322: o orçamento por etapa; o teste de carga lê). */
  lastStages: Record<string, number> = {};

  constructor(
    private readonly owner: SearchIndexes,
    readonly repoPath: string,
    readonly dir: string,
  ) {
    this.meta = blankMeta(repoPath);
  }

  private get file(): string {
    return join(this.dir, 'meta.json');
  }

  /** O modo e o limite que valem: os deste repositório ou o padrão geral. */
  get mode(): SearchIndexMode {
    return this.meta.ownMode ? this.meta.mode : this.owner.defaults.mode;
  }
  get limitMB(): number {
    return this.meta.ownLimit ? this.meta.limitMB : this.owner.defaults.limitMB;
  }

  /** O padrão geral mudou: quem o segue obedece na hora. */
  defaultsChanged(): void {
    if (!this.meta.ownMode) {
      if (this.mode === 'never') this.stop('pause');
      else if (this.mode === 'always' && this.meta.state === 'none') this.start();
    }
    this.emit(true);
  }

  // ------------------------------------------------------------ carregar e gravar

  load(): Promise<void> {
    this.loading ??= this.doLoad();
    return this.loading;
  }

  private async doLoad(): Promise<void> {
    let meta: Meta | null = null;
    try {
      const m = JSON.parse(await readFile(this.file, 'utf8')) as Meta;
      if (m && m.v === 1 && typeof m.mode === 'string') meta = { ...blankMeta(this.repoPath), ...m, repo: this.repoPath };
    } catch {
      /* sem meta (ou ilegível): começa do zero */
    }
    this.meta = meta ?? blankMeta(this.repoPath);
    // gravado antes de existir o padrão geral: o que era diferente do padrão de fábrica foi escolha da pessoa
    this.meta.ownMode ??= this.meta.mode !== 'auto';
    this.meta.ownLimit ??= this.meta.limitMB !== DEFAULT_LIMIT_MB;
    if (this.meta.state !== 'none') {
      try {
        await this.openSegments();
      } catch {
        await this.reset('corrupt');
        this.rebuildPending = true; // abriu com o índice quebrado: recomeça sozinho (quem pediu a consulta já usa a busca sem ele)
      }
    }
    await this.sweep();
  }

  /** Abre os segmentos e o manifesto que o meta.json diz valerem (qualquer incoerência = índice corrompido). */
  private async openSegments(): Promise<void> {
    const segs: Segment[] = [];
    for (const id of this.meta.segs) segs.push(await Segment.open(this.dir, id));
    let list: unknown;
    try {
      const raw = await readFile(join(this.dir, `manifest-${this.meta.rev}.json`));
      this.baseBytes = raw.length;
      list = JSON.parse(raw.toString('utf8'));
    } catch {
      throw new CorruptIndexError('manifesto');
    }
    if (!Array.isArray(list)) throw new CorruptIndexError('manifesto');
    const m = new Map<string, Entry>();
    for (const e of list as Array<[string, ...Entry]>) {
      if (!Array.isArray(e) || e.length !== 6 || typeof e[0] !== 'string') throw new CorruptIndexError('manifesto');
      m.set(e[0], [e[1], e[2], e[3], e[4], e[5]]);
    }
    // o registro de mudanças, até onde o meta.json diz valer
    if (this.meta.log) {
      let buf: Buffer;
      try {
        buf = await readFile(join(this.dir, `manifest-${this.meta.rev}.log`));
      } catch {
        throw new CorruptIndexError('registro do manifesto');
      }
      if (buf.length < this.meta.log) throw new CorruptIndexError('registro do manifesto');
      for (const line of buf.subarray(0, this.meta.log).toString('utf8').split('\n')) {
        if (!line) continue;
        let e: unknown;
        try {
          e = JSON.parse(line);
        } catch {
          throw new CorruptIndexError('registro do manifesto');
        }
        if (!Array.isArray(e) || typeof e[0] !== 'string' || (e.length !== 1 && e.length !== 6)) throw new CorruptIndexError('registro do manifesto');
        if (e.length === 1) m.delete(e[0]);
        else m.set(e[0], [e[1], e[2], e[3], e[4], e[5]] as Entry);
      }
    }
    this.segs = segs;
    this.manifest = m;
    this.pending.clear();
    this.full = false;
    this.docs.clear();
  }

  /** Apaga o que sobrou de uma construção interrompida: arquivos temporários, segmentos e manifestos que o meta.json não usa. */
  private async sweep(): Promise<void> {
    const keep = new Set(['meta.json', `manifest-${this.meta.rev}.json`, `manifest-${this.meta.rev}.log`]);
    for (const id of this.meta.segs) for (const ext of ['dict', 'post', 'docs']) keep.add(`seg-${id}.${ext}`);
    try {
      for (const name of await readdir(this.dir)) if (!keep.has(name)) await rm(join(this.dir, name), { force: true });
    } catch {
      /* a pasta pode ter sumido */
    }
  }

  private scheduleMeta(): void {
    if (this.metaTimer) return;
    this.metaTimer = setTimeout(() => {
      this.metaTimer = null;
      void this.writeMeta();
    }, 3000);
    this.metaTimer.unref?.();
  }

  async writeMeta(): Promise<void> {
    if (this.metaTimer) {
      clearTimeout(this.metaTimer);
      this.metaTimer = null;
    }
    try {
      await mkdir(this.dir, { recursive: true });
      await writeFile(`${this.file}.tmp`, JSON.stringify(this.meta), 'utf8');
      await rename(`${this.file}.tmp`, this.file);
    } catch {
      /* sem disco: o índice segue na memória */
    }
  }

  /** Mudança no manifesto, anotada para o registro de mudanças. */
  private mset(manifest: Map<string, Entry>, path: string, e: Entry): void {
    this.mver++;
    manifest.set(path, e);
    this.pending.set(path, e);
  }
  private mdel(manifest: Map<string, Entry>, path: string): void {
    this.mver++;
    manifest.delete(path);
    this.pending.set(path, null);
  }

  /** Grava o manifesto e o meta.json (nesta ordem: o meta.json é quem torna o conjunto válido). Mudança pequena: só acrescenta ao registro de mudanças. */
  private async checkpoint(): Promise<void> {
    const manifest = this.manifest ?? new Map();
    const lines = (this.meta.logLines ?? 0) + this.pending.size;
    if (!this.full && this.meta.rev > 0 && lines <= Math.max(LOG_MIN_LINES, manifest.size * LOG_FRACTION)) {
      // sem mudança no manifesto, o meta.json ainda vai (o estado, o que está atrasado e a assinatura do `index` mudam a cada atualização)
      if (this.pending.size) await this.appendLog();
      else await this.finishCheckpoint(manifest, this.meta.log ?? 0);
      return;
    }
    const rev = this.meta.rev + 1;
    // em pedaços de 2 mil linhas: o manifesto de 100 mil arquivos não vira uma cópia inteira na memória
    const tmp = join(this.dir, `manifest-${rev}.json.tmp`);
    const fh = await open(tmp, 'w');
    let size = 0;
    try {
      let chunk: Array<[string, ...Entry]> = [];
      let first = true;
      const put = async (): Promise<void> => {
        if (!chunk.length) return;
        const text = (first ? '[' : ',') + JSON.stringify(chunk).slice(1, -1);
        first = false;
        chunk = [];
        size += Buffer.byteLength(text);
        await fh.write(text, null, 'utf8');
      };
      for (const [p, e] of manifest) {
        chunk.push([p, e[0], e[1], e[2], e[3], e[4]]);
        if (chunk.length >= 2000) await put();
      }
      await put();
      await fh.write(first ? '[]' : ']', null, 'utf8');
      size += 1;
    } finally {
      await fh.close();
    }
    await rename(tmp, join(this.dir, `manifest-${rev}.json`));
    const old = this.meta.rev;
    this.meta.rev = rev;
    delete this.meta.log;
    delete this.meta.logLines;
    this.baseBytes = size;
    this.pending.clear();
    this.full = false;
    await this.finishCheckpoint(manifest, 0);
    if (old > 0) {
      await rm(join(this.dir, `manifest-${old}.json`), { force: true });
      await rm(join(this.dir, `manifest-${old}.log`), { force: true });
    }
  }

  /** Acrescenta o que mudou ao registro de mudanças. Escreve a partir do fim válido (corta o resto de uma gravação interrompida) e só então o meta.json. */
  private async appendLog(): Promise<void> {
    const manifest = this.manifest!;
    let text = '';
    for (const [p, e] of this.pending) text += JSON.stringify(e ? [p, e[0], e[1], e[2], e[3], e[4]] : [p]) + '\n';
    const buf = Buffer.from(text, 'utf8');
    const at = this.meta.log ?? 0;
    const file = join(this.dir, `manifest-${this.meta.rev}.log`);
    const fh = await open(file, at > 0 ? 'r+' : 'w');
    try {
      await fh.write(buf, 0, buf.length, at);
      await fh.truncate(at + buf.length);
    } finally {
      await fh.close();
    }
    this.meta.log = at + buf.length;
    this.meta.logLines = (this.meta.logLines ?? 0) + this.pending.size;
    this.pending.clear();
    await this.finishCheckpoint(manifest, this.meta.log);
  }

  private async finishCheckpoint(manifest: Map<string, Entry>, logBytes: number): Promise<void> {
    this.meta.segs = this.segs.map((s) => s.id);
    this.meta.bytes = this.segs.reduce((n, s) => n + s.bytes, 0) + this.baseBytes + logBytes;
    this.recount(manifest);
    await this.writeMeta();
    this.lastCheckpoint = Date.now();
  }

  /** Quantos arquivos o índice cobre e quantos o Git confere sempre. */
  private recount(manifest: Map<string, Entry>): void {
    let always = 0;
    for (const e of manifest.values()) if (e[3]) always++;
    this.meta.files = manifest.size - always;
    this.meta.alwaysChecked = always;
  }

  /** Esquece o índice (arquivos e memória). O modo escolhido fica. */
  private async reset(why?: 'corrupt' | 'delete'): Promise<void> {
    this.erasing++;
    try {
      await this.erase(why);
    } finally {
      this.erasing--;
    }
  }

  private async erase(why?: 'corrupt' | 'delete'): Promise<void> {
    this.epoch++;
    // `nextSeg` NÃO volta ao começo: um segmento novo com o nome de um velho seria apagado pelo `retire` (minuto de atraso) do velho, ou lido com o dicionário velho do cache
    const keep = { nextSeg: this.meta.nextSeg, mode: this.meta.mode, ownMode: this.meta.ownMode, ownLimit: this.meta.ownLimit, limitMB: this.meta.limitMB, recent: this.meta.recent, treeFiles: this.meta.treeFiles, treeBytes: this.meta.treeBytes, treeAt: this.meta.treeAt, dismissedAt: this.meta.dismissedAt, invalidations: this.meta.invalidations + (why === 'corrupt' ? 1 : 0) };
    for (const s of this.segs) await s.remove();
    this.segs = [];
    this.manifest = null;
    this.pending.clear();
    this.full = true;
    this.docs.clear();
    clearDictCache(this.dir);
    try {
      for (const name of await readdir(this.dir)) await rm(join(this.dir, name), { force: true });
    } catch {
      /* pasta ausente */
    }
    this.meta = { ...blankMeta(this.repoPath), ...keep };
    if (why === 'corrupt') this.meta.message = tm('searchIndex.corrupt');
    await this.writeMeta();
  }

  // ------------------------------------------------------------ estado

  info(): SearchIndexInfo {
    const m = this.meta;
    const measured = { ...(m.treeFiles !== undefined ? { files: m.treeFiles } : {}), ...(m.treeBytes !== undefined ? { textBytes: m.treeBytes } : {}), ...(medianOf(m.recent) !== undefined ? { medianMs: medianOf(m.recent)! } : {}), samples: m.recent.length };
    const dismissed = m.dismissedAt !== undefined && Date.now() - m.dismissedAt < DISMISS_TTL;
    const suggest = this.mode === 'auto' && m.state === 'none' && !dismissed ? suggestIndex(measured, this.owner.rule) : null;
    return {
      repoPath: this.repoPath,
      mode: this.mode,
      ownMode: !!m.ownMode,
      ownLimit: !!m.ownLimit,
      state: m.state,
      files: m.files,
      alwaysChecked: m.alwaysChecked,
      bytes: m.bytes,
      limitBytes: this.limitMB * 1024 * 1024,
      ...(m.builtAt !== undefined ? { builtAt: m.builtAt } : {}),
      ...(m.updatedAt !== undefined ? { updatedAt: m.updatedAt } : {}),
      ...(this.progress && (m.state === 'building' || m.state === 'paused') ? { progress: this.progress } : {}),
      ...(m.message ? { message: m.message } : {}),
      ...(suggest ? { suggest } : {}),
      measured,
    };
  }

  emit(force = false): void {
    const now = Date.now();
    if (!force && now - this.lastEmit < 400) return;
    this.lastEmit = now;
    this.owner.emit(this.info());
  }

  /** Chamado ao abrir a janela de pesquisa: retoma o que ficou pela metade, cria o que o modo `always` pede e mede o repositório para a regra de ativação. */
  async wake(): Promise<void> {
    await this.load();
    this.resumeRebuild();
    if (this.meta.state !== 'none' && this.mode !== 'never') void untrackedOrder(); // medida uma vez; a primeira busca com índice não espera por ela
    if (!this.resumeChecked) {
      this.resumeChecked = true;
      if (this.mode !== 'never' && ((this.meta.state === 'building' && !this.meta.paused) || (this.mode === 'always' && this.meta.state === 'none'))) this.start();
    }
    // a medida do repositório espera um pouco: a primeira busca (que costuma abrir junto com a janela) não disputa o Git com ela
    if (this.mode === 'auto' && this.meta.state === 'none' && !this.measureTimer) {
      this.measureTimer = setTimeout(() => {
        this.measureTimer = null;
        this.track(this.measureTree());
      }, MEASURE_DELAY_MS);
      this.measureTimer.unref?.();
    }
  }

  /**
   * Aquecimento (#321): a janela de pesquisa abriu, a primeira busca vem logo. Adianta o que ela pagaria a frio: liga a observação da pasta, lê os dicionários
   * e as listas de arquivos dos segmentos, mede a ordem do Git e roda um `git status` em segundo plano (guardado para a busca, onde há observação). Nunca lança.
   */
  warm(): Promise<void> {
    if (this.warming) return this.warming;
    if (this.mode === 'never' || this.meta.state !== 'ready' || !this.manifest || !this.segs.length) return Promise.resolve();
    const p = this.doWarm().catch(() => undefined);
    this.warming = p;
    this.track(p);
    return p;
  }

  private async doWarm(): Promise<void> {
    const watchFn = this.owner.watchFn;
    const cache = watchFn ? (this.dirtyCache ??= new DirtyCache<Dirty>(this.repoPath, watchFn, DIRTY_TTL_MS)) : null;
    const watching = !!cache?.ensure();
    const order = untrackedOrder();
    const g = this.gen;
    for (const seg of [...this.segs]) {
      await seg.dict();
      if (this.docs.has(seg.id)) continue;
      const docs = await seg.docs();
      if (g !== this.gen) break; // juntou segmentos no meio: a próxima busca lê os novos
      this.docs.set(seg.id, docs);
    }
    await order;
    const sig = await this.gitIndexSig();
    // o `status` só é guardado depois que a observação entra em vigor. Quem diz quanto falta é o próprio cache (conta do momento em que ligou a
    // observação), e a espera se repete: o temporizador pode disparar um milissegundo antes, e aí o `status` do aquecimento não era guardado
    if (watching) for (let left = cache!.settleLeft(); left > 0; left = cache!.settleLeft()) await wait(left);
    await this.dirtyNow(sig, new AbortController().signal);
  }

  /** O índice que estava no disco não prestava (apagado ao abrir): se o modo deixa, recomeça. */
  private resumeRebuild(): void {
    if (!this.rebuildPending) return;
    this.rebuildPending = false;
    if (this.mode !== 'never') this.start();
  }

  /** Arquivos e tamanho do texto do repositório (`git ls-tree -r -l`), no máximo uma vez por dia: alimenta a regra "mais de 50 mil arquivos / 2 GB". */
  private async measureTree(): Promise<void> {
    if (this.treeMeasuring || (this.meta.treeAt !== undefined && Date.now() - this.meta.treeAt < TREE_MEASURE_TTL)) return;
    this.treeMeasuring = true;
    try {
      const r = await runGit(this.repoPath, ['ls-tree', '-r', '-l', '-z', 'HEAD'], { check: false });
      if (r.code !== 0) return;
      let files = 0;
      let bytes = 0;
      for (const rec of r.stdout.split('\0')) {
        const tab = rec.indexOf('\t');
        if (tab < 0) continue;
        const parts = rec.slice(0, tab).split(/\s+/);
        if (parts[1] !== 'blob') continue;
        files++;
        bytes += Number(parts[3]) || 0;
      }
      this.meta.treeFiles = files;
      this.meta.treeBytes = bytes;
      this.meta.treeAt = Date.now();
      this.scheduleMeta();
      this.noteSuggest();
    } finally {
      this.treeMeasuring = false;
    }
  }

  private noteSuggest(): void {
    const s = this.info().suggest;
    if (s !== this.lastSuggest) {
      this.lastSuggest = s;
      this.emit(true);
    }
  }

  /** Registra quanto uma busca sem índice demorou (a regra olha a mediana das últimas). */
  note(done: SearchDone, accelerated: boolean): void {
    if (accelerated || !done.ok || done.cancelled || done.truncated) return;
    this.meta.recent = [...this.meta.recent, done.ms].slice(-KEEP_RECENT);
    this.scheduleMeta();
    this.noteSuggest();
  }

  // ------------------------------------------------------------ controle

  async configure(patch: { mode?: SearchIndexMode | null; limitMB?: number | null }): Promise<void> {
    await this.load();
    if (patch.mode && ['auto', 'always', 'never'].includes(patch.mode)) {
      this.meta.mode = patch.mode;
      this.meta.ownMode = true;
      if (patch.mode === 'never') this.stop('pause');
      if (patch.mode === 'always' && this.meta.state === 'none') this.start();
      if (patch.mode === 'always' || patch.mode === 'auto') delete this.meta.dismissedAt;
    }
    if (patch.mode === null) {
      this.meta.ownMode = false;
      this.defaultsChanged();
    }
    if (patch.limitMB === null) this.meta.ownLimit = false;
    else if (patch.limitMB !== undefined && Number.isFinite(patch.limitMB)) {
      this.meta.limitMB = clampLimitMB(patch.limitMB);
      this.meta.ownLimit = true;
    }
    await this.writeMeta();
    this.emit(true);
  }

  async control(action: SearchIndexAction): Promise<void> {
    await this.load();
    switch (action) {
      case 'build':
      case 'resume':
        if (this.mode === 'never') {
          this.meta.mode = 'auto';
          this.meta.ownMode = true;
        }
        delete this.meta.message;
        this.start();
        break;
      case 'pause':
        await this.stopAndWait('pause');
        break;
      case 'cancel':
      case 'delete':
        await this.stopAndWait('cancel');
        await this.reset('delete');
        if (action === 'delete' && this.mode === 'always') {
          this.meta.mode = 'auto';
          this.meta.ownMode = true;
        }
        await this.writeMeta();
        break;
      case 'rebuild':
        await this.stopAndWait('cancel');
        await this.reset('delete');
        this.start();
        break;
      case 'dismiss':
        this.meta.dismissedAt = Date.now();
        await this.writeMeta();
        this.noteSuggest();
        break;
    }
    this.emit(true);
  }

  private start(): void {
    if (this.task || this.erasing || this.mode === 'never') return;
    let restart = false;
    const ctl = new AbortController();
    this.ctl = ctl;
    this.meta.state = 'building';
    this.meta.paused = false;
    this.lastSync = Date.now();
    this.emit(true);
    this.task = this.runSync(ctl.signal)
      .catch(async (e: unknown) => {
        if (e instanceof CorruptIndexError) {
          // o que estava sendo lido ou juntado não prestava: apaga e recomeça (no `finally`, quando a tarefa já saiu)
          await this.reset('corrupt');
          restart = true;
          return;
        }
        this.meta.state = 'error';
        this.meta.message = tm('searchIndex.failed', { detail: e instanceof Error ? e.message : String(e) });
        await this.writeMeta();
      })
      .finally(() => {
        this.task = null;
        this.ctl = null;
        if (restart) this.start();
        this.emit(true);
      });
  }

  private stop(reason: 'pause' | 'cancel' | 'dispose'): void {
    this.ctl?.abort(reason);
  }

  private async stopAndWait(reason: 'pause' | 'cancel' | 'dispose'): Promise<void> {
    const t = this.task;
    this.stop(reason);
    if (t) await t.catch(() => undefined);
  }

  private track(p: Promise<unknown>): void {
    const t = p.catch(() => undefined).finally(() => this.bg.delete(t));
    this.bg.add(t);
  }

  /** Para tudo e solta a memória (o app fechou o repositório ou vai sair). */
  async dispose(): Promise<void> {
    if (this.measureTimer) clearTimeout(this.measureTimer);
    this.measureTimer = null;
    if (this.syncTimer) clearTimeout(this.syncTimer);
    this.syncTimer = null;
    // fechado ou removido: a observação para, e a desconfiança (se houve) não passa para a próxima vez que o repositório for aberto
    this.dirtyCache?.close();
    this.dirtyCache = null;
    this.warming = null;
    await this.stopAndWait('dispose');
    await Promise.all([...this.bg]);
    await this.writeMeta();
    clearDictCache(this.dir);
  }

  /** O repositório saiu do app: o índice sai junto. */
  async drop(): Promise<void> {
    if (this.measureTimer) clearTimeout(this.measureTimer);
    this.measureTimer = null;
    if (this.syncTimer) clearTimeout(this.syncTimer);
    this.syncTimer = null;
    // fechado ou removido: a observação para, e a desconfiança (se houve) não passa para a próxima vez que o repositório for aberto
    this.dirtyCache?.close();
    this.dirtyCache = null;
    this.warming = null;
    await this.stopAndWait('cancel');
    await Promise.all([...this.bg]);
    if (this.metaTimer) clearTimeout(this.metaTimer);
    this.metaTimer = null;
    clearDictCache(this.dir);
    await rm(this.dir, { recursive: true, force: true });
  }

  // ------------------------------------------------------------ construir e atualizar

  private async runSync(signal: AbortSignal): Promise<void> {
    const st: Record<string, number> = {};
    this.lastStages = st;
    const t0 = Date.now();
    // recebe a função, não a promessa: a parte síncrona do trabalho (ordenar, coletar trigramas) também conta na etapa
    const timed = async <T>(k: string, run: () => Promise<T>): Promise<T> => {
      const from = Date.now();
      try {
        return await run();
      } finally {
        st[k] = (st[k] ?? 0) + Date.now() - from;
      }
    };
    await this.load();
    await mkdir(this.dir, { recursive: true });
    const sigNow = await this.gitIndexSig();
    st.load = Date.now() - t0;
    // a lista do Git e o `status` correm juntos (cada um é um processo do git)
    const dirtyP = timed('status', () => dirtyPaths(this.repoPath, signal));
    const listed = await timed('list', () => listIndex(this.repoPath, signal));
    if (!listed) {
      await dirtyP;
      if (signal.aborted) return this.finishAborted(signal);
      throw new Error(tm('searchIndex.noList'));
    }
    if (listed.unsafe) {
      await dirtyP;
      this.meta.state = 'error';
      this.meta.message = tm('searchIndex.badPaths');
      await this.writeMeta();
      return;
    }
    const manifest = (this.manifest ??= new Map());
    for (const p of [...manifest.keys()]) if (!listed.files.has(p)) this.mdel(manifest, p);
    const dirty = await dirtyP;
    if (!dirty) {
      if (signal.aborted) return this.finishAborted(signal);
      throw new Error(tm('searchIndex.noList'));
    }

    const todo: string[] = [];
    for (const [p, f] of listed.files) {
      const e = manifest.get(p);
      if (needsUpdate(e, f) && !dirty.tracked.has(p)) todo.push(p);
    }
    this.progress = { done: 0, total: todo.length };
    this.emit(true);

    // o que pode vir direto do Git (#322): limpo, sem conversão nem filtro; o tamanho de cada um, para montar os lotes sem ler nada
    const run = (args: string[], opts?: GitRunOptions) => runGit(this.repoPath, args, opts);
    const candidates = todo.filter((p) => {
      const f = listed.files.get(p)!;
      return f.mode !== '120000' && !f.flagged;
    });
    const usable: GitReadable =
      this.owner.gitReads && !this.diskOnly && candidates.length >= this.owner.gitReadMin
        ? await timed('attrs', () => gitReadable(run, candidates, signal))
        : { raw: new Set(), eol: new Set() };
    // com o fim de linha convertido, o tamanho do arquivo no disco (anotado pelo Git) diz se ele está como o blob ou todo em CRLF
    const onDisk = usable.eol.size ? await timed('stat', () => indexSizes(run, signal)) : new Map<string, number>();
    for (const p of usable.eol) if (!onDisk.has(p)) usable.eol.delete(p);
    const viaGit = [...usable.raw, ...usable.eol];
    const sizes = viaGit.length ? await timed('sizes', () => blobSizes(run, [...new Set(viaGit.map((p) => listed.files.get(p)!.blob))], signal)) : new Map<string, number>();
    if (signal.aborted) return this.finishAborted(signal);
    const fromGit = (p: string): boolean => (usable.raw.has(p) || usable.eol.has(p)) && sizes.has(listed.files.get(p)!.blob);
    const collector = new TrigramCollector();
    const pace = new ReadPace();
    const scratch = new SortScratch();
    const limit = this.limitMB * 1024 * 1024;
    let item = 0;
    // vários lotes: junta só no fim (o teto à parte), e a coleta dos trigramas vai para workers (numa atualização pequena, subir os workers custa mais)
    const bulk = todo.length > BATCH_FILES;
    const pool = bulk ? new CollectPool() : undefined;
    const collect = pool ? (b: Uint8Array) => pool.collect(b) : (b: Uint8Array) => Promise.resolve(collector.collect(b));
    // lidos com conteúdo diferente do blob (filtro, fim de linha convertido, ou editados no meio): precisam do `status` depois da leitura
    const fresh: string[] = [];
    try {
      while (item < todo.length) {
        if (signal.aborted) return this.finishAborted(signal);
        const docs: string[] = [];
        const keySets: Uint32Array[] = [];
        const adds: Array<{ path: string; entry: Entry; doc: number; exact: boolean }> = [];
        let bytes = 0;
        let texts = 0;
        const first = item;
        const read: Array<ReadResult | null> = [];
        // coletas que ainda estão nos workers (o lote só fecha depois delas)
        const collecting: Array<Promise<void>> = [];
        const fromDisk = (at: number): Promise<void> => {
          const path = todo[at]!;
          return this.readForIndex(path, listed.files.get(path)!, collect).then((r) => {
            read[at - first] = r;
            if (r && !r.always) {
              texts++;
              bytes += r.size;
            }
            this.progress = { done: item, total: todo.length };
            this.emit();
          });
        };
        while (item < todo.length && texts < BATCH_FILES && bytes < BATCH_BYTES && !signal.aborted) {
          if (!fromGit(todo[item]!)) {
            // do disco: várias filas de leitura ao mesmo tempo (a largura se ajusta ao disco), cada uma pega o próximo arquivo assim que termina o seu
            const t1 = Date.now();
            const n0 = item;
            await timed('read', () =>
              runPool(pace.width, () => (item >= todo.length || texts >= BATCH_FILES || bytes >= BATCH_BYTES || signal.aborted || fromGit(todo[item]!) ? null : fromDisk(item++))),
            );
            pace.observe(item - n0, Date.now() - t1);
            continue;
          }
          // do Git: os arquivos seguidos que ele entrega iguais ao disco (ou com o fim de linha que o disco tem), num processo só
          const ids: string[] = [];
          const slots: number[] = [];
          while (item < todo.length && texts < BATCH_FILES && bytes < BATCH_BYTES && fromGit(todo[item]!)) {
            const f = listed.files.get(todo[item]!)!;
            const size = sizes.get(f.blob)!;
            if (size > INDEX_MAX_FILE_BYTES) read[item - first] = { always: true };
            else {
              ids.push(f.blob);
              slots.push(item);
              texts++;
              bytes += size;
            }
            item++;
          }
          const got = new Set<number>();
          await timed('blobs', () =>
            readBlobs(
              run,
              ids,
              (i, data) => {
                if (!data) return;
                const path = todo[slots[i]!]!;
                let bytes = data;
                let exact = true;
                if (!usable.raw.has(path)) {
                  const disk = asOnDisk(data, onDisk.get(path)!);
                  if (!disk) return; // fim de linha misturado (ou o Git não sabe o tamanho): vem do disco
                  bytes = disk.bytes;
                  exact = !disk.converted; // em CRLF, o disco pode voltar a LF sem o Git ver: confere no `status` do fim, como quem veio do disco
                }
                got.add(i);
                const at = slots[i]! - first;
                const hash = hashOf(bytes);
                const size = bytes.length;
                collecting.push(
                  collect(bytes).then((keys) => {
                    read[at] = { always: false, keys, hash, size, exact };
                  }),
                );
              },
              signal,
            ),
          );
          if (signal.aborted) break;
          // o que o Git não entregou (faltava, ou o processo falhou) ou cujo fim de linha o tamanho não confirmou vem do disco
          const retry = slots.filter((_, i) => !got.has(i));
          for (const at of retry) {
            texts--;
            bytes -= sizes.get(listed.files.get(todo[at]!)!.blob)!;
          }
          if (retry.length) await timed('read', () => runPool(pace.width, () => (retry.length ? fromDisk(retry.shift()!) : null)));
          this.progress = { done: item, total: todo.length };
          this.emit();
        }
        if (collecting.length) await timed('collect', () => Promise.all(collecting));
        if (signal.aborted) return this.finishAborted(signal);
        // na ordem da lista (o segmento sai igual em toda construção, qualquer que seja a ordem em que as leituras terminaram)
        for (let i = 0; i < item - first; i++) {
          const r = read[i];
          if (!r) continue; // sumiu ou mudou durante a leitura: fica de fora, o Git o confere direto
          const path = todo[first + i]!;
          if (r.always) adds.push({ path, entry: [0, -1, listed.files.get(path)!.blob, 1, listed.files.get(path)!.flagged ? FLAG_HASH : ''], doc: -1, exact: true });
          else {
            adds.push({ path, entry: [0, docs.length, listed.files.get(path)!.blob, 0, r.hash], doc: docs.length, exact: r.exact });
            docs.push(path);
            keySets.push(r.keys);
          }
        }
        read.length = 0; // os trigramas ficam só em `keySets`, que a ordenação do segmento esvazia
        if (docs.length) {
          const used = this.segs.reduce((n, g) => n + g.bytes, 0);
          if (used + bytes * 1.2 > limit) {
            this.meta.state = 'error';
            this.meta.message = tm('searchIndex.limit', { mb: this.limitMB });
            await this.checkpoint();
            return;
          }
          const id = this.meta.nextSeg++;
          const seg = await timed('segment', () => writeSegment(this.dir, id, docs, keySets, scratch));
          this.segs.push(seg);
          for (const a of adds) if (a.doc >= 0) a.entry[0] = id;
        }
        for (const a of adds) {
          this.mset(manifest, a.path, a.entry);
          if (!a.exact) fresh.push(a.path);
        }
        await timed('compact', () => (bulk ? this.compactBulk() : this.compact()));
        if (Date.now() - this.lastCheckpoint >= Math.max(CHECKPOINT_MS, this.checkpointCost * CHECKPOINT_SHARE)) {
          const c0 = Date.now();
          await timed('checkpoint', () => this.checkpoint());
          this.checkpointCost = Date.now() - c0;
        }
      }
    } finally {
      await pool?.close(); // os workers saem assim que a leitura acaba (e numa interrupção)
    }

    // o que estava sujo logo depois de ler pode ter sido lido no meio de uma edição: sai do índice (volta quando estiver limpo). Quem foi lido com o
    // conteúdo exato do blob não precisa (#322): o índice guarda o conteúdo do commit, que é o que o disco terá sempre que o Git o vir limpo. Sem
    // nenhum desses, este segundo `git status` nem roda.
    if (fresh.length) {
      const after = await timed('recheck', () => dirtyPaths(this.repoPath, signal));
      if (after) for (const p of fresh) if (after.tracked.has(p)) this.mdel(manifest, p);
    }
    this.dropEmptySegments();
    if (bulk) await timed('compact', () => this.compactEnd());

    // o que o manifesto ainda não cobre fica anotado: a busca o confere direto até a próxima atualização
    const stale: string[] = [];
    for (const [p, f] of listed.files) if (needsUpdate(manifest.get(p), f)) stale.push(p);
    const complete = stale.length === 0;
    this.meta.stale = stale.slice(0, STALE_CAP);
    this.meta.sig = stale.length <= STALE_CAP && sigNow ? sigNow : undefined;
    // a contagem vem antes do "pronto": quem pergunta durante a última gravação já vê o número certo, não o da gravação anterior
    this.recount(manifest);
    this.meta.state = 'ready';
    this.meta.paused = false;
    this.meta.updatedAt = Date.now();
    if (this.meta.builtAt === undefined && complete) this.meta.builtAt = Date.now();
    delete this.meta.message;
    this.progress = undefined;
    await timed('checkpoint', () => this.checkpoint());
    st.total = Date.now() - t0;
    this.emit(true);
  }

  private async finishAborted(signal: AbortSignal): Promise<void> {
    if (this.manifest) await this.checkpoint();
    // fechar o app não é pausar: o que ficou pela metade continua sozinho na próxima vez
    this.meta.state = signal.reason === 'pause' ? 'paused' : signal.reason === 'dispose' ? 'building' : 'none';
    this.meta.paused = signal.reason === 'pause';
    await this.writeMeta();
  }

  /** Lê um arquivo para o índice: os trigramas e o resumo do conteúdo, ou `always` (o Git o confere sempre), ou `null` (sumiu ou mudou durante a leitura). */
  private async readForIndex(path: string, f: ListedFile, collect: (bytes: Uint8Array) => Promise<Uint32Array>): Promise<ReadResult | null> {
    if (f.mode === '120000' || f.flagged) return { always: true };
    let full: string;
    try {
      full = resolveInsideRepo(this.repoPath, path);
    } catch {
      return { always: true };
    }
    try {
      const st = await lstat(full);
      if (st.isSymbolicLink() || !st.isFile() || st.size > INDEX_MAX_FILE_BYTES) return { always: true };
      const bytes = await readFile(full);
      const st2 = await lstat(full);
      if (st2.size !== st.size || st2.mtimeMs !== st.mtimeMs || bytes.length !== st.size) return null;
      return { always: false, keys: await collect(bytes), hash: hashOf(bytes), size: bytes.length, exact: gitBlobId(bytes, f.blob) === f.blob };
    } catch {
      return null;
    }
  }

  /** Junta segmentos pequenos quando há segmentos demais (cada busca consulta todos). */
  private async compact(): Promise<void> {
    while (this.segs.length > MAX_SEGMENTS) {
      await this.mergeGroup([...this.segs].sort((a, b) => a.bytes - b.bytes).slice(0, MERGE_COUNT));
      await this.checkpoint();
    }
  }

  /** No meio de uma construção em vários lotes: só junta ao bater no teto, e aí os menores (metade do teto) viram um. */
  private async compactBulk(): Promise<void> {
    if (this.segs.length <= BULK_MAX_SEGMENTS) return;
    await this.mergeGroup([...this.segs].sort((a, b) => a.bytes - b.bytes).slice(0, BULK_MAX_SEGMENTS / 2));
    await this.checkpoint();
  }

  /**
   * No fim de uma construção em vários lotes: no máximo `BULK_TARGET` segmentos, numa passada só. Os segmentos, em ordem, são divididos em grupos seguidos
   * de tamanho parecido; um que já é grande sozinho fica como está. A gravação vem logo depois, no fim da construção.
   */
  private async compactEnd(): Promise<void> {
    if (this.segs.length <= BULK_TARGET) return;
    const segs = [...this.segs].sort((a, b) => a.id - b.id);
    for (const g of mergeGroups(segs.map((s) => s.bytes), BULK_TARGET)) if (g.length > 1) await this.mergeGroup(g.map((i) => segs[i]!));
  }

  /** Junta estes segmentos num só (`mergeSegments`, em fluxo) e renumera o manifesto. Quem chama grava depois. */
  private async mergeGroup(group: Segment[]): Promise<void> {
    const manifest = this.manifest!;
    const pick = [...group].sort((a, b) => a.id - b.id);
    const id = this.meta.nextSeg++;
    const { segment, remap } = await mergeSegments(this.dir, pick, id, (seg, local, path) => {
      const e = manifest.get(path);
      return !!e && e[0] === seg.id && e[1] === local;
    });
    for (const e of manifest.values()) {
      const map = remap.get(e[0]);
      if (map && e[1] >= 0) {
        const n = map[e[1]]!;
        if (n >= 0) {
          e[0] = id;
          e[1] = n;
        }
      }
    }
    this.segs = this.segs.filter((s) => !pick.includes(s));
    this.segs.push(segment);
    this.docs.clear();
    this.gen++;
    this.full = true; // renumerou o manifesto inteiro: a próxima gravação é completa
    this.retire(pick);
  }

  /** Segmentos em que nenhum arquivo vale mais saem. */
  private dropEmptySegments(): void {
    const live = new Set<number>();
    for (const e of this.manifest!.values()) if (e[1] >= 0) live.add(e[0]);
    const dead = this.segs.filter((s) => !live.has(s.id));
    if (!dead.length) return;
    this.segs = this.segs.filter((s) => live.has(s.id));
    this.retire(dead);
  }

  /** Apaga os arquivos de segmentos que saíram, um minuto depois: uma busca que já os abriu termina em paz. */
  private retire(list: Segment[]): void {
    const t = setTimeout(() => {
      for (const s of list) void s.remove();
    }, OBSOLETE_DELAY_MS);
    t.unref?.();
  }

  private async gitIndexSig(): Promise<IndexSig | null> {
    this.gitIndex ??= await gitIndexFile(this.repoPath);
    if (!this.gitIndex) return null;
    try {
      const st = await stat(this.gitIndex);
      return { size: st.size, mtimeMs: st.mtimeMs, ino: st.ino };
    } catch {
      return null;
    }
  }

  // ------------------------------------------------------------ consultar

  /** Os arquivos que podem conter o texto, ou `null` (busca sem índice). Nunca lança. */
  async candidates(q: NormalizedQuery, literal: string | undefined, signal: AbortSignal): Promise<AccelCandidates | null> {
    let epoch = -1;
    try {
      await this.load();
      this.resumeRebuild();
      if (this.rebuilding || this.erasing) return null;
      epoch = this.epoch;
      const mv = this.mver;
      if (this.mode === 'never' || this.meta.state === 'none' || this.meta.state === 'error' || !this.manifest || !this.segs.length) {
        if (this.mode === 'always' && this.meta.state === 'none') this.start();
        return null;
      }
      if (q.scope !== 'worktree' || q.includeIgnored || q.includeSubmodules) return null;
      if (!masksAreSimple([...q.masks.include, ...q.masks.exclude])) return null;
      const plan = planTrigrams({ pattern: literal ?? q.pattern, regex: literal !== undefined ? false : q.regex, caseSensitive: q.caseSensitive });
      if (!plan) return null;

      const manifest = this.manifest;
      // 1) o que o índice ainda não cobre (arquivos novos no Git, blobs trocados) e o que está sujo no disco: sempre conferido direto
      const sig = await this.gitIndexSig();
      let tracked: Set<string>;
      let stale: Set<string>;
      const fast = !!sig && sameSig(this.meta.sig, sig) && this.meta.state === 'ready';
      const dirtyP = this.dirtyNow(sig, signal);
      if (fast) {
        tracked = new Set(manifest.keys());
        for (const p of this.meta.stale) tracked.add(p);
        stale = new Set(this.meta.stale);
      } else {
        const listed = await listIndex(this.repoPath, signal);
        if (!listed || listed.unsafe) return null;
        tracked = new Set(listed.files.keys());
        stale = new Set();
        for (const [p, f] of listed.files) if (needsUpdate(manifest.get(p), f)) stale.add(p);
        if (this.meta.state === 'ready' && sig && stale.size <= STALE_CAP) {
          this.meta.sig = sig;
          this.meta.stale = [...stale];
          this.scheduleMeta();
        }
      }
      // 2) o índice: arquivos de cada alternativa (E dos trigramas) e a união delas. Corre junto com o `git status` (o `dirtyP`, já disparado)
      let hit = new Set<string>();
      for (let attempt = 0; ; attempt++) {
        const g = this.gen;
        hit = new Set<string>();
        for (const branch of plan) for (const p of await this.lookup(branch)) hit.add(p);
        // o índice foi apagado no meio da consulta: o que ela leu (segmentos já sem arquivos) está vazio e NÃO vale, senão o arquivo que casa ficaria de fora
        if (epoch !== this.epoch) return null;
        if (g === this.gen) break; // nenhuma junta de segmentos no meio da consulta
        if (attempt >= 2) return null;
      }

      // 3) os candidatos que já se sabem sem o `git status`, na ordem do Git: o que o índice achou, o que ele ainda não cobre e os sempre conferidos.
      // Saem já (#321): a busca roda o `git grep` neles enquanto o `status` termina, em vez de esperar um processo para começar o outro
      const cand = new Set<string>(hit);
      for (const p of stale) cand.add(p);
      for (const [p, e] of manifest) if (e[3]) cand.add(p);
      const allow = q.masks.include.length || q.masks.exclude.length ? maskMatcher(q.masks) : null;
      const trackedList: string[] = [];
      for (const p of cand) if (tracked.has(p) && (!allow || allow(p))) trackedList.push(p);
      const total = allow ? [...tracked].filter(allow).length : tracked.size;
      const cap = Math.max(MAX_CANDIDATES_FLOOR, total * MAX_CANDIDATES_FRACTION);
      if (trackedList.length > cap) return null; // o índice não ajuda: busca como sempre
      if (epoch !== this.epoch || this.rebuilding || mv !== this.mver) return null;
      const first = new Set(trackedList);

      // 4) o resto, com o `git status`: os sujos que o índice não apontou e os novos. `null` = o índice não vale para esta busca (a busca refaz sem ele)
      const later = (async (): Promise<AccelExtra | null> => {
        const dirty = await dirtyP;
        if (!dirty || dirty.unsafe || signal.aborted) return null;
        const extraTracked: string[] = [];
        for (const p of dirty.tracked) if (!first.has(p) && tracked.has(p) && (!allow || allow(p))) extraTracked.push(p);
        const untrackedList: string[] = [];
        if (q.includeUntracked) for (const p of dirty.untracked) if (!allow || allow(p)) untrackedList.push(p);
        if (trackedList.length + extraTracked.length + untrackedList.length > cap) return null;
        // idem, se foi apagado depois da leitura ou se o manifesto mudou no meio (uma atualização em andamento tirou ou trocou um arquivo depois de calculado o que estava atrasado)
        if (epoch !== this.epoch || this.rebuilding || mv !== this.mver) return null;
        this.afterQuery(stale, dirty);
        return { tracked: sortGitPaths(extraTracked), untracked: sortGitPaths(untrackedList), filesLooked: total + untrackedList.length };
      })().catch(() => null);

      return {
        tracked: sortGitPaths(trackedList),
        untracked: [],
        filesLooked: total,
        builtAt: this.meta.builtAt ?? this.meta.updatedAt ?? 0,
        updatedAt: this.meta.updatedAt ?? 0,
        later,
      };
    } catch (e) {
      if (signal.aborted) return null;
      if (e instanceof CorruptIndexError && epoch === this.epoch) {
        // o índice não presta: apaga e reconstrói em segundo plano; esta busca roda sem ele
        this.track(this.rebuildAfterCorruption());
      }
      return null;
    }
  }

  /**
   * O `git status` da busca: o guardado, se a pasta está sob observação e nada mudou desde ele (um processo do Git a menos), ou um novo. Sem observação
   * confiável, sempre um novo.
   */
  private dirtyNow(sig: IndexSig | null, signal: AbortSignal): Promise<Dirty | null> {
    const watchFn = this.owner.watchFn;
    if (!sig || !watchFn) return dirtyPaths(this.repoPath, signal);
    const cache = (this.dirtyCache ??= new DirtyCache<Dirty>(this.repoPath, watchFn, DIRTY_TTL_MS));
    if (!cache.ensure()) return dirtyPaths(this.repoPath, signal);
    const key = `${sig.size}:${sig.mtimeMs}:${sig.ino}`;
    const hit = cache.get(key);
    if (hit) {
      if (hit.age >= cache.ttlMs / 2) this.track(this.verifyDirty(cache, key));
      return Promise.resolve(hit.value);
    }
    const t = cache.ticket(key);
    return dirtyPaths(this.repoPath, signal).then((d) => {
      if (d && !d.unsafe) cache.put(t, d);
      return d;
    });
  }

  /** Confere o guardado com um `status` novo, em segundo plano, e o renova; se diferirem sem nenhum evento no meio, desliga o cache deste repositório. */
  private async verifyDirty(cache: DirtyCache<Dirty>, key: string): Promise<void> {
    if (this.verifying) return;
    this.verifying = true;
    try {
      const t = cache.ticket(key);
      const fresh = await dirtyPaths(this.repoPath);
      if (fresh && !fresh.unsafe) cache.check(t, fresh, sameDirty);
    } finally {
      this.verifying = false;
    }
  }

  /**
   * Apaga o índice que não presta e recomeça. UMA reconstrução por vez: várias buscas que dão de cara com o mesmo defeito (e a amostragem) chamam isto juntas, e
   * cada chamada cancelava a reconstrução da anterior, deixando o índice parado em "sem índice".
   */
  private rebuildAfterCorruption(): Promise<void> {
    this.rebuilding ??= this.doRebuildAfterCorruption().finally(() => {
      this.rebuilding = null;
    });
    return this.rebuilding;
  }

  private async doRebuildAfterCorruption(): Promise<void> {
    const epoch = this.epoch;
    if (this.task) await this.stopAndWait('cancel');
    // a atualização que estava rodando achou o mesmo defeito e já apagou e recomeçou: apagar de novo jogaria fora a reconstrução em andamento
    if (epoch !== this.epoch) return;
    this.diskOnly = true;
    await this.reset('corrupt');
    if (this.mode !== 'never') {
      this.start();
      this.meta.message = tm('searchIndex.corrupt');
    }
    this.emit(true);
  }

  /** Arquivos (caminhos) que têm TODOS os trigramas, em todos os segmentos, só os que ainda valem. */
  private async lookup(keys: number[]): Promise<string[]> {
    const manifest = this.manifest!;
    const out: string[] = [];
    for (const seg of this.segs) {
      const dict = await seg.dict();
      const recs = keys.map((k) => Segment.find(dict, seg.keyCount, k));
      if (recs.some((r) => !r)) continue; // algum trigrama não aparece em nenhum arquivo deste segmento
      recs.sort((a, b) => a!.len - b!.len);
      const fh = await seg.openPostings();
      let ids: Uint32Array | null = null;
      try {
        for (const r of recs) {
          const list = await seg.postings(fh, r!);
          ids = ids ? intersect(ids, list) : list;
          if (!ids.length) break;
        }
      } finally {
        await fh.close();
      }
      if (!ids?.length) continue;
      let docs = this.docs.get(seg.id);
      if (!docs) {
        docs = await seg.docs();
        this.docs.set(seg.id, docs);
      }
      for (let i = 0; i < ids.length; i++) {
        const path = docs[ids[i]!]!;
        const e = manifest.get(path);
        if (e && e[0] === seg.id && e[1] === ids[i]) out.push(path);
      }
    }
    return out;
  }

  /** Depois de uma busca com índice: atualiza o que ficou para trás e confere, por amostragem, se o índice ainda reflete o disco. */
  private afterQuery(stale: Set<string>, dirty: Dirty): void {
    const now = Date.now();
    if (this.mode !== 'never' && !this.task) {
      let clean = 0;
      for (const p of stale) if (!dirty.tracked.has(p)) clean++;
      if (clean > 0) {
        const wait = this.owner.syncGapMs - (now - this.lastSync);
        if (wait <= 0) this.start();
        else if (!this.syncTimer) {
          // muito cedo depois da última atualização: marca uma para já, em vez de depender de outra busca
          this.syncTimer = setTimeout(() => {
            this.syncTimer = null;
            if (!this.task && this.mode !== 'never') this.start();
          }, wait);
          this.syncTimer.unref?.();
        }
      }
    }
    if (now - this.lastSample >= SAMPLE_EVERY_MS && !this.task) {
      this.lastSample = now;
      this.track(this.sample(dirty, stale));
    }
  }

  /**
   * Amostragem: relê alguns arquivos que o Git diz estarem limpos e compara com o resumo guardado. Se algum difere (e continua limpo), o índice não reflete mais o
   * disco (um filtro mudou, um arquivo foi trocado sem o Git ver): é apagado e reconstruído.
   */
  private async sample(dirty: Dirty, stale: Set<string>): Promise<void> {
    const manifest = this.manifest;
    if (!manifest || this.meta.state !== 'ready') return;
    const epoch = this.epoch;
    const pool = [...manifest].filter(([p, e]) => !e[3] && e[1] >= 0 && !dirty.tracked.has(p) && !stale.has(p)); // o que o Git já mudou (blob novo) tem resumo velho: não é defeito
    if (!pool.length) return;
    for (let i = 0; i < Math.min(SAMPLE_FILES, pool.length); i++) {
      const [p, e] = pool[randomInt(pool.length)]!;
      let bytes: Buffer;
      try {
        bytes = await readFile(resolveInsideRepo(this.repoPath, p));
      } catch {
        continue; // sumiu: o `status` mostrará na próxima busca
      }
      if (hashOf(bytes) === e[4]) continue;
      const again = await dirtyPaths(this.repoPath);
      if (!again || again.tracked.has(p)) continue; // estava sendo editado
      // e o Git não pode ter trocado o blob (um commit no meio) desde que a busca começou
      const now = await listIndex(this.repoPath);
      if (!now || now.files.get(p)?.blob !== e[2]) continue;
      if (epoch !== this.epoch) return; // o índice foi apagado e refeito enquanto isto rodava
      await this.rebuildAfterCorruption();
      return;
    }
  }
}

/**
 * Divide segmentos (os tamanhos, na ordem) em no máximo `target` grupos seguidos de tamanho parecido: cada grupo fecha quando a soma até ali chega à sua
 * parte do total, ou quando só resta um segmento para cada grupo que falta. Um segmento que já é grande sozinho fica num grupo só dele.
 */
export function mergeGroups(sizes: number[], target: number): number[][] {
  const total = sizes.reduce((n, s) => n + s, 0);
  const groups: number[][] = [];
  let cur: number[] = [];
  let sum = 0;
  for (let i = 0; i < sizes.length; i++) {
    cur.push(i);
    sum += sizes[i]!;
    const left = sizes.length - i - 1;
    const slots = target - groups.length - 1; // grupos que ainda cabem depois deste
    if (slots > 0 && left > 0 && (sum >= (total * (groups.length + 1)) / target || left <= slots)) {
      groups.push(cur);
      cur = [];
    }
  }
  if (cur.length) groups.push(cur);
  return groups;
}

function medianOf(list: number[]): number | undefined {
  if (!list.length) return undefined;
  const s = [...list].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid]! : Math.round((s[mid - 1]! + s[mid]!) / 2);
}

// ---------------------------------------------------------------- gerenciador

/**
 * Os índices de busca de todos os repositórios, numa pasta só (`<root>/<chave>/`). É o `SearchAccelerator` da busca: `searchRepository(…, { accelerator })` pergunta a
 * ele quais arquivos conferir.
 */
export class SearchIndexes implements SearchAccelerator {
  private readonly repos = new Map<string, RepoIndex>();
  /** O padrão geral, gravado ao lado dos índices (um worker que reinicia já abre com ele). */
  defaults: SearchIndexDefaults;

  constructor(
    private readonly root: string,
    private readonly onChange: (info: SearchIndexInfo) => void = () => undefined,
    /** Limites da regra de ativação que vencem o padrão (os testes baixam os números para não precisar de 50 mil arquivos). */
    private readonly forcedRule: Partial<IndexRule> = {},
    /** Intervalo mínimo entre atualizações (os testes baixam para não esperar 5 s a cada commit). */
    readonly syncGapMs: number = SYNC_MIN_GAP_MS,
    /** Como observar a pasta do repositório para guardar o `git status` entre buscas (`null` = sem cache; os testes passam um observador falso). */
    readonly watchFn: WatchFn | null = systemWatch,
    /** Ler do Git (`cat-file`) os arquivos limpos que ele entrega iguais ao disco (#322); `false` lê tudo do disco (os testes comparam os dois). */
    readonly gitReads: boolean = true,
    /** A partir de quantos arquivos a ler (os testes baixam para exercitar o caminho com repositórios pequenos). */
    readonly gitReadMin: number = GIT_READ_MIN,
  ) {
    let saved: unknown = null;
    try {
      saved = JSON.parse(readFileSync(this.defaultsFile, 'utf8'));
    } catch {
      /* nunca gravado (ou ilegível): o de fábrica */
    }
    this.defaults = parseIndexDefaults(saved);
  }

  private get defaultsFile(): string {
    return join(this.root, 'defaults.json');
  }

  get rule(): IndexRule {
    return { ...INDEX_RULE, ...this.defaults.rule, ...this.forcedRule };
  }

  /** Troca o padrão geral e aplica aos repositórios abertos que o seguem. */
  async setDefaults(v: unknown): Promise<SearchIndexDefaults> {
    const next = parseIndexDefaults(v);
    if (JSON.stringify(next) === JSON.stringify(this.defaults)) return this.defaults;
    this.defaults = next;
    await mkdir(this.root, { recursive: true });
    await writeFile(this.defaultsFile, JSON.stringify(next, null, 2) + '\n', 'utf8');
    for (const r of this.repos.values()) {
      await r.load();
      if (this.usable(r.repoPath)) r.defaultsChanged();
    }
    return this.defaults;
  }

  /** As pastas de índice no disco (o nome é a chave do repositório). */
  private async onDisk(): Promise<{ key: string; repoPath: string; bytes: number; state: string }[]> {
    const names = await readdir(this.root).catch(() => [] as string[]);
    const out: { key: string; repoPath: string; bytes: number; state: string }[] = [];
    for (const key of names.filter((n) => /^[0-9a-f]{20}$/.test(n))) {
      const live = this.repos.get(key);
      let m: Partial<Meta> | null = live ? live.meta : null;
      if (!m) {
        try {
          m = JSON.parse(await readFile(join(this.root, key, 'meta.json'), 'utf8')) as Partial<Meta>;
        } catch {
          continue; // sem meta legível: não dá para dizer de quem é
        }
      }
      out.push({ key, repoPath: String(m.repo ?? ''), bytes: Number(m.bytes) || 0, state: String(m.state ?? 'none') });
    }
    return out;
  }

  async list(): Promise<{ repoPath: string; bytes: number }[]> {
    return (await this.onDisk()).filter((x) => x.state !== 'none').map(({ repoPath, bytes }) => ({ repoPath, bytes })).sort((a, b) => b.bytes - a.bytes || (a.repoPath < b.repoPath ? -1 : 1));
  }

  /** Apaga todos os índices (as escolhas de modo e limite ficam). Um repositório no modo "sempre" volta a criar o dele quando for usado. */
  async deleteAll(): Promise<number> {
    const all = (await this.onDisk()).filter((x) => x.state !== 'none');
    for (const x of all) {
      // a pasta do repositório pode ter sumido: aí a chave não se refaz pelo caminho, e o índice é só uma pasta para apagar
      if (this.repos.has(x.key) || indexKey(x.repoPath) === x.key) await this.repo(x.repoPath).control('cancel');
      else await rm(join(this.root, x.key), { recursive: true, force: true });
    }
    return all.length;
  }

  emit(info: SearchIndexInfo): void {
    try {
      this.onChange(info);
    } catch {
      /* quem escuta não derruba o índice */
    }
  }

  private repo(repoPath: string): RepoIndex {
    const key = indexKey(repoPath);
    let r = this.repos.get(key);
    if (!r) {
      r = new RepoIndex(this, repoPath, join(this.root, key));
      this.repos.set(key, r);
    }
    return r;
  }

  /** Repositórios em WSL (caminho UNC) ficam sem índice: o disco deles passa pelo protocolo 9P, lento demais para valer a pena. */
  private usable(repoPath: string): boolean {
    return !(process.platform === 'win32' && parseWslPath(repoPath));
  }

  /** O estado do índice. `warm`: a janela de pesquisa abriu e a primeira busca vem logo (#321): aquece em segundo plano. */
  async info(repoPath: string, opts: { warm?: boolean } = {}): Promise<SearchIndexInfo> {
    const r = this.repo(repoPath);
    if (!this.usable(repoPath)) return { ...(await this.blank(r)), message: tm('searchIndex.wsl') };
    await r.wake();
    if (opts.warm) void r.warm();
    return r.info();
  }

  /** O aquecimento deste repositório (o mesmo que `info(…, { warm: true })` dispara), para quem precisa esperar por ele. */
  async warmUp(repoPath: string): Promise<void> {
    if (!this.usable(repoPath)) return;
    const r = this.repo(repoPath);
    await r.wake();
    await r.warm();
  }

  private async blank(r: RepoIndex): Promise<SearchIndexInfo> {
    await r.load();
    return { ...r.info(), state: 'none', mode: 'never' };
  }

  async configure(repoPath: string, patch: { mode?: SearchIndexMode | null; limitMB?: number | null }): Promise<SearchIndexInfo> {
    const r = this.repo(repoPath);
    if (this.usable(repoPath)) await r.configure(patch);
    return this.info(repoPath);
  }

  async control(repoPath: string, action: SearchIndexAction): Promise<SearchIndexInfo> {
    const r = this.repo(repoPath);
    if (this.usable(repoPath)) await r.control(action);
    return this.info(repoPath);
  }

  async candidates(repoPath: string, q: NormalizedQuery, literal: string | undefined, signal: AbortSignal): Promise<AccelCandidates | null> {
    if (!this.usable(repoPath)) return null;
    return this.repo(repoPath).candidates(q, literal, signal);
  }

  record(repoPath: string, done: SearchDone, accelerated: boolean): void {
    if (this.usable(repoPath)) this.repo(repoPath).note(done, accelerated);
  }

  /** Para a construção em andamento deste repositório (o repositório foi fechado). */
  async release(repoPath: string): Promise<void> {
    const r = this.repos.get(indexKey(repoPath));
    if (r) await r.dispose();
  }

  /** O repositório saiu do app: apaga o índice dele. */
  async drop(repoPath: string): Promise<void> {
    await this.repo(repoPath).drop();
    this.repos.delete(indexKey(repoPath));
  }

  /** Para tudo (o app vai sair). */
  async disposeAll(): Promise<void> {
    await Promise.all([...this.repos.values()].map((r) => r.dispose()));
  }
}
