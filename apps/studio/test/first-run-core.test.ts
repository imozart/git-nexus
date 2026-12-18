import { describe, expect, it } from 'vitest';
import { FIRST_RUN_STEPS, isRepoAddress, providerFor, shouldOpenFirstRun, stepMark, teamRepos } from '../src/entrypoints/renderer/first-run-core';

// Primeiro uso em etapas (#422): quando abre, as marcas da coluna e o que conta como endereço de repositório.
describe('shouldOpenFirstRun', () => {
  it('abre só para quem chega (nada guardado) e só com o Git certo', () => {
    expect(shouldOpenFirstRun({ savedLocale: null, asked: null, gitOk: true })).toBe(true);
    expect(shouldOpenFirstRun({ savedLocale: null, asked: null, gitOk: false })).toBe(false);
  });
  it('quem já viu (ou atualiza de uma versão anterior, com o idioma guardado) não vê de novo', () => {
    expect(shouldOpenFirstRun({ savedLocale: null, asked: '1', gitOk: true })).toBe(false);
    expect(shouldOpenFirstRun({ savedLocale: 'pt-BR', asked: null, gitOk: true })).toBe(false);
    expect(shouldOpenFirstRun({ savedLocale: 'system', asked: null, gitOk: true })).toBe(false);
  });
});

describe('etapas', () => {
  it('idioma e tema, Git, time, contas e repositórios, nessa ordem', () => {
    expect([...FIRST_RUN_STEPS]).toEqual(['look', 'git', 'team', 'accounts', 'repos']);
  });
  it('antes da atual: feita; a atual; depois: por vir', () => {
    expect([0, 1, 2, 3].map((i) => stepMark(i, 1))).toEqual(['done', 'current', 'todo', 'todo']);
  });
});

describe('isRepoAddress', () => {
  it.each(['https://github.com/empresa/times.git', 'http://git.empresa.local/times', 'ssh://git@git.empresa.com/plataforma/times.git', 'git@github.com:empresa/times.git', 'git://servidor/times', 'file:///C:/times/times.git'])(
    '%s é endereço (clona antes de entrar)',
    (s) => expect(isRepoAddress(s)).toBe(true),
  );
  it.each(['C:\\times\\pagamentos\\.gitnexus-time.json', 'C:/times/pagamentos', '/home/ana/times', '\\\\servidor\\times', 'times', '', 'https://', 'git@:x'])(
    '%s não é (é arquivo, pasta ou incompleto)',
    (s) => expect(isRepoAddress(s)).toBe(false),
  );
});

describe('teamRepos', () => {
  const r = (key: string, repoId: string | null) => ({ name: key.split('/').pop()!, url: `https://${key}.git`, key, repoId });
  it('separa os que estão nesta máquina dos que faltam, sem repetir o que está em dois grupos', () => {
    const team = { groups: [{ name: 'Backend', repos: [r('github.com/org/api', 'id1'), r('github.com/org/pix', null)] }, { name: 'Todos', repos: [r('github.com/org/pix', null), r('github.com/org/web', null)] }] };
    const { here, missing } = teamRepos(team);
    expect(here.map((x) => x.key)).toEqual(['github.com/org/api']);
    expect(missing.map((x) => x.key)).toEqual(['github.com/org/pix', 'github.com/org/web']);
  });
  it('sem time: nada', () => {
    expect(teamRepos(null)).toEqual({ here: [], missing: [] });
  });
});

describe('providerFor', () => {
  it('o que o arquivo do time diz vale; sem isso, gitlab.* é GitLab e o resto GitHub', () => {
    expect(providerFor({ host: 'git.empresa.com', provider: 'gitlab' })).toBe('gitlab');
    expect(providerFor({ host: 'gitlab.empresa.com.br', provider: null })).toBe('gitlab');
    expect(providerFor({ host: 'gitlab.com', provider: null })).toBe('gitlab');
    expect(providerFor({ host: 'github.com', provider: null })).toBe('github');
    expect(providerFor({ host: 'meugitlab.com', provider: null })).toBe('github'); // "gitlab" no meio do nome não conta
  });
});
