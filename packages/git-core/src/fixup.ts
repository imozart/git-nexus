// Commits "fixup!" e autosquash guiado (issue #300).
// - Candidatos: os commits da branch ainda não publicados (ou todos, se pedido), com os arquivos do stage que cada um mudou.
// - Sugestão: o `git blame` das linhas que o stage altera (e das vizinhas de cada inserção) aponta o commit que as escreveu; só sugere quando um
//   candidato responde por pelo menos 60% dessas linhas.
// - Commit: a mensagem `fixup! <assunto do alvo>` (ou `squash!`/`amend!`) passa pelo `commit()` de sempre, com os hooks do repositório.
// - Juntar: quem reordena e junta é o próprio `git rebase -i --autosquash` (o todo do Git, sem edição), com backup como no rebase interativo.
import { operationInProgress } from './operations.js';
import { getRebaseState } from './rebase.js';
import { commit, type CommitOutput } from './commit.js';
import { buildFixupMessage, parseFixupSubject, planAutosquash, type AutosquashCommit } from './fixup-pure.js';
import { runGit } from './runner.js';
import { tm } from './messages.js';
import type { AutosquashPlan, FixupCandidate, FixupCandidates, FixupRequest, FixupSuggestion, RebaseResult } from './types/ipc.js';

const HASH = /^[0-9a-f]{7,64}$/i;
const FS = '\x1f';
const RS = '\x1e';
/** Fração mínima das linhas atribuídas ao commit para sugerir. */
export const SUGGEST_MIN_SHARE = 0.6;
const MAX_BLAME_LINES = 400;
const MAX_CANDIDATES = 100;
const MAX_ALL = 200;
const WINDOW = 500;

/** Os commits do HEAD que nenhuma branch remota alcança. Sem remoto nenhum, todos são "não publicados". */
async function unpublishedSet(repoPath: string): Promise<Set<string>> {
  const r = await runGit(repoPath, ['rev-list', '-n', '2000', 'HEAD', '--not', '--remotes'], { check: false });
  return new Set(r.code === 0 ? r.stdout.split('\n').filter(Boolean) : []);
}

/** Git ≥ 2.32 (`--fixup=amend:`, `amend!` no autosquash). */
async function amendSupported(repoPath: string): Promise<boolean> {
  const r = await runGit(repoPath, ['--version'], { check: false });
  const m = /(\d{1,4})\.(\d{1,4})/.exec(r.stdout);
  return !!m && (Number(m[1]) > 2 || (Number(m[1]) === 2 && Number(m[2]) >= 32));
}

async function stagedFiles(repoPath: string): Promise<{ all: string[]; existing: string[] }> {
  const r = await runGit(repoPath, ['diff', '--cached', '--name-status', '--no-renames', '-z'], { check: false });
  const parts = r.stdout.split('\0').filter(Boolean);
  const all: string[] = [];
  const existing: string[] = [];
  for (let i = 0; i + 1 < parts.length; i += 2) {
    all.push(parts[i + 1]!);
    if (parts[i] !== 'A') existing.push(parts[i + 1]!); // arquivo novo não tem autoria a perguntar
  }
  return { all, existing };
}

/** Faixas de linhas do HEAD que o stage altera, por arquivo (`-U0`). Inserção pura conta as duas linhas vizinhas. */
export function stagedLineRanges(diff: string): Map<string, Array<[number, number]>> {
  const out = new Map<string, Array<[number, number]>>();
  let file: string | null = null;
  for (const line of diff.split('\n')) {
    if (line.startsWith('--- ')) {
      file = line.startsWith('--- a/') ? line.slice(6) : null;
      continue;
    }
    if (!file || !line.startsWith('@@ -')) continue;
    const m = /^@@ -(\d{1,9})(?:,(\d{1,9}))? \+/.exec(line);
    if (!m) continue;
    const start = Number(m[1]);
    const count = m[2] === undefined ? 1 : Number(m[2]);
    const range: [number, number] = count === 0 ? [Math.max(1, start), start + 1] : [start, start + count - 1];
    out.set(file, [...(out.get(file) ?? []), range]);
  }
  return out;
}

/** Quantas linhas de cada commit o `git blame` (no HEAD) atribui às faixas. */
async function blameShares(repoPath: string, files: string[]): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  if (!files.length) return counts;
  const diff = await runGit(repoPath, ['diff', '--cached', '-U0', '--no-color', '--no-ext-diff', '--no-renames', '--', ...files], { check: false });
  let budget = MAX_BLAME_LINES;
  for (const [file, ranges] of stagedLineRanges(diff.stdout)) {
    for (const [a, b0] of ranges) {
      if (budget <= 0) return counts;
      const b = Math.min(b0, a + budget - 1);
      const r = await runGit(repoPath, ['blame', '--line-porcelain', '-L', `${a},${b}`, 'HEAD', '--', file], { check: false });
      if (r.code !== 0) {
        // a vizinha de baixo de uma inserção no fim do arquivo não existe: tenta só a linha de cima
        if (b > a) {
          const r2 = await runGit(repoPath, ['blame', '--line-porcelain', '-L', `${a},${a}`, 'HEAD', '--', file], { check: false });
          if (r2.code === 0) countBlame(r2.stdout, counts);
        }
        continue;
      }
      budget -= countBlame(r.stdout, counts);
    }
  }
  return counts;
}

function countBlame(porcelain: string, counts: Map<string, number>): number {
  let n = 0;
  for (const line of porcelain.split('\n')) {
    const sp = line.indexOf(' ');
    if (sp !== 40 && sp !== 64) continue;
    const sha = line.slice(0, sp);
    if (!HASH.test(sha) || !/^\d/.test(line.slice(sp + 1))) continue;
    counts.set(sha, (counts.get(sha) ?? 0) + 1);
    n++;
  }
  return n;
}

/** Os arquivos (do stage) que cada commit mudou, num `git log` só. */
async function touchedBy(repoPath: string, hashes: Set<string>, files: string[]): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>();
  if (!files.length || !hashes.size) return out;
  const r = await runGit(repoPath, ['-c', 'core.quotePath=false', 'log', `-n${MAX_ALL + 50}`, '--no-renames', '--format=%x1e%H', '--name-only', 'HEAD', '--', ...files.slice(0, 200)], { check: false });
  for (const rec of r.stdout.split(RS)) {
    const [head, ...rest] = rec.split('\n');
    const hash = head?.trim();
    if (!hash || !hashes.has(hash)) continue;
    out.set(hash, rest.map((x) => x.trim()).filter(Boolean));
  }
  return out;
}

/**
 * Os commits que podem receber o fixup e a sugestão. Por padrão só os não publicados (`all` inclui os publicados, que exigem push --force).
 * Merges ficam de fora: o autosquash só funciona em histórico linear.
 */
export async function getFixupCandidates(repoPath: string, all = false): Promise<FixupCandidates> {
  const [unpub, staged, amend] = await Promise.all([unpublishedSet(repoPath), stagedFiles(repoPath), amendSupported(repoPath)]);
  const args = ['log', '--no-merges', `-n${all ? MAX_ALL : MAX_CANDIDATES}`, `--format=%H${'%x1f'}%h${'%x1f'}%s${'%x1f'}%ct${'%x1e'}`, 'HEAD'];
  if (!all) args.push('--not', '--remotes');
  const r = await runGit(repoPath, args, { check: false });
  const rows = r.code === 0 ? r.stdout.split(RS).map((x) => x.trim()).filter(Boolean) : [];
  const base = rows.map((rec) => {
    const [hash = '', shortHash = '', subject = '', at = '0'] = rec.split(FS);
    return { hash, shortHash, subject, date: Number(at), published: !unpub.has(hash) };
  });
  const touched = await touchedBy(repoPath, new Set(base.map((c) => c.hash)), staged.all);
  // um fixup! ainda não juntado não é alvo (o Git o mandaria para o alvo dele): sai da lista, e as linhas que ele escreveu contam para o alvo
  const owner = new Map<string, string>();
  for (const it of planAutosquash([...base].reverse()).items) for (const f of it.folded) owner.set(f.hash, it.hash);
  const candidates: FixupCandidate[] = base.filter((c) => !parseFixupSubject(c.subject)).map((c) => ({ ...c, touched: touched.get(c.hash) ?? [] }));

  let suggestion: FixupSuggestion | null = null;
  const raw = await blameShares(repoPath, staged.existing);
  const shares = new Map<string, number>();
  for (const [h, n] of raw) shares.set(owner.get(h) ?? h, (shares.get(owner.get(h) ?? h) ?? 0) + n);
  const total = [...shares.values()].reduce((a, b) => a + b, 0);
  if (total > 0) {
    const [topHash, topCount] = [...shares.entries()].sort((a, b) => b[1] - a[1])[0]!;
    const hit = candidates.find((c) => c.hash === topHash);
    if (hit && topCount / total >= SUGGEST_MIN_SHARE) suggestion = { hash: hit.hash, files: hit.touched, share: topCount / total };
  }
  return { candidates, suggestion, staged: staged.all, all, amendSupported: amend };
}

/** Cria o commit `fixup!`/`squash!`/`amend!` para o alvo. Os hooks do repositório rodam (nada de `--no-verify`). */
export async function commitFixup(repoPath: string, req: FixupRequest): Promise<CommitOutput> {
  if (!HASH.test(req.target)) throw new Error(tm('fixup.badTarget'));
  if (req.kind !== 'fixup' && req.kind !== 'squash' && req.kind !== 'amend') throw new Error(tm('fixup.badKind'));
  const target = (await runGit(repoPath, ['rev-parse', '--verify', '-q', `${req.target}^{commit}`], { check: false })).stdout.trim();
  if (!target) throw new Error(tm('fixup.badTarget'));
  const anc = await runGit(repoPath, ['merge-base', '--is-ancestor', target, 'HEAD'], { check: false });
  if (anc.code !== 0) throw new Error(tm('fixup.notInBranch'));
  if (req.kind === 'amend') {
    if (!(await amendSupported(repoPath))) throw new Error(tm('fixup.amendOld'));
    if (!req.message?.trim()) throw new Error(tm('fixup.amendNeedsMessage'));
  }
  const subject = (await runGit(repoPath, ['log', '-1', '--format=%s', target])).stdout.trim();
  const message = buildFixupMessage(req.kind, subject, req.message);
  const staged = (await stagedFiles(repoPath)).all.length > 0;
  if (!staged && req.kind !== 'amend') throw new Error(tm('fixup.nothingStaged'));
  // `amend!` sem nada no stage só troca a mensagem (como o `--fixup=reword:` do Git): commit vazio
  return commit(repoPath, message, { sign: req.sign, allowEmpty: req.kind === 'amend' && !staged });
}

function blockedMessage(b: NonNullable<AutosquashPlan['blocked']>): string {
  switch (b) {
    case 'dirty':
      return tm('fixup.blocked.dirty');
    case 'busy':
      return tm('fixup.blocked.busy');
    case 'merges':
      return tm('fixup.blocked.merges');
    case 'detached':
      return tm('fixup.blocked.detached');
  }
}

/** Os últimos commits do HEAD (do mais antigo para o mais novo), com o corpo da mensagem. */
async function recentCommits(repoPath: string): Promise<Array<AutosquashCommit & { parents: string[] }>> {
  const r = await runGit(repoPath, ['log', `-n${WINDOW}`, '--reverse', `--format=%H${'%x1f'}%P${'%x1f'}%s${'%x1f'}%b${'%x1e'}`, 'HEAD'], { check: false });
  if (r.code !== 0) return [];
  return r.stdout
    .split(RS)
    .map((x) => x.replace(/^\n+/, ''))
    .filter((x) => x.includes(FS))
    .map((rec) => {
      const [hash = '', parents = '', subject = '', body = ''] = rec.split(FS);
      return { hash, parents: parents.split(' ').filter(Boolean), subject, body };
    });
}

/** O que o "Juntar agora" vai fazer: os fixups pendentes (não publicados), o trecho que o rebase reescreve e a prévia por commit. */
export async function getAutosquashPlan(repoPath: string): Promise<AutosquashPlan> {
  const empty: AutosquashPlan = { pending: 0, base: null, items: [], orphans: [], published: false, blocked: null };
  const [commits, unpub] = await Promise.all([recentCommits(repoPath), unpublishedSet(repoPath)]);
  const pendingIdx = commits.map((c, i) => (unpub.has(c.hash) && parseFixupSubject(c.subject) ? i : -1)).filter((i) => i >= 0);
  if (!pendingIdx.length) return empty;
  // o alvo de cada pendente, pela mesma regra do Git: o trecho começa no alvo mais antigo
  const whole = planAutosquash(commits);
  const rootOf = new Map<string, number>();
  whole.items.forEach((it) => {
    const at = commits.findIndex((c) => c.hash === it.hash);
    for (const f of it.folded) rootOf.set(f.hash, at);
  });
  const starts = pendingIdx.map((i) => rootOf.get(commits[i]!.hash)).filter((x): x is number => x !== undefined);
  if (!starts.length) {
    return { ...empty, pending: pendingIdx.length, orphans: pendingIdx.map((i) => ({ hash: commits[i]!.hash, subject: commits[i]!.subject })) };
  }
  const from = Math.min(...starts);
  const range = commits.slice(from);
  const first = commits[from]!;
  const base = first.parents[0] ?? null;
  const plan = planAutosquash(range);
  let blocked: AutosquashPlan['blocked'] = null;
  if (range.some((c) => c.parents.length > 1)) blocked = 'merges';
  else if (await operationInProgress(repoPath)) blocked = 'busy';
  else if (!(await runGit(repoPath, ['branch', '--show-current'], { check: false })).stdout.trim()) blocked = 'detached';
  else if ((await runGit(repoPath, ['status', '--porcelain', '--untracked-files=no'], { check: false })).stdout.trim()) blocked = 'dirty';
  return {
    pending: pendingIdx.length,
    base,
    items: plan.items,
    orphans: plan.orphans.map((o) => ({ hash: o.hash, subject: o.subject })),
    published: range.some((c) => !unpub.has(c.hash)),
    blocked,
  };
}

/**
 * Junta os fixups com o `git rebase -i --autosquash` do próprio Git (o todo que ele monta, sem edição). Guarda um backup em
 * `refs/gitnexus/rebase-backup/...` antes. Trecho com commit publicado exige `confirmPublished`. Conflito: o rebase fica parado, como no rebase interativo.
 */
export async function runAutosquash(repoPath: string, confirmPublished = false): Promise<RebaseResult> {
  const plan = await getAutosquashPlan(repoPath);
  if (!plan.pending || !plan.items.some((i) => i.folded.length)) throw new Error(tm('fixup.nothingToSquash'));
  if (plan.blocked) throw new Error(blockedMessage(plan.blocked));
  if (plan.published && !confirmPublished) throw new Error(tm('fixup.publishedConfirm'));
  const branch = (await runGit(repoPath, ['branch', '--show-current'])).stdout.trim();
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backup = `refs/gitnexus/rebase-backup/${branch}/${stamp}`;
  await runGit(repoPath, ['update-ref', backup, 'HEAD']);
  const r = await runGit(repoPath, ['-c', 'core.editor=true', 'rebase', '-i', '--autosquash', plan.base ?? '--root'], {
    check: false,
    env: { GIT_SEQUENCE_EDITOR: 'true', GIT_EDITOR: 'true' },
  });
  const after = await getRebaseState(repoPath);
  if (r.code === 0 && !after.inProgress) return { status: 'done', message: tm('fixup.done', { n: plan.pending }), backup, state: after };
  if (after.inProgress) return { status: 'stopped', message: tm('fixup.stopped', { step: after.step, total: after.total }), backup, state: after };
  throw new Error((r.stderr || r.stdout).trim().split('\n').slice(-3).join('\n') || tm('fixup.failed'));
}
