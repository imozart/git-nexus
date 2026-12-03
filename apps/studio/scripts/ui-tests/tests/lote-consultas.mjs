// Ações em lote (#308): consultar (só lê), copiar caminhos, abrir todos, e a senha pedida UMA vez para os repositórios do mesmo servidor. O servidor HTTP, o git, a
// ponte e o script de senha são de verdade (só o Electron é simulado).
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import http from 'node:http';
import { join } from 'node:path';
import { connect, git, lit, mkRepo, sleep, tmpRoot } from '../lib.mjs';

const OUT = process.argv[2];
const report = {};
process.on('exit', () => console.log(JSON.stringify(report, null, 2)));
const t = await connect(OUT, report);
await t.ev(`localStorage.setItem('gitnexus.locale', 'pt-BR'); localStorage.setItem('gitnexus.autoFetch', '0'); localStorage.setItem('gitnexus.home', '{"sort":"name"}')`);
const root = tmpRoot('gn-lotec-');
const USER = 'maria';
const PASS = 'segredo-123';
const bare = join(root, 'r.git');
git(root, 'init', '-q', '--bare', '-b', 'main', bare);
const tries = []; // toda senha que chegou ao servidor
const server = http.createServer((req, res) => {
  const auth = req.headers.authorization;
  if (auth) tries.push(Buffer.from(auth.slice(6), 'base64').toString());
  if (auth !== 'Basic ' + Buffer.from(`${USER}:${PASS}`).toString('base64')) {
    res.writeHead(401, { 'WWW-Authenticate': 'Basic realm="gitnexus"' });
    return void res.end('auth');
  }
  if (req.url?.startsWith('/r.git/info/refs')) {
    const out = execFileSync('git', ['upload-pack', '--stateless-rpc', '--advertise-refs', bare]);
    res.writeHead(200, { 'Content-Type': 'application/x-git-upload-pack-advertisement' });
    res.write('001e# service=git-upload-pack\n0000');
    return void res.end(out);
  }
  res.writeHead(404);
  res.end();
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const names = ['api', 'caixa', 'loja', 'mapa'];
for (const n of names) {
  const p = mkRepo(root, n, { files: { 'a.txt': 'a\n' }, branch: 'main' });
  git(p, 'config', 'credential.helper', '');
  git(p, 'remote', 'add', 'origin', `http://127.0.0.1:${server.address().port}/r.git`);
  await t.ev(`window.gitNexus.addRepositoryPath(${lit(p)})`);
}
writeFileSync(join(root, 'caixa', 'a.txt'), 'mudou\n');
const reload = async () => {
  await t.ev('location.reload()');
  await t.until(`document.querySelectorAll('li.repo').length >= 4`, 20000);
  await t.until(`[...document.querySelectorAll('li.repo')].every((r) => !/carregando/i.test(r.textContent))`, 30000);
};
await reload();
const q = (id) => `[data-testid="${id}"]`;
const click = async (id, wait = 250) => {
  await t.ev(`document.querySelector(${lit(q(id))}).click()`);
  await sleep(wait);
};
const type = async (id, v) => {
  await t.ev(`(() => { const e = document.querySelector(${lit(q(id))}); e.value = ${lit(v)}; e.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await sleep(150);
};
const pick = async (label, nth = 0) => {
  await t.ev(`document.querySelectorAll('.bt .cbx__btn')[${nth}].click()`);
  await t.until(`document.querySelector('.cbx__opt')`, 5000);
  await t.ev(`[...document.querySelectorAll('.cbx__opt')].find((o) => o.textContent.trim() === ${lit(label)}).dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }))`);
  await sleep(250);
};
const rows = () => t.ev(`Object.fromEntries([...document.querySelectorAll('.bt tbody tr')].map((r) => [r.dataset.repo, r.dataset.state]))`);
const preview = async () => {
  await click('batch-preview');
  await t.until(`document.querySelector(${lit(q('batch-run'))}) || document.querySelector(${lit(q('batch-error'))})`, 30000);
  await sleep(150);
};
const finish = () => t.until(`document.querySelector(${lit(q('batch-md'))})`, 60000);
const outOf = (n) => t.ev(`[...document.querySelectorAll('.bt tr[data-repo="${n}"] pre')].at(-1)?.textContent ?? ''`);

// --- consultar ---
await click('home-batch');
await pick('Consultar (só lê)');
t.check('a consulta é uma lista fechada: não há campo para digitar comando', (await t.count('.bt__form input')) === 0 && (await t.count('.bt .cbx__btn')) === 2);
await preview();
await click('batch-run');
await finish();
t.check('git status em todos, mesmo com alterações, e a saída já aparece aberta', Object.values(await rows()).every((s) => s === 'ok') && / M a\.txt/.test(await outOf('caixa')) && (await t.ev(`document.querySelector('.bt tr[data-repo="caixa"] details').open`)), await outOf('caixa'));
await t.shot('lote-consulta');
await t.ev(`(() => { window.__dl = []; HTMLAnchorElement.prototype.click = function () {}; const o = URL.createObjectURL.bind(URL); URL.createObjectURL = (b) => { b.text().then((x) => window.__dl.push(x)); return o(b); }; })()`);
await click('batch-md', 500);
t.check('o relatório da consulta leva a saída de cada um', /## caixa\n\n```text\n## main/.test((await t.ev('window.__dl'))[0] ?? ''), await t.ev('window.__dl'));
await pick('Últimos commits (git log)', 1);
await type('batch-count', '500');
await preview();
t.check('uma quantidade fora do limite é recusada', /Escolha um número de 1 a 100/.test((await t.text(q('batch-error'))) ?? ''), await t.text(q('batch-error')));
await type('batch-count', '1');
await preview();
await click('batch-run');
await finish();
t.check('git log com a quantidade pedida', /^[0-9a-f]{7,} .*init/.test(await outOf('api')), await outOf('api'));
await click('batch-close');

// --- copiar caminhos e abrir todos ---
await click('home-batch');
await click('batch-copy');
t.check('copia um caminho por linha', /4 caminhos copiados/.test(await t.text(q('batch-notice'))), await t.text(q('batch-notice')));
await click('batch-open-all', 600);
await t.until(`document.querySelectorAll('[role="tab"]').length >= 4 || document.querySelectorAll('.tab').length >= 5`, 10000);
const tabs = await t.ev(`document.body.innerText.slice(0, 400)`);
t.check('abre os quatro em abas e fecha o diálogo', names.every((n) => tabs.includes(n)) && (await t.count(q('batch'))) === 0, tabs);
await reload().catch(() => undefined);
await t.ev(`[...document.querySelectorAll('[role="tab"]')].find((x) => /Repositórios/.test(x.textContent))?.click()`);
await sleep(600);
for (let i = 0; i < 6; i++) {
  const p = mkRepo(root, `x${i}`, { files: { 'a.txt': 'a\n' }, branch: 'main' });
  await t.ev(`window.gitNexus.addRepositoryPath(${lit(p)})`);
}
await reload().catch(() => undefined);
await t.ev(`[...document.querySelectorAll('[role="tab"]')].find((x) => /Repositórios/.test(x.textContent))?.click()`);
await t.until(`document.querySelectorAll('li.repo').length >= 10`, 20000);
await click('home-batch');
await click('batch-open-all');
t.check('com muitos, pergunta antes de abrir', /Abrir 10 repositórios em abas\?/.test((await t.text('[role="alertdialog"]')) ?? ''), await t.text('[role="alertdialog"]'));
await t.key('Escape');
await sleep(300);
await click('batch-close');
for (const r of await t.ev('window.gitNexus.getKnownRepositories()')) if (/^x\d$/.test(r.name)) await t.ev(`window.gitNexus.removeRepository(${lit(r.id)})`);
await reload().catch(() => undefined);
await t.ev(`[...document.querySelectorAll('[role="tab"]')].find((x) => /Repositórios/.test(x.textContent))?.click()`);
await sleep(600);

// --- a senha uma vez por servidor ---
let dialogs = 0;
const answer = async (v) => {
  await t.until(`document.querySelector('[data-testid="askpass"]')`, 30000);
  await sleep(300);
  dialogs++;
  const title = await t.text('[data-testid="askpass"] h3');
  const shared = (await t.count('[data-testid="askpass-shared"]')) === 1;
  await type('askpass-input', v);
  await click('askpass-ok', 500);
  return { title, shared };
};
await click('home-batch');
await preview();
await click('batch-run', 100);
const u = await answer(USER);
t.check('o lote pede o usuário, e diz que vale para os outros do mesmo servidor', /Usuário para 127\.0\.0\.1/.test(u.title) && u.shared, u);
await t.until(`/Senha ou token/.test(document.querySelector('[data-testid="askpass"] h3')?.textContent ?? '')`, 20000);
await t.shot('lote-senha');
await answer('errada');
// a senha errada foi tentada em UM repositório; o app pergunta de novo em vez de repeti-la nos outros
await answer(USER);
await t.until(`/Senha ou token/.test(document.querySelector('[data-testid="askpass"] h3')?.textContent ?? '')`, 20000);
t.check('a senha errada chegou ao servidor uma vez só', tries.filter((x) => x === `${USER}:errada`).length === 1, tries);
await answer(PASS);
await finish();
const r = await rows();
t.check('com a senha certa, os outros três funcionam sem perguntar de novo', Object.values(r).filter((s) => s === 'ok').length === 3 && Object.values(r).filter((s) => s === 'failed').length === 1 && dialogs === 4, { r, dialogs });
await click('batch-retry');
await t.until(`document.querySelector(${lit(q('batch-run'))})`, 20000);
await click('batch-run', 100);
await t.until(`document.querySelector('[data-testid="askpass"]')`, 30000);
t.check('um lote novo não lembra a senha do anterior', true);
await click('askpass-cancel', 300);
await t.until(`document.querySelector(${lit(q('batch-md'))}) || document.querySelector('[data-testid="askpass"]')`, 30000);
for (let i = 0; i < 3 && (await t.count('[data-testid="askpass"]')); i++) await click('askpass-cancel', 600);
await finish();
t.check('cancelar vira falha de autenticação no relatório', Object.values(await rows()).join() === 'failed' && /recusou o acesso/.test(await t.text('.bt tbody')), await t.text('.bt tbody'));
await click('batch-close');
// cancelar num lote com vários: uma vez só
await click('home-batch');
await preview();
await click('batch-run', 100);
await t.until(`document.querySelector('[data-testid="askpass"]')`, 30000);
let cancels = 0;
while (!(await t.count(q('batch-md'))) && cancels < 8) {
  if (await t.count('[data-testid="askpass"]')) {
    cancels++;
    await click('askpass-cancel', 700);
  } else await sleep(300);
}
t.check('cancelar vale para o lote todo: ninguém pergunta o usuário outra vez', cancels <= 2 && Object.values(await rows()).every((s) => s === 'failed'), { cancels, r: await rows() });
t.check('a senha não aparece no relatório nem no Log do Git', !new RegExp(PASS).test(await t.ev(`document.body.textContent`)));
await click('batch-close');
await t.ev(`localStorage.removeItem('gitnexus.home')`);
server.close();

const appErrors = t.errors().filter((e) => !/favicon|Failed to fetch|ERR_CONNECTION|Failed to load resource/.test(String(e)));
t.check('sem erros no console', appErrors.length === 0, appErrors);
t.close();
