import { describe, expect, it, vi } from 'vitest';
import type { FileEntry } from '@git-nexus/git-core/pure';

import { CHANGE_GROUPS, checkState, groupEntries, statusLetter } from '../src/entrypoints/renderer/changes';

// changes.ts usa o i18n só para o nome do estado; o i18n mexe no document ao carregar
vi.mock('../src/entrypoints/renderer/i18n', () => ({ t: (k: string) => k }));

const f = (path: string, x: string, y: string): FileEntry => ({ path, x, y });
const paths = (list: FileEntry[]) => list.map((e) => e.path);

// #412: a lista de alterações em três grupos, pelo que vai no próximo commit
describe('groupEntries (No commit, Fora do commit, Novos)', () => {
  const entries = [
    f('src/b.ts', ' ', 'M'), // só no disco
    f('src/a.ts', 'M', ' '), // inteiro no stage
    f('docs/parcial.md', 'M', 'M'), // parte no stage, parte no disco
    f('novo.json', '?', '?'), // o Git não acompanha
    f('removido.ts', ' ', 'D'),
    f('adicionado.ts', 'A', ' '),
    f('Assets/', '?', '?'),
  ];
  const g = groupEntries(entries);

  it('os grupos, na ordem da tela', () => {
    expect(CHANGE_GROUPS).toEqual(['staged', 'unstaged', 'untracked']);
    expect(Object.keys(g)).toEqual(CHANGE_GROUPS);
  });

  it('No commit: tudo o que tem algo no stage, inclusive o parcial', () => {
    expect(paths(g.staged)).toEqual(['adicionado.ts', 'docs/parcial.md', 'src/a.ts']);
    expect(g.staged.map(checkState)).toEqual(['checked', 'partial', 'checked']);
  });

  it('Fora do commit: acompanhados pelo Git, sem nada no stage', () => {
    expect(paths(g.unstaged)).toEqual(['removido.ts', 'src/b.ts']);
    expect(g.unstaged.every((e) => checkState(e) === 'unchecked')).toBe(true);
    expect(g.unstaged.map(statusLetter)).toEqual(['D', 'M']);
  });

  it('Novos: o que o Git ainda não acompanha, pastas inclusive', () => {
    expect(paths(g.untracked)).toEqual(['Assets/', 'novo.json']);
  });

  it('cada arquivo cai em um grupo só', () => {
    expect(CHANGE_GROUPS.flatMap((k) => paths(g[k])).sort()).toEqual(paths(entries).sort());
  });

  it('ordem do caminho sem diferenciar maiúsculas', () => {
    const r = groupEntries([f('b.ts', ' ', 'M'), f('A.ts', ' ', 'M'), f('a2.ts', ' ', 'M')]);
    expect(paths(r.unstaged)).toEqual(['A.ts', 'a2.ts', 'b.ts']);
  });

  it('lista vazia: três grupos vazios', () => {
    expect(groupEntries([])).toEqual({ staged: [], unstaged: [], untracked: [] });
  });
});
