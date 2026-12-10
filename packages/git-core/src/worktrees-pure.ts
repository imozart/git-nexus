// Parte pura dos worktrees (issue #302): ler o `git worktree list --porcelain`, sugerir a pasta de um worktree novo e reconhecer o provedor
// para buscar um PR/MR. Sem Node: o renderer usa a sugestão de caminho.

/** Uma entrada do `git worktree list --porcelain`, como o Git escreveu (caminho ainda no formato do Git). */
export interface WorktreeEntry {
  path: string;
  head: string;
  /** Nome curto da branch; `null` com HEAD destacado (ou num repositório sem pasta de trabalho). */
  branch: string | null;
  bare: boolean;
  detached: boolean;
  /** Motivo do bloqueio ('' sem motivo); `null` se não está bloqueado. */
  locked: string | null;
  /** Por que o Git o podaria; `null` se não. */
  prunable: string | null;
}

/** Tira as aspas e os escapes que o Git põe num motivo com caracteres incomuns (`locked "a\tb"`). */
function unquote(s: string): string {
  if (!(s.length >= 2 && s.startsWith('"') && s.endsWith('"'))) return s;
  const map: Record<string, string> = { n: '\n', t: '\t', '"': '"', '\\': '\\' };
  return s.slice(1, -1).replace(/\\(.)/g, (_m, c: string) => map[c] ?? c);
}

/** Lê a saída de `git worktree list --porcelain` (blocos separados por linha em branco; o primeiro é a pasta principal). */
export function parseWorktreePorcelain(text: string): WorktreeEntry[] {
  const out: WorktreeEntry[] = [];
  let cur: WorktreeEntry | null = null;
  for (const raw of text.replace(/\r/g, '').split('\n')) {
    const line = raw;
    if (!line) {
      cur = null;
      continue;
    }
    const sp = line.indexOf(' ');
    const key = sp < 0 ? line : line.slice(0, sp);
    const val = sp < 0 ? '' : line.slice(sp + 1);
    if (key === 'worktree') {
      cur = { path: val, head: '', branch: null, bare: false, detached: false, locked: null, prunable: null };
      out.push(cur);
      continue;
    }
    if (!cur) continue;
    if (key === 'HEAD') cur.head = val;
    else if (key === 'branch') cur.branch = val.startsWith('refs/heads/') ? val.slice('refs/heads/'.length) : val;
    else if (key === 'bare') cur.bare = true;
    else if (key === 'detached') cur.detached = true;
    else if (key === 'locked') cur.locked = unquote(val);
    else if (key === 'prunable') cur.prunable = unquote(val);
  }
  return out;
}

/** Um nome que serve de pasta em qualquer sistema: barras, espaços e caracteres proibidos no Windows viram hífen. */
export function worktreeFolderName(name: string): string {
  const s = name.trim().replace(/[\\/:*?"<>|\s]+/g, '-').replace(/-{2,}/g, '-');
  // pontas sem hífen nem ponto (um laço, não `[-.]+$`: essa regex fica quadrática numa sequência longa que não chega ao fim)
  let a = 0;
  let b = s.length;
  while (a < b && (s[a] === '-' || s[a] === '.')) a++;
  while (b > a && (s[b - 1] === '-' || s[b - 1] === '.')) b--;
  return s.slice(a, b) || 'worktree';
}

/** Tira as barras (`/` e `\\`) do fim, num laço: sem expressão regular, que com muitas barras seguidas levaria tempo quadrático. */
export function trimTrailingSeparators(p: string): string {
  let end = p.length;
  while (end > 0 && (p[end - 1] === '/' || p[end - 1] === '\\')) end--;
  return p.slice(0, end);
}

/**
 * A pasta sugerida para um worktree novo: AO LADO da pasta principal (`../<repo>-<branch>`), ou dentro de `base` quando a pessoa escolheu uma
 * pasta-base nas Configurações. Mantém o separador do caminho de origem (`\` no Windows e no WSL visto do Windows, `/` no resto).
 */
export function suggestWorktreePath(mainPath: string, name: string, base?: string | null): string {
  const sep = mainPath.includes('\\') ? '\\' : '/';
  const trimmed = trimTrailingSeparators(mainPath);
  const at = Math.max(trimmed.lastIndexOf('\\'), trimmed.lastIndexOf('/'));
  const repoName = at >= 0 ? trimmed.slice(at + 1) : trimmed;
  const parent = base?.trim() ? trimTrailingSeparators(base.trim()) : at >= 0 ? trimmed.slice(0, at) : '.';
  const baseSep = parent.includes('\\') ? '\\' : parent.includes('/') ? '/' : sep;
  return `${parent}${baseSep}${worktreeFolderName(`${repoName}-${name}`)}`;
}

/** Como o provedor do remoto publica a ref de um PR/MR: GitHub (`pull/N/head`) ou GitLab (`merge-requests/N/head`). `null`: não reconhecido. */
export function prRefKind(remoteUrl: string): 'github' | 'gitlab' | null {
  const host = (/^[a-z+]+:\/\/(?:[^@/]*@)?([^/:]+)/i.exec(remoteUrl)?.[1] ?? /^[^@/]+@([^:/]+):/.exec(remoteUrl)?.[1] ?? '').toLowerCase();
  if (!host) return null;
  if (host === 'github.com' || host.endsWith('.github.com') || host.startsWith('github.')) return 'github';
  if (host === 'gitlab.com' || host.startsWith('gitlab.') || host.includes('.gitlab.')) return 'gitlab';
  return null;
}

/** O refspec que busca o PR/MR `n` para a branch local `branch`. */
export function prRefspec(kind: 'github' | 'gitlab', n: number, branch: string): string {
  return `${kind === 'github' ? `pull/${n}/head` : `merge-requests/${n}/head`}:refs/heads/${branch}`;
}
