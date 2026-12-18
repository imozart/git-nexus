// Listas que carregam (#329): tela inicial, arquivos do Staging, Grafo e resultados da pesquisa mostram o formato do que vem, e nada muda de lugar quando os dados
// chegam. A página atrasa as respostas do harness (o fetch de /rpc) até o teste liberar; assim o "carregando" fica parado para medir.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { connect, git, lit, mkRepo, sleep, tmpRoot } from '../lib.mjs';

const OUT = process.argv[2];
const report = {};
process.on('exit', () => console.log(JSON.stringify(report, null, 2)));
const t = await connect(OUT, report);
const emulate = (reduce) => t.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: reduce ? 'reduce' : 'no-preference' }] });

const root = tmpRoot('gn-skel-');
const names = ['loja', 'site', 'api'];
for (const n of names) {
  const r = mkRepo(root, n, { files: { 'a.txt': 'um\n', 'b.txt': 'dois\n', 'c.txt': 'tres\n' } });
  git(r, 'config', 'core.fsmonitor', 'false');
  for (let i = 0; i < 40; i++) git(r, 'commit', '-q', '--allow-empty', '-m', `commit ${i}`);
  writeFileSync(join(r, 'a.txt'), 'mudou\n');
  writeFileSync(join(r, 'b.txt'), 'mudou\n');
  writeFileSync(join(r, 'novo.txt'), 'novo\n');
  await t.ev(`window.gitNexus.addRepositoryPath(${lit(r)})`);
}

// Roda antes de cada página: segura as chamadas cujo método está em __hold (lido do sessionStorage, para valer já na abertura).
await t.send('Page.addScriptToEvaluateOnNewDocument', {
  source: `(() => {
    const real = window.fetch.bind(window);
    window.__held = [];
    window.__hold = new Set((sessionStorage.getItem('hold') || '').split(',').filter(Boolean));
    window.__free = () => { sessionStorage.removeItem('hold'); window.__hold.clear(); const l = window.__held.splice(0); l.forEach((f) => f()); return l.length; };
    window.fetch = (u, o) => {
      let m = '';
      try { m = JSON.parse(o.body).m; } catch { /* não é /rpc */ }
      if (!window.__hold.has(m)) return real(u, o);
      return new Promise((res, rej) => window.__held.push(() => real(u, o).then(res, rej)));
    };
  })()`,
});
await t.ev(`localStorage.setItem('gitnexus.locale', 'pt-BR'); localStorage.setItem('gitnexus.autoFetch', '0'); localStorage.removeItem('gitnexus.motion')`);
const P = '.core__pane:not([style*="display: none"]) ';
const reload = async (hold = '') => {
  await t.ev(`sessionStorage.setItem('hold', ${lit(hold)}); window.__old = 1; location.reload()`);
  await t.until(`window.__old === undefined && document.querySelector('.core')`, 25000);
  await t.send('Page.bringToFront');
};
const top = (sel) => t.ev(`(() => { const e = document.querySelector(${lit(sel)}); return e ? Math.round(e.getBoundingClientRect().top * 10) / 10 : null; })()`);
const rects = (sel) => t.ev(`[...document.querySelectorAll(${lit(sel)})].map((e) => { const r = e.getBoundingClientRect(); return [Math.round(r.top), Math.round(r.height)].join(); })`);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const hidden = (sel) => t.ev(`[...document.querySelectorAll(${lit(sel)})].every((e) => e.closest('[aria-hidden="true"]'))`);

await emulate(false);
await reload();
await t.until(`document.querySelectorAll('li.repo').length === 3 && [...document.querySelectorAll('li.repo')].every((r) => !/carregando/.test(r.textContent))`, 30000);

// --- 1. tela inicial, nas três densidades: o catálogo e, depois, o estado de cada repositório --------------------------------------------------------------------
for (const density of ['comfortable', 'compact', 'table']) {
  await t.ev(`localStorage.setItem('gitnexus.home', ${lit(JSON.stringify({ sort: 'name', dir: 'asc', density, filters: [] }))})`);
  await reload('getKnownRepositories');
  await t.until(`document.querySelector('[data-testid="home-skeleton"]')`, 10000);
  await sleep(500);
  const skel = await rects('[data-testid="home-skeleton"] > .repo');
  if (density === 'comfortable') {
    t.check('início: o leitor de tela ouve que está carregando, e o desenho é escondido dele', (await hidden('.gn-skel')) && /Carregando os repositórios/.test(await t.ev(`[...document.querySelectorAll('.gn-sr')].map((e) => e.textContent).join()`)));
    await t.shot('skeleton-inicio');
  }
  await t.ev(`window.__hold.add('getRepoSummary'); window.__hold.delete('getKnownRepositories'); { const l = window.__held.splice(0); l.forEach((f) => f()); }`);
  await t.until(`document.querySelectorAll('li.repo').length === 3`, 10000);
  await sleep(400);
  const noStatus = await rects('li.repo');
  const busy = await t.ev(`document.querySelector('[data-testid="home-list"]').getAttribute('aria-busy')`);
  t.check(`início (${density}): os cartões ficam no lugar quando o catálogo chega`, skel.length === 3 && same(skel, noStatus), { skel, noStatus });
  await t.ev('window.__free()');
  await t.until(`[...document.querySelectorAll('li.repo')].every((r) => !/carregando/.test(r.textContent))`, 20000);
  await sleep(300);
  const full = await rects('li.repo');
  t.check(`início (${density}): e quando o estado de cada repositório chega`, same(noStatus, full), { noStatus, full });
  t.check(`início (${density}): aria-busy liga e desliga`, busy === 'true' && (await t.ev(`document.querySelector('[data-testid="home-list"]').getAttribute('aria-busy')`)) === 'false', busy);
}
await t.ev(`localStorage.removeItem('gitnexus.home')`);

// --- 2. Staging -------------------------------------------------------------------------------------------------------------------------------------------------
await reload();
await t.until(`document.querySelectorAll('li.repo').length === 3 && [...document.querySelectorAll('li.repo')].every((r) => !/carregando/.test(r.textContent))`, 30000);
await t.ev(`window.__hold.add('getGitStatus')`);
await t.ev(`document.querySelector('li.repo .repo__btns button').click()`);
await t.until(`document.querySelector('.fileskel')`, 15000);
await sleep(800);
const st = { rows: await rects(P + '.fileskel'), foot: await top(P + '.tree__foot'), groups: await rects(P + '.grp__head') };
const stBusy = await t.count(P + '.tree [aria-busy="true"]');
t.check('Staging: uma linha por arquivo esperado (2 mudados e 1 novo), escondidas do leitor de tela', st.rows.length === 3 && (await hidden(P + '.fileskel .gn-skel')), st);
await t.shot('skeleton-staging');
await t.ev('window.__free()');
await t.until(`document.querySelectorAll(${lit(P + '.file[data-path]')}).length === 3`, 15000);
await sleep(500);
const stAfter = { rows: await rects(P + '.file[data-path]'), foot: await top(P + '.tree__foot'), groups: await rects(P + '.grp__head') };
t.check('Staging: nada muda de lugar quando os arquivos chegam (linhas, grupos e o que vem depois)', same(st, stAfter), { st, stAfter });
t.check('Staging: aria-busy liga e desliga (nos três grupos)', stBusy === 3 && (await t.count(P + '.tree [aria-busy="true"]')) === 0, stBusy);

// --- 3. Grafo ---------------------------------------------------------------------------------------------------------------------------------------------------
await t.ev(`window.__hold.add('getHistory')`);
await t.ev(`document.querySelector(${lit(P + '[data-view="graph"]')}).click()`);
await t.until(`document.querySelector('[data-testid="gv-skeleton"]')`, 15000);
await sleep(700);
const gList = `${P}[data-testid="gv-list"]`;
const g = { list: await rects(gList), rows: (await rects(`${P}[data-testid="gv-skeleton"] > .gn-skel__row`)).slice(0, 10), sep: await rects(P + '[data-testid="gv-sep"]') };
t.check('Grafo: carregando, a lista está ocupada e não diz que o repositório não tem commits', (await t.ev(`document.querySelector(${lit(gList)}).getAttribute('aria-busy')`)) === 'true' && !(await t.count(P + '[data-testid="gv-nocommits"]')));
t.check('Grafo: as linhas cabem na lista (sem barra de rolagem)', await t.ev(`(() => { const e = document.querySelector(${lit(gList)}); return e.scrollHeight <= e.clientHeight; })()`));
await t.shot('skeleton-grafo');
const anim = await t.ev(`document.querySelector('[data-testid="gv-skeleton"]').getAnimations({ subtree: true }).map((a) => [a.animationName, a.effect.getTiming().duration, a.effect.getKeyframes().flatMap((k) => Object.keys(k)).filter((k) => k === 'transform' || k === 'left' || k === 'width' || k === 'backgroundPosition').join()])`);
t.check('o reflexo corre (1,1 s) e só mexe em transform', anim.some(([n, d, k]) => /gn-shimmer/.test(n) && d === 1100 && /^(transform,?)+$/.test(k)), anim);
await emulate(true);
await sleep(200);
const still = await t.ev(`(() => { const s = document.querySelector('[data-testid="gv-skeleton"]'); const a = getComputedStyle(s, '::after'); return { dur: a.animationDuration, x: new DOMMatrix(a.transform).m41 + s.clientWidth, op: getComputedStyle(s.querySelector('.gn-skel__bar')).opacity }; })()`);
t.check('movimento reduzido: o reflexo para fora da área e o bloco fica esmaecido', still.dur === '0s' && still.x <= 0.5 && Number(still.op) === 0.6, still);
await emulate(false);
await t.ev('window.__free()');
await t.until(`document.querySelectorAll('[data-testid="gv-row"]').length > 10`, 15000);
await sleep(500);
const gAfter = { list: await rects(gList), rows: (await rects(P + '[data-testid="gv-row"]')).slice(0, 10), sep: await rects(P + '[data-testid="gv-sep"]') };
t.check('Grafo: nada muda de lugar quando os commits chegam (lista, linhas e divisória)', same(g, gAfter), { g, gAfter });
t.check('Grafo: aria-busy desliga e o desenho some', (await t.ev(`document.querySelector(${lit(gList)}).getAttribute('aria-busy')`)) === 'false' && !(await t.count('.gn-skel')));

// --- 4. resultados da pesquisa ----------------------------------------------------------------------------------------------------------------------------------
await t.ev(`document.querySelector(${lit(P + '[data-view="repo"]')}).click()`);
await sleep(400);
await t.key('F', 10); // Ctrl+Shift+F
await t.until(`document.querySelector('[data-testid="search-window"]')`, 8000);
await sleep(500);
await t.ev(`window.__hold.add('startSearch')`);
await t.ev(`(() => { const i = document.querySelector('[data-testid="search-window"] [data-testid="sf-input"]'); i.value = 'mudou'; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
await t.until(`document.querySelector('[data-testid="sw-skeleton"]')`, 8000);
await sleep(500);
const w = { list: await rects('[data-testid="sw-list"]'), first: (await rects('[data-testid="sw-skeleton"] > .gn-skel__row')).slice(0, 2) };
const wBusy = await t.ev(`document.querySelector('[data-testid="sw-list"]').getAttribute('aria-busy')`);
await t.shot('skeleton-pesquisa');
await t.ev('window.__free()');
await t.until(`document.querySelectorAll('.sw__row').length >= 2 && document.querySelector('[data-testid="sw-list"]').getAttribute('aria-busy') === 'false'`, 15000);
await sleep(300);
const wAfter = { list: await rects('[data-testid="sw-list"]'), first: (await rects('.sw__row')).slice(0, 2) };
t.check('pesquisa: nada muda de lugar quando os resultados chegam', same(w, wAfter), { w, wAfter });
t.check('pesquisa: aria-busy liga e desliga, e o desenho some', wBusy === 'true' && !(await t.count('[data-testid="sw-skeleton"]')), wBusy);

t.check('sem erro de página', t.errors().filter((e) => !/favicon|Failed to fetch/.test(e)).length === 0, t.errors());
t.close();
