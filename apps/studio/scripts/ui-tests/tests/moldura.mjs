// Moldura do app (#408), com Git de verdade: a barra de navegação à esquerda e a barra de status aparecem na tela inicial e no repositório (nas
// visões Staging, Grafo e Ferramentas); cada item da barra tem nome, dica com o atalho e chega pelo teclado (Tab e Ctrl+1…5); Avisos, Times e
// Ajuda abrem menu com foco dentro e devolvem o foco ao fechar; o seletor de time mostra o time atual; a barra de status diz a branch, o que falta
// enviar, o Log do Git, a política do time e a sincronia; "Ir para… Ctrl K" abre a paleta; a 1280 px nada fica compacto nem transborda; tema claro.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { connect, git, lit, mkRepo, sleep, tmpRoot } from '../lib.mjs';

const OUT = process.argv[2];
const report = {};
process.on('exit', () => console.log(JSON.stringify(report, null, 2)));
const t = await connect(OUT, report);
await t.ev(`localStorage.setItem('gitnexus.locale', 'pt-BR')`);
await t.ev(`localStorage.setItem('gitnexus.autoFetch', '0')`);

const root = tmpRoot('gn-moldura-');
const repo = mkRepo(root, 'moldura', { files: { 'a.txt': '1\n' } });
writeFileSync(join(repo, '.gitnexus.json'), JSON.stringify({ commit: { types: ['feat', 'fix'] } }));
git(repo, 'add', '.');
git(repo, 'commit', '-qm', 'chore: política do time');
const remote = join(root, 'moldura.git');
git(root, 'clone', '-q', '--bare', repo, remote);
git(repo, 'remote', 'add', 'origin', remote);
git(repo, 'fetch', '-q', 'origin');
git(repo, 'branch', '-q', '--set-upstream-to=origin/main', 'main');
writeFileSync(join(repo, 'b.txt'), 'b\n');
git(repo, 'add', '.');
git(repo, 'commit', '-qm', 'feat: b'); // 1 commit para enviar
const other = mkRepo(root, 'outro');

await t.ev(`window.gitNexus.addRepositoryPath(${lit(repo)})`);
await t.ev(`window.gitNexus.addRepositoryPath(${lit(other)})`);
await t.ev('location.reload()');
await t.until(`document.querySelectorAll('li.repo').length === 2`, 20000);
await t.until(`[...document.querySelectorAll('li.repo')].every((r) => !/carregando/i.test(r.textContent))`, 30000);

const nav = () =>
  t.ev(`[...document.querySelectorAll('[data-testid="app-nav"] [data-nav]')].map((b) => ({ id: b.dataset.nav, label: b.getAttribute('aria-label'), tip: b.dataset.tooltip ?? '', current: b.getAttribute('aria-current'), tab: b.tabIndex, shown: !!b.getClientRects().length }))`);
const visible = (sel) => t.ev(`!!document.querySelector(${lit(sel)})?.getClientRects().length`);

// --- tela inicial ------------------------------------------------------------------------------------------------------------------------
const n1 = await nav();
t.check('a barra da esquerda tem as 5 áreas e, embaixo, Ajuda, Configurações e Conta, todas com nome e alcançáveis pelo Tab', n1.map((x) => x.id).join() === 'repos,prs,search,alerts,teams,help,settings,account' && n1.every((x) => x.label && x.tab >= 0 && x.shown), n1);
t.check('as dicas dizem o atalho (Ctrl+1…5)', ['repos', 'prs', 'search', 'alerts', 'teams'].every((id, i) => n1.find((x) => x.id === id).tip.includes(`Ctrl+${i + 1}`)), n1.map((x) => x.tip));
t.check('na tela inicial, "Repositórios" é a área atual (aria-current)', n1.find((x) => x.id === 'repos').current === 'page', n1);
const navBox = await t.ev(`(() => { const r = document.querySelector('[data-testid="app-nav"]').getBoundingClientRect(); return { w: Math.round(r.width), l: r.left }; })()`);
t.check('a barra da esquerda mede 56 px e fica colada na borda', navBox.w === 56 && navBox.l === 0, navBox);
t.check('o seletor de time mostra o time atual (Pessoal)', /Pessoal/.test(await t.text('[data-testid="team-picker"]')) && /Time: Pessoal/.test(await t.ev(`document.querySelector('[data-testid="team-picker"]').getAttribute('aria-label')`)));
t.check('a faixa de abas não tem mais a aba "Repositórios" (é o item da barra)', (await t.count('.core__tabs [role="tab"]')) === 0);
t.check('a barra de status aparece na tela inicial, nomeada', (await visible('[data-testid="statusbar"]')) && (await t.ev(`document.querySelector('[data-testid="statusbar"]').getAttribute('aria-label')`)) === 'Barra de status');
await t.until(`/1 repositório atrás|Tudo em dia/.test(document.querySelector('[data-testid="sb-sync"]')?.textContent ?? '')`, 10000);
t.check('na tela inicial, a barra de status diz a sincronia de todos (só quem tem upstream conta)', /Tudo em dia/.test(await t.text('[data-testid="sb-sync"]')), await t.text('[data-testid="sb-sync"]'));
t.check('"Ir para… Ctrl K" no lugar de "Comandos"', /Ir para…\s*Ctrl\+K/.test(await t.text('[data-testid="palette-open"]')), await t.text('[data-testid="palette-open"]'));
await t.ev(`document.querySelector('[data-testid="palette-open"]').click()`);
t.check('"Ir para…" abre a paleta', !!(await t.until(`document.querySelector('.cp__box')`, 4000)));
await t.key('Escape');
await sleep(200);

// --- teclado: Tab chega na barra; Avisos abre a central; os menus (Ajuda) abrem com foco dentro, e o foco volta ---------------------------------------------
await t.ev(`document.querySelector('[data-nav="repos"]').focus()`);
await t.key('Tab');
t.check('Tab anda pelos itens da barra', (await t.ev(`document.activeElement?.dataset.nav`)) === 'prs');
await t.ev(`document.querySelector('[data-nav="alerts"]').focus()`);
await t.key('Enter');
// Avisos virou uma tela (#418): a central, com as preferências ao lado
t.check('Avisos abre a central de avisos: sem nada ainda, a tela diz que está vazia', !!(await t.until(`document.querySelector('[data-testid="alc-empty"]') && document.querySelector('[data-nav="alerts"]').getAttribute('aria-current') === 'page'`, 3000)));
await t.key('1', 2);
await sleep(200);
await t.ev(`document.querySelector('[data-nav="help"]').focus()`);
await t.key('Enter');
await t.until(`document.querySelector('.ctx')`, 3000);
const helpMenu = await t.ev(`({ focus: !!document.activeElement?.closest('.ctx'), expanded: document.querySelector('[data-nav="help"]').getAttribute('aria-expanded') })`);
t.check('Ajuda abre o menu com o foco dentro', helpMenu.focus && helpMenu.expanded === 'true', helpMenu);
await t.key('Escape');
await sleep(200);
t.check('Esc fecha o menu e o foco volta ao botão', (await t.count('.ctx')) === 0 && (await t.ev(`document.activeElement?.dataset.nav`)) === 'help');
await t.ev(`document.body.focus()`);
await t.key('5', 2); // Ctrl+5
await t.until(`document.querySelector('[data-testid="teams-view"]')`, 3000);
t.check('Ctrl+5 abre a tela Times, marcada na barra', (await t.ev(`document.querySelector('[data-nav="teams"]').getAttribute('aria-current')`)) === 'page');
await t.ev(`document.querySelector('[data-testid="team-picker"]').click()`);
await t.until(`document.querySelector('.ctx')`, 3000);
const teams = await t.ev(`[...document.querySelectorAll('.ctx [role^="menuitem"]')].map((b) => ({ l: b.textContent.trim(), role: b.getAttribute('role'), on: b.getAttribute('aria-checked') }))`);
t.check('o seletor de time abre o menu: Pessoal marcado (menuitemcheckbox), entrar num time e gerenciar', teams[0]?.l === 'Pessoal' && teams[0].role === 'menuitemcheckbox' && teams[0].on === 'true' && teams.some((x) => /Entrar num time/.test(x.l)) && teams.some((x) => /Gerenciar times/.test(x.l)), teams);
await t.key('Escape');
await sleep(200);
await t.ev(`document.querySelector('[data-nav="repos"]').click()`);
await sleep(200);
await t.ev(`document.querySelector('[data-nav="help"]').click()`);
await t.until(`document.querySelector('.ctx')`, 3000);
const help = await t.ev(`[...document.querySelectorAll('.ctx [role^="menuitem"]')].map((b) => b.textContent.trim())`);
t.check('Ajuda: paleta, atalhos, passeio e Novidades (#410)', help.length === 4 && help.some((x) => /atalhos/.test(x)) && help.some((x) => /passeio/.test(x)) && help.at(-1) === 'Novidades', help);
await t.key('Escape');
await sleep(200);
await t.ev(`document.body.focus()`);
await t.key('2', 2); // Ctrl+2 sem repositório aberto: a caixa de pull requests (#417) não precisa de um
await sleep(500);
t.check('Ctrl+2 sem repositório aberto abre a caixa de pull requests', await visible('[data-testid="pr-inbox"]'));
await t.key('1', 2);
await sleep(300);

// --- repositório ------------------------------------------------------------------------------------------------------------------------
await t.ev(`[...document.querySelectorAll('li.repo')].find((r) => r.querySelector('strong')?.textContent.trim() === 'moldura').querySelector('.repo__btns button').click()`);
await t.until(`document.querySelector('[data-testid="repo-views"]')`, 20000);
await t.until(`document.querySelector('[data-testid="sb-branch"]')`, 10000);
await sleep(500);
const sb = await t.ev(`({ branch: document.querySelector('[data-testid="sb-branch"]')?.textContent.trim(), push: document.querySelector('[data-testid="sb-push"]')?.textContent.trim(), log: document.querySelector('[data-testid="sb-log"]')?.textContent.trim(), policy: document.querySelector('[data-testid="sb-policy"]')?.textContent.trim(), sync: document.querySelector('[data-testid="sb-sync"]')?.textContent.trim() })`);
t.check('no repositório, a barra de status diz a branch, o que falta enviar, o Log do Git, a política do time e a sincronia', sb.branch === 'main' && sb.push === '1 para enviar' && /^Log do Git · \d+ aç/.test(sb.log ?? '') && sb.policy === 'Política do time' && sb.sync === 'Em dia com origin', sb);
const strip = await t.ev(`[...document.querySelectorAll('.core__tabs [role="tab"]')].map((x) => x.textContent.replace(/\\s+/g, ' ').trim()).join('|')`);
t.check('a aba do repositório está na faixa (só abas de repositório)', /^moldura\s*Alterações\s*×?$/.test(strip), strip);
await t.ev(`document.querySelector('[data-testid="sb-log"]').click()`);
t.check('clicar no Log do Git da barra de status mostra o painel do log', !!(await t.until(`[...document.querySelectorAll('.log')].some((e) => e.getClientRects().length && e.querySelector('.log__list, [data-testid="log-empty"], li'))`, 5000)));
await t.ev(`document.querySelector('[data-testid="sb-log"]').click()`);
for (const view of ['graph', 'tools', 'repo']) {
  await t.ev(`document.querySelector('.core__pane:not([style*="display: none"]) [data-view="${view}"]').click()`);
  await sleep(500);
  t.check(`visão ${view}: a barra da esquerda e a de status continuam na tela`, (await visible('[data-testid="app-nav"]')) && (await visible('[data-testid="statusbar"]')) && (await visible('[data-testid="sb-branch"]')));
}
await t.ev(`document.body.focus()`);
await t.key('2', 2); // Ctrl+2 com o repositório aberto: a caixa de pull requests de todos os repositórios (#417)
await sleep(800);
const prs = await t.ev(`({ inbox: !!document.querySelector('.core__pane:not([style*="display: none"]) [data-testid="pr-inbox"]'), current: document.querySelector('[data-nav="prs"]').getAttribute('aria-current') })`);
t.check('Ctrl+2 leva à caixa de pull requests e "Pull requests" vira a área atual', prs.inbox && prs.current === 'page', prs);
await t.key('1', 2); // Ctrl+1
await sleep(400);
t.check('Ctrl+1 volta à tela inicial', await visible('li.repo'));
await t.key('3', 2); // Ctrl+3: a tela de pesquisa em vários repositórios (#419)
t.check('Ctrl+3 abre a tela de pesquisa e "Pesquisa" vira a área atual', !!(await t.until(`document.querySelector('.core__pane:not([style*="display: none"]) [data-testid="search-view"]') && document.querySelector('[data-nav="search"]').getAttribute('aria-current') === 'page'`, 6000)));
await t.key('1', 2);
await sleep(300);

// --- 1280 px: nada compacto, nada transbordando --------------------------------------------------------------------------------------------
await t.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
await t.key('1', 2);
await sleep(300);
await t.ev(`[...document.querySelectorAll('li.repo')].find((r) => r.querySelector('strong')?.textContent.trim() === 'moldura').querySelector('.repo__btns button').click()`);
await sleep(1200);
const band = async () => t.ev(`(() => { const p = '.core__pane:not([style*="display: none"]) '; const b = (s) => document.querySelector(p + s)?.dataset.band ?? null; const over = (s) => { const e = document.querySelector(p + s); return e ? e.scrollWidth - e.clientWidth : null; }; return { head: b('[data-band]'), bands: [...document.querySelectorAll(p + '[data-band]')].filter((e) => e.getClientRects().length).map((e) => e.className.split(' ')[0] + ':' + e.dataset.band), top: document.querySelector('.core__top').scrollWidth - document.querySelector('.core__top').clientWidth, sb: document.querySelector('[data-testid="statusbar"]').scrollWidth - document.querySelector('[data-testid="statusbar"]').clientWidth }; })()`);
const staging = await band();
await t.ev(`document.querySelector('.core__pane:not([style*="display: none"]) [data-view="graph"]').click()`);
await sleep(800);
const graph = await band();
const graphH = await t.ev(`Math.round(document.querySelector('.core__pane:not([style*="display: none"]) .gv__head').getBoundingClientRect().height)`);
// a barra do Grafo pode ficar compacta (só ícones nos dois últimos botões): a barra lateral do repositório (#411) ocupa ~230 px; o que não pode é quebrar a linha
// só os cabeçalhos: o corpo do Staging tem as próprias faixas (com a barra lateral do repositório, #411, ele fica compacto a 1280 px)
t.check('a 1280 px, o cabeçalho fica largo e Alterações e Histórico numa linha só, sem transbordar', staging.head === 'wide' && [...staging.bands, ...graph.bands].filter((b) => /__head:/.test(b)).every((b) => b === 'gv__head:compact' || b.endsWith(':wide')) && graphH <= 50 && staging.sb <= 0 && graph.sb <= 0, { staging, graph, graphH });
t.check('a 1280 px, nem a faixa do alto nem a barra de status transbordam', staging.top <= 0 && staging.sb <= 0 && graph.top <= 0, { staging, graph });
await t.shot('moldura-1280');

// --- tema claro ----------------------------------------------------------------------------------------------------------------------------
await t.ev(`document.documentElement.dataset.theme = 'light'`);
await sleep(400);
const light = await t.ev(`(() => { const c = (s) => getComputedStyle(document.querySelector(s)); return { nav: c('[data-testid="app-nav"]').backgroundColor, sb: c('[data-testid="statusbar"]').backgroundColor, text: c('[data-testid="sb-branch"]').color }; })()`);
t.check('tema claro: barra da esquerda e de status com o fundo da moldura claro', !/rgb\((1\d|2\d|3\d), /.test(light.nav) && !/rgb\((1\d|2\d|3\d), /.test(light.sb), light);
await t.shot('moldura-claro');
await t.ev(`document.documentElement.dataset.theme = 'dark'`);

const appErrors = t.errors().filter((e) => !/favicon|Failed to fetch|ERR_CONNECTION|Failed to load resource|A listener indicated an asynchronous response/.test(String(e)));
t.check('sem erro no console', appErrors.length === 0, appErrors);
t.close();
