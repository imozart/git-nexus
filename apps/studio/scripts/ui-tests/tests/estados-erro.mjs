// Estados de erro (#421, parte 2). Erro ao CARREGAR uma área: a área vira o estado de erro (ícone vermelho, o que não carregou, o que continua
// funcionando, "Tentar de novo" e "Ver detalhes" com a mensagem como veio), e com dados já na tela vira uma nota acima deles, sem apagar nada.
// Erro de uma AÇÃO: uma nota na linha (GnAlert), anunciada como alerta, que se fecha no X. A falha é simulada trocando o método do window.gitNexus.
import { connect, git, lit, mkRepo, sleep, tmpRoot } from '../lib.mjs';

const OUT = process.argv[2];
const report = {};
process.on('exit', () => console.log(JSON.stringify(report, null, 2)));
const t = await connect(OUT, report);
await t.ev(`localStorage.setItem('gitnexus.locale', 'pt-BR'); localStorage.setItem('gitnexus.autoFetch', '0'); localStorage.removeItem('gitnexus.theme')`);

const root = tmpRoot('gn-erro-');
const repo = mkRepo(root, 'erros', { files: { 'a.txt': 'a\n' } });
git(repo, 'commit', '-q', '--allow-empty', '-m', 'chore: segundo');
await t.ev(`window.gitNexus.addRepositoryPath(${lit(repo)})`);
await t.ev('location.reload()');
await t.until(`document.querySelectorAll('li.repo').length >= 1`, 20000);
await t.until(`[...document.querySelectorAll('li.repo')].every((r) => !/carregando/i.test(r.textContent))`, 30000);
await t.ev(`document.querySelector('li.repo .repo__btns button').click()`);
await t.until(`document.querySelector('.rv__btns')`, 20000);

const P = '.core__pane:not([style*="display: none"]) ';
const MSG = 'fatal: falha simulada ao ler (teste)';
/** O estado de erro (ou a nota) visível: papel, título, frase, botões e o detalhe. */
const state = () =>
  t.ev(`(() => {
    const e = [...document.querySelectorAll(${lit(P + '[data-testid="load-error"]')})].find((x) => x.offsetParent);
    if (!e) return null;
    const d = e.parentElement.querySelector('[data-testid="load-error-detail"]');
    const btn = e.querySelector('[data-testid="load-error-details"]');
    return {
      kind: e.classList.contains('gn-empty') ? 'state' : e.classList.contains('gn-alert') ? 'note' : '?',
      role: e.getAttribute('role'),
      danger: e.classList.contains('gn-empty--danger') || e.classList.contains('gn-alert--danger'),
      heading: e.querySelector('.gn-empty__title')?.textContent.trim() ?? null,
      text: (e.querySelector('.gn-empty__text, .gn-alert__msg')?.textContent ?? '').replace(/\\s+/g, ' ').trim(),
      buttons: [...e.querySelectorAll('button')].map((b) => b.textContent.trim()),
      expanded: btn?.getAttribute('aria-expanded'),
      controls: btn?.getAttribute('aria-controls') === d?.id,
      detail: d && d.offsetParent ? d.textContent : null,
    };
  })()`);
const tool = async (id) => {
  await t.ev(`document.querySelector(${lit(P + `[data-testid="tools-nav"] [data-tool="${id}"]`)}).click()`);
  await sleep(500);
};

// ---- 1. Stash sem conseguir ler: o estado de erro no lugar da lista ---------------------------------------------------------------------------------
await t.ev(`window.__orig = { listStashes: window.gitNexus.listStashes, getOperations: window.gitNexus.getOperations }; window.gitNexus.listStashes = async () => { throw new Error(${lit(MSG)}); }`);
await t.ev(`[...document.querySelectorAll('[data-testid="repo-view-tab"]')].find((b) => /Ferramentas/.test(b.textContent))?.click()`);
await t.until(`document.querySelector(${lit(P + '[data-testid="tools-nav"]')})`, 15000);
await tool('stash');
await t.until(`document.querySelector(${lit(P + '[data-testid="load-error"]')})`, 10000);
const st = await state();
t.check(
  'Stash sem ler: estado de erro vermelho, anunciado como alerta, com o que não carregou e o que continua funcionando',
  st?.kind === 'state' && st.role === 'alert' && st.danger && st.heading === 'Não consegui ler os stashes' && st.text === 'O resto do app continua funcionando.',
  st,
);
t.check('as duas ações: "Tentar de novo" e "Ver detalhes"', st?.buttons.join('|') === 'Tentar de novo|Ver detalhes', st?.buttons);
t.check('sem a lista vazia por baixo (não diz "Nenhum stash" quando não conseguiu ler)', (await t.count(P + '[data-testid="stash-empty"]')) === 0);
t.check('o detalhe começa fechado', st?.detail === null && st.expanded === 'false' && st.controls, st);
await t.ev(`document.querySelector(${lit(P + '[data-testid="load-error-details"]')}).click()`);
await sleep(200);
const open = await state();
t.check('"Ver detalhes" mostra a mensagem como veio e vira "Esconder detalhes"', open?.detail === MSG && open.expanded === 'true' && open.buttons[1] === 'Esconder detalhes', open);
await t.shot('erro-stash');

await t.ev(`window.gitNexus.listStashes = window.__orig.listStashes`);
await t.ev(`document.querySelector(${lit(P + '[data-testid="load-error-retry"]')}).click()`);
await t.until(`document.querySelector(${lit(P + '[data-testid="stash-empty"]')})`, 10000);
t.check('"Tentar de novo" lê de novo: o erro sai e aparece o estado vazio', (await t.count(P + '[data-testid="load-error"]')) === 0);

// ---- 2. Operações com a lista já na tela: a nota acima, os dados ficam -------------------------------------------------------------------------------
await tool('ops');
await t.until(`document.querySelectorAll(${lit(P + '[data-testid="op-item"]')}).length > 0`, 10000);
const before = await t.count(P + '[data-testid="op-item"]');
await t.ev(`window.gitNexus.getOperations = async () => { throw new Error(${lit(MSG)}); }`);
await t.ev(`document.querySelector(${lit(P + '.ops__head button')}).click()`);
await t.until(`document.querySelector(${lit(P + '[data-testid="load-error"]')})`, 10000);
const stale = await state();
t.check(
  'atualizar falhou com a lista na tela: vira uma nota (não apaga a lista), com "Tentar de novo"',
  stale?.kind === 'note' && stale.role === 'alert' && stale.text === 'Não consegui ler as operações. O que está na tela é da leitura anterior.' && stale.buttons.join('|') === 'Tentar de novo|Ver detalhes',
  stale,
);
t.check('a lista de antes continua', (await t.count(P + '[data-testid="op-item"]')) === before, before);
await t.ev(`window.gitNexus.getOperations = window.__orig.getOperations`);
await t.ev(`document.querySelector(${lit(P + '[data-testid="load-error-retry"]')}).click()`);
await t.until(`!document.querySelector(${lit(P + '[data-testid="load-error"]')})`, 10000);
t.check('"Tentar de novo" com o Git de volta: a nota sai', (await t.count(P + '[data-testid="load-error"]')) === 0);

// ---- 3. Erro de uma ação: a nota na linha, com X ----------------------------------------------------------------------------------------------------
await tool('tags');
await t.until(`document.querySelector(${lit(P + '[data-testid="tag-name"]')})`, 10000);
await t.ev(`(() => { const i = document.querySelector(${lit(P + '[data-testid="tag-name"]')}); i.value = 'com espaço'; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
await t.ev(`document.querySelector(${lit(P + '[data-testid="tag-create"]')}).click()`);
await t.until(`document.querySelector(${lit(P + '[data-testid="tag-error"]')})`, 8000);
const act = await t.ev(`(() => { const e = document.querySelector(${lit(P + '[data-testid="tag-error"]')}); return { kit: e.classList.contains('gn-alert'), role: e.getAttribute('role'), icon: !!e.querySelector('.gn-alert__icon svg'), x: e.querySelector('.gn-alert__x')?.getAttribute('aria-label') ?? null, text: e.querySelector('.gn-alert__msg').textContent.trim() }; })()`);
t.check('erro da ação: a nota do kit, anunciada como alerta, com ícone, a explicação e o X "Fechar o aviso"', act.kit && act.role === 'alert' && act.icon && act.x === 'Fechar o aviso' && /não é um nome de tag válido/.test(act.text), act);
t.check('o erro da ação não troca a tela pelo estado de erro', (await t.count(P + '[data-testid="load-error"]')) === 0 && (await t.count(P + '[data-testid="tag-form"]')) === 1);
await t.shot('erro-acao');
await t.ev(`document.querySelector(${lit(P + '[data-testid="tag-error"] .gn-alert__x')}).click()`);
await sleep(200);
t.check('o X fecha a nota', (await t.count(P + '[data-testid="tag-error"]')) === 0);

// ---- 4. tema claro e inglês ------------------------------------------------------------------------------------------------------------------------
await t.ev(`localStorage.setItem('gitnexus.theme', 'light'); localStorage.setItem('gitnexus.locale', 'en')`);
await t.ev('location.reload()');
await t.until(`document.querySelectorAll('li.repo').length >= 1`, 20000);
await t.ev(`window.gitNexus.listStashes = async () => { throw new Error(${lit(MSG)}); }`);
await t.ev(`document.querySelector('li.repo .repo__btns button').click()`);
await t.until(`document.querySelector('.rv__btns')`, 20000);
await t.ev(`[...document.querySelectorAll('[data-testid="repo-view-tab"]')].find((b) => /Tools/.test(b.textContent))?.click()`);
await t.until(`document.querySelector(${lit(P + '[data-testid="tools-nav"]')})`, 15000);
await tool('stash');
await t.until(`document.querySelector(${lit(P + '[data-testid="load-error"]')})`, 10000);
const en = await state();
t.check('em inglês: "Couldn\'t read the stashes", "Try again" e "Show details"', en?.heading === "Couldn't read the stashes" && en.text === 'The rest of the app keeps working.' && en.buttons.join('|') === 'Try again|Show details', en);
const contrast = await t.ev(`(() => {
  const rgb = (c) => c.match(/\\d+(\\.\\d+)?/g).slice(0, 3).map(Number);
  const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const bgOf = (el) => { while (el && /rgba\\(.*, 0\\)|transparent/.test(getComputedStyle(el).backgroundColor)) el = el.parentElement; return getComputedStyle(el ?? document.body).backgroundColor; };
  const ratio = (el) => { const a = lum(rgb(getComputedStyle(el).color)), b = lum(rgb(bgOf(el))); return Math.round(((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)) * 100) / 100; };
  const e = document.querySelector(${lit(P + '[data-testid="load-error"]')});
  return { title: ratio(e.querySelector('.gn-empty__title')), text: ratio(e.querySelector('.gn-empty__text')) };
})()`);
t.check('título e frase com contraste de pelo menos 4,5:1 no tema claro', contrast.title >= 4.5 && contrast.text >= 4.5, contrast);
await t.shot('erro-claro-en');
await t.ev(`window.gitNexus.listStashes = window.__orig?.listStashes ?? window.gitNexus.listStashes; localStorage.removeItem('gitnexus.theme'); localStorage.setItem('gitnexus.locale', 'pt-BR')`);

const appErrors = t.errors().filter((e) => !/favicon|Failed to fetch|ERR_CONNECTION|Failed to load resource|chrome-extension|Could not establish connection|falha simulada/.test(String(e)));
t.check('nenhum erro da interface no console', appErrors.length === 0, appErrors);
t.close();
