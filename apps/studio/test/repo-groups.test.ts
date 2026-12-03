import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { RepoGroups } from '@git-nexus/git-core/pure';
import { createHandlers } from '../src/worker/handlers';

// Grupos e favoritos no worker (#307): o que fica no disco.
let data: string;
const file = (): string => join(data, 'repo-groups.json');
const change = (a: unknown): Promise<RepoGroups> => createHandlers(data).changeRepoGroups(a) as Promise<RepoGroups>;
const read = (): Promise<RepoGroups> => createHandlers(data).getRepoGroups() as Promise<RepoGroups>;

beforeEach(() => {
  data = mkdtempSync(join(tmpdir(), 'gitnexus-groups-'));
});
afterEach(() => rmSync(data, { recursive: true, force: true }));

describe('repo-groups.json', () => {
  it('sem arquivo não há grupos, e só ler não cria nada', async () => {
    expect(await read()).toEqual({ version: 1, favorites: [], groups: [] });
    expect(readdirSync(data)).toEqual([]);
  });
  it('o que mudou continua lá numa abertura nova', async () => {
    const g = (await change({ type: 'create', name: 'Backend', repoIds: ['a'] })).groups[0]!;
    expect(g.id).toMatch(/^[0-9a-f-]{36}$/);
    await change({ type: 'favorite', repoId: 'a', on: true });
    expect(await read()).toEqual({ version: 1, favorites: ['a'], groups: [{ id: g.id, name: 'Backend', repoIds: ['a'] }] });
  });
  it('mudanças ao mesmo tempo não se perdem', async () => {
    const h = createHandlers(data);
    await Promise.all(Array.from({ length: 12 }, (_, i) => h.changeRepoGroups({ type: 'create', name: `g${i}` })));
    expect((await read()).groups).toHaveLength(12);
  });
  it('os conjuntos da pesquisa viram grupos numa gravação só, cada um com o seu id', async () => {
    const g = (await change({ type: 'importSets', sets: [{ name: 'Back', ids: ['a', 'b'] }, { name: 'Front', ids: ['c'] }] })).groups;
    expect(new Set(g.map((x) => x.id)).size).toBe(2);
    expect((await read()).groups.map((x) => [x.name, x.repoIds])).toEqual([['Back', ['a', 'b']], ['Front', ['c']]]);
  });
  it('um erro não muda o arquivo', async () => {
    await change({ type: 'create', name: 'Backend' });
    const before = readFileSync(file(), 'utf8');
    await expect(change({ type: 'create', name: 'backend' })).rejects.toThrow();
    expect(readFileSync(file(), 'utf8')).toBe(before);
  });
  it('arquivo estragado: guarda uma cópia e recomeça', async () => {
    writeFileSync(file(), '{não é json');
    expect((await change({ type: 'create', name: 'Novo' })).groups).toHaveLength(1);
    expect(readFileSync(`${file()}.bad`, 'utf8')).toBe('{não é json');
  });
  it('arquivo de uma versão mais nova: mostra, mas não regrava', async () => {
    const newer = JSON.stringify({ version: 2, favorites: ['a'], groups: [], extra: 1 });
    writeFileSync(file(), newer);
    expect((await read()).favorites).toEqual(['a']);
    await expect(change({ type: 'favorite', repoId: 'b', on: true })).rejects.toThrow();
    await createHandlers(data).removeRepository('a');
    expect(readFileSync(file(), 'utf8')).toBe(newer);
  });
  it('tirar do catálogo tira dos favoritos e dos grupos', async () => {
    await change({ type: 'create', name: 'Backend', repoIds: ['a', 'b'] });
    await change({ type: 'favorite', repoId: 'a', on: true });
    await createHandlers(data).removeRepository('a');
    const d = await read();
    expect([d.favorites, d.groups[0]!.repoIds]).toEqual([[], ['b']]);
  });
});
