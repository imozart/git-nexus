// Contraste e teclado nas telas principais (#424), nos dois temas. Para cada tela (Início, Alterações, Histórico, Ferramentas, PRs, Pesquisa,
// Avisos, Times e Configurações):
// - contraste: todo texto visível tem pelo menos 4,5:1 sobre o fundo de verdade (o fundo das camadas de baixo, misturado quando é translúcido),
//   ou 3:1 quando é texto grande (24 px, ou 18,66 px em negrito). Fica de fora o que está desligado (a regra da WCAG não cobre) e o editor de
//   código (as cores da sintaxe têm teste próprio);
// - teclado: o Tab anda pela tela sem prender, cada parada está visível, tem nome para o leitor de tela e mostra o foco (contorno ou anel).
import { connect, lit, mkRepo, sleep, tmpRoot, git } from '../lib.mjs';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

const OUT = process.argv[2];
const report = {};
process.on('exit', () => console.log(JSON.stringify(report, null, 2)));
const t = await connect(OUT, report);
await t.ev(`localStorage.setItem('gitnexus.locale', 'pt-BR'); localStorage.setItem('gitnexus.autoFetch', '0'); localStorage.removeItem('gitnexus.theme')`);

const root = tmpRoot('gn-a11y-');
const repo = mkRepo(root, 'vitrine', { files: { 'a.txt': 'um\n', 'b.txt': 'dois\n' } });
git(repo, 'checkout', '-q', '-b', 'feature/tela');
writeFileSync(join(repo, 'a.txt'), 'um\ntres\n');
git(repo, 'commit', '-qam', 'feat: segunda linha');
writeFileSync(join(repo, 'b.txt'), 'dois alterado\n');
writeFileSync(join(repo, 'novo.txt'), 'novo\n');

/** Contraste de todo texto visível; devolve os que não passam (no máximo 12, com o texto, as cores e a razão). */
const CONTRAST = `(() => {
  const cv = document.createElement('canvas'); cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
  const over = (top, base) => { const a = top[3]; return [0, 1, 2].map((i) => top[i] * a + base[i] * (1 - a)).concat(1); };
  const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const bgOf = (el) => {
    const layers = [];
    for (let e = el; e; e = e.parentElement) {
      const s = getComputedStyle(e);
      if (s.backgroundImage !== 'none') return null;
      const c = rgba(s.backgroundColor);
      if (c[3] > 0) layers.push(c);
      if (c[3] >= 1) break;
    }
    let base = rgba(getComputedStyle(document.body).backgroundColor);
    for (let i = layers.length - 1; i >= 0; i--) base = over(layers[i], base);
    return base;
  };
  const opacityOf = (el) => { let o = 1; for (let e = el; e; e = e.parentElement) o *= Number(getComputedStyle(e).opacity); return o; };
  const bad = [];
  let n = 0;
  const walker = document.createTreeWalker(document.getElementById('app'), NodeFilter.SHOW_TEXT);
  const seen = new Set();
  for (let tn = walker.nextNode(); tn; tn = walker.nextNode()) {
    if (!tn.textContent.trim()) continue;
    const el = tn.parentElement;
    if (!el || seen.has(el)) continue;
    seen.add(el);
    if (el.closest('.cm-editor, [disabled], [aria-disabled="true"], .gn-sr, [hidden], svg')) continue;
    if (el.closest('label')?.querySelector('input:disabled')) continue; // rótulo de controle desligado (interruptor, caixa de marcar)
    const s = getComputedStyle(el);
    if (s.visibility !== 'visible') continue;
    const r = document.createRange(); r.selectNodeContents(tn);
    const box = r.getBoundingClientRect();
    if (box.width < 1 || box.height < 1 || box.bottom < 0 || box.top > innerHeight || box.right < 0 || box.left > innerWidth) continue;
    const op = opacityOf(el);
    if (op < 0.05) continue;
    const bg = bgOf(el);
    if (!bg) continue;
    const fgRaw = rgba(s.color);
    const fg = over([fgRaw[0], fgRaw[1], fgRaw[2], fgRaw[3] * op], bg);
    const size = parseFloat(s.fontSize), weight = Number(s.fontWeight) || 400;
    const need = size >= 24 || (size >= 18.66 && weight >= 700) ? 3 : 4.5;
    const k = ratio(fg, bg);
    n++;
    if (k + 0.005 < need) bad.push({ text: tn.textContent.trim().slice(0, 40), where: (el.closest('[data-testid]')?.dataset.testid ?? '') + ' ' + el.tagName.toLowerCase() + '.' + [...el.classList].join('.'), ratio: Math.round(k * 100) / 100, need, fg: fg.slice(0, 3).map(Math.round).join(','), bg: bg.slice(0, 3).map(Math.round).join(',') });
  }
  return { n, bad: bad.slice(0, 12), total: bad.length };
})()`;

/** Anda N paradas de Tab a partir do começo da página e descreve cada uma. */
const FOCUS_NOW = `(() => {
  const e = document.activeElement;
  if (!e || e === document.body) return { body: true };
  const s = getComputedStyle(e);
  const r = e.getBoundingClientRect();
  const lbl = (e.getAttribute('aria-labelledby') ?? '').split(/\\s+/).map((id) => document.getElementById(id)?.textContent ?? '').join(' ');
  const forLabel = e.id ? document.querySelector('label[for="' + CSS.escape(e.id) + '"]')?.textContent ?? '' : '';
  const name = (e.getAttribute('aria-label') ?? '') || lbl.trim() || (e.closest('label')?.textContent ?? '') || forLabel || e.textContent || e.getAttribute('placeholder') || e.getAttribute('title') || '';
  // o foco aparece se algo muda ao focar: contorno, anel, borda ou fundo do próprio elemento, do ::before/::after (alça de coluna) ou de até
  // dois pais (campo de pesquisa com o anel na caixa, por :focus-within)
  const look = () => [e, e.parentElement, e.parentElement?.parentElement].filter(Boolean).flatMap((x) => [null, '::before', '::after'].map((p) => {
    const c = getComputedStyle(x, p);
    return [c.outlineStyle, c.outlineWidth, c.outlineColor, c.boxShadow, c.borderColor, c.backgroundColor, c.width, c.height].join(' ');
  })).join('|');
  const focused = look();
  e.blur();
  const rest = look();
  e.focus({ preventScroll: true });
  const ring = focused !== rest && document.activeElement === e;
  return {
    id: (e.dataset.testid ?? '') + ' ' + e.tagName.toLowerCase() + '.' + [...e.classList].slice(0, 3).join('.'),
    name: name.replace(/\\s+/g, ' ').trim().slice(0, 40),
    shown: r.width > 0 && r.height > 0 && s.visibility === 'visible',
    ring,
  };
})()`;
const focusWalk = async (stops) => {
  await t.ev(`(() => { document.activeElement?.blur?.(); window.getSelection()?.removeAllRanges(); return true; })()`);
  const seen = [];
  let stuck = 0;
  let prev = null;
  for (let i = 0; i < stops; i++) {
    await t.key('Tab');
    await sleep(60);
    const f = await t.ev(FOCUS_NOW);
    if (f.body) continue;
    const sig = f.id + '|' + f.name;
    if (sig === prev) stuck++;
    prev = sig;
    seen.push(f);
  }
  return { seen, stuck };
};

const nav = (id) => t.ev(`document.querySelector('[data-testid="app-nav"] [data-nav="${id}"]')?.click()`);
const repoTab = (re) => t.ev(`[...document.querySelectorAll('[data-testid="repo-view-tab"]')].find((b) => ${re}.test(b.textContent))?.click()`);

const screens = [
  ['Início', async () => { await nav('repos'); await t.until(`document.querySelector('li.repo')`, 15000); }],
  ['Alterações', async () => {
    await nav('repos');
    await t.until(`document.querySelector('li.repo .repo__btns button')`, 15000);
    await t.ev(`document.querySelector('li.repo .repo__btns button').click()`);
    await t.until(`document.querySelector('.rv__btns')`, 20000);
    await repoTab('/Alterações/');
    await sleep(1200);
  }],
  ['Histórico', async () => { await repoTab('/Histórico/'); await t.until(`document.querySelector('[data-testid="gv-row"]')`, 15000); }],
  ['Ferramentas', async () => { await repoTab('/Ferramentas/'); await t.until(`document.querySelector('[data-testid="tools-nav"]')`, 15000); }],
  ['PRs', async () => { await nav('prs'); await sleep(800); }],
  ['Pesquisa', async () => { await nav('search'); await sleep(800); }],
  ['Avisos', async () => { await nav('alerts'); await sleep(800); }],
  ['Times', async () => { await nav('teams'); await sleep(800); }],
  ['Configurações', async () => { await t.ev(`document.querySelector('[data-testid="settings-open"]').click()`); await sleep(800); }],
];

for (const theme of ['dark', 'light']) {
  await t.ev(`localStorage.setItem('gitnexus.theme', '${theme}')`);
  if (theme === 'dark') {
    await t.ev(`window.gitNexus.addRepositoryPath(${lit(repo)})`);
  }
  await t.ev('location.reload()');
  await t.until(`document.querySelector('.core')`, 15000);
  await sleep(900);
  await t.ev(`document.querySelector('[data-testid="app-error-close"]')?.click()`);
  const tag = theme === 'dark' ? 'escuro' : 'claro';
  for (const [name, go] of screens) {
    await go();
    await sleep(700);
    const c = await t.ev(CONTRAST);
    t.check(`${name} (${tag}): todo texto tem contraste de 4,5:1 (3:1 no grande)`, c.n > 5 && c.total === 0, c);
    const w = await focusWalk(30);
    const hidden = w.seen.filter((f) => !f.shown).map((f) => f.id);
    const noName = w.seen.filter((f) => !f.name).map((f) => f.id);
    const noRing = w.seen.filter((f) => !f.ring).map((f) => f.id);
    t.check(`${name} (${tag}): o Tab anda e não prende`, w.seen.length >= 5 && w.stuck === 0, { n: w.seen.length, stuck: w.stuck });
    t.check(`${name} (${tag}): toda parada do Tab está visível e tem nome`, hidden.length === 0 && noName.length === 0, { hidden, noName });
    t.check(`${name} (${tag}): toda parada do Tab mostra o foco`, noRing.length === 0, { noRing: [...new Set(noRing)] });
    await t.shot(`a11y-${tag}-${name.normalize('NFD').replace(/[^a-zA-Z]/g, '').toLowerCase()}`);
    await t.key('Escape');
  }
}

// a regra funciona: um texto cinza-claro sobre branco e um botão sem nenhum sinal de foco seriam pegos
await t.ev(`(() => {
  const box = document.createElement('div');
  box.id = 'gn-a11y-probe';
  box.style.cssText = 'position: fixed; left: 40px; top: 40px; z-index: 99999; padding: 8px; background: rgb(255, 255, 255)';
  box.innerHTML = '<span style="color: rgb(170, 170, 170)">texto apagado de teste</span> <button style="outline: none; box-shadow: none; border: 0; background: rgb(255, 255, 255)">sem foco</button>';
  document.getElementById('app').append(box);
  return true;
})()`);
const probe = await t.ev(CONTRAST);
t.check('a regra funciona: o texto de 2,3:1 colocado de propósito é pego', probe.bad.some((b) => b.text === 'texto apagado de teste'), probe.bad.slice(0, 2));
await t.ev(`document.querySelector('#gn-a11y-probe button').focus()`);
const probeFocus = await t.ev(FOCUS_NOW);
t.check('a regra funciona: o botão sem contorno nem anel é pego como foco invisível', probeFocus.ring === false && probeFocus.name === 'sem foco', probeFocus);
await t.ev(`document.getElementById('gn-a11y-probe').remove()`);

const appErrors = t.errors().filter((e) => !/favicon|Failed to fetch|ERR_CONNECTION|Failed to load resource/.test(String(e)));
t.check('nenhum erro da interface no console', appErrors.length === 0, appErrors);
t.close();
