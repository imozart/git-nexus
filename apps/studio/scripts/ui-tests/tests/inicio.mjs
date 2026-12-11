// Tela inicial nova (#410), com Git de verdade: lateral com Todos, Favoritos, Abertos recentemente, os grupos e a saúde, com contagem; cartão
// limpo (nome, branch, selos; no rodapé a situação e quem mexeu por último) com um botão no máximo sem o mouse em cima, e as ações (Abrir, Pull só
// quando atrás, Buscar, Terminal, estrela, ···) com o mouse em cima ou com o foco; um campo só, que adiciona quando o texto é um caminho;
// "Adicionar" com menu e "Novidades" na Ajuda; filtros em chips com contagem; "Exibir" (densidade e ordem); faixa de dica que atualiza os que
// estão atrás; tabela com seleção pelo teclado e barra flutuante de ações; saúde dos repositórios; tema claro.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { connect, git, lit, mkRepo, sleep, tmpRoot } from '../lib.mjs';

const OUT = process.argv[2];
const report = {};
process.on('exit', () => console.log(JSON.stringify(report, null, 2)));
const t = await connect(OUT, report);
await t.ev(`localStorage.setItem('gitnexus.locale', 'pt-BR')`);
await t.ev(`localStorage.setItem('gitnexus.autoFetch', '0')`);

const root = tmpRoot('gn-inicio-');
/** Um repositório com remoto que está `behind` commits atrás. */
function behindRepo(name, behind) {
  const r = mkRepo(root, name);
  const bare = join(root, `${name}.git`);
  git(root, 'clone', '-q', '--bare', r, bare);
  git(r, 'remote', 'add', 'origin', bare);
  git(r, 'fetch', '-q', 'origin');
  git(r, 'branch', '-q', '--set-upstream-to=origin/main', 'main');
  const other = join(root, `${name}-outro`);
  git(root, 'clone', '-q', bare, other);
  for (let i = 0; i < behind; i++) {
    writeFileSync(join(other, `n${i}.txt`), `${i}\n`);
    git(other, 'add', '.');
    git(other, '-c', 'user.name=Bruno Lima', '-c', 'user.email=bruno@exemplo.dev', 'commit', '-qm', `feat: ${i}`); // o clone não herda a identidade do mkRepo
  }
  git(other, 'push', '-q');
  git(r, 'fetch', '-q', 'origin');
  return r;
}
const pag = behindRepo('api-pagamentos', 2);
const loja = behindRepo('loja-web', 1);
const pedidos = mkRepo(root, 'api-pedidos');
writeFileSync(join(pedidos, 'a.txt'), 'mudou\n'); // 1 alteração
const motor = mkRepo(root, 'antifraude-motor');
for (const r of [pag, loja, pedidos, motor]) await t.ev(`window.gitNexus.addRepositoryPath(${lit(r)})`);
const ids = Object.fromEntries((await t.ev('window.gitNexus.getKnownRepositories()')).map((r) => [r.name, r.id]));
await t.ev(`window.gitNexus.changeRepoGroups({ type: 'create', name: 'Checkout', repoIds: JSON.parse(${lit(JSON.stringify([ids['api-pagamentos'], ids['loja-web'], ids['api-pedidos']]))}) })`);
await t.ev(`window.gitNexus.changeRepoGroups({ type: 'favorite', repoId: ${lit(ids['loja-web'])}, on: true })`);
await t.ev('location.reload()');
await t.until(`document.querySelectorAll('li.repo').length === 4`, 20000);
await t.until(`[...document.querySelectorAll('li.repo')].every((r) => !/carregando/i.test(r.textContent)) && !!document.querySelector('[data-testid="home-hint"]')`, 30000);
await sleep(500);

const side = () => t.ev(`[...document.querySelectorAll('[data-testid="home-side"] button[data-view]')].map((b) => ({ view: b.dataset.view, group: b.dataset.group ?? '', text: b.innerText.replace(/\\s+/g, ' ').trim(), current: b.getAttribute('aria-current') }))`);
const s1 = await side();
t.check('lateral: Todos (4), Favoritos (1), Abertos recentemente (0), Todos os grupos (1), Checkout (3) e Saúde; Todos marcado', s1.map((x) => x.text).join('|') === 'Todos os repositórios 4|Favoritos 1|Abertos recentemente 0|Todos os grupos 1|Checkout 3|Saúde dos repositórios' && s1[0].current === 'page', s1);
t.check('o cabeçalho diz quantos e em quantos grupos', (await t.text('[data-testid="home-sub"]')) === '4 repositórios em 1 grupo.', await t.text('[data-testid="home-sub"]'));

// --- cartões: um botão no máximo sem o mouse em cima ---
const cards = () =>
  t.ev(`[...document.querySelectorAll('li.repo')].map((li) => {
    const shown = (el) => { for (let e = el; e && e !== li; e = e.parentElement) if (getComputedStyle(e).opacity === '0' || getComputedStyle(e).visibility === 'hidden') return false; return !!el.getClientRects().length; };
    return { name: li.dataset.repo, buttons: [...li.querySelectorAll('button')].filter(shown).length, pull: !!li.querySelector('[data-testid="home-pull"]'), foot: li.querySelector('[data-testid="home-foot"]')?.innerText.replace(/\\s+/g, ' ').trim(), path: li.innerText.includes(${lit(root)}) };
  })`);
await t.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 5, y: 600 });
await sleep(300);
const c1 = await cards();
t.check('nenhum cartão mostra mais de um botão sem o mouse em cima', c1.every((c) => c.buttons <= 1), c1);
t.check('o cartão não mostra o caminho (fica na dica do nome)', c1.every((c) => !c.path), c1);
t.check('Pull só nos que estão atrás (api-pagamentos e loja-web)', c1.filter((c) => c.pull).map((c) => c.name).sort().join() === 'api-pagamentos,loja-web', c1);
const foot = Object.fromEntries(c1.map((c) => [c.name, c.foot]));
t.check('rodapé: a situação em texto (atrás, local, alterações) e quem mexeu por último', /2 atrás do remoto/.test(foot['api-pagamentos']) && /^Local/.test(foot['antifraude-motor']) && /agora há pouco|há/.test(foot['loja-web']), foot);
const box = await t.ev(`(() => { const r = document.querySelector('li.repo[data-repo="antifraude-motor"]').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
await t.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: box.x, y: box.y });
await sleep(400);
const hover = await t.ev(`getComputedStyle(document.querySelector('li.repo[data-repo="antifraude-motor"] .repo__btns')).opacity`);
t.check('com o mouse em cima, as ações aparecem', hover === '1', hover);
await t.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 5, y: 600 });
await t.ev(`document.querySelector('li.repo[data-repo="api-pedidos"] .repo__btns button').focus()`);
await sleep(400);
const focus = await t.ev(`({ op: getComputedStyle(document.querySelector('li.repo[data-repo="api-pedidos"] .repo__btns')).opacity, text: document.activeElement.textContent.trim() })`);
t.check('pelo teclado: o foco no cartão mostra as ações, e a primeira é Abrir', focus.op === '1' && focus.text === 'Abrir', focus);

// --- chips com contagem ---
const chips = await t.ev(`[...document.querySelectorAll('[data-filter]')].map((c) => c.dataset.filter + ':' + (c.querySelector('.gn-chip__count')?.textContent ?? ''))`);
t.check('filtros em chips, cada um com a contagem', chips.join() === 'pending:3,behind:2,no-upstream:2,conflict:0,optimize:0', chips);

// --- faixa de dica: os que estão atrás, e atualizar os 2 ---
t.check('faixa de dica: 2 repositórios atrás, com "Atualizar os 2"', /2 repositórios estão atrás do remoto/.test(await t.text('[data-testid="home-hint"]')) && /Atualizar os 2/.test(await t.text('[data-testid="home-hint-pull"]')));
await t.ev(`document.querySelector('[data-testid="home-hint-pull"]').click()`);
await t.until(`!document.querySelector('[data-testid="home-hint"]') && !!document.querySelector('.report')`, 30000);
t.check('"Atualizar os 2" puxa os dois e a faixa some', git(pag, 'rev-list', '--count', 'HEAD..origin/main').trim() === '0' && git(loja, 'rev-list', '--count', 'HEAD..origin/main').trim() === '0');
await t.clickBtn('Fechar', `document.querySelector('.report')`);

// --- um grupo na lateral ---
await t.ev(`document.querySelector('[data-testid="home-side"] [data-side-group="Checkout"]').click()`);
await sleep(400);
t.check('Checkout na lateral: só ele, com o título e a contagem', (await t.text('.conn h1')) === 'Checkout' && (await t.count('li.repo')) === 3 && (await t.ev(`document.querySelector('[data-testid="home-side"] [data-side-group="Checkout"]').getAttribute('aria-current')`)) === 'page');
await t.ev(`document.querySelector('[data-testid="home-side"] [data-view="favorites"]').click()`);
await sleep(300);
t.check('Favoritos: só loja-web', (await t.ev(`[...document.querySelectorAll('li.repo')].map((l) => l.dataset.repo).join()`)) === 'loja-web');
await t.ev(`document.querySelector('[data-testid="home-side"] [data-view="all"]').click()`);
await sleep(300);

// --- um campo só: busca por branch; caminho oferece Adicionar ---
const novo = mkRepo(root, 'design-system');
const setQ = (v) => t.ev(`(() => { const i = document.querySelector('[data-testid="home-search"]'); i.value = ${lit(v)}; i.dispatchEvent(new Event('input')); })()`);
await setQ('main');
await sleep(300);
t.check('a busca acha pela branch (main: todos)', (await t.count('li.repo')) === 4 && !(await t.ev(`!!document.querySelector('[data-testid="home-add-path"]')`)));
await setQ(novo);
await sleep(300);
t.check('texto com cara de caminho: aparece "Adicionar caminho"', !!(await t.ev(`document.querySelector('[data-testid="home-add-path"]')`)));
await t.ev(`document.querySelector('[data-testid="home-search"]').focus()`);
await t.key('Enter');
await t.until(`document.querySelectorAll('li.repo').length === 5`, 15000);
t.check('Enter adiciona o repositório e limpa o campo', (await t.ev(`document.querySelector('[data-testid="home-search"]').value`)) === '');

// --- Adicionar com menu; Novidades na Ajuda ---
await t.ev(`document.querySelector('[data-testid="home-add-menu"]').click()`);
await t.until(`document.querySelector('.ctx')`, 3000);
const add = await t.ev(`[...document.querySelectorAll('.ctx [data-id]')].map((b) => b.dataset.id).join()`);
t.check('"Adicionar" ▾: adicionar pasta, clonar, criar, varrer e importar grupos', add === 'folder,clone,init,scan,import', add);
await t.key('Escape');
await sleep(200);
t.check('"Novidades" saiu da tela inicial', !(await t.ev(`[...document.querySelectorAll('.conn button')].some((b) => b.textContent.trim() === 'Novidades')`)));
await t.ev(`document.querySelector('[data-nav="help"]').click()`);
await t.until(`document.querySelector('.ctx')`, 3000);
t.check('e está no menu de Ajuda', !!(await t.ev(`document.querySelector('.ctx [data-id="changelog"]')`)));
await t.key('Escape');
await sleep(200);

// --- Exibir: tabela; seleção pelo teclado e barra flutuante ---
await t.ev(`document.querySelector('[data-testid="home-display"]').click()`);
await t.until(`document.querySelector('.ctx')`, 3000);
const disp = await t.ev(`[...document.querySelectorAll('.ctx [data-id]')].map((b) => b.dataset.id + (b.getAttribute('aria-checked') === 'true' ? '*' : '')).join()`);
t.check('"Exibir" reúne densidade, ordem e direção, com a escolha marcada', /^d:comfortable\*,d:compact,d:table,s:opened\*/.test(disp) && /dir:desc\*/.test(disp), disp);
await t.ev(`document.querySelector('.ctx [data-id="d:table"]').click()`);
await t.until(`document.querySelector('[data-testid="home-thead"]')`, 3000);
await t.ev(`document.querySelector('[data-sort-col="name"]').click()`);
await sleep(300);
t.check('tabela: ordenar pela coluna Nome', (await t.ev(`[...document.querySelectorAll('li.repo')].map((l) => l.dataset.repo).join()`)).startsWith('loja-web,antifraude-motor,api-pagamentos'));
const boxes = await t.count('li.repo input[type=checkbox]');
t.check('tabela: cada linha tem a caixa de marcar, sem precisar de "Selecionar"', boxes === 5, boxes);
for (const n of ['api-pagamentos', 'loja-web']) {
  await t.ev(`document.querySelector('li.repo[data-repo="${n}"] input[type=checkbox]').focus()`);
  await t.key(' ');
}
await t.until(`document.querySelector('[data-testid="home-pick"]')`, 3000);
t.check('Espaço marca pelo teclado e a barra flutuante aparece com os marcados', /2 selecionados/.test(await t.text('[data-testid="home-picked"]')) && /api-pagamentos, loja-web|loja-web, api-pagamentos/.test(await t.text('.conn__picknames')));
const bar = await t.ev(`[...document.querySelectorAll('[data-testid="home-pick"] button')].map((b) => b.textContent.trim())`);
t.check('a barra tem Buscar, Atualizar seguros, Ações em lote, Limpar branches e Grupos', ['Buscar', 'Atualizar seguros', 'Ações em lote…', 'Limpar branches', 'Grupos…'].every((x) => bar.includes(x)), bar);
await t.ev(`document.querySelector('[data-testid="home-pick-fetch"]').click()`);
await t.until(`document.querySelector('.report')`, 30000);
t.check('Buscar na barra roda nos 2 marcados', (await t.count('.report li')) === 2);
await t.clickBtn('Fechar', `document.querySelector('.report')`);
await t.ev(`document.querySelector('[data-testid="home-pick-done"]').click()`);
await sleep(200);
t.check('Concluir limpa a seleção e a barra some', !(await t.ev(`!!document.querySelector('[data-testid="home-pick"]')`)));
await t.shot('inicio-tabela');

// --- saúde ---
await t.ev(`document.querySelector('[data-testid="home-side"] [data-view="health"]').click()`);
await t.until(`document.querySelector('[data-testid="home-health-view"]')`, 3000);
const hl = await t.ev(`({ tiles: [...document.querySelectorAll('[data-tile]')].map((x) => x.dataset.tile).join(), rows: document.querySelectorAll('[data-testid="home-health-table"] tbody tr').length })`);
t.check('saúde: indicadores no topo e uma linha por repositório', hl.tiles === 'total,loose,optimize,healthy' && hl.rows === 5, hl);

// --- abertos recentemente ---
await t.ev(`document.querySelector('[data-testid="home-side"] [data-view="all"]').click()`);
await t.until(`document.querySelectorAll('li.repo').length === 5`, 5000);
await t.ev(`document.querySelector('li.repo[data-repo="api-pedidos"] .repo__btns button').click()`);
await t.until(`document.querySelector('[data-testid="repo-views"]')`, 20000);
await t.ev(`document.querySelector('[data-nav="repos"]').click()`);
await t.until(`document.querySelector('[data-testid="home-side"]')?.getClientRects().length`, 5000);
await t.until(`document.querySelector('[data-testid="home-side"] [data-view="recent"]').innerText.includes('1')`, 5000);
await t.ev(`document.querySelector('[data-testid="home-side"] [data-view="recent"]').click()`);
await sleep(300);
t.check('Abertos recentemente: o aberto aparece', (await t.ev(`[...document.querySelectorAll('li.repo')].map((l) => l.dataset.repo).join()`)) === 'api-pedidos');
await t.ev(`document.querySelector('[data-testid="home-side"] [data-view="all"]').click()`);
await t.ev(`document.querySelector('[data-testid="home-display"]').click()`);
await t.until(`document.querySelector('.ctx')`, 3000);
await t.ev(`document.querySelector('.ctx [data-id="d:comfortable"]').click()`);
await sleep(300);
await t.shot('inicio-escuro');
await t.ev(`document.documentElement.dataset.theme = 'light'`);
await sleep(300);
await t.shot('inicio-claro');

const appErrors = t.errors().filter((e) => !/favicon|Failed to fetch|ERR_CONNECTION|Failed to load resource|A listener indicated an asynchronous response/.test(String(e)));
t.check('sem erro no console', appErrors.length === 0, appErrors);
t.close();
