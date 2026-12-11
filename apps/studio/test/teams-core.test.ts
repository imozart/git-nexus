import { describe, expect, it } from 'vitest';
import type { TeamInfo } from '@git-nexus/git-core/pure';
import { accountConnected, policyRows, repoOnHost, teamCounts } from '../src/entrypoints/renderer/teams-core';

const policy = (o: Partial<TeamInfo['policy']> = {}): TeamInfo['policy'] => ({ commit: {}, secrets: { mode: 'warn', ignorePaths: [], maxFileSizeMb: 5 }, branches: { protected: [] }, lockfiles: { regenerate: true }, ...o });
const groups: TeamInfo['groups'] = [
  { name: 'Back', repos: [{ name: 'api', url: 'u', key: 'github.com/org/api', repoId: 'r1' }, { name: 'pix', url: 'u', key: 'gitlab.empresa.com.br/p/pix', repoId: null }] },
  { name: 'Front', repos: [{ name: 'api', url: 'u', key: 'github.com/org/api', repoId: 'r1' }, { name: 'web', url: 'u', key: 'github.com/org/web', repoId: null }] },
];

describe('tela Times (#409)', () => {
  it('a política em linhas: o que vale fica marcado, o que não foi definido diz o padrão', () => {
    const rows = policyRows(policy({ commit: { types: ['feat', 'fix'], ticketRequired: true, ticketPattern: 'PAG-\\d+', maxSubjectLength: 72 }, secrets: { mode: 'block', ignorePaths: [], maxFileSizeMb: 5 }, branches: { protected: ['release/*'] } }));
    expect(rows.map((r) => [r.id, r.on, r.detail])).toEqual([
      ['types', true, 'teams.pol.typesList'],
      ['scope', false, 'teams.pol.scopeOptional'],
      ['ticket', true, 'teams.pol.ticketRequired'],
      ['subject', true, 'teams.pol.subjectMax'],
      ['branches', true, 'teams.pol.branchesList'],
      ['secrets', true, 'teams.pol.secretsBlock'],
      ['lockfiles', true, 'teams.pol.lockfilesOn'],
    ]);
    expect(rows[0]!.vars).toEqual({ list: 'feat, fix' });
    const none = policyRows(policy({ secrets: { mode: 'off', ignorePaths: [], maxFileSizeMb: 5 }, lockfiles: { regenerate: false } }));
    expect(none.filter((r) => r.on).map((r) => r.id)).toEqual([]);
    expect(none.map((r) => r.detail)).toContain('teams.pol.typesAll');
  });

  it('conta conectada pelo servidor (com ou sem porta) e o repositório do time por onde conectar', () => {
    expect(accountConnected('github.com', ['github.com'])).toBe(true);
    expect(accountConnected('gitlab.empresa.com.br', ['GitLab.Empresa.com.br:8443'])).toBe(true);
    expect(accountConnected('github.com', ['ghe.empresa.com.br'])).toBe(false);
    expect(repoOnHost({ groups }, 'github.com')).toBe('r1');
    expect(repoOnHost({ groups }, 'gitlab.empresa.com.br')).toBeNull(); // pix não está nesta máquina
  });

  it('conta cada repositório do time uma vez, mesmo em dois grupos', () => {
    expect(teamCounts({ groups })).toEqual({ total: 3, here: 1 });
  });
});
