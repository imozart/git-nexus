// Worktrees do mesmo repositório num cartão só na tela inicial (#307), com git de verdade: juntar, abrir cada um pelo menu, mostrar e esconder os cartões, o aviso de
// alterações no que está escondido, e estrela, grupos, seleção e arraste valendo para todos.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { connect, git, lit, mkRepo, sleep, tmpRoot } from '../lib.mjs';

const OUT = process.argv[2];
const report = {};
process.on('exit', () => console.log(JSON.stringify(report, null, 2)));
const t = await connect(OUT, report);
await t.ev(`localStorage.setItem('gitnexus.locale', 'pt-BR'); localStorage.setItem('gitnexus.autoFetch', '0'); localStorage.setItem('gitnexus.home', '{"sort":"name"}')`);
const root = tmpRoot('gn-wt-');
const tour = mkRepo(root, 'tour', { files: { 'a.txt': 'a\n' }, branch: 'main' });
git(tour, 'worktree', 'add', '-q', '-b', 'fix/login', join(root, 'tour-fix'));
git(tour, 'worktree', 'add', '-q', '-b', 'feat/mapa', join(root, 'tour-mapa'));
writeFileSync(join(root, 'tour-fix', 'a.txt'), 'mudou\n');
for (const p of [join(root, 'tour-fix'), tour, join(root, 'tour-mapa'), mkRepo(root, 'alfa', { files: { 'a.txt': 'a\n' }, branch: 'main' })]) await t.ev(`window.gitNexus.addRepositoryPath(${lit(p)})`);
const ready = async (n) => {
  await t.until(`document.querySelectorAll('li.repo').length >= ${n}`, 20000);
  await t.until(`[...document.querySelectorAll('li.repo')].every((r) => !/carregando/i.test(r.textContent))`, 30000);
  await sleep(300);
};
const reload = async (n) => {
  await t.ev('location.reload()');
  await ready(n);
};
const cards = (sec = '') => t.ev(`[...document.querySelectorAll(${lit(sec ? `[aria-label="${sec}"] li.repo` : 'li.repo')})].map((r) => (r.classList.contains('repo--child') ? '>' : '') + r.dataset.repo).join(' ')`);
const wt = `document.querySelector('[data-testid="home-worktrees"]')`;
const openMenu = async (expr) => {
  await t.ev(`${expr}.click()`);
  await t.until(`document.querySelector('.ctx__item')`, 5000);
};
const items = () => t.ev(`[...document.querySelectorAll('.ctx__item')].map((i) => i.textContent.trim())`);
const pick = async (label) => {
  await t.ev(`[...document.querySelectorAll('.ctx__item')].find((i) => i.textContent.trim().startsWith(${lit(label)})).click()`);
  await sleep(350);
};
const data = () => t.ev('window.gitNexus.getRepoGroups()');
await reload(2);

// --- juntar ---
t.check('três worktrees viram um cartão, com o nome da pasta principal', (await cards()) === 'alfa tour', await cards());
t.check('o botão diz quantos são, e tem nome para leitores de tela', (await t.ev(`${wt}.textContent.replace(/\\s+/g, '').startsWith('3worktrees')`)) && (await t.ev(`${wt}.getAttribute('aria-label')`)) === '3 worktrees de tour', await t.ev(`${wt}.outerHTML`));
t.check('avisa que uma das pastas escondidas tem alterações', /1 das outras tem alterações/.test(await t.ev(`${wt}.getAttribute('aria-description')`)) && (await t.ev(`${wt}.className`)).includes('tone-warn'));
t.check('a contagem continua a do catálogo', /Mostrando 4 de 4/.test(await t.text('[data-testid="home-count"]')), await t.text('[data-testid="home-count"]'));
await t.shot('worktrees-cartao');

// --- o menu ---
await t.ev(`${wt}.focus()`);
await t.key('Enter');
await t.until(`document.querySelector('.ctx__item')`, 5000);
t.check('pelo teclado: o menu lista cada pasta, com a branch e as alterações, a principal primeiro', (await items()).join(' | ') === 'tour · main | tour-fix · fix/login · 1 alteração | tour-mapa · feat/mapa | Mostrar os cartões' || /^tour · main \| tour-fix · fix\/login · .*alter.* \| tour-mapa · feat\/mapa \| Mostrar os cartões$/.test((await items()).join(' | ')), await items());
t.check('o foco entra no menu', await t.ev(`document.activeElement.classList.contains('ctx__item')`));
await pick('tour-mapa');
await t.until(`document.querySelector('.rv__btns')`, 20000);
t.check('escolher uma pasta abre aquela pasta', /tour-mapa/.test(await t.ev(`document.querySelector('.tab--active, [role="tab"][aria-selected="true"]')?.textContent ?? document.body.innerText.slice(0, 200)`)));
await reload(2).catch(() => undefined);
await t.ev(`[...document.querySelectorAll('[role="tab"]')].find((x) => /Repositórios/.test(x.textContent))?.click()`);
await ready(2);

// --- mostrar e esconder ---
await openMenu(wt);
await pick('Mostrar os cartões');
await ready(4);
t.check('mostrar: os outros vêm logo abaixo, recuados', (await cards()) === 'alfa tour >tour-fix >tour-mapa', await cards());
t.check('com tudo à mostra, o botão não precisa avisar', !(await t.ev(`${wt}.className`)).includes('tone-warn'));
await t.shot('worktrees-mostrar');
await reload(4);
t.check('continua à mostra depois de recarregar', (await cards()) === 'alfa tour >tour-fix >tour-mapa', await cards());
await t.ev(`document.querySelector('li.repo[data-repo="tour-fix"] [data-testid="home-star"]').click()`);
await t.until(`document.querySelector('[aria-label="Favoritos"] li.repo')`, 5000);
t.check('à mostra, a estrela vale só para aquela pasta', (await cards('Favoritos')) === 'tour-fix' && (await data()).favorites.length === 1, await cards('Favoritos'));
await t.ev(`document.querySelector('[aria-label="Favoritos"] li.repo [data-testid="home-star"]').click()`);
await t.until(`!document.querySelector('[aria-label="Favoritos"]')`, 5000);
await openMenu(wt);
await pick('Juntar num cartão só');
t.check('juntar de novo', (await cards()) === 'alfa tour', await cards());

// --- as ações valem para todos ---
await t.ev(`document.querySelector('li.repo[data-repo="tour"] [data-testid="home-star"]').click()`);
await t.until(`document.querySelector('[aria-label="Favoritos"] li.repo')`, 5000);
await sleep(400);
t.check('junto, a estrela leva os três, num cartão só', (await cards('Favoritos')) === 'tour' && (await data()).favorites.length === 3, await cards('Favoritos'));
await t.ev(`document.querySelector('li.repo[data-repo="tour"] [data-testid="home-star"]').click()`);
await t.until(`!document.querySelector('[aria-label="Favoritos"]')`, 5000);
t.check('e tira os três', (await data()).favorites.length === 0);
await openMenu(`document.querySelector('li.repo[data-repo="tour"] [data-testid="home-more"]')`);
t.check('o menu diz que remover vale só para a pasta do cartão', (await items()).includes('Remover só tour do catálogo'), await items());
await pick('Grupos…');
await t.until(`document.querySelector('[data-testid="groups-dialog"]')`, 5000);
t.check('Grupos… vale para as três pastas', /Grupos de 3 repositórios/.test(await t.text('[data-testid="groups-dialog"]')));
await t.ev(`(() => { const e = document.querySelector('[data-testid="groups-name"]'); e.value = 'Viagem'; e.dispatchEvent(new Event('input', { bubbles: true })); })()`);
await sleep(150);
await t.ev(`document.querySelector('[data-testid="groups-create"]').click()`);
await sleep(400);
await t.key('Escape');
await t.ev(`[...document.querySelectorAll('[data-testid="home-view"] .gn-seg__opt')].find((o) => o.textContent.trim() === 'Grupos').click()`);
await t.until(`document.querySelector('[data-group="Viagem"] li.repo')`, 5000);
await sleep(300);
t.check('na visão de grupos também é um cartão só', (await cards('Viagem')) === 'tour' && (await data()).groups[0].repoIds.length === 3, await cards('Viagem'));
await t.ev(`(() => { const dt = new DataTransfer(); const f = (s, type) => document.querySelector(s).dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt })); f('[data-group="Viagem"] li.repo [data-testid="home-grip"]', 'dragstart'); f('[data-section="none"]', 'dragover'); f('[data-section="none"]', 'drop'); })()`);
await t.until(`!document.querySelector('[data-group="Viagem"] li.repo')`, 5000);
t.check('arrastar o cartão leva as três pastas', (await data()).groups[0].repoIds.length === 0, await data());
await t.ev(`document.querySelector('[data-testid="home-select"]').click()`);
await sleep(250);
await t.ev(`document.querySelector('li.repo[data-repo="tour"] .repo__pick').click()`);
await sleep(250);
t.check('selecionar o cartão seleciona as três', /3 selecionados/.test(await t.text('[data-testid="home-picked"]')), await t.text('[data-testid="home-picked"]'));
await t.ev(`document.querySelector('[data-testid="home-select"]').click()`);

// --- busca, densidades e o que sai do catálogo ---
await t.ev(`[...document.querySelectorAll('[data-testid="home-view"] .gn-seg__opt')].find((o) => o.textContent.trim() === 'Todos').click()`);
await t.ev(`(() => { const e = document.querySelector('.conn__search'); e.value = 'mapa'; e.dispatchEvent(new Event('input', { bubbles: true })); })()`);
await sleep(400);
t.check('a busca acha a pasta escondida, num cartão comum', (await cards()) === 'tour-mapa' && (await t.count('[data-testid="home-worktrees"]')) === 0, await cards());
await t.ev(`(() => { const e = document.querySelector('.conn__search'); e.value = ''; e.dispatchEvent(new Event('input', { bubbles: true })); })()`);
await sleep(400);
for (const d of ['Compacto', 'Tabela']) {
  await t.ev(`[...document.querySelectorAll('[data-testid="home-density"] .gn-seg__opt')].find((o) => o.textContent.trim() === ${lit(d)}).click()`);
  await sleep(350);
  const fits = await t.ev(`(() => { const c = document.querySelector('li.repo[data-repo="tour"] .repo__c--name'); const b = c.querySelector('.repo__wt').getBoundingClientRect(); const n = c.getBoundingClientRect(); return b.right <= n.right + 1 && c.querySelector('strong').getBoundingClientRect().width > 20; })()`);
  t.check(`${d}: o botão cabe ao lado do nome`, fits);
  await t.shot(`worktrees-${d.toLowerCase()}`);
}
const all = Object.fromEntries((await t.ev('window.gitNexus.getKnownRepositories()')).map((r) => [r.name, r.id]));
await t.ev(`window.gitNexus.removeRepository(${lit(all.tour)})`);
await reload(2);
t.check('sem a pasta principal no catálogo, as outras continuam juntas', (await cards()) === 'alfa tour-fix' && (await t.ev(`${wt}.textContent.trim().startsWith('2')`)), await cards());
await t.ev(`localStorage.removeItem('gitnexus.home')`);
for (const g of (await data()).groups) await t.ev(`window.gitNexus.changeRepoGroups({ type: 'delete', id: ${lit(g.id)} })`);

const appErrors = t.errors().filter((e) => !/favicon|Failed to fetch|ERR_CONNECTION|Failed to load resource/.test(String(e)));
t.check('sem erros no console', appErrors.length === 0, appErrors);
t.close();
