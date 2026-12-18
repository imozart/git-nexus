// Estados vazios padronizados (#421, parte 1): o mesmo componente (GnEmptyState) em toda lista vazia, sempre com o que fazer. Confere: o ícone no
// quadrado, o título e a frase, o anúncio ao leitor de tela (status), e que a ação de cada um leva aonde promete: Favoritos vazio → "Mostrar tudo";
// a busca sem resultado → "Limpar a busca"; Stash vazio → abre "Guardar alterações"; Tags vazio → abre "Nova tag"; Contas vazio → abre o diálogo.
// Tema claro e inglês no fim.
import { connect, lit, mkRepo, sleep, tmpRoot } from '../lib.mjs';

const OUT = process.argv[2];
const report = {};
process.on('exit', () => console.log(JSON.stringify(report, null, 2)));
const t = await connect(OUT, report);
await t.ev(`localStorage.setItem('gitnexus.locale', 'pt-BR'); localStorage.setItem('gitnexus.autoFetch', '0'); localStorage.removeItem('gitnexus.theme')`);

const root = tmpRoot('gn-vazio-');
const repo = mkRepo(root, 'vazio', { files: { 'a.txt': 'a\n' } });
await t.ev(`window.gitNexus.addRepositoryPath(${lit(repo)})`);
await t.ev('location.reload()');
await t.until(`document.querySelectorAll('li.repo').length >= 1`, 20000);
await t.until(`[...document.querySelectorAll('li.repo')].every((r) => !/carregando/i.test(r.textContent))`, 30000);

/** O estado vazio visível com esse data-testid: ícone, título, frase, botões e papel. */
const state = (testid) =>
  t.ev(`(() => {
    const e = [...document.querySelectorAll('[data-testid="${testid}"]')].find((x) => x.offsetParent);
    if (!e) return null;
    const icon = e.querySelector('.gn-empty__icon');
    const box = icon?.getBoundingClientRect();
    return {
      kit: e.classList.contains('gn-empty'),
      role: e.getAttribute('role'),
      heading: e.querySelector('.gn-empty__title')?.textContent.trim() ?? null,
      text: e.querySelector('.gn-empty__text')?.textContent.trim() ?? null,
      actions: [...e.querySelectorAll('.gn-empty__actions button')].map((b) => b.textContent.trim()),
      iconHidden: icon?.getAttribute('aria-hidden') === 'true',
      square: !!box && Math.round(box.width) === Math.round(box.height) && box.width >= 30,
      svg: Math.round(icon?.querySelector('svg')?.getBoundingClientRect().width ?? 0),
    };
  })()`);
const clickAction = (testid, label) => t.ev(`[...document.querySelectorAll('[data-testid="${testid}"] .gn-empty__actions button')].find((b) => b.textContent.trim() === ${lit(label)}).click()`);

// ---- 1. Início: Favoritos vazio e busca sem resultado --------------------------------------------------------------------------------------------------
await t.ev(`document.querySelector('[data-testid="home-side"] [data-view="favorites"]').click()`);
await t.until(`document.querySelector('[data-testid="home-no-favorites"]')`, 8000);
const fav = await state('home-no-favorites');
t.check(
  'Favoritos vazio: o componente do kit, ícone de 20 px num quadrado (escondido do leitor), título, frase e "Mostrar tudo"',
  fav?.kit && fav.role === 'status' && fav.iconHidden && fav.square && fav.svg === 20 && fav.heading === 'Nenhum favorito' && /estrela/.test(fav.text ?? '') && fav.actions.join('|') === 'Mostrar tudo',
  fav,
);
await t.shot('vazio-favoritos');
await clickAction('home-no-favorites', 'Mostrar tudo');
await sleep(400);
t.check('"Mostrar tudo" volta para a lista com todos os repositórios', (await t.count('[data-testid="home-no-favorites"]')) === 0 && (await t.count('li.repo')) >= 1);

await t.ev(`(() => { document.querySelector('[data-testid="home-search"]').focus(); })()`);
await t.send('Input.insertText', { text: 'zzz-nada-assim' });
await t.until(`document.querySelector('[data-testid="home-no-match"]')`, 8000);
const nm = await state('home-no-match');
t.check('busca sem resultado: estado vazio com "Limpar a busca"', nm?.heading === 'Nenhum repositório corresponde à busca.' && nm.actions.join('|') === 'Limpar a busca', nm);
await clickAction('home-no-match', 'Limpar a busca');
await sleep(400);
t.check('"Limpar a busca" traz a lista de volta', (await t.count('[data-testid="home-no-match"]')) === 0 && (await t.count('li.repo')) >= 1);

// ---- 2. Ferramentas: Stash e Tags vazios -------------------------------------------------------------------------------------------------------------
await t.ev(`document.querySelector('li.repo .repo__btns button').click()`);
await t.until(`document.querySelector('.rv__btns')`, 20000);
await t.ev(`[...document.querySelectorAll('[data-testid="repo-view-tab"]')].find((b) => /Ferramentas/.test(b.textContent))?.click()`);
await t.until(`document.querySelector('[data-testid="tools-nav"]')`, 15000);
await t.ev(`document.querySelector('[data-testid="tools-nav"] [data-tool="stash"]').click()`);
await t.until(`document.querySelector('[data-testid="stash-empty"]')`, 15000);
const st = await state('stash-empty');
t.check('Stash vazio: "Nenhum stash", o que é e "Guardar alterações"', st?.heading === 'Nenhum stash' && st.text === 'Guarde alterações para depois sem fazer commit.' && st.actions.join('|') === 'Guardar alterações', st);
await t.shot('vazio-stash');
await t.ev(`document.querySelector('[data-testid="stash-empty-save"]').click()`);
await sleep(300);
t.check('"Guardar alterações" abre o formulário do stash', (await t.count('[data-testid="stash-save"]')) === 1);

await t.ev(`document.querySelector('[data-testid="tools-nav"] [data-tool="tags"]').click()`);
await t.until(`document.querySelector('[data-testid="tags-empty"]')`, 15000);
const tg = await state('tags-empty');
t.check('Tags vazio: "Nenhuma tag", para que serve e a ação de criar', tg?.heading === 'Nenhuma tag' && /marca uma versão/.test(tg.text ?? '') && tg.actions.length === 1, tg);
await t.ev(`document.querySelector('[data-testid="tags-empty-create"]').click()`);
await sleep(300);
t.check('a ação abre o formulário de tag', (await t.count('[data-testid="tag-form"]')) === 1);

// ---- 3. Configurações › Contas vazio -----------------------------------------------------------------------------------------------------------------
await t.key(',', 2);
await t.until(`document.querySelector('[data-section="accounts"]')`, 8000);
await t.ev(`document.querySelector('[data-section="accounts"]').click()`);
await t.until(`document.querySelector('[data-testid="acc-empty"]')`, 8000);
const acc = await state('acc-empty');
t.check('Contas vazio: título, frase e "Conectar conta"', acc?.heading === 'Nenhuma conta conectada' && /pull requests/.test(acc.text ?? '') && acc.actions.join('|') === 'Conectar conta', acc);
await t.ev(`document.querySelector('[data-testid="acc-empty-connect"]').click()`);
await t.until(`document.querySelector('[data-testid="acc-dialog"]')`, 5000);
t.check('a ação abre o diálogo de conectar conta', (await t.count('[data-testid="acc-dialog"]')) === 1);
await t.key('Escape');
await sleep(300);

// ---- 4. tema claro e inglês --------------------------------------------------------------------------------------------------------------------------
await t.ev(`localStorage.setItem('gitnexus.theme', 'light'); localStorage.setItem('gitnexus.locale', 'en'); location.reload()`);
await t.until(`document.querySelector('[data-testid="home-side"]')`, 15000);
await sleep(700);
await t.ev(`document.querySelector('[data-testid="home-side"] [data-view="favorites"]').click()`);
await t.until(`document.querySelector('[data-testid="home-no-favorites"]')`, 8000);
const en = await state('home-no-favorites');
t.check('em inglês: "No favorites" e "Show everything"', en?.heading === 'No favorites' && en.actions.join('|') === 'Show everything', en);
const contrast = await t.ev(`(() => {
  const e = document.querySelector('[data-testid="home-no-favorites"] .gn-empty__text');
  const rgb = (c) => c.match(/\\d+(\\.\\d+)?/g).slice(0, 3).map(Number);
  const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  let bg = e; while (bg && getComputedStyle(bg).backgroundColor.match(/rgba\\(.*, 0\\)|transparent/)) bg = bg.parentElement;
  const a = lum(rgb(getComputedStyle(e).color)), b = lum(rgb(getComputedStyle(bg ?? document.body).backgroundColor));
  return Math.round(((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)) * 100) / 100;
})()`);
t.check('a frase tem contraste de pelo menos 4,5:1 no tema claro', contrast >= 4.5, contrast);
await t.shot('vazio-claro-en');
await t.ev(`document.querySelector('[data-testid="home-side"] [data-view="all"]')?.click(); localStorage.removeItem('gitnexus.theme'); localStorage.setItem('gitnexus.locale', 'pt-BR')`);

const appErrors = t.errors().filter((e) => !/favicon|Failed to fetch|ERR_CONNECTION|Failed to load resource|chrome-extension|Could not establish connection/.test(String(e)));
t.check('nenhum erro da interface no console', appErrors.length === 0, appErrors);
t.close();
