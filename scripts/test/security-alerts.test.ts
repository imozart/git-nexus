import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
// @ts-expect-error módulo .mjs sem tipos
import * as cs from '../lib/security-alerts.mjs';

const root = join(__dirname, '..', '..');
const read = (...p: string[]) => readFileSync(join(root, ...p), 'utf8').replace(/\r\n/g, '\n');
const formLabels = (file: string) => [...read('.github', 'ISSUE_TEMPLATE', file).matchAll(/^ {6}label: (.+)$/gm)].map((m) => m[1]!.trim());

const dep = (number: number, name: string, severity = 'medium', fixed: string | null = '7.8.6') => ({
  number,
  html_url: `https://github.com/o/r/security/dependabot/${number}`,
  dependency: { package: { ecosystem: 'npm', name }, manifest_path: 'pnpm-lock.yaml' },
  security_advisory: { ghsa_id: `GHSA-${number}`, summary: `falha em ${name}`, severity },
  security_vulnerability: { first_patched_version: fixed ? { identifier: fixed } : null },
});
const secret = (number: number, type = 'github_personal_access_token') => ({
  number,
  html_url: `https://github.com/o/r/security/secret-scanning/${number}`,
  secret_type: type,
  secret_type_display_name: 'GitHub Personal Access Token',
  secret: 'ghp_NUNCA_NA_ISSUE',
  validity: 'active',
});

const alert = (number: number, ruleId: string, severity = 'medium', path = 'a.mjs', line = 1) => ({
  number,
  html_url: `https://github.com/o/r/security/code-scanning/${number}`,
  rule: { id: ruleId, name: ruleId.split('/').pop(), security_severity_level: severity },
  most_recent_instance: { location: { path, start_line: line }, message: { text: `msg\n do  ${number}` } },
});

describe('groupAlerts', () => {
  it('agrupa por regra, ordena os alertas por número e a regra mais grave vem primeiro', () => {
    const g = cs.groupAlerts([alert(5, 'js/b', 'medium'), alert(2, 'js/a', 'high'), alert(1, 'js/b', 'medium'), alert(9, 'js/c', 'low')]);
    expect(g.map((x: { ruleId: string }) => x.ruleId)).toEqual(['js/a', 'js/b', 'js/c']);
    expect(g[1].alerts.map((a: { number: number }) => a.number)).toEqual([1, 5]);
  });

  it('a mensagem vira uma linha só e sem crases', () => {
    expect(cs.normalizeAlert(alert(3, 'js/x')).message).toBe('msg do 3');
    expect(cs.oneLine('a `b`\nc')).toBe("a 'b' c");
    expect(cs.oneLine('x'.repeat(300)).length).toBe(140);
    expect(cs.oneLine('pode conter <!-- aqui')).toBe('pode conter &lt;!-- aqui'); // nunca abre comentário HTML no corpo da issue
  });
});

describe('bloco gerenciado', () => {
  const open = cs.groupAlerts([alert(13, 'js/x', 'medium', 'p.mjs', 7), alert(14, 'js/x')])[0].alerts;

  it('lista os abertos desmarcados; o que sumiu continua listado, marcado como feito', () => {
    const first = cs.renderAlertBlock(open);
    expect(first).toContain('- [ ] https://github.com/o/r/security/code-scanning/13 · `p.mjs:7` · msg do 13');
    const next = cs.renderAlertBlock([open[1]], first);
    expect(next).toContain('- [ ] https://github.com/o/r/security/code-scanning/14');
    expect(next).toContain('- [x] https://github.com/o/r/security/code-scanning/13');
  });

  it('replaceBlock troca só o bloco e preserva o texto editado ao redor; sem bloco, acrescenta', () => {
    const body = `antes editado\n${cs.START}\nvelho\n${cs.END}\ndepois editado`;
    expect(cs.replaceBlock(body, 'novo')).toBe(`antes editado\n${cs.START}\nnovo\n${cs.END}\ndepois editado`);
    expect(cs.replaceBlock('sem bloco', 'novo')).toContain(`${cs.START}\nnovo\n${cs.END}`);
    expect(cs.readBlock(body)).toBe('velho');
    expect(cs.readBlock('nada')).toBe('');
  });
});

describe('issue da regra', () => {
  const group = cs.groupAlerts([alert(13, 'js/bad-code-sanitization'), alert(14, 'js/bad-code-sanitization')])[0];
  const body: string = cs.ruleIssueBody({ group, repo: 'o/r', version: '1.17.0' });

  it('segue os campos do formulário Defeito, na ordem', () => {
    expect([...body.matchAll(/^### (.+)$/gm)].map((m) => m[1])).toEqual(formLabels('bug.yml'));
  });

  it('traz a regra, a contagem, a versão, a lista e o marcador que a identifica', () => {
    expect(body).toContain('2 alertas abertos da regra `js/bad-code-sanitization`');
    expect(body).toContain('1.17.0');
    expect(body).toContain('/security/code-scanning/13');
    expect(cs.findRuleIssue([{ number: 7, body }], 'js/bad-code-sanitization')?.number).toBe(7);
    expect(cs.findRuleIssue([{ number: 7, body }], 'js/outra')).toBeUndefined();
    expect(cs.ruleOf({ body })).toBe('js/bad-code-sanitization');
  });

  it('o título tem o prefixo do formulário (bug: )', () => {
    expect(cs.ruleIssueTitle('js/x')).toBe('bug: alertas js/x no code scanning');
  });
});

describe('planSync', () => {
  const body = (rule: string) => cs.ruleIssueBody({ group: cs.groupAlerts([alert(1, rule)])[0], repo: 'o/r', version: '1.0.0' });

  it('regra nova cria; regra com issue aberta atualiza; issue sem alerta resolve (sem duplicar)', () => {
    const issues = [
      { number: 10, body: body('js/a') },
      { number: 11, body: body('js/gone') },
      { number: 12, body: cs.TRACKING_MARKER },
    ];
    const plan = cs.planSync([alert(1, 'js/a'), alert(2, 'js/b')], issues);
    expect(plan.create.map((g: { ruleId: string }) => g.ruleId)).toEqual(['js/b']);
    expect(plan.update.map((u: { issue: { number: number } }) => u.issue.number)).toEqual([10]);
    expect(plan.resolve.map((i: { number: number }) => i.number)).toEqual([11]); // o acompanhamento nunca é "resolvido" como regra
  });

  it('sem alertas e sem issues, não há nada a fazer', () => {
    const plan = cs.planSync([], []);
    expect([plan.create, plan.update, plan.resolve]).toEqual([[], [], []]);
  });
});

describe('marco e acompanhamento', () => {
  it('o marco antigo (só code scanning) é reaproveitado e renomeado, com a data', () => {
    const legacy = { title: `${cs.LEGACY_MILESTONE_BASE} (2026-12-15)`, state: 'open' };
    expect(cs.pickMilestone([legacy], '2027-01-01')).toEqual({ existing: legacy, rename: `${cs.MILESTONE_BASE} (2026-12-15)` });
  });

  it('reaproveita o marco aberto da automação; senão propõe um novo com a data (o título é único mesmo com marcos fechados)', () => {
    const ms = [
      { title: cs.MILESTONE_BASE, state: 'closed' },
      { title: 'Outro', state: 'open' },
    ];
    expect(cs.pickMilestone(ms, '2026-12-01')).toEqual({ title: `${cs.MILESTONE_BASE} (2026-12-01)` });
    const open = { title: `${cs.MILESTONE_BASE} (2026-12-01)`, state: 'open' };
    expect(cs.pickMilestone([...ms, open], '2027-01-01')).toEqual({ existing: open });
  });

  it('o bloco do acompanhamento marca como feita a regra sem alertas e mantém as de execuções anteriores', () => {
    const first = cs.renderTrackingBlock([
      { number: 209, ruleId: 'js/a', open: 8 },
      { number: 210, ruleId: 'js/b', open: 1 },
    ]);
    expect(first).toContain('- [ ] #209 · `js/a` · 8 alertas abertos');
    expect(first).toContain('- [ ] #210 · `js/b` · 1 alerta aberto');
    const next = cs.renderTrackingBlock([{ number: 209, ruleId: 'js/a', open: 0 }], first);
    expect(next).toContain('- [x] #209 · `js/a` · sem alertas abertos');
    expect(next).toContain('- [x] #210'); // não apareceu nesta execução: já estava resolvida
  });

  it('a issue de acompanhamento segue o formulário Funcionalidade e traz o marcador', () => {
    const body: string = cs.trackingIssueBody({ milestoneUrl: 'https://github.com/o/r/milestone/5', block: '- [ ] #1' });
    expect([...body.matchAll(/^### (.+)$/gm)].map((m) => m[1])).toEqual(formLabels('funcionalidade.yml'));
    expect(cs.findTrackingIssue([{ number: 1, body }])?.number).toBe(1);
  });
});

describe('Dependabot e secret scanning', () => {
  it('Dependabot: agrupa por dependência, com manifesto, GHSA e versão corrigida', () => {
    const alerts = [dep(5, 'semver'), dep(3, 'glob', 'high', null), dep(7, 'semver')].map((a) => cs.normalizeAlert(a, 'dependabot'));
    const g = cs.groupAlerts(alerts);
    expect(g.map((x: { ruleId: string }) => x.ruleId)).toEqual(['dependabot:npm/glob', 'dependabot:npm/semver']); // a alta vem primeiro
    expect(g[1].alerts.map((a: { number: number }) => a.number)).toEqual([5, 7]);
    const line = cs.alertLine(g[1].alerts[0]);
    expect(line).toBe('- [ ] https://github.com/o/r/security/dependabot/5 · `pnpm-lock.yaml` · GHSA-5 falha em semver (corrigido na 7.8.6)');
    expect(cs.alertLine(g[0].alerts[0])).toContain('(sem versão corrigida)');
    expect(cs.ruleIssueTitle(g[1].ruleId, g[1])).toBe('bug: vulnerabilidade na dependência semver (Dependabot)');
    const body: string = cs.ruleIssueBody({ group: g[1], repo: 'o/r', version: '1.35.0' });
    expect([...body.matchAll(/^### (.+)$/gm)].map((m) => m[1])).toEqual(formLabels('bug.yml'));
    expect(body).toContain('O Dependabot mantém 2 alertas abertos da dependência `semver`');
    expect(body).toContain('pnpm.overrides');
    expect(cs.ruleOf({ body })).toBe('dependabot:npm/semver');
  });

  it('segredo: só o tipo e o link, nunca o valor; a primeira ação é revogar', () => {
    const g = cs.groupAlerts([cs.normalizeAlert(secret(1), 'secret')])[0];
    const body: string = cs.ruleIssueBody({ group: g, repo: 'o/r', version: '1.35.0' });
    expect(body).not.toContain('ghp_NUNCA_NA_ISSUE');
    expect(body).toContain('/security/secret-scanning/1 · GitHub Personal Access Token (ainda válido)');
    expect(body).toContain('**primeiro revogar**');
    expect(g.severity).toBe('critical');
    expect(cs.ruleIssueTitle(g.ruleId, g)).toBe('bug: segredo exposto no repositório (GitHub Personal Access Token)');
  });

  it('o bloco reconhece o número dos alertas das três fontes', () => {
    expect(cs.alertNumberFromUrl('https://github.com/o/r/security/dependabot/3')).toBe(3);
    expect(cs.alertNumberFromUrl('https://github.com/o/r/security/secret-scanning/4')).toBe(4);
    const first = cs.renderAlertBlock([cs.normalizeAlert(dep(3, 'glob'), 'dependabot')]);
    expect(cs.renderAlertBlock([], first)).toContain('- [x] https://github.com/o/r/security/dependabot/3');
  });

  it('fonte não lida: as issues dela não são resolvidas (não ler não é não haver alerta)', () => {
    const g = cs.groupAlerts([cs.normalizeAlert(dep(3, 'glob'), 'dependabot')])[0];
    const issues = [{ number: 20, body: cs.ruleIssueBody({ group: g, repo: 'o/r', version: '1' }) }];
    expect(cs.planSync([], issues).resolve.map((i: { number: number }) => i.number)).toEqual([20]);
    expect(cs.planSync([], issues, ['dependabot']).resolve).toEqual([]);
  });

  it('resumo do job: contagem por fonte e o aviso da que não foi lida', () => {
    const alerts = [cs.normalizeAlert(dep(3, 'glob'), 'dependabot'), cs.normalizeAlert(alert(1, 'js/a'))];
    const rows = cs.sourceSummary(alerts, ['secret']);
    expect(rows.map((r: { id: string; open: number; available: boolean }) => [r.id, r.open, r.available])).toEqual([
      ['code', 1, true],
      ['dependabot', 1, true],
      ['secret', 0, false],
    ]);
    const md: string = cs.renderJobSummary(rows, [{ number: 9, ruleId: 'dependabot:npm/glob', open: 1 }]);
    expect(md).toContain('| Dependabot | 1 |');
    expect(md).toContain('| secret scanning | ⚠️ não lido (veja o aviso) |');
    expect(md).toContain('- #9 · `dependabot:npm/glob` · 1 aberto');
  });
});

describe('workflow security-alerts.yml', () => {
  const text = read('.github', 'workflows', 'security-alerts.yml');

  it('roda todo dia e à mão, com permissões mínimas só no job', () => {
    expect(text).toMatch(/cron: '0 10 \* \* \*'/);
    expect(text).toContain('workflow_dispatch:');
    expect(text).toMatch(/^permissions:\n {2}contents: read/m);
    expect(text).toContain('security-events: read');
    expect(text).toContain('issues: write');
  });

  it('a opção dry entra por variável de ambiente, nunca interpolada no script', () => {
    for (const line of text.split('\n').filter((l) => l.includes('security-alerts.mjs') && !l.trim().startsWith('#'))) expect(line).not.toContain('${{');
    expect(text).toMatch(/DRY: \$\{\{ inputs\.dry && '--dry' \|\| '' \}\}/);
  });

  it('o token do secret scanning vem de secret, por variável de ambiente', () => {
    expect(text).toContain('ALERTS_TOKEN: ${{ secrets.SECURITY_ALERTS_TOKEN }}');
  });

  it('o rótulo da automação (e o antigo) fica de fora do fechamento por inatividade', () => {
    const stale = read('.github', 'workflows', 'stale.yml');
    expect(stale).toMatch(/exempt-issue-labels:.*alerta-de-segurança/);
    expect(stale).toMatch(/exempt-issue-labels:.*\bcode-scanning\b/);
  });
});
