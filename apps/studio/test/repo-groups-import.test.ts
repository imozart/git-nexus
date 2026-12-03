import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { GroupsExport, GroupsImportPlan, RepoGroups, RepositoryMeta } from '@git-nexus/git-core/pure';
import { createHandlers } from '../src/worker/handlers';

// Exportar e importar grupos com git de verdade (#307): dois "computadores" (duas pastas de dados e duas raízes).
let base: string;
type H = ReturnType<typeof createHandlers>;
const git = (cwd: string, ...a: string[]): string => execFileSync('git', a, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
function repo(path: string, remotes: Record<string, string> = {}): string {
  mkdirSync(path, { recursive: true });
  git(path, 'init', '-q');
  for (const [n, u] of Object.entries(remotes)) git(path, 'remote', 'add', n, u);
  return path;
}
const machine = (name: string): H => createHandlers(join(base, `dados-${name}`));
const add = (h: H, p: string): Promise<RepositoryMeta> => h.addRepositoryPath(p) as Promise<RepositoryMeta>;
const change = (h: H, a: unknown): Promise<RepoGroups> => h.changeRepoGroups(a) as Promise<RepoGroups>;
const exp = (h: H, root: string | null = null): Promise<GroupsExport> => h.exportRepoGroups(root) as Promise<GroupsExport>;
const plan = (h: H, text: string, root: string | null = null): Promise<GroupsImportPlan> => h.planRepoGroupsImport(text, root) as Promise<GroupsImportPlan>;
const names = async (h: H): Promise<string[]> => {
  const list = (await h.getKnownRepositories()) as RepositoryMeta[];
  const g = (await h.getRepoGroups()) as RepoGroups;
  const of = (ids: string[]): string => ids.map((i) => list.find((r) => r.id === i)?.name ?? '?').join();
  return [...g.groups.map((x) => `${x.name}:${of(x.repoIds)}`), `*:${of(g.favorites)}`];
};

/** O computador de origem: três repositórios, dois grupos e um favorito. */
async function origin(): Promise<string> {
  const h = machine('a');
  const root = join(base, 'fulano', 'dev');
  const api = await add(h, repo(join(root, 'back', 'api'), { origin: 'https://fulano:segredo@exemplo.com/time/api.git', upstream: 'git@exemplo.com:base/api.git' }));
  const web = await add(h, repo(join(root, 'web')));
  await add(h, repo(join(root, 'solto')));
  await change(h, { type: 'create', name: 'Produto', repoIds: [api.id, web.id] });
  await change(h, { type: 'create', name: 'Telas', repoIds: [web.id] });
  await change(h, { type: 'favorite', repoId: api.id, on: true });
  return JSON.stringify((await exp(h)).file);
}

beforeEach(() => {
  base = realpathSync.native(mkdtempSync(join(tmpdir(), 'gitnexus-gimp-')));
});
afterEach(() => rmSync(base, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));

describe('exportar e importar grupos', () => {
  it('o arquivo não leva senha, usuário nem caminho absoluto', async () => {
    const text = await origin();
    expect(JSON.parse(text).repos).toEqual(expect.arrayContaining([{ name: 'api', path: 'back/api', remotes: ['exemplo.com/time/api', 'exemplo.com/base/api'] }, { name: 'web', path: 'web', remotes: [] }]));
    expect(text).not.toMatch(/segredo|fulano|solto/);
  });
  it('instalação limpa: acha pelo remoto e pelo caminho dentro da raiz, cataloga e reproduz os grupos', async () => {
    const text = await origin();
    const h = machine('b');
    const root = join(base, 'outra');
    repo(join(root, 'clones', 'api-novo'), { origin: 'git@exemplo.com:time/api.git' });
    repo(join(root, 'web'));
    repo(join(root, 'estranho'));
    const p = await plan(h, text, root);
    expect(p.file.repos.map((r, i) => `${r.name}:${p.matches[i]?.how}`).sort()).toEqual(['api:remote', 'web:path']);
    expect(((await h.getKnownRepositories()) as unknown[]).length).toBe(0); // planejar não grava nada
    await h.importRepoGroups(text, p.matches.map((m) => m?.path ?? null), true);
    expect(await names(h)).toEqual(['Produto:api-novo,web', 'Telas:web', '*:api-novo']);
    expect(((await h.getKnownRepositories()) as RepositoryMeta[]).map((r) => r.name).sort()).toEqual(['api-novo', 'web']);
    // de novo: nada repete
    const again = await plan(h, text, root);
    await h.importRepoGroups(text, again.matches.map((m) => m?.path ?? null), true);
    expect(await names(h)).toEqual(['Produto:api-novo,web', 'Telas:web', '*:api-novo']);
  });
  it('sem raiz usa só o catálogo; quem fica de fora não entra, grupo sem ninguém não é criado, e favoritos são opcionais', async () => {
    const text = await origin();
    const h = machine('b');
    await add(h, repo(join(base, 'x', 'api'), { upstream: 'https://exemplo.com/base/api' }));
    const p = await plan(h, text);
    const at = p.file.repos.findIndex((r) => r.name === 'web');
    expect([p.matches[at], p.matches[1 - at]?.how]).toEqual([null, 'remote']);
    await h.importRepoGroups(text, p.matches.map((m) => m?.path ?? null), false);
    expect(await names(h)).toEqual(['Produto:api', '*:']);
  });
  it('arquivo errado ou um caminho que não é repositório: nada muda nos grupos', async () => {
    const text = await origin();
    const h = machine('b');
    await expect(plan(h, '{}')).rejects.toThrow();
    mkdirSync(join(base, 'pasta'));
    await expect(h.importRepoGroups(text, [join(base, 'pasta'), null], true)).rejects.toThrow();
    expect(await names(h)).toEqual(['*:']);
  });
  it('grupos demais: nem os grupos nem o catálogo mudam', async () => {
    const text = await origin();
    const h = machine('b');
    for (let i = 0; i < 49; i++) await change(h, { type: 'create', name: `g${i}` });
    const novo = repo(join(base, 'y', 'web'));
    await expect(h.importRepoGroups(text, [novo, novo], true)).rejects.toThrow();
    expect(((await h.getKnownRepositories()) as unknown[]).length).toBe(0);
  });
  it('grupos gravados por uma versão mais nova não são tocados', async () => {
    const text = await origin();
    const h = machine('b');
    mkdirSync(join(base, 'dados-b'), { recursive: true });
    const file = join(base, 'dados-b', 'repo-groups.json');
    writeFileSync(file, '{"version":2}');
    const novo = repo(join(base, 'y', 'web'));
    await expect(h.importRepoGroups(text, [novo, null], true)).rejects.toThrow();
    expect([readFileSync(file, 'utf8'), ((await h.getKnownRepositories()) as unknown[]).length]).toEqual(['{"version":2}', 0]);
  });
  it('exportar com outra raiz e com uma pasta que sumiu não falha', async () => {
    await origin();
    const h = machine('a');
    rmSync(join(base, 'fulano', 'dev', 'web'), { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    const r = await exp(h, join(base, 'fulano', 'dev', 'back'));
    expect(r.file.repos.map((x) => x.path).sort()).toEqual(['api', undefined]);
    expect(r.lost).toEqual(['web']);
  });
});
