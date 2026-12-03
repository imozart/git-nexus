// Ações em lote (#308), com git de verdade: cinco repositórios (limpo, sujo, sem a branch, sem remoto e indisponível), a prévia que não muda nada, a execução, o
// relatório (Markdown e CSV), repetir só os que falharam, a seleção, o grupo, a paleta e o teclado.
import { readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { connect, git, lit, mkRepo, sleep, tmpRoot } from '../lib.mjs';

const OUT = process.argv[2];
const report = {};
process.on('exit', () => console.log(JSON.stringify(report, null, 2)));
const t = await connect(OUT, report);
await t.ev(`localStorage.setItem('gitnexus.locale', 'pt-BR'); localStorage.setItem('gitnexus.autoFetch', '0'); localStorage.setItem('gitnexus.home', '{"sort":"name"}')`);
const root = tmpRoot('gn-lote-');
const server = (name) => {
  const src = mkRepo(root, `${name}-src`, { files: { 'a.txt': 'a\n' }, branch: 'main' });
  if (name !== 'loja') git(src, 'branch', 'release/2.1');
  git(root, 'clone', '-q', '--bare', src, `${name}.git`);
  git(root, 'clone', '-q', `${name}.git`, name);
  return join(root, name);
};
const paths = { api: server('api'), caixa: server('caixa'), loja: server('loja'), sumido: server('sumido'), zero: mkRepo(root, 'zero', { files: { 'a.txt': 'a\n' }, branch: 'main' }) };
writeFileSync(join(paths.caixa, 'a.txt'), 'mudou\n');
for (const p of Object.values(paths)) await t.ev(`window.gitNexus.addRepositoryPath(${lit(p)})`);
rmSync(paths.sumido, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
const reload = async () => {
  await t.ev('location.reload()');
  await t.until(`document.querySelectorAll('li.repo').length >= 5`, 20000);
  await t.until(`[...document.querySelectorAll('li.repo')].every((r) => !/carregando/i.test(r.textContent))`, 30000);
};
await reload();
const q = (id) => `[data-testid="${id}"]`;
const click = async (id, wait = 250) => {
  await t.ev(`document.querySelector(${lit(q(id))}).click()`);
  await sleep(wait);
};
const rows = () => t.ev(`Object.fromEntries([...document.querySelectorAll('.bt tbody tr')].map((r) => [r.dataset.repo, r.dataset.state + ' | ' + r.querySelector('.bt__text').firstChild.textContent.trim()]))`);
const states = async () => Object.fromEntries(Object.entries(await rows()).map(([k, v]) => [k, v.split(' | ')[0]]));
const pick = async (label) => {
  await t.ev(`document.querySelector('.bt .cbx__btn').click()`);
  await t.until(`document.querySelector('.cbx__opt')`, 5000);
  await t.ev(`[...document.querySelectorAll('.cbx__opt')].find((o) => o.textContent.trim() === ${lit(label)}).dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }))`);
  await sleep(250);
};
const type = (id, v) => t.ev(`(() => { const e = document.querySelector(${lit(q(id))}); e.value = ${lit(v)}; e.dispatchEvent(new Event('input', { bubbles: true })); })()`);
const preview = async () => {
  await click('batch-preview');
  await t.until(`document.querySelector(${lit(q('batch-run'))}) || document.querySelector(${lit(q('batch-error'))})`, 30000);
};
const finish = () => t.until(`document.querySelector(${lit(q('batch-md'))})`, 60000);
const branchOf = (p) => git(p, 'branch', '--show-current').trim();
await t.ev(`(() => { window.__dl = []; HTMLAnchorElement.prototype.click = function () { window.__name = this.download; }; const o = URL.createObjectURL.bind(URL); URL.createObjectURL = (b) => { b.text().then((x) => window.__dl.push({ name: window.__name, text: x })); return o(b); }; })()`);

// --- abrir e prévia ---
await t.ev(`document.querySelector(${lit(q('home-batch'))}).focus()`);
await t.key('Enter');
await t.until(`document.querySelector(${lit(q('batch'))})`, 5000);
t.check('pelo teclado: abre com o foco na ação e diz em quantos vale', (await t.ev(`document.activeElement.classList.contains('cbx__btn')`)) && /Em 5 repositórios/.test(await t.text(q('batch'))), await t.text(q('batch')));
await pick('Trocar de branch');
t.check('sem o nome da branch não há prévia', await t.ev(`document.querySelector(${lit(q('batch-preview'))}).disabled`));
await type('batch-branch', 'a; rm -rf');
await sleep(150);
await preview();
t.check('um nome que não é de branch é recusado', /não é um nome de branch válido/.test((await t.text(q('batch-error'))) ?? ''), await t.text(q('batch-error')));
await type('batch-branch', 'release/2.1');
await sleep(150);
await t.ev(`document.querySelector(${lit(q('batch-branch'))}).focus()`);
await t.key('Enter');
await t.until(`document.querySelector(${lit(q('batch-run'))})`, 30000);
const p1 = await rows();
t.check('a prévia diz o que cada um vai fazer, e por que os outros ficam de fora', /^waiting \| vai trocar de main para release\/2\.1/.test(p1.api) && /alterações pendentes/.test(p1.caixa) && /não existe aqui/.test(p1.loja) && /não está disponível/.test(p1.sumido) && /não existe aqui/.test(p1.zero) && Object.values(p1).filter((v) => v.startsWith('waiting')).length === 1, p1);
t.check('o resumo e o botão dizem em quantos vai rodar', /1 de 5 vão rodar/.test(await t.text(q('batch-status'))) && /Executar em 1/.test(await t.text(q('batch-run'))), await t.text(q('batch-status')));
t.check('a prévia não mudou nada', branchOf(paths.api) === 'main' && git(paths.api, 'branch').trim() === '* main');
t.check('os comandos aparecem na prévia', /git switch --track origin\/release\/2\.1/.test(await t.ev(`document.querySelector('.bt tr[data-repo="api"] details').textContent`)));
await t.shot('lote-previa');
await type('batch-branch', 'release/2');
await sleep(200);
t.check('mudar a branch apaga a prévia antiga', (await t.count('.bt tbody tr')) === 0 && (await t.count(q('batch-run'))) === 0);
await type('batch-branch', 'release/2.1');
await preview();
await click('batch-run');
await finish();
const r1 = await states();
t.check('executa só em quem podia', r1.api === 'ok' && ['caixa', 'loja', 'sumido', 'zero'].every((n) => r1[n] === 'skipped') && branchOf(paths.api) === 'release/2.1', r1);
t.check('o ignorado continua como estava', branchOf(paths.caixa) === 'main' && readFileSync(join(paths.caixa, 'a.txt'), 'utf8') === 'mudou\n');
t.check('o resumo final é lido por leitores de tela', /feito: 1 · ignorado: 4/.test(await t.text(q('batch-status'))) && (await t.ev(`document.querySelector(${lit(q('batch-status'))}).getAttribute('role')`)) === 'status', await t.text(q('batch-status')));
await t.shot('lote-relatorio');

// --- relatório ---
await click('batch-md', 500);
await click('batch-csv', 500);
const dl = await t.ev('window.__dl');
t.check('salva em Markdown e em CSV, com os cinco', dl[0]?.name === 'gitnexus-lote.md' && /^# Lote: Trocar de branch/.test(dl[0].text) && dl[0].text.split('\n').filter((l) => l.startsWith('| ')).length === 6 && dl[1]?.name === 'gitnexus-lote.csv' && dl[1].text.trim().split('\r\n').length === 6, dl);
await click('batch-close');
await sleep(800);
t.check('a tela inicial mostra a branch nova', /release\/2\.1/.test(await t.ev(`document.querySelector('li.repo[data-repo="api"]').textContent`)));

// --- falha e repetir ---
renameSync(join(root, 'loja.git'), join(root, 'loja-fora.git'));
await click('home-batch');
await preview();
t.check('Buscar: todos com remoto entram, mesmo com alterações', /3 de 5/.test(await t.text(q('batch-status'))), await rows());
await click('batch-run');
await finish();
const r2 = await states();
t.check('a falha de um não derruba os outros', r2.api === 'ok' && r2.caixa === 'ok' && r2.loja === 'failed', await rows());
t.check('a falha mostra a saída do Git', (await t.ev(`document.querySelector('.bt tr[data-repo="loja"] details')?.textContent ?? ''`)).includes('git fetch --all --prune'));
renameSync(join(root, 'loja-fora.git'), join(root, 'loja.git'));
t.check('o botão oferece repetir só o que falhou', /Repetir o que falhou/.test(await t.text(q('batch-retry'))), await t.text(q('batch-retry')));
await click('batch-retry');
await t.until(`document.querySelector(${lit(q('batch-run'))})`, 20000);
t.check('repetir volta à prévia só com o que falhou', Object.keys(await rows()).join() === 'loja', await rows());
await click('batch-run');
await finish();
t.check('e agora dá certo', (await states()).loja === 'ok', await rows());
await t.key('Escape');
await sleep(300);
t.check('Esc fecha depois do fim', (await t.count(q('batch'))) === 0);

// --- em quem vale: seleção, grupo, busca e paleta ---
await click('home-select');
await t.ev(`document.querySelector('li.repo[data-repo="api"] .repo__pick').click()`);
await sleep(200);
await click('home-batch');
t.check('com seleção, vale só para os selecionados', /Em 1 repositório\./.test(await t.text(q('batch'))), await t.text(q('batch')));
await click('batch-close');
await click('home-select');
const ids = Object.fromEntries((await t.ev('window.gitNexus.getKnownRepositories()')).map((r) => [r.name, r.id]));
await t.ev(`window.gitNexus.changeRepoGroups(JSON.parse(${lit(JSON.stringify({ type: 'create', name: 'Serviços', repoIds: [ids.api, ids.loja] }))}))`);
await t.ev(`localStorage.setItem('gitnexus.home', '{"view":"groups","sort":"name"}')`);
await reload();
await t.ev(`document.querySelector('[data-group="Serviços"] [data-testid="home-group-more"]').click()`);
await t.until(`document.querySelector('.ctx__item')`, 5000);
await t.ev(`[...document.querySelectorAll('.ctx__item')].find((i) => i.textContent.trim() === 'Ações em lote…').click()`);
await t.until(`document.querySelector(${lit(q('batch'))})`, 5000);
t.check('pelo menu do grupo, vale para o grupo', /Em 2 repositórios/.test(await t.text(q('batch'))), await t.text(q('batch')));
await pick('Atualizar os seguros');
await preview();
t.check('Atualizar os seguros: a prévia explica', /vai conferir o remoto/.test((await rows()).loja), await rows());
await click('batch-run');
await finish();
t.check('atualiza o grupo', Object.values(await states()).every((s) => s === 'ok'), await rows());
await click('batch-close');
await t.ev(`(() => { const e = document.querySelector('.conn__search'); e.value = 'zero'; e.dispatchEvent(new Event('input', { bubbles: true })); })()`);
await sleep(400);
await t.key('k', 2);
await t.until(`document.querySelector('.cp__input')`, 5000);
await t.ev(`(() => { const i = document.querySelector('.cp__input'); i.value = 'ações em lote'; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
await sleep(350);
await t.key('Enter');
await t.until(`document.querySelector(${lit(q('batch'))})`, 5000);
t.check('pela paleta, vale para o que a busca mostra', /Em 1 repositório\./.test(await t.text(q('batch'))), await t.text(q('batch')));
await t.key('Escape');
await sleep(300);

// --- parar: muitos repositórios, um por vez fica claro na fila ---
await t.ev(`(() => { const e = document.querySelector('.conn__search'); e.value = ''; e.dispatchEvent(new Event('input', { bubbles: true })); })()`);
for (let i = 0; i < 14; i++) {
  git(root, 'clone', '-q', 'api.git', `fila-${String(i).padStart(2, '0')}`);
  await t.ev(`window.gitNexus.addRepositoryPath(${lit(join(root, `fila-${String(i).padStart(2, '0')}`))})`);
}
await t.ev(`localStorage.setItem('gitnexus.home', '{"sort":"name"}')`);
await reload();
await click('home-batch');
await preview();
// tudo no mesmo passo da página: o lote local é rápido, e aqui o "Parar" chega colado no "Executar"
const open = await t.ev(`(async () => {
  const el = (id) => document.querySelector('[data-testid="' + id + '"]');
  const frame = () => new Promise((r) => requestAnimationFrame(() => r()));
  el('batch-run').click();
  await frame();
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  el('batch').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  await frame();
  const still = !!el('batch');
  el('batch-take-out')?.click();
  el('batch-stop')?.click();
  return still;
})()`);
await finish();
const r3 = Object.values(await states());
t.check('fechar com o lote rodando não fecha', open);
t.check('Parar: os da fila não rodam, e nenhum fica pela metade', r3.includes('stopped') && !r3.includes('running') && !r3.includes('waiting') && r3.every((s) => ['ok', 'stopped', 'skipped'].includes(s)), r3);
await t.shot('lote-parado');
await click('batch-close');

// --- claro, em inglês ---
await t.ev(`localStorage.setItem('gitnexus.locale', 'en'); localStorage.setItem('gitnexus.theme', 'light')`);
await reload();
await click('home-batch');
await preview();
t.check('em inglês', /will run/.test(await t.text(q('batch-status'))) && /has no remote/.test((await rows()).zero), await rows());
t.check('em inglês: o estado também', (await t.ev(`document.querySelector('.bt tr[data-repo="zero"] td').textContent.trim()`)) === 'skipped', await t.ev(`document.querySelector('.bt tr[data-repo="zero"] td').textContent.trim()`));
await t.ev(`(() => { window.__dl = []; HTMLAnchorElement.prototype.click = function () {}; const o = URL.createObjectURL.bind(URL); URL.createObjectURL = (b) => { b.text().then((x) => window.__dl.push(x)); return o(b); }; })()`);
await t.shot('lote-claro-en');
await click('batch-run');
await finish();
await click('batch-md', 500);
t.check('em inglês: o relatório também', /^# Batch: Fetch/.test((await t.ev('window.__dl'))[0] ?? '') && /\| Repository \| State \|/.test((await t.ev('window.__dl'))[0] ?? ''), await t.ev('window.__dl'));
await t.ev(`localStorage.setItem('gitnexus.locale', 'pt-BR'); localStorage.removeItem('gitnexus.theme'); localStorage.removeItem('gitnexus.home')`);
for (const g of (await t.ev('window.gitNexus.getRepoGroups()')).groups) await t.ev(`window.gitNexus.changeRepoGroups({ type: 'delete', id: ${lit(g.id)} })`);

const appErrors = t.errors().filter((e) => !/favicon|Failed to fetch|ERR_CONNECTION|Failed to load resource/.test(String(e)));
t.check('sem erros no console', appErrors.length === 0, appErrors);
t.close();
