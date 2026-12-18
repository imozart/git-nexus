// Barra lateral do repositório e cabeçalho refeito (#411): as seções com contagem e o filtro; trocar de branch pela lateral (com confirmação quando há
// alterações); o menu de contexto (renomear); abrir uma tag e um stash; dobrar até os ícones e a largura lembradas; tudo pelo teclado; o cabeçalho a 1280 px
// sem quebrar (Pull, Push, Fetch e Stash com ícone e texto); o seletor de branch com as ações na linha e o rodapé.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { connect, git, lit, mkRepo, sleep, tmpRoot } from '../lib.mjs';

const OUT = process.argv[2];
const report = {};
process.on('exit', () => console.log(JSON.stringify(report, null, 2)));
const t = await connect(OUT, report);
await t.ev(`localStorage.setItem('gitnexus.locale', 'pt-BR'); localStorage.setItem('gitnexus.autoFetch', '0'); localStorage.setItem('gitnexus.theme', 'dark'); localStorage.removeItem('gitnexus.repoSidebar')`);
await t.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 860, deviceScaleFactor: 1, mobile: false });

// main e duas branches, uma remota, uma tag, um stash e um worktree
const root = tmpRoot('gn-lat-');
const remote = join(root, 'remoto.git');
git(root, 'init', '-q', '--bare', '-b', 'main', remote);
const R = mkRepo(root, 'api-pedidos', { files: { 'a.txt': 'um\n', 'b.txt': 'b\n' } });
git(R, 'remote', 'add', 'origin', remote);
git(R, 'push', '-q', '-u', 'origin', 'main');
git(R, 'tag', 'v1.0.0');
git(R, 'checkout', '-qb', 'feat/relatorio');
writeFileSync(join(R, 'b.txt'), 'b\nrelatorio\n');
git(R, 'commit', '-qam', 'relatório');
git(R, 'push', '-q', '-u', 'origin', 'feat/relatorio');
git(R, 'checkout', '-q', 'main');
git(R, 'branch', 'fix/arredondar');
writeFileSync(join(R, 'a.txt'), 'um\nguardado\n');
git(R, 'stash', 'push', '-q', '-m', 'wip: filtro de região');
git(R, 'worktree', 'add', '-q', '-b', 'hotfix/frete', join(root, 'api-pedidos-hotfix'));

await t.ev(`window.gitNexus.addRepositoryPath(${lit(R)})`);
await t.ev('location.reload()');
await t.until(`document.querySelector('li.repo')`, 25000);
await t.ev(`document.querySelector('li.repo .repo__btns button').click()`);
const P = '.core__pane:not([style*="display: none"]) ';
const q = (sel) => `document.querySelector(${lit(P + sel)})`;
const row = (key) => q(`[data-row="${key}"]`);
await t.need(q('[data-section="worktrees"] [data-row]'), 25000, 'a barra lateral com o worktree');
await sleep(500);

// ---- seções e contagem --------------------------------------------------------------------------------------------------------------------------------------------
const secs = await t.ev(`[...document.querySelectorAll(${lit(P + '[data-section]')})].map((s) => s.dataset.section + ':' + s.querySelector('.rsb__count').textContent.trim())`);
t.check('seções Locais, Remotas, Tags, Stashes e Worktrees com a contagem (sem servidor, sem Pull requests)', secs.join('|') === 'local:4|remote:2|tags:1|stashes:1|worktrees:1', secs);
const locals = await t.ev(`[...document.querySelectorAll(${lit(P + '[data-section="local"] [data-row]')})].map((b) => b.querySelector('.rsb__name').textContent + (b.getAttribute('aria-current') ? '*' : ''))`);
t.check('a branch atual vem primeiro e marcada', locals[0] === 'main*' && locals.length === 4, locals);
t.check('o worktree aparece pelo nome da pasta, com a branch', (await t.ev(`${q('[data-section="worktrees"] [data-row]')}.innerText.replace(/\\s+/g, ' ').trim()`)) === 'api-pedidos-hotfix hotfix/frete');
t.check('a contagem tem nome para o leitor de tela', (await t.ev(`${q('[data-section="local"] .rsb__count')}.getAttribute('aria-label')`)) === '4 itens');

// filtro
const setFilter = (v) => t.ev(`(() => { const i = ${q('[data-testid="rsb-filter"]')}; i.value = ${lit(v)}; i.dispatchEvent(new Event('input')); })()`);
await setFilter('RELAT');
await sleep(250);
const found = await t.ev(`[...document.querySelectorAll(${lit(P + '[data-row]')})].map((b) => b.dataset.row)`);
t.check('o filtro vale em todas as seções e não diferencia maiúscula', found.join('|') === 'local:feat/relatorio|remote:origin/feat/relatorio', found);
t.check('a seção sem resultado diz que nada bate', (await t.ev(`${q('[data-section="tags"] .rsb__empty')}?.textContent.trim()`)) === 'Nada com esse filtro.');
await setFilter('');
await sleep(250);

// ---- cabeçalho a 1280 px ------------------------------------------------------------------------------------------------------------------------------------------
const box = (sel) => t.ev(`(() => { const e = ${q(sel)}; if (!e) return null; const r = e.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom, w: r.width }; })()`);
const head = await t.ev(`(() => { const e = ${q('.rv__head')}; const r = e.getBoundingClientRect(); return { band: e.dataset.band, sobra: e.scrollWidth - e.clientWidth, h: Math.round(r.height), doc: document.documentElement.scrollWidth - document.documentElement.clientWidth }; })()`);
t.check('a 1280 px o cabeçalho é uma linha só, largo e sem rolagem lateral', head.band === 'wide' && head.sobra <= 0 && head.doc <= 0 && head.h <= 52, head);
const acts = await t.ev(`[...${q('[data-testid="repo-actions"]')}.querySelectorAll('button')].map((b) => b.getAttribute('aria-label') + (b.querySelector('.rv__lbl') ? '+txt' : '') + (b.querySelector('svg') ? '+ico' : ''))`);
t.check('ações Pull, Push, Fetch e Stash com ícone e texto; Terminal e Editor à direita', acts.join('|') === 'Pull+txt+ico|Push+txt+ico|Fetch+txt+ico|Stash+txt+ico|Terminal+ico|Editor+ico', acts);
const id = await box('.rv__id');
const bar = await box('[data-testid="repo-actions"]');
const more = await box('[data-testid="more-actions"]');
t.check('identidade, ações e "Mais ações" não se sobrepõem', id.r <= bar.l + 1 && bar.r <= more.l + 1 && more.r <= 1280, { id, bar, more });
t.check('o cabeçalho fica acima das abas e a lateral abaixo delas', (await box('.rv__head')).b <= (await box('.rvs')).t + 1 && (await box('[data-testid="repo-sidebar"]')).t >= (await box('.rvs')).b - 1, { head: await box('.rv__head'), tabs: await box('.rvs') });
await t.shot('lateral-1280');

// ---- trocar de branch pela lateral -----------------------------------------------------------------------------------------------------------------------------
const branchName = () => t.ev(`${q('.bp__name')}?.textContent.trim()`);
await t.ev(`${row('local:feat/relatorio')}.click()`);
await t.need(`${q('.bp__name')}?.textContent.trim() === 'feat/relatorio'`, 15000, 'trocou para feat/relatorio');
t.check('sem alterações, um clique troca de branch', git(R, 'branch', '--show-current').trim() === 'feat/relatorio');
await t.until(`${row('local:feat/relatorio')}?.getAttribute('aria-current') === 'true'`, 8000);
t.check('a lateral acompanha: a atual muda', (await t.ev(`${row('local:feat/relatorio')}.getAttribute('aria-current')`)) === 'true');

// com alterações: confirma antes
writeFileSync(join(R, 'a.txt'), 'um\nmudado\n');
await sleep(300);
await t.ev(`${row('local:main')}.click()`);
await t.need(`document.querySelector('[role="alertdialog"]')`, 8000, 'a confirmação de troca');
const dlg = await t.ev(`document.querySelector('[role="alertdialog"]').innerText`);
t.check('com alterações, pede confirmação dizendo quantas', /Trocar para main\?/.test(dlg) && /1 alteração/.test(dlg), dlg);
t.check('o foco começa em Cancelar', (await t.ev(`document.activeElement?.hasAttribute('data-cancel')`)) === true);
await t.ev(`[...document.querySelectorAll('[role="alertdialog"] button')].find((b) => b.textContent.trim() === 'Trocar').click()`);
await t.need(`${q('.bp__name')}?.textContent.trim() === 'main'`, 15000, 'trocou para main');
t.check('confirmando, troca e a alteração vai junto', git(R, 'branch', '--show-current').trim() === 'main' && git(R, 'status', '--porcelain').includes('a.txt'));

// Stash do cabeçalho: guarda tudo e a lateral conta mais um
await t.ev(`${q('[data-testid="head-stash"]')}.click()`);
await t.need(`${q('[data-section="stashes"] .rsb__count')}?.textContent.trim() === '2'`, 15000, 'o stash novo na lateral');
t.check('Stash do cabeçalho guarda as alterações e a lateral mostra 2 stashes', git(R, 'status', '--porcelain').trim() === '');

// ---- menu de contexto: renomear -----------------------------------------------------------------------------------------------------------------------------------
await t.ev(`(() => { const b = ${row('local:fix/arredondar')}; const r = b.getBoundingClientRect(); b.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.left + 30, clientY: r.top + 8 })); })()`);
await t.need(`document.querySelector('[role="menu"]')`, 5000, 'o menu da branch');
const mitems = await t.ev(`[...document.querySelectorAll('[role="menu"] [role="menuitem"]')].map((b) => b.textContent.trim())`);
t.check('o menu da branch tem Comparar, Merge, Rebase, Renomear e Apagar', ['Comparar com a atual', 'Merge na branch atual…', 'Rebase da atual sobre esta…', 'Renomear…', 'Apagar…'].every((n) => mitems.includes(n)), mitems);
await t.ev(`[...document.querySelectorAll('[role="menu"] [role="menuitem"]')].find((b) => b.textContent.trim() === 'Renomear…').click()`);
await t.need(`document.querySelector('[data-testid="bd-rename"]')`, 8000, 'o diálogo de renomear');
t.check('o diálogo traz o nome atual', (await t.ev(`document.querySelector('[data-testid="bd-rename"]').value`)) === 'fix/arredondar');
await t.ev(`(() => { const i = document.querySelector('[data-testid="bd-rename"]'); i.value = 'fix/arredondamento'; i.dispatchEvent(new Event('input')); i.form.requestSubmit(); })()`);
await t.need(`${row('local:fix/arredondamento')}`, 12000, 'a branch renomeada na lateral');
t.check('renomear pela lateral muda a branch no Git', git(R, 'branch', '--list', 'fix/*').trim() === 'fix/arredondamento');

// ---- tag e stash abrem onde se trabalha com eles ---------------------------------------------------------------------------------------------------------------
await t.ev(`${q('[data-section="tags"] [data-row]')}.click()`);
await t.need(`${q('[data-view="graph"]')}?.getAttribute('aria-selected') === 'true'`, 10000, 'o histórico aberto');
t.check('a tag abre no histórico', true);
await t.need(q('[data-testid="gv-row"]'), 15000, 'o grafo');
await sleep(300);
const gh = await t.ev(`(() => { const e = ${q('.gv__head')}; return { band: e.dataset.band, h: Math.round(e.getBoundingClientRect().height), sobra: e.scrollWidth - e.clientWidth }; })()`);
t.check('a 1280 px, com a barra lateral aberta, a barra do Grafo fica numa linha só', gh.h <= 50 && gh.sobra <= 0, gh);
await t.shot('lateral-grafo-1280');
await t.ev(`${q('[data-section="stashes"] [data-row]')}.click()`);
await t.need(`${q('[data-view="tools"]')}?.getAttribute('aria-selected') === 'true' && ${q('[data-testid="stash-save-open"]')}`, 10000, 'o stash nas ferramentas');
t.check('o stash abre em Ferramentas › Stash', true);
await t.ev(`${q('[data-view="repo"]')}.click()`);
await sleep(400);

// ---- teclado ------------------------------------------------------------------------------------------------------------------------------------------------------
const tabbables = await t.ev(`[...document.querySelectorAll(${lit(P + '[data-row]')})].filter((b) => b.tabIndex === 0).length`);
t.check('a lista é um só ponto no Tab (as setas andam por ela)', tabbables === 1);
await t.ev(`document.querySelector(${lit(P + '[data-row][tabindex="0"]')}).focus()`);
const focused = () => t.ev(`document.activeElement?.dataset.row ?? null`);
t.check('o Tab volta à última linha usada (o stash aberto há pouco)', (await focused()) === 'stashes:stash@{0}');
await t.ev(`document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }))`);
const f0 = await focused();
await t.key('ArrowDown');
const f1 = await focused();
await t.key('ArrowUp');
t.check('↓ e ↑ andam pela lista', f0 === 'local:main' && f1 === 'local:feat/relatorio' && (await focused()) === 'local:main', { f0, f1 });
await t.ev(`document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }))`);
t.check('End vai ao último item (o worktree)', (await focused())?.startsWith('worktrees:'));
await t.ev(`document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }))`);
await t.ev(`document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'F10', shiftKey: true, bubbles: true }))`);
await t.need(`document.querySelector('[role="menu"]')`, 4000, 'o menu pelo teclado');
t.check('Shift+F10 abre o menu da linha com o foco no primeiro item ativo', (await t.ev(`document.activeElement?.getAttribute('role')`)) === 'menuitem');
await t.key('Escape');
await sleep(200);

// largura pelo teclado, lembrada
const w0 = await t.ev(`Math.round(${q('[data-testid="repo-sidebar"]')}.getBoundingClientRect().width)`);
await t.ev(`${q('[data-testid="rsb-resize"]')}.focus()`);
await t.key('ArrowRight');
await t.key('ArrowRight');
await sleep(200);
const w1 = await t.ev(`Math.round(${q('[data-testid="repo-sidebar"]')}.getBoundingClientRect().width)`);
t.check('a borda é um separador que muda a largura com as setas', w1 === w0 + 32 && (await t.ev(`${q('[data-testid="rsb-resize"]')}.getAttribute('aria-valuenow')`)) === String(w1), { w0, w1 });
t.check('a largura fica guardada', JSON.parse(await t.ev(`localStorage.getItem('gitnexus.repoSidebar')`)).width === w1);

// dobrar até os ícones (teclado), lembrado depois de recarregar
await t.ev(`${q('[data-testid="rsb-toggle"]')}.focus()`);
await t.key('Enter');
await t.need(`${q('[data-testid="repo-sidebar"]')}.dataset.collapsed === 'true'`, 4000, 'a barra dobrada');
const rail = await t.ev(`[...document.querySelectorAll(${lit(P + '[data-rail]')})].map((b) => b.getAttribute('aria-label'))`);
t.check('dobrada, fica um ícone por seção com o nome e a contagem', rail.join('|') === 'Locais: 4|Remotas: 2|Tags: 1|Stashes: 2|Worktrees: 1', rail);
t.check('dobrada, ocupa só a faixa dos ícones', (await t.ev(`Math.round(${q('[data-testid="repo-sidebar"]')}.getBoundingClientRect().width)`)) <= 46);
await t.shot('lateral-dobrada');
await t.ev('location.reload()');
await t.until(`document.querySelector('li.repo')`, 25000);
await t.ev(`document.querySelector('li.repo .repo__btns button').click()`);
await t.need(q('[data-rail="tags"]'), 20000, 'a barra continua dobrada depois de recarregar');
t.check('dobrar fica lembrado', (await t.ev(`${q('[data-testid="repo-sidebar"]')}.dataset.collapsed`)) === 'true');
await t.ev(`${q('[data-rail="tags"]')}.click()`);
await t.need(`${q('[data-testid="repo-sidebar"]')}.dataset.collapsed === 'false'`, 4000, 'a barra aberta');
await sleep(150);
t.check('o ícone de uma seção abre a barra com o foco no título dela', (await t.ev(`document.activeElement?.dataset.sectionHead`)) === 'tags');
t.check('e com a largura lembrada', (await t.ev(`Math.round(${q('[data-testid="repo-sidebar"]')}.getBoundingClientRect().width)`)) === w1);

// ---- seletor de branch refeito ------------------------------------------------------------------------------------------------------------------------------------
await t.ev(`${q('.bp__btn')}.click()`);
await t.need(`document.querySelector('.bp__panel .bp__row')`, 8000, 'o seletor aberto');
t.check('a busca fica no topo e tem o foco', (await t.ev(`document.activeElement === document.querySelector('.bp__search input') && document.querySelector('.bp__panel').firstElementChild.classList.contains('bp__search')`)) === true);
const foot = await t.ev(`[...document.querySelectorAll('.bp__foot button')].map((b) => b.textContent.trim())`);
t.check('o rodapé tem "Nova branch" e "Limpar mergeadas"', foot.join('|') === 'Nova branch…|Limpar mergeadas…', foot);
t.check('a atual vem marcada como "atual"', (await t.ev(`document.querySelector('.bp__row--cur').closest('.bp__line').querySelector('[data-testid="bp-current"]')?.textContent.trim()`)) === 'atual');
// mouse por cima de uma linha: as ações aparecem
const line = `[...document.querySelectorAll('.bp__row')].find((r) => r.dataset.branch === 'local:feat/relatorio')`;
const c = await t.ev(`(() => { const r = ${line}.getBoundingClientRect(); return { x: r.left + 40, y: r.top + r.height / 2 }; })()`);
const actsShown = () => t.ev(`getComputedStyle(${line}.closest('.bp__line').querySelector('.bp__acts')).display`);
const before = await actsShown();
await t.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: c.x, y: c.y });
await sleep(200);
t.check('as ações da linha aparecem com o mouse por cima', before === 'none' && (await actsShown()) === 'flex', { before });
t.check('as ações da linha ficam fora do Tab (o teclado tem Enter e o menu)', (await t.ev(`[...${line}.closest('.bp__line').querySelectorAll('.bp__acts button')].every((b) => b.tabIndex === -1)`)) === true);
await t.shot('seletor-acoes');
await t.ev(`${line}.closest('.bp__line').querySelector('[data-testid="bp-switch"]').click()`);
await t.need(`${q('.bp__name')}?.textContent.trim() === 'feat/relatorio'`, 15000, 'trocou pelo botão da linha');
t.check('"Trocar" na linha troca de branch', git(R, 'branch', '--show-current').trim() === 'feat/relatorio');

// ---- janela estreita: só os ícones, sem mudar o que ficou guardado ------------------------------------------------------------------------------------------------
await t.key('Escape');
await t.send('Emulation.setDeviceMetricsOverride', { width: 1100, height: 860, deviceScaleFactor: 1, mobile: false });
await t.need(`${q('[data-testid="repo-sidebar"]')}.dataset.collapsed === 'true'`, 4000, 'a barra só com ícones a 1100 px');
t.check('a 1100 px a barra fica só com os ícones e a preferência continua "aberta"', JSON.parse(await t.ev(`localStorage.getItem('gitnexus.repoSidebar')`)).collapsed === false);
await t.ev(`${q('[data-testid="rsb-toggle"]')}.click()`);
t.check('"Abrir" mostra a barra inteira mesmo estreita', (await t.until(`${q('[data-testid="repo-sidebar"]')}.dataset.collapsed === 'false'`, 3000)) === true);
await t.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 860, deviceScaleFactor: 1, mobile: false });
await sleep(300);
t.check('de volta a 1280 px, a barra aberta como estava', (await t.ev(`${q('[data-testid="repo-sidebar"]')}.dataset.collapsed`)) === 'false');

// ---- tema claro, em inglês ----------------------------------------------------------------------------------------------------------------------------------------
await t.ev(`localStorage.setItem('gitnexus.locale', 'en'); localStorage.setItem('gitnexus.theme', 'light')`);
await t.ev('location.reload()');
await t.until(`document.querySelector('li.repo')`, 25000);
await t.ev(`document.querySelector('li.repo .repo__btns button').click()`);
await t.need(q('[data-section="local"] [data-row]'), 20000, 'a lateral em inglês');
await sleep(500);
const en = await t.ev(`[...document.querySelectorAll(${lit(P + '.rsb__title')})].map((s) => s.textContent.trim())`);
t.check('em inglês: as seções', en.join('|') === 'Local|Remote|Tags|Stashes|Worktrees', en);
t.check('em inglês: o cabeçalho cabe a 1280 px', (await t.ev(`(() => { const e = ${q('.rv__head')}; return e.scrollWidth <= e.clientWidth; })()`)) === true);
await t.shot('lateral-claro-en');
await t.send('Emulation.clearDeviceMetricsOverride');
await t.ev(`localStorage.removeItem('gitnexus.repoSidebar')`);

const appErrors = t.errors().filter((e) => !/favicon|Failed to fetch|ERR_CONNECTION|Failed to load resource|chrome-extension|Could not establish connection/.test(String(e)));
t.check('nenhum erro da interface no console', appErrors.length === 0, appErrors);
t.close();
