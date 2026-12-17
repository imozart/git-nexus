// Ferramentas › PRs e CI no estilo novo (#416, parte 2), contra um GitHub simulado (servidor local que imita a API, como em hosting-selo.mjs).
// A lista com o selo de CI, o de revisão ("aprovado", "1 de 2 revisões", "mudanças pedidas", "rascunho") e os avatares de quem revisa; os filtros
// Abertos/Mergeados e Todos/Meus/Para eu revisar; o detalhe ao lado com as revisões, o conflito com a base e os checks com a duração; teclado; criar e
// voltar; tema claro.
import { createServer } from 'node:http';
import { connect, git, lit, mkRepo, sleep, tmpRoot } from '../lib.mjs';

const OUT = process.argv[2];
const report = {};
process.on('exit', () => console.log(JSON.stringify(report, null, 2)));
const t = await connect(OUT, report);
await t.ev(`localStorage.setItem('gitnexus.locale', 'pt-BR'); localStorage.setItem('gitnexus.autoFetch', '0'); localStorage.setItem('gitnexus.toolsSection', 'hosting')`);

// ---- o provedor simulado ----------------------------------------------------------------------------------------------------------------------------------
let host = '';
const sha = (c) => c.repeat(40);
const pull = (number, title, author, ref, c, over = {}) => ({
  number, title, user: { login: author }, state: 'open', draft: false, head: { ref, sha: sha(c) }, base: { ref: 'main' },
  html_url: `http://${host}/dono/repo/pull/${number}`, created_at: '2026-12-10T10:00:00Z', updated_at: '2026-12-16T10:00:00Z',
  mergeable: true, mergeable_state: 'clean', requested_reviewers: [], ...over,
});
const OPEN = () => [
  pull(42, 'feat(relatorios): filtro por região', 'ana', 'feat/relatorio-vendas', 'a'),
  pull(41, 'fix: timeout do gateway', 'bruno', 'fix/timeout', 'b', { requested_reviewers: [{ login: 'ana' }] }),
  pull(39, 'feat(checkout): Pix com QR', 'ana', 'feat/checkout-pix', 'c', { mergeable: false, mergeable_state: 'dirty' }),
  pull(36, 'docs: guia do time', 'eduarda', 'docs/guia', 'e', { draft: true }),
];
const CLOSED = () => [pull(30, 'feat: extrato em CSV', 'carla', 'feat/csv', 'f', { state: 'closed', merged_at: '2026-12-01T10:00:00Z' })];
const REVIEWS = {
  42: [{ user: { login: 'carla' }, state: 'APPROVED' }, { user: { login: 'davi' }, state: 'APPROVED' }],
  41: [{ user: { login: 'carla' }, state: 'APPROVED' }],
  39: [{ user: { login: 'beto' }, state: 'CHANGES_REQUESTED' }],
  36: [],
};
const run = (name, status, conclusion, secs) => ({ name, status, conclusion, html_url: `http://${host}/dono/repo/actions/runs/${name}`, started_at: '2026-12-16T10:00:00Z', completed_at: secs === null ? null : new Date(Date.parse('2026-12-16T10:00:00Z') + secs * 1000).toISOString() });
const RUNS = {
  a: [run('build', 'completed', 'success', 150), run('testes', 'completed', 'success', 252), run('lint', 'completed', 'success', 38)],
  b: [run('build', 'in_progress', null, null)],
  c: [run('build', 'completed', 'success', 140), run('testes', 'completed', 'failure', 95)],
  e: [],
  f: [run('build', 'completed', 'success', 120)],
};
const server = createServer((req, res) => {
  const u = req.url;
  const send = (data, status = 200) => {
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(data));
  };
  if (req.headers.authorization !== 'Bearer tok-gh') return send({ message: 'Bad credentials' }, 401);
  const gh = '/api/v3/repos/dono/repo';
  if (u === '/api/v3/user') return send({ login: 'ana' });
  if (u.startsWith(`${gh}/pulls?`)) return send(/state=closed/.test(u) ? CLOSED() : /head=/.test(u) ? [] : OPEN());
  const pr = /^\/api\/v3\/repos\/dono\/repo\/pulls\/(\d+)(\/reviews)?/.exec(u);
  if (pr) return pr[2] ? send(REVIEWS[pr[1]] ?? []) : send([...OPEN(), ...CLOSED()].find((p) => String(p.number) === pr[1]) ?? {});
  const cr = /\/commits\/(\w)\w*\/check-runs/.exec(u);
  if (cr) return send({ check_runs: RUNS[cr[1]] ?? [] });
  if (/\/commits\/\w+\/status$/.test(u)) return send({ statuses: [] });
  if (u === '/api/graphql') return send({ data: { repository: { pullRequest: { reviewThreads: { nodes: [] } } } } });
  return send({ message: 'Not Found' }, 404);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
host = `127.0.0.1:${server.address().port}`;
process.on('exit', () => server.close());

const root = tmpRoot('gn-prs-');
const R = mkRepo(root, 'api-pedidos', { files: { 'a.txt': 'a\n' } });
git(R, 'config', 'core.fsmonitor', 'false');
git(R, 'remote', 'add', 'origin', `http://${host}/dono/repo.git`);
git(R, 'update-ref', 'refs/remotes/origin/main', 'HEAD');

await t.ev(`window.gitNexus.addRepositoryPath(${lit(R)})`);
await t.ev(`window.gitNexus.hostingSaveToken(${lit(R)}, 'tok-gh', 'github')`);
await t.ev('location.reload()');
await t.until(`document.querySelectorAll('li.repo').length >= 1`, 20000);
await t.until(`[...document.querySelectorAll('li.repo')].every((r) => !/carregando/i.test(r.textContent))`, 30000);
await t.ev(`document.querySelector('li.repo .repo__btns button').click()`);
await t.until(`document.querySelector('.rv__btns')`, 20000);
await t.ev(`[...document.querySelectorAll('[data-testid="repo-view-tab"]')].find((b) => /Ferramentas/.test(b.textContent))?.click()`);
await t.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
const P = '.core__pane:not([style*="display: none"]) ';
const q = (js) => t.ev(`(() => { ${js} })()`);
await t.until(`document.querySelector(${lit(P + '[role="tab"][data-tool="hosting"]')})`, 15000);
await t.ev(`document.querySelector(${lit(P + '[role="tab"][data-tool="hosting"]')}).click()`);
await t.need(`document.querySelectorAll(${lit(P + '[data-testid="hp-item"]')}).length === 4`, 20000, 'os 4 PRs abertos');
// as revisões e o CI chegam em segundo plano
await t.until(`document.querySelectorAll(${lit(P + '[data-testid="hp-ci"]')}).length === 4 && document.querySelectorAll(${lit(P + '[data-testid="hp-review"]')}).length === 4`, 20000);
await sleep(400);

const rows = () => q(`return [...document.querySelectorAll(${lit(P + '[data-testid="hp-item"]')})].map((r) => ({ n: Number(r.dataset.number), ci: r.querySelector('[data-testid="hp-ci"]')?.textContent.trim() ?? '', rv: r.querySelector('[data-testid="hp-review"]')?.textContent.trim() ?? '', avs: r.querySelectorAll('[data-testid="hp-avatars"] .av').length, on: r.getAttribute('aria-selected') === 'true' }))`);
t.check('o título diz Pull requests e CI e a conta conectada', (await t.text(P + '[data-testid="hosting-panel"] h2')) === 'Pull requests e CI' && /conectado como ana/.test((await t.text(P + '[data-testid="hp-where"]')) ?? ''));
t.check('"Abertos 4" no filtro de situação', /Abertos 4/.test((await t.text(P + '[data-testid="hp-state"]')) ?? ''));
let r = await rows();
const by = Object.fromEntries(r.map((x) => [x.n, x]));
t.check('o selo de CI de cada um', by[42]?.ci === 'CI passou' && by[41]?.ci === 'CI rodando' && by[39]?.ci === 'CI falhou' && by[36]?.ci === 'sem CI', r);
t.check('o selo de revisão de cada um', by[42]?.rv === 'aprovado' && by[41]?.rv === '1 de 2 revisões' && by[39]?.rv === 'mudanças pedidas' && by[36]?.rv === 'rascunho', r);
t.check('os avatares de quem revisa', by[42]?.avs === 2 && by[41]?.avs === 2 && by[39]?.avs === 1 && by[36]?.avs === 0, r);
t.check('o primeiro vem escolhido', by[42]?.on === true);

const detail = () => t.text(P + '[data-testid="hp-detail"]');
let d = (await detail()) ?? '';
t.check('o detalhe: número, título, branches, autor e "sem conflito com a base"', /PR #42/.test(d) && /filtro por região/.test(d) && /feat\/relatorio-vendas → main/.test(d) && /por ana/.test(d) && /sem conflito com a base/.test(d), d);
const people = await q(`return [...document.querySelectorAll(${lit(P + '[data-testid="hp-reviewers"] li')})].map((l) => l.innerText.replace(/\\s+/g, ' ').trim())`);
t.check('as revisões: carla e davi aprovaram', JSON.stringify(people) === JSON.stringify(['CA carla aprovado', 'DA davi aprovado']) || (people.length === 2 && people.every((p) => /aprovado/.test(p))), people);
const checks = await q(`return [...document.querySelectorAll(${lit(P + '[data-testid="hp-checks"] li')})].map((l) => l.innerText.replace(/\\s+/g, ' ').trim())`);
t.check('os checks com a duração e o Log', checks.length === 3 && /build 2 min 30 s Log/.test(checks[0]) && /testes 4 min 12 s Log/.test(checks[1]) && /lint 38 s Log/.test(checks[2]), checks);
t.check('"Checks · todos passaram"', /Checks · todos passaram/i.test(d));
await t.shot('prs-novo');

// teclado: seta para baixo escolhe o próximo
await t.ev(`document.querySelector(${lit(P + '[data-testid="hp-item"][data-number="42"]')}).focus()`);
await t.key('ArrowDown');
await t.key('ArrowDown');
await sleep(300);
d = (await detail()) ?? '';
t.check('↓ ↓ leva ao #39, com o foco junto', /PR #39/.test(d) && (await t.ev(`document.activeElement?.dataset.number`)) === '39');
t.check('no #39: conflito com a base e 1 check falhou', /com conflito com a base/.test(d) && /1 falhou/i.test(d) && /mudanças pedidas/.test(d), d);

// filtros de quem
const pickSeg = (tid, label) => q(`[...document.querySelectorAll(${lit(P + `[data-testid="${tid}"] button, ` + P + `[data-testid="${tid}"] [role="radio"]`)})].find((b) => b.textContent.trim().startsWith(${lit(label)})).click(); return true`);
await pickSeg('hp-who', 'Meus');
await sleep(300);
t.check('"Meus": os dois da ana', JSON.stringify((await rows()).map((x) => x.n)) === '[42,39]');
await pickSeg('hp-who', 'Para eu revisar');
await sleep(300);
t.check('"Para eu revisar": o que espera a revisão da ana', JSON.stringify((await rows()).map((x) => x.n)) === '[41]');
await pickSeg('hp-who', 'Todos');
await sleep(200);

// Mergeados
await pickSeg('hp-state', 'Mergeados');
await t.until(`document.querySelectorAll(${lit(P + '[data-testid="hp-item"]')}).length === 1`, 15000);
await sleep(500);
r = await rows();
t.check('"Mergeados" lista o #30, com o selo mergeado', r.length === 1 && r[0].n === 30 && /mergeado/.test((await t.text(P + '[data-testid="hp-item"]')) ?? ''), r);
t.check('mergeado não mostra as revisões', /Só os abertos mostram as revisões/.test((await detail()) ?? ''));
await pickSeg('hp-state', 'Abertos');
await t.until(`document.querySelectorAll(${lit(P + '[data-testid="hp-item"]')}).length === 4`, 15000);

// copiar o link e criar
await t.ev(`document.querySelector(${lit(P + '[data-testid="hp-copy"]')}).click()`);
await t.until(`/Link copiado/.test(document.querySelector(${lit(P + '[data-testid="hosting-panel"]')}).textContent)`, 5000);
t.check('"Copiar link" confirma', /Link copiado/.test((await t.text(P + '[data-testid="hosting-panel"]')) ?? ''));
await t.ev(`document.querySelector(${lit(P + '[data-testid="hp-create"]')}).click()`);
await t.until(`document.querySelector(${lit(P + '.hp__form')})`, 10000);
t.check('"Criar PR" abre o formulário e o botão vira "Voltar à lista"', /Voltar à lista/.test((await t.text(P + '[data-testid="hp-create"]')) ?? ''));
await t.ev(`document.querySelector(${lit(P + '[data-testid="hp-create"]')}).click()`);
await t.until(`document.querySelectorAll(${lit(P + '[data-testid="hp-item"]')}).length === 4`, 10000);
t.check('e volta à lista', (await t.count(P + '.hp__form')) === 0);

// estreito: uma coluna só
await t.send('Emulation.setDeviceMetricsOverride', { width: 1100, height: 800, deviceScaleFactor: 1, mobile: false });
await sleep(500);
t.check('estreito, o detalhe vai para baixo da lista', (await q(`const l = document.querySelector(${lit(P + '.hp__list')}).getBoundingClientRect(); const d = document.querySelector(${lit(P + '[data-testid="hp-detail"]')}).getBoundingClientRect(); return d.top >= l.bottom - 1`)) === true);
await t.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });

// tema claro
await t.ev(`localStorage.setItem('gitnexus.theme', 'light'); location.reload()`);
await t.until(`document.querySelector('li.repo') || document.querySelector(${lit(P + '[data-testid="hp-item"]')})`, 20000);
await sleep(500);
if (!(await t.ev(`!!document.querySelector(${lit(P + '[data-testid="hp-item"]')})`))) {
  await t.ev(`document.querySelector('li.repo .repo__btns button')?.click()`);
  await t.until(`document.querySelector('.rv__btns')`, 20000);
  await t.ev(`[...document.querySelectorAll('[data-testid="repo-view-tab"]')].find((b) => /Ferramentas/.test(b.textContent))?.click()`);
  await t.until(`document.querySelector(${lit(P + '[role="tab"][data-tool="hosting"]')})`, 15000);
  await t.ev(`document.querySelector(${lit(P + '[role="tab"][data-tool="hosting"]')}).click()`);
}
await t.until(`document.querySelectorAll(${lit(P + '[data-testid="hp-review"]')}).length === 4`, 20000);
await sleep(500);
t.check('tema claro: a lista e o detalhe', (await t.count(P + '[data-testid="hp-item"]')) === 4 && !!(await detail()));
await t.shot('prs-claro');
await t.ev(`localStorage.setItem('gitnexus.theme', 'dark')`);

// o botão de engrenagem do painel leva às contas das Configurações (#420), já com o servidor deste repositório na lista
await t.ev(`document.querySelector(${lit(P + '[data-testid="hp-accounts"]')}).click()`);
await t.until(`document.querySelector('.core__pane:not([style*="display: none"]) [data-testid="settings-accounts"] [data-testid="acc-row"]')`, 8000);
t.check('"Todas as contas, nas Configurações" abre a seção de contas, com este servidor', (await t.ev(`[...document.querySelectorAll('[data-testid="acc-row"]')].map((r) => r.dataset.host)`)).includes(host) && (await t.ev(`document.getElementById('sd-sec-title').textContent.trim()`)) === 'Contas e integrações');
await t.key('Escape');
await sleep(300);

const errs = t.errors().filter((e) => !/favicon|Failed to fetch|ERR_CONNECTION|Failed to load resource|chrome-extension|Could not establish connection|asynchronous response/.test(String(e)));
t.check('nenhum erro da interface no console', errs.length === 0, errs);
t.close();
