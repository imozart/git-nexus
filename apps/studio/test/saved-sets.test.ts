import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MAX_REPO_GROUPS, applyRepoGroupAction, emptyRepoGroups, type RepoGroupAction, type RepoGroups } from '@git-nexus/git-core/pure';

// Os conjuntos salvos da pesquisa viram grupos na primeira abertura (#307): nada se perde se algo der errado no meio.
const KEY = 'gitnexus.searchRepoSets';
const disk = vi.hoisted(() => ({ store: new Map<string, string>(), api: {} as Record<string, unknown> }));
vi.hoisted(() => {
  (globalThis as Record<string, unknown>).localStorage = {
    getItem: (k: string) => disk.store.get(k) ?? null,
    setItem: (k: string, v: string) => void disk.store.set(k, String(v)),
    removeItem: (k: string) => void disk.store.delete(k),
  };
});
vi.mock('../src/entrypoints/renderer/i18n', () => ({ t: (k: string, p?: Record<string, unknown>) => `${k} ${Object.values(p ?? {}).join(' ')}` }));
vi.mock('../src/entrypoints/renderer/taskbar', () => ({ startTaskbarTask: () => ({ update: () => undefined, end: () => undefined }) }));
vi.mock('../src/entrypoints/renderer/api', () => ({ api: disk.api, errMsg: (e: unknown) => (e instanceof Error ? e.message : String(e)) }));

let groups: RepoGroups;
let calls: RepoGroupAction[];
let fail: string;
async function open() {
  const { useRepositoriesStore } = await import('../src/entrypoints/renderer/stores/repositories');
  setActivePinia(createPinia());
  return useRepositoriesStore();
}
const names = (): string[] => groups.groups.map((g) => `${g.name}:${g.repoIds.join('')}`);

beforeEach(() => {
  disk.store.clear();
  disk.store.set(KEY, JSON.stringify([{ name: 'Back', ids: ['a', 'b'] }, { name: 'Front', ids: ['c'] }]));
  groups = emptyRepoGroups();
  calls = [];
  fail = '';
  let n = 0;
  Object.assign(disk.api, {
    getRepoGroups: async () => groups,
    changeRepoGroups: async (a: RepoGroupAction) => {
      calls.push(a);
      if (fail) throw new Error(fail);
      return (groups = applyRepoGroupAction(groups, a, () => `id${n++}`));
    },
  });
});

describe('conjuntos salvos da pesquisa', () => {
  it('viram grupos, com aviso, e só então saem das preferências', async () => {
    const s = await open();
    await s.loadGroups();
    expect(names()).toEqual(['Back:ab', 'Front:c']);
    expect(s.groups).toEqual(groups);
    expect(disk.store.has(KEY)).toBe(false);
    expect(s.message?.kind).toBe('info');
  });
  it('numa abertura só uma vez, mesmo pedido de dois lugares', async () => {
    const s = await open();
    await Promise.all([s.loadGroups(), s.loadGroups()]);
    expect(calls).toHaveLength(1);
  });
  it('sem conjuntos não grava nem avisa', async () => {
    disk.store.clear();
    const s = await open();
    await s.loadGroups();
    expect([calls.length, s.message]).toEqual([0, null]);
  });
  it('não deu para gravar: os conjuntos ficam, o motivo aparece e a próxima abertura tenta de novo', async () => {
    const before = disk.store.get(KEY);
    fail = 'disco cheio';
    const s = await open();
    await s.loadGroups();
    expect(disk.store.get(KEY)).toBe(before);
    expect(s.message?.kind).toBe('error');
    expect(s.message?.text).toContain('disco cheio');
    fail = '';
    await (await open()).loadGroups();
    expect(names()).toEqual(['Back:ab', 'Front:c']);
  });
  it('o app fechou depois de gravar e antes de limpar: a próxima abertura não repete os grupos', async () => {
    const before = disk.store.get(KEY)!;
    await (await open()).loadGroups();
    disk.store.set(KEY, before);
    await (await open()).loadGroups();
    expect(names()).toEqual(['Back:ab', 'Front:c']);
    expect(disk.store.has(KEY)).toBe(false);
  });
  it('no limite de grupos, o que não coube continua guardado e é dito', async () => {
    groups = { ...groups, groups: Array.from({ length: MAX_REPO_GROUPS - 1 }, (_, i) => ({ id: `i${i}`, name: `n${i}`, repoIds: [] })) };
    const s = await open();
    await s.loadGroups();
    expect(JSON.parse(disk.store.get(KEY)!)).toEqual([{ name: 'Front', ids: ['c'] }]);
    expect(s.message?.kind).toBe('error');
  });
});
