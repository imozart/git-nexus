// O ícone "Mais ações" aparece (#384): cada ponto com pelo menos 2 px e contraste de 3:1, nos três lugares da tela inicial, nos três modos da lista, com zoom e nos dois temas.
import { connect, lit, mkRepo, sleep, tmpRoot } from '../lib.mjs';

const OUT = process.argv[2];
const report = {};
process.on('exit', () => console.log(JSON.stringify(report, null, 2)));
const t = await connect(OUT, report);
const root = tmpRoot('gn-icone-');
await t.ev(`localStorage.setItem('gitnexus.locale', 'pt-BR'); localStorage.setItem('gitnexus.autoFetch', '0')`);
for (const n of ['api', 'loja']) await t.ev(`window.gitNexus.addRepositoryPath(${lit(mkRepo(root, n, { files: { 'a.txt': 'a\n' }, branch: 'main' }))})`);
const ids = (await t.ev('window.gitNexus.getKnownRepositories()')).map((r) => r.id);
await t.ev(`window.gitNexus.changeRepoGroups(JSON.parse(${lit(JSON.stringify({ type: 'create', name: 'Serviços', repoIds: ids }))}))`);

/** O menor ponto (em px) e o contraste do ícone com o que está atrás dele. */
const measure = (sel) =>
  t.ev(`(() => {
    const svg = document.querySelector(${lit(sel)} + ' svg');
    if (!svg) return null;
    const scale = svg.getBoundingClientRect().width / 24;
    const width = parseFloat(getComputedStyle(svg).strokeWidth) || 1.8;
    const dots = [...svg.querySelectorAll('path')].flatMap((p) => p.getAttribute('d').split(/(?=M)/).filter((d) => d.trim()).map((d) => {
      const one = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      one.setAttribute('d', d);
      svg.appendChild(one);
      const b = one.getBBox();
      one.remove();
      return (Math.min(b.width, b.height) + width) * scale;
    }));
    const rgb = (c) => { const cv = document.createElement('canvas'); cv.width = cv.height = 1; const x = cv.getContext('2d', { willReadFrequently: true }); x.fillStyle = c; x.fillRect(0, 0, 1, 1); return [...x.getImageData(0, 0, 1, 1).data]; };
    let bg = [0, 0, 0, 0];
    for (let e = svg.parentElement; e && bg[3] < 255; e = e.parentElement) bg = rgb(getComputedStyle(e).backgroundColor);
    const lum = (c) => { const [r, g, b] = c.slice(0, 3).map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    const [hi, lo] = [lum(rgb(getComputedStyle(svg).color)), lum(bg)].sort((a, b) => b - a);
    return { dots: dots.length, px: Math.round(Math.min(...dots) * 100) / 100, contrast: Math.round(((hi + 0.05) / (lo + 0.05)) * 100) / 100 };
  })()`);
const PLACES = [['cartão', '[data-testid="home-more"]'], ['grupo', '[data-testid="home-group-more"]'], ['visão Grupos', '[data-testid="home-groups-more"]']];

for (const theme of ['dark', 'light']) {
  for (const density of ['comfortable', 'compact', 'table']) {
    await t.ev(`localStorage.setItem('gitnexus.theme', ${lit(theme)}); localStorage.setItem('gitnexus.home', JSON.stringify({ view: 'groups', sort: 'name', density: ${lit(density)} }))`);
    await t.ev('location.reload()');
    await t.until(`document.querySelector('[data-testid="home-group-more"]') && document.querySelector('li.repo')`, 20000);
    await sleep(400);
    const got = {};
    for (const [name, sel] of PLACES) got[name] = await measure(sel);
    t.check(`${theme}, ${density}: três pontos de 2 px ou mais, com contraste de 3:1`, Object.values(got).every((m) => m && m.dots === 3 && m.px >= 2 && m.contrast >= 3), got);
    if (density === 'comfortable') await t.shot(`icone-mais-${theme}`);
  }
}
for (const zoom of [0.8, 1, 1.5]) {
  await t.ev(`document.documentElement.style.zoom = ${zoom}`);
  await sleep(250);
  const m = await measure(PLACES[0][1]);
  t.check(`zoom de ${zoom * 100}%: os pontos continuam visíveis`, m.px >= 2 * Math.min(1, zoom) - 0.01, m);
}
await t.ev(`document.documentElement.style.zoom = ''; localStorage.removeItem('gitnexus.theme'); localStorage.removeItem('gitnexus.home')`);
for (const g of (await t.ev('window.gitNexus.getRepoGroups()')).groups) await t.ev(`window.gitNexus.changeRepoGroups({ type: 'delete', id: ${lit(g.id)} })`);

const appErrors = t.errors().filter((e) => !/favicon|Failed to fetch|ERR_CONNECTION|Failed to load resource/.test(String(e)));
t.check('sem erros no console', appErrors.length === 0, appErrors);
t.close();
