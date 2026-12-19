import { describe, expect, it } from 'vitest';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
// @ts-expect-error módulo .mjs sem tipos
import * as L from '../lib/search-index-load.mjs';

const root = join(__dirname, '..', '..');
const read = (...p: string[]) => readFileSync(join(root, ...p), 'utf8').replace(/\r\n/g, '\n');
const run = (os: string, files: number, o: Record<string, number | string> = {}) =>
  `INDEXJSON ${JSON.stringify({ files, os, buildS: 100, queryP50: 200, queryP95: 300, update100: 1500, indexMB: 80, peakMB: 150, gitProcs: 2, statusMs: 90, grepMs: 60, ...o })}`;

describe('parseRuns e aggregate', () => {
  it('lê só as linhas INDEXJSON válidas, com o prefixo do log do Actions', () => {
    const text = ['INDEX 100000 arquivos: construção 1 s', `2026-12-19T10:00:00Z ${run('linux', 100000)}`, 'INDEXJSON {cortad', run('win32', 100000)].join('\n');
    expect(L.parseRuns(text).map((r: { os: string }) => r.os)).toEqual(['linux', 'win32']);
  });

  it('mediana e faixa por sistema e tamanho; a ordem é tamanho, depois Linux, Windows e macOS', () => {
    const runs = L.parseRuns(
      [run('darwin', 100000), run('linux', 100000, { queryP95: 100 }), run('linux', 100000, { queryP95: 300 }), run('linux', 100000, { queryP95: 200, git: '2.47.1' }), run('linux', 20000)].join('\n'),
    );
    const g = L.aggregate(runs);
    expect(g.map((x: { os: string; files: number }) => `${x.os}:${x.files}`)).toEqual(['linux:20000', 'linux:100000', 'darwin:100000']);
    expect(g[1].runs).toBe(3);
    expect(g[1].stats.queryP95).toEqual({ median: 200, min: 100, max: 300, n: 3 });
    expect(g[1].git).toEqual(['2.47.1']);
    expect(L.median([4, 1, 3, 2])).toBe(2.5);
  });
});

describe('tabela', () => {
  it('uma coluna por sistema e tamanho, mediana com a faixa, número com vírgula', () => {
    const g = L.aggregate(L.parseRuns([run('linux', 100000, { buildS: 61.25 }), run('linux', 100000, { buildS: 70 }), run('win32', 100000)].join('\n')));
    const t: string = L.renderTable(g);
    expect(t).toContain('| Medida | Linux, 100.000 arquivos (2 rodadas) | Windows, 100.000 arquivos (1 rodada) |');
    expect(t).toContain('| Construção | 65,6 s (61,3–70,0) | 100,0 s |');
    expect(t).toContain('| Processos do Git por consulta | 2,0 (2,0–2,0) | 2,0 |');
    expect(L.renderTable([])).toContain('Nenhuma medida');
  });
});

describe('regressão', () => {
  const groups = L.aggregate(L.parseRuns([run('linux', 100000, { queryP95: 360 }), run('win32', 100000)].join('\n')));
  const baseline = { 'linux:100000': { queryP95: 300, buildS: 100, gitProcs: 1 } };

  it('acusa só o que piorou mais que o limite, nas medidas acompanhadas, e onde há referência', () => {
    expect(L.findRegressions(groups, baseline, 0.25)).toEqual([]); // 360 contra 300: +20%, dentro dos 25%
  });

  it('com o limite baixo (o teste do agendamento), a mesma execução vira regressão', () => {
    const r = L.findRegressions(groups, baseline, 0.1);
    expect(r.map((x: { key: string }) => x.key)).toEqual(['queryP95']); // gitProcs não é acompanhada; o Windows não tem referência
    expect(r[0].ratio).toBeCloseTo(1.2);
  });

  it('a referência gravada é a mediana por sistema e tamanho', () => {
    expect(L.toBaseline(groups)['linux:100000'].queryP95).toBe(360);
  });

  it('o corpo da issue diz o que piorou, quanto, e traz o marcador', () => {
    const body: string = L.regressionIssueBody({ regressions: L.findRegressions(groups, baseline, 0.1), groups, threshold: 0.1, runUrl: 'https://x/run/1' });
    expect(body).toContain('- **Consulta p95** no Linux com 100.000 arquivos: 360 contra 300 da referência (+20%)');
    expect(body).toContain('https://x/run/1');
    expect(body).toContain(L.ISSUE_MARKER);
  });
});

describe('scripts/search-index-load.mjs', () => {
  it('junta a pasta, imprime a tabela e grava a referência', () => {
    const dir = mkdtempSync(join(tmpdir(), 'gn-load-'));
    try {
      mkdirSync(join(dir, 'index-ubuntu-latest-100000-1'));
      writeFileSync(join(dir, 'index-ubuntu-latest-100000-1', 'index.jsonl'), run('linux', 100000));
      writeFileSync(join(dir, 'b.json'), JSON.stringify({ 'linux:100000': { queryP95: 100 } }));
      const out = execFileSync(process.execPath, [join(root, 'scripts', 'search-index-load.mjs'), '--dir', dir, '--baseline', join(dir, 'b.json'), '--write-baseline', join(dir, 'novo.json')], { encoding: 'utf8', env: { ...process.env, GITHUB_STEP_SUMMARY: '' } });
      expect(out).toContain('| Consulta p95 | 300 ms |');
      expect(out).toContain('1 medida mais de 25% pior que a referência');
      expect(JSON.parse(readFileSync(join(dir, 'novo.json'), 'utf8'))['linux:100000'].queryP95).toBe(300);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('workflow search-index-load.yml', () => {
  const text = read('.github', 'workflows', 'search-index-load.yml');

  it('roda à mão e todo mês, nos três sistemas, nunca em pull request', () => {
    expect(text).toMatch(/cron: '0 6 1 \* \*'/);
    expect(text).toContain('workflow_dispatch:');
    expect(text).not.toMatch(/^\s*pull_request/m);
    expect(text).toContain('["ubuntu-latest", "windows-latest", "macos-latest"]');
  });

  it('as entradas chegam por variável de ambiente e são conferidas antes de virar matriz', () => {
    for (const line of text.split('\n').filter((l) => /\b(node|pnpm|grep|echo)\b/.test(l) && !l.trim().startsWith('#'))) expect(line).not.toContain('${{');
    expect(text).toContain('[0-9]{3,7}');
  });

  it('só o job que junta as medidas escreve issue', () => {
    expect(text).toMatch(/^permissions:\n {2}contents: read/m);
    expect(text.match(/issues: write/g)?.length).toBe(1);
    expect(text.indexOf('issues: write')).toBeGreaterThan(text.indexOf('  summary:'));
  });

  it('a referência existe e é um JSON', () => {
    expect(() => JSON.parse(read('scripts', 'perf', 'search-index-baseline.json'))).not.toThrow();
  });
});
