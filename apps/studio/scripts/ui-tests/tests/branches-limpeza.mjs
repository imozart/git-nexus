// Limpar branches (#297), com Git de verdade e um remoto "bare": a prévia (nada é apagado), as protegidas, "selecionar tudo seguro", filtros, "sempre proteger",
// apagar locais, apagar remotas digitando o número, o alerta de commit que só existe aqui, o relatório, a entrada no seletor de branch, tema claro e inglês.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { connect, git, lit, mkRepo, sleep, tmpRoot } from '../lib.mjs';

const OUT = process.argv[2];
const report = {};
process.on('exit', () => console.log(JSON.stringify(report, null, 2)));
const t = await connect(OUT, report);
await t.ev(`localStorage.setItem('gitnexus.locale', 'pt-BR'); localStorage.setItem('gitnexus.autoFetch', '0'); localStorage.removeItem('gitnexus.home')`);

const root = tmpRoot('gn-limpeza-');
const bare = join(root, 'remoto.git');
git(root, 'init', '-q', '--bare', '-b', 'main', bare);
const repo = mkRepo(root, 'loja', { files: { 'a.txt': 'a\n' }, branch: 'main' });
git(repo, 'remote', 'add', 'origin', bare);
git(repo, 'push', '-q', '-u', 'origin', 'main');
git(repo, 'remote', 'set-head', 'origin', 'main');
const branch = (name, merge) => {
  git(repo, 'switch', '-q', '-c', name, 'main');
  writeFileSync(join(repo, `${name.replace(/\//g, '-')}.txt`), `${name}\n`);
  git(repo, 'add', '.');
  git(repo, 'commit', '-qm', `${name}: pronto`);
  git(repo, 'switch', '-q', 'main');
  if (merge === 'merge') git(repo, 'merge', '-q', '--no-ff', '-m', `merge ${name}`, name);
  if (merge === 'squash') {
    git(repo, 'merge', '-q', '--squash', name);
    git(repo, 'commit', '-qm', `${name} (squash)`);
  }
};
branch('feat/login', 'merge');
branch('feat/squash', 'squash');
branch('feat/local-so', 'merge');
branch('release/1.0', 'merge');
branch('cliente/acme', 'merge');
branch('feat/aberta');
branch('feat/sumiu');
git(repo, 'push', '-q', 'origin', 'main', 'feat/login', 'feat/squash', 'feat/aberta', 'cliente/acme');
git(repo, 'push', '-q', '-u', 'origin', 'feat/sumiu');
git(root, `--git-dir=${bare}`, 'branch', '-D', 'feat/sumiu'); // apagada no servidor: a local fica "gone" depois do fetch --prune
// a política do time protege as dos clientes
writeFileSync(join(repo, '.gitnexus.json'), JSON.stringify({ branches: { protected: ['cliente/*'] } }));

await t.ev(`window.gitNexus.addRepositoryPath(${lit(repo)})`);
await t.ev('location.reload()');
await t.until(`document.querySelector('li.repo')`, 20000);
const q = (id) => `document.querySelector('[data-testid="${id}"]')`;
const click = async (id, wait = 300) => {
  await t.ev(`${q(id)}.click()`);
  await sleep(wait);
};
const row = (name) => `document.querySelector('tr[data-branch="${name}"]')`;
const rows = () => t.ev(`[...document.querySelectorAll('[data-testid="cleanup-panel"] tbody tr')].map((r) => r.dataset.branch)`);
const cells = (name) => t.ev(`(() => { const r = ${row(name)}; return r && { why: r.cells[2].innerText.replace(/\\s+/g, ' ').trim(), checked: r.querySelector('input').checked, disabled: r.querySelector('input').disabled, label: r.querySelector('input').getAttribute('aria-label') }; })()`);
const status = () => t.text('[data-testid="cleanup-status"]');
const preview = async () => {
  await click('cleanup-preview', 200);
  await t.until(`${q('cleanup-status')}?.textContent.includes('Base:') || ${q('cleanup-status')}?.textContent.includes('Base: ')`, 30000);
  await sleep(300);
};
const pick = (name) => t.ev(`${row(name)}.querySelector('input').click()`);
const branches = () => git(repo, 'branch', '--format=%(refname:short)').split('\n').filter(Boolean).sort();
const onServer = () => git(root, `--git-dir=${bare}`, 'branch', '--format=%(refname:short)').split('\n').filter(Boolean).sort();

// os commits de antes, para conferir que o "Desfazer" traz cada branch de volta igual
const shaOf = (ref) => git(repo, 'rev-parse', ref).trim();
/** O commit da branch no servidor, ou vazio se ela não existe lá. */
const remoteShaOf = (name) => {
  try {
    return git(root, `--git-dir=${bare}`, 'rev-parse', '--verify', '-q', `refs/heads/${name}`).trim();
  } catch {
    return '';
  }
};
const before0 = { login: shaOf('feat/login'), squash: shaOf('feat/squash'), rlogin: remoteShaOf('feat/login'), rsquash: remoteShaOf('feat/squash') };

// --- a dica: depois de atualizar a branch (pull), o app oferece limpar as que já estão mergeadas ---
await t.ev(`localStorage.removeItem('gitnexus.tipsDismissed')`);
await t.ev(`document.querySelector('li.repo .repo__btns button').click()`);
await t.until(`document.querySelector('.rv__btns')`, 20000);
await t.until(`document.querySelector('.bp__btn')`, 10000);
await t.ev(`document.querySelector('.bp__btn').click()`);
// o botão fica desligado enquanto o seletor carrega as branches
await t.until(`[...document.querySelectorAll('.bp__item')].some((b) => b.textContent.includes('Atualizar a branch atual') && !b.disabled)`, 15000);
await t.ev(`[...document.querySelectorAll('.bp__item')].find((b) => b.textContent.includes('Atualizar a branch atual')).click()`);
await t.until(`document.querySelector('[data-testid="tip"]')`, 20000);
const tipText = await t.text('[data-testid="tip"]');
t.check('depois de atualizar a branch, a dica diz quantas branches já estão mergeadas (as seguras) e oferece limpar', /Este repositório tem 2 branches já mergeadas\. Quer limpar\?/.test(tipText ?? '') && /Limpar branches/.test(tipText ?? ''), tipText);
await t.shot('limpeza-dica');
await click('tip-action', 600);
t.check('o botão da dica abre o painel e fecha a dica', !!(await t.ev(q('cleanup-panel'))) && !(await t.ev(q('tip'))));

// --- abrir pela paleta ---
await t.key('k', 2);
await t.until(`document.querySelector('.cp__input')`, 5000);
await t.ev(`(() => { const i = document.querySelector('.cp__input'); i.value = 'limpar branches'; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
await sleep(350);
await t.key('Enter');
await t.until(q('cleanup-panel'), 10000);
await sleep(500);
t.check('a paleta abre o painel em Ferramentas, e ele não procura nada sozinho', !!(await t.ev(q('cleanup-panel'))) && (await t.count('[data-testid="cleanup-panel"] tbody tr')) === 0 && (await t.ev(`${q('cleanup-squashed')}.checked`)) === true);

// --- a prévia ---
const before = branches();
await preview();
t.check('a prévia não apaga nada', JSON.stringify(branches()) === JSON.stringify(before));
const r1 = await rows();
t.check('mostra as que dá para apagar, as protegidas e a atual (bloqueadas); a não mergeada fica escondida', ['feat/login', 'feat/squash', 'feat/local-so', 'release/1.0', 'cliente/acme', 'main'].every((n) => r1.includes(n)) && !r1.includes('feat/aberta'), r1);
const login = await cells('feat/login');
const squash = await cells('feat/squash');
t.check('cada uma diz o motivo em texto, e a caixa tem nome', login.why === 'Mergeada na base' && /^Equivalente: entrou por squash ou rebase/.test(squash.why) && login.label === 'Apagar feat/login', [login, squash]);
const blocked = await Promise.all(['release/1.0', 'cliente/acme', 'main'].map(cells));
t.check('protegidas (as de sempre e as do .gitnexus.json) e a atual não podem ser marcadas', blocked.every((c) => c.disabled) && blocked.map((c) => c.why).join('|') === 'Protegida|Protegida|É a branch atual', blocked);
await click('cleanup-all');
t.check('"mostrar também" traz a não mergeada, sem caixa para marcar', (await rows()).includes('feat/aberta') && (await cells('feat/aberta')).why === 'Não mergeada' && (await cells('feat/aberta')).disabled);
await click('cleanup-all');
await click('cleanup-safe');
t.check('"Selecionar tudo seguro" marca só as que podem ser apagadas', (await status()).includes('Marcadas: 3 branches locais') && (await cells('feat/login')).checked && !(await cells('release/1.0')).checked, await status());
await t.ev(`(() => { const i = ${q('cleanup-filter')}; i.value = 'squash'; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
await sleep(250);
// 7 escondidas: as outras 5 da lista e as 2 não mergeadas, que já ficavam de fora
t.check('filtrar pelo nome', JSON.stringify(await rows()) === '["feat/squash"]' && /7 escondidas pelos filtros/.test(await status()), [await rows(), await status()]);
await t.ev(`(() => { const i = ${q('cleanup-filter')}; i.value = ''; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
await sleep(250);
await t.ev(`${row('feat/local-so')}.querySelector('[data-testid="cleanup-protect-one"]').click()`);
await sleep(250);
t.check('"Sempre proteger" tira da seleção na hora e fica lembrado', (await cells('feat/local-so')).why === 'Protegida' && (await cells('feat/local-so')).disabled && (await status()).includes('Marcadas: 2 branches locais') && /feat\/local-so/.test((await t.text('[data-testid="cleanup-protect"]')) ?? ''), await status());
await t.ev(`document.documentElement.dataset.theme = 'dark'`);
await t.shot('limpeza-previa');

// --- apagar as locais ---
await click('cleanup-delete');
const conf = await t.text('[data-testid="cleanup-confirm"]');
t.check('confirmar: o resumo, o relatório antes, e sem remotas não pede número', /Apagar 2 branches locais\?/.test(conf ?? '') && /Antes de apagar, o app grava um relatório/.test(conf ?? '') && !(await t.ev(q('cleanup-typed'))), conf);
await click('cleanup-go', 200);
await t.until(`${q('cleanup-report')}`, 30000);
await sleep(400);
const done1 = { status: await status(), states: await t.ev(`[...document.querySelectorAll('[data-testid="cleanup-panel"] tbody tr')].map((r) => r.dataset.branch + ':' + r.cells[2].innerText.split('\\n')[0].trim())`) };
t.check('apaga e diz o resultado de cada uma', done1.status === 'Apagada: 2' && done1.states.join() === 'feat/login:Apagada,feat/squash:Apagada' && !branches().includes('feat/login') && !branches().includes('feat/squash'), done1);
const reportPath = /Relatório de restauração: (.+)$/.exec((await t.text('[data-testid="cleanup-report"]')) ?? '')?.[1]?.trim() ?? '';
t.check('o relatório fica na pasta de dados, com o comando que traz cada uma de volta', existsSync(reportPath) && /git branch feat\/login [0-9a-f]{40}/.test(readFileSync(reportPath, 'utf8')), reportPath);
await t.shot('limpeza-feito');

// --- as duas: remotas pedem o número digitado; a local cujo remoto sumiu vem com alerta ---
await t.ev(`[...document.querySelectorAll('[data-testid="cleanup-scope"] .gn-seg__opt')].find((o) => o.textContent.trim() === 'As duas').click()`);
await sleep(200);
await click('cleanup-prune');
await preview();
const sumiu = await cells('feat/sumiu');
t.check('com "atualizar o remoto antes", a local cujo remoto foi apagado aparece, com o alerta do commit que só existe aqui', sumiu?.why.startsWith('A branch do remoto foi apagada') && /1 commit só existe aqui/.test(sumiu.why) && !sumiu.disabled, sumiu);
await click('cleanup-safe');
t.check('o alerta deixa a branch fora do "seguro"', !(await cells('feat/sumiu')).checked && (await cells('origin/feat/login')).checked);
await pick('feat/sumiu');
await sleep(150);
await click('cleanup-delete');
const conf2 = await t.text('[data-testid="cleanup-confirm"]');
t.check('confirmar remotas: o resumo e o alerta', /Apagar 1 branch local e 2 branches remotas em origin\?/.test(conf2 ?? '') && /Atenção: 1 delas tem commits que só existem no seu computador/.test(conf2 ?? ''), conf2);
const go = () => t.ev(`${q('cleanup-go')}.disabled`);
const type = async (v) => {
  await t.ev(`(() => { const i = ${q('cleanup-typed')}; i.value = ${lit(v)}; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await sleep(150);
};
const off0 = await go();
await type('3');
const off3 = await go();
await type('2');
t.check('o botão só liga depois de digitar o número de remotas', off0 && off3 && !(await go()));
await t.shot('limpeza-confirmar');
await click('cleanup-go', 200);
await t.until(`${q('cleanup-report')}`, 30000);
await sleep(400);
const done2 = await t.ev(`[...document.querySelectorAll('[data-testid="cleanup-panel"] tbody tr')].map((r) => r.dataset.branch + ':' + r.cells[2].innerText.split('\\n')[0].trim())`);
t.check('as remotas somem do servidor; a local não mergeada é recusada pelo Git, e o motivo aparece', JSON.stringify(done2.map((d) => d.replace(/\s+/g, ' '))) === JSON.stringify(['feat/sumiu:Recusada o Git recusou: ela tem commits que não estão em outra branch', 'origin/feat/login:Apagada', 'origin/feat/squash:Apagada']), done2);
t.check('no servidor ficaram as que não foram escolhidas', JSON.stringify(onServer()) === JSON.stringify(['cliente/acme', 'feat/aberta', 'main']) && branches().includes('feat/sumiu'), [onServer(), branches()]);

// --- desfazer pelo histórico de operações: primeiro as locais, depois (à parte) as remotas ---
await t.ev(`document.querySelector('[role="tab"][data-tool="ops"]').click()`);
await t.until(q('ops-cleanups'), 10000);
await sleep(400);
const entries = await t.ev(`[...document.querySelectorAll('[data-testid="ops-cleanup"]')].map((e) => e.querySelector('.op__text').textContent.trim())`);
t.check('o histórico mostra as duas limpezas, a mais nova primeiro', JSON.stringify(entries) === JSON.stringify(['Limpeza de branches: 2 branches remotas em origin', 'Limpeza de branches: 2 branches locais']), entries);
const confirmDlg = async () => {
  await t.until(`document.querySelector('[role="alertdialog"]')`, 5000);
  const txt = await t.text('[role="alertdialog"]');
  await t.ev(`document.querySelector('[role="alertdialog"] button:not([data-cancel])').click()`);
  await sleep(900);
  return txt;
};
await t.ev(`document.querySelectorAll('[data-testid="ops-cleanup"]')[1].querySelector('[data-testid="ops-cleanup-undo"]').click()`);
const askLocal = await confirmDlg();
await t.until(`/voltaram/.test(document.querySelector('.ops .ok')?.textContent ?? '')`, 20000);
t.check('desfazer a limpeza das locais: pergunta antes, com os nomes', /Recriar as branches locais\?/.test(askLocal ?? '') && /feat\/login, feat\/squash/.test(askLocal ?? ''), askLocal);
t.check('as locais voltam no mesmo commit', shaOf('feat/login') === before0.login && shaOf('feat/squash') === before0.squash && /2 branches voltaram/.test((await t.text('.ops .ok')) ?? ''), await t.text('.ops .ok'));
// o aviso sai antes de o painel recarregar a lista (e a barra lateral, #411, recarrega junto): espera a linha mudar
await t.until(`/Desfeita/.test(document.querySelectorAll('[data-testid="ops-cleanup"]')[1]?.innerText ?? '')`, 8000);
t.check('a linha fica como desfeita', /Desfeita/.test((await t.ev(`document.querySelectorAll('[data-testid="ops-cleanup"]')[1].innerText`)) ?? ''));
await t.ev(`document.querySelectorAll('[data-testid="ops-cleanup"]')[0].querySelector('[data-testid="ops-cleanup-undo"]').click()`);
await t.until(`document.querySelector('[role="alertdialog"]')`, 5000);
await t.shot('limpeza-desfazer');
const askRemote = await confirmDlg();
// enviar ao servidor demora: espera as duas voltarem (no máximo 20 s), em vez de um tempo fixo
for (let i = 0; i < 80 && !(remoteShaOf('feat/login') && remoteShaOf('feat/squash')); i++) await sleep(250);
t.check('as remotas são uma pergunta à parte, que avisa que todo mundo volta a vê-las', /Republicar as branches remotas\?/.test(askRemote ?? '') && /Todo mundo que usa o remoto volta a vê-las/.test(askRemote ?? ''), askRemote);
t.check('as remotas voltam ao servidor no mesmo commit', remoteShaOf('feat/login') === before0.rlogin && remoteShaOf('feat/squash') === before0.rsquash, { server: onServer(), ok: await t.text('.ops .ok'), err: await t.text('.ops .err') });

// --- tema claro, a entrada no seletor de branch e inglês ---
await t.ev(`document.querySelector('[role="tab"][data-tool="cleanup"]').click()`);
await t.until(q('cleanup-panel'), 5000);
await t.ev(`document.documentElement.dataset.theme = 'light'`);
await click('cleanup-preview');
await t.until(`${q('cleanup-status')}?.textContent.includes('Base:')`, 30000);
await sleep(400);
await t.shot('limpeza-claro');
await t.ev(`document.documentElement.dataset.theme = 'dark'`);
// o seletor de branch: a entrada nova abre o mesmo painel
await t.ev(`document.querySelector('.bp__btn').click()`);
await t.until(q('bp-cleanup'), 5000);
const entry = await t.ev(`({ txt: ${q('bp-cleanup')}.textContent.trim(), name: ${q('bp-cleanup')}.getAttribute('aria-label') })`);
t.check('o rodapé do seletor de branch tem "Limpar mergeadas…" (nome completo para o leitor de tela)', entry.txt === 'Limpar mergeadas…' && entry.name === 'Limpar branches mergeadas…', entry);
await click('bp-cleanup', 600);
t.check('e ela abre o mesmo painel', !!(await t.ev(q('cleanup-panel'))) && !(await t.ev(q('bp-cleanup'))));
// inglês: abre de novo pela paleta, com a palavra em inglês
await t.ev(`localStorage.setItem('gitnexus.locale', 'en')`);
await t.ev('location.reload()');
await t.until(`document.querySelector('.core')`, 20000);
await sleep(800);
// o comando só existe com um repositório aberto: se a aba não voltou sozinha, abre de novo
await t.until(`document.querySelector('.rv__btns') || document.querySelector('li.repo .repo__btns button')`, 20000);
await t.ev(`document.querySelector('.rv__btns') || document.querySelector('li.repo .repo__btns button').click()`);
await t.until(`document.querySelector('.rv__btns')`, 20000);
await sleep(400);
await t.key('k', 2);
await t.until(`document.querySelector('.cp__input')`, 5000);
await t.ev(`(() => { const i = document.querySelector('.cp__input'); i.value = 'clean up branches'; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
await sleep(350);
await t.key('Enter');
await t.until(q('cleanup-panel'), 10000);
await sleep(400);
const en = await t.ev(`${q('cleanup-panel')}.innerText`);
t.check('inglês', /Deletes the branches that are already in the base/.test(en) && /See the preview/.test(en), en.slice(0, 160));
await t.shot('limpeza-ingles');
await t.ev(`localStorage.setItem('gitnexus.locale', 'pt-BR')`);

const appErrors = t.errors().filter((e) => !/favicon|Failed to fetch|ERR_CONNECTION|Failed to load resource/.test(String(e)));
t.check('sem erros na página', appErrors.length === 0, appErrors);
t.close();
