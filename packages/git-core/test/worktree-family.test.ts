import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { commonGitDir, repoFamilies } from '../src/index.js';

// Git de verdade: worktrees do mesmo repositório, e o que NÃO é da família.
let base: string;
const git = (cwd: string, ...a: string[]): string => execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@t', '-c', 'protocol.file.allow=always', ...a], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
function repo(name: string): string {
  const p = join(base, name);
  mkdirSync(p, { recursive: true });
  git(p, 'init', '-q', '-b', 'main');
  git(p, 'commit', '-q', '--allow-empty', '-m', 'init');
  return p;
}
/** O Windows não deixa regravar o `.git` de um worktree (é um arquivo oculto): apaga e cria de novo. */
function setGitFile(wt: string, text: string): void {
  rmSync(join(wt, '.git'), { force: true });
  writeFileSync(join(wt, '.git'), text);
}
const families = async (...paths: string[]): Promise<string> => {
  const f = await repoFamilies(paths.map((path, i) => ({ id: String(i), path })));
  const keys = [...new Set(Object.values(f).map((x) => x.key))];
  return paths.map((_, i) => (f[i] ? `${keys.indexOf(f[i]!.key)}${f[i]!.main ? '*' : ''}` : '-')).join(' ');
};

beforeAll(() => {
  base = realpathSync.native(mkdtempSync(join(tmpdir(), 'gitnexus-wtf-')));
  const tour = repo('tour app');
  git(tour, 'worktree', 'add', '-q', '-b', 'fix', join(base, 'tour ação'));
  git(tour, 'worktree', 'add', '-q', '--detach', join(base, 'tour-pr'));
  repo('outro');
  git(base, 'clone', '-q', tour, join(base, 'clone'));
  const sup = repo('com-sub');
  git(sup, 'submodule', 'add', '-q', join(base, 'outro'), 'sub');
  git(base, 'clone', '-q', '--bare', tour, join(base, 'nu.git'));
  git(join(base, 'nu.git'), 'worktree', 'add', '-q', '-b', 'b1', join(base, 'nu-1'));
  git(join(base, 'nu.git'), 'worktree', 'add', '-q', '-b', 'b2', join(base, 'nu-2'));
}, 60_000);
afterAll(() => rmSync(base, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));
const at = (n: string): string => join(base, n);

describe('famílias de worktrees', () => {
  it('a pasta principal e os worktrees são uma família, mesmo com espaço e acento', async () => expect(await families(at('tour app'), at('outro'), at('tour ação'), at('tour-pr'))).toBe('0* - 0 0'));
  it('sem a pasta principal no catálogo, os worktrees ainda se juntam', async () => expect(await families(at('tour ação'), at('tour-pr'))).toBe('0 0'));
  it('um sozinho não é família', async () => expect(await families(at('tour ação'), at('outro'))).toBe('- -'));
  it('um clone é outro repositório, e um submódulo também', async () => expect(await families(at('tour app'), at('clone'), at('com-sub'), join(at('com-sub'), 'sub'), at('outro'))).toBe('- - - - -'));
  it('worktrees de um repositório nu', async () => expect(await families(at('nu-1'), at('nu-2'))).toBe('0 0'));
  it('duas famílias não se misturam', async () => expect(await families(at('tour app'), at('nu-1'), at('tour-pr'), at('nu-2'))).toBe('0* 1 0 1'));
  it('worktree com caminhos relativos', async () => {
    const wt = join(base, 'tour-rel');
    git(at('tour app'), 'worktree', 'add', '-q', '-b', 'rel', wt);
    setGitFile(wt, 'gitdir: ../tour app/.git/worktrees/tour-rel\n');
    expect(await families(at('tour app'), wt)).toBe('0* 0');
  });
  it('pasta sumida, pasta comum e .git estragado ficam de fora, sem erro', async () => {
    mkdirSync(at('pasta'));
    mkdirSync(at('ruim'));
    writeFileSync(join(at('ruim'), '.git'), 'lixo');
    expect(await Promise.all([at('sumiu'), at('pasta'), at('ruim')].map(commonGitDir))).toEqual([null, null, null]);
  });
  it('com a pasta principal movida, o worktree não quebra a lista', async () => {
    const p = repo('some');
    git(p, 'worktree', 'add', '-q', '-b', 'x', at('some-wt'));
    setGitFile(at('some-wt'), 'gitdir: ../lugar-antigo/.git/worktrees/some-wt\n');
    expect(await families(p, at('some-wt'))).toBe('- -');
  });
});
