// Material da janela (#332): a resposta do sistema vem da URL (?material=mica ou o motivo). Confere o que fica translúcido, o que continua opaco, ligar e
// desligar na hora e a opção desativada com o motivo. O efeito em si só existe numa janela de verdade (conferido à mão).
import { connect, mkRepo, sleep, tmpRoot, lit } from '../lib.mjs';

const OUT = process.argv[2];
const report = {};
process.on('exit', () => console.log(JSON.stringify(report, null, 2)));
const t = await connect(OUT, report);
const BASE = await t.ev('location.origin + location.pathname');
const open = async (q) => {
  await t.send('Page.navigate', { url: BASE + q });
  await t.until(`document.querySelector('.core__top') && window.__materialCalls?.length`, 20000);
  await sleep(300);
};
const settings = async () => {
  await t.ev(`document.querySelector('[data-testid="settings-open"]').click()`);
  await t.until(`document.querySelector('[data-section="appearance"]')`, 8000);
  await t.ev(`document.querySelector('[data-section="appearance"]').click()`);
  await t.until(`document.querySelector('[data-testid="settings-material"]')`, 8000);
  await sleep(300);
};
const html = () => t.ev(`document.documentElement.dataset.material ?? ''`);
const opts = () => t.ev(`[...document.querySelectorAll('[data-testid="settings-material"] .gn-seg__opt')].map((o) => ({ text: o.textContent.trim(), on: o.classList.contains('gn-seg__opt--on'), disabled: o.disabled }))`);
const pick = async (label) => {
  await t.ev(`[...document.querySelectorAll('[data-testid="settings-material"] .gn-seg__opt')].find((o) => o.textContent.trim() === ${lit(label)}).click()`);
  await sleep(400);
};
/** Transparência (0 a 1) do fundo de um elemento. */
const alpha = (sel) => t.ev(`(() => { const c = getComputedStyle(document.querySelector(${lit(sel)})).backgroundColor; if (c === 'transparent') return 0; const m = /[/,]\\s*([\\d.]+)\\)$/.exec(c); return c.startsWith('rgb(') || !m ? 1 : c.startsWith('rgba') || c.includes('/') ? Number(m[1]) : 1; })()`);

await t.ev(`localStorage.setItem('gitnexus.locale', 'pt-BR')`);
await t.ev(`localStorage.removeItem('gitnexus.windowMaterial')`);
const repo = mkRepo(tmpRoot('gn-material-'), 'loja', { files: { 'a.txt': 'a\n' }, branch: 'main' });
await t.ev(`window.gitNexus.addRepositoryPath(${lit(repo)})`);

// --- com suporte ---
await open('?material=mica');
t.check('vem desligado: nada fica translúcido', (await html()) === '' && (await alpha('body')) === 1 && (await alpha('.core__top')) === 1);
await settings();
const o1 = await opts();
t.check('a opção está em Aparência, com Automático e Desligado, e Desligado escolhido', o1.length === 2 && o1[1].on && !o1[0].disabled, o1);
await pick('Automático');
t.check('ligar vale na hora e fica guardado', (await html()) === 'on' && (await t.ev(`localStorage.getItem('gitnexus.windowMaterial')`)) === 'auto');
t.check('só a faixa de abas fica translúcida (55 %)', (await alpha('body')) === 0 && Math.abs((await alpha('.core__top')) - 0.55) < 0.01 && (await alpha('.core__panes')) === 1, [await alpha('body'), await alpha('.core__top'), await alpha('.core__panes')]);
await t.shot('material-opcao');
await t.key('Escape');
await sleep(300);
await t.ev(`[...document.querySelectorAll('li.repo')].find((r) => /loja/.test(r.textContent)).querySelector('.repo__btns button').click()`);
await t.until(`document.querySelector('.rv__btns')`, 20000);
t.check('com um repositório aberto, as abas, o seletor de visão e o conteúdo são opacos', (await alpha('.gn-tab--active')) === 1 && (await alpha('.rvs')) === 1 && (await alpha('.core__panes')) === 1);
const below = await t.ev(`[...document.querySelector('.core').children].filter((e) => !e.matches('.core__top')).every((e) => !/^(transparent|rgba\\(.*, 0\\))$/.test(getComputedStyle(e).backgroundColor))`);
t.check('tudo o que fica abaixo da faixa tem fundo próprio', below === true);
await t.ev(`localStorage.setItem('gitnexus.theme', 'light')`);
await open('?material=mica');
t.check('ao reabrir continua ligado, e o pedido leva o tema', (await html()) === 'on' && (await t.ev('window.__materialCalls[0]')).theme === 'light');
await settings();
await pick('Desligado');
t.check('desligar vale na hora e volta ao padrão', (await html()) === '' && (await alpha('.core__top')) === 1 && (await t.ev(`localStorage.getItem('gitnexus.windowMaterial')`)) === null);

// --- sem suporte ---
await t.ev(`localStorage.setItem('gitnexus.windowMaterial', 'auto')`);
for (const [why, re] of [['platform', /só no Windows 11 e no macOS/], ['old', /22H2/], ['frame', /moldura do sistema/], ['transparency', /menos transparência/]]) {
  await open(`?material=${why}`);
  await settings();
  const o = await opts();
  const hint = await t.text('[data-testid="settings-material-hint"]');
  t.check(`sem suporte (${why}): opção desativada, com o motivo, e a faixa no cinza`, o.every((x) => x.disabled) && re.test(hint) && (await html()) === '' && (await alpha('.core__top')) === 1, [o, hint]);
}
await t.ev(`localStorage.removeItem('gitnexus.windowMaterial')`);
await t.ev(`localStorage.removeItem('gitnexus.theme')`);

const appErrors = t.errors().filter((e) => !/favicon|Failed to fetch|ERR_CONNECTION|Failed to load resource/.test(String(e)));
t.check('sem erros no console', appErrors.length === 0, appErrors);
t.close();
