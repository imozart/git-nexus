// Ferramentas › Operações no estilo novo (#415) e a correção da #402: o detalhe diz de qual item é (data e hashes) e começa na altura do item escolhido,
// o cartão inteiro escolhido fica destacado, "mais recente" é um selo (não uma borda que parece seleção) e nenhum botão da lista fica coberto, em qualquer
// largura. Também confere os ícones e os grupos do menu das ferramentas. Git de verdade.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { connect, git, mkRepo, sleep, tmpRoot, lit } from '../lib.mjs';

const OUT = process.argv[2];
const report = {};
process.on('exit', () => console.log(JSON.stringify(report, null, 2)));
const t = await connect(OUT, report);
await t.ev(`localStorage.setItem('gitnexus.locale', 'pt-BR')`);
await t.ev(`localStorage.setItem('gitnexus.autoFetch', '0')`);
await t.ev(`localStorage.setItem('gitnexus.toolsSection', 'ops')`);

// 12 operações no reflog: commits e trocas de branch
const root = tmpRoot('gn-ops-');
const repo = mkRepo(root, 'operacoes', { files: { 'a.txt': '0\n' } });
for (let i = 1; i <= 8; i++) {
  writeFileSync(join(repo, 'a.txt'), `${i}\n`);
  git(repo, 'commit', '-qam', `feat: passo ${i}`);
  if (i === 3) git(repo, 'checkout', '-qb', 'feat/lado');
  if (i === 6) git(repo, 'checkout', '-q', 'main');
}

await t.ev(`window.gitNexus.addRepositoryPath(${lit(repo)})`);
await t.ev('location.reload()');
await t.until(`document.querySelectorAll('li.repo').length >= 1`, 20000);
await t.until(`[...document.querySelectorAll('li.repo')].every((r) => !/carregando/i.test(r.textContent))`, 30000);
await t.ev(`document.querySelector('li.repo .repo__btns button').click()`);
await t.until(`document.querySelector('.rv__btns')`, 20000);
await t.ev(`[...document.querySelectorAll('[data-testid="repo-view-tab"]')].find((b) => /Ferramentas/.test(b.textContent))?.click()`);
await t.until(`document.querySelectorAll('[data-testid="op-item"]').length >= 10`, 15000);
await sleep(600);

const q = (js) => t.ev(`(() => { ${js} })()`);
const size = async (w) => {
  await t.send('Emulation.setDeviceMetricsOverride', { width: w, height: 900, deviceScaleFactor: 1, mobile: false });
  await sleep(700);
};
/** As caixas na tela: cada cartão, o botão dele e o detalhe visível. */
const boxes = () =>
  q(`const r = (e) => { const b = e.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width }; };
     const d = [...document.querySelectorAll('[data-testid="tool-detail"]')].find((e) => e.offsetParent);
     return { detail: d ? r(d) : null, inside: d ? !!d.closest('[data-testid="op-item"]') : false, cards: [...document.querySelectorAll('[data-testid="op-item"]')].map((c) => { const btn = c.querySelector('[data-testid="op-undo"], [data-testid="op-stash-restore"]'); const bb = btn.getBoundingClientRect(); const vp = document.querySelector('.tools__body').getBoundingClientRect(); const seen = bb.top >= vp.top && bb.bottom <= vp.bottom; const top = seen ? document.elementFromPoint(bb.left + bb.width / 2, bb.top + bb.height / 2) : null; return { card: r(c), btn: r(btn), hit: !seen || (!!top && btn.contains(top)), sel: c.dataset.selected === 'true', meta: c.querySelector('[data-testid="op-meta"]').textContent.trim() }; }) }`);
const overlap = (a, b) => !!a && !!b && a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;
const pick = async (i) => {
  await q(`const c = document.querySelectorAll('[data-testid="op-item"]')[${i}]; c.scrollIntoView({ block: 'center' }); c.querySelector('.op__meta').click(); return true`);
  await sleep(700);
};

// --- menu das ferramentas: grupos com ícones ---------------------------------------------------------------------------------------------------------
const nav = await q(`return [...document.querySelectorAll('[data-testid="tools-nav"] [data-group]')].map((g) => ({ g: g.dataset.group, tools: [...g.querySelectorAll('[data-tool]')].map((b) => ({ id: b.dataset.tool, icon: b.querySelector('svg[data-icon]')?.dataset.icon })) }))`);
t.check('o menu tem os grupos Desfazer e recuperar, Inspecionar, Reescrever, Integração e Publicar', JSON.stringify(nav.map((g) => g.g).filter((g) => g !== 'more')) === '["undo","inspect","rewrite","integration","publish"]', nav.map((g) => g.g));
t.check('cada ferramenta do menu tem o seu ícone (e nenhum se repete)', nav.flatMap((g) => g.tools).every((x) => x.icon) && new Set(nav.flatMap((g) => g.tools).map((x) => x.icon)).size === nav.flatMap((g) => g.tools).length, nav);

// --- painel largo: lista e detalhe lado a lado ---------------------------------------------------------------------------------------------------------
await size(1500);
const b0 = await boxes();
await t.shot('operacoes-inicio');
t.check('largo: nada abre sozinho, e a lista ocupa a largura toda até alguém escolher (#475)', !b0.detail && b0.cards.every((c) => !c.sel) && !(await q(`return document.querySelector('[data-testid="ops-split"]').classList.contains('ops__split--two')`)), b0.detail);
t.check('o primeiro item tem o selo "mais recente" e só ele', (await q(`return [...document.querySelectorAll('[data-testid="op-item"]')].map((c) => !!c.querySelector('[data-testid="op-latest"]'))`)).every((v, i) => v === (i === 0)));
await pick(7);
const b1 = await boxes();
const sel = b1.cards.findIndex((c) => c.sel);
t.check('clicar no 8º cartão escolhe ele (e só ele)', sel === 7 && b1.cards.filter((c) => c.sel).length === 1, b1.cards.map((c) => c.sel));
const metaDetail = await t.text('[data-testid="tool-detail-meta"]');
t.check('o detalhe diz de qual item é: a mesma data e os mesmos hashes do cartão escolhido', metaDetail === b1.cards[7].meta && /→/.test(metaDetail ?? ''), { metaDetail, card: b1.cards[7].meta });
t.check('o detalhe fica numa coluna ao lado, e começa na altura do item escolhido', !b1.inside && b1.detail && Math.abs(b1.detail.t - b1.cards[7].card.t) < 4 && b1.detail.l >= b1.cards[7].card.r, { d: b1.detail, c: b1.cards[7].card });
t.check('nenhum botão da lista fica coberto: cada botão está dentro do cartão e, à vista, recebe o clique', b1.cards.every((c) => c.btn.l >= c.card.l - 1 && c.btn.r <= c.card.r + 1 && c.hit && !overlap(c.btn, b1.detail)), b1.cards.filter((c) => !c.hit).length);
t.check('todos os cartões têm a mesma largura (o detalhe não aperta os primeiros)', new Set(b1.cards.map((c) => Math.round(c.card.w))).size === 1, [...new Set(b1.cards.map((c) => Math.round(c.card.w)))]);
const colors = await q(`const c = document.querySelectorAll('[data-testid="op-item"]'); return { first: getComputedStyle(c[0]).borderTopColor, other: getComputedStyle(c[2]).borderTopColor, sel: getComputedStyle(c[7]).borderTopColor, selBg: getComputedStyle(c[7]).backgroundColor, otherBg: getComputedStyle(c[2]).backgroundColor }`);
t.check('"mais recente" não se confunde com "escolhido": o primeiro tem a mesma borda dos outros e o escolhido tem borda e fundo próprios', colors.first === colors.other && colors.sel !== colors.other && colors.selBg !== colors.otherBg, colors);
t.check('o primeiro é "Desfazer" e os outros "Voltar para antes"', (await q(`return [...document.querySelectorAll('[data-testid="op-undo"]')].map((b) => b.textContent.trim())`)).every((x, i) => x === (i === 0 ? 'Desfazer' : 'Voltar para antes')));
await t.shot('operacoes-largo');

// --- teclado: as setas trocam o item e o detalhe acompanha ------------------------------------------------------------------------------------------------
await q(`document.querySelectorAll('[data-testid="op-item"]')[7].querySelector('[data-pick]').focus(); return true`);
await t.key('ArrowDown');
await sleep(700);
const b2 = await boxes();
t.check('↓ escolhe o 9º item e o detalhe desce junto, com a data e os hashes dele', b2.cards[8].sel && Math.abs(b2.detail.t - b2.cards[8].card.t) < 4 && (await t.text('[data-testid="tool-detail-meta"]')) === b2.cards[8].meta, { d: b2.detail?.t, c: b2.cards[8].card.t });

// --- fechar o detalhe (#475): X, Esc, outro clique no cartão, clique fora; o cartão inteiro abre ---------------------------------------------------------
const opened = async () => !!(await boxes()).detail;
const focusedPick = () => q(`const a = document.activeElement; return a?.matches('[data-pick]') ? [...document.querySelectorAll('[data-testid="op-item"]')].indexOf(a.closest('[data-testid="op-item"]')) : -1`);
await t.ev(`document.querySelector('[data-testid="tool-detail-close"]').click()`);
await sleep(500);
await t.shot('operacoes-fechado');
t.check('o X fecha o detalhe, a lista volta à largura toda e o foco volta ao cartão', !(await opened()) && !(await q(`return document.querySelector('[data-testid="ops-split"]').classList.contains('ops__split--two')`)) && (await focusedPick()) === 8, await focusedPick());
// clique no espaço vazio do cartão (à direita da data e dos hashes), com o mouse de verdade
const empty = await q(`const c = document.querySelectorAll('[data-testid="op-item"]')[3]; c.scrollIntoView({ block: 'center' }); const m = c.querySelector('.op__meta').getBoundingClientRect(); const a = c.querySelector('[data-testid="op-undo"]').getBoundingClientRect(); const x = Math.round((m.left + a.left) / 2) + 40; const y = Math.round(c.getBoundingClientRect().bottom - 6); return { x, y, on: document.elementFromPoint(x, y)?.closest('button') ? 'botão' : document.elementFromPoint(x, y)?.closest('[data-testid="op-item"]') === c ? 'cartão' : 'fora' }`);
await sleep(300);
for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await t.send('Input.dispatchMouseEvent', { type, x: empty.x, y: empty.y, button: 'left', clickCount: 1 });
await sleep(600);
const b5 = await boxes();
t.check('clicar num espaço vazio do cartão (fora do texto e dos botões) abre o detalhe dele', empty.on === 'cartão' && b5.cards[3].sel && !!b5.detail, { empty, sel: b5.cards.findIndex((c) => c.sel) });
for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await t.send('Input.dispatchMouseEvent', { type, x: empty.x, y: empty.y, button: 'left', clickCount: 1 });
await sleep(500);
t.check('clicar de novo no cartão aberto fecha o detalhe', !(await opened()));
await pick(2);
await q(`document.querySelectorAll('[data-testid="op-item"]')[2].querySelector('[data-pick]').focus(); return true`);
await t.key('Escape');
await sleep(500);
t.check('Esc fecha o detalhe e o foco fica no cartão', !(await opened()) && (await focusedPick()) === 2);
await pick(2);
await q(`document.querySelector('.ops__head p').click(); return true`);
await sleep(500);
t.check('clicar fora do cartão e do detalhe (no texto do painel) fecha', !(await opened()));
await pick(2);
await q(`document.querySelector('[data-testid="tool-detail"] .td__meta, [data-testid="tool-detail-meta"]').click(); return true`);
await sleep(400);
t.check('clicar dentro do detalhe não fecha', await opened());
await t.ev(`document.querySelector('[data-testid="tool-detail-close"]').click()`);
await sleep(300);

// --- painel estreito: o detalhe abre dentro do cartão escolhido -----------------------------------------------------------------------------------------
await size(1050);
await pick(4);
const b3 = await boxes();
t.check('estreito: o detalhe abre dentro do cartão escolhido, com a data e os hashes dele', b3.inside && b3.cards[4].sel && (await t.text('[data-testid="tool-detail-meta"]')) === b3.cards[4].meta);
t.check('estreito: todos os botões continuam à vista e clicáveis', b3.cards.every((c) => c.btn.r <= c.card.r + 1 && c.btn.w > 40), b3.cards.map((c) => c.btn.w));
await t.shot('operacoes-estreito');
await q(`[...document.querySelectorAll('[data-testid="tool-detail-close"]')].find((b) => b.offsetParent).click(); return true`);
await sleep(500);
t.check('estreito: o X também fecha o detalhe de dentro do cartão', !(await opened()) && (await boxes()).cards.every((c) => !c.sel));
await size(1500);

// --- tema claro ---------------------------------------------------------------------------------------------------------------------------------------------
await t.ev(`localStorage.setItem('gitnexus.theme', 'light'); location.reload()`);
await t.until(`document.querySelectorAll('[data-testid="op-item"]').length >= 10 || document.querySelector('li.repo')`, 20000);
if (!(await t.ev(`document.querySelectorAll('[data-testid="op-item"]').length >= 10`))) {
  await t.ev(`document.querySelector('li.repo .repo__btns button')?.click()`);
  await t.until(`document.querySelector('.rv__btns')`, 20000);
  await t.ev(`[...document.querySelectorAll('[data-testid="repo-view-tab"]')].find((b) => /Ferramentas/.test(b.textContent))?.click()`);
  await t.until(`document.querySelectorAll('[data-testid="op-item"]').length >= 10`, 15000);
}
await sleep(600);
await pick(5);
const b4 = await boxes();
const light = await q(`const c = document.querySelectorAll('[data-testid="op-item"]'); return { sel: getComputedStyle(c[5]).backgroundColor, other: getComputedStyle(c[2]).backgroundColor, theme: document.documentElement.dataset.theme ?? '' }`);
t.check('tema claro: o escolhido se destaca e o detalhe começa na altura dele', light.sel !== light.other && Math.abs(b4.detail.t - b4.cards[5].card.t) < 4, { light, d: b4.detail?.t, c: b4.cards[5]?.card.t });
await t.shot('operacoes-claro');
await t.ev(`document.querySelector('[data-testid="tool-detail-close"]').click()`);
await sleep(500);
t.check('tema claro: o X fecha o detalhe', !(await opened()));
await t.shot('operacoes-claro-fechado');
await t.ev(`localStorage.removeItem('gitnexus.theme')`);

const appErrors = t.errors().filter((e) => !/favicon|Failed to fetch|ERR_CONNECTION|Failed to load resource|A listener indicated an asynchronous response/.test(String(e)));
t.check('sem erro no console', appErrors.length === 0, appErrors);
t.close();
