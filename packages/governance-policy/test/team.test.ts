import { describe, expect, it } from 'vitest';
import { setMessageLocale } from '@git-nexus/git-core/pure';
import { MAX_TEAM_FILE, TEAM_FILE, matchTeamRepos, parseTeamFile, serializeTeamFile, teamId, teamRepos } from '../src/index.js';

const base = {
  app: 'gitnexus',
  kind: 'team',
  version: 1,
  name: 'Pagamentos',
  description: 'Time de pagamentos',
  groups: [
    {
      name: 'Backend',
      repos: [
        { name: 'api-pedidos', url: 'https://github.com/pagamentos-org/api-pedidos.git' },
        { name: 'gateway-pix', url: 'git@gitlab.empresa.com.br:pagamentos/gateway-pix.git' },
      ],
    },
    { name: 'Front', repos: ['https://github.com/pagamentos-org/loja-web', 'https://github.com/pagamentos-org/api-pedidos'] },
  ],
  policy: { commit: { types: ['feat', 'fix'], ticketRequired: true, ticketPattern: 'PAG-\\d+' }, branches: { protected: ['release/*'] } },
  accounts: [{ host: 'github.com', org: 'pagamentos-org' }, 'gitlab.empresa.com.br', { host: 'ghe.empresa.com.br', provider: 'github' }],
  people: [{ name: 'Ana Nunes', role: 'Mantenedora' }, 'Bruno Lima'],
};
const parse = (o: unknown) => parseTeamFile(JSON.stringify(o));

describe('arquivo do time (#409): leitura', () => {
  setMessageLocale('pt-BR');

  it('lê nome, grupos com endereço e chave, política, contas e pessoas', () => {
    const p = parse(base);
    expect(p.fatal).toEqual([]);
    expect(p.problems).toEqual([]);
    expect(p.team!.name).toBe('Pagamentos');
    expect(p.team!.groups.map((g) => [g.name, g.repos.map((r) => r.key)])).toEqual([
      ['Backend', ['github.com/pagamentos-org/api-pedidos', 'gitlab.empresa.com.br/pagamentos/gateway-pix']],
      ['Front', ['github.com/pagamentos-org/loja-web', 'github.com/pagamentos-org/api-pedidos']],
    ]);
    expect(p.team!.groups[1]!.repos[0]!.name).toBe('loja-web'); // só o endereço: o nome vem do fim dele
    expect(p.policy.commit).toEqual({ types: ['feat', 'fix'], ticketRequired: true, ticketPattern: 'PAG-\\d+' });
    expect(p.policy.branches.protected).toEqual(['release/*']);
    expect(p.team!.accounts).toEqual([
      { host: 'github.com', provider: 'github', org: 'pagamentos-org' },
      { host: 'gitlab.empresa.com.br', provider: 'gitlab', org: '' },
      { host: 'ghe.empresa.com.br', provider: 'github', org: '' },
    ]);
    expect(p.team!.people).toEqual([{ name: 'Ana Nunes', role: 'Mantenedora' }, { name: 'Bruno Lima', role: '' }]);
    expect(teamRepos(p.team!).length).toBe(3); // api-pedidos está em dois grupos
  });

  it('recusa o que não é arquivo de time, JSON quebrado, versão mais nova e falta de nome, explicando em texto', () => {
    expect(parseTeamFile('{').fatal[0]).toMatch(/não é um JSON válido/);
    expect(parse({ app: 'gitnexus', kind: 'repo-groups', version: 1 }).fatal[0]).toContain(TEAM_FILE);
    expect(parse({ ...base, version: 2 }).fatal[0]).toMatch(/versão mais nova/);
    expect(parse({ ...base, name: '  ' }).fatal).toContain('Falta o nome do time ("name").');
    expect(parseTeamFile('x'.repeat(MAX_TEAM_FILE + 1)).fatal[0]).toMatch(/passa de 1 MB/);
    expect(parse({ ...base, name: '' }).team).toBeNull();
  });

  it('nenhum token ou senha entra: campo de credencial, token conhecido e endereço com usuário e senha recusam o arquivo inteiro', () => {
    expect(parse({ ...base, accounts: [{ host: 'github.com', token: 'x' }] }).fatal.join()).toMatch(/"accounts\[0\]\.token" guarda uma credencial/);
    expect(parse({ ...base, password: 'segredo' }).fatal.join()).toMatch(/"password"/);
    expect(parse({ ...base, description: 'use ghp_abcdefghijklmnopqrstuvwxyz0123' }).fatal.join()).toMatch(/Há um token em "description"/);
    expect(parse({ ...base, people: [{ name: 'x', role: 'glpat-abcdefghijklmnopqrst' }] }).fatal.join()).toMatch(/token em "people\[0\]\.role"/);
    const cred = parse({ ...base, groups: [{ name: 'A', repos: ['https://ana:s3nha@github.com/org/api.git'] }] });
    expect(cred.team).toBeNull();
    expect(cred.fatal[0]).toMatch(/leva usuário ou senha/);
    expect(cred.fatal[0]).not.toContain('s3nha'); // a senha não aparece nem na explicação
    expect(parse({ ...base, groups: [{ name: 'A', repos: ['https://oauth2@gitlab.com/org/api.git'] }] }).fatal[0]).toMatch(/usuário ou senha/);
    // o usuário do ssh é normal, e "secrets" é a configuração da verificação de segredos, não uma credencial
    const ok = parse({ ...base, groups: [{ name: 'A', repos: ['ssh://git@github.com/org/api.git'] }], policy: { secrets: { mode: 'block' } } });
    expect(ok.fatal).toEqual([]);
    expect(ok.policy.secrets.mode).toBe('block');
  });

  it('o que dá para ignorar é ignorado, com o motivo: endereço inválido, servidor com caminho, campo desconhecido, política errada, grupo repetido', () => {
    const p = parse({
      ...base,
      groups: [
        { name: 'A', repos: ['C:\\repos\\api', { name: 'x' }, 'https://github.com/org/ok.git'] },
        { name: 'a', repos: [] },
        { repos: [] },
      ],
      accounts: [{ host: 'https://github.com/org' }],
      policy: { commit: { maxSubjectLength: 5 } },
      extra: 1,
    });
    expect(p.fatal).toEqual([]);
    expect(p.team!.groups.map((g) => [g.name, g.repos.length])).toEqual([['A', 1]]);
    expect(p.team!.accounts).toEqual([]);
    expect(p.problems).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/^Grupo A, repositório 1: "C:\\repos\\api" não é um endereço de repositório/),
        expect.stringMatching(/^Grupo A, repositório 2: falta o endereço/),
        'O grupo a aparece duas vezes; valeu o primeiro.',
        'Grupo 3: falta o nome do grupo.',
        expect.stringMatching(/^Conta 1: https:\/\/github.com\/org não é um servidor/),
        expect.stringMatching(/^Política: "commit.maxSubjectLength"/),
        'Campo desconhecido: "extra" (ignorado).',
      ]),
    );
  });

  it('limites de tamanho: nome longo é cortado e avisado; grupos demais ficam de fora', () => {
    const p = parse({ ...base, name: 'N'.repeat(80), groups: Array.from({ length: 55 }, (_, i) => ({ name: `g${i}`, repos: [] })) });
    expect(p.team!.name.length).toBe(60);
    expect(p.team!.groups.length).toBe(50);
    expect(p.problems.join('\n')).toMatch(/até 60 caracteres[\s\S]*até 50 grupos/);
  });

  it('em inglês', () => {
    setMessageLocale('en');
    expect(parse({ ...base, name: '' }).fatal).toContain('The team name ("name") is missing.');
    setMessageLocale('pt-BR');
  });
});

describe('arquivo do time (#409): montar, id e casar com os repositórios daqui', () => {
  it('o arquivo montado volta igual ao ser lido (e não leva campo vazio)', () => {
    const p = parse(base);
    const text = serializeTeamFile(p.team!);
    const again = parseTeamFile(text);
    expect(again.fatal).toEqual([]);
    expect(again.team).toEqual(p.team);
    expect(JSON.parse(serializeTeamFile({ name: 'X', description: '', groups: [], policy: {}, accounts: [], people: [] }))).toEqual({ app: 'gitnexus', kind: 'team', version: 1, name: 'X', groups: [] });
  });

  it('id curto e estável a partir do nome', () => {
    expect(teamId('Pagamentos')).toBe('pagamentos');
    expect(teamId('  Antifraude & Risco ')).toBe('antifraude-risco');
    const t0 = performance.now();
    expect(teamId('a' + '-'.repeat(50_000) + 'b' + ' -'.repeat(50_000))).toBe('a-b'); // sem regex lenta com muitos hífens
    expect(performance.now() - t0).toBeLessThan(500);
    expect(teamId('Ação Única')).toBe('acao-unica');
    expect(teamId('🚀')).toBe('time');
  });

  it('casa pelo origin primeiro e depois por outro remoto; o que não casa fica de fora', () => {
    const team = parse(base).team!;
    const m = matchTeamRepos(team, [
      { id: 'fork', remotes: ['github.com/ana/api-pedidos', 'github.com/pagamentos-org/api-pedidos'] },
      { id: 'clone', remotes: ['github.com/pagamentos-org/api-pedidos'] },
      { id: 'web', remotes: ['github.com/pagamentos-org/loja-web'] },
      { id: 'outro', remotes: ['github.com/x/y'] },
    ]);
    expect(Object.fromEntries(m)).toEqual({ 'github.com/pagamentos-org/api-pedidos': 'clone', 'github.com/pagamentos-org/loja-web': 'web' });
  });
});
