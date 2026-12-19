#!/usr/bin/env node
// Transforma os alertas abertos de Security em issues: code scanning (CodeQL), Dependabot e secret scanning. Um marco, uma issue por regra,
// dependência ou tipo de segredo, e uma de acompanhamento.
//
//   node scripts/security-alerts.mjs --repo dono/repo [--dry]
//
// Usa o `gh` (no Actions já vem com GH_TOKEN; precisa de security-events: read, que cobre o code scanning e o Dependabot, e issues: write).
// O secret scanning não aceita o GITHUB_TOKEN: com ALERTS_TOKEN (um token com "Secret scanning alerts: read") ele também é lido; sem ele, a
// fonte fica de fora com um aviso, e as issues dela não são fechadas.
// Pode rodar quantas vezes quiser: a issue de cada grupo é achada pelo marcador no corpo, então não duplica; só o bloco gerenciado é reescrito.
// Type, sub-issue e "relates to" usam a API GraphQL e, se falharem, só avisam (o essencial é a issue existir no marco).

import { execFileSync } from 'node:child_process';
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  LABEL,
  LABEL_COLOR,
  LABEL_DESCRIPTION,
  LEGACY_LABEL,
  LEGACY_TRACKING_TITLE,
  MILESTONE_DESCRIPTION,
  SOURCES,
  TRACKING_TITLE,
  findTrackingIssue,
  normalizeAlert,
  pickMilestone,
  planSync,
  readBlock,
  renderAlertBlock,
  renderJobSummary,
  renderTrackingBlock,
  replaceBlock,
  ruleIssueBody,
  ruleIssueTitle,
  ruleOf,
  sourceSummary,
  trackingIssueBody,
} from './lib/security-alerts.mjs';

const arg = (name) => {
  const i = process.argv.indexOf(`--${name}`);
  return i !== -1 ? process.argv[i + 1] : undefined;
};
const run = (env, args) => execFileSync('gh', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024, env }).trim();
const gh = (...args) => run(process.env, args);
const warn = (msg) => console.warn(`::warning::${msg}`);
const graphql = (query) => JSON.parse(gh('api', 'graphql', '-H', 'GraphQL-Features: sub_issues', '-f', `query=${query}`));

let seq = 0;
function bodyFile(text) {
  const file = join(tmpdir(), `security-alert-issue-${process.pid}-${seq++}.md`);
  writeFileSync(file, text, 'utf8');
  return file;
}

/** Alertas abertos de uma fonte (a API pagina; `--jq '.[]'` devolve um objeto por linha), já normalizados. */
function openAlerts(repo, source) {
  // o secret scanning só aceita um token com a permissão dele; as outras fontes usam o GITHUB_TOKEN do job
  const env = source === 'secret' && process.env.ALERTS_TOKEN ? { ...process.env, GH_TOKEN: process.env.ALERTS_TOKEN } : process.env;
  const out = run(env, ['api', '--paginate', `repos/${repo}/${SOURCES[source].page}/alerts?state=open&per_page=100`, '--jq', '.[]']);
  return out ? out.split('\n').map((l) => normalizeAlert(JSON.parse(l), source)) : [];
}

/** As issues abertas da automação, com o rótulo novo ou o antigo (sem repetir). */
function openIssues(repo) {
  const seen = new Map();
  for (const label of [LABEL, LEGACY_LABEL]) {
    try {
      for (const i of JSON.parse(gh('issue', 'list', '--repo', repo, '--label', label, '--state', 'open', '--json', 'number,title,body,labels', '--limit', '200'))) seen.set(i.number, i);
    } catch {
      /* o rótulo ainda não existe */
    }
  }
  return [...seen.values()];
}

/** Garante o rótulo. Se só existe o antigo, renomeia (as issues vêm junto); se nenhum existe, cria. */
function ensureLabel(repo) {
  const names = JSON.parse(gh('label', 'list', '--repo', repo, '--limit', '200', '--json', 'name')).map((l) => l.name);
  if (names.includes(LABEL)) return;
  if (names.includes(LEGACY_LABEL)) gh('label', 'edit', LEGACY_LABEL, '--repo', repo, '--name', LABEL, '--description', LABEL_DESCRIPTION);
  else gh('label', 'create', LABEL, '--repo', repo, '--color', LABEL_COLOR, '--description', LABEL_DESCRIPTION);
}

/** O marco da automação: o aberto (renomeado, se tiver o nome antigo) ou, com `create`, um novo. */
function ensureMilestone(repo, today, create = true) {
  const milestones = JSON.parse(gh('api', '--paginate', `repos/${repo}/milestones?state=all&per_page=100`, '--jq', '[.[] | {number, title, state, html_url}]'));
  const pick = pickMilestone(milestones, today);
  if (pick.rename) {
    gh('api', '-X', 'PATCH', `repos/${repo}/milestones/${pick.existing.number}`, '-f', `title=${pick.rename}`, '-f', `description=${MILESTONE_DESCRIPTION}`);
    return { ...pick.existing, title: pick.rename };
  }
  if (pick.existing || !create) return pick.existing ?? null;
  return JSON.parse(gh('api', `repos/${repo}/milestones`, '-f', `title=${pick.title}`, '-f', `description=${MILESTONE_DESCRIPTION}`, '-f', 'state=open'));
}

/** Type (Bug/Task), sub-issue e "relates to"; qualquer falha vira só um aviso. */
function decorate(repo, { tracking, rule }) {
  try {
    const [owner, name] = repo.split('/');
    const types = graphql(`{repository(owner:"${owner}",name:"${name}"){issueTypes(first:20){nodes{id name}}}}`).data.repository.issueTypes.nodes;
    const typeId = (n) => types.find((t) => t.name === n)?.id;
    const idOf = (n) => JSON.parse(gh('issue', 'view', String(n), '--repo', repo, '--json', 'id')).id;
    const parent = idOf(tracking);
    if (typeId('Task')) graphql(`mutation{updateIssue(input:{id:"${parent}",issueTypeId:"${typeId('Task')}"}){issue{number}}}`);
    for (const n of rule) {
      const child = idOf(n);
      if (typeId('Bug')) graphql(`mutation{updateIssue(input:{id:"${child}",issueTypeId:"${typeId('Bug')}"}){issue{number}}}`);
      for (const m of [`addSubIssue(input:{issueId:"${parent}",subIssueId:"${child}"})`, `addRelatesTo(input:{issueId:"${parent}",relatedIssueId:"${child}"})`]) {
        try {
          graphql(`mutation{${m}{issue{number}}}`); // já ligada de uma execução anterior? o erro é esperado
        } catch {
          /* já existe */
        }
      }
    }
  } catch (e) {
    warn(`Type, sub-issues e relates to não foram aplicados: ${String(e.message).split('\n')[0]}`);
  }
}

function main() {
  const repo = arg('repo');
  if (!repo) {
    console.error('Uso: security-alerts.mjs --repo dono/repo [--dry]');
    process.exit(2);
  }
  const dry = process.argv.includes('--dry');
  const today = new Date().toISOString().slice(0, 10);
  const version = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;

  // cada fonte é lida à parte: uma que falha (sem permissão, fora do ar) vira aviso e não derruba as outras
  const alerts = [];
  const unavailable = [];
  for (const source of Object.keys(SOURCES)) {
    try {
      alerts.push(...openAlerts(repo, source));
    } catch (e) {
      unavailable.push(source);
      const hint = source === 'secret' && !process.env.ALERTS_TOKEN ? ' O secret scanning precisa do secret SECURITY_ALERTS_TOKEN (veja docs/CI.md).' : '';
      warn(`Não deu para ler os alertas de ${SOURCES[source].name}: ${String(e.message).split('\n')[0]}.${hint}`);
    }
  }

  const issues = openIssues(repo);
  const plan = planSync(alerts, issues, unavailable);
  const rows = sourceSummary(alerts, unavailable);
  const summary = { fontes: Object.fromEntries(rows.map((r) => [r.id, r.available ? r.open : 'não lida'])), criar: plan.create.map((g) => g.ruleId), atualizar: plan.update.map((u) => u.issue.number), resolver: plan.resolve.map((i) => i.number) };
  console.log(JSON.stringify(summary));
  const writeSummary = (items) => process.env.GITHUB_STEP_SUMMARY && appendFileSync(process.env.GITHUB_STEP_SUMMARY, renderJobSummary(rows, items));
  if (dry || (!plan.create.length && !plan.update.length && !plan.resolve.length)) {
    writeSummary(plan.update.map((u) => ({ number: u.issue.number, ruleId: u.group.ruleId, open: u.group.alerts.length })));
    return;
  }

  ensureLabel(repo);
  const tracking = findTrackingIssue(issues);
  // marco só quando há o que abrir (issue de grupo novo ou acompanhamento ainda inexistente); o de nome antigo é renomeado
  const milestone = ensureMilestone(repo, today, Boolean(plan.create.length || (!tracking && plan.groups.length)));
  const items = []; // { number, ruleId, open } de todos os grupos desta execução

  for (const { issue, group } of plan.update) {
    const body = replaceBlock(issue.body, renderAlertBlock(group.alerts, readBlock(issue.body)));
    if (body !== issue.body) gh('issue', 'edit', String(issue.number), '--repo', repo, '--body-file', bodyFile(body));
    items.push({ number: issue.number, ruleId: group.ruleId, open: group.alerts.length });
  }
  for (const group of plan.create) {
    const url = gh('issue', 'create', '--repo', repo, '--title', ruleIssueTitle(group.ruleId, group), '--label', 'bug', '--label', LABEL, '--milestone', milestone.title, '--body-file', bodyFile(ruleIssueBody({ group, repo, version })));
    items.push({ number: Number(url.split('/').pop()), ruleId: group.ruleId, open: group.alerts.length });
    console.log(`Issue aberta: ${url}`);
  }
  for (const issue of plan.resolve) {
    const body = replaceBlock(issue.body, renderAlertBlock([], readBlock(issue.body)));
    gh('issue', 'edit', String(issue.number), '--repo', repo, '--body-file', bodyFile(body));
    gh('issue', 'close', String(issue.number), '--repo', repo, '--reason', 'completed', '--comment', 'Nenhum alerta aberto deste item em Security (corrigidos ou dispensados). Fechada pela automação.');
    items.push({ number: issue.number, ruleId: ruleOf(issue), open: 0 });
  }

  // acompanhamento: uma issue por marco, com a lista dos grupos
  if (tracking) {
    const body = replaceBlock(tracking.body, renderTrackingBlock(items, readBlock(tracking.body)));
    if (body !== tracking.body) gh('issue', 'edit', String(tracking.number), '--repo', repo, '--body-file', bodyFile(body));
    if (tracking.title === LEGACY_TRACKING_TITLE) gh('issue', 'edit', String(tracking.number), '--repo', repo, '--title', TRACKING_TITLE);
    // só fecha com todas as fontes lidas: uma fonte não lida pode ter alertas
    if (!plan.groups.length && !unavailable.length) {
      gh('issue', 'close', String(tracking.number), '--repo', repo, '--reason', 'completed', '--comment', 'Nenhum alerta aberto em Security. O marco pode ser conferido e fechado por quem o mantém.');
    }
    decorate(repo, { tracking: tracking.number, rule: items.map((i) => i.number) });
  } else if (milestone) {
    const url = gh('issue', 'create', '--repo', repo, '--title', TRACKING_TITLE, '--label', 'enhancement', '--label', LABEL, '--milestone', milestone.title, '--body-file', bodyFile(trackingIssueBody({ milestoneUrl: milestone.html_url, block: renderTrackingBlock(items) })));
    console.log(`Acompanhamento: ${url}`);
    decorate(repo, { tracking: Number(url.split('/').pop()), rule: items.map((i) => i.number) });
  }
  writeSummary(items);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
