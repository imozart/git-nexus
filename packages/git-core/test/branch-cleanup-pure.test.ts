import { describe, expect, it } from 'vitest';
import { DEFAULT_PROTECTED, blockOf, candidate, cleanupReport, groupCleanupReport, isRateLimited, isValidPattern, matchesPattern, parseCleanupRecord, parseGroupCleanupRecord, remoteHost, restoreCommand } from '../src/index.js';

describe('limpeza em grupo (#309): o servidor, o limite de pedidos e o relatório único', () => {
  it.each([
    ['https://github.com/dono/api.git', 'github.com'],
    ['https://token@GitLab.Empresa.com:8443/g/api', 'gitlab.empresa.com'],
    ['ssh://git@git.exemplo.com:2222/time/api.git', 'git.exemplo.com'],
    ['git@github.com:dono/api.git', 'github.com'],
    ['C:\\repos\\remoto.git', 'c:\\repos\\remoto.git'],
    ['/srv/git/api.git', '/srv/git/api.git'],
  ])('%s fica no servidor %s', (url, host) => expect(remoteHost(url)).toBe(host));
  it('o servidor pediu para esperar', () => {
    expect(['API rate limit exceeded', 'The requested URL returned error: 429', 'Too Many Requests', 'secondary rate limit'].every(isRateLimited)).toBe(true);
    expect(['protected branch', 'pre-receive hook declined', 'error 4290 no disco'].some(isRateLimited)).toBe(false);
  });
  it('o relatório único tem uma seção por repositório, com a pasta e os comandos', () => {
    const sha = 'd'.repeat(40);
    const md = groupCleanupReport(
      [
        { name: 'api', path: 'C:/r/api', base: 'origin/main', targets: [{ kind: 'local', name: 'feat/a', sha, reason: 'merged' }] },
        { name: 'loja', path: 'C:/r/loja', base: 'origin/main', targets: [{ kind: 'remote', name: 'feat/b', remote: 'origin', sha, reason: 'equivalent' }] },
      ],
      { group: 'Backend', at: new Date('2026-12-04T10:00:00Z') },
    );
    expect(md).toContain('# Limpeza de branches do grupo Backend: como restaurar');
    expect(md).toContain('Repositórios: 2. Branches: 2.');
    expect(md).toMatch(/## api\n\n- Pasta: `C:\/r\/api`/);
    expect(md).toContain(`\`git push origin ${sha}:refs/heads/feat/b\``);
  });
  it('o registro do grupo: lê o que serve e recusa o torto', () => {
    const ok = { id: 'x1', at: 'a', group: 'Backend', report: 'r.md', repos: [{ repoId: '1', name: 'api', path: 'C:/r/api', record: 'x1' }, { repoId: '2', name: 'x', path: 'p', record: '../fora' }] };
    expect(parseGroupCleanupRecord(ok)?.repos.map((r) => r.name)).toEqual(['api']);
    expect([parseGroupCleanupRecord(null), parseGroupCleanupRecord({ ...ok, id: '../x' }), parseGroupCleanupRecord({ ...ok, repos: [] })]).toEqual([null, null, null]);
  });
});

describe('o registro de uma limpeza (para desfazer)', () => {
  const sha = 'c'.repeat(40);
  const ok = { id: '2026-12-04T10-00-00-000Z', at: '2026-12-04T10:00:00.000Z', base: 'origin/main', report: 'r.md', deleted: [{ kind: 'local', name: 'feat/a', sha, reason: 'merged' }, { kind: 'remote', name: 'feat/a', remote: 'origin', sha, reason: 'merged' }], undone: { local: '2026-12-04T11:00:00.000Z', outro: 1 } };
  it('lê o que foi gravado (e ignora campo estranho)', () => {
    expect(parseCleanupRecord(JSON.parse(JSON.stringify(ok)))).toEqual({ ...ok, undone: { local: '2026-12-04T11:00:00.000Z' } });
  });
  it.each([
    [null],
    [{ ...ok, id: '../fora' }],
    [{ ...ok, deleted: [] }],
    [{ ...ok, deleted: [{ kind: 'local', name: 'x', sha: 'HEAD', reason: 'merged' }] }],
    [{ ...ok, deleted: [{ kind: 'remote', name: 'x', sha, reason: 'merged' }] }],
    [{ ...ok, at: 1 }],
  ])('arquivo torto não vira registro: %j', (raw) => expect(parseCleanupRecord(raw)).toBeNull());
});

// Limpar branches (#297): as regras, sem Git.
describe('padrões de proteção', () => {
  it.each([
    ['main', 'main', true],
    ['mainline', 'main', false],
    ['release/2.1', 'release/*', true],
    ['release/2.1/hotfix', 'release/*', true],
    ['release', 'release/*', false],
    ['feat/x-old', 'feat/*-old', true],
    ['feat/x-older', 'feat/*-old', false],
    ['a/b/c', '*/b/*', true],
    ['qualquer', '*', true],
  ])('%s com %s: %s', (name, pattern, ok) => expect(matchesPattern(name, pattern)).toBe(ok));
  it('um padrão enorme com muitos * não demora', () => {
    const t0 = Date.now();
    expect(matchesPattern('a'.repeat(5000), `${'*a'.repeat(200)}b`)).toBe(false);
    expect(Date.now() - t0).toBeLessThan(200);
  });
  it('padrões aceitos e recusados', () => {
    expect(['feat/*', 'release/1.0', 'x_y-z@2'].every(isValidPattern)).toBe(true);
    expect(['', 'com espaço', 'a;b', 'a\nb', '../x"'].some(isValidPattern)).toBe(false);
  });
  it('as de sempre', () => expect(DEFAULT_PROTECTED).toEqual(['main', 'master', 'develop', 'development', 'release/*', 'hotfix/*']));
});

describe('o que bloqueia', () => {
  const ctx = { current: 'feat/atual', base: 'main', protected: [...DEFAULT_PROTECTED, 'equipe/*'], worktrees: new Set(['feat/wt']), remoteDefault: 'trunk' };
  it.each([
    [{ kind: 'local', name: 'feat/atual' }, 'current'],
    [{ kind: 'remote', name: 'feat/atual' }, null],
    [{ kind: 'local', name: 'main' }, 'base'],
    [{ kind: 'remote', name: 'trunk' }, 'remoteDefault'],
    [{ kind: 'local', name: 'feat/wt' }, 'worktree'],
    [{ kind: 'local', name: 'hotfix/1' }, 'protected'],
    [{ kind: 'remote', name: 'equipe/a' }, 'protected'],
    [{ kind: 'local', name: 'feat/livre' }, null],
  ] as const)('%o: %s', (b, block) => expect(blockOf(b, ctx)).toBe(block));
});

describe('seguro para "selecionar tudo"', () => {
  const base = { kind: 'local' as const, name: 'x', sha: 'a'.repeat(40), subject: '', author: '', date: 0 };
  it('só com motivo, sem bloqueio e sem commits que só existem aqui', () => {
    expect(candidate({ ...base, reason: 'merged', unpublished: 0, block: null }).safe).toBe(true);
    expect(candidate({ ...base, reason: null, unpublished: 0, block: null }).safe).toBe(false);
    expect(candidate({ ...base, reason: 'merged', unpublished: 0, block: 'protected' }).safe).toBe(false);
    expect(candidate({ ...base, reason: 'gone', unpublished: 2, block: null }).safe).toBe(false);
  });
});

describe('restaurar', () => {
  const sha = 'b'.repeat(40);
  it('comando para a local e para a remota', () => {
    expect(restoreCommand({ kind: 'local', name: 'feat/x', sha })).toBe(`git branch feat/x ${sha}`);
    expect(restoreCommand({ kind: 'remote', name: 'feat/x', remote: 'origin', sha })).toBe(`git push origin ${sha}:refs/heads/feat/x`);
  });
  it('nome com caractere que o terminal interpretaria vai entre aspas', () => {
    expect(restoreCommand({ kind: 'local', name: 'feat/{x}#1', sha })).toBe(`git branch 'feat/{x}#1' ${sha}`);
  });
  it('o relatório traz cada branch com o SHA e o comando, e não quebra a tabela', () => {
    const md = cleanupReport(
      [
        { kind: 'local', name: 'feat/a', sha, reason: 'merged' },
        { kind: 'remote', name: 'feat/b|c', remote: 'origin', sha, reason: 'equivalent' },
      ],
      { repo: 'C:\\repo', base: 'origin/main', at: new Date('2026-12-04T10:00:00Z') },
    );
    expect(md).toContain('# Limpeza de branches: como restaurar');
    expect(md).toContain('Locais: 1. Remotas: 1.');
    expect(md).toContain(`| feat/a | mergeada na base | \`${sha}\` | \`git branch feat/a ${sha}\` |`);
    expect(md).toContain(`| origin/feat/b\\|c |`);
    expect(md.split('\n').filter((l) => l.startsWith('| ')).length).toBe(3);
  });
  it('a barra invertida também é protegida: "\\|" no nome não abre uma coluna nova', () => {
    const md = cleanupReport([{ kind: 'local', name: 'a\\|b', sha, reason: 'merged' }], { repo: 'r', base: 'main', at: new Date(0) });
    const row = md.split('\n').find((l) => l.startsWith('| a'))!;
    // a\|b vira a\\\|b: a barra dobrada e o | protegido; sobram as 5 barras de coluna da linha
    expect(row.startsWith('| a\\\\\\|b |')).toBe(true);
    expect(row.replace(/\\./g, '').split('|').length - 1).toBe(5);
  });
});
