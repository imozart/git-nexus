// Issues automáticas dos alertas de Security: code scanning (CodeQL), Dependabot e secret scanning. Agrupa os alertas abertos (por regra,
// por pacote ou por tipo de segredo), monta o texto das issues (no formato do formulário "Defeito") e decide o que criar, atualizar ou resolver.
// Núcleo PURO (sem rede nem `gh`); o scripts/security-alerts.mjs faz as chamadas.
// Os marcadores no corpo das issues (`code-scanning:start`, `code-scanning-rule: …`) ficam com o nome antigo de propósito: é por eles que as
// issues abertas antes da generalização continuam achadas.

export const LABEL = 'alerta-de-segurança';
/** O rótulo de antes (#317 e anteriores, só code scanning): as issues com ele continuam reconhecidas, e a automação o renomeia. */
export const LEGACY_LABEL = 'code-scanning';
export const LABEL_COLOR = '5319E7';
export const LABEL_DESCRIPTION = 'Alertas de Security (code scanning, Dependabot, segredos) acompanhados pela automação';

export const MILESTONE_BASE = 'Correção dos alertas de segurança';
export const LEGACY_MILESTONE_BASE = 'Correção dos alertas do code scanning';
export const MILESTONE_DESCRIPTION =
  'Zerar os alertas abertos de Security: code scanning (CodeQL), Dependabot e secret scanning. Marco aberto pela automação; uma issue por regra, ' +
  'pacote ou tipo de segredo, e uma de acompanhamento. Regra do marco: corrigir a causa (não descartar o alerta) e manter os testes verdes. ' +
  'Quem fecha o marco é o dono do projeto, depois da conferência.';

/**
 * As fontes. A chave do grupo leva o prefixo da fonte (a do code scanning não, para as issues antigas continuarem achadas pelo marcador).
 * `page` é o caminho em /security/ e entra na URL de cada alerta.
 */
export const SOURCES = {
  code: { name: 'code scanning (CodeQL)', page: 'code-scanning', prefix: '' },
  dependabot: { name: 'Dependabot', page: 'dependabot', prefix: 'dependabot:' },
  secret: { name: 'secret scanning', page: 'secret-scanning', prefix: 'secret:' },
};
export const sourceOfKey = (key) => (String(key).startsWith('dependabot:') ? 'dependabot' : String(key).startsWith('secret:') ? 'secret' : 'code');

export const START = '<!-- code-scanning:start -->';
export const END = '<!-- code-scanning:end -->';
export const TRACKING_MARKER = '<!-- code-scanning-tracking -->';
export const ruleMarker = (ruleId) => `<!-- code-scanning-rule: ${ruleId} -->`;

const SEVERITY_ORDER = ['critical', 'high', 'medium', 'low', 'warning', 'error', 'note'];
const rank = (s) => {
  const i = SEVERITY_ORDER.indexOf(s ?? '');
  return i === -1 ? SEVERITY_ORDER.length : i;
};

/** Uma linha só, sem quebras, crases nem `<` (uma mensagem com `<!--` abriria um comentário HTML e engoliria o resto da issue), cortada em `max` caracteres. */
export function oneLine(text, max = 140) {
  const s = String(text ?? '').replace(/\s+/g, ' ').replace(/`/g, "'").replace(/</g, '&lt;').trim();
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

/** Número do alerta a partir da URL (…/security/code-scanning/42, …/security/dependabot/3, …/security/secret-scanning/1). */
export const alertNumberFromUrl = (url) => Number(/\/security\/(?:code-scanning|dependabot|secret-scanning)\/(\d+)/.exec(String(url))?.[1]) || null;

/**
 * Normaliza um alerta da API para o que o texto usa. `source`: 'code' (`GET /code-scanning/alerts`), 'dependabot' (`GET /dependabot/alerts`)
 * ou 'secret' (`GET /secret-scanning/alerts`). Do segredo só entram o tipo e o link: o valor nunca vai para a issue.
 */
export function normalizeAlert(a, source = 'code') {
  if (source === 'dependabot') {
    const pkg = a.dependency?.package ?? {};
    const adv = a.security_advisory ?? {};
    const fixed = a.security_vulnerability?.first_patched_version?.identifier;
    return {
      source,
      number: a.number,
      url: a.html_url,
      ruleId: `dependabot:${pkg.ecosystem ?? 'pacote'}/${pkg.name ?? 'desconhecido'}`,
      ruleName: pkg.name ?? '',
      severity: adv.severity ?? a.security_vulnerability?.severity ?? '',
      path: a.dependency?.manifest_path ?? '',
      line: 0,
      message: oneLine(`${adv.ghsa_id ?? ''} ${adv.summary ?? ''}${fixed ? ` (corrigido na ${fixed})` : ' (sem versão corrigida)'}`.trim()),
    };
  }
  if (source === 'secret') {
    return {
      source,
      number: a.number,
      url: a.html_url,
      ruleId: `secret:${a.secret_type ?? 'desconhecido'}`,
      ruleName: a.secret_type_display_name ?? a.secret_type ?? '',
      severity: 'critical',
      path: '',
      line: 0,
      message: oneLine(`${a.secret_type_display_name ?? a.secret_type ?? 'segredo'}${a.validity && a.validity !== 'unknown' ? ` (${a.validity === 'active' ? 'ainda válido' : 'inativo'})` : ''}`),
    };
  }
  const loc = a.most_recent_instance?.location ?? {};
  return {
    source: 'code',
    number: a.number,
    url: a.html_url,
    ruleId: a.rule?.id ?? 'regra-desconhecida',
    ruleName: a.rule?.name ?? '',
    severity: a.rule?.security_severity_level ?? a.rule?.severity ?? '',
    path: loc.path ?? '',
    line: loc.start_line ?? 0,
    message: oneLine(a.most_recent_instance?.message?.text ?? a.rule?.description ?? ''),
  };
}

/** Agrupa os alertas por regra: mais grave primeiro e, empatando, pelo identificador da regra. */
export function groupAlerts(alerts) {
  const byRule = new Map();
  // já normalizado (tem `source`) ou cru do code scanning
  for (const a of alerts.map((x) => (x.source && x.ruleId ? x : normalizeAlert(x)))) {
    const g = byRule.get(a.ruleId) ?? { source: a.source, ruleId: a.ruleId, ruleName: a.ruleName, severity: a.severity, alerts: [] };
    if (rank(a.severity) < rank(g.severity)) g.severity = a.severity;
    g.alerts.push(a);
    byRule.set(a.ruleId, g);
  }
  for (const g of byRule.values()) g.alerts.sort((x, y) => x.number - y.number);
  return [...byRule.values()].sort((x, y) => rank(x.severity) - rank(y.severity) || x.ruleId.localeCompare(y.ruleId));
}

/** Título da issue do grupo. O do code scanning é o de sempre (as issues antigas são achadas pelo marcador, não pelo título). */
export function ruleIssueTitle(ruleId, group) {
  const source = sourceOfKey(ruleId);
  if (source === 'dependabot') return `bug: vulnerabilidade na dependência ${group?.ruleName || ruleId.split('/').pop()} (Dependabot)`;
  if (source === 'secret') return `bug: segredo exposto no repositório (${group?.ruleName || ruleId.slice('secret:'.length)})`;
  return `bug: alertas ${ruleId} no code scanning`;
}

/** Linha de um alerta dentro do bloco gerenciado. */
export function alertLine(a, done = false) {
  const where = a.path ? ` · \`${a.line ? `${a.path}:${a.line}` : a.path}\`` : '';
  return `- [${done ? 'x' : ' '}] ${a.url}${where} · ${a.message}`;
}

/** Extrai o bloco gerenciado (entre os marcadores) de um corpo, ou '' se não houver. */
export function readBlock(body) {
  const s = String(body ?? '');
  const i = s.indexOf(START);
  const j = s.indexOf(END);
  return i !== -1 && j > i ? s.slice(i + START.length, j).trim() : '';
}

/**
 * Bloco com os alertas: os abertos desmarcados e, dos que já estavam listados e não estão mais abertos
 * (corrigidos ou dispensados), a linha antiga marcada como feita.
 */
export function renderAlertBlock(openAlerts, previousBlock = '') {
  const open = new Set(openAlerts.map((a) => a.number));
  const lines = openAlerts.map((a) => alertLine(a));
  for (const line of previousBlock.split('\n')) {
    const n = alertNumberFromUrl(line);
    if (n && !open.has(n) && /^- \[[ x]\]/.test(line)) lines.push(line.replace(/^- \[ \]/, '- [x]'));
  }
  return lines.join('\n');
}

/** Troca só o bloco gerenciado do corpo (o resto, que a pessoa pode ter editado, fica como está). */
export function replaceBlock(body, block) {
  const s = String(body ?? '');
  const i = s.indexOf(START);
  const j = s.indexOf(END);
  const wrapped = `${START}\n${block}\n${END}`;
  if (i === -1 || j < i) return `${s.trimEnd()}\n\n${wrapped}\n`;
  return `${s.slice(0, i)}${wrapped}${s.slice(j + END.length)}`;
}

const SEVERITY_PT = { critical: 'crítica', high: 'alta', medium: 'média', low: 'baixa', error: 'erro', warning: 'aviso', note: 'nota' };
export const severityPt = (s) => SEVERITY_PT[s] ?? (s || 'não informada');

/** O que muda no texto da issue conforme a fonte. */
function sourceText(group, repo) {
  const n = group.alerts.length;
  const alerts = `${n} alerta${n === 1 ? '' : 's'} aberto${n === 1 ? '' : 's'}`;
  const source = group.source ?? sourceOfKey(group.ruleId);
  if (source === 'dependabot') {
    const pkg = group.ruleName || group.ruleId;
    return {
      what: `O Dependabot mantém ${alerts} da dependência \`${pkg}\`, severidade ${severityPt(group.severity)}.`,
      all: `https://github.com/${repo}/security/dependabot?q=is%3Aopen+package%3A${encodeURIComponent(pkg)}`,
      steps: ['Abrir os alertas abaixo (Security → Dependabot)', 'Ver a versão corrigida e quem traz a dependência (`pnpm why ' + pkg + '`)'],
      expect: 'Nenhum alerta aberto desta dependência: atualizar quem a traz ou, se a dependência for indireta e ainda não houver versão nova, fixar a corrigida em `pnpm.overrides`, com os testes verdes. Descartar o alerta só vale com o motivo registrado (por exemplo, código que o app nunca executa).',
    };
  }
  if (source === 'secret') {
    return {
      what: `O secret scanning mantém ${alerts} do tipo \`${group.ruleName || group.ruleId}\`. O valor do segredo não aparece aqui: só no alerta.`,
      all: `https://github.com/${repo}/security/secret-scanning`,
      steps: ['Abrir os alertas abaixo (Security → Secret scanning)', 'Ver onde o segredo aparece no histórico'],
      expect: 'Nenhum segredo exposto: **primeiro revogar** o segredo no provedor (ele já é público), depois trocar onde é usado e fechar o alerta como revogado. Tirar do histórico do Git não basta.',
    };
  }
  return {
    what: `O code scanning (CodeQL) mantém ${alerts} da regra \`${group.ruleId}\`${group.ruleName ? ` (${group.ruleName})` : ''}, severidade ${severityPt(group.severity)}.`,
    all: `https://github.com/${repo}/security/code-scanning?query=is%3Aopen+rule%3A${encodeURIComponent(group.ruleId)}`,
    steps: ['Abrir os alertas abaixo (Security → Code scanning)', 'Ver o arquivo e a linha de cada um'],
    expect: 'Nenhum alerta aberto desta regra. A correção deve tratar a causa; descartar o alerta só vale como último recurso, com o motivo registrado.',
  };
}

/** Corpo da issue de um grupo, na ordem e com os títulos do formulário "Defeito" (.github/ISSUE_TEMPLATE/bug.yml). */
export function ruleIssueBody({ group, repo, version }) {
  const t = sourceText(group, repo);
  return [
    '### O que aconteceu',
    '',
    t.what,
    '',
    `Todos: ${t.all}`,
    '',
    '### Como reproduzir',
    '',
    `1. ${t.steps[0]}`,
    `2. ${t.steps[1]}`,
    '',
    '### O que você esperava que acontecesse',
    '',
    t.expect,
    '',
    '### Versão do GitNexus',
    '',
    version,
    '',
    '### Sistema operacional',
    '',
    'Outro (descreva em "Contexto adicional")',
    '',
    '### Como você instalou',
    '',
    'Compilei do código-fonte',
    '',
    '### Versão do Git',
    '',
    '_No response_',
    '',
    '### Comandos git executados (painel de log)',
    '',
    '_No response_',
    '',
    '### Capturas de tela ou GIFs',
    '',
    '_No response_',
    '',
    '### Contexto adicional',
    '',
    'Issue aberta pela automação (`.github/workflows/security-alerts.yml`). A lista abaixo é atualizada a cada execução: o alerta que some de Security fica marcado como feito e, quando não resta nenhum, a issue é fechada.',
    '',
    'O vínculo oficial do alerta com a issue (*Relationship → Add security alert*) não tem API e fica por conta de quem for corrigir.',
    '',
    START,
    renderAlertBlock(group.alerts),
    END,
    '',
    ruleMarker(group.ruleId),
    '',
    '### Confirmações',
    '',
    '- [x] Procurei nas issues existentes e não achei o mesmo problema.',
    '- [x] Não colei senhas, tokens nem dados privados nos textos, logs e capturas.',
    '',
  ].join('\n');
}

/** Issue aberta (com o rótulo) que acompanha a regra, achada pelo marcador no corpo. */
export const findRuleIssue = (issues, ruleId) => issues.find((i) => String(i.body ?? '').includes(ruleMarker(ruleId)));
export const findTrackingIssue = (issues) => issues.find((i) => String(i.body ?? '').includes(TRACKING_MARKER));

/** Regras de uma issue de regra aberta (a que o marcador aponta), ou null. */
export const ruleOf = (issue) => /<!-- code-scanning-rule: (.+?) -->/.exec(String(issue.body ?? ''))?.[1] ?? null;

/**
 * Decide o que fazer: criar a issue de grupos novos, atualizar a lista das que já têm issue aberta e resolver
 * (comentar e fechar) as issues cujo alerta não está mais aberto. `unavailable`: fontes que não deu para ler nesta execução (sem permissão,
 * fora do ar); as issues delas não são resolvidas, porque "não consegui ler" não é "não há alertas".
 */
export function planSync(alerts, issues, unavailable = []) {
  const groups = groupAlerts(alerts);
  const ruleIssues = issues.filter((i) => ruleOf(i) && !unavailable.includes(sourceOfKey(ruleOf(i))));
  const seen = new Set(groups.map((g) => g.ruleId));
  return {
    groups,
    create: groups.filter((g) => !findRuleIssue(ruleIssues, g.ruleId)),
    update: groups.flatMap((g) => {
      const issue = findRuleIssue(ruleIssues, g.ruleId);
      return issue ? [{ issue, group: g }] : [];
    }),
    resolve: ruleIssues.filter((i) => !seen.has(ruleOf(i))),
  };
}

/**
 * Marco aberto da automação: o primeiro cujo título começa com a base (ou com a antiga, só do code scanning); senão, o título do novo (com a
 * data). `rename`: o título novo de um marco que ainda tem o nome antigo (a data fica).
 */
export function pickMilestone(milestones, today) {
  const open = milestones.find((m) => m.state === 'open' && (m.title.startsWith(MILESTONE_BASE) || m.title.startsWith(LEGACY_MILESTONE_BASE)));
  if (!open) return { title: `${MILESTONE_BASE} (${today})` };
  return open.title.startsWith(LEGACY_MILESTONE_BASE) ? { existing: open, rename: MILESTONE_BASE + open.title.slice(LEGACY_MILESTONE_BASE.length) } : { existing: open };
}

export const TRACKING_TITLE = 'feat: corrigir os alertas de segurança (acompanhamento)';
export const LEGACY_TRACKING_TITLE = 'feat: corrigir os alertas do code scanning (acompanhamento)';

/** Resumo por fonte, para o resumo do job no Actions: quantos alertas e se deu para ler. */
export function sourceSummary(alerts, unavailable = []) {
  return Object.entries(SOURCES).map(([id, s]) => ({
    id,
    name: s.name,
    available: !unavailable.includes(id),
    open: alerts.filter((a) => (a.source ?? 'code') === id).length,
  }));
}

/** O resumo do job em Markdown (aparece na página da execução). */
export function renderJobSummary(rows, issues) {
  const lines = ['### Alertas de segurança', '', '| Fonte | Alertas abertos |', '|---|---|'];
  for (const r of rows) lines.push(`| ${r.name} | ${r.available ? r.open : '⚠️ não lido (veja o aviso)'} |`);
  if (issues.length) lines.push('', '**Issues:**', ...issues.map((i) => `- #${i.number} · \`${i.ruleId}\` · ${i.open === 0 ? 'sem alertas abertos' : `${i.open} aberto${i.open === 1 ? '' : 's'}`}`));
  return lines.join('\n') + '\n';
}

/** Linha do acompanhamento: `- [ ] #209 · js/regra · 8 alertas abertos`. */
export const trackingLine = ({ number, ruleId, open }) =>
  `- [${open === 0 ? 'x' : ' '}] #${number} · \`${ruleId}\` · ${open === 0 ? 'sem alertas abertos' : `${open} alerta${open === 1 ? '' : 's'} aberto${open === 1 ? '' : 's'}`}`;

/** Bloco do acompanhamento: as linhas desta execução e, das execuções anteriores, as issues que não aparecem mais (feitas). */
export function renderTrackingBlock(items, previousBlock = '') {
  const known = new Set(items.map((i) => i.number));
  const lines = items.map(trackingLine);
  for (const line of previousBlock.split('\n')) {
    const n = Number(/^- \[[ x]\] #(\d+)/.exec(line)?.[1]);
    if (n && !known.has(n)) lines.push(line.replace(/^- \[ \]/, '- [x]'));
  }
  return lines.join('\n');
}

/** Corpo da issue de acompanhamento, no formato do formulário "Funcionalidade" (como as dos outros marcos). */
export function trackingIssueBody({ milestoneUrl, block }) {
  return [
    '### Qual problema isso resolve',
    '',
    'Os alertas abertos de Security (code scanning, Dependabot e secret scanning) precisam ser corrigidos. Esta issue é só o **acompanhamento**: não é fechada por PR; a automação marca cada item quando os alertas dele somem e fecha esta issue quando não resta nenhum.',
    '',
    '### Como você imagina a solução',
    '',
    'Uma issue e um PR por regra, dependência ou tipo de segredo, com base na `main` (`Closes #N`, milestone no PR). Itens:',
    '',
    START,
    block,
    END,
    '',
    '**Critério de conclusão:** Security sem alertas abertos na `main` (code scanning, Dependabot e secret scanning). Corrigir a causa; não descartar alertas.',
    '',
    '### Alternativas que você considerou',
    '',
    'Descartar os alertas: esconde o problema do painel sem corrigir o padrão.',
    '',
    '### Área do app',
    '',
    'Outra / não sei',
    '',
    '### Contexto adicional',
    '',
    `Marco: ${milestoneUrl}`,
    '',
    TRACKING_MARKER,
    '',
    '### Participação',
    '',
    '- [ ] Posso ajudar a testar uma versão beta dessa funcionalidade.',
    '- [x] Tenho interesse em implementar (abra a issue primeiro; combinamos antes do PR).',
    '',
  ].join('\n');
}
