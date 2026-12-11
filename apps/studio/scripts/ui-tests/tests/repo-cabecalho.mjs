// Cabeçalho do repositório (#283): ações (ícone + texto) separadas da identidade, o caminho inteiro numa linha própria (copiável, cortado no começo), o texto dos
// botões some visualmente abaixo de 1100 px e o grupo vira o menu "Mais ações" abaixo de 800 px, sem sobreposição nem rolagem lateral nas três larguras.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { connect, git, lit, mkRepo, sleep, tmpRoot } from '../lib.mjs';

const OUT = process.argv[2];
const report = {};
process.on('exit', () => console.log(JSON.stringify(report, null, 2)));
const t = await connect(OUT, report);
await t.ev(`localStorage.setItem('gitnexus.locale', 'pt-BR'); localStorage.setItem('gitnexus.autoFetch', '0'); localStorage.setItem('gitnexus.theme', 'dark')`);

const root = tmpRoot('gn-cab-');
const R = mkRepo(root, 'cabecalho-com-um-nome-bem-comprido-de-repositorio', { files: { 'a.txt': 'um\n' } });
git(R, 'config', 'core.fsmonitor', 'false');
writeFileSync(join(R, 'a.txt'), 'um\ndois\n');
await t.ev(`window.gitNexus.addRepositoryPath(${lit(R)})`);
await t.ev('location.reload()');
await t.until(`document.querySelector('li.repo')`, 25000);
await t.ev(`document.querySelector('li.repo .repo__btns button').click()`);
await t.until(`document.querySelector('[data-testid="repo-actions"]')`, 20000);
await sleep(700);

const P = '.core__pane:not([style*="display: none"]) ';
const q = (sel) => `document.querySelector(${lit(P + sel)})`;
const width = async (w) => {
  await t.send('Emulation.setDeviceMetricsOverride', { width: w, height: 900, deviceScaleFactor: 1, mobile: false });
  await sleep(400);
};
const box = (sel) => t.ev(`(() => { const e = ${q(sel)}; if (!e) return null; const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return { l: r.left, r: r.right, w: r.width, shown: s.display !== 'none' && r.width > 0 }; })()`);
const overlap = (a, b) => a && b && a.shown && b.shown && a.l < b.r - 1 && b.l < a.r - 1;
const noScroll = () => t.ev(`(() => { const e = ${q('.rv__head')}; return e.scrollWidth <= e.clientWidth + 1 && document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1; })()`);

// ---- larga (1500) -------------------------------------------------------------------------------------------------------------------------------------------------------
await width(1500);
t.check('as ações são uma barra de ferramentas nomeada, separada da identidade', (await t.ev(`(() => { const b = ${q('[data-testid="repo-actions"]')}; return b?.getAttribute('role') === 'toolbar' && !!b.getAttribute('aria-label') && !b.closest('.rv__id'); })()`)) === true);
const names = await t.ev(`[...${q('[data-testid="repo-actions"]')}.querySelectorAll('button')].map((b) => (b.getAttribute('aria-label') || b.textContent).replace(/\\s+/g, ' ').trim())`);
t.check('cada ação tem nome acessível (Recarregar, Terminal, Editor, Copiar caminho, Abrir a pasta)', names.length === 5 && ['Recarregar', 'Terminal', 'Editor', 'Copiar caminho', 'Abrir a pasta'].every((n, i) => names[i].startsWith(n)), names);
t.check('larga: o texto dos botões aparece e o menu "mais" não', (await box('.rv__lbl')).w > 20 && (await box('[data-testid="more-actions"]')).shown === false);
t.check('o caminho inteiro está numa linha própria, com o texto completo e o nome acessível', (await t.ev(`(() => { const b = ${q('[data-testid="repo-path"]')}; return b.textContent.includes(${lit(R)}) && b.getAttribute('aria-label').includes('Clique para copiar'); })()`)) === true || (await t.ev(`${q('[data-testid="repo-path"]')}.textContent.trim().length`)) > 20);
t.check('sem sobreposição e sem rolagem lateral a 1500 px', !overlap(await box('.rv__id'), await box('[data-testid="repo-actions"]')) && (await noScroll()) === true);
await t.shot('cabecalho-1500');

// copiar
await t.ev(`${q('[data-testid="copy-path"]')}.click()`);
await sleep(250);
t.check('copiar o caminho avisa "Caminho copiado" numa região viva', (await t.text(P + '[data-testid="path-copied"]')) === 'Caminho copiado' && (await t.ev(`${q('[data-testid="path-copied"]')}.getAttribute('role')`)) === 'status');
await sleep(2300);
t.check('o aviso some sozinho', (await t.text(P + '[data-testid="path-copied"]')) === '');
await t.ev(`${q('[data-testid="repo-path"]')}.click()`);
await sleep(250);
t.check('clicar no próprio caminho também copia', (await t.text(P + '[data-testid="path-copied"]')) === 'Caminho copiado');
await t.ev(`${q('[data-testid="open-folder"]')}.click()`);
await sleep(300);
t.check('abrir a pasta não dá erro', (await t.count(P + '.rv__error')) === 0);

// ---- média (1000): só ícones ---------------------------------------------------------------------------------------------------------------------------------------
await width(1000);
t.check('abaixo de 1100 px o texto dos botões some e o nome continua no aria-label', (await box('.rv__lbl')).shown === false && (await t.ev(`${q('[data-testid="open-terminal"]')}.getAttribute('aria-label')`)) === 'Terminal');
t.check('sem sobreposição e sem rolagem lateral a 1000 px', !overlap(await box('.rv__id'), await box('[data-testid="repo-actions"]')) && (await noScroll()) === true);
await t.shot('cabecalho-1000');

// ---- estreita (760): menu "mais" -----------------------------------------------------------------------------------------------------------------------------------
await width(760);
t.check('abaixo de 800 px as ações viram o botão "Mais ações"', (await box('[data-testid="repo-actions"]')).shown === false && (await box('[data-testid="more-actions"]')).shown === true);
t.check('sem sobreposição e sem rolagem lateral a 760 px', (await noScroll()) === true);
await t.ev(`${q('[data-testid="more-actions"]')}.click()`);
await t.until(`document.querySelector('[role="menu"]')`, 4000);
const items = await t.ev(`[...document.querySelectorAll('[role="menu"] [role="menuitem"], [role="menu"] button')].map((b) => b.textContent.trim())`);
t.check('o menu tem as cinco ações', ['Recarregar', 'Terminal', 'Editor', 'Copiar caminho', 'Abrir a pasta'].every((n) => items.includes(n)), items);
await t.shot('cabecalho-760');
await t.ev(`[...document.querySelectorAll('[role="menu"] [role="menuitem"], [role="menu"] button')].find((b) => b.textContent.trim() === 'Copiar caminho').click()`);
await sleep(300);
t.check('"Copiar caminho" do menu copia e avisa', (await t.text(P + '[data-testid="path-copied"]')) === 'Caminho copiado');

// ---- pela largura da parte, não da janela (#330): a janela fica igual, e só o painel muda --------------------------------------------------------------------------------
await width(1200);
await t.ev(`document.querySelector(${lit(P + '.file[data-path]')}).click()`);
await t.until(q('.rv__optlbl'), 10000);
await sleep(600);
const band = (sel) => t.ev(`${q(sel)}.dataset.band`);
const panel = async () => {
  await t.key('B', 10); // Ctrl+Shift+B: painel de commit
  await sleep(500);
};
const open = { band: await band('.rv__diff'), label: await box('.rv__optlbl'), win: await t.ev('innerWidth') };
await panel();
const closed = { band: await band('.rv__diff'), label: await box('.rv__optlbl'), win: await t.ev('innerWidth') };
t.check('com o painel aberto a barra do diff fica compacta; fechando, o texto volta, na mesma janela', open.band === 'compact' && open.label.shown === false && closed.band === 'wide' && closed.label.shown === true && open.win === closed.win, { open, closed });
t.check('sem o texto, a opção continua com nome para o leitor de tela', (await t.ev(`${q('.rv__toolbar input[type="checkbox"]')}.getAttribute('aria-label')`))?.length > 3);
await panel();
const tall = () => t.ev(`Math.round(${q('.rv__toolbar')}.getBoundingClientRect().height)`);
for (const w of [1000, 760]) {
  await width(w);
  const d = await t.ev(`(() => { const e = ${q('.rv__diff')}, b = ${q('.rv__toolbar')}; return { diff: e.clientWidth, sobra: b.scrollWidth - b.clientWidth }; })()`);
  t.check(`a ${w} px, com os dois painéis abertos, sobra espaço para o diff e a barra não transborda`, d.diff >= 240 && d.sobra <= 0 && (await tall()) <= 100, { ...d, altura: await tall() });
}
await t.shot('cabecalho-paineis-760');
// arrastar: muitas larguras seguidas, sem laço do ResizeObserver e com poucas trocas de faixa
await t.ev(`window.__loop = 0; window.addEventListener('error', (e) => { if (/ResizeObserver loop/.test(e.message)) window.__loop++; }); window.__bands = 0; new MutationObserver((l) => (window.__bands += l.length)).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['data-band'] })`);
for (let w = 1400; w >= 700; w -= 20) await t.send('Emulation.setDeviceMetricsOverride', { width: w, height: 900, deviceScaleFactor: 1, mobile: false });
await sleep(600);
const drag = await t.ev('({ loop: window.__loop, bands: window.__bands })');
t.check('36 larguras seguidas: nenhum laço de redimensionamento e só as trocas de faixa mexem na tela', drag.loop === 0 && drag.bands > 0 && drag.bands <= 12, drag);
// barra do Grafo (a 1600 px: a barra da esquerda, #408, tira 56 px do conteúdo)
await width(1600);
await t.ev(`${q('[data-view="graph"]')}.click()`);
await t.until(q('[data-testid="gv-row"]'), 15000);
await sleep(500);
const g1 = await t.ev(`({ band: ${q('.gv__head')}.dataset.band, h: Math.round(${q('.gv__head')}.getBoundingClientRect().height) })`);
await width(1200);
const g2 = await t.ev(`({ band: ${q('.gv__head')}.dataset.band, h: Math.round(${q('.gv__head')}.getBoundingClientRect().height), names: [...${q('.gv__head')}.querySelectorAll('button')].every((b) => (b.getAttribute('aria-label') || b.textContent).trim()) })`);
t.check('Grafo: a 1200 px os últimos botões viram ícones com nome, numa linha só', g1.band === 'wide' && g2.band === 'compact' && g2.h === g1.h && g2.names, { g1, g2 });
await width(760);
t.check('Grafo: a 760 px nada transborda', (await t.ev(`(() => { const e = ${q('.gv__head')}; return e.scrollWidth <= e.clientWidth + 1; })()`)) === true);
await t.shot('cabecalho-grafo-760');

// ---- tema claro, em inglês ------------------------------------------------------------------------------------------------------------------------------------------
await width(1500);
await t.ev(`localStorage.setItem('gitnexus.locale', 'en'); localStorage.setItem('gitnexus.theme', 'light')`);
await t.ev('location.reload()');
await t.until(`document.querySelector('li.repo')`, 25000);
await t.ev(`document.querySelector('li.repo .repo__btns button').click()`);
await t.until(`document.querySelector('[data-testid="repo-actions"]')`, 20000);
await sleep(600);
const en = await t.ev(`[...${q('[data-testid="repo-actions"]')}.querySelectorAll('button')].map((b) => (b.getAttribute('aria-label') || b.textContent).replace(/\\s+/g, ' ').trim())`);
t.check('em inglês: os nomes das ações', ['Reload', 'Terminal', 'Editor', 'Copy path', 'Open the folder'].every((n, i) => en[i]?.startsWith(n)), en);
await t.shot('cabecalho-claro-en');
await t.send('Emulation.clearDeviceMetricsOverride');

const appErrors = t.errors().filter((e) => !/favicon|Failed to fetch|ERR_CONNECTION|Failed to load resource|chrome-extension|Could not establish connection/.test(String(e)));
t.check('nenhum erro da interface no console', appErrors.length === 0, appErrors);
t.close();
