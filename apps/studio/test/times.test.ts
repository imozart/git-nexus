import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { RepoGroups, RepoPolicyInfo, RepositoryMeta, TeamsImport, TeamsRefresh, TeamsState } from '@git-nexus/git-core/pure';
import { setMessageLocale } from '@git-nexus/git-core/pure';
import { createHandlers } from '../src/worker/handlers';

// Times (#409) com Git de verdade: dois times, cada um com o próprio arquivo, e repositórios clonados nesta máquina.
let base: string;
type H = ReturnType<typeof createHandlers>;
const git = (cwd: string, ...a: string[]): string => execFileSync('git', a, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
function repo(path: string, origin?: string): string {
  mkdirSync(path, { recursive: true });
  git(path, 'init', '-q', '-b', 'main');
  for (const [k, v] of [['user.name', 'T'], ['user.email', 't@e.com'], ['commit.gpgsign', 'false'], ['core.autocrlf', 'false']]) git(path, 'config', k!, v!);
  if (origin) git(path, 'remote', 'add', 'origin', origin);
  writeFileSync(join(path, 'a.txt'), '1\n');
  git(path, 'add', '.');
  git(path, 'commit', '-qm', 'init');
  return path;
}
const teamFile = (name: string, groups: Record<string, string[]>, policy: unknown = undefined, extra: Record<string, unknown> = {}): string =>
  JSON.stringify({ app: 'gitnexus', kind: 'team', version: 1, name, groups: Object.entries(groups).map(([g, urls]) => ({ name: g, repos: urls })), ...(policy ? { policy } : {}), ...extra }, null, 2);
const add = (h: H, p: string): Promise<RepositoryMeta> => h.addRepositoryPath(p) as Promise<RepositoryMeta>;
const groups = (h: H): Promise<RepoGroups> => h.getRepoGroups() as Promise<RepoGroups>;
const policy = (h: H, p: string): Promise<RepoPolicyInfo> => h.getRepoPolicy(p) as Promise<RepoPolicyInfo>;

let h: H;
let api: RepositoryMeta, web: RepositoryMeta, pix: RepositoryMeta, risco: RepositoryMeta, solto: RepositoryMeta;
let pagFile: string, antiDir: string;

beforeEach(async () => {
  setMessageLocale('pt-BR');
  base = realpathSync.native(mkdtempSync(join(tmpdir(), 'gitnexus-times-')));
  h = createHandlers(join(base, 'dados'));
  const dev = join(base, 'dev');
  api = await add(h, repo(join(dev, 'api-pedidos'), 'git@github.com:pagamentos-org/api-pedidos.git'));
  web = await add(h, repo(join(dev, 'loja-web'), 'https://github.com/pagamentos-org/loja-web.git'));
  pix = await add(h, repo(join(dev, 'gateway-pix'), 'https://gitlab.empresa.com.br/pagamentos/gateway-pix.git'));
  risco = await add(h, repo(join(dev, 'motor-risco'), 'https://github.com/antifraude/motor-risco.git'));
  solto = await add(h, repo(join(dev, 'anotacoes')));
  // Pagamentos: um arquivo solto numa pasta de configuração
  mkdirSync(join(base, 'times'), { recursive: true });
  pagFile = join(base, 'times', '.gitnexus-time.json');
  writeFileSync(
    pagFile,
    teamFile(
      'Pagamentos',
      { Backend: ['https://github.com/pagamentos-org/api-pedidos.git', 'git@gitlab.empresa.com.br:pagamentos/gateway-pix.git'], Front: ['https://github.com/pagamentos-org/loja-web', 'https://github.com/pagamentos-org/app-celular.git'] },
      { commit: { types: ['feat', 'fix'], ticketRequired: false } },
      { accounts: ['github.com', 'gitlab.empresa.com.br'], people: [{ name: 'Ana Nunes', role: 'Mantenedora' }] },
    ),
  );
  // Antifraude: o arquivo vive num repositório do time (importa-se a pasta)
  antiDir = repo(join(base, 'config-antifraude'));
  writeFileSync(join(antiDir, '.gitnexus-time.json'), teamFile('Antifraude', { Motor: ['https://github.com/antifraude/motor-risco.git'] }, { commit: { types: ['fix'], scopeRequired: true } }));
  git(antiDir, 'add', '.');
  git(antiDir, 'commit', '-qm', 'time');
}, 60_000);
afterEach(() => rmSync(base, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));

describe('times (#409)', () => {
  it('entrar num time por arquivo e por pasta de repositório; os grupos casam com os clones daqui pelo remoto', async () => {
    const a = (await h.importTeam(pagFile)) as TeamsImport;
    expect(a.imported).toBe('pagamentos');
    expect(a.active).toBe('pagamentos');
    const pag = a.teams[0]!;
    expect(pag.source).toEqual({ kind: 'file', path: pagFile });
    expect(pag.groups.map((g) => [g.name, g.repos.map((r) => r.repoId)])).toEqual([
      ['Backend', [api.id, pix.id]], // ssh no clone e https no arquivo (e vice-versa) casam
      ['Front', [web.id, null]], // app-celular não está nesta máquina
    ]);
    expect(pag.accounts.map((x) => x.host)).toEqual(['github.com', 'gitlab.empresa.com.br']);
    expect(pag.people).toEqual([{ name: 'Ana Nunes', role: 'Mantenedora' }]);
    const b = (await h.importTeam(antiDir)) as TeamsImport;
    expect(b.imported).toBe('antifraude');
    expect(b.teams.map((t) => [t.name, t.source.kind])).toEqual([['Pagamentos', 'file'], ['Antifraude', 'folder']]);
    expect(b.active).toBe('antifraude');
    // importar de novo o mesmo arquivo não duplica
    expect(((await h.importTeam(pagFile)) as TeamsImport).teams.length).toBe(2);
  }, 60_000);

  it('trocar de time troca os grupos da tela inicial, e voltar a Pessoal não perde nada (nem os favoritos de cada um)', async () => {
    await h.changeRepoGroups({ type: 'create', name: 'Meus', repoIds: [solto.id, api.id] });
    await h.changeRepoGroups({ type: 'favorite', repoId: solto.id, on: true });
    const personal = await groups(h);
    await h.importTeam(pagFile);
    const g = await groups(h);
    expect(g.groups.map((x) => [x.name, x.repoIds])).toEqual([['Backend', [api.id, pix.id]], ['Front', [web.id]]]);
    expect(g.favorites).toEqual([]);
    await h.changeRepoGroups({ type: 'favorite', repoId: web.id, on: true });
    expect((await groups(h)).favorites).toEqual([web.id]);
    await expect(h.changeRepoGroups({ type: 'create', name: 'Novo' })).rejects.toThrow(/vêm do arquivo do time/);
    await h.importTeam(antiDir);
    expect((await groups(h)).groups.map((x) => [x.name, x.repoIds])).toEqual([['Motor', [risco.id]]]);
    await h.setActiveTeam(null);
    expect(await groups(h)).toEqual(personal);
    await h.setActiveTeam('pagamentos');
    expect((await groups(h)).favorites).toEqual([web.id]); // os favoritos do time ficaram guardados
    await expect(h.setActiveTeam('nao-existe')).rejects.toThrow(/não está mais na lista/);
  }, 60_000);

  it('a política do time vale nos commits dos repositórios dele que não têm .gitnexus.json; o arquivo do repositório prevalece', async () => {
    await h.importTeam(pagFile);
    await h.importTeam(antiDir);
    await h.setActiveTeam(null); // a política vale mesmo com outro time (ou Pessoal) em uso
    const p = await policy(h, api.path);
    expect(p).toMatchObject({ found: true, source: 'team', team: 'Pagamentos', commit: { types: ['feat', 'fix'] } });
    expect(await policy(h, risco.path)).toMatchObject({ source: 'team', team: 'Antifraude', commit: { scopeRequired: true } });
    expect(await policy(h, solto.path)).toMatchObject({ found: false, source: null });
    writeFileSync(join(api.path, 'b.txt'), 'b\n');
    await h.stageFiles(api.path, ['b.txt']);
    await expect(h.executeCommit(api.path, { type: 'docs', subject: 'texto' })).rejects.toThrow(/docs/);
    await expect(h.executeCommit(api.path, { type: 'feat', subject: 'tela nova' })).resolves.toBeTruthy();
    // com .gitnexus.json próprio, vale o do repositório
    writeFileSync(join(web.path, '.gitnexus.json'), JSON.stringify({ commit: { types: ['chore'] } }));
    expect(await policy(h, web.path)).toMatchObject({ source: 'repo', commit: { types: ['chore'] } });
    expect((await policy(h, web.path)).team).toBeUndefined();
  }, 60_000);

  it('atualizar: o que mudou no arquivo passa a valer; arquivo apagado ou estragado mantém a última versão boa e diz o motivo', async () => {
    await h.importTeam(pagFile);
    writeFileSync(pagFile, teamFile('Pagamentos', { Backend: ['https://github.com/pagamentos-org/api-pedidos.git'] }, { commit: { types: ['fix'] } }));
    const r1 = (await h.refreshTeams()) as TeamsRefresh;
    expect(r1.changed).toEqual(['Pagamentos']);
    expect(r1.teams[0]!.groups.map((g) => g.name)).toEqual(['Backend']);
    expect(await policy(h, api.path)).toMatchObject({ commit: { types: ['fix'] } });
    expect(((await h.refreshTeams()) as TeamsRefresh).changed).toEqual([]); // nada mudou
    writeFileSync(pagFile, '{ quebrado');
    const r2 = (await h.refreshTeams()) as TeamsRefresh;
    expect(r2.teams[0]!.stale).toMatch(/não é um JSON válido/);
    expect(r2.teams[0]!.groups.map((g) => g.name)).toEqual(['Backend']);
    rmSync(pagFile);
    expect(((await h.refreshTeams()) as TeamsRefresh).teams[0]!.stale).toMatch(/Não há \.gitnexus-time\.json/);
    // depois de reiniciar o app (outro worker, mesma pasta de dados), o time continua lá
    const again = (await createHandlers(join(base, 'dados')).getTeams()) as TeamsState;
    expect(again.teams.map((t) => t.name)).toEqual(['Pagamentos']);
  }, 60_000);

  it('nenhum token ou senha: o arquivo com credencial é recusado inteiro, com o motivo, e nada é guardado', async () => {
    const bad = join(base, 'ruim.json');
    writeFileSync(bad, teamFile('Vazado', { A: ['https://ana:ghp_abcdefghijklmnopqrstuvwxyz012345@github.com/org/api.git'] }));
    await expect(h.importTeam(bad)).rejects.toThrow(/usuário ou senha/);
    writeFileSync(bad, teamFile('Vazado', {}, undefined, { accounts: [{ host: 'github.com', token: 'x' }] }));
    await expect(h.importTeam(bad)).rejects.toThrow(/guarda uma credencial/);
    expect(((await h.getTeams()) as TeamsState).teams).toEqual([]);
    expect(existsSync(join(base, 'dados', 'teams.json'))).toBe(false);
    await expect(h.importTeam(join(base, 'nada'))).rejects.toThrow(/Não há \.gitnexus-time\.json/);
  }, 60_000);

  it('novo time a partir dos grupos de Pessoal: grava o arquivo com os endereços dos remotos (sem credencial) e nunca por cima de outro', async () => {
    git(api.path, 'remote', 'set-url', 'origin', 'https://fulano:segredo@github.com/pagamentos-org/api-pedidos.git');
    await h.changeRepoGroups({ type: 'create', name: 'Pedidos', repoIds: [api.id, web.id, solto.id] });
    const out = join(base, 'novo');
    const { path } = (await h.exportTeam(null, out, 'Pedidos')) as { path: string };
    const text = readFileSync(path, 'utf8');
    expect(text).not.toMatch(/segredo|fulano/);
    expect(JSON.parse(text)).toEqual({
      app: 'gitnexus',
      kind: 'team',
      version: 1,
      name: 'Pedidos',
      groups: [{ name: 'Pedidos', repos: [{ name: 'api-pedidos', url: 'https://github.com/pagamentos-org/api-pedidos.git' }, { name: 'loja-web', url: 'https://github.com/pagamentos-org/loja-web.git' }] }],
    }); // anotacoes não tem remoto: fica de fora
    await expect(h.exportTeam(null, out, 'Pedidos')).rejects.toThrow(/já existe/i);
    await expect(h.exportTeam(null, join(base, 'x'), ' ')).rejects.toThrow(/Falta o nome/);
    // exportar um time importado grava o texto dele, igual
    await h.importTeam(pagFile);
    const copy = (await h.exportTeam('pagamentos', join(base, 'copia'))) as { path: string };
    expect(readFileSync(copy.path, 'utf8')).toBe(readFileSync(pagFile, 'utf8'));
  }, 60_000);

  it('sair do time: os grupos voltam a ser os de Pessoal e a política do time deixa de valer', async () => {
    await h.importTeam(pagFile);
    const s = (await h.removeTeam('pagamentos')) as TeamsState;
    expect(s).toEqual({ active: null, teams: [] });
    expect((await groups(h)).groups).toEqual([]);
    expect(await policy(h, api.path)).toMatchObject({ found: false });
  }, 60_000);
});
