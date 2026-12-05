import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BranchPr, BranchStatus } from '@git-nexus/git-core/pure';
import { ALERT_KINDS, ALERT_SETTING, ALERT_TAB, ALERT_TONE, AlertThrottle, DEFAULT_ALERT_PREFS, alertAllowed, alertNotice, detectAlerts, parseAlertPrefs, parseQuietUntil, quietUntilFor, repoAlertsOn, suppressedBy, worstAlert, type CiAlert } from '../src/entrypoints/renderer/ci-alerts-core';
import { attentionMode, dotBitmap, parseAttentionInput, parseNotifyInput } from '../src/shared/notify';

// Avisos de PR e CI (#313): quando avisar, quando ficar quieto e o que a notificação diz. Sem tela, sem Electron.

const REPO = { id: 'a1b2c3d4e5f60718', name: 'api' };
const pr = (over: Partial<BranchPr> = {}): BranchPr => ({
  number: 42,
  title: 'feat: x',
  author: 'ana',
  url: 'u',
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
const st = (ci: BranchStatus['ci']['state'], over: Partial<BranchStatus> = {}): BranchStatus => ({
  kind: 'github',
  branch: 'feat/x',
  published: true,
  pr: pr(),
  ci: { state: ci, checks: [] },
  ciSha: 'a'.repeat(40),
  checkedAt: 0,
  ...over,
});
const kinds = (prev: BranchStatus | null, next: BranchStatus) => detectAlerts(prev, next, REPO).map((a) => a.kind);

describe('o que mudou', () => {
  it('a sequência pendente → falhou → passou → aprovado → mesclado avisa uma vez em cada passo', () => {
    const seq = [
      st('pending'),
      st('failure'),
      st('success', { ciSha: 'b'.repeat(40), pr: pr({ sha: 'b'.repeat(40) }) }),
      st('success', { ciSha: 'b'.repeat(40), pr: pr({ sha: 'b'.repeat(40), review: 'approved' }) }),
      st('success', { ciSha: 'b'.repeat(40), pr: pr({ sha: 'b'.repeat(40), review: 'approved', state: 'merged' }) }),
    ];
    const got = seq.slice(1).map((s, i) => kinds(seq[i]!, s));
    expect(got).toEqual([['ciFailed'], ['ciPassed'], ['approved'], ['merged']]);
    expect(detectAlerts(seq[1]!, seq[2]!, REPO)[0]!.afterFailure).toBe(true);
  });

  it('uma leitura igual à anterior não avisa', () => {
    for (const s of [st('pending'), st('failure'), st('success', { pr: pr({ review: 'approved' }) })]) expect(kinds(s, { ...s, checkedAt: 99 })).toEqual([]);
  });

  it('a primeira leitura e a troca de branch são só a base', () => {
    expect(kinds(null, st('failure'))).toEqual([]);
    expect(kinds(st('success'), st('failure', { branch: 'outro' }))).toEqual([]);
  });

  it('um commit novo que já chega falhando avisa de novo; um commit novo que passa direto não', () => {
    expect(kinds(st('failure'), st('failure', { ciSha: 'c'.repeat(40) }))).toEqual(['ciFailed']);
    expect(kinds(st('success'), st('success', { ciSha: 'c'.repeat(40) }))).toEqual([]);
    expect(kinds(st('none'), st('success', { ciSha: 'c'.repeat(40) }))).toEqual(['ciPassed']);
  });

  it('mudanças pedidas, fechado sem mesclar e conversa nova', () => {
    expect(kinds(st('success'), st('success', { pr: pr({ review: 'changes' }) }))).toEqual(['changes']);
    expect(kinds(st('success'), st('success', { pr: pr({ state: 'closed' }) }))).toEqual(['closed']);
    expect(kinds(st('success', { pr: pr({ unresolved: 1 }) }), st('success', { pr: pr({ unresolved: 3 }) }))).toEqual(['comment']);
    expect(kinds(st('success', { pr: pr({ unresolved: 3 }) }), st('success', { pr: pr({ unresolved: 1 }) }))).toEqual([]);
    expect(kinds(st('success', { pr: pr({ unresolved: null }) }), st('success', { pr: pr({ unresolved: 2 }) }))).toEqual([]);
  });

  it('outro PR no mesmo branch: a revisão dele não é comparada com a do anterior', () => {
    expect(kinds(st('success', { pr: pr({ number: 1 }) }), st('success', { pr: pr({ number: 2, review: 'approved' }) }))).toEqual([]);
  });

  it('a chave junta repositório, branch, PR, estado e o commit: a mesma mudança tem a mesma chave', () => {
    const [a] = detectAlerts(st('pending'), st('failure'), REPO);
    const [b] = detectAlerts(st('success'), st('failure'), REPO);
    expect(a!.key).toBe(b!.key);
    expect(a!.key).toBe(`${REPO.id}|feat/x|ci|${'a'.repeat(40)}|failure`);
  });
});

describe('preferências', () => {
  const alert = (over: Partial<CiAlert> = {}): CiAlert => ({ kind: 'ciFailed', repoId: 'r1', repoName: 'api', branch: 'b', provider: 'github', key: 'k', ...over });
  const on = { ...DEFAULT_ALERT_PREFS, enabled: true };

  it('desligado até a pessoa ligar', () => {
    expect(DEFAULT_ALERT_PREFS.enabled).toBe(false);
    expect(alertAllowed(alert(), DEFAULT_ALERT_PREFS)).toBe(false);
    expect(alertAllowed(alert(), on)).toBe(true);
  });

  it('por tipo; "CI passou" só depois de falhar, a menos que a pessoa queira todos', () => {
    expect(alertAllowed(alert({ kind: 'comment' }), { ...on, kinds: { ...on.kinds, comment: false } })).toBe(false);
    expect(alertAllowed(alert({ kind: 'ciPassed' }), on)).toBe(false);
    expect(alertAllowed(alert({ kind: 'ciPassed', afterFailure: true }), on)).toBe(true);
    expect(alertAllowed(alert({ kind: 'ciPassed' }), { ...on, passedOnlyAfterFailure: false })).toBe(true);
  });

  it('por grupo e por repositório: o repositório decide antes do grupo', () => {
    const p = { ...on, groups: { backend: false } };
    expect(alertAllowed(alert(), p, ['backend'])).toBe(false);
    expect(alertAllowed(alert(), p, ['outro'])).toBe(true);
    expect(alertAllowed(alert(), { ...p, repos: { r1: true } }, ['backend'])).toBe(true);
    expect(alertAllowed(alert(), { ...on, repos: { r1: false } })).toBe(false);
    expect(repoAlertsOn('r1', p, ['backend'])).toBe(false);
    expect(repoAlertsOn('r1', { ...p, repos: { r1: true } }, ['backend'])).toBe(true);
    expect(repoAlertsOn('r1', DEFAULT_ALERT_PREFS)).toBe(false);
  });

  it('o que foi guardado é lido com cuidado: o formato errado volta ao padrão', () => {
    expect(parseAlertPrefs(null)).toEqual(DEFAULT_ALERT_PREFS);
    const p = parseAlertPrefs({ enabled: true, kinds: { comment: false, ciFailed: 'sim' }, repos: { r1: false, r2: 'x' }, groups: { g: true }, lixo: 1 });
    expect(p).toMatchObject({ enabled: true, repos: { r1: false }, groups: { g: true } });
    expect(p.kinds.comment).toBe(false);
    expect(p.kinds.ciFailed).toBe(true);
  });
});

describe('quando ficar quieto', () => {
  const a: CiAlert = { kind: 'ciFailed', repoId: 'r1', repoName: 'api', branch: 'b', provider: 'github', key: 'k' };
  it('modo silencioso e "a pessoa já está vendo este repositório"', () => {
    expect(suppressedBy(a, { now: 10, quietUntil: 20, windowFocused: false, activeRepoId: null })).toBe('quiet');
    expect(suppressedBy(a, { now: 30, quietUntil: 20, windowFocused: false, activeRepoId: null })).toBeNull();
    expect(suppressedBy(a, { now: 30, quietUntil: null, windowFocused: true, activeRepoId: 'r1' })).toBe('seen');
    expect(suppressedBy(a, { now: 30, quietUntil: null, windowFocused: true, activeRepoId: 'r2' })).toBeNull();
    expect(suppressedBy(a, { now: 30, quietUntil: null, windowFocused: false, activeRepoId: 'r1' })).toBeNull();
  });
  it('30 min, 2 h e até as 8 h de amanhã', () => {
    const now = new Date(2026, 11, 5, 22, 15).getTime();
    expect(quietUntilFor('30m', now) - now).toBe(30 * 60_000);
    expect(quietUntilFor('2h', now) - now).toBe(2 * 3_600_000);
    expect(new Date(quietUntilFor('tomorrow', now))).toEqual(new Date(2026, 11, 6, 8, 0));
  });
});

describe('um aviso por minuto, e cada mudança uma vez', () => {
  beforeEach(() => vi.useFakeTimers({ now: 0 }));
  afterEach(() => vi.useRealTimers());
  const al = (key: string, repoId = 'r1'): CiAlert => ({ kind: 'ciFailed', repoId, repoName: repoId, branch: 'b', provider: 'github', key });

  it('o primeiro sai na hora; os do mesmo minuto saem juntos depois; a mesma mudança não repete', async () => {
    const sent: string[][] = [];
    const th = new AlertThrottle((b) => sent.push(b.map((x) => x.key)), { now: () => Date.now() });
    th.push(al('a'));
    expect(sent).toEqual([['a']]);
    await vi.advanceTimersByTimeAsync(10_000);
    th.push(al('b'));
    th.push(al('a'));
    th.push(al('c'));
    expect(sent).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(50_000);
    expect(sent).toEqual([['a'], ['b', 'c']]);
    await vi.advanceTimersByTimeAsync(120_000);
    th.push(al('d'));
    expect(sent).toEqual([['a'], ['b', 'c'], ['d']]);
  });

  it('o que foi silenciado ou visto na tela fica lembrado e não avisa depois; "drop" descarta o que esperava', async () => {
    const sent: string[][] = [];
    const th = new AlertThrottle((b) => sent.push(b.map((x) => x.key)), { now: () => Date.now() });
    expect(th.remember('visto')).toBe(true);
    th.push(al('visto'));
    expect(sent).toEqual([]);
    th.push(al('x'));
    th.push(al('y'));
    th.drop();
    await vi.advanceTimersByTimeAsync(120_000);
    expect(sent).toEqual([['x']]);
    expect(th.has('y')).toBe(true);
  });
});

describe('o texto da notificação', () => {
  const t = (k: string, v: Record<string, string | number> = {}) => `${k}${Object.keys(v).length ? `(${Object.entries(v).map(([a, b]) => `${a}=${b}`).join(',')})` : ''}`;
  const al = (over: Partial<CiAlert> = {}): CiAlert => ({ kind: 'ciFailed', repoId: 'r1', repoName: 'api', branch: 'feat/x', provider: 'github', pr: 42, key: 'k', ...over });

  it('um aviso: tipo e repositório no título; branch e PR no corpo; o clique abre o repositório', () => {
    expect(alertNotice([al()], t)).toEqual({ title: 'alert.ciFailed(repo=api,cr=PR)', body: 'alert.bodyPr(branch=feat/x,pr=prb.pr(n=42))', action: { repoId: 'r1', target: 'prBadge' } });
    expect(alertNotice([al({ pr: undefined, provider: 'gitlab' })], t).body).toBe('alert.bodyBranch(branch=feat/x)');
  });

  it('vários: quantos são, até 4 linhas e "mais N"; repositórios diferentes não abrem um só', () => {
    const many = [1, 2, 3, 4, 5, 6].map((i) => al({ key: `k${i}`, repoId: i < 3 ? 'r1' : 'r2', repoName: i < 3 ? 'api' : 'loja' }));
    const n = alertNotice(many, t);
    expect(n.title).toBe('alert.many(n=6)');
    expect(n.body.split('\n')).toHaveLength(5);
    expect(n.body.split('\n')[4]).toBe('alert.more(n=2)');
    expect(n.action).toBeUndefined();
  });

  it('nome com caractere de controle não quebra a notificação', () => {
    expect(alertNotice([al({ repoName: 'a\u0007b\nc' })], t).title).toBe('alert.ciFailed(repo=a b c,cr=PR)');
  });
});

describe('o que o processo principal aceita', () => {
  it('notificação: corta, tira controle e só aceita a ação com um id de repositório simples', () => {
    expect(parseNotifyInput({ title: 'x'.repeat(200), body: 'linha 1\nlinha 2\u0007', action: { repoId: 'a1b2c3d4e5f60718', target: 'prBadge' } })).toEqual({
      title: 'x'.repeat(120),
      body: 'linha 1\nlinha 2',
      action: { repoId: 'a1b2c3d4e5f60718', target: 'prBadge' },
    });
    expect(parseNotifyInput({ title: '', body: 'b', action: { repoId: '../x', target: 'prBadge' } })).toEqual({ title: 'GitNexus', body: 'b' });
    expect(parseNotifyInput({ title: 't', action: { repoId: 'r1', target: 'outra' } }).action).toBeUndefined();
    expect(parseNotifyInput(null)).toEqual({ title: 'GitNexus', body: '' });
  });

  it('contador: inteiro de 0 a 999', () => {
    expect(parseAttentionInput({ count: 3, label: '3 avisos' })).toEqual({ count: 3, label: '3 avisos' });
    expect(parseAttentionInput({ count: 5000, label: '' })?.count).toBe(999);
    expect([parseAttentionInput({ count: -1, label: '' }), parseAttentionInput({ count: 1.5, label: '' }), parseAttentionInput(null)]).toEqual([null, null, null]);
  });

  it('o ponto do ícone: 16x16 em BGRA, vermelho no meio, borda clara e cantos transparentes', () => {
    const b = dotBitmap(16);
    expect(b.length).toBe(16 * 16 * 4);
    const px = (x: number, y: number) => [...b.subarray((y * 16 + x) * 4, (y * 16 + x) * 4 + 4)];
    expect(px(8, 8)).toEqual([0x4b, 0x53, 0xe5, 255]);
    expect(px(0, 0)[3]).toBe(0);
    expect(px(8, 0)).toEqual([255, 255, 255, 255]);
  });

  it('onde o contador aparece em cada sistema', () => {
    expect([attentionMode('win32'), attentionMode('darwin'), attentionMode('linux'), attentionMode('aix')]).toEqual(['overlay', 'badge', 'badge', 'none']);
  });
});

describe('o ponto na aba e o modo silencioso guardado', () => {
  it('com vários avisos não vistos, a aba mostra o mais urgente', () => {
    expect(worstAlert([])).toBeNull();
    expect(worstAlert(['merged', 'approved'])).toBe('approved');
    expect(worstAlert(['ciPassed', 'ciFailed', 'comment'])).toBe('ciFailed');
    expect(worstAlert(['closed', 'changes'])).toBe('changes');
  });

  it('a cor do ponto: vermelho pede ação, verde é boa notícia', () => {
    expect(ALERT_TONE.ciFailed).toBe('danger');
    expect(ALERT_TONE.changes).toBe('danger');
    expect(ALERT_TONE.ciPassed).toBe('success');
    expect(ALERT_TONE.merged).toBe('success');
    expect(ALERT_TONE.comment).toBe('accent');
  });

  it('todo tipo de aviso tem texto na aba e nas Configurações', () => {
    for (const k of ALERT_KINDS) {
      expect(ALERT_TAB[k]).toMatch(/^alert\.tab\./);
      expect(ALERT_SETTING[k]).toMatch(/^settings\.alerts\.kind\./);
    }
  });

  it('o modo silencioso guardado só vale se a hora ainda não passou', () => {
    const now = 1_000_000;
    expect(parseQuietUntil(null, now)).toBeNull();
    expect(parseQuietUntil('', now)).toBeNull();
    expect(parseQuietUntil('abc', now)).toBeNull();
    expect(parseQuietUntil(String(now - 1), now)).toBeNull();
    expect(parseQuietUntil(String(now + 60_000), now)).toBe(now + 60_000);
  });
});
