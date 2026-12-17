// Configurações › Contas e integrações (#420), contra dois provedores simulados: um GitHub Enterprise e um GitLab próprio, cada um num servidor.
// Confere: lista vazia; conectar pelo diálogo (o token é campo de senha e nunca aparece na página); a linha com a conta, o tipo de servidor, a
// versão e a validade; "vence logo" com Renovar; Testar com o token revogado (token inválido) e com o servidor de volta; Renovar; o menu "…" e
// Desconectar com confirmação; a busca das configurações e a ida ao campo; o Esc do menu e do diálogo não sai da página; em inglês.
import { createServer } from 'node:http';
import { connect, lit, sleep } from '../lib.mjs';

const OUT = process.argv[2];
const report = {};
process.on('exit', () => console.log(JSON.stringify(report, null, 2)));
const t = await connect(OUT, report);
await t.ev(`localStorage.setItem('gitnexus.locale', 'pt-BR'); localStorage.setItem('gitnexus.autoFetch', '0'); localStorage.removeItem('gitnexus.theme')`);
// recarrega: o idioma e o tema só valem na abertura, e o teste anterior da mesma parte pode ter deixado o app em inglês
await t.ev('location.reload()');
await t.until(`document.querySelector('.core')`, 15000);
await sleep(700);

// ---- os provedores simulados --------------------------------------------------------------------------------------------------------------------------
const day = 86_400_000;
const utc = (ms) => new Date(ms).toISOString().replace('T', ' ').replace(/\.\d+Z$/, ' UTC');
const accepted = new Set(['Bearer ghe-tok-1', 'gl-tok-1']);
const seen = []; // tudo que chegou aos servidores, para conferir que só o token certo foi mandado
const serve = (handler) =>
  new Promise((resolve) => {
    const s = createServer((req, res) => {
      const auth = req.headers.authorization ?? req.headers['private-token'];
      seen.push(`${req.url} ${auth ?? ''}`);
      const send = (data, status = 200, headers = {}) => {
        res.writeHead(status, { 'Content-Type': 'application/json', ...headers });
        res.end(JSON.stringify(data));
      };
      if (!accepted.has(auth)) return send({ message: 'Bad credentials' }, 401);
      handler(req.url, send);
    });
    s.listen(0, '127.0.0.1', () => resolve({ s, host: `127.0.0.1:${s.address().port}` }));
  });
const ghe = await serve((u, send) => {
  if (u === '/api/v3/user') return send({ login: 'ana-nunes' }, 200, { 'github-authentication-token-expiration': utc(Date.now() + 5.5 * day), 'x-oauth-scopes': 'repo' });
  if (u === '/api/v3/meta') return send({ installed_version: '3.12.4' });
  send({ message: 'Not Found' }, 404);
});
const gl = await serve((u, send) => {
  if (u === '/api/v4/user') return send({ username: 'anunes' });
  if (u === '/api/v4/personal_access_tokens/self') return send({ expires_at: new Date(Date.now() + 89 * day).toISOString().slice(0, 10), scopes: ['read_api'] });
  if (u === '/api/v4/version') return send({ version: '17.2.1-ee' });
  send({ message: 'Not Found' }, 404);
});

// ---- ajudas -------------------------------------------------------------------------------------------------------------------------------------------
const PAGE = '.core__pane:not([style*="display: none"]) [data-testid="settings-page"]';
const rowSel = (host) => `[data-testid="acc-row"][data-host="${host}"]`;
const row = (host) =>
  t.ev(`(() => { const r = document.querySelector(${lit(rowSel(host))}); if (!r) return null; const q = (s) => r.querySelector(s)?.textContent.trim() ?? null; return { status: r.dataset.status, badge: q('[data-testid="acc-status"]'), detail: q('[data-testid="acc-detail"]'), primary: q('[data-testid="acc-primary"]'), note: q('[data-testid="acc-note"]'), host: q('.acc__host') }; })()`);
const typeIn = async (sel, text) => {
  await t.ev(`(() => { const i = document.querySelector(${lit(sel)}); i.focus(); i.select?.(); })()`);
  await t.send('Input.insertText', { text });
  await sleep(100);
};
const openAccounts = async () => {
  await t.key(',', 2);
  await t.until(`document.querySelector(${lit(PAGE)})`, 8000);
  await t.ev(`document.querySelector('[data-section="accounts"]').click()`);
  await t.until(`document.querySelector('[data-testid="settings-accounts"]')`, 5000);
  await sleep(300);
};
const connectVia = async (kind, server, token) => {
  await t.ev(`document.querySelector('[data-testid="acc-connect"]').click()`);
  await t.until(`document.querySelector('[data-testid="acc-dialog"]')`, 5000);
  await t.ev(`[...document.querySelectorAll('[data-testid="acc-kind"] .gn-seg__opt')].find((b) => b.textContent.trim() === ${lit(kind)}).click()`);
  await sleep(100);
  await t.ev(`(() => { const i = document.querySelector('[data-testid="acc-server"]'); i.value = ''; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await typeIn('[data-testid="acc-server"]', server);
  await typeIn('[data-testid="acc-token"]', token);
  await t.ev(`document.querySelector('[data-testid="acc-send"]').click()`);
};

// ---- 1. lista vazia e a seção no menu --------------------------------------------------------------------------------------------------------------------
await openAccounts();
t.check('a seção "Contas e integrações" está no menu, depois do Git', (await t.ev(`[...document.querySelectorAll('.sd [role="tab"]')].map((x) => x.dataset.section).join('|')`)).startsWith('general|appearance|git|accounts|'));
t.check('sem conta: o aviso de lista vazia e o botão "Conectar conta"', (await t.count('[data-testid="acc-empty"]')) === 1 && (await t.text('[data-testid="acc-connect"]')) === 'Conectar conta');

// ---- 2. conectar o GitHub Enterprise pelo diálogo --------------------------------------------------------------------------------------------------------
await t.ev(`document.querySelector('[data-testid="acc-connect"]').click()`);
await t.until(`document.querySelector('[data-testid="acc-dialog"]')`, 5000);
const dlg = await t.ev(`(() => { const d = document.querySelector('[data-testid="acc-dialog"]').closest('[role="dialog"]') ?? document.querySelector('[role="dialog"][aria-modal="true"]'); return { name: document.getElementById(d.getAttribute('aria-labelledby'))?.textContent.trim(), server: document.querySelector('[data-testid="acc-server"]').value, tokenType: document.querySelector('[data-testid="acc-token"]').type, send: document.querySelector('[data-testid="acc-send"]').disabled, focus: document.activeElement?.dataset.testid }; })()`);
t.check('o diálogo tem nome, sugere github.com, o token é campo de senha e "Conectar" começa desligado', dlg.name === 'Conectar conta' && dlg.server === 'github.com' && dlg.tokenType === 'password' && dlg.send === true && dlg.focus === 'acc-server', dlg);
await t.ev(`[...document.querySelectorAll('[data-testid="acc-kind"] .gn-seg__opt')].find((b) => b.textContent.trim() === 'GitLab').click()`);
await sleep(100);
t.check('trocar para GitLab troca o servidor sugerido (gitlab.com)', (await t.ev(`document.querySelector('[data-testid="acc-server"]').value`)) === 'gitlab.com');
await t.key('Escape');
await sleep(300);
t.check('Esc fecha só o diálogo: a página continua', (await t.count('[data-testid="acc-dialog"]')) === 0 && !!(await t.ev(`document.querySelector(${lit(PAGE)})`)));

await connectVia('GitHub', `http://${ghe.host}`, 'tok-errado');
await t.until(`document.querySelector('[data-testid="acc-error"]')?.textContent.trim()`, 8000);
const wrong = await t.ev(`({ err: document.querySelector('[data-testid="acc-error"]').textContent.trim(), open: !!document.querySelector('[data-testid="acc-dialog"]') })`);
t.check('token errado: o diálogo continua aberto e diz por quê, sem repetir o token', /Token inválido/.test(wrong.err) && wrong.open && !wrong.err.includes('tok-errado'), wrong);
await t.key('Escape'); // fecha o diálogo do token errado
await sleep(300);
await connectVia('GitHub', `http://${ghe.host}`, 'ghe-tok-1');
await t.until(`document.querySelector(${lit(rowSel(ghe.host))})`, 10000);
await sleep(300);
const r1 = await row(ghe.host);
t.check('GitHub Enterprise conectado: a conta, o tipo com a versão, a criptografia e a validade na linha', r1.detail === 'ana-nunes · GitHub Enterprise 3.12.4 · token guardado com criptografia do sistema · token vence em 6 dias', r1);
t.check('vence em 6 dias: selo "vence logo" e o botão vira Renovar', r1.status === 'expiring' && r1.badge === 'vence logo' && r1.primary === 'Renovar', r1);
t.check('o aviso da linha confirma a conta', r1.note === 'Conta conectada: ana-nunes.', r1);
t.check('o token não aparece em lugar nenhum da página', await t.ev(`!document.body.innerHTML.includes('ghe-tok-1')`));

// ---- 3. o GitLab próprio ----------------------------------------------------------------------------------------------------------------------------------
await connectVia('GitLab', `http://${gl.host}`, 'gl-tok-1');
await t.until(`document.querySelector(${lit(rowSel(gl.host))})`, 10000);
await sleep(300);
const r2 = await row(gl.host);
t.check('GitLab próprio: "instância própria (GitLab 17.2.1)", validade longe e selo "conectado" com Testar', r2.detail === 'anunes · instância própria (GitLab 17.2.1) · token guardado com criptografia do sistema · token vence em 90 dias' && r2.status === 'connected' && r2.badge === 'conectado' && r2.primary === 'Testar', r2);
const order = await t.ev(`[...document.querySelectorAll('[data-testid="acc-row"]')].map((r) => r.dataset.host)`);
t.check('a lista põe primeiro quem precisa de ação (o que vence logo)', order[0] === ghe.host && order[1] === gl.host, order);
await t.shot('contas-lista');

// ---- 4. Testar: revogado, depois de volta ----------------------------------------------------------------------------------------------------------------
accepted.delete('gl-tok-1');
await t.ev(`document.querySelector(${lit(`${rowSel(gl.host)} [data-testid="acc-primary"]`)}).click()`);
await t.until(`document.querySelector(${lit(`${rowSel(gl.host)} [data-testid="acc-note"]`)})`, 8000);
await sleep(200);
const r3 = await row(gl.host);
t.check('Testar com o token revogado: "token inválido", o motivo na linha e o botão vira Renovar', r3.status === 'invalid' && r3.badge === 'token inválido' && /Token inválido/.test(r3.note ?? '') && r3.primary === 'Renovar', r3);
t.check('o aviso do teste é anunciado (role=status)', await t.ev(`document.querySelector(${lit(`${rowSel(gl.host)} [data-testid="acc-note"]`)}).getAttribute('role') === 'status'`));
accepted.add('gl-tok-2');
await t.ev(`document.querySelector(${lit(`${rowSel(gl.host)} [data-testid="acc-primary"]`)}).click()`);
await t.until(`document.querySelector('[data-testid="acc-dialog"]')`, 5000);
const renewDlg = await t.ev(`({ name: document.querySelector('#acd-title')?.textContent.trim(), server: document.querySelector('[data-testid="acc-server"]').value, ro: document.querySelector('[data-testid="acc-server"]').readOnly, focus: document.activeElement?.dataset.testid, other: [...document.querySelectorAll('[data-testid="acc-kind"] .gn-seg__opt')].find((b) => b.textContent.trim() === 'GitHub')?.disabled })`);
t.check('Renovar abre com o servidor da conta (com http://), fixo, o outro provedor desligado e o foco no token', renewDlg.name === `Renovar o token de ${gl.host}` && renewDlg.server === `http://${gl.host}` && renewDlg.ro && renewDlg.other === true && renewDlg.focus === 'acc-token', renewDlg);
await typeIn('[data-testid="acc-token"]', 'gl-tok-2');
await t.ev(`document.querySelector('[data-testid="acc-send"]').click()`);
await t.until(`!document.querySelector('[data-testid="acc-dialog"]')`, 8000);
await sleep(300);
const r4 = await row(gl.host);
t.check('renovado: "conectado" de novo e o aviso "Token renovado"', r4.status === 'connected' && r4.note === 'Token renovado: anunes.', r4);
t.check('o servidor recebeu o token novo', seen.some((s) => s.endsWith(' gl-tok-2')));

// ---- 5. o menu "…" e Desconectar ---------------------------------------------------------------------------------------------------------------------------
await t.ev(`document.querySelector(${lit(`${rowSel(gl.host)} [data-testid="acc-more"]`)}).click()`);
await t.until(`document.querySelector('.ctx [role="menuitem"]')`, 3000);
const items = await t.ev(`[...document.querySelectorAll('.ctx [role="menuitem"]')].map((b) => b.textContent.trim())`);
t.check('o menu "…" de uma conta conectada: Renovar e Desconectar', items.join('|') === 'Renovar|Desconectar', items);
t.check('o botão "…" tem nome com o servidor e diz que o menu está aberto', (await t.ev(`document.querySelector(${lit(`${rowSel(gl.host)} [data-testid="acc-more"]`)}).getAttribute('aria-label')`)) === `Mais ações para ${gl.host}` && (await t.ev(`document.querySelector(${lit(`${rowSel(gl.host)} [data-testid="acc-more"]`)}).getAttribute('aria-expanded')`)) === 'true');
await t.key('Escape');
await sleep(300);
t.check('Esc fecha só o menu: a página continua', (await t.count('.ctx')) === 0 && !!(await t.ev(`document.querySelector(${lit(PAGE)})`)));
await t.ev(`document.querySelector(${lit(`${rowSel(gl.host)} [data-testid="acc-more"]`)}).click()`);
await t.until(`document.querySelector('.ctx [role="menuitem"]')`, 3000);
await t.ev(`[...document.querySelectorAll('.ctx [role="menuitem"]')].find((b) => b.textContent.trim() === 'Desconectar').click()`);
await t.until(`document.querySelector('[role="alertdialog"]')`, 3000);
t.check('Desconectar pede confirmação com o servidor no título', (await t.ev(`document.querySelector('[role="alertdialog"] h3').textContent.trim()`)) === `Desconectar ${gl.host}?`);
await t.ev(`[...document.querySelectorAll('[role="alertdialog"] button')].find((b) => b.textContent.trim() === 'Desconectar').click()`);
await sleep(500);
t.check('desconectado: a linha some e o servidor deixa de ter conta', (await t.count(rowSel(gl.host))) === 0 && !(await t.ev(`window.gitNexus.hostingHosts()`)).includes(gl.host));

// ---- 6. a busca das configurações e a abertura direta -----------------------------------------------------------------------------------------------------
await t.ev(`(() => { const i = document.querySelector('[data-testid="settings-search"]'); i.value = 'token'; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
await sleep(300);
t.check('a busca "token" acha as duas entradas de contas', (await t.count('[data-result="accounts-connect"]')) === 1 && (await t.count('[data-result="accounts-list"]')) === 1);
await t.ev(`document.querySelector('[data-result="accounts-connect"]').click()`);
await sleep(400);
t.check('o resultado leva à seção e ao botão "Conectar conta"', (await t.ev(`document.activeElement?.dataset.testid`)) === 'acc-connect');
await t.ev(`(() => { const i = document.querySelector('[data-testid="settings-search"]'); i.value = 'gitlab enterprise'; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
await sleep(300);
t.check('a busca em inglês e por provedor também acha', (await t.count('[data-result="accounts-connect"]')) === 1);
await t.ev(`(() => { const i = document.querySelector('[data-testid="settings-search"]'); i.value = ''; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
await t.ev(`document.querySelector('[data-section="general"]').click()`);
await t.key('Escape');
await sleep(300);

// ---- 7. tema claro e inglês ------------------------------------------------------------------------------------------------------------------------------
await t.ev(`localStorage.setItem('gitnexus.theme', 'light'); localStorage.setItem('gitnexus.locale', 'en'); location.reload()`);
await t.until(`document.querySelector('.core')`, 15000);
await sleep(700);
await openAccounts();
await t.until(`document.querySelector(${lit(rowSel(ghe.host))})`, 8000);
const en = await row(ghe.host);
t.check('em inglês: "Accounts and integrations", a linha e o selo traduzidos', (await t.ev(`document.getElementById('sd-sec-title').textContent.trim()`)) === 'Accounts and integrations' && en.detail === 'ana-nunes · GitHub Enterprise 3.12.4 · token stored with system encryption · token expires in 6 days' && en.badge === 'expires soon' && en.primary === 'Renew', en);
await t.shot('contas-claro-en');
await t.ev(`localStorage.removeItem('gitnexus.theme'); localStorage.setItem('gitnexus.locale', 'pt-BR')`);

ghe.s.close();
gl.s.close();
const appErrors = t.errors().filter((e) => !/favicon|Failed to fetch|ERR_CONNECTION|Failed to load resource|chrome-extension|Could not establish connection/.test(String(e)));
t.check('nenhum erro da interface no console', appErrors.length === 0, appErrors);
t.close();
