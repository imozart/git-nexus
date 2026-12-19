#!/usr/bin/env node
// Junta as medidas do índice de busca (#320) e, se pedido, abre a issue de regressão.
//
//   node scripts/search-index-load.mjs --dir <pasta com os INDEXJSON> [--baseline arquivo.json] [--threshold 0.25]
//                                      [--repo dono/repo --issue] [--write-baseline arquivo.json]
//
// Lê todo arquivo da pasta (recursivo), imprime a tabela (e a grava no resumo do job, se GITHUB_STEP_SUMMARY existir) e compara com a
// referência. Com --issue, uma regressão abre (ou comenta, se já houver uma aberta) a issue com o rótulo `performance`; sem regressão, nada.
// --write-baseline grava as medianas desta execução como a nova referência (para o PR que registra as medidas).

import { execFileSync } from 'node:child_process';
import { appendFileSync, existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_THRESHOLD, ISSUE_MARKER, ISSUE_TITLE, aggregate, findRegressions, parseRuns, regressionIssueBody, renderTable, toBaseline } from './lib/search-index-load.mjs';

const arg = (name) => {
  const i = process.argv.indexOf(`--${name}`);
  return i !== -1 ? process.argv[i + 1] : undefined;
};
const gh = (...args) => execFileSync('gh', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

function readAll(dir) {
  let text = '';
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    text += statSync(p).isDirectory() ? readAll(p) : `${readFileSync(p, 'utf8')}\n`;
  }
  return text;
}

function main() {
  const dir = arg('dir');
  if (!dir) {
    console.error('Uso: search-index-load.mjs --dir <pasta> [--baseline arquivo] [--threshold 0.25] [--repo dono/repo --issue] [--write-baseline arquivo]');
    process.exit(2);
  }
  const threshold = Number(arg('threshold') ?? DEFAULT_THRESHOLD);
  if (!(threshold >= 0)) throw new Error('--threshold precisa ser um número maior ou igual a zero');
  const groups = aggregate(parseRuns(readAll(dir)));
  const table = renderTable(groups);
  console.log(table);

  const basePath = arg('baseline');
  const baseline = basePath && existsSync(basePath) ? JSON.parse(readFileSync(basePath, 'utf8')) : {};
  const regressions = findRegressions(groups, baseline, threshold);
  const verdict = !Object.keys(baseline).length
    ? 'Ainda não há referência gravada: nada a comparar.'
    : regressions.length
      ? `⚠️ ${regressions.length} medida${regressions.length === 1 ? '' : 's'} mais de ${Math.round(threshold * 100)}% pior${regressions.length === 1 ? '' : 'es'} que a referência.`
      : `Nenhuma medida mais de ${Math.round(threshold * 100)}% pior que a referência.`;
  console.log(verdict);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### Índice de busca: medidas\n\n${table}\n${verdict}\n`);

  const out = arg('write-baseline');
  if (out) writeFileSync(out, `${JSON.stringify(toBaseline(groups), null, 2)}\n`);

  const repo = arg('repo');
  if (process.argv.includes('--issue') && repo && regressions.length) {
    const runUrl = process.env.GITHUB_RUN_ID ? `${process.env.GITHUB_SERVER_URL}/${repo}/actions/runs/${process.env.GITHUB_RUN_ID}` : '(local)';
    const body = regressionIssueBody({ regressions, groups, threshold, runUrl });
    const file = join(tmpdir(), `search-index-regression-${process.pid}.md`);
    writeFileSync(file, body, 'utf8');
    const open = JSON.parse(gh('issue', 'list', '--repo', repo, '--label', 'performance', '--state', 'open', '--json', 'number,body', '--limit', '100')).find((i) => String(i.body).includes(ISSUE_MARKER));
    // uma issue só: se já há uma aberta, a execução nova entra como comentário
    if (open) gh('issue', 'comment', String(open.number), '--repo', repo, '--body-file', file);
    else console.log(`Issue aberta: ${gh('issue', 'create', '--repo', repo, '--title', ISSUE_TITLE, '--label', 'performance', '--label', 'área: git-core', '--body-file', file)}`);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
