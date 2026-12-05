// Selo de PR/MR e CI no cabeçalho (#312), contra um GitHub simulado (servidor local que imita a API e conta os pedidos):
// sem token nada aparece e nada é pedido; os estados (CI rodando, passou e aprovado, falhou e mudanças pedidas, conflito, sem PR);
// os detalhes (revisores, checks com duração, conversas, conflito, ações); teclado e região viva; ETag; token vencido e limite do
// provedor em texto; inglês.
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { connect, git, lit, mkRepo, sleep, tmpRoot } from '../lib.mjs';

const OUT = process.argv[2];
const report = {};
process.on('exit', () => console.log(JSON.stringify(report, null, 2)));
const t = await connect(OUT, report);
await t.ev(`localStorage.setItem('gitnexus.locale', 'pt-BR'); localStorage.setItem('gitnexus.autoFetch', '0')`);

// ---- o provedor simulado ----------------------------------------------------------------------------------------------------------------------------------
const SHA = 'c'.repeat(40);
let calls = [];
const S = {
  token: 'tok-gh',
  limit: null,
  pulls: [],
  reviews: [],
  runs: [],
  threads: [],
};
let host = '';
const pull = (over = {}) => ({
  number: 5,
  title: 'feat: nova tela de relatórios',
  user: { login: 'ana' },
  state: 'open',
  draft: false,
  head: { ref: 'feat/tela', sha: SHA },
  base: { ref: 'main' },
  html_url: `http://${host}/dono/repo/pull/5`,
  created_at: '2026-12-01T10:00:00Z',
  updated_at: '2026-12-04T10:00:00Z',
  mergeable: true,
  mergeable_state: 'clean',
  requested_reviewers: [],
  ...over,
});
const server = createServer((req, res) => {
  let raw = '';
  req.on('data', (d) => (raw += d));
  req.on('end', () => {
    const u = req.url;
    const send = (data, status = 200, headers = {}) => {
      const body = JSON.stringify(data);
      const etag = `"${createHash('sha1').update(body).digest('hex')}"`;
      if (status === 200 && req.method === 'GET' && req.headers['if-none-match'] === etag) {
        calls.push({ url: u, status: 304 });
        res.writeHead(304, { ETag: etag });
        return res.end();
      }
      calls.push({ url: u, status });
      res.writeHead(status, { 'Content-Type': 'application/json', ...(status === 200 ? { ETag: etag } : {}), ...headers });
      res.end(body);
    };
    if (req.headers.authorization !== `Bearer ${S.token}`) return send({ message: 'Bad credentials' }, 401);
    if (S.limit) return send({ message: 'API rate limit exceeded' }, 403, S.limit);
    const gh = '/api/v3/repos/dono/repo';
    if (u === '/api/v3/user') return send({ login: 'ana' });
    if (u.startsWith(`${gh}/pulls?`)) return send(S.pulls);
    const pr = /^\/api\/v3\/repos\/dono\/repo\/pulls\/(\d+)(\/reviews)?/.exec(u);
    if (pr) return pr[2] ? send(S.reviews) : send(S.pulls.find((p) => String(p.number) === pr[1]) ?? {}, S.pulls.length ? 200 : 404);
    if (u.includes('/check-runs')) return send({ check_runs: S.runs });
    if (/\/commits\/\w+\/status$/.test(u)) return send({ statuses: [] });
    if (u === '/api/graphql') return send({ data: { repository: { pullRequest: { reviewThreads: { nodes: S.threads } } } } });
    return send({ message: 'Not Found' }, 404);
  });
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
host = `127.0.0.1:${server.address().port}`;
process.on('exit', () => server.close());

// ---- o repositório: branch feat/tela publicada num remoto que aponta para o provedor simulado ---------------------------------------------------------
const root = tmpRoot('gn-selo-');
const R = mkRepo(root, 'selo', { files: { 'a.txt': 'a\n' } });
git(R, 'config', 'core.fsmonitor', 'false');
git(R, 'remote', 'add', 'origin', `http://${host}/dono/repo.git`);
git(R, 'update-ref', 'refs/remotes/origin/main', 'HEAD');
git(R, 'switch', '-q', '-c', 'feat/tela');
git(R, 'update-ref', 'refs/remotes/origin/feat/tela', 'HEAD');

const P = '.core__pane:not([style*="display: none"]) ';
const q = (sel) => `document.querySelector(${lit(P + sel)})`;
const badge = () => t.ev(`(() => { const b = ${q('[data-testid="prb"]')}; return b ? { text: b.innerText.replace(/\\s+/g, ' ').trim(), aria: b.getAttribute('aria-label'), level: b.dataset.level } : null; })()`);
const live = () => t.text(P + '[data-testid="prb-live"]');
const dialog = () => t.text('[data-testid="prd"]');
const openDialog = async () => {
  await t.ev(`(() => { const b = ${q('[data-testid="prb"]')}; b.focus(); b.click(); })()`);
  await t.until(`document.querySelector('[data-testid="prd"]')`, 5000);
  await sleep(200);
};
const refreshInDialog = async () => {
  await t.ev(`document.querySelector('[data-testid="prd-refresh"]').click()`);
  await t.until(`!document.querySelector('[data-testid="prd-refresh"]').disabled && /Atualizado|Updated|Limite|limit|token/i.test(document.querySelector('[data-testid="prd"]').innerText)`, 15000);
  await sleep(300);
};
const closeDialog = async () => {
  await t.ev(`document.querySelector('[data-testid="prd-close"]').click()`);
  await sleep(250);
};
/** Muda o provedor e pede "Atualizar" pelos detalhes; devolve o selo. */
const setState = async (fn) => {
  fn();
  await openDialog();
  await refreshInDialog();
  await closeDialog();
  return badge();
};

// ---- sem token: nada aparece e nada é pedido --------------------------------------------------------------------------------------------------------------
// partida a frio: a lista pode demorar na primeira abertura, então tenta de novo uma vez
t.check('o repositório abriu', (await t.openRepo(R, 'selo')) || (await t.openRepo(R, 'selo')));
await t.until(`${q('[data-testid="repo-actions"]')}`, 15000);
await sleep(2500);
t.check('sem integração (sem token): o selo não aparece', (await badge()) === null);
t.check('sem integração: nenhum pedido ao provedor', calls.length === 0, calls);

// ---- conecta a conta e reabre ----------------------------------------------------------------------------------------------------------------------------
S.pulls = [pull({ requested_reviewers: [{ login: 'bia' }] })];
S.runs = [{ name: 'build', status: 'in_progress', conclusion: null, started_at: new Date(Date.now() - 95_000).toISOString(), html_url: `http://${host}/dono/repo/runs/1` }];
S.threads = [{ isResolved: false }, { isResolved: true }];
await t.ev(`window.gitNexus.hostingSaveToken(${lit(R)}, 'tok-gh', 'github')`);
calls = [];
await t.openRepo(R, 'selo');
await t.until(`${q('[data-testid="prb"]')}`, 20000);
let b = await badge();
t.check('PR aberto com a CI rodando: "PR #5 · CI rodando"', b?.text === 'PR #5 · CI rodando' && b.level === 'open', b);
t.check('o selo é um botão com o nome completo em palavras', b?.aria === 'Pull request 5, CI rodando' && (await t.ev(`${q('[data-testid="prb"]')}.tagName`)) === 'BUTTON', b);
t.check('a primeira leitura não é anunciada', (await live()) === '', await live());
await t.shot('selo-rodando');

// ---- os detalhes ------------------------------------------------------------------------------------------------------------------------------------------
await openDialog();
let d = await dialog();
t.check('os detalhes: título, autor, destino, conflito e conversas abertas', /PR #5: feat: nova tela de relatórios/.test(d) && /Autor ana/.test(d) && /Destino main/.test(d) && /Conflito com a base não/.test(d) && /Conversas abertas 1/.test(d), d);
t.check('os revisores e o que cada um disse', (await t.text('[data-testid="prd-reviewers"]')) === 'bia ainda não revisou', await t.text('[data-testid="prd-reviewers"]'));
t.check('os checks: nome, estado e duração', /build CI rodando · \d+ min( \d+ s)? Ver log$/.test((await t.text('[data-testid="prd-checks"]')) ?? ''), await t.text('[data-testid="prd-checks"]'));
t.check('o foco vai para "Abrir no navegador" e fica preso nos detalhes', (await t.ev(`document.activeElement?.dataset.testid`)) === 'prd-open' && (await t.ev(`!!document.querySelector('[role="dialog"]')`)) === true);
await t.shot('selo-detalhes');
await t.ev(`document.querySelector('[data-testid="prd-copy"]').click()`);
await sleep(300);
t.check('copiar o link', (await t.ev(`fetch('/clipboard').then((r) => r.text())`)) === `http://${host}/dono/repo/pull/5` && /Link copiado/.test((await t.text('[data-testid="prd-note"]')) ?? ''));
await t.key('Escape');
await sleep(300);
t.check('Esc fecha e o foco volta para o selo', !(await t.ev(`!!document.querySelector('[data-testid="prd"]')`)) && (await t.ev(`document.activeElement?.dataset.testid`)) === 'prb');
// pelo teclado
await t.ev(`${q('[data-testid="prb"]')}.focus()`);
await t.key('Enter');
await sleep(400);
t.check('Enter no selo abre os detalhes', (await t.ev(`!!document.querySelector('[data-testid="prd"]')`)) === true);
await closeDialog();

// ---- ETag: sem mudança, o provedor responde 304 --------------------------------------------------------------------------------------------------------
calls = [];
await openDialog();
await refreshInDialog();
await closeDialog();
t.check('"Atualizar" sem mudança: só respostas 304 (não gasta o limite) e o GraphQL não é chamado de novo', calls.length >= 4 && calls.every((c) => c.status === 304), calls.map((c) => c.status));

// ---- CI passou e aprovado; a região viva anuncia a mudança uma vez -----------------------------------------------------------------------------------
b = await setState(() => {
  S.pulls = [pull({ updated_at: '2026-12-04T11:00:00Z' })];
  S.reviews = [{ user: { login: 'bia' }, state: 'APPROVED' }];
  S.runs = [{ name: 'build', status: 'completed', conclusion: 'success', started_at: '2026-12-04T10:00:00Z', completed_at: '2026-12-04T10:02:30Z' }];
  S.threads = [];
});
t.check('CI passou e aprovado: "PR #5 · CI passou · aprovado"', b?.text === 'PR #5 · CI passou · aprovado' && b.level === 'open', b);
t.check('a mudança é anunciada na região viva', (await live()) === 'Pull request 5, CI passou, aprovado', await live());
await t.shot('selo-passou');

// ---- problemas -------------------------------------------------------------------------------------------------------------------------------------------
b = await setState(() => {
  S.reviews = [{ user: { login: 'bia' }, state: 'CHANGES_REQUESTED' }];
  S.runs = [{ name: 'build', status: 'completed', conclusion: 'failure' }];
});
t.check('CI falhou e mudanças pedidas: nível de problema', b?.text === 'PR #5 · CI falhou · mudanças pedidas' && b.level === 'problem', b);
await t.shot('selo-falhou');
b = await setState(() => {
  S.reviews = [];
  S.runs = [{ name: 'build', status: 'completed', conclusion: 'success' }];
  S.pulls = [pull({ mergeable: false, mergeable_state: 'dirty', updated_at: '2026-12-04T12:00:00Z' })];
});
t.check('conflito com a base', b?.text === 'PR #5 · CI passou · conflito com a base' && b.level === 'problem', b);
await openDialog();
t.check('os detalhes dizem o conflito em texto', (await t.text('[data-testid="prd-conflict"]')) === 'sim: resolva antes de mesclar');
await closeDialog();

// ---- sem PR ----------------------------------------------------------------------------------------------------------------------------------------------
b = await setState(() => {
  S.pulls = [];
});
t.check('sem PR: "Sem PR · CI passou"', b?.text === 'Sem PR · CI passou' && b.level === 'none', b);
await openDialog();
t.check('sem PR: os detalhes oferecem "Criar PR"', /Sem PR para feat\/tela/.test((await dialog()) ?? '') && (await t.ev(`!!document.querySelector('[data-testid="prd-create"]')`)) === true);
await t.ev(`document.querySelector('[data-testid="prd-create"]').click()`);
await t.until(`document.querySelector('[data-testid="crd"]')`, 10000);
t.check('"Criar PR" abre o fluxo de criação com o branch atual e a base', /Criar PR: feat\/tela → main/.test((await t.text('[data-testid="crd"] h3')) ?? ''), await t.text('[data-testid="crd"] h3'));
await t.ev(`[...document.querySelectorAll('[data-testid="crd"] button')].find((b) => /Cancelar|Fechar/.test(b.textContent))?.click()`);
await sleep(300);
if (await t.ev(`!!document.querySelector('[data-testid="crd"]')`)) await t.key('Escape');
await sleep(300);

// ---- inglês ----------------------------------------------------------------------------------------------------------------------------------------------
S.pulls = [pull({ updated_at: '2026-12-04T13:00:00Z' })];
S.reviews = [{ user: { login: 'bia' }, state: 'APPROVED' }];
await t.ev(`localStorage.setItem('gitnexus.locale', 'en')`);
await t.openRepo(R, 'selo');
await t.until(`${q('[data-testid="prb"]')}`, 20000);
b = await badge();
t.check('inglês: "PR #5 · CI passed · approved"', b?.text === 'PR #5 · CI passed · approved' && b.aria === 'Pull request 5, CI passed, approved', b);
await t.ev(`localStorage.setItem('gitnexus.locale', 'pt-BR')`);
await t.openRepo(R, 'selo');
await t.until(`${q('[data-testid="prb"]')}`, 20000);

// ---- token vencido e limite do provedor: texto, sem travar -----------------------------------------------------------------------------------------------
b = await setState(() => {
  S.token = 'outro';
});
t.check('token vencido: o selo diz em texto', b?.text === 'PR e CI: token expirado, conecte de novo' && b.level === 'error', b);
await openDialog();
t.check('os detalhes mostram o erro e ainda deixam atualizar', /token expirado/.test((await t.text('[data-testid="prd-error"]')) ?? '') && (await t.ev(`!document.querySelector('[data-testid="prd-refresh"]').disabled`)) === true);
await closeDialog();
S.token = 'tok-gh';
const reset = Math.floor(Date.now() / 1000) + 30 * 60;
const time = (() => {
  const x = new Date(reset * 1000);
  return `${String(x.getHours()).padStart(2, '0')}:${String(x.getMinutes()).padStart(2, '0')}`;
})();
b = await setState(() => {
  S.limit = { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(reset) };
});
t.check('limite do provedor: "tenta de novo às HH:MM"', b?.text === `Limite do provedor: tenta de novo às ${time}` && b.level === 'error', b);
await t.shot('selo-limite');
calls = [];
S.limit = null;
await openDialog();
await t.ev(`document.querySelector('[data-testid="prd-refresh"]').click()`);
await sleep(1500);
await closeDialog();
t.check('antes da hora, "Atualizar" não manda pedido nenhum', calls.length === 0, calls);
t.check('a tela continua respondendo', (await t.ev(`!!${q('[data-testid="repo-actions"]')}`)) === true);

const appErrors = t.errors().filter((e) => !/favicon/.test(String(e)));
t.check('sem erros na página', appErrors.length === 0, appErrors);
t.close();
