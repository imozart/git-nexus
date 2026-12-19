// Transições do Vue (#328): troca de visão, faixa de operação e avisos. Com movimento normal a classe aparece e some, dura até 140 ms e só mexe em opacity e
// transform; o Grafo volta com a mesma rolagem; com movimento reduzido (preferência do app OU do sistema) nada se move.
// O run.mjs abre o navegador pedindo movimento reduzido; aqui cada bloco escolhe o que quer.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { connect, git, lit, mkRepo, sleep, tmpRoot } from '../lib.mjs';

const OUT = process.argv[2];
const report = {};
process.on('exit', () => console.log(JSON.stringify(report, null, 2)));
const t = await connect(OUT, report);
const emulate = (reduce) => t.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: reduce ? 'reduce' : 'no-preference' }] });

const root = tmpRoot('gn-trans-');
const repo = mkRepo(root, 'transicoes', { files: { 'a.txt': 'base\n' } });
git(repo, 'config', 'core.fsmonitor', 'false');
const commit = (c, m) => {
  writeFileSync(join(repo, 'a.txt'), c);
  git(repo, 'commit', '-qam', m);
};
for (let i = 0; i < 120; i++) git(repo, 'commit', '-q', '--allow-empty', '-m', `commit ${i}`);
git(repo, 'checkout', '-q', '-b', 'outro');
commit('outro\n', 'outro muda');
git(repo, 'checkout', '-q', 'main');
commit('main\n', 'main muda');

const P = '.core__pane:not([style*="display: none"]) ';
const q = (sel) => `document.querySelector(${lit(P + sel)})`;
async function openRepo(pref) {
  await t.ev(`localStorage.setItem('gitnexus.locale', 'pt-BR'); localStorage.setItem('gitnexus.autoFetch', '0'); localStorage.setItem('gitnexus.motion', ${lit(pref)})`);
  await t.ev('window.__gnOld = 1; location.reload()');
  await t.until(`window.__gnOld === undefined && document.querySelector('li.repo')`, 25000);
  await t.ev(`document.querySelector('li.repo .repo__btns button').click()`);
  await t.until(q('[data-view="graph"]'), 15000);
  await sleep(1000);
  await t.send('Page.bringToFront');
}
/**
 * Faz a ação e observa a página até parar: as classes gn-*-active que apareceram, o que cada animação mexe, a maior duração e se algo passou de meio pixel.
 */
const watch = (action, ms = 500) =>
  t.ev(`new Promise((res) => {
    const out = { classes: [], props: [], maxMs: 0 };
    const add = (a, v) => { if (!a.includes(v)) a.push(v); };
    const look = () => {
      for (const el of document.querySelectorAll('[class*="gn-view-"], [class*="gn-slide-"], [class*="gn-list-"]')) {
        for (const c of el.classList) if (/^gn-(view|slide|list)-(enter|leave|move)/.test(c)) add(out.classes, c);
        for (const a of el.getAnimations()) {
          out.maxMs = Math.max(out.maxMs, Number(a.effect.getTiming().duration));
          for (const k of a.effect.getKeyframes()) for (const p of Object.keys(k)) if (!['offset', 'computedOffset', 'easing', 'composite'].includes(p)) add(out.props, p);
        }
      }
    };
    const mo = new MutationObserver(look);
    mo.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'style'] });
    ${action};
    const end = performance.now() + ${ms};
    const tick = () => { look(); if (performance.now() < end) requestAnimationFrame(tick); else { mo.disconnect(); out.left = document.querySelectorAll('.gn-view-enter-active, .gn-view-leave-active, .gn-slide-enter-active, .gn-slide-leave-active, .gn-list-enter-active, .gn-list-leave-active').length; res(out); } };
    requestAnimationFrame(tick);
  })`);
const onlyCheap = (w) => w.props.length > 0 && w.props.every((p) => p === 'opacity' || p === 'transform');

await t.ev(`window.gitNexus.addRepositoryPath(${lit(repo)})`);

// --- 1. movimento normal ------------------------------------------------------------------------------------------------------------------------------------
await emulate(false);
await openRepo('normal');
const first = await watch(`${q('[data-view="graph"]')}.click()`);
t.check('a primeira visita ao Grafo já entra com a transição, e o Staging sai junto (sobrepostos)', first.classes.includes('gn-view-enter-active') && first.classes.includes('gn-view-leave-active'), first);
t.check('dura até 140 ms e só mexe em opacity e transform', first.maxMs === 140 && onlyCheap(first), first);
t.check('as classes somem no fim', first.left === 0, first);

await t.until(`${q('[data-testid="gv-list"]')} && document.querySelectorAll('[data-testid="gv-row"]').length > 10`, 15000);
await t.ev(`${q('[data-testid="gv-list"]')}.scrollTop = 900`);
await sleep(300);
const before = await t.ev(`${q('[data-testid="gv-list"]')}.scrollTop`);
await watch(`${q('[data-view="repo"]')}.click()`);
t.check('no fim da troca só uma visão está à mostra', (await t.ev(`[...document.querySelectorAll(${lit(P + '.core__view')})].filter((e) => getComputedStyle(e).display !== 'none').length`)) === 1);
await watch(`${q('[data-view="graph"]')}.click()`);
t.check('o Grafo volta com a mesma rolagem', before > 0 && (await t.ev(`${q('[data-testid="gv-list"]')}.scrollTop`)) === before, before);
await watch(`${q('[data-view="repo"]')}.click(); ${q('[data-view="graph"]')}.click(); ${q('[data-view="repo"]')}.click()`);
t.check('trocar várias vezes seguidas termina na última visão escolhida', (await t.ev(`[...document.querySelectorAll(${lit(P + '.core__view')})].filter((e) => getComputedStyle(e).display !== 'none').map((e) => e.id.split('-').pop()).join()`)) === 'repo');
// a captura da troca no meio do caminho (docs/media/interface/transicoes-visao-*.png): clica e fotografa durante a transição, depois volta
await t.ev(`${q('[data-view="graph"]')}.click()`);
await sleep(60);
await t.shot('transicoes-visao');
await sleep(700);
await t.ev(`${q('[data-view="repo"]')}.click()`);
await sleep(700);

// avisos: dois empilhados, o mais novo em cima; fechar um deixa o outro
const n1 = await watch(`${q('[data-testid="open-terminal"]')}.click()`, 900);
t.check('o aviso entra com a transição', n1.classes.includes('gn-list-enter-active') && n1.maxMs === 140 && onlyCheap(n1), n1);
await watch(`${q('[data-testid="open-editor"]')}.click()`, 900);
const texts = () => t.ev(`[...document.querySelectorAll(${lit('[data-testid="toast"] .gn-toast__title')})].map((e) => e.textContent)`);
const two = await texts();
t.check('os avisos empilham, o mais novo em cima', two.length === 2 && /editor/.test(two[0]) && /Terminal/.test(two[1]), two);
await t.shot('transicoes-avisos-empilhados');
t.check('cada aviso é anunciado (status) e a pilha tem nome', await t.ev(`(() => { const e = document.querySelectorAll('[data-testid="toast"]'); return e.length === 2 && [...e].every((x) => x.getAttribute('role') === 'status') && !!document.querySelector('[data-testid="toasts"]').getAttribute('aria-label'); })()`));
const close = await watch(`document.querySelector('[data-testid="toast-close"]').click()`);
t.check('fechar o de cima: ele sai com a transição e o de baixo desliza até o lugar', close.classes.includes('gn-list-leave-active') && close.classes.includes('gn-list-move') && onlyCheap(close), close);
t.check('sobra só o outro aviso', /Terminal/.test((await texts()).join()) && (await texts()).length === 1);

// faixa de operação
spawnSync('git', ['merge', 'outro'], { cwd: repo });
const bar = await watch(`window.dispatchEvent(new Event('focus')); document.dispatchEvent(new Event('visibilitychange'))`, 4000);
t.check('a faixa de operação entra deslizando', bar.classes.includes('gn-slide-enter-active') && bar.maxMs <= 140 && onlyCheap(bar) && !!(await t.ev(`!!${q('[data-testid="op-bar"]')}`)), bar);
git(repo, 'merge', '--abort');
const gone = await watch(`window.dispatchEvent(new Event('focus')); document.dispatchEvent(new Event('visibilitychange'))`, 4000);
t.check('e sai deslizando', gone.classes.includes('gn-slide-leave-active') && !(await t.ev(`!!${q('[data-testid="op-bar"]')}`)), gone);

// --- 2. movimento reduzido: pela preferência do app e pelo sistema ---------------------------------------------------------------------------------------------
for (const [name, pref, system] of [['preferência do app', 'reduced', false], ['sistema', 'system', true]]) {
  await emulate(system);
  await openRepo(pref);
  const base = await t.ev(`(() => { const v = getComputedStyle(document.documentElement).getPropertyValue('--gn-motion-base').trim(); return v.endsWith('ms') ? parseFloat(v) : parseFloat(v) * 1000; })()`);
  const view = await watch(`${q('[data-view="graph"]')}.click()`);
  await watch(`${q('[data-view="repo"]')}.click()`);
  const note = await watch(`${q('[data-testid="open-terminal"]')}.click()`, 900);
  t.check(`movimento reduzido (${name}): --gn-motion-base é 0,01 ms e nada se move`, base === 0.01 && view.maxMs <= 0.01 && note.maxMs <= 0.01 && view.left === 0, { base, view, note });
}

await t.ev(`localStorage.removeItem('gitnexus.motion')`);
t.check('sem erro de página', t.errors().filter((e) => !/favicon|Failed to fetch/.test(e)).length === 0, t.errors());
t.close();
