// Exportar e importar grupos (#307) com git de verdade: o arquivo sem caminho absoluto nem senha, a instalação limpa (catálogo vazio), o casamento pelo remoto e
// pelo caminho, a escolha à mão, o arquivo errado e o que fica gravado.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { connect, git, lit, mkRepo, sleep, tmpRoot } from '../lib.mjs';

const OUT = process.argv[2];
const report = {};
process.on('exit', () => console.log(JSON.stringify(report, null, 2)));
const t = await connect(OUT, report);
await t.ev(`localStorage.setItem('gitnexus.locale', 'pt-BR'); localStorage.setItem('gitnexus.autoFetch', '0'); localStorage.setItem('gitnexus.home', '{"view":"groups","sort":"name"}')`);
const root = tmpRoot('gn-grupos-arq-');
const mk = (dir, name, remote) => {
  mkdirSync(join(root, dir), { recursive: true });
  const p = mkRepo(join(root, dir), name, { files: { 'a.txt': 'a\n' }, branch: 'main' });
  if (remote) git(p, 'remote', 'add', 'origin', remote);
  return p;
};
const q = (id) => `[data-testid="${id}"]`;
const click = async (id, wait = 300) => {
  await t.ev(`document.querySelector(${lit(q(id))}).click()`);
  await sleep(wait);
};
const menu = async (item) => {
  await click('home-actions-more');
  await t.until(`document.querySelector('.ctx__item')`, 5000);
  await t.ev(`[...document.querySelectorAll('.ctx__item')].find((i) => i.textContent.trim() === ${lit(item)}).click()`);
  await t.until(`document.querySelector(${lit(q('groups-transfer'))})`, 5000);
};
const type = (id, v) => t.ev(`(() => { const e = document.querySelector(${lit(q(id))}); e.value = ${lit(v)}; e.dispatchEvent(new Event('input', { bubbles: true })); })()`);
const setFile = async (path) => {
  const doc = (await t.send('DOM.getDocument', {})).result.root.nodeId;
  const node = (await t.send('DOM.querySelector', { nodeId: doc, selector: q('groups-import-file') })).result.nodeId;
  await t.send('DOM.setFileInputFiles', { nodeId: node, files: [path] });
  await sleep(300);
};
const idle = () => t.until(`!/Procurando os repositórios/.test(document.querySelector(${lit(q('groups-transfer'))}).textContent)`, 20000);
const rows = () => t.ev(`[...document.querySelectorAll('.rt__list li')].map((l) => [l.dataset.repo, l.querySelector('.cbx__value').textContent.trim(), l.querySelector('.rt__how').textContent.trim()].join('|'))`);
const wipe = async () => {
  for (const r of await t.ev('window.gitNexus.getKnownRepositories()')) await t.ev(`window.gitNexus.removeRepository(${lit(r.id)})`);
  for (const g of (await t.ev('window.gitNexus.getRepoGroups()')).groups) await t.ev(`window.gitNexus.changeRepoGroups({ type: 'delete', id: ${lit(g.id)} })`);
};

// --- o computador de origem ---
await wipe();
for (const p of [mk('origem/back', 'api', 'https://fulano:segredo@exemplo.com/time/api.git'), mk('origem', 'web'), mk('origem', 'notas')]) await t.ev(`window.gitNexus.addRepositoryPath(${lit(p)})`);
const ids = Object.fromEntries((await t.ev('window.gitNexus.getKnownRepositories()')).map((r) => [r.name, r.id]));
const change = (a) => t.ev(`window.gitNexus.changeRepoGroups(JSON.parse(${lit(JSON.stringify(a))}))`);
await change({ type: 'create', name: 'Produto', repoIds: [ids.api, ids.web] });
await change({ type: 'create', name: 'Textos', repoIds: [ids.notas] });
await change({ type: 'favorite', repoId: ids.web, on: true });
await t.ev('location.reload()');
await t.until(`document.querySelector('[data-group="Produto"]')`, 20000);

// --- exportar ---
await t.ev(`(() => { window.__exp = null; window.__name = ''; HTMLAnchorElement.prototype.click = function () { window.__name = this.download; }; const o = URL.createObjectURL.bind(URL); URL.createObjectURL = (b) => { b.text().then((x) => (window.__exp = x)); return o(b); }; })()`);
await menu('Exportar grupos…');
await t.until(`document.querySelector(${lit(q('groups-export-sum'))})`, 15000);
t.check('exportar mostra o que vai: 2 grupos e 3 repositórios', /2 grupos · 3 repositórios/.test(await t.text(q('groups-export-sum'))), await t.text(q('groups-export-sum')));
t.check('sugere a pasta em comum', /origem$/.test(await t.ev(`document.querySelector(${lit(q('groups-root'))}).value`)));
t.check('o foco começa na pasta raiz', (await t.ev(`document.activeElement.id`)) === 'rt-root', await t.ev(`document.activeElement.outerHTML.slice(0, 120)`));
await type('groups-root', join(root, 'origem', 'back'));
await click('groups-root-go');
await idle();
t.check('com outra raiz, diz quem terá de ser escolhido à mão', /web/.test((await t.text(q('groups-export-lost'))) ?? '') && /notas/.test((await t.text(q('groups-export-lost'))) ?? ''), await t.text(q('groups-export-lost')));
await type('groups-root', '');
await click('groups-root-go');
await idle();
t.check('sem raiz digitada, volta à sugerida', (await t.count(q('groups-export-lost'))) === 0);
await t.ev(`document.querySelector(${lit(q('groups-root'))}).style.visibility = 'hidden'`);
await t.shot('grupos-exportar');
await click('groups-export-go', 600);
const raw = await t.ev('window.__exp');
const file = JSON.parse(raw ?? '{}');
t.check('baixa um arquivo com nome claro e fecha o diálogo', (await t.ev('window.__name')) === 'gitnexus-grupos.json' && (await t.count(q('groups-transfer'))) === 0);
t.check('o arquivo tem os grupos, sem senha nem caminho absoluto', file.kind === 'repo-groups' && file.groups.map((g) => g.name).join() === 'Produto,Textos' && !/segredo|fulano|gn-grupos-arq/.test(raw), raw);

// --- instalação limpa: catálogo vazio ---
const good = join(root, 'grupos.json');
writeFileSync(good, raw);
const bad = join(root, 'ruim.json');
writeFileSync(bad, '{"app":"outro"}');
await wipe();
mk('destino/clones', 'api-local', 'git@exemplo.com:time/api.git');
mk('destino', 'web');
mk('destino', 'anotacoes');
await t.ev(`localStorage.removeItem('gitnexus.home')`);
await t.ev('location.reload()');
await t.until(`document.querySelector(${lit(q('home-start-groups'))})`, 20000);
t.check('com o catálogo vazio a tela inicial oferece importar', true);
await click('home-start-groups');
await t.until(`document.querySelector(${lit(q('groups-import-pick'))})`, 5000);
t.check('nada para importar antes de escolher o arquivo', await t.ev(`document.querySelector(${lit(q('groups-import-go'))}).disabled`));
await setFile(bad);
await t.until(`document.querySelector(${lit(q('groups-transfer-error'))})`, 8000);
t.check('arquivo errado: diz o que é e não deixa importar', /não é uma exportação de grupos/.test(await t.text(q('groups-transfer-error'))) && (await t.ev(`document.querySelector(${lit(q('groups-import-go'))}).disabled`)), await t.text(q('groups-transfer-error')));
await setFile(good);
await t.until(`document.querySelector('.rt__list li')`, 10000);
t.check('sem catálogo nada casa', /0 de 3/.test(await t.text(q('groups-import-sum'))), await t.text(q('groups-import-sum')));
await type('groups-root', join(root, 'destino'));
await click('groups-root-go');
await t.until(`/2 de 3/.test(document.querySelector(${lit(q('groups-import-sum'))}).textContent)`, 20000);
t.check('procurando na pasta: um casa pelo remoto (com outro nome), outro pelo caminho, e um fica para a pessoa', [...(await rows())].sort().join(' ; ') === 'api|api-local|pelo remoto ; notas|Deixar de fora| ; web|web|pelo caminho', await rows());
t.check('avisa quantos entram no catálogo', /2 entram no catálogo/.test(await t.text(q('groups-import-sum'))), await t.text(q('groups-import-sum')));
// escolher à mão
await t.ev(`document.querySelector('.rt__list li[data-repo="notas"] .cbx__btn').click()`);
await t.until(`document.querySelector('.cbx__list')`, 5000);
await t.ev(`[...document.querySelectorAll('.cbx__opt')].find((o) => /^anotacoes/.test(o.textContent.trim())).dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }))`);
await sleep(300);
t.check('a escolha à mão conta', /3 de 3/.test(await t.text(q('groups-import-sum'))) && (await rows()).includes('notas|anotacoes|escolhido'), await rows());
await click('groups-root-go');
await idle();
t.check('procurar de novo não desfaz a escolha', (await rows()).includes('notas|anotacoes|escolhido'), await rows());
t.check('a lista de cada repositório tem nome para leitores de tela', (await t.ev(`document.querySelector('.rt__list li[data-repo="notas"] .cbx__btn').getAttribute('aria-label')`)) === 'Repositório daqui para notas');
t.check('até aqui nada foi gravado', (await t.ev('window.gitNexus.getKnownRepositories()')).length === 0 && (await t.ev('window.gitNexus.getRepoGroups()')).groups.length === 0);
await t.ev(`document.querySelector(${lit(q('groups-root'))}).style.visibility = 'hidden'`);
await t.shot('grupos-importar');
await click('groups-import-go');
await t.until(`document.querySelector('[data-group="Produto"] li.repo')`, 20000);
const secs = () => t.ev(`[...document.querySelectorAll('.sec')].map((s) => s.getAttribute('aria-label') + ':' + [...s.querySelectorAll('li.repo')].map((r) => r.dataset.repo).sort().join()).join(' ; ')`);
t.check('a tela inicial abre em Grupos, com a mesma organização', (await secs()) === 'Favoritos:web ; Produto:api-local,web ; Textos:anotacoes', await secs());
t.check('o app diz quantos vieram', /Grupos importados, com 3 repositórios/.test((await t.text('.msg')) ?? ''), await t.text('.msg'));

// --- importar de novo, agora pelo menu e só com o catálogo ---
await menu('Importar grupos…');
await setFile(good);
await t.until(`document.querySelector('.rt__list li')`, 10000);
t.check('com o catálogo, o remoto já casa sem indicar a pasta', (await rows()).includes('api|api-local|pelo remoto'), await rows());
await click(`groups-import-go`);
await t.until(`!document.querySelector(${lit(q('groups-transfer'))})`, 10000);
t.check('importar de novo não repete nada', (await secs()) === 'Favoritos:web ; Produto:api-local,web ; Textos:anotacoes', await secs());

// --- tema claro, em inglês, janela estreita ---
await t.ev(`localStorage.setItem('gitnexus.locale', 'en'); localStorage.setItem('gitnexus.theme', 'light')`);
await t.ev('location.reload()');
await t.until(`document.querySelector(${lit(q('home-actions-more'))})`, 20000);
await menu('Import groups…');
await setFile(good);
await t.until(`document.querySelector('.rt__list li')`, 10000);
t.check('em inglês', /2 of 3|1 of 3/.test(await t.text(q('groups-import-sum'))), await t.text(q('groups-import-sum')));
await t.ev(`document.querySelector(${lit(q('groups-root'))}).style.visibility = 'hidden'`);
await t.shot('grupos-importar-claro-en');
await t.key('Escape');
await sleep(300);
t.check('Esc fecha sem gravar', (await t.count(q('groups-transfer'))) === 0);
await wipe();
await t.ev(`localStorage.setItem('gitnexus.locale', 'pt-BR'); localStorage.removeItem('gitnexus.theme'); localStorage.removeItem('gitnexus.home')`);

const appErrors = t.errors().filter((e) => !/favicon|Failed to fetch|ERR_CONNECTION|Failed to load resource/.test(String(e)));
t.check('sem erros no console', appErrors.length === 0, appErrors);
t.close();
