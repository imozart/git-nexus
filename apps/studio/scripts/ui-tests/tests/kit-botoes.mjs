// Kit de botões, selos, chips, campos e abas (#406), nos dois temas. Os quatro tipos de botão (principal, secundário, discreto, perigo) passam
// pelos cinco estados (normal, mouse em cima, pressionado, foco do teclado, desligado) com o mouse e o teclado de verdade (CDP).
// Os botões de prova são cópias de um GnButton da tela (mesmo atributo de escopo do CSS), só com as classes do tipo trocadas: o que se mede
// é o CSS do kit, e não o de uma tela.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { connect, lit, mkRepo, sleep, tmpRoot } from '../lib.mjs';

const OUT = process.argv[2];
const report = {};
process.on('exit', () => console.log(JSON.stringify(report, null, 2)));
const t = await connect(OUT, report);
await t.ev(`localStorage.setItem('gitnexus.locale', 'pt-BR')`);
const root = tmpRoot('gn-kit-');
const repo = mkRepo(root, 'kitrepo');
writeFileSync(join(repo, 'a.txt'), 'um\ndois\n');
writeFileSync(join(repo, 'novo.txt'), 'novo\n');

await t.until(`document.querySelector('.conn__bar')`, 15000);
await t.openRepo(repo, 'kitrepo');
await t.until(`document.querySelector('.rv__btns') && document.querySelector('button.gn-btn[data-kind]')`, 15000);

/** Cor de um token CSS em `rgb(r, g, b)`, resolvida pelo próprio navegador. */
const token = (name) => t.ev(`(() => { const e = document.createElement('i'); e.style.color = 'var(${name})'; document.body.append(e); const c = getComputedStyle(e).color; e.remove(); return c; })()`);
const KINDS = {
  principal: 'gn-btn gn-btn--md gn-btn--tone-accent gn-btn--solid',
  secundario: 'gn-btn gn-btn--md gn-btn--tone-neutral',
  discreto: 'gn-btn gn-btn--md gn-btn--tone-neutral gn-btn--ghost',
  perigo: 'gn-btn gn-btn--md gn-btn--tone-danger',
};

/** Monta a bancada: um botão de cada tipo, copiado de um GnButton real, numa faixa fixa no topo da tela. */
await t.ev(`(() => {
  const src = document.querySelector('button.gn-btn[data-kind]');
  const bench = document.createElement('div');
  bench.id = 'kit-bench';
  bench.style.cssText = 'position:fixed;left:20px;top:120px;z-index:99999;display:flex;gap:24px;padding:16px;background:var(--gn-surface)';
  for (const [k, cls] of Object.entries(JSON.parse(${lit(JSON.stringify(KINDS))}))) {
    const b = src.cloneNode(false);
    b.className = cls;
    b.removeAttribute('data-testid');
    b.dataset.bench = k;
    b.disabled = false;
    b.textContent = k;
    // um ponto focável antes de cada botão: o foco chega no botão pelo Tab de verdade (é o que liga o :focus-visible)
    const stop = document.createElement('span');
    stop.tabIndex = 0;
    stop.dataset.benchBefore = k;
    bench.append(stop, b);
  }
  document.body.append(bench);
})()`);

const style = (k) => t.ev(`(() => { const s = getComputedStyle(document.querySelector('[data-bench="${k}"]')); return { bg: s.backgroundColor, border: s.borderTopColor, outline: s.outlineStyle + ' ' + s.outlineColor, shadow: s.boxShadow, opacity: s.opacity, cursor: s.cursor, h: document.querySelector('[data-bench="${k}"]').getBoundingClientRect().height }; })()`);
const center = (k) => t.ev(`(() => { const r = document.querySelector('[data-bench="${k}"]').getBoundingClientRect(); return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) }; })()`);
const mouse = (type, x, y) => t.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: type === 'mouseMoved' ? 0 : 1, buttons: type === 'mousePressed' ? 1 : 0 });
const away = () => mouse('mouseMoved', 5, 890);

for (const theme of ['dark', 'light']) {
  const T = theme === 'dark' ? 'escuro' : 'claro';
  await t.ev(`document.documentElement.dataset.theme = ${lit(theme)}`);
  await away();
  await sleep(250);
  const accent = await token('--gn-accent');

  for (const k of Object.keys(KINDS)) {
    const normal = await style(k);
    const { x, y } = await center(k);
    await mouse('mouseMoved', x, y);
    await sleep(200);
    const hover = await style(k);
    await mouse('mousePressed', x, y);
    await sleep(200);
    const pressed = await style(k);
    await mouse('mouseReleased', x, y);
    await away();
    await sleep(200);

    t.check(`${T} · ${k}: altura padrão de 28 px`, Math.round(normal.h) === 28, normal.h);
    t.check(`${T} · ${k}: o mouse em cima muda o fundo`, hover.bg !== normal.bg, [normal.bg, hover.bg]);
    if (k !== 'principal') {
      t.check(`${T} · ${k}: o mouse em cima NÃO troca a borda (nem por azul)`, hover.border === normal.border && hover.border !== accent, [normal.border, hover.border, accent]);
      t.check(`${T} · ${k}: pressionado escurece mais um degrau que o mouse em cima`, pressed.bg !== hover.bg && pressed.bg !== normal.bg, [normal.bg, hover.bg, pressed.bg]);
    } else {
      t.check(`${T} · principal: pressionado afunda (sombra interna) sem voltar ao fundo de repouso`, pressed.shadow.includes('inset') && pressed.bg !== normal.bg, pressed);
    }

    // foco do teclado: só o :focus-visible mostra o anel azul
    await t.ev(`document.querySelector('[data-bench-before="${k}"]').focus()`);
    await t.key('Tab');
    await sleep(120);
    const focus = await style(k);
    const fv = await t.ev(`document.querySelector('[data-bench="${k}"]').matches(':focus-visible')`);
    const focused = await t.ev(`document.activeElement?.dataset.bench ?? ''`);
    t.check(`${T} · ${k}: foco do teclado (Tab) mostra o anel azul de 2 px`, focused === k && fv === true && focus.outline === `solid ${accent}`, [focused, fv, focus.outline, accent]);
    await t.ev(`document.activeElement.blur()`);

    // desligado: esmaecido, sem cursor de clique, e o mouse em cima não muda nada
    await t.ev(`document.querySelector('[data-bench="${k}"]').disabled = true`);
    await sleep(150);
    const off = await style(k);
    await mouse('mouseMoved', x, y);
    await sleep(200);
    const offHover = await style(k);
    await away();
    t.check(`${T} · ${k}: desligado fica esmaecido e sem cursor de clique`, Number(off.opacity) < 0.6 && off.cursor === 'not-allowed', off);
    t.check(`${T} · ${k}: desligado ignora o mouse em cima`, offHover.bg === off.bg, [off.bg, offHover.bg]);
    await t.ev(`document.querySelector('[data-bench="${k}"]').disabled = false`);
  }
  await t.shot(`kit-botoes-${T}`);
}
await t.ev(`document.documentElement.dataset.theme = 'dark'; document.getElementById('kit-bench').remove()`);
await sleep(500); // as transições de cor da troca de tema terminam antes das medidas

// --- tamanhos, só ícone e dividido ---------------------------------------------------------------------------------------------------
const heights = await t.ev(`(() => {
  const src = document.querySelector('button.gn-btn[data-kind]');
  const out = {};
  for (const s of ['sm', 'md', 'lg']) { const b = src.cloneNode(false); b.className = 'gn-btn gn-btn--' + s; b.textContent = 'x'; document.body.append(b); out[s] = Math.round(b.getBoundingClientRect().height); b.remove(); }
  return out;
})()`);
t.check('tamanhos: 24, 28 (padrão) e 32 px', heights.sm === 24 && heights.md === 28 && heights.lg === 32, heights);
const iconSq = await t.ev(`[...document.querySelectorAll('button.gn-icon-btn')].filter((b) => b.offsetParent).map((b) => { const r = b.getBoundingClientRect(); return { l: b.getAttribute('aria-label'), d: Math.round(r.width) - Math.round(r.height), w: r.width, h: r.height, cls: b.className, pad: getComputedStyle(b).padding }; })`);
t.check('botão só de ícone é quadrado', iconSq.length > 0 && iconSq.every((d) => d.d === 0), iconSq);
t.check('sincronizar é um botão dividido: ação + seta com nome, aria-haspopup e aria-expanded', (await t.ev(`(() => { const g = document.querySelector('[data-testid="sync-button"] .gn-split'); const m = g?.querySelector('[data-testid="sync-details"]'); return !!g && g.getAttribute('role') === 'group' && !!g.querySelector('[data-testid="sync-main"]') && !!m.getAttribute('aria-label') && m.getAttribute('aria-haspopup') === 'dialog' && m.getAttribute('aria-expanded') === 'false'; })()`)) === true);

// --- selos e letras de estado --------------------------------------------------------------------------------------------------------
const letters = await t.ev(`[...document.querySelectorAll('.gn-st')].map((e) => { const s = getComputedStyle(e); return { l: e.textContent.trim(), tone: e.dataset.tone, border: s.borderTopStyle, bg: s.backgroundColor }; })`);
t.check('letras de estado: quadrado tingido, sem borda (M azul e + verde no Staging)', letters.some((l) => l.l === 'M' && l.tone === 'accent') && letters.some((l) => l.l === '+' && l.tone === 'success') && letters.every((l) => l.border === 'none' && l.bg !== 'rgba(0, 0, 0, 0)'), letters);
const badges = await t.ev(`[...document.querySelectorAll('.gn-badge')].filter((b) => b.offsetParent).map((b) => { const s = getComputedStyle(b); return { border: s.borderTopStyle, bg: s.backgroundColor }; })`);
t.check('selos: fundo tingido e sem borda', badges.length > 0 && badges.every((b) => b.border === 'none' && b.bg !== 'rgba(0, 0, 0, 0)'), badges);

// --- abas ----------------------------------------------------------------------------------------------------------------------------
const tab = await t.ev(`(() => { const a = document.querySelector('.gn-tab--active'); const s = getComputedStyle(a); return { w: s.borderBottomWidth, c: s.borderBottomColor, bg: s.backgroundColor }; })()`);
t.check('aba escolhida: sublinhado azul de 2 px, sem caixa', tab.w === '2px' && tab.c === (await token('--gn-accent')), tab);

// --- seletor segmentado --------------------------------------------------------------------------------------------------------------
const seg = await t.ev(`(() => { const on = document.querySelector('.gn-seg__opt--on'); const off = on.parentElement.querySelector('.gn-seg__opt:not(.gn-seg__opt--on)'); return { on: getComputedStyle(on).backgroundColor, sh: getComputedStyle(on).boxShadow, off: getComputedStyle(off).backgroundColor }; })()`);
t.check('segmentado: a opção escolhida fica em relevo (fundo próprio e sombra), as outras sem fundo', seg.on !== seg.off && seg.sh !== 'none' && seg.off === 'rgba(0, 0, 0, 0)', seg);

// --- campos ----------------------------------------------------------------------------------------------------------------------------
const field = await t.ev(`(() => { const i = document.createElement('input'); document.body.append(i); const rest = getComputedStyle(i).borderTopColor; i.setAttribute('aria-invalid', 'true'); const bad = getComputedStyle(i).borderTopColor; i.remove(); return { rest, bad }; })()`);
t.check('campo: borda clara em repouso e vermelha com aria-invalid', field.rest === (await token('--gn-border')) && field.bad === (await token('--gn-danger')), field);

// --- chips (filtros) na tela inicial -------------------------------------------------------------------------------------------------
await t.ev(`document.querySelector('.core__tabs [role=tab]').click()`);
await t.until(`document.querySelector('.conn__chips')`, 10000);
const chip = `document.querySelector('.conn__chips [data-filter="pending"]')`;
t.check('filtros da tela inicial são chips (GnChip), não botões do kit', (await t.ev(`[...document.querySelectorAll('.conn__chips [data-filter]')].every((c) => c.classList.contains('gn-chip') && !c.classList.contains('gn-btn'))`)) === true);
const off = await t.ev(`getComputedStyle(${chip}).backgroundColor`);
await t.ev(`${chip}.click()`);
await sleep(200);
const on = await t.ev(`({ p: ${chip}.getAttribute('aria-pressed'), bg: getComputedStyle(${chip}).backgroundColor })`);
t.check('chip ligado: aria-pressed e azul tingido (nunca o azul sólido)', on.p === 'true' && on.bg !== off && on.bg !== (await token('--gn-accent-solid')), [off, on]);
await t.ev(`${chip}.click()`);
await t.shot('kit-chips');
t.close();
