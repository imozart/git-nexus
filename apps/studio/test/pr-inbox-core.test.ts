import { describe, expect, it } from 'vitest';
import type { InboxItem, InboxRepoResult } from '@git-nexus/git-core/pure';
import { DEFAULT_FILTER, applyFilter, groupOf, inboxCounts, inboxHot, inboxRetryAt, inboxSetup, mergeInbox, projectName, reviewBadge, sameInbox, type InboxSource } from '../src/entrypoints/renderer/pr-inbox-core';

const item = (n: number, over: Partial<InboxItem> = {}): InboxItem => ({
  number: n,
  title: `PR ${n}`,
  author: 'beto',
  state: 'open',
  draft: false,
  sourceBranch: `b${n}`,
  targetBranch: 'main',
  sha: 'a'.repeat(40),
  url: `https://github.com/emp/api/pull/${n}`,
  createdAt: '2026-12-01T10:00:00Z',
  updatedAt: `2026-12-1${n % 10}T10:00:00Z`,
  ci: 'success',
  reviewers: [],
  review: 'none',
  conflict: false,
  ...over,
});
const ok = (host: string, projectPath: string, items: InboxItem[], login = 'ana', kind: 'github' | 'gitlab' = 'github'): InboxRepoResult => ({ state: 'ok', kind, host, projectPath, webUrl: `https://${host}/${projectPath}`, login, items });
const src = (id: string, result: InboxRepoResult): InboxSource => ({ repo: { id, name: id }, result });

describe('caixa de pull requests (#417)', () => {
  it('separa em Para eu revisar, Meus e Do time pela conta de cada servidor', () => {
    expect(groupOf({ author: 'Ana', reviewers: [], requested: undefined }, 'ana')).toBe('mine');
    expect(groupOf({ author: 'beto', reviewers: [], requested: ['ana'] }, 'ana')).toBe('review');
    expect(groupOf({ author: 'beto', reviewers: [{ login: 'ana', state: 'pending' }] }, 'ana')).toBe('review');
    // já revisei: sai de "Para eu revisar" (mesmo que a listagem ainda me cite)
    expect(groupOf({ author: 'beto', reviewers: [{ login: 'ana', state: 'approved' }], requested: ['ana'] }, 'ana')).toBe('team');
    expect(groupOf({ author: 'beto', reviewers: [] }, 'ana')).toBe('team');
    expect(groupOf({ author: 'ana', reviewers: [] }, undefined)).toBe('team'); // sem saber quem sou, tudo é do time
  });

  it('junta os repositórios sem repetir PR de dois clones do mesmo projeto, do mais recente ao mais antigo', () => {
    const rows = mergeInbox([
      src('r1', ok('github.com', 'emp/api', [item(1), item(3, { author: 'ana' })])),
      src('r1b', ok('github.com', 'Emp/API', [item(1)])), // o mesmo projeto em outra pasta
      src('r2', ok('gitlab.emp', 'grupo/web', [item(2, { reviewers: [{ login: 'carla', state: 'pending' }] })], 'carla', 'gitlab')),
      src('r3', { state: 'off', reason: 'noToken', host: 'gitlab.emp' }),
    ]);
    expect(rows.map((r) => [r.repoName, r.number, r.group, r.repoId])).toEqual([
      ['api', 3, 'mine', 'r1'],
      ['web', 2, 'review', 'r2'],
      ['api', 1, 'team', 'r1'],
    ]);
    expect(projectName('grupo/sub/proj')).toBe('proj');
  });

  it('conta a caixa inteira e filtra por grupo, provedor, CI falhou, conflito e rascunho', () => {
    const rows = mergeInbox([
      src('a', ok('github.com', 'e/a', [item(1, { ci: 'failure' }), item(2, { author: 'ana', conflict: true }), item(3, { draft: true, requested: ['ana'] })])),
      src('b', ok('gitlab.emp', 'e/b', [item(4)], 'ana', 'gitlab')),
    ]);
    const c = inboxCounts(rows);
    expect(c).toMatchObject({ all: 4, review: 1, mine: 1, team: 2, ciFailed: 1, conflict: 1 });
    expect(c.hosts).toEqual([
      { host: 'github.com', kind: 'github', n: 3 },
      { host: 'gitlab.emp', kind: 'gitlab', n: 1 },
    ]);
    const nums = (f: Partial<typeof DEFAULT_FILTER>) => applyFilter(rows, { ...DEFAULT_FILTER, ...f }).map((r) => r.number);
    expect(nums({})).toEqual([4, 3, 2, 1]);
    expect(nums({ group: 'review' })).toEqual([3]);
    expect(nums({ host: 'gitlab.emp' })).toEqual([4]);
    expect(nums({ ciFailed: true })).toEqual([1]);
    expect(nums({ conflict: true })).toEqual([2]);
    expect(nums({ drafts: false })).toEqual([4, 2, 1]);
    expect(nums({ group: 'mine', ciFailed: true })).toEqual([]);
  });

  it('selo da revisão: rascunho, sua revisão, mudanças, aprovado, "1 de 2" ou nada', () => {
    const base = { draft: false, group: 'team' as const, review: 'none' as const, reviewers: [] };
    expect(reviewBadge({ ...base, draft: true })?.key).toBe('hp.draft');
    expect(reviewBadge({ ...base, group: 'review' })).toEqual({ key: 'prx.yourReview', tone: 'warn' });
    expect(reviewBadge({ ...base, review: 'changes', reviewers: [{ login: 'x', state: 'changes' }] })?.key).toBe('prb.rv.changes');
    expect(reviewBadge({ ...base, review: 'approved', reviewers: [{ login: 'x', state: 'approved' }] })?.key).toBe('prb.rv.approved');
    expect(reviewBadge({ ...base, review: 'approved', reviewers: [{ login: 'x', state: 'approved' }, { login: 'y', state: 'pending' }] })).toEqual({ key: 'hp.rvOf', vars: { n: 1, total: 2 }, tone: 'neutral' });
    expect(reviewBadge(base)).toBeNull();
  });

  it('agendador: igual quando nada muda, quente com CI rodando, espera pedida pelo provedor', () => {
    const a = [src('a', ok('github.com', 'e/a', [item(1)]))];
    expect(sameInbox(a, [src('a', ok('github.com', 'e/a', [item(1)]))])).toBe(true);
    expect(sameInbox(a, [src('a', ok('github.com', 'e/a', [item(1, { ci: 'failure' })]))])).toBe(false);
    expect(inboxHot(a)).toBe(false);
    expect(inboxHot([src('a', ok('github.com', 'e/a', [item(1, { ci: 'pending' })]))])).toBe(true);
    expect(inboxRetryAt(a)).toBeUndefined();
    expect(
      inboxRetryAt([
        src('a', { state: 'error', code: 'rateLimited', message: 'espere', host: 'github.com', retryAt: 100 }),
        src('b', { state: 'error', code: 'rateLimited', message: 'espere', host: 'gitlab.emp', retryAt: 300 }),
      ]),
    ).toBe(300);
  });

  it('o que falta ligar: servidores sem conta (com um repositório para conectar), hosts desconhecidos e erros sem repetir', () => {
    const s = inboxSetup([
      src('a', { state: 'off', reason: 'noToken', host: 'github.com' }),
      src('b', { state: 'off', reason: 'noToken', host: 'github.com' }),
      src('c', { state: 'off', reason: 'unknownHost', host: 'git.emp' }),
      src('d', { state: 'off', reason: 'noRemote' }),
      src('e', { state: 'error', code: 'auth', message: 'Token inválido', host: 'gitlab.emp' }),
      src('f', { state: 'error', code: 'auth', message: 'Token inválido', host: 'gitlab.emp' }),
      src('g', ok('github.com', 'e/g', [])),
    ]);
    expect(s).toEqual({
      connected: 1,
      noToken: [{ host: 'github.com', repoId: 'a', repos: 2 }],
      unknownHost: [{ host: 'git.emp', repoId: 'c' }],
      noRemote: 1,
      errors: [{ host: 'gitlab.emp', message: 'Token inválido', repoName: 'e' }],
    });
  });
});
