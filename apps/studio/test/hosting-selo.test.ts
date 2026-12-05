import { describe, expect, it } from 'vitest';
import type { BranchPr, BranchStatus, BranchStatusResult } from '@git-nexus/git-core/pure';
import { badgeView, hhmm, isHot, sameStatus, shortDuration } from '../src/entrypoints/renderer/pr-badge-core';

// Selo de PR/MR e CI do cabeçalho (#312): do resultado da consulta para o texto, o tom e o nome acessível. Sem tela.

const pr = (over: Partial<BranchPr> = {}): BranchPr => ({
  number: 278,
  title: 'feat: tela',
  author: 'ana',
  url: 'https://github.com/d/r/pull/278',
  state: 'open',
  draft: false,
  targetBranch: 'main',
  sha: 'a'.repeat(40),
  reviewers: [],
  review: 'none',
  conflict: false,
  unresolved: 0,
  ...over,
});
const ok = (over: Partial<BranchStatus> = {}): BranchStatusResult => ({
  state: 'ok',
  status: { kind: 'github', branch: 'feat/tela', published: true, pr: pr(), ci: { state: 'none', checks: [] }, checkedAt: 1, ...over },
});
/** As chaves das partes, com as variáveis, para ler o teste sem o dicionário. */
const keys = (r: BranchStatusResult | null) => {
  const v = badgeView(r);
  return v && { level: v.level, tone: v.tone, parts: v.parts.map((p) => (p.vars && Object.keys(p.vars).length ? `${p.key}(${Object.values(p.vars).join(',')})` : p.key)), aria: v.aria.map((p) => p.key) };
};

describe('o selo', () => {
  it('sem integração ou sem resposta: nada', () => {
    expect(badgeView(null)).toBeNull();
    expect(badgeView({ state: 'off', reason: 'noToken' })).toBeNull();
    expect(badgeView({ state: 'off', reason: 'unknownHost' })).toBeNull();
  });

  it('sem PR: "Sem PR" e a CI do commit; no GitLab, "Sem MR"', () => {
    expect(keys(ok({ pr: null, ci: { state: 'success', checks: [] } }))).toMatchObject({ level: 'none', tone: 'neutral', parts: ['prb.noPr', 'prb.ci.success'] });
    expect(keys(ok({ kind: 'gitlab', pr: null }))).toMatchObject({ parts: ['prb.noMr'] });
    expect(keys(ok({ pr: null, ci: { state: 'failure', checks: [] } }))?.tone).toBe('danger');
  });

  it('PR aberto com a CI rodando', () => {
    expect(keys(ok({ ci: { state: 'pending', checks: [] } }))).toEqual({ level: 'open', tone: 'accent', parts: ['prb.pr(278)', 'prb.ci.pending'], aria: ['prb.aria.pr', 'prb.ci.pending'] });
  });

  it('CI passou e aprovado: verde, e o nome acessível diz tudo em palavras', () => {
    expect(keys(ok({ ci: { state: 'success', checks: [] }, pr: pr({ review: 'approved' }) }))).toEqual({
      level: 'open',
      tone: 'success',
      parts: ['prb.pr(278)', 'prb.ci.success', 'prb.rv.approved'],
      aria: ['prb.aria.pr', 'prb.ci.success', 'prb.rv.approved'],
    });
  });

  it('com problema: CI falhou, mudanças pedidas ou conflito', () => {
    expect(keys(ok({ ci: { state: 'failure', checks: [] } }))).toMatchObject({ level: 'problem', tone: 'danger', parts: ['prb.pr(278)', 'prb.ci.failure'] });
    expect(keys(ok({ ci: { state: 'success', checks: [] }, pr: pr({ review: 'changes' }) }))).toMatchObject({ level: 'problem', parts: ['prb.pr(278)', 'prb.ci.success', 'prb.rv.changes'] });
    expect(keys(ok({ pr: pr({ conflict: true }) }))).toMatchObject({ level: 'problem', parts: ['prb.pr(278)', 'prb.conflict'] });
    // ainda calculando o conflito não é problema
    expect(keys(ok({ pr: pr({ conflict: null }) }))?.level).toBe('open');
  });

  it('rascunho, mesclado, fechado e o MR do GitLab', () => {
    expect(keys(ok({ pr: pr({ draft: true }) }))?.parts).toEqual(['prb.pr(278)', 'prb.draft']);
    expect(keys(ok({ pr: pr({ state: 'merged' }) }))).toMatchObject({ level: 'closed', tone: 'accent', parts: ['prb.pr(278)', 'prb.merged'] });
    expect(keys(ok({ pr: pr({ state: 'closed' }) }))).toMatchObject({ level: 'closed', parts: ['prb.pr(278)', 'prb.closed'] });
    expect(keys(ok({ kind: 'gitlab', pr: pr({ number: 12 }) }))).toMatchObject({ parts: ['prb.mr(12)'], aria: ['prb.aria.mr'] });
  });

  it('erros em texto: limite com a hora, token, sem rede', () => {
    const at = new Date(2026, 11, 4, 14, 32).getTime();
    expect(keys({ state: 'error', code: 'rateLimited', message: 'x', retryAt: at })).toMatchObject({ level: 'error', tone: 'warn', parts: ['prb.err.rateLimited(14:32)'] });
    expect(keys({ state: 'error', code: 'auth', message: 'x' })?.parts).toEqual(['prb.err.auth']);
    expect(keys({ state: 'error', code: 'offline', message: 'x' })?.parts).toEqual(['prb.err.offline']);
  });
});

describe('o agendador vê o que mudou', () => {
  it('a hora da consulta e a duração dos checks não contam como mudança', () => {
    const a = ok({ checkedAt: 1, ci: { state: 'pending', checks: [{ name: 'b', state: 'pending', durationMs: 10 }] } });
    const b = ok({ checkedAt: 2, ci: { state: 'pending', checks: [{ name: 'b', state: 'pending', durationMs: 99 }] } });
    expect(sameStatus(a, b)).toBe(true);
    expect(sameStatus(a, ok({ ci: { state: 'success', checks: [{ name: 'b', state: 'success' }] } }))).toBe(false);
  });
  it('CI rodando ou conflito em cálculo: quente', () => {
    expect(isHot(ok({ ci: { state: 'pending', checks: [] } }))).toBe(true);
    expect(isHot(ok({ pr: pr({ conflict: null }) }))).toBe(true);
    expect(isHot(ok())).toBe(false);
    expect(isHot({ state: 'off', reason: 'noToken' })).toBe(false);
  });
});

describe('formatos', () => {
  it('duração curta', () => {
    expect([45_000, 150_000, 120_000, 3_900_000, 7_200_000].map(shortDuration)).toEqual(['45 s', '2 min 30 s', '2 min', '1 h 5 min', '2 h']);
  });
  it('hora local', () => expect(hhmm(new Date(2026, 0, 1, 9, 5).getTime())).toBe('09:05'));
});
