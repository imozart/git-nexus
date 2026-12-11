// Alça de arrastar e criar grupos arrastando (#385): a dica de primeira vez, a alça nos três modos da lista, soltar um cartão sobre outro, a área
// "+ Novo grupo" (ícone de mais), o aviso do que vai acontecer antes de soltar, o grupo recolhido que abre, Ctrl, Desfazer, o nome trocado ali mesmo (com emoji),
// arrastar pelo teclado e mudar a ordem dos grupos. Eventos de arraste simulados.
import { connect, lit, mkRepo, sleep, tmpRoot } from '../lib.mjs';

const OUT = process.argv[2];
const report = {};
process.on('exit', () => console.log(JSON.stringify(report, null, 2)));
const t = await connect(OUT, report);
await t.ev(`localStorage.setItem('gitnexus.locale', 'pt-BR'); localStorage.setItem('gitnexus.autoFetch', '0'); localStorage.setItem('gitnexus.home', JSON.stringify({ sort: 'name', dir: 'asc' })); localStorage.setItem('gitnexus.testGroupsTip', '1'); localStorage.removeItem('gitnexus.groupsTip')`);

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
    target: (document.querySelector('.conn').dataset.over ?? '').startsWith('card:') ? document.querySelector('li.repo[data-id="' + document.querySelector('.conn').dataset.over.slice(5) + '"]')?.dataset.repo ?? '?' : '',
    dragging: [...document.querySelectorAll('li.repo--dragging')].map((r) => r.dataset.repo).join(),
    hint: document.querySelector('.conn').dataset.over === 'new' ? document.querySelector('.newzone').textContent.trim() : document.querySelector('.conn').dataset.overText ?? '',
    plus: !!document.querySelector('.newzone svg[data-icon="plus"]'),
    sr: [...document.querySelectorAll('.gn-sr[role="status"]')].map((s) => s.textContent.trim()).filter(Boolean).join(),
    zone: !!document.querySelector('[data-testid="home-new-zone"]'),
    ghost: document.querySelector('.ghost')?.textContent ?? '',
  };
  if (${drop}) { if (ok) ev(dst, 'drop'); ev(src, 'dragend'); await new Promise((r) => setTimeout(r, 500)); }
  return seen;
})()`);
const endDrag = (repo) => t.ev(`${grip(repo)}.dispatchEvent(new DragEvent('dragend', { bubbles: true, dataTransfer: window.__dt }))`);
/** O campo do nome, aberto no título do grupo. */
const nameOpen = () => t.until(`document.activeElement?.dataset.testid === 'home-group-name'`, 5000);
const field = () => t.ev(`(() => { const i = document.querySelector('[data-testid="home-group-name"]'); return i && { value: i.value, sel: [i.selectionStart, i.selectionEnd], focus: document.activeElement === i, group: i.closest('.sec').getAttribute('aria-label'), count: document.querySelector('[data-testid="home-group-count"]').textContent.trim(), over: document.querySelector('[data-testid="home-group-count"]').classList.contains('sec__count--over'), error: document.querySelector('[data-testid="home-group-error"]')?.textContent.trim() ?? '', invalid: i.getAttribute('aria-invalid') }; })()`);

// --- a dica de primeira vez ---
const tip = await t.ev(`(() => { const e = document.querySelector('[data-testid="home-groups-tip"]'); return e && { role: e.getAttribute('role'), text: e.textContent.trim(), first: e.compareDocumentPosition(document.querySelector('li.repo')) & Node.DOCUMENT_POSITION_FOLLOWING }; })()`);
t.check('3 repositórios ou mais e nenhum grupo: a dica aparece no topo da lista', !!tip && tip.role === 'note' && /Arraste um repositório pela alça e solte sobre outro para criar um grupo\./.test(tip.text) && !!tip.first, tip);
await t.shot('alca-dica');
await t.ev(`document.querySelector('[data-testid="home-groups-tip-ok"]').click()`);
await sleep(200);
t.check('"Entendi" fecha a dica', (await t.count('[data-testid="home-groups-tip"]')) === 0);
await t.ev('location.reload()');
await ready();
t.check('e ela não volta', (await t.count('[data-testid="home-groups-tip"]')) === 0 && (await t.ev(`localStorage.getItem('gitnexus.groupsTip')`)) === '1');

// --- a alça ---
for (const d of ['comfortable', 'compact', 'table']) {
  await t.ev(`localStorage.setItem('gitnexus.home', JSON.stringify({ sort: 'name', dir: 'asc', density: ${lit(d)} }))`);
  await t.ev('location.reload()');
  await ready();
  const g = await t.ev(`(() => { const li = ${card('api')}; const g = li.querySelector('[data-testid="home-grip"]'); const r = g.getBoundingClientRect(), m = li.querySelector('.repo__main').getBoundingClientRect(), c = li.getBoundingClientRect(); return { tag: g.tagName, icon: g.querySelectorAll('svg path').length, drag: g.getAttribute('draggable'), card: li.draggable, cursor: getComputedStyle(g).cursor, left: r.left - c.left, before: r.right <= m.left, all: document.querySelectorAll('li.repo [data-testid="home-grip"]').length }; })()`);
  t.check(`${d}: todo cartão tem a alça (um botão com seis pontos) à esquerda, com a mão aberta; só ela arrasta`, g.tag === 'BUTTON' && g.icon === 6 && g.drag === 'true' && g.card === false && g.cursor === 'grab' && g.left < 14 && g.before && g.all === 4, g);
}
const cols = await t.ev(`(() => { const x = (s) => Math.round(document.querySelector(s).getBoundingClientRect().left); return [x('.conn__thead .th--name'), x('li.repo .repo__c--name'), x('.conn__thead .th--branch'), x('li.repo .repo__c--branch'), x('.conn__thead .th--age'), x('li.repo .repo__c--age')]; })()`);
t.check('tabela: as colunas continuam alinhadas com o cabeçalho', Math.abs(cols[0] - cols[1]) <= 1 && Math.abs(cols[2] - cols[3]) <= 1 && Math.abs(cols[4] - cols[5]) <= 1, cols);
await t.ev(`localStorage.setItem('gitnexus.home', JSON.stringify({ sort: 'name', dir: 'asc' }))`);
await t.ev('location.reload()');
await ready();
t.check('a alça é um botão com nome ("Mover api. Espaço para pegar") e a dica "Arraste para agrupar"', (await t.ev(`${grip('api')}.getAttribute('aria-label')`)) === 'Mover api. Espaço para pegar' && (await t.ev(`${grip('api')}.dataset.tooltip`)) === 'Arraste para agrupar');
await t.ev(`${grip('api')}.click()`);
await sleep(300);
t.check('clicar na alça não abre o repositório', (await t.count('[data-testid="repo-view-tab"]')) === 0);

// --- soltar sobre outro cartão (visão Todos, sem grupos) ---
const over1 = await drag('api', card('loja'), { drop: false });
t.check('arrastando: o destino ganha moldura e diz o que vai acontecer; o original fica transparente; "+ Novo grupo" (ícone de mais) aparece', over1.ok && over1.target === 'loja' && over1.hint === 'Soltar para criar um grupo com loja' && over1.dragging === 'api' && over1.zone, over1);
t.check('o leitor de tela ouve o mesmo aviso, e a cópia que segue o mouse diz o nome', over1.sr.includes('Soltar para criar um grupo com loja') && over1.ghost === 'api', over1);
await t.ev(`document.documentElement.dataset.theme = 'dark'`);
await t.shot('alca-sobre-cartao');
const self = await t.ev(`(() => { const e = new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: window.__dt }); ${card('api')}.dispatchEvent(e); return e.defaultPrevented; })()`);
t.check('sobre ele mesmo não aceita', self === false);
await endDrag('api');
await sleep(200);
t.check('Esc (fim do arraste sem soltar) não muda nada e limpa a tela', (await groups()).length === 0 && (await t.count('.repo--target, .repo--dragging, [data-testid="home-new-zone"]')) === 0);

await drag('api', card('loja'));
await nameOpen();
const dlg = await field();
t.check('soltar sobre outro cartão cria "Novo grupo" com os dois e já abre o nome no título do grupo, selecionado', dlg?.value === 'Novo grupo' && dlg.sel[0] === 0 && dlg.sel[1] === 10 && dlg.focus && dlg.group === 'Novo grupo' && (await t.count('[data-testid="groups-dialog"]')) === 0, dlg);
await t.shot('alca-nome-novo');
await t.send('Input.insertText', { text: 'Financeiro' });
await t.key('Enter');
await sleep(500);
t.check('é só digitar e apertar Enter; a lista passa para a visão Grupos', (await groups()).join() === 'Financeiro' && /^Financeiro:api,loja/.test(await secs()), await secs());
t.check('o aviso diz o nome dado e oferece Desfazer', /Grupo “Financeiro” criado com 2 repositórios\./.test((await t.text('[data-testid="home-undo"]')) ?? ''), await t.text('[data-testid="home-undo"]'));
await t.ev(`document.querySelector('[data-testid="home-undo-btn"]').click()`);
await sleep(500);
t.check('Desfazer volta exatamente ao que era, e à visão Todos', (await groups()).length === 0 && (await t.text('.msg')) === 'Desfeito.' && (await t.count('.sec__head')) === 0, [await groups(), await t.text('.msg')]);

// --- "+ Novo grupo" (ícone de mais) e nome provisório ---
await drag('api', card('loja'));
await nameOpen();
await t.key('Escape');
await sleep(300);
t.check('Esc mantém o nome provisório', (await groups()).join() === 'Novo grupo');
const zone = await drag('site', `document.querySelector('[data-testid="home-new-zone"]')`, { drop: false });
t.check('"+ Novo grupo" (ícone de mais) aceita e diz o que vai acontecer', zone.ok && zone.hint === 'Novo grupo' && zone.plus && zone.sr.includes('Soltar para criar um grupo novo'), zone);
await t.shot('alca-novo-grupo');
await t.ev(`(async () => { const z = document.querySelector('[data-testid="home-new-zone"]'); z.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: window.__dt })); })()`);
await nameOpen();
t.check('o segundo é "Novo grupo 2"', (await field())?.value === 'Novo grupo 2');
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
await nameOpen();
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

// --- parte 2: o nome ali mesmo, com emoji ---
const head = (name) => `${sec(name)}.querySelector('.sec__head')`;
const typeName = async (text) => {
  await t.ev(`(() => { const i = document.querySelector('[data-testid="home-group-name"]'); i.select(); })()`);
  await t.send('Input.insertText', { text });
  await sleep(150);
};
const pencil = await t.ev(`(() => { const b = ${head('Novo grupo 2')}.querySelector('[data-testid="home-group-rename"]'); return { label: b.getAttribute('aria-label'), tip: b.dataset.tooltip ?? b.title }; })()`);
t.check('o lápis ao lado do nome é um botão com nome', pencil.label === 'Renomear o grupo Novo grupo 2' && /clique duas vezes/.test(pencil.tip), pencil);
await t.ev(`${head('Novo grupo 2')}.querySelector('[data-testid="home-group-rename"]').click()`);
await nameOpen();
t.check('o lápis abre o campo ali mesmo, com o nome selecionado e o contador', (await field()).value === 'Novo grupo 2' && (await field()).count === '12 de 60 · Enter salva, Esc cancela' && (await t.count('[data-testid="groups-dialog"]')) === 0, await field());
await t.ev(`document.querySelector('[data-testid="home-group-name"]').setSelectionRange(0, 0)`);
await t.ev(`document.querySelector('[data-testid="home-group-emoji"]').click()`);
await t.until(`document.querySelector('.ctx__item')`, 5000);
const emojis = await t.ev(`[...document.querySelectorAll('.ctx__item')].map((i) => i.textContent.trim())`);
// a dica do atalho depende do sistema: Win + . no Windows, Ctrl + ⌘ + Espaço no macOS, e nenhuma no Linux (onde o GitHub roda os testes)
const ua = await t.ev('navigator.userAgent');
const hint = /Windows/i.test(ua) ? /^Outros emojis: Win \+ \.$/ : /Mac OS/i.test(ua) ? /^Outros emojis: Ctrl \+ ⌘ \+ Espaço$/ : null;
t.check('o botão de emoji abre uma lista curta, e lembra o atalho do sistema (se houver um)', emojis.slice(0, 10).join('') === '💰🛒📦🔧📱🌐🧪📚🚀⭐' && (hint ? emojis.length === 11 && hint.test(emojis[10]) : emojis.length === 10), { emojis, ua });
await t.shot('nome-emoji-lista');
await t.ev(`[...document.querySelectorAll('.ctx__item')].find((i) => i.textContent.trim() === '💰').click()`);
await sleep(300);
const withEmoji = await field();
t.check('o emoji entra onde estava o cursor, com um espaço, e o foco volta ao campo', withEmoji.value === '💰 Novo grupo 2' && withEmoji.focus && withEmoji.sel[0] === 3, withEmoji);
await t.key('Enter');
await sleep(500);
t.check('Enter salva o nome com emoji', (await groups()).includes('💰 Novo grupo 2') && !!(await t.ev(sec('💰 Novo grupo 2'))), await groups());

await t.ev(`(() => { const b = ${head('💰 Novo grupo 2')}.querySelector('[data-testid="home-section"]'); b.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); })()`);
await nameOpen();
t.check('clicar duas vezes no nome também abre o campo', (await field()).value === '💰 Novo grupo 2');
const family = '👨‍👩‍👧';
await typeName(family.repeat(61));
const long = await field();
t.check('o contador conta caracteres visíveis: um emoji composto vale 1', long.count.startsWith('61 de 60') && long.over, long);
await t.key('Enter');
await sleep(500);
const longErr = await field();
t.check('passou do limite: o motivo aparece embaixo do campo, e nada é salvo', /até 60 caracteres \(um emoji conta como 1\)/.test(longErr.error) && longErr.invalid === 'true' && (await groups()).includes('💰 Novo grupo 2'), longErr);
await t.shot('nome-emoji-erro');
await typeName(family.repeat(60));
await t.key('Enter');
await sleep(500);
t.check('60 emojis compostos cabem', (await groups()).includes(family.repeat(60)), await groups());
await t.ev(`${head(family.repeat(60))}.querySelector('[data-testid="home-group-rename"]').click()`);
await nameOpen();
await typeName('   ');
await t.key('Enter');
await sleep(400);
t.check('vazio: diz o motivo e não salva', (await field()).error === 'Dê um nome ao grupo.' && (await groups()).includes(family.repeat(60)), await field());
await typeName('novo GRUPO');
await t.key('Enter');
await sleep(400);
t.check('repetido (sem ligar para maiúsculas): diz o motivo e não salva', /Já existe um grupo chamado novo GRUPO/.test((await field()).error), await field());
await t.key('Escape');
await sleep(300);
t.check('Esc cancela: o nome fica como era', (await groups()).includes(family.repeat(60)) && (await t.count('[data-testid="home-group-name"]')) === 0);
await t.ev(`${head(family.repeat(60))}.querySelector('[data-testid="home-group-rename"]').click()`);
await nameOpen();
await typeName('🛒 Comercial');
await t.ev(`document.querySelector('.conn__search').focus()`);
await sleep(500);
t.check('clicar fora salva', (await groups()).includes('🛒 Comercial') && (await t.count('[data-testid="home-group-name"]')) === 0, await groups());
await t.ev(`${head('🛒 Comercial')}.querySelector('[data-testid="home-group-more"]').click()`);
await t.until(`document.querySelector('.ctx__item')`, 5000);
await t.ev(`[...document.querySelectorAll('.ctx__item')].find((i) => i.textContent.trim() === 'Renomear grupo').click()`);
await nameOpen();
t.check('Renomear no menu do grupo também abre o campo ali mesmo', (await field()).value === '🛒 Comercial' && (await t.count('[data-testid="groups-dialog"]')) === 0);
await t.key('Escape');
await sleep(200);
const exported = await t.ev('window.gitNexus.exportRepoGroups(null)');
const plan = await t.ev(`window.gitNexus.planRepoGroupsImport(${lit(JSON.stringify(exported.file))}, null)`);
t.check('o emoji sai igual no arquivo exportado e volta igual ao importar', exported.file.groups.some((g) => g.name === '🛒 Comercial') && plan.file.groups.some((g) => g.name === '🛒 Comercial'), plan.file.groups.map((g) => g.name));

// --- parte 3: arrastar pelo teclado ---
const status = () => t.text('[data-testid="home-drag-status"]');
const focusGrip = (repo, inSec) => t.ev(`${inSec ? `${sec(inSec)}.querySelector('li.repo[data-repo="${repo}"]')` : card(repo)}.querySelector('[data-testid="home-grip"]').focus()`);
/** O destino marcado agora: o nome da seção, `card:<repositório>` ou `new` (vazio se nenhum). */
const overNow = () => t.ev(`(() => { const o = document.querySelector('.conn').dataset.over ?? ''; return o.startsWith('card:') ? 'card:' + document.querySelector(\`li.repo[data-id="\${o.slice(5)}"]\`)?.dataset.repo : o && o !== 'new' ? document.querySelector(\`.sec[data-section="\${o}"]\`)?.getAttribute('aria-label') ?? o : o; })()`);
await focusGrip('site', 'Novo grupo');
await t.key(' ');
await sleep(300);
const pick = { status: await status(), over: await overNow(), pressed: await t.ev(`document.activeElement.getAttribute('aria-pressed')`) };
t.check('Espaço na alça pega o repositório, marca o primeiro destino e diz o que fazer', /^site pego\. As setas escolhem o destino, Espaço solta, Esc cancela\. site: Marcar como favorito \(1 de 4\)$/.test(pick.status ?? '') && pick.over === 'Favoritos' && pick.pressed === 'true', pick);
await t.key('ArrowDown');
await sleep(200);
const next = { status: await status(), over: await overNow() };
t.check('↓ vai ao próximo destino, e o leitor de tela ouve onde está', next.status === 'site: Mover para 🛒 Comercial (2 de 4)' && next.over === '🛒 Comercial', next);
await t.shot('alca-teclado');
await t.key(' ');
await sleep(600);
const dropped = await t.ev(`(() => { const a = document.activeElement; return { grip: a?.dataset.testid, sec: a?.closest('.sec')?.getAttribute('aria-label'), repo: a?.closest('li.repo')?.dataset.repo }; })()`);
t.check('Espaço solta: o repositório vai para o grupo, o foco volta à alça dele no lugar novo, e dá para desfazer', /🛒 Comercial:site/.test(await secs()) && dropped.grip === 'home-grip' && dropped.sec === '🛒 Comercial' && dropped.repo === 'site' && /site: agora em 🛒 Comercial\./.test((await t.text('[data-testid="home-undo"]')) ?? ''), [dropped, await secs()]);
const keepGroups = JSON.stringify(await t.ev('window.gitNexus.getRepoGroups()'));
await focusGrip('api', 'Novo grupo');
await t.key(' ');
await sleep(250);
await t.key('ArrowDown');
await sleep(150);
await t.key('Escape');
await sleep(300);
t.check('Esc cancela: nada muda, e o leitor de tela ouve que cancelou', JSON.stringify(await t.ev('window.gitNexus.getRepoGroups()')) === keepGroups && (await status()) === 'Cancelado. api ficou onde estava.' && (await overNow()) === '' && (await t.count('[data-testid="home-new-zone"]')) === 0, await status());
await focusGrip('api', 'Novo grupo');
await t.key(' ');
await sleep(250);
for (let i = 0; i < 6; i++) await t.key('ArrowDown');
await sleep(200);
t.check('as setas param no último destino: "Novo grupo"', (await status()) === 'api: Soltar para criar um grupo novo (4 de 4)' && (await overNow()) === 'new', await status());
await t.key('Enter');
await nameOpen();
t.check('Enter em "Novo grupo" cria o grupo e abre o nome', (await field())?.value === 'Novo grupo 2' && /Novo grupo 2:api/.test(await secs()), await secs());
await t.key('Escape');
await sleep(300);
t.check('grupo vazio: a moldura tracejada mostra onde soltar', (await t.ev(`getComputedStyle(${sec('Novo grupo')}.querySelector('.sec__empty')).borderTopStyle`)) === 'dashed');

// --- parte 3: mudar a ordem dos grupos ---
const ggrip = (name) => `${sec(name)}.querySelector('[data-testid="home-group-grip"]')`;
t.check('a alça do título é um botão com nome', (await t.ev(`${ggrip('Novo grupo 3')}.getAttribute('aria-label')`)) === 'Mover o grupo Novo grupo 3. As setas mudam a posição' && (await t.ev(`${ggrip('Novo grupo 3')}.getAttribute('draggable')`)) === 'true');
t.check('a ordem antes', (await groups()).join('|') === 'Novo grupo|🛒 Comercial|Novo grupo 3|Novo grupo 2', await groups());
await t.ev(`${ggrip('Novo grupo 3')}.focus()`);
await t.key('ArrowUp');
await sleep(500);
t.check('↑ na alça do título sobe o grupo, o foco fica nela, e o leitor de tela ouve a posição', (await groups()).join('|') === 'Novo grupo|Novo grupo 3|🛒 Comercial|Novo grupo 2' && (await t.ev(`document.activeElement === ${ggrip('Novo grupo 3')}`)) === true && (await status()) === 'Novo grupo 3: posição 2 de 4', [await groups(), await status()]);
/** Arrasta o grupo pela alça do título até a metade de cima (ou de baixo) da seção `to`. */
const dragGroup = (name, to, after, { drop = true } = {}) => t.ev(`(async () => {
  window.__dt = new DataTransfer();
  const src = ${ggrip(name)};
  const dst = ${sec(to)};
  const r = dst.getBoundingClientRect();
  const ev = (el, type) => { const e = new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: window.__dt, clientX: r.left + 40, clientY: ${after} ? r.bottom - 4 : r.top + 4 }); el.dispatchEvent(e); return e.defaultPrevented; };
  ev(src, 'dragstart');
  await new Promise((x) => setTimeout(x, 30));
  const ok = ev(dst, 'dragover');
  await new Promise((x) => setTimeout(x, 80));
  const o = document.querySelector('.conn').dataset;
  const seen = { ok, line: o.over === dst.dataset.section ? ({ after: 'depois', before: 'antes' })[o.overSide] ?? '' : '', hint: o.overText ?? '', dashed: !!o.over && !o.overSide };
  if (${drop}) { if (ok) ev(dst, 'drop'); ev(src, 'dragend'); await new Promise((x) => setTimeout(x, 500)); }
  return seen;
})()`);
const same = await dragGroup('Novo grupo', 'Novo grupo 3', false, { drop: false });
await t.ev(`${ggrip('Novo grupo')}.dispatchEvent(new DragEvent('dragend', { bubbles: true }))`);
t.check('soltar onde o grupo já está não é aceito', same.ok === false && same.line === '', same);
const toEnd = await dragGroup('Novo grupo', 'Novo grupo 2', true, { drop: false });
t.check('arrastando o título: uma linha mostra onde o grupo cai, e o aviso diz a posição', toEnd.ok && toEnd.line === 'depois' && toEnd.hint === 'Soltar na posição 4' && !toEnd.dashed, toEnd);
await t.shot('alca-ordem');
await t.ev(`(async () => { const d = ${sec('Novo grupo 2')}; const r = d.getBoundingClientRect(); d.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: window.__dt, clientX: r.left + 40, clientY: r.bottom - 4 })); ${ggrip('Novo grupo')}.dispatchEvent(new DragEvent('dragend', { bubbles: true })); })()`);
await sleep(500);
t.check('soltar muda a ordem, e dá para desfazer', (await groups()).join('|') === 'Novo grupo 3|🛒 Comercial|Novo grupo 2|Novo grupo' && /Grupo “Novo grupo” na posição 4\./.test((await t.text('[data-testid="home-undo"]')) ?? ''), [await groups(), await t.text('[data-testid="home-undo"]')]);
await t.ev(`document.querySelector('[data-testid="home-undo-btn"]').click()`);
await sleep(500);
t.check('Desfazer volta a ordem', (await groups()).join('|') === 'Novo grupo|Novo grupo 3|🛒 Comercial|Novo grupo 2', await groups());
await dragGroup('Novo grupo 2', 'Novo grupo', false);
await t.ev('location.reload()');
await ready();
t.check('a ordem continua depois de reabrir o app', (await groups()).join('|') === 'Novo grupo 2|Novo grupo|Novo grupo 3|🛒 Comercial' && (await t.ev(`[...document.querySelectorAll('.sec[data-group]')].map((s) => s.dataset.group).join('|')`)) === 'Novo grupo 2|Novo grupo|Novo grupo 3|🛒 Comercial', await groups());
await t.ev(`localStorage.removeItem('gitnexus.groupsTip')`);
await t.ev('location.reload()');
await ready();
await sleep(300);
t.check('quem já tem grupos não vê a dica de primeira vez', (await t.count('[data-testid="home-groups-tip"]')) === 0 && (await t.ev(`localStorage.getItem('gitnexus.groupsTip')`)) === '1');

// --- claro e inglês ---
await t.ev(`document.documentElement.dataset.theme = 'light'`);
await drag('loja', `${sec('Novo grupo 2')}.querySelector('li.repo[data-repo="api"]')`, { drop: false });
await t.shot('alca-claro');
await endDrag('loja');
await t.ev(`localStorage.setItem('gitnexus.locale', 'en')`);
await t.ev('location.reload()');
await t.until(`document.querySelectorAll('li.repo').length >= 4`, 20000);
await sleep(800);
const en2 = await drag('loja', `document.querySelector('[data-testid="home-new-zone"]')`, { drop: false });
t.check('inglês: a dica e os avisos', (await t.ev(`${grip('api')}.dataset.tooltip`)) === 'Drag to group' && en2.hint === 'New group' && en2.plus && en2.sr.includes('Drop to create a new group'), en2);
await t.shot('alca-ingles');
t.check('inglês: as alças do cartão e do título', (await t.ev(`${grip('api')}.getAttribute('aria-label')`)) === 'Move api. Space to pick up' && /^Move group .+\. Arrows change its position$/.test(await t.ev(`document.querySelector('[data-testid="home-group-grip"]').getAttribute('aria-label')`)));
await t.check('inglês: o lápis e o botão de emoji', (await t.ev(`document.querySelector('[data-testid="home-group-rename"]').getAttribute('aria-label')`)).startsWith('Rename group') && (await t.ev(`(() => { document.querySelector('[data-testid="home-group-rename"]').click(); return new Promise((r) => setTimeout(() => r(document.querySelector('[data-testid="home-group-emoji"]')?.getAttribute('aria-label')), 300)); })()`)) === 'Add an emoji');
await t.key('Escape');
await endDrag('loja');
await t.ev(`localStorage.setItem('gitnexus.locale', 'pt-BR'); document.documentElement.dataset.theme = 'dark'`);

// --- o nome com emoji na pesquisa em vários repositórios ---
await t.ev('location.reload()');
await ready();
await t.ev(`${card('api')}.querySelector('.repo__btns button').click()`);
await t.until(`document.querySelector('.rv__btns')`, 20000);
await t.key('f', 2);
await t.until(`document.querySelector('[data-testid="sw-repos-toggle"]')`, 8000);
await t.ev(`document.querySelector('[data-testid="sw-repos-toggle"]').click()`);
await t.until(`document.querySelector('[data-testid="sr-group"]')`, 8000);
const inSearch = await t.ev(`[...document.querySelectorAll('[data-testid="sr-group"]')].map((b) => b.textContent.trim())`);
t.check('na pesquisa em vários repositórios o grupo aparece com o emoji', inSearch.some((x) => x.startsWith('🛒 Comercial')), inSearch);
await t.ev(`localStorage.removeItem('gitnexus.home')`);

const appErrors = t.errors().filter((e) => !/favicon|Failed to fetch|ERR_CONNECTION|Failed to load resource/.test(String(e)));
t.check('sem erros na página', appErrors.length === 0, appErrors);
t.close();
