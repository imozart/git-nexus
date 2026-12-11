// Saúde de vários repositórios na tela inicial (#310), com git de verdade: "não analisado" sem calcular nada, analisar e otimizar em lote, a ordem por tamanho,
// o filtro "Vale otimizar", o selo do cartão (que abre a saúde daquele repositório), o teclado e o inglês.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { connect, git, lit, mkRepo, sleep, tmpRoot } from '../lib.mjs';

const OUT = process.argv[2];
const report = {};
process.on('exit', () => console.log(JSON.stringify(report, null, 2)));
const t = await connect(OUT, report);
await t.ev(`localStorage.setItem('gitnexus.locale', 'pt-BR'); localStorage.setItem('gitnexus.autoFetch', '0'); localStorage.setItem('gitnexus.home', '{"sort":"name"}')`);
const root = tmpRoot('gn-saudei-');
// loja: muitos objetos soltos (vale otimizar); api: pequeno; mapa: entra depois e nunca é analisado
const loja = mkRepo(root, 'loja', { files: { 'a.txt': 'a\n' }, branch: 'main' });
git(loja, 'config', 'gc.auto', '0');
for (let i = 0; i < 2100; i++) writeFileSync(join(loja, `item-${i}.txt`), `item ${i}\n`);
git(loja, 'add', '.');
git(loja, '-c', 'user.name=T', '-c', 'user.email=t@t', 'commit', '-qm', 'itens');
const api = mkRepo(root, 'api', { files: { 'a.txt': 'a\n' }, branch: 'main' });
const photo = () => [git(loja, 'for-each-ref'), git(loja, 'rev-list', '--all'), git(loja, 'reflog', '--format=%H')].join('\n');
for (const p of [loja, api]) await t.ev(`window.gitNexus.addRepositoryPath(${lit(p)})`);
const q = (id) => `[data-testid="${id}"]`;
const click = async (id, wait = 250) => {
  await t.ev(`document.querySelector(${lit(q(id))}).click()`);
  await sleep(wait);
};
const reload = async () => {
  await t.ev('location.reload()');
  await t.until(`document.querySelectorAll('li.repo').length >= 2`, 20000);
  await t.ev(`document.querySelector('[data-nav="repos"]').click()`);
  await t.until(`[...document.querySelectorAll('li.repo')].every((r) => !/carregando|loading/i.test(r.textContent))`, 30000);
};
const home = async () => {
  await t.ev(`document.querySelector('[data-nav="repos"]').click()`);
  await sleep(600);
};
const order = () => t.ev(`[...document.querySelectorAll('li.repo')].map((r) => r.dataset.repo).join()`);
const cardText = (n) => t.ev(`document.querySelector('li.repo[data-repo="${n}"] .repo__state')?.innerText.replace(/\\s+/g, ' ') ?? ''`);
const pick = async (label) => {
  await t.ev(`document.querySelector('.bt .cbx__btn').click()`);
  await t.until(`document.querySelector('.cbx__opt')`, 5000);
  await t.ev(`[...document.querySelectorAll('.cbx__opt')].find((o) => o.textContent.trim() === ${lit(label)}).dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }))`);
  await sleep(250);
};
const rows = () => t.ev(`Object.fromEntries([...document.querySelectorAll('.bt tbody tr')].map((r) => [r.dataset.repo, r.dataset.state + ': ' + r.querySelector('.bt__text').firstChild.textContent.trim()]))`);
const batch = async (label) => {
  await click('home-batch');
  await pick(label);
  await click('batch-preview');
  await t.until(`document.querySelector(${lit(q('batch-run'))})`, 30000);
  await sleep(150);
};
// ordem e direção ficam no menu "Exibir" (#410)
const SORT_IDS = { 'Tamanho do .git': 'size', 'Mais a compactar': 'gain' };
const sortBy = async (label) => {
  await t.homeDisplay(`s:${SORT_IDS[label]}`);
  await sleep(150);
};
/** Inverte a direção: escolhe no "Exibir" a que não está marcada. */
const flipDir = async () => {
  await t.ev(`document.querySelector('[data-testid="home-display"]').click()`);
  await t.until(`document.querySelector('.ctx [data-id^="dir:"]')`, 3000);
  await t.ev(`[...document.querySelectorAll('.ctx [data-id^="dir:"]')].find((b) => b.getAttribute('aria-checked') !== 'true').click()`);
  await sleep(400);
};

await reload();
// --- nada é calculado sozinho ---
await sortBy('Tamanho do .git');
t.check('ordenar por tamanho sem nada analisado: cada um diz "não analisado", e nada foi medido', (await t.count(q('home-no-size'))) === 2 && (await t.count(q('home-size'))) === 0 && Object.keys(await t.ev('window.gitNexus.getHealthOverview()')).length === 0);
t.check('sem medida, nenhum selo de "vale otimizar"', (await t.count(q('home-health'))) === 0);

// --- analisar em lote ---
await batch('Analisar a saúde');
t.check('analisar explica que só lê', /Só lê/.test(await t.text(q('batch-about'))), await t.text(q('batch-about')));
await click('batch-run');
await t.until(`document.querySelector(${lit(q('batch-md'))})`, 60000);
const analyzed = await rows();
t.check('analisa os dois e diz quanto cada um ocupa; a loja vale a pena otimizar', /^ok: ocupa .+; vale a pena otimizar$/.test(analyzed.loja) && /^ok: ocupa [^;]+$/.test(analyzed.api), analyzed);
await t.shot('saude-lote-analisar');
await click('batch-close', 600);
t.check('fechou: a lista já mostra o tamanho, e a maior vem primeiro', (await t.count(q('home-size'))) === 2 && (await order()) === 'loja,api', await order());
t.check('o selo "vale otimizar" aparece só na loja', (await t.count(q('home-health'))) === 1 && /vale otimizar/.test(await cardText('loja')), await cardText('loja'));
// #410: o selo virou o botão da saúde nas ações do cartão; a dica (GnTooltip) fica em data-tooltip
t.check('a dica do botão da saúde diz o tamanho e quando foi medido', /A pasta \.git ocupa .*Medido em/.test(await t.ev(`document.querySelector(${lit(q('home-health'))}).dataset.tooltip ?? ''`)));

// um repositório que entrou depois: não analisado, e vai para o fim em qualquer direção
const mapa = mkRepo(root, 'mapa', { files: { 'a.txt': 'a\n' }, branch: 'main' });
await t.ev(`window.gitNexus.addRepositoryPath(${lit(mapa)})`);
await reload();
await t.until(`document.querySelectorAll('li.repo').length === 3`, 10000);
t.check('quem não foi analisado fica no fim', (await order()) === 'loja,api,mapa' && /não analisado/.test(await cardText('mapa')), [await order(), await cardText('mapa')]);
await flipDir();
t.check('…também na ordem inversa', (await order()) === 'api,loja,mapa', await order());
await flipDir();
await sortBy('Mais a compactar');
t.check('"mais a compactar": a loja primeiro', (await order()).startsWith('loja,'), await order());
await t.shot('saude-inicio');
await t.ev(`document.querySelector('[data-filter="optimize"]').click()`);
await sleep(300);
t.check('o filtro "Vale otimizar" mostra só a loja', (await order()) === 'loja' && (await t.ev(`document.querySelector('[data-filter="optimize"]').getAttribute('aria-pressed')`)) === 'true', await order());

// --- o selo abre a saúde daquele repositório, pelo teclado ---
await t.ev(`document.querySelector(${lit(q('home-health'))}).focus()`);
await t.key('Enter');
await t.until(`document.querySelector('[data-testid="health-panel"] [data-testid="health-when"]')`, 20000);
t.check('Enter no selo abre a saúde da loja, já com a medida', /Medido em/.test(await t.text(q('health-when'))) && /Vale a pena otimizar/.test(await t.text(q('health-advice'))), await t.text(q('health-advice')));
await home();

// --- otimizar em lote ---
const before = photo();
await batch('Otimizar');
t.check('otimizar explica que nada é apagado e roda um por vez', /um por vez\. Nada é apagado e a história não muda/.test(await t.text(q('batch-about'))));
const planned = await rows();
t.check('a prévia diz o que cada um tem para compactar', /^waiting: vai compactar \(objetos soltos: \d{4}/.test(planned.loja), planned);
await t.ev(`document.querySelector(${lit(q('batch-run'))}).focus()`);
await t.key('Enter');
await t.until(`document.querySelector(${lit(q('batch-md'))})`, 120000);
const done = await rows();
// 2.100 arquivos minúsculos: juntos num pacote, quase não economizam espaço, e o texto diz isso em vez de mostrar só um número maior
t.check('pelo teclado: otimiza e diz o antes e o depois', /^ok: (de .+ para .+|juntou os objetos soltos \(.+ → .+\): o Git fica mais rápido, mesmo sem ganhar espaço)$/.test(done.loja), done);
t.check('a história, as branches e o registro de desfazer não mudaram', photo() === before);
await t.shot('saude-lote-otimizar');
await click('batch-close', 800);
t.check('a loja saiu do filtro "Vale otimizar"', (await t.count('li.repo')) === 0, await order());
await t.ev(`document.querySelector('[data-filter="optimize"]').click()`);
await sleep(300);
t.check('e o selo sumiu', (await t.count(q('home-health'))) === 0);

// --- claro, em inglês ---
await t.ev(`localStorage.setItem('gitnexus.locale', 'en'); localStorage.setItem('gitnexus.theme', 'light')`);
await reload();
t.check('em inglês', /\d.*B/.test(await cardText('loja')) && /not analyzed/.test(await cardText('mapa')), [await cardText('loja'), await cardText('mapa')]);
await click('home-batch');
await pick('Optimize');
t.check('o lote em inglês', /Nothing is deleted/.test(await t.text(q('batch-about'))));
await t.shot('saude-inicio-claro-en');
await t.key('Escape');
await t.ev(`localStorage.setItem('gitnexus.locale', 'pt-BR'); localStorage.removeItem('gitnexus.theme'); localStorage.removeItem('gitnexus.home')`);

const appErrors = t.errors().filter((e) => !/favicon|Failed to fetch|ERR_CONNECTION|Failed to load resource/.test(String(e)));
t.check('sem erros no console', appErrors.length === 0, appErrors);
t.close();
