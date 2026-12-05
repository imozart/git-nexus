// Previsão de conflito (#298): diz, ANTES de começar, se um merge, rebase ou cherry-pick vai conflitar e em quais arquivos.
// O Git calcula o merge em memória (`git merge-tree --write-tree`, Git 2.38+): nada muda no índice, no diretório de trabalho nem nas
// referências. A árvore resultante vira objetos soltos sem referência, que o `git gc` recolhe depois.
// - merge: um `merge-tree` entre o HEAD (ou `ours`) e o alvo;
// - rebase e cherry-pick: um `merge-tree --merge-base=<pai> <atual> <commit>` por commit (Git 2.40+), encadeando a árvore de cada passo,
//   até o primeiro conflito (depois dele, o resultado depende de como a pessoa resolver).
// O resultado fica guardado por par de commits: se um dos lados muda, o SHA muda e a conta é refeita.
import { tm } from './messages.js';
import { runGit } from './runner.js';
import { isOldGitError, isUnrelatedError, parseMergeTree, previewFiles } from './conflict-preview-pure.js';
import type { ConflictPreview, ConflictPreviewRequest, PreviewUnavailable } from './types/ipc.js';

/** Tempo máximo de uma previsão. */
export const PREVIEW_TIMEOUT_MS = 30_000;
const CACHE_MAX = 64;
const cache = new Map<string, ConflictPreview>();

function remember(key: string, value: ConflictPreview): ConflictPreview {
  // só guarda resposta definitiva: cancelada ou estourada pode dar certo na próxima
  if (value.state !== 'unavailable' || value.reason === 'old-git' || value.reason === 'unrelated') {
    cache.delete(key);
    cache.set(key, value);
    if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value!);
  }
  return value;
}

/** Esquece as previsões guardadas (testes). */
export function clearPreviewCache(): void {
  cache.clear();
}

class Stop extends Error {
  constructor(readonly reason: PreviewUnavailable, readonly needs?: string, message?: string) {
    super(message ?? reason);
  }
}

export interface PreviewOptions {
  signal?: AbortSignal;
  /** Padrão: 30 s. */
  timeoutMs?: number;
}

/** Calcula a previsão. Nunca lança: o que der errado volta como `unavailable`, com o motivo. */
export async function predictConflicts(repo: string, req: ConflictPreviewRequest, opts: PreviewOptions = {}): Promise<ConflictPreview> {
  const timeout = AbortSignal.timeout(opts.timeoutMs ?? PREVIEW_TIMEOUT_MS);
  const signal = opts.signal ? AbortSignal.any([opts.signal, timeout]) : timeout;
  const op = req.op;

  /** Roda o git; parado pelo sinal, diz se foi o tempo ou a pessoa. */
  const git = async (args: string[]) => {
    const r = await runGit(repo, args, { check: false, signal });
    if (r.aborted || signal.aborted) throw new Stop(timeout.aborted ? 'timeout' : 'aborted');
    return r;
  };
  const sha = async (rev: string): Promise<string> => {
    const r = await git(['rev-parse', '--verify', '--quiet', '--end-of-options', `${rev}^{commit}`]);
    if (r.code !== 0) throw new Stop('error', undefined, tm('preview.unknownRev', { rev }));
    return r.stdout.trim();
  };

  try {
    if (op === 'merge') {
      const ours = await sha(req.ours ?? 'HEAD');
      const theirs = await sha(req.target);
      const key = `merge|${repo}|${ours}|${theirs}`;
      const hit = cache.get(key);
      if (hit) return hit;
      // o alvo já está contido: nada a integrar
      if ((await git(['merge-base', '--is-ancestor', theirs, ours])).code === 0) return remember(key, { state: 'clean', op, nothing: true });
      const r = await git(['merge-tree', '--write-tree', '-z', ours, theirs]);
      return remember(key, readMerge(op, r.code, r.stdout, r.stderr, '2.38'));
    }

    // rebase e cherry-pick: a lista de commits, na ordem em que o Git os aplicaria
    const head = await sha('HEAD');
    let start: string;
    let list: { sha: string; parent: string; subject: string }[];
    if (op === 'rebase') {
      start = await sha(req.onto);
      // o que o `git rebase` reaplica: os commits do branch que o destino não tem, sem merges e sem os já aplicados lá (mesmo patch)
      const r = await git(['log', '--reverse', '--no-merges', '--right-only', '--cherry-pick', '--format=%H%x1f%P%x1f%s', `${start}...${head}`]);
      if (r.code !== 0) throw new Stop('error', undefined, r.stderr.trim());
      list = parseCommits(r.stdout);
    } else {
      start = head;
      if (!req.commits.length) return { state: 'clean', op, nothing: true, steps: 0 };
      const shas = [];
      for (const c of req.commits) shas.push(await sha(c));
      const r = await git(['log', '--no-walk=unsorted', '--format=%H%x1f%P%x1f%s', ...shas]);
      if (r.code !== 0) throw new Stop('error', undefined, r.stderr.trim());
      list = parseCommits(r.stdout);
    }
    const key = `${op}|${repo}|${start}|${list.map((c) => c.sha).join(',')}`;
    const hit = cache.get(key);
    if (hit) return hit;
    if (!list.length) return remember(key, { state: 'clean', op, nothing: true, steps: 0 });

    let current = start;
    for (let k = 0; k < list.length; k++) {
      const c = list[k]!;
      if (!c.parent) throw new Stop('error', undefined, tm('preview.rootCommit', { sha: c.sha.slice(0, 8) }));
      const r = await git(['merge-tree', '--write-tree', '-z', `--merge-base=${c.parent}`, current, c.sha]);
      const res = readMerge(op, r.code, r.stdout, r.stderr, '2.40');
      if (res.state === 'conflict') return remember(key, { ...res, step: { index: k + 1, total: list.length, sha: c.sha, subject: c.subject } });
      if (res.state === 'unavailable') return remember(key, res);
      current = parseMergeTree(r.stdout).tree;
    }
    return remember(key, { state: 'clean', op, steps: list.length });
  } catch (e) {
    if (e instanceof Stop) return { state: 'unavailable', op, reason: e.reason, ...(e.needs ? { needs: e.needs } : {}), ...(e.reason === 'error' ? { message: e.message } : {}) };
    return { state: 'unavailable', op, reason: 'error', message: e instanceof Error ? e.message : String(e) };
  }
}

/** O resultado de UM `merge-tree`: 0 limpo, 1 com conflito, outro código é erro. */
function readMerge(op: ConflictPreviewRequest['op'], code: number, stdout: string, stderr: string, needs: string): ConflictPreview {
  if (code === 0) return { state: 'clean', op };
  if (code === 1) return { state: 'conflict', op, files: previewFiles(parseMergeTree(stdout)) };
  if (isOldGitError(code, stderr)) return { state: 'unavailable', op, reason: 'old-git', needs };
  if (isUnrelatedError(stderr)) return { state: 'unavailable', op, reason: 'unrelated' };
  return { state: 'unavailable', op, reason: 'error', message: stderr.trim() || tm('preview.exit', { code }) };
}

/** "<sha>\x1f<pais>\x1f<assunto>" por linha. O pai que vale é o primeiro. */
function parseCommits(out: string): { sha: string; parent: string; subject: string }[] {
  return out
    .split('\n')
    .filter((l) => l.trim())
    .map((l) => {
      const [sha = '', parents = '', subject = ''] = l.split('\x1f');
      return { sha: sha.trim(), parent: parents.trim().split(' ')[0] ?? '', subject };
    });
}
