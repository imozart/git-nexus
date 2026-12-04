// Limpar branches de vários repositórios (#309), com Git de verdade: três repositórios num grupo, cada um com o seu remoto "bare". O menu do grupo abre a
// janela; a prévia tem uma seção por repositório e o resumo no topo; nada vem marcado; "selecionar tudo seguro" e por repositório; o filtro por começo
// do nome; confirmar digitando o total de remotas; o resultado e o relatório único; desfazer a limpeza inteira; as entradas nas ações em lote e na paleta.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { connect, git, lit, mkRepo, sleep, tmpRoot } from '../lib.mjs';

const OUT = process.argv[2];
const report = {};
process.on('exit', () => console.log(JSON.stringify(report, null, 2)));
const t = await connect(OUT, report);
await t.ev(`localStorage.setItem('gitnexus.locale', 'pt-BR'); localStorage.setItem('gitnexus.autoFetch', '0'); localStorage.setItem('gitnexus.home', JSON.stringify({ view: 'groups', sort: 'name', density: 'compact' }))`);

const root = tmpRoot('gn-limpezalote-');
const NAMES = ['api', 'docs', 'loja'];
const bareOf = (n) => join(root, `${n}.git`);
for (const n of NAMES) {
  git(root, 'init', '-q', '--bare', '-b', 'main', bareOf(n));
  const repo = mkRepo(root, n, { files: { 'a.txt': 'a\n' }, branch: 'main' });
  git(repo, 'remote', 'add', 'origin', bareOf(n));
  git(repo, 'push', '-q', '-u', 'origin', 'main');
  git(repo, 'remote', 'set-head', 'origin', 'main');
  for (const b of ['feat/pronta', 'fix/antiga']) {
    git(repo, 'switch', '-q', '-c', b, 'main');
    writeFileSync(join(repo, `${b.replace(/\//g, '-')}.txt`), `${b}\n`);
    git(repo, 'add', '.');
    git(repo, 'commit', '-qm', `${b}: pronto`);
    git(repo, 'switch', '-q', 'main');
    git(repo, 'merge', '-q', '--no-ff', '-m', `merge ${b}`, b);
  }
  git(repo, 'switch', '-q', '-c', 'feat/aberta', 'main');
  writeFileSync(join(repo, 'aberta.txt'), 'x\n');
  git(repo, 'add', '.');
  git(repo, 'commit', '-qm', 'aberta');
  git(repo, 'switch', '-q', 'main');
  git(repo, 'push', '-q', 'origin', 'main', 'feat/pronta', 'fix/antiga', 'feat/aberta');
  await t.ev(`window.gitNexus.addRepositoryPath(${lit(repo)})`);
}
// em "docs" o time protege fix/*
writeFileSync(join(root, 'docs', '.gitnexus.json'), JSON.stringify({ branches: { protected: ['fix/*'] } }));
const known = await t.ev('window.gitNexus.getKnownRepositories()');
const ids = Object.fromEntries(known.map((r) => [r.name, r.id]));
// o caminho como o app guardou (no Windows a pasta temporária pode vir com o nome curto, e o histórico é guardado pelo caminho do catálogo)
const paths = Object.fromEntries(known.map((r) => [r.name, r.path]));
await t.ev(`window.gitNexus.changeRepoGroups(JSON.parse(${lit(JSON.stringify({ type: 'create', name: 'Backend', repoIds: NAMES.map((n) => ids[n]) }))}))`);
await t.ev('location.reload()');
await t.until(`document.querySelector('[data-group="Backend"] li.repo')`, 20000);
await t.until(`[...document.querySelectorAll('li.repo')].every((r) => !/carregando/i.test(r.textContent))`, 30000);

const q = (id) => `document.querySelector('[data-testid="${id}"]')`;
const click = async (id, wait = 300) => {
  await t.ev(`${q(id)}.click()`);
  await sleep(wait);
};
const localSha = (n, b) => {
  try {
    return git(join(root, n), 'rev-parse', '-q', '--verify', `refs/heads/${b}`).trim();
  } catch {
    return '';
  }
};
const serverSha = (n, b) => {
  try {
    return git(root, `--git-dir=${bareOf(n)}`, 'rev-parse', '-q', '--verify', `refs/heads/${b}`).trim();
  } catch {
    return '';
  }
};
const before = Object.fromEntries(NAMES.flatMap((n) => ['feat/pronta', 'fix/antiga'].flatMap((b) => [[`${n}:local:${b}`, localSha(n, b)], [`${n}:remote:${b}`, serverSha(n, b)]])));
const status = () => t.text('[data-testid="gc-status"]');
const rowsIn = (n) => t.ev(`[...document.querySelectorAll('[data-testid="gc"] section[data-repo="${n}"] tbody tr')].map((r) => r.dataset.branch + (r.querySelector('input').checked ? ':x' : '') + (r.querySelector('input').disabled ? ':-' : ''))`);
const preview = async () => {
  await click('gc-preview', 200);
  await t.until(`${q('gc-summary')}`, 30000);
  await sleep(400);
};

// --- o menu do grupo abre a janela ---
await t.ev(`document.querySelector('[data-group="Backend"] [data-testid="home-group-more"]').click()`);
await t.until(`document.querySelector('.ctx__item')`, 5000);
const items = await t.ev(`[...document.querySelectorAll('.ctx__item')].map((i) => i.textContent.trim())`);
t.check('o menu do grupo tem "Limpar branches mergeadas…"', items.includes('Limpar branches mergeadas…'), items);
await t.ev(`[...document.querySelectorAll('.ctx__item')].find((i) => i.textContent.trim() === 'Limpar branches mergeadas…').click()`);
await t.until(q('gc'), 5000);
t.check('a janela diz o grupo, e nada é procurado antes de pedir', /Limpar branches: Backend/.test((await t.text('[data-testid="gc"] h3')) ?? '') && !(await t.ev(q('gc-summary'))));

// --- a prévia: uma seção por repositório, o resumo e nada marcado ---
await t.ev(`[...document.querySelectorAll('[data-testid="gc-scope"] .gn-seg__opt')].find((o) => o.textContent.trim() === 'As duas').click()`);
await sleep(200);
await preview();
t.check('a prévia não apaga nada', NAMES.every((n) => localSha(n, 'feat/pronta') && serverSha(n, 'feat/pronta')));
const sum = await t.text('[data-testid="gc-summary"]');
t.check('o resumo no topo: repositórios, locais, remotas e alertas', sum === 'Repositórios: 3 · locais que dá para apagar: 5 · remotas: 5 · com alerta: 0', sum);
t.check('uma seção por repositório', JSON.stringify(await t.ev(`[...document.querySelectorAll('[data-testid="gc"] section')].map((s) => s.dataset.repo)`)) === JSON.stringify(NAMES));
const apiHead = await t.text('[data-testid="gc"] section[data-repo="api"] .gc__head');
t.check('cada seção diz a base e quantas dá para apagar (a atual e a base não contam)', /base origin\/main: 4 candidatas/.test(apiHead ?? ''), apiHead);
const docs = await rowsIn('docs');
t.check('cada repositório usa as suas protegidas: em "docs", fix/antiga não pode ser marcada', docs.includes('fix/antiga:-') && docs.includes('origin/fix/antiga:-') && docs.includes('feat/pronta'), docs);
t.check('nada vem marcado', (await status()) === 'Marcadas: locais 0 · remotas 0 · repositórios 0', await status());
await t.ev(`(() => { const i = ${q('gc-prefix')}; i.value = 'fix/'; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
await sleep(250);
t.check('o filtro "começa com" vale para todos os repositórios', (await rowsIn('api')).every((r) => r.startsWith('fix/') || r.startsWith('origin/fix/')), await rowsIn('api'));
await t.ev(`(() => { const i = ${q('gc-prefix')}; i.value = ''; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
await sleep(250);
await t.ev(`document.querySelector('[data-testid="gc"] section[data-repo="loja"] [data-testid="gc-safe-in"]').click()`);
await sleep(200);
t.check('"Selecionar as seguras" de um repositório marca só nele', (await status()) === 'Marcadas: locais 2 · remotas 2 · repositórios 1', await status());
await click('gc-safe');
t.check('"Selecionar tudo seguro" marca as seguras de todos', (await status()) === 'Marcadas: locais 5 · remotas 5 · repositórios 3', await status());
await t.ev(`document.documentElement.dataset.theme = 'dark'`);
await t.shot('limpeza-lote-previa');

// --- confirmar: o total de remotas digitado ---
await click('gc-delete');
const conf = await t.text('[data-testid="gc-confirm"]');
t.check('confirmar: o resumo e os repositórios afetados', /Apagar estas branches\? Locais: 5\. Remotas: 5\. Repositórios: 3\./.test(conf ?? '') && /Em: api, docs, loja/.test(conf ?? ''), conf);
const off0 = await t.ev(`${q('gc-go')}.disabled`);
await t.ev(`(() => { const i = ${q('gc-typed')}; i.value = '10'; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
await sleep(150);
const off10 = await t.ev(`${q('gc-go')}.disabled`);
await t.ev(`(() => { const i = ${q('gc-typed')}; i.value = '5'; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
await sleep(150);
t.check('o botão só liga com o total de remotas digitado (5, não 10)', off0 && off10 && !(await t.ev(`${q('gc-go')}.disabled`)));
await t.shot('limpeza-lote-confirmar');
await click('gc-go', 300);
await t.until(q('gc-report'), 60000);
await sleep(500);
const done = { status: await status(), states: await t.ev(`[...document.querySelectorAll('[data-testid="gc-repo-state"]')].map((b) => b.textContent.trim())`) };
t.check('apaga em todos e diz o resultado de cada repositório', done.status === 'Apagada: 10' && done.states.join() === 'pronto,pronto,pronto', done);
t.check('as branches somem aqui e no servidor; a protegida de "docs" fica', !localSha('api', 'feat/pronta') && !serverSha('loja', 'fix/antiga') && !!localSha('docs', 'fix/antiga') && !!serverSha('docs', 'fix/antiga'));
const reportPath = /Relatório de restauração: (.+)$/.exec((await t.text('[data-testid="gc-report"]')) ?? '')?.[1]?.trim() ?? '';
t.check('um relatório único, com uma seção por repositório', existsSync(reportPath) && ['## api', '## docs', '## loja'].every((h) => readFileSync(reportPath, 'utf8').includes(h)), reportPath);
await t.shot('limpeza-lote-feito');

// --- desfazer a limpeza inteira: as locais e, à parte, as remotas ---
await click('gc-undo');
await t.until(`document.querySelector('[role="alertdialog"]')`, 5000);
const askLocal = await t.text('[role="alertdialog"]');
await t.ev(`document.querySelector('[role="alertdialog"] button:not([data-cancel])').click()`);
await t.until(`/voltaram/.test(${q('gc-notice')}?.textContent ?? '')`, 20000);
t.check('desfazer recria as locais de todos, no mesmo commit', /Recriar as branches locais de todos os repositórios\?/.test(askLocal ?? '') && NAMES.every((n) => ['feat/pronta', ...(n === 'docs' ? [] : ['fix/antiga'])].every((b) => localSha(n, b) === before[`${n}:local:${b}`])), askLocal);
await t.until(`document.querySelector('[role="alertdialog"]')`, 5000);
const askRemote = await t.text('[role="alertdialog"]');
await t.ev(`document.querySelector('[role="alertdialog"] button:not([data-cancel])').click()`);
for (let i = 0; i < 80 && !NAMES.every((n) => serverSha(n, 'feat/pronta')); i++) await sleep(250);
t.check('depois pergunta à parte pelas remotas, e elas voltam ao servidor no mesmo commit', /Republicar as branches remotas de todos os repositórios\?/.test(askRemote ?? '') && NAMES.every((n) => serverSha(n, 'feat/pronta') === before[`${n}:remote:feat/pronta`]), askRemote);
await sleep(400);
t.check('cada repositório ganhou a sua linha no histórico de operações', (await Promise.all(NAMES.map((n) => t.ev(`window.gitNexus.listBranchCleanups(${lit(paths[n])}).then((l) => l.length)`)))).every((x) => x === 1));
await click('gc-close');

// --- as outras entradas: ações em lote e paleta ---
await t.ev(`document.querySelector('[data-testid="home-batch"]').click()`);
await t.until(q('batch-cleanup'), 5000);
await click('batch-cleanup', 400);
t.check('as ações em lote têm "Limpar branches mergeadas…", que abre a mesma janela', !!(await t.ev(q('gc'))) && /Limpar branches: Seleção/.test((await t.text('[data-testid="gc"] h3')) ?? ''));
await click('gc-close');
await t.key('k', 2);
await t.until(`document.querySelector('.cp__input')`, 5000);
await t.ev(`(() => { const i = document.querySelector('.cp__input'); i.value = 'limpar branches mergeadas dos'; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
await sleep(350);
await t.key('Enter');
await t.until(q('gc'), 5000);
t.check('a paleta também abre a janela, com os repositórios da lista', /3 repositórios|Seleção/.test((await t.text('[data-testid="gc"]')) ?? '') && !!(await t.ev(q('gc'))));

// --- tema claro e inglês ---
await t.ev(`document.documentElement.dataset.theme = 'light'`);
await preview();
await t.shot('limpeza-lote-claro');
await click('gc-close');
await t.ev(`document.documentElement.dataset.theme = 'dark'; localStorage.setItem('gitnexus.locale', 'en')`);
await t.ev('location.reload()');
await t.until(`document.querySelector('[data-group="Backend"] [data-testid="home-group-more"]')`, 20000);
await t.ev(`document.querySelector('[data-group="Backend"] [data-testid="home-group-more"]').click()`);
await t.until(`document.querySelector('.ctx__item')`, 5000);
await t.ev(`[...document.querySelectorAll('.ctx__item')].find((i) => i.textContent.trim() === 'Clean up merged branches…').click()`);
await t.until(q('gc'), 5000);
await preview();
t.check('inglês', /Clean up branches: Backend/.test((await t.text('[data-testid="gc"] h3')) ?? '') && /^Repositories: 3/.test((await t.text('[data-testid="gc-summary"]')) ?? ''), await t.text('[data-testid="gc-summary"]'));
await t.shot('limpeza-lote-ingles');
await t.ev(`localStorage.setItem('gitnexus.locale', 'pt-BR'); localStorage.removeItem('gitnexus.home')`);

const appErrors = t.errors().filter((e) => !/favicon|Failed to fetch|ERR_CONNECTION|Failed to load resource/.test(String(e)));
t.check('sem erros na página', appErrors.length === 0, appErrors);
t.close();
