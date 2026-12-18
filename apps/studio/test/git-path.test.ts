import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { detectGit, type Exec } from '../src/entrypoints/git-detect';
import { checkGitPath, readGitPath, writeGitPath } from '../src/entrypoints/git-path';

const root = mkdtempSync(join(tmpdir(), 'gn-gitpath-'));
afterAll(() => rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
const file = join(root, 'git-path.json');
const exe = join(root, 'meu-git.exe');
const says = (output: string, code = 0): Exec => async () => ({ output, code });

describe('executável do Git escolhido pela pessoa', () => {
  it('guarda, lê e esquece; arquivo estragado ou caminho relativo não vale', () => {
    expect(readGitPath(file)).toBeUndefined();
    writeGitPath(file, exe);
    expect(readGitPath(file)).toBe(exe);
    writeGitPath(file, undefined);
    expect(existsSync(file)).toBe(false);
    for (const bad of ['x', 'null', '{"path":5}', '{"path":"git"}', '{"path":"../git"}']) {
      writeFileSync(file, bad);
      expect(readGitPath(file)).toBeUndefined();
    }
  });

  it('só aceita um Git que responde e não é antigo demais; nunca .cmd, .bat ou caminho relativo', async () => {
    expect(await checkGitPath(exe, says('git version 2.50.0'), '2.30.0')).toEqual({ ok: true, version: '2.50.0' });
    expect(await checkGitPath(exe, says('git version 2.10.0'), '2.30.0')).toEqual({ ok: false, reason: 'tooOld', version: '2.10.0' });
    expect(await checkGitPath(exe, says('outro programa'), null)).toEqual({ ok: false, reason: 'notGit' });
    expect(await checkGitPath(exe, says('git version 2.50.0', -1), null)).toEqual({ ok: false, reason: 'notGit' });
    let ran = 0;
    const spy: Exec = async () => (ran++, { output: 'git version 2.50.0', code: 0 });
    for (const bad of ['git', join(root, 'git.cmd'), join(root, 'git.BAT')]) expect(await checkGitPath(bad, spy, null)).toEqual({ ok: false, reason: 'notGit' });
    expect(ran).toBe(0);
  });

  it('a detecção tenta o escolhido antes; se ele sumiu, cai no detectado', async () => {
    const base = { platform: 'linux', env: {}, dataDir: root, exec: says('git version 2.50.0'), min: null } as const;
    expect((await detectGit({ ...base, custom: exe, exists: () => true })).path).toBe(exe);
    expect((await detectGit({ ...base, custom: exe, exists: (p) => p !== exe })).path).not.toBe(exe);
  });
});
