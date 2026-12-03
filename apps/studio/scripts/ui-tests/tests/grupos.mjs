// Grupos e favoritos na tela inicial (#307): estrela, seções, criar, renomear, mover e excluir um grupo, o repositório em dois grupos, o que fica lembrado e o teclado.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { connect, lit, mkRepo, sleep, tmpRoot } from '../lib.mjs';

const OUT = process.argv[2];
const report = {};
process.on('exit', () => console.log(JSON.stringify(report, null, 2)));
const t = await connect(OUT, report);
await t.ev(`localStorage.setItem('gitnexus.locale', 'pt-BR'); localStorage.setItem('gitnexus.autoFetch', '0'); localStorage.removeItem('gitnexus.home')`);

const root = tmpRoot('gn-grupos-');
for (const n of ['api', 'loja', 'site', 'zelador']) {
  const repo = mkRepo(root, n, { files: { 'a.txt': 'a\n' }, branch: 'main' });
  if (n === 'loja') writeFileSync(join(repo, 'a.txt'), 'mudou\n');
  await t.ev(`window.gitNexus.addRepositoryPath(${lit(repo)})`);
}
const ready = async () => {
  await t.until(`document.querySelectorAll('li.repo').length >= 4`, 20000);
  await t.until(`[...document.querySelectorAll('li.repo')].every((r) => !/carregando/i.test(r.textContent))`, 30000);
};
const reload = async () => {
  await t.ev('location.reload()');
  await ready();
};
await reload();

const view = async (label) => {
  await t.ev(`[...document.querySelectorAll('[data-testid="home-view"] .gn-seg__opt')].find((o) => o.textContent.trim() === ${lit(label)}).click()`);
  await sleep(250);
};
/** As seções na tela: nome (ou '' sem título), repositórios e resumo. */
const secs = () => t.ev(`[...document.querySelectorAll('.sec')].map((s) => ({ name: s.getAttribute('aria-label') ?? '', tag: s.tagName, repos: [...s.querySelectorAll('li.repo')].map((r) => r.dataset.repo), sum: s.querySelector('[data-testid="home-section-sum"]')?.textContent.trim() ?? '' }))`);
const card = (repo, sec) => `document.querySelector('${sec ? `[aria-label="${sec}"] ` : ''}li.repo[data-repo="${repo}"]')`;
const menu = async (open, item) => {
  await t.ev(open);
  await t.until(`document.querySelector('.ctx__item')`, 5000);
  await t.ev(`[...document.querySelectorAll('.ctx__item')].find((i) => i.textContent.trim() === ${lit(item)}).click()`);
  await sleep(250);
};
const type = (v) => t.ev(`(() => { const e = document.querySelector('[data-testid="groups-name"]'); e.value = ${lit(v)}; e.dispatchEvent(new Event('input', { bubbles: true })); })()`);
const create = async () => {
  await t.ev(`document.querySelector('[data-testid="groups-create"]').click()`);
  await sleep(400);
};
const groupMenu = (g, item) => menu(`document.querySelector('[data-group="${g}"] [data-testid="home-group-more"]').click()`, item);

// --- sem nada: como sempre foi ---
const s0 = await secs();
t.check('sem favoritos nem grupos a lista é uma só, sem título', s0.length === 1 && s0[0].tag === 'DIV' && s0[0].repos.length === 4 && (await t.count('.sec__head')) === 0, s0);
await view('Favoritos');
t.check('visão Favoritos vazia: explica o que fazer', /Nenhum favorito ainda/.test((await t.text('[data-testid="home-no-favorites"]')) ?? ''));
await view('Todos');

// --- favoritos ---
const star = (repo) => `${card(repo)}.querySelector('[data-testid="home-star"]')`;
t.check('a estrela é um botão com nome, solto', (await t.ev(`${star('site')}.getAttribute('aria-label')`)) === 'site: favorito' && (await t.ev(`${star('site')}.getAttribute('aria-pressed')`)) === 'false');
await t.ev(`${star('site')}.focus()`);
await t.key('Enter');
await t.until(`document.querySelector('[aria-label="Favoritos"] li.repo')`, 5000);
const s1 = await secs();
t.check('teclado: favoritar põe o repositório na seção do topo, e os outros vêm depois', s1[0].name === 'Favoritos' && s1[0].repos.join() === 'site' && s1[1].name === 'Outros repositórios' && s1[1].repos.length === 3, s1);
t.check('a estrela fica apertada', (await t.ev(`${star('site')}.getAttribute('aria-pressed')`)) === 'true');
await t.ev('location.reload()');
await ready();
t.check('o favorito continua depois de recarregar', (await secs())[0].repos.join() === 'site');
await t.key('k', 2);
await t.until(`document.querySelector('.cp__input')`, 5000);
await t.ev(`(() => { const i = document.querySelector('.cp__input'); i.value = 'abrir'; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
await sleep(350);
const pal = await t.ev(`[...document.querySelectorAll('[role="option"]')].map((o) => o.textContent).filter((x) => /api|loja|site|zelador/.test(x))`);
t.check('a paleta oferece o favorito antes dos outros repositórios', /site/.test(pal[0] ?? ''), pal);
await t.key('Escape');
await sleep(250);

// --- grupos ---
await view('Grupos');
t.check('sem grupos: os que não são favoritos ficam em "Sem grupo"', (await secs()).map((s) => s.name).join() === 'Favoritos,Sem grupo', await secs());
await t.ev(`document.querySelector('[data-testid="home-new-group"]').click()`);
await t.until(`document.querySelector('[data-testid="groups-dialog"]')`, 5000);
t.check('o diálogo abre com o foco no nome', (await t.ev(`document.activeElement.dataset.testid`)) === 'groups-name');
await type('Backend');
await t.key('Enter');
await t.until(`document.querySelector('[data-group="Backend"]')`, 5000);
t.check('Enter cria o grupo, vazio, com a explicação', /Nenhum repositório neste grupo/.test((await t.text('[data-group="Backend"]')) ?? ''));
await menu(`${card('api')}.querySelector('[data-testid="home-more"]').click()`, 'Grupos…');
await t.until(`document.querySelector('[data-testid="groups-dialog"]')`, 5000);
await t.ev(`document.querySelector('input[data-group="Backend"]').click()`);
await sleep(300);
await type('backend');
await create();
t.check('nome repetido: o erro aparece e é anunciado', /Já existe um grupo chamado backend/.test((await t.text('[data-testid="groups-error"]')) ?? '') && (await t.ev(`document.querySelector('[data-testid="groups-error"]').getAttribute('role')`)) === 'alert');
await type('Front');
await create();
t.check('criar por aqui já põe o repositório no grupo novo', (await t.ev(`document.querySelector('input[data-group="Front"]').checked`)) === true);
await t.shot('grupos-dialogo');
await t.ev(`document.querySelector('[data-testid="groups-close"]').click()`);
await sleep(250);
await menu(`${card('loja')}.querySelector('[data-testid="home-more"]').click()`, 'Grupos…');
await t.until(`document.querySelector('input[data-group="Backend"]')`, 5000);
await t.ev(`document.querySelector('input[data-group="Backend"]').click()`);
await sleep(300);
await t.key('Escape');
await sleep(250);
const s2 = await secs();
const by = (list, n) => list.find((s) => s.name === n);
t.check('um repositório aparece em cada grupo em que está', by(s2, 'Backend').repos.sort().join() === 'api,loja' && by(s2, 'Front').repos.join() === 'api' && by(s2, 'Sem grupo').repos.join() === 'zelador', s2);
t.check('o resumo do grupo conta repositórios e alterações', by(s2, 'Backend').sum === '2 repositórios · 1 com alteração', by(s2, 'Backend').sum);
t.check('o contador da tela não conta o mesmo repositório duas vezes', /Mostrando 4 de 4/.test((await t.text('[data-testid="home-count"]')) ?? ''), await t.text('[data-testid="home-count"]'));
t.check('cada grupo é uma região com nome', s2.every((s) => s.tag === 'SECTION' && s.name));
await t.shot('grupos-escuro');

await groupMenu('Front', 'Mover para cima');
await sleep(300);
t.check('mover troca a ordem dos grupos', (await secs()).filter((s) => /Backend|Front/.test(s.name)).map((s) => s.name).join() === 'Front,Backend');
await groupMenu('Front', 'Renomear grupo');
await t.until(`document.querySelector('[data-testid="groups-dialog"]')`, 5000);
t.check('renomear abre com o nome atual', (await t.ev(`document.querySelector('[data-testid="groups-name"]').value`)) === 'Front');
await type('Loja e site');
await create();
t.check('renomear troca o título', !!by(await secs(), 'Loja e site'));

// --- recolher, buscar, filtrar ---
const toggle = `document.querySelector('[data-group="Backend"] [data-testid="home-section"]')`;
await t.ev(`${toggle}.focus()`);
await t.key('Enter');
await sleep(250);
t.check('teclado: recolher esconde os repositórios e mantém o resumo', by(await secs(), 'Backend').repos.length === 0 && /2 repositórios/.test(by(await secs(), 'Backend').sum) && (await t.ev(`${toggle}.getAttribute('aria-expanded')`)) === 'false');
await t.ev('location.reload()');
await t.until(`document.querySelectorAll('li.repo').length >= 3`, 20000);
t.check('a visão, a ordem e o que está recolhido ficam lembrados', (await t.ev(`${toggle}.getAttribute('aria-expanded')`)) === 'false' && (await secs()).map((s) => s.name).join() === 'Favoritos,Loja e site,Backend,Sem grupo', await secs());
await t.ev(`${toggle}.click()`);
await t.ev(`(() => { const i = document.querySelector('.conn__search'); i.value = 'loja'; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
await sleep(300);
t.check('a busca filtra dentro dos grupos e some com os grupos sem resultado', (await secs()).map((s) => `${s.name}:${s.repos}`).join('|') === 'Backend:loja', await secs());
await t.ev(`(() => { const i = document.querySelector('.conn__search'); i.value = ''; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
await t.until(`document.querySelectorAll('li.repo').length >= 4`, 5000);

// --- larguras, tema claro ---
for (const w of [1500, 1100, 1000]) {
  await t.send('Emulation.setDeviceMetricsOverride', { width: w, height: 900, deviceScaleFactor: 1, mobile: false });
  await sleep(400);
  t.check(`sem rolagem lateral a ${w} px`, (await t.ev(`(() => { const w = document.querySelector('.conn__wrap'); return document.documentElement.scrollWidth <= innerWidth + 1 && w.scrollWidth <= w.clientWidth + 1; })()`)) === true, await t.ev(`(() => { const w = document.querySelector('.conn__wrap'); return [document.documentElement.scrollWidth, innerWidth, w.scrollWidth, w.clientWidth, ...[...document.querySelectorAll('.conn *')].filter((e) => e.getBoundingClientRect().right > w.getBoundingClientRect().right + 1).slice(0, 5).map((e) => (e.className.baseVal ?? e.className) + ':' + Math.round(e.getBoundingClientRect().right))]; })()`));
}
await t.send('Emulation.setDeviceMetricsOverride', { width: 1500, height: 900, deviceScaleFactor: 1, mobile: false });
await t.ev(`document.documentElement.dataset.theme = 'light'`);
await t.shot('grupos-claro');
await t.ev(`document.documentElement.dataset.theme = 'dark'`);

// --- excluir ---
await groupMenu('Backend', 'Excluir grupo');
await t.until(`document.querySelector('[role="alertdialog"]')`, 5000);
t.check('excluir pede confirmação e diz que os repositórios ficam', /continuam no catálogo/.test((await t.text('[role="alertdialog"]')) ?? ''));
await t.ev(`[...document.querySelectorAll('[role="alertdialog"] button')].find((b) => b.textContent.trim() === 'Excluir grupo').click()`);
await t.until(`!document.querySelector('[data-group="Backend"]')`, 5000);
t.check('o grupo some e os repositórios continuam no catálogo', by(await secs(), 'Sem grupo').repos.sort().join() === 'loja,zelador' && (await t.ev(`window.gitNexus.getKnownRepositories().then((l) => l.length)`)) === 4, await secs());
await view('Favoritos');
t.check('visão Favoritos: só eles', (await secs()).map((s) => `${s.name}:${s.repos}`).join('|') === 'Favoritos:site', await secs());
await menu(`${card('site')}.querySelector('[data-testid="home-more"]').click()`, 'Tirar dos favoritos');
t.check('o menu do repositório também tira dos favoritos', (await t.count('[data-testid="home-no-favorites"]')) === 1);
await view('Todos');

const appErrors = t.errors().filter((e) => !/favicon|Failed to fetch|ERR_CONNECTION|Failed to load resource/.test(String(e)));
t.check('sem erros no console', appErrors.length === 0, appErrors);
t.close();
