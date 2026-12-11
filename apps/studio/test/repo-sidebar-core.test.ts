import { describe, expect, it } from 'vitest';
import type { BranchInfo, BranchList, ChangeRequest, StashEntry, TagInfo, WorktreeInfo } from '@git-nexus/git-core/pure';
import {
  DEFAULT_SIDEBAR,
  SECTION_LIMIT,
  SIDEBAR_MAX,
  SIDEBAR_MIN,
  clampWidth,
  folderName,
  parseSidebarPrefs,
  sidebarRows,
  sidebarSections,
  type SidebarInput,
} from '../src/entrypoints/renderer/repo-sidebar-core';

const br = (name: string, o: Partial<BranchInfo> = {}): BranchInfo =>
  ({ name, short: name, kind: 'local', current: false, upstream: null, ahead: 0, behind: 0, gone: false, hash: 'abc', date: 0, ...o }) as BranchInfo;
const branches = (o: Partial<BranchList> = {}): BranchList =>
  ({
    current: 'feat/relatorio',
    detached: false,
    head: 'abc',
    locals: [br('chore/deps'), br('feat/relatorio', { current: true, ahead: 2 }), br('fix/arredondar', { behind: 1 }), br('velha', { gone: true })],
    remotes: [br('origin/main', { kind: 'remote', remote: 'origin' }), br('origin/release/2.1', { kind: 'remote', remote: 'origin' })],
    remoteNames: ['origin'],
    recent: [],
    tags: [],
    defaultRemoteBranch: 'origin/main',
    ...o,
  }) as BranchList;
const tag = (name: string, date: number): TagInfo => ({ name, hash: `h-${name}`, date, subject: '', annotated: false });
const stash = (i: number, message: string, branch = 'main'): StashEntry => ({ index: i, ref: `stash@{${i}}`, hash: `s${i}`, date: 0, branch, message, named: true });
const wt = (path: string, branch: string | null): WorktreeInfo => ({ path, head: 'x', subject: '', branch, main: false, current: false, bare: false, locked: null }) as WorktreeInfo;
const pr = (n: number, title: string, draft = false): ChangeRequest =>
  ({ number: n, title, author: 'ana', state: 'open', draft, sourceBranch: 'x', targetBranch: 'main', sha: 's', url: 'u', createdAt: '', updatedAt: '' }) as ChangeRequest;

const input = (o: Partial<SidebarInput> = {}): SidebarInput => ({
  branches: branches(),
  prs: [pr(42, 'relatório de vendas'), pr(39, 'checkout com Pix', true)],
  tags: [tag('v2.0.0', 100), tag('v2.1.0', 200)],
  stashes: [stash(0, 'wip: filtro de região', 'feat/relatorio')],
  worktrees: [wt('C:\\r\\api-pedidos-hotfix\\', 'hotfix/x')],
  ...o,
});

describe('barra lateral do repositório: as listas', () => {
  it('locais com a atual primeiro e ↑↓ (ou ! com a remota apagada); tags das mais novas; worktree pelo nome da pasta', () => {
    const r = sidebarRows(input());
    expect(r.local.map((x) => `${x.label}${x.current ? '*' : ''}${x.hint ? ' ' + x.hint : ''}`)).toEqual(['feat/relatorio* ↑2', 'chore/deps', 'fix/arredondar ↓1', 'velha !']);
    expect(r.remote.map((x) => x.label)).toEqual(['origin/main', 'origin/release/2.1']);
    expect(r.tags.map((x) => `${x.label}:${x.ref}`)).toEqual(['v2.1.0:h-v2.1.0', 'v2.0.0:h-v2.0.0']);
    expect(r.prs.map((x) => `${x.label}|${x.hint ?? ''}|${x.ref}`)).toEqual(['#42 relatório de vendas||42', '#39 checkout com Pix|draft|39']);
    expect(r.stashes[0]).toMatchObject({ label: 'wip: filtro de região', hint: 'feat/relatorio', ref: 'stash@{0}' });
    expect(r.worktrees[0]).toMatchObject({ label: 'api-pedidos-hotfix', hint: 'hotfix/x', ref: 'C:\\r\\api-pedidos-hotfix\\' });
    // as chaves não se repetem na barra inteira (o foco pelo teclado anda por elas)
    const keys = Object.values(r).flat().map((x) => x.key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('sem conta no servidor, a seção de pull requests não aparece; as outras aparecem mesmo vazias', () => {
    const s = sidebarSections(input({ prs: null, tags: [], stashes: [], worktrees: [] }), '');
    expect(s.map((x) => `${x.id}:${x.total}`)).toEqual(['local:4', 'remote:2', 'tags:0', 'stashes:0', 'worktrees:0']);
  });

  it('o filtro vale em todas as seções (nome ou dica, sem diferenciar maiúscula) e a contagem continua a do total', () => {
    const s = sidebarSections(input(), 'RELATORIO');
    expect(s.map((x) => `${x.id}:${x.rows.map((r) => r.label).join('|')}:${x.total}`)).toEqual([
      'local:feat/relatorio:4',
      'remote::2',
      'prs::2',
      'tags::2',
      'stashes:wip: filtro de região:1',
      'worktrees::1',
    ]);
    expect(sidebarSections(input(), 'release')[1]!.rows.map((r) => r.label)).toEqual(['origin/release/2.1']);
  });

  it('lista longa: mostra até o limite e diz quantas faltam; "mostrar mais" e o filtro mostram todas', () => {
    const many = Array.from({ length: SECTION_LIMIT + 7 }, (_, i) => tag(`v1.${i}`, i));
    const s = sidebarSections(input({ tags: many }), '');
    const tags = s.find((x) => x.id === 'tags')!;
    expect([tags.rows.length, tags.hidden, tags.total]).toEqual([SECTION_LIMIT, 7, SECTION_LIMIT + 7]);
    expect(sidebarSections(input({ tags: many }), '', new Set(['tags'])).find((x) => x.id === 'tags')!.hidden).toBe(0);
    expect(sidebarSections(input({ tags: many }), 'v1.').find((x) => x.id === 'tags')!.rows).toHaveLength(SECTION_LIMIT + 7);
  });

  it('nome da pasta: barras do fim, Windows, Unix e um caminho com muitas barras sem travar', () => {
    expect(folderName('C:\\r\\app\\')).toBe('app');
    expect(folderName('/home/ana/app//')).toBe('app');
    expect(folderName('app')).toBe('app');
    const start = performance.now();
    folderName('/'.repeat(100_000) + 'x' + '/'.repeat(100_000));
    expect(performance.now() - start).toBeLessThan(200);
  });
});

describe('barra lateral do repositório: o que fica lembrado', () => {
  it('largura entre o mínimo e o máximo; valor estranho volta ao padrão', () => {
    expect(parseSidebarPrefs(null)).toEqual(DEFAULT_SIDEBAR);
    expect(parseSidebarPrefs('{')).toEqual(DEFAULT_SIDEBAR);
    expect(parseSidebarPrefs('[1]')).toEqual(DEFAULT_SIDEBAR);
    expect(parseSidebarPrefs(JSON.stringify({ width: 9999, collapsed: true, closed: ['tags', 'nada', 'prs'] }))).toEqual({ width: SIDEBAR_MAX, collapsed: true, closed: ['prs', 'tags'] });
    expect(parseSidebarPrefs(JSON.stringify({ width: 10, collapsed: 'sim' })).width).toBe(SIDEBAR_MIN);
    expect(parseSidebarPrefs(JSON.stringify({ width: 'larga' })).width).toBe(DEFAULT_SIDEBAR.width);
    expect(clampWidth(250.6)).toBe(251);
  });
});
