// Grafo com 100 mil commits (#290): o primeiro commit aparece em até 300 ms e a lista virtualizada rola a 60 quadros por segundo.
// O repositório é gerado com `git fast-import` (linha principal com um merge de branch lateral a cada 40 commits, para haver lanes) e SEM o commit-graph,
// como um clone novo. A primeira abertura mede o caso sem o arquivo e confere que o app o escreve; a segunda mede o caso de todo dia, com ele.
// As medidas vão para grafo-100-mil-metrics.json. As verificações têm folga para a máquina de CI; a meta e o valor medido ficam no relatório.
// GN_GRAPH_COMMITS muda o tamanho (padrão: 100000).
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { connect, git, lit, sleep, tmpRoot } from '../lib.mjs';

const OUT = process.argv[2];
const report = {};
const metrics = {};
process.on('exit', () => {
  console.log(JSON.stringify(report, null, 2));
  try {
    mkdirSync(OUT, { recursive: true });
    writeFileSync(join(OUT, 'grafo-100-mil-metrics.json'), JSON.stringify(metrics, null, 2));
  } catch {
    /* sem pasta de saída */
  }
});
const N = Number(process.env.GN_GRAPH_COMMITS ?? 100_000);
const t = await connect(OUT, report);
await t.ev(`localStorage.setItem('gitnexus.locale', 'pt-BR'); localStorage.setItem('gitnexus.autoFetch', '0')`);

// --- o repositório -----------------------------------------------------------------------------------------------------------------------------------------------------------
const root = tmpRoot('gn-grafo100k-');
const R = join(root, 'cem-mil');
git(root, 'init', '-q', '-b', 'main', R);
for (const [k, v] of [['commit.gpgsign', 'false'], ['core.fsmonitor', 'false'], ['gc.auto', '0']]) git(R, 'config', k, v);
const parts = [];
const data = (s) => `data ${Buffer.byteLength(s)}\n${s}\n`;
const authors = ['Ana Souza <ana@example.com>', 'Bruno Lima <bruno@example.com>', 'Carla Dias <carla@example.com>', 'Diego Rocha <diego@example.com>'];
let mark = 0;
let ts = Math.floor(Date.now() / 1000) - N * 60;
let tip = 0;
const commit = (ref, parent, msg, merge) => {
  mark++;
  ts += 60;
  const who = authors[mark % authors.length];
  parts.push(`commit ${ref}\nmark :${mark}\nauthor ${who} ${ts} +0000\ncommitter ${who} ${ts} +0000\n${data(msg)}`);
  if (parent) parts.push(`from :${parent}\n`);
  if (merge) parts.push(`merge :${merge}\n`);
  parts.push(`M 100644 inline f${mark % 500}.txt\n${data(`linha ${mark}\n`)}\n`);
  return mark;
};
const t0 = Date.now();
while (mark < N) {
  tip = commit('refs/heads/main', tip, `feat: mudança ${mark + 1} na linha principal`);
  if (mark % 40 === 0 && mark + 5 <= N) {
    let side = tip;
    for (let k = 0; k < 3; k++) side = commit('refs/heads/lado', side, `fix: ajuste ${k + 1} do lado`);
    tip = commit('refs/heads/main', tip, "Merge branch 'lado'", side);
  }
}
const fi = spawnSync('git', ['fast-import', '--quiet'], { cwd: R, input: parts.join(''), maxBuffer: 1 << 30 });
if (fi.status !== 0) throw new Error(`fast-import: ${fi.stderr}`);
git(R, 'branch', '-D', 'lado');
git(R, 'checkout', '-q', '-f', 'main');
metrics.commits = mark;
metrics.generateMs = Date.now() - t0;
const graphFile = join(R, '.git', 'objects', 'info', 'commit-graph');
t.check(`o repositório tem ${N} commits e começa sem o commit-graph (como um clone novo)`, Number(git(R, 'rev-list', '--count', 'HEAD').trim()) === mark && mark >= N && !existsSync(graphFile), { commits: mark, generateMs: metrics.generateMs });

// --- abrir o Grafo e medir até o primeiro commit ---------------------------------------------------------------------------------------------------------------------------
await t.ev(`window.gitNexus.addRepositoryPath(${lit(R)})`);
const P = '.core__pane:not([style*="display: none"]) ';
const q = (sel) => `document.querySelector(${lit(P + sel)})`;
/** Abre o repositório numa página nova (fora do Grafo) e mede, dentro da página, do clique na visão Grafo até a primeira linha da lista. */
async function openGraph() {
  await t.ev(`Object.keys(localStorage).filter((k) => k.startsWith('gitnexus.repoView.')).forEach((k) => localStorage.removeItem(k))`);
  await t.ev('location.reload()');
  await t.until(`document.querySelector('li.repo')`, 20000);
  await t.ev(`document.querySelector('li.repo .repo__btns button').click()`);
  await t.until(`document.querySelector('[data-testid="repo-views"]')`, 15000);
  await sleep(1500);
  await t.send('Page.bringToFront');
  await t.ev(`(() => {
    window.__first = 0;
    const t0 = performance.now();
    const iv = setInterval(() => { if (document.querySelector(${lit(P + '[data-testid="gv-row"]')})) { window.__first = Math.round(performance.now() - t0); clearInterval(iv); } }, 2);
    ${q('[data-view="graph"]')}.click();
    return true;
  })()`);
  await t.until('window.__first > 0', 30000);
  return t.ev('window.__first');
}

metrics.firstRowNoGraphMs = await openGraph();
// o "N de M" chega logo depois; com ele o app pede o commit-graph ao worker
await t.until(`/de [\\d.]+ commits/.test(${q('[data-testid="gv-count"]')}?.textContent ?? '')`, 30000);
const waitGraph = Date.now();
while (!existsSync(graphFile) && Date.now() - waitGraph < 60000) await sleep(200);
t.check('sem o commit-graph, o app o escreve sozinho (uma vez, em segundo plano) e o Git o aceita', existsSync(graphFile) && spawnSync('git', ['commit-graph', 'verify'], { cwd: R }).status === 0, { firstRowNoGraphMs: metrics.firstRowNoGraphMs });

const firsts = [];
for (let i = 0; i < 3; i++) firsts.push(await openGraph());
metrics.firstRowMs = firsts;
metrics.firstRowBestMs = Math.min(...firsts);
t.check('com o commit-graph, o primeiro commit aparece rápido (meta: 300 ms; a verificação aceita até 600 ms na CI)', metrics.firstRowBestMs <= 600, { firsts, meta: 300 });
await t.until(`/de [\\d.]+ commits/.test(${q('[data-testid="gv-count"]')}?.textContent ?? '')`, 30000);
const count = await t.text(`${P}[data-testid="gv-count"]`);
t.check('o contador diz os 100 mil commits', count?.replace(/\D+/g, ' ').trim().split(' ').map(Number).every((x) => x === mark), count);

// --- carregar tudo, rolando até o fim ---------------------------------------------------------------------------------------------------------------------------------------
const loaded = () => t.ev(`Math.round(${q('.gv__spacer')}.getBoundingClientRect().height / ${q('[data-testid="gv-row"]')}.getBoundingClientRect().height)`);
const tl = Date.now();
let last = 0;
let stale = 0;
while (Date.now() - tl < 120000) {
  await t.ev(`(() => { const l = ${q('[data-testid="gv-list"]')}; l.scrollTop = l.scrollHeight; return true; })()`);
  await sleep(150);
  const n = await loaded();
  if (n >= mark) break;
  stale = n === last ? stale + 1 : 0;
  if (stale > 40) break;
  last = n;
}
metrics.loadAllMs = Date.now() - tl;
const total = await loaded();
t.check('rolando até o fim, a lista chega aos 100 mil commits (páginas de 2000)', total >= mark, { total, loadAllMs: metrics.loadAllMs });
const mounted = await t.count(`${P}[data-testid="gv-row"]`);
t.check('a lista é virtualizada: 100 mil linhas no total e só algumas dezenas no DOM', mounted > 0 && mounted < 120, mounted);

// --- rolagem: quadros por segundo ------------------------------------------------------------------------------------------------------------------------------------------
/** Rola `step` px por quadro durante `ms`, a partir de `from`, e devolve os intervalos entre quadros. */
const scroll = (from, step, ms) =>
  t.ev(`new Promise((res) => {
    const el = ${q('[data-testid="gv-list"]')};
    el.scrollTop = ${from};
    const frames = [];
    let last = performance.now();
    const end = last + ${ms};
    const tick = (now) => {
      frames.push(now - last);
      last = now;
      el.scrollTop += ${step};
      if (now < end) requestAnimationFrame(tick); else res(frames.slice(2));
    };
    requestAnimationFrame(tick);
  })`);
const stats = (frames) => {
  const s = [...frames].sort((a, b) => a - b);
  return { fps: Math.round(frames.length / (frames.reduce((a, b) => a + b, 0) / 1000)), p95: Math.round(s[Math.floor(s.length * 0.95)] ?? 0), max: Math.round(s[s.length - 1] ?? 0) };
};
await t.send('Page.bringToFront');
const rowH = await t.ev(`${q('[data-testid="gv-row"]')}.getBoundingClientRect().height`);
metrics.scrollWheel = stats(await scroll(Math.round(rowH * mark * 0.4), 70, 2000));
metrics.scrollFast = stats(await scroll(0, Math.round(rowH * 400), 2000));
t.check('rolar a roda no meio dos 100 mil commits mantém a fluidez (meta: 60 quadros por segundo; a verificação aceita 45)', metrics.scrollWheel.fps >= 45, metrics.scrollWheel);
// pular 400 linhas por quadro (arrastar a barra) troca TODAS as linhas da janela a cada quadro: o custo é desenhar ~60 linhas novas com SVG, e o navegador
// headless desenha por software (no perfil, o script fica em ~25% do quadro). Aqui a verificação só garante que não trava.
t.check('rolar muito rápido (400 linhas por quadro, como arrastar a barra) não trava (≥ 15 quadros por segundo)', metrics.scrollFast.fps >= 15, metrics.scrollFast);
t.check('depois de rolar, as linhas visíveis têm commit (nada em branco) e o traçado das lanes', await t.ev(`[...document.querySelectorAll(${lit(P + '[data-testid="gv-row"]')})].every((r) => r.querySelector('.row__subject')?.textContent.trim() && r.querySelector('.row__graph'))`));
await t.shot('grafo-100-mil');

t.check('sem erro de página', t.errors().filter((e) => !/favicon|Failed to fetch/.test(e)).length === 0, t.errors());
t.close();
