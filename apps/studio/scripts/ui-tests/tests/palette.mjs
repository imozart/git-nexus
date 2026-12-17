// Paleta de comandos (Ctrl+K): fundo do overlay, sombra e raio da caixa pelos tokens (--gn-backdrop, --gn-shadow-lg, --gn-radius-lg), camada de paleta e
// entrada animada; a largura, o fundo da caixa e a linha ativa não mudam. Os valores esperados são os dos tokens, resolvidos num elemento de teste.
// O estilo novo (#419): a busca com a lupa e o Esc, as seções Ações e Repositórios, o ícone de cada comando, o atalho à direita (ou os grupos do
// repositório), o rodapé com as teclas e o combobox para o leitor de tela; o teclado sozinho escolhe e executa.
import { connect, lit, mkRepo, sleep, tmpRoot } from '../lib.mjs';

const OUT = process.argv[2];
const report = {};
process.on('exit', () => console.log(JSON.stringify(report, null, 2)));
const t = await connect(OUT, report);
await t.ev(`localStorage.setItem('gitnexus.locale', 'pt-BR'); localStorage.setItem('gitnexus.autoFetch', '0')`);
await t.until(`document.querySelector('.core')`, 20000);
await sleep(600);

const tok = await t.ev(`(() => { const p = document.createElement('span'); document.body.appendChild(p); p.style.boxShadow = 'var(--gn-shadow-lg)'; p.style.backgroundColor = 'var(--gn-backdrop)'; p.style.borderRadius = 'var(--gn-radius-lg)'; const c = getComputedStyle(p); const r = { shadow: c.boxShadow, backdrop: c.backgroundColor, radius: c.borderTopLeftRadius, z: Number(getComputedStyle(document.documentElement).getPropertyValue('--gn-z-palette')) }; p.remove(); return r; })()`);
t.check('os tokens existem (sombra grande, fundo do overlay, raio 10 px, camada de paleta 2000)', tok.shadow !== 'none' && tok.backdrop !== 'rgba(0, 0, 0, 0)' && tok.radius === '10px' && tok.z === 2000, tok);

await t.key('k', 2);
await t.until(`document.querySelector('.cp__input')`, 8000);
await sleep(300);
const box = await t.ev(`(() => { const b = document.querySelector('.cp__box'); const o = b.parentElement; const cb = getComputedStyle(b), co = getComputedStyle(o); return { shadow: cb.boxShadow, radius: cb.borderTopLeftRadius, anim: cb.animationName, bg: cb.backgroundColor, width: Math.round(b.getBoundingClientRect().width), backdrop: co.backgroundColor, z: co.zIndex, oanim: co.animationName }; })()`);
t.check('a sombra e o raio da caixa são os dos tokens (--gn-shadow-lg, --gn-radius-lg) e ela entra com gn-pop-in', box.shadow === tok.shadow && box.radius === tok.radius && box.anim === 'gn-pop-in', { box, tok });
t.check('o fundo do overlay é o --gn-backdrop, entra em fade e fica na camada de paleta', box.backdrop === tok.backdrop && box.oanim === 'gn-fade-in' && Number(box.z) === tok.z, { box, tok });
t.check('o que não muda: largura da caixa (640 px na janela do teste, no máximo) e fundo --gn-surface', box.width <= 640 && box.bg === (await t.ev(`(() => { const p = document.createElement('span'); document.body.appendChild(p); p.style.backgroundColor = 'var(--gn-surface)'; const c = getComputedStyle(p).backgroundColor; p.remove(); return c; })()`)), box);
t.check('a linha ativa tem o destaque azul do tema (--gn-accent a 22%)', await t.ev(`(() => { const on = document.querySelector('.cp__item--on'); const p = document.createElement('span'); document.body.appendChild(p); p.style.backgroundColor = 'color-mix(in srgb, var(--gn-accent) 22%, transparent)'; const want = getComputedStyle(p).backgroundColor; p.remove(); return !!on && getComputedStyle(on).backgroundColor === want; })()`));

await t.key('Escape');
await sleep(300);
t.check('Esc fecha a paleta', (await t.count('.cp__input')) === 0);

// ---- o estilo novo (#419) ---------------------------------------------------------------------------------------------------------------------------------
const root = tmpRoot('gn-paleta-');
for (const n of ['api-pedidos', 'api-pagamentos']) await t.ev(`window.gitNexus.addRepositoryPath(${lit(mkRepo(root, n, { files: { 'a.txt': 'a\n' } }))})`);
const known = await t.ev(`window.gitNexus.getKnownRepositories()`);
const ids = ['api-pedidos', 'api-pagamentos'].map((n) => known.find((r) => r.name === n)?.id);
for (const g of (await t.ev('window.gitNexus.getRepoGroups()')).groups) await t.ev(`window.gitNexus.changeRepoGroups({ type: 'delete', id: ${lit(g.id)} })`);
await t.ev(`window.gitNexus.changeRepoGroups(JSON.parse(${lit(JSON.stringify({ type: 'create', name: 'Checkout', repoIds: ids }))}))`);
await t.ev('location.reload()');
await t.until(`document.querySelectorAll('li.repo').length >= 2`, 20000);
await sleep(500);
const open = async (q) => {
  await t.key('k', 2);
  await t.until(`document.querySelector('.cp__input')`, 4000);
  if (q) await t.send('Input.insertText', { text: q });
  await sleep(250);
};
await open('api');
const view = () =>
  t.ev(`({ sections: [...document.querySelectorAll('[data-testid="palette-section"]')].map((s) => ({ id: s.dataset.section, label: s.querySelector('.cp__group').textContent.trim(), n: s.querySelectorAll('[role="option"]').length })), rows: [...document.querySelectorAll('.cp__item')].map((e) => ({ id: e.dataset.id, title: e.querySelector('.cp__title').textContent.trim(), icon: !!e.querySelector('svg.cp__icon, .cp__icon svg'), kbd: e.querySelector('.cp__kbd')?.textContent.trim() ?? null, hint: e.querySelector('.cp__hint')?.textContent.trim() ?? null, label: e.getAttribute('aria-label'), on: e.classList.contains('cp__item--on') })) })`);
let v = await view();
const repoRows = v.rows.filter((r) => r.id.startsWith('open.'));
t.check('com a busca, as seções Ações e Repositórios; o melhor resultado (o repositório, para "api") vem primeiro', v.sections.map((s) => s.label).join() === 'Repositórios,Ações' && v.sections[0].n === 2 && v.rows[0].id.startsWith('open.'), v.sections);
t.check('o repositório aparece pelo nome, com o ícone e o grupo à direita', repoRows.length === 2 && repoRows.every((r) => r.icon && r.hint === 'Checkout' && /^api-/.test(r.title)), repoRows);
t.check('o nome para o leitor de tela diz o comando inteiro e o grupo', repoRows.every((r) => /^Abrir repositório: api-.*, Checkout$/.test(r.label)), repoRows.map((r) => r.label));
t.check('todo comando tem ícone', v.rows.every((r) => r.icon), v.rows.filter((r) => !r.icon));
const input = () => t.ev(`(() => { const i = document.querySelector('.cp__input'); return { role: i.getAttribute('role'), controls: i.getAttribute('aria-controls'), active: i.getAttribute('aria-activedescendant'), focus: document.activeElement === i }; })()`);
let i = await input();
t.check('o campo é um combobox que aponta a linha ativa, e o foco fica nele', i.role === 'combobox' && i.controls === 'cp-list' && i.active === 'cp-opt-0' && i.focus, i);
const edge = v.sections[0].n;
for (let k = 0; k < edge; k++) await t.key('ArrowDown');
await sleep(100);
v = await view();
i = await input();
t.check('as setas passam de Repositórios para Ações, e o leitor de tela acompanha', v.rows[edge].on && !v.rows[edge].id.startsWith('open.') && i.active === `cp-opt-${edge}` && i.focus, { i, on: v.rows.findIndex((r) => r.on) });
await t.key('ArrowUp');
await sleep(100);
t.check('e voltam', (await view()).rows[edge - 1].on);
await t.key('Enter');
await sleep(800);
t.check('Enter executa: abre o repositório escolhido', (await t.count('.cp__input')) === 0 && (await t.ev(`[...document.querySelectorAll('.core__tabs [role="tab"][aria-selected="true"]')].some((x) => /api-/.test(x.textContent))`)), await t.ev(`[...document.querySelectorAll('.core__tabs [role="tab"]')].map((x) => x.textContent.trim())`));

await open('');
v = await view();
t.check('sem busca, Ações primeiro (mesmo com um repositório usado há pouco) e o atalho de cada ação à direita', v.sections[0]?.label === 'Ações' && v.rows.some((r) => r.id === 'app.settings' && r.kbd === 'Ctrl+,'), v.sections);
t.check('a lupa, o Esc e o rodapé com as teclas', (await t.count('.cp__top svg.cp__lens, .cp__top .cp__lens svg')) === 1 && (await t.text('.cp__esc')) === 'Esc' && /↑↓ escolher\s+Enter executar\s+Esc fechar\s+Ctrl\+\/\s*atalhos/.test(((await t.text('[data-testid="palette-foot"]')) ?? '').replace(/\s+/g, ' ')), await t.text('[data-testid="palette-foot"]'));
await t.shot('paleta');
await t.ev(`document.querySelector('[data-testid="palette-sheet"]').click()`);
await sleep(300);
t.check('"atalhos" no rodapé fecha a paleta e abre a folha de atalhos', (await t.count('.cp__input')) === 0 && (await t.count('[data-testid="shortcuts-sheet"]')) === 1);
await t.key('Escape');
await sleep(300);
await open('zzzqqq');
t.check('sem resultado, a mensagem', (await t.text('.cp__empty')) === 'Nenhum comando encontrado.');
await t.key('Escape');
await sleep(200);

// ---- tema claro ----------------------------------------------------------------------------------------------------------------------------------------------
await t.ev(`localStorage.setItem('gitnexus.theme', 'light'); location.reload()`);
await t.until(`document.querySelector('.core')`, 20000);
await sleep(500);
await open('api');
t.check('tema claro: as mesmas seções', (await view()).sections.length === 2);
await t.key('ArrowDown');
await t.key('ArrowDown');
await sleep(100);
await t.shot('paleta-claro');
await t.key('Escape');
await t.ev(`localStorage.setItem('gitnexus.theme', 'dark')`);
for (const g of (await t.ev('window.gitNexus.getRepoGroups()')).groups) await t.ev(`window.gitNexus.changeRepoGroups({ type: 'delete', id: ${lit(g.id)} })`);

const appErrors = t.errors().filter((e) => !/favicon|Failed to fetch|ERR_CONNECTION|Failed to load resource|chrome-extension|Could not establish connection/.test(String(e)));
t.check('nenhum erro da interface no console', appErrors.length === 0, appErrors);
t.close();
