// Resolvedor novo como padrão (issue #299), com git de verdade: sem preferência gravada a tela nova abre; o cartão junta as duas versões com uma linha em
// branco entre elas sem digitar nada; "Resolver com a tela antiga" troca só aquele arquivo, registra a volta (só neste computador) e pergunta o motivo
// uma vez; e as Configurações mostram a preferência invertida ("Usar a tela antiga", com a versão em que ela sai) e quantas vezes a pessoa voltou.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { connect, git, mkRepo, sleep, tmpRoot, lit } from '../lib.mjs';

const OUT = process.argv[2];
const report = {};
process.on('exit', () => console.log(JSON.stringify(report, null, 2)));
const t = await connect(OUT, report);
await t.ev(`localStorage.setItem('gitnexus.locale', 'pt-BR')`);
await t.ev(`localStorage.setItem('gitnexus.autoFetch', '0')`);
// ninguém escolheu nada: é o caso da migração que vira a tela nova
for (const k of ['newConflictResolver', 'oldResolverLog', 'oldResolverAsked', 'mergeView.sideBySide', 'mergeView.ignoreSpace', 'mergeView.invisibles']) await t.ev(`localStorage.removeItem('gitnexus.${k}')`);
await t.ev(`localStorage.setItem('gitnexus.mergeView.sideBySide', '0')`); // estes testes são da visão em cartões; a de três colunas (padrão desde a #414) tem o conflitos-tres-colunas.mjs

const FILE = 'rotas.js';
const BASE = ['export const rotas = [', "  '/inicio',", '];', ''].join('\n');
const MINE = ['export const rotas = [', "  '/inicio',", "  '/pedidos',", "  '/pedidos/:id',", '];', ''].join('\n');
const THEIRS = ['export const rotas = [', "  '/inicio',", "  '/clientes',", '];', ''].join('\n');
const EXPECTED = ['export const rotas = [', "  '/inicio',", "  '/pedidos',", "  '/pedidos/:id',", '', "  '/clientes',", '];', ''].join('\n');

const root = tmpRoot('gn-mp-');
const repo = mkRepo(root, 'promocao', { files: { [FILE]: BASE } });
const put = (c, m) => {
  writeFileSync(join(repo, FILE), c);
  git(repo, 'add', '.');
  git(repo, 'commit', '-qm', m);
};
git(repo, 'checkout', '-q', '-b', 'feat/pedidos');
put(MINE, 'feat: rotas de pedidos');
git(repo, 'checkout', '-q', 'main');
put(THEIRS, 'feat: rota de clientes');
git(repo, 'checkout', '-q', 'feat/pedidos');
try {
  git(repo, 'merge', 'main');
} catch {
  /* conflito: é o esperado */
}

await t.ev(`window.gitNexus.addRepositoryPath(${lit(repo)})`);
await t.ev('location.reload()');
await t.until(`document.querySelectorAll('li.repo').length >= 1`, 20000);
await t.until(`[...document.querySelectorAll('li.repo')].every((r) => !/carregando/i.test(r.textContent))`, 30000);
await t.ev(`document.querySelector('li.repo .repo__btns button').click()`);
await t.until(`document.querySelector('[data-testid="op-banner"]')`, 20000);
await t.ev(`[...document.querySelectorAll('[data-testid="repo-view-tab"]')].find((b) => /Conflitos/.test(b.textContent))?.click()`);

// --- a tela nova é a padrão -------------------------------------------------------------------------------------------------------------------------------
const opened = await t.until(`document.querySelector('[data-testid="merge-resolver"]')`, 15000).then(() => true, () => false);
t.check('sem preferência gravada, a tela de conflitos abre na tela nova', opened);
t.check('a tela antiga não aparece', (await t.ev(`!document.querySelector('.mcr')`)) === true);
t.check('o arquivo tem o botão "Resolver com a tela antiga"', /Resolver com a tela antiga/.test((await t.ev(`document.querySelector('[data-testid="mv-use-legacy"]')?.textContent ?? ''`)) ?? ''));
await t.until(`document.querySelectorAll('[data-testid="mr-card"]').length === 1`, 15000);
await sleep(400);

const q = (js) => t.ev(`(() => { ${js} })()`);
const card = `document.querySelector('[data-testid="mr-card"]')`;
const inCard = (tid) => `${card}.querySelector('[data-testid="${tid}"]')`;
const state = () => q(`return ${card}.dataset.state`);
const summary = () => q(`return ${inCard('mr-summary')}?.textContent ?? ''`);

// --- linha em branco entre as duas versões ---------------------------------------------------------------------------------------------------------------
t.check('antes de decidir, o cartão não oferece as linhas em branco', (await q(`return !${inCard('mr-blank')}`)) === true);
await q(`${inCard('mr-use-both')}.click()`);
await sleep(300);
const groupText = await q(`return ${inCard('mr-blank')}?.textContent ?? ''`);
t.check('com as duas versões escolhidas, aparece "Linha em branco: antes · entre as duas · depois"', /Linha em branco:/.test(groupText) && /antes/.test(groupText) && /entre as duas/.test(groupText) && /depois/.test(groupText), groupText);
t.check('o grupo tem nome para o leitor de tela', /Linhas em branco do conflito 1/.test((await q(`return ${inCard('mr-blank')}.getAttribute('aria-label')`)) ?? ''));
const pressed = (k) => q(`return ${inCard(`mr-blank-${k}`)}?.getAttribute('aria-pressed')`);
t.check('os três começam desligados (aria-pressed)', (await pressed('before')) === 'false' && (await pressed('between')) === 'false' && (await pressed('after')) === 'false');
await q(`${inCard('mr-blank-between')}.click()`);
await sleep(300);
t.check('"entre as duas" ligado fica pressionado', (await pressed('between')) === 'true');
t.check('o conflito continua "resolvido" (não vira "editado à mão")', (await state()) === 'resolved', await state());
t.check('o resumo conta a linha em branco', /1 linha\(s\) em branco/.test(await summary()), await summary());
await q(`${inCard('mr-blank-after')}.click()`);
await sleep(300);
t.check('"depois" soma mais uma (2 no resumo)', /2 linha\(s\) em branco/.test(await summary()) && (await pressed('after')) === 'true', await summary());
await t.shot('promocao-linha-em-branco');
await q(`${inCard('mr-blank-after')}.click()`);
await sleep(300);
t.check('clicar de novo em "depois" tira a linha', /1 linha\(s\) em branco/.test(await summary()) && (await pressed('after')) === 'false', await summary());
await q(`${inCard('mr-expand')}.click()`);
await sleep(300);
t.check('aberto, o cartão mostra o grupo uma vez só, nas ações, com "entre" ainda ligado', (await q(`return ${card}.querySelectorAll('[data-testid="mr-blank"]').length`)) === 1 && (await pressed('between')) === 'true');
await q(`${inCard('mr-swap')}.click()`);
await sleep(300);
t.check('trocar a ordem mantém a linha em branco no meio', /1 linha\(s\) em branco/.test(await summary()) && (await state()) === 'resolved', await summary());
await q(`${inCard('mr-swap')}.click()`);
await sleep(300);
await q(`${inCard('mr-expand')}.click()`);
await sleep(300);

// --- voltar para a tela antiga só neste arquivo ---------------------------------------------------------------------------------------------------------
await t.ev(`document.querySelector('[data-testid="mv-use-legacy"]').click()`);
await t.until(`document.querySelector('.mcr')`, 8000);
t.check('"Resolver com a tela antiga" abre o arquivo na tela antiga', (await t.ev(`!!document.querySelector('.mcr') && !document.querySelector('[data-testid="merge-resolver"]')`)) === true);
const asked = await t.until(`document.querySelector('[data-testid="legacy-dialog"]')`, 5000).then(() => true, () => false);
t.check('na primeira volta, a janela pergunta o motivo', asked);
const dlgText = await t.ev(`document.querySelector('[data-testid="legacy-dialog"]')?.textContent ?? ''`);
t.check('a janela diz em que versão a tela antiga sai e que nada é enviado', /versão 1\.37/.test(dlgText) && /Nada é enviado/.test(dlgText), dlgText);
t.check('o foco vai para o campo do motivo', (await t.ev(`document.activeElement?.dataset?.testid`)) === 'legacy-reason');
await t.send('Input.insertText', { text: 'Quis comparar com a tela de antes.' });
await t.shot('promocao-motivo');
await t.ev(`document.querySelector('[data-testid="legacy-copy"]').click()`);
await sleep(300);
t.check('"Copiar para uma issue" confirma a cópia', (await t.ev(`!!document.querySelector('[data-testid="legacy-copied"]')`)) === true);
await t.ev(`document.querySelector('[data-testid="legacy-close"]').click()`);
await sleep(300);
t.check('a janela fecha', (await t.ev(`!document.querySelector('[data-testid="legacy-dialog"]')`)) === true);
const log1 = JSON.parse((await t.ev(`localStorage.getItem('gitnexus.oldResolverLog')`)) ?? '[]');
t.check('a volta fica registrada só no localStorage (1 registro, só a data)', log1.length === 1 && /^\d{4}-\d\d-\d\dT/.test(log1[0]), log1);
t.check('o registro não guarda o motivo nem o arquivo', !/Quis comparar|rotas/.test((await t.ev(`Object.keys(localStorage).filter((k) => /oldResolver/.test(k)).map((k) => localStorage.getItem(k)).join(' ')`)) ?? ''));

await t.ev(`document.querySelector('[data-testid="mv-use-new"]').click()`);
await t.until(`document.querySelector('[data-testid="merge-resolver"]')`, 8000);
t.check('"Voltar para a tela nova" traz a tela nova de volta, com a escolha feita (rascunho)', (await state()) === 'resolved', await state());
await t.ev(`document.querySelector('[data-testid="mv-use-legacy"]').click()`);
await t.until(`document.querySelector('.mcr')`, 8000);
await sleep(500);
t.check('na segunda volta a pergunta não aparece de novo', (await t.ev(`!document.querySelector('[data-testid="legacy-dialog"]')`)) === true);
t.check('mas a volta é registrada de novo (2)', JSON.parse((await t.ev(`localStorage.getItem('gitnexus.oldResolverLog')`)) ?? '[]').length === 2);
await t.ev(`document.querySelector('[data-testid="mv-use-new"]').click()`);
await t.until(`document.querySelector('[data-testid="merge-resolver"]')`, 8000);
await sleep(400);

// --- gravar: o arquivo sai com a linha em branco entre as duas versões ------------------------------------------------------------------------------------
await t.ev(`document.querySelector('[data-testid="mr-resolve"]').click()`);
await sleep(1500);
const onDisk = readFileSync(join(repo, FILE), 'utf8');
t.check('o arquivo gravado tem as duas versões separadas por uma linha em branco', onDisk === EXPECTED, JSON.stringify(onDisk));
let unmerged = git(repo, 'ls-files', '--unmerged').trim();
for (let i = 0; i < 20 && unmerged; i++) {
  await sleep(250);
  unmerged = git(repo, 'ls-files', '--unmerged').trim();
}
t.check('o índice não tem mais conflito', unmerged === '', { unmerged, info: await t.ev(`document.querySelector('.mv .ok, .mv .err')?.textContent ?? ''`) });

// --- Configurações > Conflitos ------------------------------------------------------------------------------------------------------------------------------
await t.ev(`document.querySelector('[data-testid="settings-open"]').click()`);
await t.until(`document.querySelector('.core__pane:not([style*="display: none"]) [data-testid="settings-page"]')`, 5000);
await t.ev(`document.querySelector('.sd [data-section="conflicts"]').click()`);
await sleep(400);
const label = await t.ev(`document.querySelector('[data-setting="new-resolver"]')?.textContent ?? ''`);
t.check('a preferência agora é "Usar a tela antiga de conflitos (será removida na versão 1.37)"', /Usar a tela antiga de conflitos/.test(label) && /será removida na versão 1\.37/.test(label) && !/experimental/i.test(label), label);
t.check('e vem desmarcada (a tela nova é a padrão)', (await t.ev(`document.querySelector('[data-testid="settings-old-resolver"]').checked`)) === false);
const uses = await t.ev(`document.querySelector('[data-testid="settings-legacy-uses"]')?.textContent ?? ''`);
t.check('as Configurações mostram quantas vezes a pessoa voltou (2)', /voltou para a tela antiga 2 vez/.test(uses), uses);
await t.shot('promocao-configuracoes');
await t.ev(`document.querySelector('[data-testid="settings-old-resolver"]').click()`);
await sleep(200);
t.check('marcar "Usar a tela antiga" grava a escolha explícita (0)', (await t.ev(`localStorage.getItem('gitnexus.newConflictResolver')`)) === '0');
await t.ev(`document.querySelector('[data-testid="settings-old-resolver"]').click()`);
await sleep(200);
t.check('e desmarcar volta para a tela nova (1)', (await t.ev(`localStorage.getItem('gitnexus.newConflictResolver')`)) === '1');
await t.key('Escape');

const appErrors = t.errors().filter((e) => !/favicon|Failed to fetch|ERR_CONNECTION|Failed to load resource|A listener indicated an asynchronous response/.test(String(e)));
t.check('sem erro no console', appErrors.length === 0, appErrors);
t.close();
