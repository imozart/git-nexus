// Avisos de PR e CI (#313), contra um GitHub simulado (o mesmo do selo, hosting-selo.mjs). O harness registra as notificações e o contador do
// ícone pedidos pela página (window.__notifyCalls, window.__attentionCalls) e simula o clique na notificação (window.__clickNotification).
// Confere: desligado por padrão; ligar nas Configurações manda um aviso de exemplo; cada mudança avisa uma vez; leitura igual não avisa;
// no máximo um aviso por minuto (o resto sai junto); o ponto na aba e o texto para o leitor de tela; ver o repositório limpa o ponto;
// o modo silencioso; o clique na notificação abre o repositório e os detalhes do selo.
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { connect, git, lit, mkRepo, sleep, tmpRoot } from '../lib.mjs';

const OUT = process.argv[2];
const report = {};
process.on('exit', () => console.log(JSON.stringify(report, null, 2)));
const t = await connect(OUT, report);
await t.ev(`localStorage.setItem('gitnexus.locale', 'pt-BR'); localStorage.setItem('gitnexus.autoFetch', '0'); localStorage.removeItem('gitnexus.ciAlerts'); localStorage.removeItem('gitnexus.ciAlertsQuiet'); localStorage.removeItem('gitnexus.ciAlertsLog')`);

// ---- o provedor simulado ----------------------------------------------------------------------------------------------------------------------------------
const SHA = 'c'.repeat(40);
const S = { pulls: [], reviews: [], runs: [], threads: [] };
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
  req.on('data', () => {});
  req.on('end', () => {
    const u = req.url;
    const send = (data, status = 200) => {
      const body = JSON.stringify(data);
      const etag = `"${createHash('sha1').update(body).digest('hex')}"`;
      if (status === 200 && req.headers['if-none-match'] === etag) {
        res.writeHead(304, { ETag: etag });
        return res.end();
      }
      res.writeHead(status, { 'Content-Type': 'application/json', ...(status === 200 ? { ETag: etag } : {}) });
      res.end(body);
    };
    if (req.headers.authorization !== 'Bearer tok-gh') return send({ message: 'Bad credentials' }, 401);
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
const root = tmpRoot('gn-avisos-');
const R = mkRepo(root, 'avisos', { files: { 'a.txt': 'a\n' } });
git(R, 'config', 'core.fsmonitor', 'false');
git(R, 'remote', 'add', 'origin', `http://${host}/dono/repo.git`);
git(R, 'update-ref', 'refs/remotes/origin/main', 'HEAD');
git(R, 'switch', '-q', '-c', 'feat/tela');
git(R, 'update-ref', 'refs/remotes/origin/feat/tela', 'HEAD');

const P = '.core__pane:not([style*="display: none"]) ';
const q = (sel) => `document.querySelector(${lit(P + sel)})`;
const notes = () => t.ev(`window.__notifyCalls.map((n) => ({ title: n.title, body: n.body, action: n.action ?? null }))`);
const attention = () => t.ev(`window.__attentionCalls.at(-1) ?? null`);
const dot = () =>
  t.ev(`(() => { const d = document.querySelector('[data-testid="tab-dot"]'); if (!d) return null; const tab = d.closest('[role="tab"]'); return { tone: d.dataset.tone, sr: tab.querySelector('.gn-tab__sr')?.textContent ?? '', name: tab.innerText.replace(/\\s+/g, ' ').trim() }; })()`);
const openDialog = async () => {
  await t.ev(`${q('[data-testid="prb"]')}.click()`);
  await t.until(`document.querySelector('[data-testid="prd"]')`, 5000);
  await sleep(200);
};
const closeDialog = async () => {
  await t.ev(`document.querySelector('[data-testid="prd-close"]').click()`);
  await sleep(250);
};
/** Muda o provedor e pede "Atualizar" pelos detalhes do selo. */
const setState = async (fn) => {
  fn();
  await openDialog();
  await t.ev(`document.querySelector('[data-testid="prd-refresh"]').click()`);
  await t.until(`!document.querySelector('[data-testid="prd-refresh"]').disabled && /Atualizado/.test(document.querySelector('[data-testid="prd"]').innerText)`, 15000);
  await sleep(300);
  await closeDialog();
};
// a janela vai para o segundo plano / volta (o app escuta os eventos da janela)
const blur = () => t.ev(`window.dispatchEvent(new Event('blur'))`);
const focus = () => t.ev(`window.dispatchEvent(new Event('focus'))`);
const openAlertSettings = async () => {
  await t.ev(`document.querySelector('[data-testid="settings-open"]').click()`);
  await t.until(`document.querySelector('[data-section="alerts"]')`, 5000);
  await t.ev(`document.querySelector('[data-section="alerts"]').click()`);
  await t.until(`document.querySelector('[data-testid="alerts-on"]')`, 5000);
  await sleep(200);
};
const closeSettings = async () => {
  await t.key('Escape'); // a página de configurações volta à tela anterior
  await sleep(300);
};

// ---- abre com a CI rodando: a primeira leitura é só o ponto de partida ------------------------------------------------------------------------------------
S.pulls = [pull()];
S.runs = [{ name: 'build', status: 'in_progress', conclusion: null }];
await t.ev(`window.gitNexus.hostingSaveToken(${lit(R)}, 'tok-gh', 'github')`);
t.check('o repositório abriu', (await t.openRepo(R, 'avisos')) || (await t.openRepo(R, 'avisos')));
await t.until(`${q('[data-testid="prb"]')}`, 20000);
t.check('a primeira leitura não avisa', (await notes()).length === 0, await notes());

// ---- desligado por padrão: a mudança não avisa nem marca a aba ---------------------------------------------------------------------------------------------
await blur();
await setState(() => {
  S.runs = [{ name: 'build', status: 'completed', conclusion: 'success' }];
});
t.check('desligado por padrão: a CI passou e nada foi avisado', (await notes()).length === 0, await notes());
t.check('desligado por padrão: a aba fica sem ponto', (await dot()) === null, await dot());

// ---- liga nas Configurações --------------------------------------------------------------------------------------------------------------------------------
await focus();
await openAlertSettings();
t.check('a seção começa desligada, com os tipos travados', (await t.ev(`document.querySelector('[data-testid="alerts-on"]').checked`)) === false && (await t.ev(`document.querySelector('[data-setting="alerts-kinds"]').disabled`)) === true);
await t.ev(`document.querySelector('[data-testid="alerts-on"]').click()`);
await t.until(`window.__notifyCalls.length === 1`, 5000);
let n = await notes();
t.check('ligar manda um aviso de exemplo (é aí que o sistema pede permissão)', n[0]?.title === 'Avisos de PR e CI ligados' && n[0].action === null, n);
t.check('a preferência fica guardada', (await t.ev(`JSON.parse(localStorage.getItem('gitnexus.ciAlerts')).enabled`)) === true);
t.check('com os avisos ligados, os tipos destravam', (await t.ev(`document.querySelector('[data-setting="alerts-kinds"]').disabled`)) === false);
await t.shot('avisos-configuracoes');
await closeSettings();

// ---- a CI falhou: um aviso, o ponto vermelho na aba e o número no ícone ----------------------------------------------------------------------------------
await blur();
await setState(() => {
  S.runs = [{ name: 'build', status: 'completed', conclusion: 'failure' }];
});
await t.until(`window.__notifyCalls.length === 2`, 5000);
n = await notes();
const action = n[1]?.action;
t.check('a CI falhou: "CI falhou: avisos", com o branch e o PR', n[1]?.title === 'CI falhou: avisos' && n[1].body === 'Branch feat/tela · PR #5', n);
t.check('o aviso leva o que abrir no clique: o repositório e o selo', action?.target === 'prBadge' && typeof action.repoId === 'string' && action.repoId.length > 0, action);
let d = await dot();
t.check('o ponto vermelho na aba, e o nome da aba diz o aviso em palavras', d?.tone === 'danger' && d.sr === 'Aviso não visto: CI falhou' && /Aviso não visto: CI falhou/.test(d.name), d);
t.check('o leitor de tela ouve o aviso uma vez', (await t.text('[data-testid="alert-live"]')) === 'avisos: CI falhou', await t.text('[data-testid="alert-live"]'));
let a = await attention();
t.check('o ícone do app mostra 1 aviso não visto', a?.count === 1 && a.label === 'Avisos de PR e CI não vistos: 1', a);
await t.shot('avisos-aba');

// ---- leitura igual: nada novo ------------------------------------------------------------------------------------------------------------------------------
await setState(() => {});
await sleep(800);
t.check('uma leitura sem mudança não avisa de novo', (await notes()).length === 2, await notes());

// ---- duas mudanças em menos de um minuto: saem juntas, num aviso só ---------------------------------------------------------------------------------------
await setState(() => {
  S.runs = [{ name: 'build', status: 'completed', conclusion: 'success' }];
  S.reviews = [{ user: { login: 'bia' }, state: 'APPROVED' }];
  S.pulls = [pull({ updated_at: '2026-12-04T11:00:00Z' })];
});
await sleep(800);
t.check('menos de um minuto depois do último aviso: espera', (await notes()).length === 2, await notes());
t.check('enquanto isso, a aba já mostra (o mais urgente continua sendo a falha)', (await dot())?.tone === 'danger', await dot());
await t.until(`window.__notifyCalls.length === 3`, 70000);
n = await notes();
t.check('passado o minuto, um aviso só com as duas mudanças', n[2]?.title === 'Avisos de PR e CI: 2' && /CI passou: avisos \(feat\/tela\)/.test(n[2].body) && /PR aprovado: avisos \(feat\/tela\)/.test(n[2].body), n[2]);
t.check('o ícone conta os 3 avisos não vistos', (await attention())?.count === 3, await attention());

// ---- a pessoa volta para a janela, no repositório: os avisos foram vistos -----------------------------------------------------------------------------------
await focus();
await sleep(300);
t.check('ver o repositório limpa o ponto da aba', (await dot()) === null, await dot());
t.check('e zera o número no ícone', (await attention())?.count === 0, await attention());

// ---- modo silencioso: nada de notificação, mas o ponto aparece ---------------------------------------------------------------------------------------------
await openAlertSettings();
await t.ev(`document.querySelector('[data-testid="alerts-quiet-30m"]').click()`);
await sleep(200);
t.check('o modo silencioso diz até quando', /^Em silêncio até \d\d:\d\d\.$/.test((await t.text('[data-testid="alerts-quiet-state"]')) ?? ''), await t.text('[data-testid="alerts-quiet-state"]'));
await closeSettings();
await blur();
await setState(() => {
  S.reviews = [{ user: { login: 'bia' }, state: 'CHANGES_REQUESTED' }];
  S.pulls = [pull({ updated_at: '2026-12-04T12:00:00Z' })];
});
await sleep(1500);
t.check('em silêncio: a mudança não vira notificação', (await notes()).length === 3, await notes());
d = await dot();
t.check('em silêncio: o ponto na aba aparece mesmo assim', d?.tone === 'danger' && d.sr === 'Aviso não visto: mudanças pedidas', d);

// ---- a central de avisos (#418): os avisos que chegaram, o mais novo primeiro, com o não visto marcado ---------------------------------------------------
t.check('o ponto também aparece no ícone de Avisos da barra da esquerda', (await t.count('[data-testid="nav-alerts-dot"]')) === 1);
await t.ev(`document.querySelector('[data-nav="alerts"]').click()`);
await t.until(`document.querySelector('[data-testid="alerts-center"] [data-testid="alc-item"]')`, 5000);
const central = await t.ev(`[...document.querySelectorAll('[data-testid="alc-item"]')].map((b) => b.dataset.kind + ':' + b.dataset.seen)`);
t.check('a central mostra os avisos desta sessão, o mais novo primeiro, e só o último ainda não visto', central.join() === 'changes:false,approved:true,ciPassed:true,ciFailed:true', central);
await t.ev(`document.querySelector('.core__tabs [role="tab"]').click()`); // volta à aba do repositório
await sleep(300);
await focus();
await openAlertSettings();
await t.ev(`document.querySelector('[data-testid="alerts-resume"]').click()`);
await sleep(200);
t.check('"Voltar a avisar" desfaz o silêncio', (await t.text('[data-testid="alerts-quiet-state"]')) === 'Avisando normalmente.' && (await t.ev(`localStorage.getItem('gitnexus.ciAlertsQuiet')`)) === null);
await closeSettings();

// ---- clique na notificação: abre o repositório e os detalhes do selo -------------------------------------------------------------------------------------
await t.ev(`document.querySelector('[data-nav="repos"]').click()`); // a tela inicial (item da barra da esquerda, #408)
await sleep(400);
t.check('estava na tela inicial', (await t.ev(`!!${q('[data-testid="prb"]')}`)) === false);
await t.ev(`window.__clickNotification(JSON.parse(${lit(JSON.stringify(action))}))`);
await t.until(`document.querySelector('[data-testid="prd"]')`, 10000);
t.check('o clique abre o repositório e os detalhes do selo', (await t.ev(`!!${q('[data-testid="prb"]')}`)) === true && (await t.ev(`!!document.querySelector('[data-testid="prd"]')`)) === true);
t.check('os detalhes deixam escolher os avisos deste repositório', /Avisos deste repositório\s*seguir o padrão/.test((await t.text('[data-testid="prd-alerts"]')) ?? ''), await t.text('[data-testid="prd-alerts"]'));
await t.shot('avisos-clique');
await closeDialog();

const appErrors = t.errors().filter((e) => !/favicon/.test(String(e)));
t.check('sem erros na página', appErrors.length === 0, appErrors);
t.close();
