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
await t.until(`document.activeElement?.dataset.testid === 'home-group-name'`, 5000);
t.check('renomear abre o nome ali mesmo, com o nome atual', (await t.ev(`document.querySelector('[data-testid="home-group-name"]').value`)) === 'Front');
await t.ev(`(() => { const e = document.querySelector('[data-testid="home-group-name"]'); e.value = 'Loja e site'; e.dispatchEvent(new Event('input', { bubbles: true })); })()`);
await t.key('Enter');
await sleep(400);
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

// --- arrastar ---
/** Arrasta um repositório de uma seção para outra (com os eventos do navegador) e devolve se o destino aceitou. */
const drag = (repo, from, to, ctrl = false) => t.ev(`(async () => {
  const src = document.querySelector('[aria-label="${from}"] li.repo[data-repo="${repo}"] [data-testid="home-grip"]');
  const dst = document.querySelector('.sec[aria-label="${to}"]');
  const dt = new DataTransfer();
  const ev = (el, type) => { const e = new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt, ctrlKey: ${ctrl} }); el.dispatchEvent(e); return e.defaultPrevented; };
  ev(src, 'dragstart');
  const ok = ev(dst, 'dragover');
  await new Promise((r) => setTimeout(r, 60));
  const marked = document.querySelector('.conn').dataset.over === dst.dataset.section;
  if (ok) ev(dst, 'drop');
  ev(src, 'dragend');
  await new Promise((r) => setTimeout(r, 400));
  return { ok, marked };
})()`);
const inSec = async (n) => (by(await secs(), n)?.repos ?? []).sort().join();
const d1 = await drag('loja', 'Backend', 'Loja e site');
t.check('arrastar de um grupo para outro move, e o destino fica marcado', d1.ok && d1.marked && (await inSec('Loja e site')) === 'api,loja' && (await inSec('Backend')) === 'api', [d1, await secs()]);
t.check('o app diz o que mudou', /loja: agora em Loja e site/.test((await t.text('.msg')) ?? ''), await t.text('.msg'));
await drag('loja', 'Loja e site', 'Backend', true);
t.check('com Ctrl o repositório fica nos dois', (await inSec('Loja e site')) === 'api,loja' && (await inSec('Backend')) === 'api,loja');
await drag('zelador', 'Sem grupo', 'Backend');
t.check('arrastar quem não tem grupo põe no grupo', (await inSec('Backend')) === 'api,loja,zelador' && !by(await secs(), 'Sem grupo'));
const same = await drag('api', 'Backend', 'Backend');
t.check('soltar no próprio grupo não é aceito', same.ok === false && same.marked === false);
await drag('zelador', 'Backend', 'Favoritos');
t.check('arrastar para Favoritos marca a estrela e mantém o grupo', (await inSec('Favoritos')) === 'site,zelador' && (await inSec('Backend')) === 'api,loja,zelador');
await t.ev(`${star('zelador')}.click()`);
await sleep(300);

// --- selecionar vários ---
await t.ev(`document.querySelector('[data-testid="home-select"]').click()`);
await t.until(`document.querySelector('[data-testid="home-pick"]')`, 5000);
t.check('sem seleção, "Grupos…" fica desligado', (await t.ev(`document.querySelector('[data-testid="home-pick-groups"]').disabled`)) === true);
await t.ev(`${card('zelador')}.querySelector('.repo__main').click()`);
await sleep(200);
t.check('no modo de seleção, clicar no cartão marca em vez de abrir', (await t.text('[data-testid="home-picked"]'))?.trim() === '1 selecionado' && (await t.count('[data-testid="repo-view-tab"]')) === 0);
await t.ev(`${card('site')}.querySelector('.repo__pick').focus()`);
await t.key(' ');
await sleep(250);
t.check('teclado: a barra de espaço marca a caixa, que tem nome', (await t.text('[data-testid="home-picked"]'))?.trim() === '2 selecionados' && (await t.ev(`${card('site')}.querySelector('.repo__pick').getAttribute('aria-label')`)) === 'Selecionar site', await t.text('[data-testid="home-picked"]'));
await t.shot('grupos-selecao');
await t.ev(`document.querySelector('[data-testid="home-pick-groups"]').click()`);
await t.until(`document.querySelector('[data-testid="groups-dialog"]')`, 5000);
t.check('o diálogo fala de vários, e um grupo com só alguns deles fica "parcial"', /Grupos de 2 repositórios/.test((await t.text('[data-testid="groups-dialog"]')) ?? '') && (await t.ev(`document.querySelector('input[data-group="Backend"]').indeterminate`)) === true);
await t.ev(`document.querySelector('input[data-group="Loja e site"]').click()`);
await sleep(400);
await t.key('Escape');
await sleep(250);
t.check('os dois entram no grupo de uma vez', (await inSec('Loja e site')) === 'api,loja,site,zelador', await secs());
const many = await drag('site', 'Loja e site', 'Backend');
t.check('arrastar um selecionado leva todos os selecionados', many.ok && (await inSec('Loja e site')) === 'api,loja' && (await inSec('Backend')) === 'api,loja,site,zelador', await secs());
await t.ev(`document.querySelector('[data-testid="home-pick-all"]').click()`);
await sleep(200);
t.check('"Selecionar todos" conta cada repositório uma vez', (await t.text('[data-testid="home-picked"]'))?.trim() === '4 selecionados');
await t.ev(`(() => { const i = document.querySelector('.conn__search'); i.value = 'loja'; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
await sleep(300);
t.check('o que a busca escondeu não conta na seleção', (await t.text('[data-testid="home-picked"]'))?.trim() === '1 selecionado', await t.text('[data-testid="home-picked"]'));
await t.ev(`(() => { const i = document.querySelector('.conn__search'); i.value = ''; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
await sleep(300);
await t.ev(`document.querySelector('[data-testid="home-select"]').click()`);
await sleep(200);
t.check('sair da seleção tira as caixas', (await t.count('.repo__pick')) === 0);
const ids = Object.fromEntries((await t.ev('window.gitNexus.getKnownRepositories()')).map((r) => [r.name, r.id]));
const groupId = (await t.ev('window.gitNexus.getRepoGroups()')).groups.find((g) => g.name === 'Backend').id;
await t.ev(`window.gitNexus.changeRepoGroups({ type: 'assign', id: ${lit(groupId)}, repoIds: [${lit(ids.zelador)}, ${lit(ids.site)}], on: false })`);
const outro = (await t.ev('window.gitNexus.getRepoGroups()')).groups.find((g) => g.name === 'Loja e site').id;
await t.ev(`window.gitNexus.changeRepoGroups({ type: 'assign', id: ${lit(outro)}, repoIds: [${lit(ids.loja)}], on: false })`);
await t.ev('location.reload()');
await ready();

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

// --- os conjuntos salvos da pesquisa (de antes dos grupos) viram grupos na primeira abertura ---
for (const g of (await t.ev('window.gitNexus.getRepoGroups()')).groups) await t.ev(`window.gitNexus.changeRepoGroups({ type: 'delete', id: ${lit(g.id)} })`);
await t.ev(`window.gitNexus.changeRepoGroups({ type: 'create', name: 'Front', repoIds: [${lit(ids.site)}] })`);
const old = [{ name: 'Back', ids: [ids.api, ids.zelador] }, { name: 'Front', ids: [ids.loja] }];
await t.ev(`localStorage.setItem('gitnexus.searchRepoSets', ${lit(JSON.stringify(old))}); localStorage.setItem('gitnexus.home', '{"view":"groups","sort":"name"}')`);
await reload();
await t.until(`document.querySelector('[data-group="Back"]')`, 8000);
const moved = (await t.ev('window.gitNexus.getRepoGroups()')).groups.map((g) => `${g.name}:${g.repoIds.join()}`).join('|');
t.check('conjuntos antigos: mesmo conteúdo, e o nome já usado por outro grupo ganha "(2)"', moved === `Front:${ids.site}|Back:${ids.api},${ids.zelador}|Front (2):${ids.loja}`, moved);
t.check('aparecem na tela inicial com os repositórios', by(await secs(), 'Back').repos.join() === 'api,zelador' && by(await secs(), 'Front (2)').repos.join() === 'loja', await secs());
t.check('o app avisa que os conjuntos agora são grupos', /2 conjuntos salvos da pesquisa agora são grupos/.test((await t.text('.msg')) ?? ''), await t.text('.msg'));
t.check('as preferências antigas ficam limpas', (await t.ev(`localStorage.getItem('gitnexus.searchRepoSets')`)) === null);
await t.shot('grupos-conjuntos-migrados');
await reload();
t.check('abrir de novo não repete os grupos nem o aviso', (await t.ev('window.gitNexus.getRepoGroups()')).groups.length === 3 && (await t.count('.msg')) === 0);
await t.ev(`localStorage.removeItem('gitnexus.home')`);

const appErrors = t.errors().filter((e) => !/favicon|Failed to fetch|ERR_CONNECTION|Failed to load resource/.test(String(e)));
t.check('sem erros no console', appErrors.length === 0, appErrors);
t.close();
