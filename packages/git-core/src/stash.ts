import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { resolveInsideRepo } from './conflicts.js';
import { parseMergeTree, previewFiles } from './conflict-preview-pure.js';
import { runGit } from './runner.js';
import type { DroppedStash, DroppedStashes, StashApplyPreview, StashEntry, StashFile, StashSummary } from './types/ipc.js';
import { tm } from './messages.js';

const FS = '\x1f';
const RS = '\x1e';

/** "On main: nome" / "WIP on main: abc1234 assunto" → branch e mensagem. */
export function parseStashSubject(gs: string): { branch: string; message: string; named: boolean } {
  const m = /^(WIP on|On) ([^:]+): ?(.*)$/.exec(gs);
  if (!m) return { branch: '', message: gs, named: false };
  const wip = m[1] === 'WIP on';
  return { branch: m[2]!, message: wip ? m[3]!.replace(/^[0-9a-f]{7,40} /, '') : m[3]!, named: !wip };
}

export async function listStashes(repoPath: string): Promise<StashEntry[]> {
  const format = ['%gd', '%H', '%ct', '%gs'].join('%x1f') + '%x1e';
  const r = await runGit(repoPath, ['stash', 'list', `--format=${format}`], { check: false });
  if (r.code !== 0) return [];
  return r.stdout
    .split(RS)
    .map((x) => x.replace(/^\n+/, ''))
    .filter(Boolean)
    .map((rec, index) => {
      const [ref = '', hash = '', at = '0', gs = ''] = rec.split(FS);
      const p = parseStashSubject(gs);
      return { index, ref, hash, date: Number(at), branch: p.branch, message: p.message, named: p.named };
    });
}

export interface CreateStashOptions {
  message?: string;
  includeUntracked?: boolean;
  /** Mantém no índice o que já está em stage. */
  keepIndex?: boolean;
  /** Guarda só estes caminhos (padrão: tudo). */
  paths?: string[];
}

export async function createStash(repoPath: string, opts: CreateStashOptions = {}): Promise<StashEntry> {
  const args = ['stash', 'push'];
  if (opts.includeUntracked) args.push('--include-untracked');
  if (opts.keepIndex) args.push('--keep-index');
  const msg = opts.message?.trim();
  if (msg) args.push('-m', msg);
  if (opts.paths?.length) {
    for (const p of opts.paths) resolveInsideRepo(repoPath, p.replace(/\/$/, ''));
    args.push('--', ...opts.paths.map((p) => p.replace(/\/$/, '')));
  }
  const r = await runGit(repoPath, args);
  if (/No local changes to save/i.test(r.stdout + r.stderr)) throw new Error(tm('Não há alterações locais para guardar.', 'There are no local changes to stash.'));
  const [top] = await listStashes(repoPath);
  if (!top) throw new Error(tm('O git não criou o stash.', 'Git did not create the stash.'));
  return top;
}

/** Arquivos de um stash: rastreados (`ref^1` x `ref`) e não rastreados (`ref^3`, quando guardados com -u). */
export async function getStashFiles(repoPath: string, ref: string): Promise<StashFile[]> {
  assertRef(ref);
  return filesOf(repoPath, ref);
}

/** Os arquivos de um commit de stash (por referência ou hash). */
async function filesOf(repoPath: string, ref: string): Promise<StashFile[]> {
  const files: StashFile[] = [];
  const tracked = await runGit(repoPath, ['diff', '--name-status', '-z', '--no-renames', `${ref}^1`, ref]);
  const parts = tracked.stdout.split('\0').filter(Boolean);
  for (let i = 0; i + 1 < parts.length; i += 2) files.push({ path: parts[i + 1]!, status: parts[i]!.charAt(0), untracked: false });
  const un = await runGit(repoPath, ['ls-tree', '-r', '--name-only', '-z', `${ref}^3`], { check: false });
  if (un.code === 0) for (const p of un.stdout.split('\0').filter(Boolean)) files.push({ path: p, status: 'A', untracked: true });
  return files.sort((a, b) => a.path.localeCompare(b.path));
}

export async function getStashFileDiff(repoPath: string, ref: string, file: string): Promise<string> {
  assertRef(ref);
  const files = await getStashFiles(repoPath, ref);
  const f = files.find((x) => x.path === file);
  if (!f) return '';
  if (f.untracked) {
    const r = await runGit(repoPath, ['show', `${ref}^3:${file}`], { check: false });
    return r.stdout.split('\n').map((l) => `+${l}`).join('\n');
  }
  const r = await runGit(repoPath, ['diff', '--no-color', `${ref}^1`, ref, '--', file]);
  return r.stdout;
}

export interface ApplyResult {
  /** Aplicou com conflitos (o stash é mantido para você resolver e depois excluir). */
  conflicts: boolean;
  message: string;
}

/** Aplica o stash inteiro; `drop` = pop (remove se der certo). */
export async function applyStash(repoPath: string, ref: string, drop = false): Promise<ApplyResult> {
  assertRef(ref);
  const r = await runGit(repoPath, ['stash', drop ? 'pop' : 'apply', '--index', ref], { check: false });
  const out = (r.stdout + r.stderr).trim();
  if (r.code === 0) return { conflicts: false, message: drop ? tm('Stash aplicado e removido.', 'Stash applied and removed.') : tm('Stash aplicado.', 'Stash applied.') };
  if (/CONFLICT|conflict/i.test(out)) return { conflicts: true, message: tm('Aplicado com conflitos: resolva-os na aba Conflitos. O stash foi mantido.', 'Applied with conflicts: resolve them in the Conflicts tab. The stash was kept.') };
  // --index pode falhar quando o índice atual difere; tenta sem ele
  const r2 = await runGit(repoPath, ['stash', drop ? 'pop' : 'apply', ref], { check: false });
  const out2 = (r2.stdout + r2.stderr).trim();
  if (r2.code === 0) return { conflicts: false, message: drop ? tm('Stash aplicado e removido.', 'Stash applied and removed.') : tm('Stash aplicado.', 'Stash applied.') };
  if (/CONFLICT|conflict/i.test(out2)) return { conflicts: true, message: tm('Aplicado com conflitos: resolva-os na aba Conflitos. O stash foi mantido.', 'Applied with conflicts: resolve them in the Conflicts tab. The stash was kept.') };
  throw new Error(out2 || out || tm('Não foi possível aplicar o stash.', 'Could not apply the stash.'));
}

/**
 * Restauração parcial: traz só os arquivos escolhidos do stash para o disco (sem tocar no resto do stash).
 * Se um arquivo já tem alterações locais, recusa — a menos que `overwrite` seja true.
 */
export async function restoreStashFiles(repoPath: string, ref: string, files: string[], overwrite = false): Promise<void> {
  assertRef(ref);
  if (!files.length) throw new Error('Nenhum arquivo selecionado.');
  const all = await getStashFiles(repoPath, ref);
  const chosen = files.map((f) => {
    const hit = all.find((x) => x.path === f);
    if (!hit) throw new Error(tm(`O arquivo não está no stash: ${f}`, `The file is not in the stash: ${f}`));
    resolveInsideRepo(repoPath, f);
    return hit;
  });
  if (!overwrite) {
    const st = await runGit(repoPath, ['status', '--porcelain', '-z', '--', ...chosen.map((c) => c.path)]);
    const dirty = st.stdout.split('\0').filter(Boolean).map((l) => l.slice(3));
    if (dirty.length) throw new Error(tm(`Estes arquivos já têm alterações locais: ${dirty.join(', ')}. Confirme para sobrescrever.`, `These files already have local changes: ${dirty.join(', ')}. Confirm to overwrite.`));
  }
  for (const c of chosen) {
    if (c.status === 'D') {
      await runGit(repoPath, ['rm', '-f', '-q', '--', c.path], { check: false }); // o stash removia o arquivo
      continue;
    }
    await runGit(repoPath, ['restore', `--source=${c.untracked ? `${ref}^3` : ref}`, '--worktree', '--', c.path]);
  }
}

// ---------------------------------------------------------------- apagar com desfazer e recuperar (issue #301)

/** Onde o app guarda o stash apagado: a referência mantém o conteúdo vivo (nem o `gc` o coleta) e o reflog dela guarda a mensagem original. */
export const STASH_DROP_NS = 'refs/gitnexus/stash-drop/';
/** Quantos apagados ficam guardados (os mais antigos saem). */
export const STASH_DROP_KEEP = 30;
const STASH_SHA = /^[0-9a-f]{40}$|^[0-9a-f]{64}$/;

export interface DroppedForUndo {
  ref: string;
  hash: string;
  /** epoch em segundos */
  at: number;
  /** A mensagem do reflog do stash ("On main: nome"), para voltar igual. */
  gs: string;
}

/** Os stashes apagados pelo app que ainda dá para desfazer, do mais novo para o mais antigo. */
export async function droppedForUndo(repoPath: string): Promise<DroppedForUndo[]> {
  const r = await runGit(repoPath, ['for-each-ref', '--format=%(refname)%1f%(objectname)', STASH_DROP_NS], { check: false });
  const out: DroppedForUndo[] = [];
  for (const line of r.stdout.split('\n').filter(Boolean)) {
    const [ref = '', hash = ''] = line.split(FS);
    const name = ref.slice(STASH_DROP_NS.length);
    const dash = name.indexOf('-');
    const at = Number(name.slice(0, dash));
    if (dash < 0 || !Number.isFinite(at) || !STASH_SHA.test(hash)) continue;
    const log = await runGit(repoPath, ['reflog', 'show', '-n1', '--format=%gs', ref], { check: false });
    const gs = log.stdout.trim() || (await runGit(repoPath, ['log', '-1', '--format=%s', hash], { check: false })).stdout.trim();
    out.push({ ref, hash, at, gs });
  }
  return out.sort((a, b) => b.at - a.at);
}

/** Apaga o stash e guarda o conteúdo para o desfazer do histórico de operações. */
export async function dropStash(repoPath: string, ref: string): Promise<void> {
  assertRef(ref);
  const entry = (await listStashes(repoPath)).find((e) => e.ref === ref);
  if (!entry) throw new Error(tm('stash.gone'));
  const gs = (await runGit(repoPath, ['log', '-g', '-n1', `--skip=${entry.index}`, '--format=%gs', 'refs/stash'], { check: false })).stdout.trim() || entry.message;
  const keep = `${STASH_DROP_NS}${Math.floor(Date.now() / 1000)}-${entry.hash}`;
  await runGit(repoPath, ['update-ref', '--create-reflog', '-m', gs, keep, entry.hash]);
  await runGit(repoPath, ['stash', 'drop', ref]);
  const all = await droppedForUndo(repoPath);
  for (const old of all.slice(STASH_DROP_KEEP)) await runGit(repoPath, ['update-ref', '-d', old.ref], { check: false });
}

/** Desfaz o apagar: o stash volta à lista (no topo) com a mesma mensagem, e a referência guardada sai. */
export async function undoStashDrop(repoPath: string, ref: string): Promise<string> {
  const item = (await droppedForUndo(repoPath)).find((d) => d.ref === ref);
  if (!item) throw new Error(tm('stash.undoGone'));
  await runGit(repoPath, ['stash', 'store', '-m', item.gs, item.hash]);
  await runGit(repoPath, ['update-ref', '-d', item.ref], { check: false });
  return parseStashSubject(item.gs).message;
}

/** Resumo para a confirmação de apagar: arquivos, linhas, data e branch. */
export async function getStashSummary(repoPath: string, ref: string): Promise<StashSummary> {
  assertRef(ref);
  const entry = (await listStashes(repoPath)).find((e) => e.ref === ref);
  if (!entry) throw new Error(tm('stash.gone'));
  let added = 0;
  let removed = 0;
  const add = (out: string) => {
    for (const l of out.split('\n')) {
      const [a, d] = l.split('\t');
      if (a && a !== '-') added += Number(a) || 0;
      if (d && d !== '-') removed += Number(d) || 0;
    }
  };
  add((await runGit(repoPath, ['diff', '--numstat', `${ref}^1`, ref], { check: false })).stdout);
  const un = await runGit(repoPath, ['rev-parse', '-q', '--verify', `${ref}^3`], { check: false });
  if (un.code === 0) add((await runGit(repoPath, ['diff', '--numstat', EMPTY_TREE, `${ref}^3`], { check: false })).stdout);
  return { files: (await filesOf(repoPath, ref)).length, added, removed, date: entry.date, branch: entry.branch, message: entry.message };
}
const EMPTY_TREE = '4b825dc642cb6eb9a060e54bf8d69288fbee4904';

/**
 * O que `git stash apply` vai fazer agora, sem mudar nada:
 *  - o Git RECUSA (e não muda nada) se um arquivo que o stash muda tem alteração local, ou se um não rastreado do stash já existe no disco;
 *  - senão, se o código mudou desde o stash, o `merge-tree` entre o commit de origem do stash, o HEAD e o stash diz quais arquivos entram em conflito.
 */
export async function previewStashApply(repoPath: string, ref: string): Promise<StashApplyPreview> {
  assertRef(ref);
  const files = await filesOf(repoPath, ref);
  const tracked = new Set(files.filter((f) => !f.untracked).map((f) => f.path));
  const st = await runGit(repoPath, ['status', '--porcelain=v1', '-z', '--untracked-files=no'], { check: false });
  const dirty: string[] = [];
  const parts = st.stdout.split('\0').filter(Boolean);
  for (let i = 0; i < parts.length; i++) {
    const rec = parts[i]!;
    dirty.push(rec.slice(3));
    if (rec[0] === 'R' || rec[0] === 'C') i++; // renomeado: o caminho antigo vem no item seguinte
  }
  const localChanges = dirty.filter((p) => tracked.has(p));
  const untrackedOverwrite = files.filter((f) => f.untracked && existsSync(join(repoPath, f.path))).map((f) => f.path);
  const base = (await runGit(repoPath, ['rev-parse', `${ref}^1`])).stdout.trim();
  const head = (await runGit(repoPath, ['rev-parse', '-q', '--verify', 'HEAD'], { check: false })).stdout.trim();
  const baseMoved = base !== head;
  let conflicts: string[] = [];
  if (baseMoved && head && tracked.size) {
    const r = await runGit(repoPath, ['merge-tree', '--write-tree', '-z', `--merge-base=${base}`, head, ref], { check: false });
    if (r.code === 1) conflicts = previewFiles(parseMergeTree(r.stdout)).map((f) => f.path).filter((p) => tracked.has(p));
  }
  return { files, localChanges, untrackedOverwrite, conflicts, blocked: localChanges.length > 0 || untrackedOverwrite.length > 0, baseMoved };
}

/** `git stash branch`: cria a branch no commit em que o stash foi feito, aplica o stash ali e o apaga se der certo. */
export async function stashToBranch(repoPath: string, ref: string, branch: string): Promise<void> {
  assertRef(ref);
  const ok = await runGit(repoPath, ['check-ref-format', '--branch', branch], { check: false });
  if (ok.code !== 0 || branch.startsWith('-')) throw new Error(tm('stash.badBranch', { name: branch }));
  await runGit(repoPath, ['stash', 'branch', branch, ref]);
}

/** Commit com a cara de um stash: "WIP on x: …"/"On x: …", 2 ou 3 pais e o segundo pai "index on x: …". */
async function stashShaped(repoPath: string, hashes: string[]): Promise<Map<string, { parents: string[]; date: number; subject: string }>> {
  const out = new Map<string, { parents: string[]; date: number; subject: string }>();
  for (let i = 0; i < hashes.length; i += 100) {
    const chunk = hashes.slice(i, i + 100);
    const r = await runGit(repoPath, ['show', '-s', '--no-walk=unsorted', `--format=%H${'%x1f'}%P${'%x1f'}%ct${'%x1f'}%s${'%x1e'}`, ...chunk], { check: false });
    for (const rec of r.stdout.split(RS).map((x) => x.trim()).filter(Boolean)) {
      const [hash = '', parents = '', at = '0', subject = ''] = rec.split(FS);
      const ps = parents.split(' ').filter(Boolean);
      if ((ps.length === 2 || ps.length === 3) && /^(WIP on|On) [^:]{1,255}: /.test(subject)) out.set(hash, { parents: ps, date: Number(at), subject });
    }
  }
  // o segundo pai é o commit do índice: "index on <branch>: …"
  const seconds = [...out.values()].map((v) => v.parents[1]!);
  const idx = new Set<string>();
  for (let i = 0; i < seconds.length; i += 100) {
    const r = await runGit(repoPath, ['show', '-s', '--no-walk=unsorted', `--format=%H${'%x1f'}%s`, ...seconds.slice(i, i + 100)], { check: false });
    for (const line of r.stdout.split('\n')) {
      const [h = '', subj = ''] = line.split(FS);
      if (subj.startsWith('index on ')) idx.add(h.trim());
    }
  }
  for (const [h, v] of out) if (!idx.has(v.parents[1]!)) out.delete(h);
  return out;
}

/**
 * Os stashes apagados que o Git ainda guarda: commits soltos (`git fsck --unreachable --no-reflogs`) com a cara de um stash, fora os que estão na lista.
 * Só vale até o `git gc` coletar esses objetos.
 */
export async function findDroppedStashes(repoPath: string): Promise<DroppedStashes> {
  const r = await runGit(repoPath, ['fsck', '--unreachable', '--no-reflogs', '--no-progress'], { check: false });
  const loose = r.stdout
    .split('\n')
    .filter((l) => l.startsWith('unreachable commit '))
    .map((l) => l.slice('unreachable commit '.length).trim())
    .filter((h) => STASH_SHA.test(h));
  const current = new Set((await listStashes(repoPath)).map((e) => e.hash));
  // os apagados pelo app vêm primeiro: estão guardados numa referência (o fsck não os vê como soltos)
  const entries: DroppedStash[] = [];
  const kept = await droppedForUndo(repoPath);
  for (const d of kept) {
    if (current.has(d.hash)) continue;
    const date = Number((await runGit(repoPath, ['log', '-1', '--format=%ct', d.hash], { check: false })).stdout.trim()) || d.at;
    const p = parseStashSubject(d.gs);
    entries.push({ hash: d.hash, date, branch: p.branch, message: p.message, files: await filesOf(repoPath, d.hash), kept: true });
  }
  const keptSet = new Set(kept.map((d) => d.hash));
  const shaped = await stashShaped(repoPath, loose.filter((h) => !current.has(h) && !keptSet.has(h)));
  for (const [hash, v] of [...shaped.entries()].sort((a, b) => b[1].date - a[1].date).slice(0, 50)) {
    const p = parseStashSubject(v.subject);
    entries.push({ hash, date: v.date, branch: p.branch, message: p.message, files: await filesOf(repoPath, hash) });
  }
  return { entries, scanned: loose.length };
}

/** Devolve um stash apagado à lista (`git stash store`). Só aceita um commit com a cara de um stash. */
export async function recoverStash(repoPath: string, hash: string): Promise<StashEntry> {
  if (!STASH_SHA.test(hash)) throw new Error(tm('stash.notStash'));
  const kept = (await droppedForUndo(repoPath)).find((d) => d.hash === hash);
  if (kept) {
    await undoStashDrop(repoPath, kept.ref); // guardado pelo app: volta com a mensagem de antes
    const [top] = await listStashes(repoPath);
    if (top) return top;
  }
  const shaped = await stashShaped(repoPath, [hash]);
  const v = shaped.get(hash);
  if (!v) throw new Error(tm('stash.notStash'));
  const p = parseStashSubject(v.subject);
  await runGit(repoPath, ['stash', 'store', '-m', tm('stash.recoveredAs', { message: p.message || v.subject }), hash]);
  const [top] = await listStashes(repoPath);
  if (!top) throw new Error(tm('stash.notStash'));
  return top;
}

/** Renomeia: recria a entrada com a nova mensagem (git não tem "stash rename"). A posição passa a ser a do topo. */
export async function renameStash(repoPath: string, ref: string, message: string): Promise<void> {
  assertRef(ref);
  const msg = message.trim();
  if (!msg) throw new Error('Informe um nome.');
  const hash = (await runGit(repoPath, ['rev-parse', ref])).stdout.trim();
  await runGit(repoPath, ['stash', 'drop', ref]);
  await runGit(repoPath, ['stash', 'store', '-m', msg, hash]);
}

function assertRef(ref: string): void {
  if (!/^stash@\{\d+\}$/.test(ref)) throw new Error(tm(`Referência de stash inválida: ${ref}`, `Invalid stash reference: ${ref}`));
}
