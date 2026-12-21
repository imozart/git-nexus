// Medidas do índice de busca (#320): junta as linhas `INDEXJSON {…}` das execuções do teste de carga (uma por sistema, tamanho e rodada),
// calcula a mediana e a dispersão, monta a tabela e compara com a referência guardada para achar regressões.
// Núcleo PURO (sem rede nem `gh`); o scripts/search-index-load.mjs lê os arquivos e abre a issue.

/** As medidas, na ordem da tabela. `unit` é o que aparece depois do número; em todas, maior é pior. */
export const METRICS = [
  { key: 'buildS', label: 'Construção', unit: 's', digits: 1 },
  { key: 'indexMB', label: 'Índice', unit: 'MB', digits: 1 },
  { key: 'ratio', label: 'Índice ÷ texto', unit: '×', digits: 2 },
  { key: 'peakMB', label: 'Memória a mais', unit: 'MB', digits: 0 },
  { key: 'queryP50', label: 'Consulta p50', unit: 'ms', digits: 0 },
  { key: 'queryP95', label: 'Consulta p95', unit: 'ms', digits: 0 },
  { key: 'plainP50', label: 'Sem índice p50', unit: 'ms', digits: 0 },
  { key: 'gitProcs', label: 'Processos do Git por consulta', unit: '', digits: 1 },
  { key: 'statusMs', label: 'git status por consulta', unit: 'ms', digits: 0 },
  { key: 'grepMs', label: 'git grep por consulta', unit: 'ms', digits: 0 },
  { key: 'firstWarmMs', label: 'Primeira busca ao abrir (aquecida)', unit: 'ms', digits: 0 },
  { key: 'firstColdMs', label: 'Primeira busca ao abrir (sem aquecer)', unit: 'ms', digits: 0 },
  { key: 'update100', label: 'Atualização de 100 arquivos', unit: 'ms', digits: 0 },
  { key: 'tailRate', label: 'Taxa no fim da construção ÷ no começo', unit: '×', digits: 2 },
];
/** Só estas entram na comparação com a referência: as que o usuário sente. As outras ajudam a explicar. */
export const WATCHED = ['buildS', 'queryP50', 'queryP95', 'update100', 'indexMB', 'peakMB'];
export const DEFAULT_THRESHOLD = 0.25;
export const OS_NAMES = { linux: 'Linux', win32: 'Windows', darwin: 'macOS' };
export const ISSUE_MARKER = '<!-- search-index-load:regression -->';
export const ISSUE_TITLE = 'perf(git-core): o índice de busca ficou mais lento que a referência';

/** As execuções de um texto (o log do teste ou os arquivos dos artefatos juntos). Linha estragada é ignorada. */
export function parseRuns(text) {
  const runs = [];
  for (const line of String(text ?? '').split(/\r?\n/)) {
    const m = /INDEXJSON (\{.*\})\s*$/.exec(line);
    if (!m) continue;
    try {
      const r = JSON.parse(m[1]);
      if (typeof r.files === 'number' && typeof r.os === 'string') runs.push(r);
    } catch {
      /* linha cortada */
    }
  }
  return runs;
}

export const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  if (!s.length) return NaN;
  const h = s.length >> 1;
  return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2;
};

/** Agrupa por sistema e tamanho: mediana, menor, maior e quantas rodadas, para cada medida. Ordem: tamanho, depois Linux, Windows, macOS. */
export function aggregate(runs) {
  const groups = new Map();
  for (const r of runs) {
    const id = `${r.os}:${r.files}`;
    const g = groups.get(id) ?? { os: r.os, files: r.files, runs: 0, git: new Set(), stats: {} };
    g.runs++;
    if (r.git) g.git.add(r.git);
    groups.set(id, g);
  }
  for (const g of groups.values()) {
    const mine = runs.filter((r) => r.os === g.os && r.files === g.files);
    for (const { key } of METRICS) {
      const xs = mine.map((r) => r[key]).filter((x) => typeof x === 'number' && Number.isFinite(x));
      if (xs.length) g.stats[key] = { median: median(xs), min: Math.min(...xs), max: Math.max(...xs), n: xs.length };
    }
    g.git = [...g.git].sort();
  }
  const order = Object.keys(OS_NAMES);
  return [...groups.values()].sort((a, b) => a.files - b.files || order.indexOf(a.os) - order.indexOf(b.os));
}

const fmt = (x, digits) => (Number.isFinite(x) ? x.toFixed(digits).replace('.', ',') : '–');
const thousands = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.');

/** Uma célula: a mediana e, com mais de uma rodada, a faixa (menor–maior). */
export function cell(stat, { unit, digits }) {
  if (!stat) return '–';
  const u = unit ? (unit === '×' ? '×' : ` ${unit}`) : '';
  const range = stat.n > 1 ? ` (${fmt(stat.min, digits)}–${fmt(stat.max, digits)})` : '';
  return `${fmt(stat.median, digits)}${u}${range}`;
}

/** A tabela em Markdown: uma linha por medida, uma coluna por sistema e tamanho. */
export function renderTable(groups) {
  if (!groups.length) return '_Nenhuma medida encontrada._\n';
  const head = groups.map((g) => `${OS_NAMES[g.os] ?? g.os}, ${thousands(g.files)} arquivos (${g.runs} rodada${g.runs === 1 ? '' : 's'})`);
  const lines = [`| Medida | ${head.join(' | ')} |`, `|---|${groups.map(() => '---').join('|')}|`];
  for (const m of METRICS) {
    if (!groups.some((g) => g.stats[m.key])) continue;
    lines.push(`| ${m.label} | ${groups.map((g) => cell(g.stats[m.key], m)).join(' | ')} |`);
  }
  const git = [...new Set(groups.flatMap((g) => g.git))];
  return `${lines.join('\n')}\n\nMediana das rodadas e, entre parênteses, a menor e a maior.${git.length ? ` Git: ${git.join(', ')}.` : ''}\n`;
}

/** A referência que se grava depois de medir: só as medianas, por `os:files`. */
export function toBaseline(groups) {
  const out = {};
  for (const g of groups) out[`${g.os}:${g.files}`] = Object.fromEntries(Object.entries(g.stats).map(([k, s]) => [k, s.median]));
  return out;
}

/**
 * Regressões: medidas acompanhadas cuja mediana passou da referência em mais que `threshold` (0,25 = 25%). Sistema ou tamanho sem
 * referência não acusa nada (ainda não há com o que comparar).
 */
export function findRegressions(groups, baseline, threshold = DEFAULT_THRESHOLD) {
  const out = [];
  for (const g of groups) {
    const base = baseline?.[`${g.os}:${g.files}`];
    if (!base) continue;
    for (const key of WATCHED) {
      const now = g.stats[key]?.median;
      const ref = base[key];
      if (!Number.isFinite(now) || !Number.isFinite(ref) || ref <= 0) continue;
      const ratio = now / ref;
      if (ratio > 1 + threshold) out.push({ os: g.os, files: g.files, key, now, ref, ratio });
    }
  }
  return out.sort((a, b) => b.ratio - a.ratio);
}

/** O corpo da issue de regressão: o que piorou, a tabela inteira e o link da execução. */
export function regressionIssueBody({ regressions, groups, threshold, runUrl }) {
  const label = (k) => METRICS.find((m) => m.key === k);
  const items = regressions.map((r) => {
    const m = label(r.key);
    return `- **${m.label}** no ${OS_NAMES[r.os] ?? r.os} com ${thousands(r.files)} arquivos: ${fmt(r.now, m.digits)} contra ${fmt(r.ref, m.digits)} da referência (+${Math.round((r.ratio - 1) * 100)}%)`;
  });
  return [
    `A medição do índice de busca (\`search-index-load.yml\`) achou medidas mais de ${Math.round(threshold * 100)}% piores que a referência (\`scripts/perf/search-index-baseline.json\`):`,
    '',
    ...items,
    '',
    `Execução: ${runUrl}`,
    '',
    '<details><summary>Todas as medidas desta execução</summary>',
    '',
    renderTable(groups),
    '</details>',
    '',
    'O que fazer: achar o commit que piorou (compare com a execução anterior) e corrigir. Se a mudança for esperada (uma troca que vale o custo), atualizar a referência no mesmo PR, com o motivo.',
    '',
    ISSUE_MARKER,
    '',
  ].join('\n');
}
