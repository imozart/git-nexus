// Alça de arrastar e criar grupos arrastando (#385, parte 1): a alça ⠿ nos três modos da lista, soltar um cartão sobre outro, a área "＋ Novo grupo",
// o aviso do que vai acontecer antes de soltar, o grupo recolhido que abre, Ctrl, Desfazer e o nome já aberto para editar. Eventos de arraste simulados.
import { connect, lit, mkRepo, sleep, tmpRoot } from '../lib.mjs';

const OUT = process.argv[2];
const report = {};
process.on('exit', () => console.log(JSON.stringify(report, null, 2)));
const t = await connect(OUT, report);
await t.ev(`localStorage.setItem('gitnexus.locale', 'pt-BR'); localStorage.setItem('gitnexus.autoFetch', '0'); localStorage.setItem('gitnexus.home', JSON.stringify({ sort: 'name', dir: 'asc' }))`);

const root = tmpRoot('gn-grupos-alca-');
for (const n of ['api', 'loja', 'site', 'zelador']) await t.ev(`window.gitNexus.addRepositoryPath(${lit(mkRepo(root, n, { files: { 'a.txt': 'a\n' }, branch: 'main' }))})`);
const ready = async () => {
  await t.until(`document.querySelectorAll('li.repo').length >= 4`, 20000);
  await t.until(`[...document.querySelectorAll('li.repo')].every((r) => !/carregando/i.test(r.textContent))`, 30000);
};
await t.ev('location.reload()');
await ready();

const card = (repo) => `document.querySelector('li.repo[data-repo="${repo}"]')`;
const grip = (repo) => `${card(repo)}.querySelector('[data-testid="home-grip"]')`;
/** As seções: nome e repositórios. */
const secs = () => t.ev(`[...document.querySelectorAll('.sec')].map((s) => (s.getAttribute('aria-label') ?? '') + ':' + [...s.querySelectorAll('li.repo')].map((r) => r.dataset.repo).join(',')).join(' | ')`);
const groups = async () => (await t.ev('window.gitNexus.getRepoGroups()')).groups.map((g) => g.name);
const viewNow = () => t.ev(`[...document.querySelectorAll('[data-testid="home-view"] .gn-seg__opt')].find((o) => o.getAttribute('aria-checked') === 'true' || o.classList.contains('gn-seg__opt--on'))?.textContent.trim()`);

/**
 * Começa a arrastar `repo` pela alça e para em cima de `to` (uma expressão do elemento), sem soltar. Devolve o que a tela mostra nesse momento.
 * `drop`: solta. Os eventos usam o mesmo DataTransfer, como no navegador.
 */
const drag = (repo, to, { drop = true, ctrl = false, wait = 80 } = {}) => t.ev(`(async () => {
  window.__dt = new DataTransfer();
  const ev = (el, type) => { const e = new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: window.__dt, ctrlKey: ${ctrl} }); el.dispatchEvent(e); return e.defaultPrevented; };
  const src = ${grip(repo)};
  ev(src, 'dragstart');
  await new Promise((r) => setTimeout(r, 30));
  const dst = ${to};
  const ok = ev(dst, 'dragover');
  await new Promise((r) => setTimeout(r, ${wait}));
  const seen = {
    ok,
    target: [...document.querySelectorAll('li.repo--target')].map((r) => r.dataset.repo).join(),
    dragging: [...document.querySelectorAll('li.repo--dragging')].map((r) => r.dataset.repo).join(),
    hint: (document.querySelector('.repo__hint') ?? document.querySelector('.sec__hint') ?? document.querySelector('.newzone--over'))?.textContent.trim() ?? '',
    sr: [...document.querySelectorAll('.gn-sr[role="status"]')].map((s) => s.textContent.trim()).filter(Boolean).join(),
    zone: !!document.querySelector('[data-testid="home-new-zone"]'),
    ghost: document.querySelector('.ghost')?.textContent ?? '',
  };
  if (${drop}) { if (ok) ev(dst, 'drop'); ev(src, 'dragend'); await new Promise((r) => setTimeout(r, 500)); }
  return seen;
})()`);
const endDrag = (repo) => t.ev(`${grip(repo)}.dispatchEvent(new DragEvent('dragend', { bubbles: true, dataTransfer: window.__dt }))`);
const dialogOpen = () => t.until(`document.querySelector('[data-testid="groups-dialog"]')`, 5000);

// --- a alça ---
for (const d of ['comfortable', 'compact', 'table']) {
  await t.ev(`localStorage.setItem('gitnexus.home', JSON.stringify({ sort: 'name', dir: 'asc', density: ${lit(d)} }))`);
  await t.ev('location.reload()');
  await ready();
  const g = await t.ev(`(() => { const li = ${card('api')}; const g = li.querySelector('[data-testid="home-grip"]'); const r = g.getBoundingClientRect(), m = li.querySelector('.repo__main').getBoundingClientRect(), c = li.getBoundingClientRect(); return { text: g.textContent.trim().slice(0, 1), drag: g.getAttribute('draggable'), card: li.draggable, cursor: getComputedStyle(g).cursor, left: r.left - c.left, before: r.right <= m.left, all: document.querySelectorAll('li.repo [data-testid="home-grip"]').length }; })()`);
  t.check(`${d}: todo cartão tem a alça ⠿ à esquerda, com a mão aberta; só ela arrasta`, g.text === '⠿' && g.drag === 'true' && g.card === false && g.cursor === 'grab' && g.left < 14 && g.before && g.all === 4, g);
}
const cols = await t.ev(`(() => { const x = (s) => Math.round(document.querySelector(s).getBoundingClientRect().left); return [x('.conn__thead .th--name'), x('li.repo .repo__c--name'), x('.conn__thead .th--branch'), x('li.repo .repo__c--branch'), x('.conn__thead .th--age'), x('li.repo .repo__c--age')]; })()`);
t.check('tabela: as colunas continuam alinhadas com o cabeçalho', Math.abs(cols[0] - cols[1]) <= 1 && Math.abs(cols[2] - cols[3]) <= 1 && Math.abs(cols[4] - cols[5]) <= 1, cols);
await t.ev(`localStorage.setItem('gitnexus.home', JSON.stringify({ sort: 'name', dir: 'asc' }))`);
await t.ev('location.reload()');
await ready();
t.check('a alça tem a dica "Arraste para agrupar" e fica fora do leitor de tela (pelo teclado: Grupos… no menu)', (await t.ev(`${grip('api')}.getAttribute('aria-hidden')`)) === 'true' && (await t.ev(`${grip('api')}.dataset.tooltip`)) === 'Arraste para agrupar');
await t.ev(`${grip('api')}.click()`);
await sleep(300);
t.check('clicar na alça não abre o repositório', (await t.count('[data-testid="repo-view-tab"]')) === 0);

// --- soltar sobre outro cartão (visão Todos, sem grupos) ---
const over1 = await drag('api', card('loja'), { drop: false });
t.check('arrastando: o destino ganha moldura e diz o que vai acontecer; o original fica transparente; "＋ Novo grupo" aparece', over1.ok && over1.target === 'loja' && over1.hint === 'Soltar para criar um grupo com loja' && over1.dragging === 'api' && over1.zone, over1);
t.check('o leitor de tela ouve o mesmo aviso, e a cópia que segue o mouse diz o nome', over1.sr.includes('Soltar para criar um grupo com loja') && over1.ghost === 'api', over1);
await t.ev(`document.documentElement.dataset.theme = 'dark'`);
await t.shot('alca-sobre-cartao');
const self = await t.ev(`(() => { const e = new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: window.__dt }); ${card('api')}.dispatchEvent(e); return e.defaultPrevented; })()`);
t.check('sobre ele mesmo não aceita', self === false);
await endDrag('api');
await sleep(200);
t.check('Esc (fim do arraste sem soltar) não muda nada e limpa a tela', (await groups()).length === 0 && (await t.count('.repo--target, .repo--dragging, [data-testid="home-new-zone"]')) === 0);

await drag('api', card('loja'));
await dialogOpen();
const dlg = await t.ev(`(() => { const i = document.querySelector('[data-testid="groups-name"]'); return { head: document.querySelector('[data-testid="groups-dialog"] h3').textContent.trim(), value: i.value, sel: [i.selectionStart, i.selectionEnd], focus: document.activeElement === i, keep: [...document.querySelectorAll('[data-testid="groups-dialog"] button')].map((b) => b.textContent.trim()).join('|') }; })()`);
t.check('soltar sobre outro cartão cria "Novo grupo" com os dois e já abre o nome, selecionado', dlg.head === 'Nome do grupo novo' && dlg.value === 'Novo grupo' && dlg.sel[0] === 0 && dlg.sel[1] === 10 && dlg.focus && dlg.keep.includes('Manter “Novo grupo”'), dlg);
await t.shot('alca-nome-novo');
await t.send('Input.insertText', { text: 'Financeiro' });
await t.key('Enter');
await sleep(500);
t.check('é só digitar e apertar Enter; a lista passa para a visão Grupos', (await groups()).join() === 'Financeiro' && /^Financeiro:api,loja/.test(await secs()), await secs());
t.check('o aviso diz o nome dado e oferece Desfazer', /Grupo “Financeiro” criado com 2 repositórios\./.test((await t.text('[data-testid="home-undo"]')) ?? ''), await t.text('[data-testid="home-undo"]'));
await t.ev(`document.querySelector('[data-testid="home-undo-btn"]').click()`);
await sleep(500);
t.check('Desfazer volta exatamente ao que era, e à visão Todos', (await groups()).length === 0 && (await t.text('.msg')) === 'Desfeito.' && (await t.count('.sec__head')) === 0, [await groups(), await t.text('.msg')]);

// --- "＋ Novo grupo" e nome provisório ---
await drag('api', card('loja'));
await dialogOpen();
await t.key('Escape');
await sleep(300);
t.check('Esc mantém o nome provisório', (await groups()).join() === 'Novo grupo');
const zone = await drag('site', `document.querySelector('[data-testid="home-new-zone"]')`, { drop: false });
t.check('"＋ Novo grupo" aceita e diz o que vai acontecer', zone.ok && zone.hint === '＋ Novo grupo' && zone.sr.includes('Soltar para criar um grupo novo'), zone);
await t.shot('alca-novo-grupo');
await t.ev(`(async () => { const z = document.querySelector('[data-testid="home-new-zone"]'); z.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: window.__dt })); })()`);
await dialogOpen();
t.check('o segundo é "Novo grupo 2"', (await t.ev(`document.querySelector('[data-testid="groups-name"]').value`)) === 'Novo grupo 2');
await t.key('Escape');
await sleep(300);
t.check('o grupo tem só o que foi arrastado', /Novo grupo 2:site/.test(await secs()), await secs());

// --- visão Grupos: mover, Sem grupo, grupo recolhido, Ctrl ---
const sec = (name) => `document.querySelector('.sec[aria-label="${name}"]')`;
const toGroup = await drag('site', sec('Novo grupo'), { drop: false });
t.check('sobre um grupo: "Mover para…"', toGroup.ok && toGroup.hint === 'Mover para Novo grupo' && toGroup.target === '', toGroup);
await endDrag('site');
const keep = await drag('site', sec('Novo grupo'), { drop: false, ctrl: true });
t.check('com Ctrl: "Pôr em…" (fica nos dois)', keep.hint === 'Pôr em Novo grupo', keep);
await endDrag('site');
const inGroupCard = await drag('site', `${sec('Novo grupo')}.querySelector('li.repo[data-repo="api"]')`, { drop: false });
t.check('dentro de um grupo, soltar sobre um cartão é soltar no grupo', inGroupCard.ok && inGroupCard.target === '' && inGroupCard.hint === 'Mover para Novo grupo', inGroupCard);
await endDrag('site');
const free = await drag('loja', `${sec('Sem grupo')}.querySelector('li.repo[data-repo="zelador"]')`);
await dialogOpen();
await t.key('Escape');
await sleep(300);
t.check('arrastar de um grupo sobre um cartão sem grupo: grupo novo com os dois, e sai do de origem', free.target === 'zelador' && /Novo grupo:api \|/.test(await secs()) && /Novo grupo 3:loja,zelador/.test(await secs()), [free, await secs()]);
const out = await drag('loja', `${sec('Novo grupo 3')}.querySelector('.sec__head')`, { drop: false });
await endDrag('loja');
t.check('o próprio grupo não aceita', out.ok === false, out);

await t.ev(`${sec('Novo grupo')}.querySelector('[data-testid="home-section"]').click()`);
await sleep(250);
const shut = await drag('site', sec('Novo grupo'), { drop: false, wait: 1300 });
t.check('grupo recolhido: parar em cima por 1 segundo o abre', shut.ok && (await t.ev(`${sec('Novo grupo')}.querySelector('[data-testid="home-section"]').getAttribute('aria-expanded')`)) === 'true');
await endDrag('site');
await sleep(200);

const moved = await drag('site', sec('Novo grupo'));
t.check('soltar no grupo move', /Novo grupo:api,site/.test(await secs()) && !/Novo grupo 2:site/.test(await secs()), [moved, await secs()]);
await t.ev(`document.querySelector('[data-testid="home-undo-btn"]').click()`);
await sleep(500);
t.check('Desfazer o mover volta o site para onde estava', /Novo grupo:api \|/.test(await secs()) && /Novo grupo 2:site/.test(await secs()), await secs());

await drag('site', sec('Novo grupo'));
await t.ev(`(async () => window.gitNexus.changeRepoGroups({ type: 'favorite', repoId: (await window.gitNexus.getKnownRepositories()).find((r) => r.name === 'zelador').id, on: true }))()`);
const before = await t.ev('window.gitNexus.getRepoGroups()');
await t.ev(`document.querySelector('[data-testid="home-undo-btn"]').click()`);
await sleep(500);
t.check('Desfazer depois de outra mudança: não mexe e explica', JSON.stringify(await t.ev('window.gitNexus.getRepoGroups()')) === JSON.stringify(before) && /mudaram depois disso/.test((await t.text('.msg--error')) ?? ''), await t.text('.msg--error'));

// --- claro e inglês ---
await t.ev(`document.documentElement.dataset.theme = 'light'`);
await drag('loja', `${sec('Novo grupo')}.querySelector('li.repo[data-repo="api"]')`, { drop: false });
await t.shot('alca-claro');
await endDrag('loja');
await t.ev(`localStorage.setItem('gitnexus.locale', 'en')`);
await t.ev('location.reload()');
await t.until(`document.querySelectorAll('li.repo').length >= 4`, 20000);
await sleep(800);
const en2 = await drag('loja', `document.querySelector('[data-testid="home-new-zone"]')`, { drop: false });
t.check('inglês: a dica e os avisos', (await t.ev(`${grip('api')}.dataset.tooltip`)) === 'Drag to group' && en2.hint === '＋ New group' && en2.sr.includes('Drop to create a new group'), en2);
await t.shot('alca-ingles');
await endDrag('loja');
await t.ev(`localStorage.setItem('gitnexus.locale', 'pt-BR'); localStorage.removeItem('gitnexus.home'); document.documentElement.dataset.theme = 'dark'`);

const appErrors = t.errors().filter((e) => !/favicon|Failed to fetch|ERR_CONNECTION|Failed to load resource/.test(String(e)));
t.check('sem erros na página', appErrors.length === 0, appErrors);
t.close();
