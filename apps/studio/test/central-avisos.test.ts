import { describe, expect, it } from 'vitest';
import { ALERT_ICON, ALERT_KINDS, ALERT_LOG_MAX, alertDays, alertDetail, logAlert, parseAlertLog, unseenByRepo, type AlertEntry, type CiAlert } from '../src/entrypoints/renderer/ci-alerts-core';

// Central de avisos (#418): o que fica guardado, sem repetir, por dia, e o que ainda não foi visto. Sem tela.

const NOW = new Date(2026, 11, 17, 15, 0).getTime();
const a = (kind: CiAlert['kind'], key: string, over: Partial<CiAlert> = {}): CiAlert => ({ kind, repoId: 'r1', repoName: 'api', branch: 'main', provider: 'github', pr: 39, key, ...over });
const tr = (k: string, v?: Record<string, string | number>) => `${k}${v ? JSON.stringify(v) : ''}`;

describe('central de avisos (#418)', () => {
  it('guarda no topo, sem repetir a mesma mudança, até o limite', () => {
    let log: AlertEntry[] = [];
    log = logAlert(log, a('ciFailed', 'k1'), NOW - 2000, false);
    log = logAlert(log, a('approved', 'k2'), NOW - 1000, true);
    log = logAlert(log, a('ciFailed', 'k1'), NOW, false); // a mesma mudança, lida de novo
    expect(log.map((e) => [e.key, e.seen])).toEqual([
      ['k2', true],
      ['k1', false],
    ]);
    for (let i = 0; i < ALERT_LOG_MAX + 10; i++) log = logAlert(log, a('comment', `c${i}`), NOW + i, false);
    expect(log).toHaveLength(ALERT_LOG_MAX);
    expect(log[0]!.key).toBe(`c${ALERT_LOG_MAX + 9}`);
  });

  it('lê o guardado só no formato certo, dos últimos 30 dias, do mais novo ao mais velho', () => {
    const ok = { ...a('ciFailed', 'k1'), at: NOW - 1000, seen: false };
    const raw = [
      { ...a('merged', 'k2', { pr: undefined, afterFailure: true }), at: NOW - 500, seen: true },
      ok,
      { ...ok, key: 'k1' }, // repetido
      { ...ok, key: 'velho', at: NOW - 31 * 86_400_000 },
      { ...ok, key: 'tipo', kind: 'outro' },
      { ...ok, key: 'prov', provider: 'bitbucket' },
      { ...ok, key: 'hora', at: 'ontem' },
      'lixo',
      null,
    ];
    const log = parseAlertLog(raw, NOW);
    expect(log.map((e) => e.key)).toEqual(['k2', 'k1']);
    expect(log[0]).toEqual({ kind: 'merged', repoId: 'r1', repoName: 'api', branch: 'main', provider: 'github', key: 'k2', at: NOW - 500, seen: true, afterFailure: true });
    expect(parseAlertLog({ nao: 'lista' }, NOW)).toEqual([]);
  });

  it('o ponto: os não vistos de cada repositório, na ordem em que chegaram', () => {
    const log: AlertEntry[] = [
      { ...a('approved', 'k3', { repoId: 'r2' }), at: 3, seen: false },
      { ...a('changes', 'k2'), at: 2, seen: false },
      { ...a('ciFailed', 'k1'), at: 1, seen: false },
      { ...a('comment', 'k0'), at: 0, seen: true },
    ];
    expect(unseenByRepo(log)).toEqual({ r1: ['ciFailed', 'changes'], r2: ['approved'] });
    expect(unseenByRepo(log.map((e) => ({ ...e, seen: true })))).toEqual({});
  });

  it('separa por dia: hoje, ontem e as datas de antes', () => {
    const at = (d: number, h: number) => new Date(2026, 11, d, h).getTime();
    const log: AlertEntry[] = [
      { ...a('ciFailed', 'a'), at: at(17, 14), seen: false },
      { ...a('approved', 'b'), at: at(17, 9), seen: true },
      { ...a('merged', 'c'), at: at(16, 22), seen: true },
      { ...a('closed', 'd'), at: at(12, 10), seen: true },
    ];
    expect(alertDays(log, NOW).map((d) => [d.when, d.entries.map((e) => e.key).join('')])).toEqual([
      ['today', 'ab'],
      ['yesterday', 'c'],
      ['date', 'd'],
    ]);
  });

  it('a linha de baixo: o branch e o PR (só o que o app sabe), e cada tipo tem ícone', () => {
    expect(alertDetail(a('ciFailed', 'k'), tr)).toBe('alert.bodyPr{"branch":"main","pr":"prb.pr{\\"n\\":39}"}');
    expect(alertDetail(a('ciFailed', 'k', { pr: undefined }), tr)).toBe('alert.bodyBranch{"branch":"main"}');
    expect(ALERT_KINDS.every((k) => !!ALERT_ICON[k])).toBe(true);
  });
});
