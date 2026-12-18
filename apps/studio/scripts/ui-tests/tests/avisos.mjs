// Avisos que somem sozinhos (#421, parte 3): uma fila só, no canto de baixo à direita, acima da barra de status. Confere: dois avisos empilham com
// o mais novo embaixo (e primeiro na página); cada um tem o ícone do tom, é anunciado (status) e tem o X "Fechar o aviso"; o tempo para com o
// mouse em cima e volta ao sair; o Desfazer de um descarte devolve o arquivo; a camada fica acima dos diálogos; tema claro e inglês.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { connect, lit, mkRepo, sleep, tmpRoot } from '../lib.mjs';

const OUT = process.argv[2];
const report = {};
process.on('exit', () => console.log(JSON.stringify(report, null, 2)));
const t = await connect(OUT, report);
await t.ev(`localStorage.setItem('gitnexus.locale', 'pt-BR'); localStorage.setItem('gitnexus.autoFetch', '0'); localStorage.removeItem('gitnexus.theme')`);

const root = tmpRoot('gn-aviso-');
const repo = mkRepo(root, 'avisos', { files: { 'a.txt': 'um\n' } });
const openRepo = async () => {
  await t.ev(`window.gitNexus.addRepositoryPath(${lit(repo)})`);
  await t.ev('location.reload()');
  await t.until(`document.querySelectorAll('li.repo').length >= 1`, 20000);
  await t.until(`[...document.querySelectorAll('li.repo')].every((r) => !/carregando|loading/i.test(r.textContent))`, 30000);
  await t.ev(`document.querySelector('li.repo .repo__btns button').click()`);
  await t.until(`document.querySelector('.rv__btns')`, 20000);
  await t.ev(`document.querySelector('[data-testid="app-error-close"]')?.click()`);
};
await openRepo();
const P = '.core__pane:not([style*="display: none"]) ';
const toasts = () =>
  t.ev(`[...document.querySelectorAll('[data-testid="toast"]')].map((e) => {
    const r = e.getBoundingClientRect();
    return { title: e.querySelector('.gn-toast__title').textContent, tone: e.dataset.tone, role: e.getAttribute('role'), icon: !!e.querySelector('.gn-toast__icon svg'),
      x: e.querySelector('[data-testid="toast-close"]')?.getAttribute('aria-label') ?? null, action: e.querySelector('[data-testid="toast-action"]')?.textContent.trim() ?? null,
      top: Math.round(r.top), bottom: Math.round(r.bottom), right: Math.round(r.right) };
  })`);

// ---- 1. dois avisos: a pilha no canto ---------------------------------------------------------------------------------------------------------------
await t.ev(`document.querySelector(${lit(P + '[data-testid="open-terminal"]')}).click()`);
await t.until(`document.querySelectorAll('[data-testid="toast"]').length === 1`, 8000);
await t.ev(`document.querySelector(${lit(P + '[data-testid="open-editor"]')}).click()`);
await t.until(`document.querySelectorAll('[data-testid="toast"]').length === 2`, 8000);
await sleep(300);
const two = await toasts();
const bar = await t.ev(`(() => { const r = document.querySelector('.core__foot').getBoundingClientRect(); return { top: Math.round(r.top), w: innerWidth }; })()`);
t.check('dois avisos: o mais novo primeiro na página e embaixo na tela', /editor/.test(two[0]?.title) && /Terminal/.test(two[1]?.title) && two[0].top > two[1].bottom, two);
t.check('no canto de baixo à direita, acima da barra de status', two.every((x) => bar.w - x.right >= 12 && bar.w - x.right <= 20 && x.bottom <= bar.top), { two, bar });
t.check('cada aviso: tom de sucesso com ícone, anunciado como status, com o X "Fechar o aviso"', two.every((x) => x.tone === 'success' && x.icon && x.role === 'status' && x.x === 'Fechar o aviso'), two);
t.check('a camada dos avisos fica acima dos diálogos', (await t.ev(`Number(getComputedStyle(document.querySelector('[data-testid="toasts"]')).zIndex) > Number(getComputedStyle(document.documentElement).getPropertyValue('--gn-z-dialog'))`)) === true);
await t.shot('avisos-pilha');

// ---- 2. o tempo para com o mouse em cima --------------------------------------------------------------------------------------------------------------
await t.ev(`document.querySelector('[data-testid="toast"]').dispatchEvent(new MouseEvent('mouseenter'))`);
await sleep(7000);
const held = await toasts();
t.check('com o mouse em cima, o aviso fica além do tempo dele (o de baixo, sem mouse, já saiu)', held.length === 1 && /editor/.test(held[0].title), held);
await t.ev(`document.querySelector('[data-testid="toast"]').dispatchEvent(new MouseEvent('mouseleave'))`);
await t.until(`document.querySelectorAll('[data-testid="toast"]').length === 0`, 8000);
t.check('ao tirar o mouse, o relógio volta (com o tempo que faltava) e o aviso some', (await t.count('[data-testid="toast"]')) === 0);

// o app regrava o arquivo ao desfazer: por um instante ele pode não existir
const readA = () => {
  try {
    return readFileSync(join(repo, 'a.txt'), 'utf8');
  } catch {
    return null;
  }
};
// ---- 3. Desfazer --------------------------------------------------------------------------------------------------------------------------------------
writeFileSync(join(repo, 'a.txt'), 'mexido\n');
await t.ev(`window.dispatchEvent(new Event('focus'))`);
const rowA = `${P}.file[data-path="a.txt"]`;
await t.until(`document.querySelector(${lit(rowA)})`, 15000);
await t.ev(`document.querySelector(${lit(rowA)}).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 200, clientY: 250 }))`);
await sleep(400);
await t.ev(`[...document.querySelectorAll('[role="menuitem"]')].find((e) => /Descartar/.test(e.textContent)).click()`);
await t.until(`document.querySelector('[role="alertdialog"]')`, 5000);
await t.ev(`[...document.querySelectorAll('.dlg__btns button')].pop().click()`);
await t.until(`document.querySelector('[data-testid="toast-action"]')`, 10000);
const undo = (await toasts())[0];
t.check('descartar: o aviso tem a ação "Desfazer"', undo?.action === 'Desfazer' && /descartad/i.test(undo.title), undo);
await t.shot('avisos-desfazer');
const undoId = await t.ev(`document.querySelector('[data-testid="toast-action"]').closest('[data-testid="toast"]').dataset.toastId`);
await t.ev(`document.querySelector('[data-testid="toast-action"]').click()`);
for (let i = 0; i < 75 && readA() !== 'mexido\n'; i++) await sleep(200);
// o aviso clicado sai com a transição: espera ele deixar a página antes de contar
await t.until(`!document.querySelector('[data-toast-id="${undoId}"]')`, 3000).catch(() => undefined);
const afterUndo = { file: readA(), clicked: undoId, left: await t.ev(`[...document.querySelectorAll('[data-testid="toast"]')].map((e) => e.dataset.toastId + ':' + e.className)`), actions: await t.count('[data-testid="toast-action"]'), toasts: await toasts() };
t.check('"Desfazer" devolve o arquivo e fecha o aviso', afterUndo.file === 'mexido\n' && afterUndo.actions === 0, afterUndo);

// ---- 4. o X fecha; tema claro e inglês ---------------------------------------------------------------------------------------------------------------
await t.ev(`localStorage.setItem('gitnexus.theme', 'light'); localStorage.setItem('gitnexus.locale', 'en')`);
await openRepo();
await t.ev(`document.querySelector(${lit(P + '[data-testid="open-terminal"]')}).click()`);
await t.until(`document.querySelector('[data-testid="toast"]')`, 8000);
await sleep(300);
const en = (await toasts())[0];
t.check('em inglês: o aviso e o X "Dismiss"', /Terminal/.test(en?.title) && en.x === 'Dismiss', en);
const contrast = await t.ev(`(() => {
  const rgb = (c) => c.match(/\\d+(\\.\\d+)?/g).slice(0, 3).map(Number);
  const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const e = document.querySelector('[data-testid="toast"]');
  const a = lum(rgb(getComputedStyle(e.querySelector('.gn-toast__title')).color)), b = lum(rgb(getComputedStyle(e).backgroundColor));
  return Math.round(((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)) * 100) / 100;
})()`);
t.check('o texto tem contraste de pelo menos 4,5:1 no tema claro', contrast >= 4.5, contrast);
await t.shot('avisos-claro-en');
await t.ev(`document.querySelector('[data-testid="toast-close"]').click()`);
await sleep(400);
t.check('o X fecha o aviso', (await t.count('[data-testid="toast"]')) === 0);
await t.ev(`localStorage.removeItem('gitnexus.theme'); localStorage.setItem('gitnexus.locale', 'pt-BR')`);

const appErrors = t.errors().filter((e) => !/favicon|Failed to fetch|ERR_CONNECTION|Failed to load resource|chrome-extension|Could not establish connection/.test(String(e)));
t.check('nenhum erro da interface no console', appErrors.length === 0, appErrors);
t.close();
