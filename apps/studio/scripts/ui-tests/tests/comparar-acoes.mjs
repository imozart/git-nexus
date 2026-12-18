// Ações da comparação (#344), com Git de verdade: o menu da branch no seletor abre a comparação com a atual, o cherry-pick dos commits escolhidos entre os "a mais"
// aplica na ordem certa (do mais antigo ao mais novo, numa sequência só) e a lista de tags abre a comparação da tag com o commit atual. O botão "Criar PR/MR" só
// aparece com conta conectada (aqui não há): a regra de quando ele vale está em commit-detail-core.test.ts e o fluxo de criação é o da aba PRs / MRs.
import { mkRepo, git, lit, connect, sleep, tmpRoot } from '../lib.mjs';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

const OUT = process.argv[2];
const report = {};
process.on('exit', () => console.log(JSON.stringify(report, null, 2)));
const t = await connect(OUT, report);
await t.send('Page.bringToFront');
await t.ev(`localStorage.setItem('gitnexus.locale', 'pt-BR'); localStorage.setItem('gitnexus.autoFetch', '0')`);

const root = tmpRoot('gn-cmp-acoes-');
const R = mkRepo(root, 'acoes-repo', { files: { 'README.md': 'x\n' } });
git(R, 'config', 'core.fsmonitor', 'false');
git(R, 'tag', 'v1');
const commit = (f, msg) => {
  writeFileSync(join(R, f), `${msg}\n`);
  git(R, 'add', '-A');
  git(R, 'commit', '-qm', msg);
};
git(R, 'checkout', '-qb', 'feat');
commit('f1.txt', 'f1: primeiro');
commit('f2.txt', 'f2: segundo');
commit('f3.txt', 'f3: terceiro');
git(R, 'checkout', '-q', 'main');
commit('m.txt', 'm1: só na main');
const subj = (...a) => git(R, 'log', '--format=%s', ...a).trim().split('\n').filter(Boolean);

await t.ev(`window.gitNexus.addRepositoryPath(${lit(R)})`);
await t.ev('location.reload()');
await t.until(`document.querySelector('li.repo')`, 20000);
await t.ev(`document.querySelector('li.repo .repo__btns button').click()`);
await t.until(`document.querySelector('.bp__btn .bp__name')?.textContent.trim() === 'main'`, 15000);
const P = '.core__pane:not([style*="display: none"]) ';
const q = (sel) => `document.querySelector(${lit(P + sel)})`;
const qa = (sel) => `[...document.querySelectorAll(${lit(P + sel)})]`;
const inputOf = (id) => t.ev(`${q(`[data-testid="${id}"] input`)}?.value ?? null`);
/** O resumo em selos (#413): "N commits a mais", "N commits a menos". */
const sumNums = () => t.ev(`[${q('[data-testid="cmp-ahead"]')}, ${q('[data-testid="cmp-behind"]')}].map((e) => parseInt(e.textContent.trim(), 10))`);

// 1. seletor de branch: "Comparar 'feat' com 'main'" abre o grafo já comparando
await t.ev(`document.querySelector('.bp__btn').click()`);
await t.until(`document.querySelector('.bp__panel .bp__row')`, 8000);
await t.ev(`[...document.querySelectorAll('.bp__row')].find((r) => r.dataset.branch === 'local:feat').click()`);
await t.until(`document.querySelector('.bp__fly')`, 5000);
const items = await t.ev(`[...document.querySelectorAll('.bp__fitem')].map((b) => b.textContent.trim())`);
t.check('o menu da branch tem "Comparar \'feat\' com \'main\'" (antes de Excluir)', items.includes("Comparar 'feat' com 'main'") && items.at(-1) === 'Excluir', items);
await t.ev(`[...document.querySelectorAll('.bp__fitem')].find((b) => b.textContent.trim().startsWith('Comparar')).click()`);
await t.until(`${q('[data-testid="cmp-summary"]')}`, 15000);
const ahead = subj('main..feat');
t.check('abre a comparação no grafo: base main, alvo feat, e o resumo como o git', (await inputOf('cmp-base')) === 'main' && (await inputOf('cmp-target')) === 'feat' && JSON.stringify(await sumNums()) === JSON.stringify([ahead.length, 1]), { base: await inputOf('cmp-base'), target: await inputOf('cmp-target'), sum: await t.text(`${P}[data-testid="cmp-summary"]`) });
t.check('o painel do seletor fechou', (await t.count('.bp__panel')) === 0);

// 2. cherry-pick dos escolhidos: o primeiro e o terceiro, na ordem do mais antigo ao mais novo
t.check('cada commit "a mais" tem a caixa de escolha (com nome para o leitor de tela) e o botão começa desligado', (await t.count(`${P}[data-testid="cmp-pick"]`)) === ahead.length && /Escolher [0-9a-f]{7} para o cherry-pick/.test(await t.ev(`${q('[data-testid="cmp-pick"]')}.getAttribute('aria-label')`)) && (await t.ev(`${q('[data-testid="cmp-pick-run"]')}.disabled`)) === true);
const pickBy = (subject) => t.ev(`${qa('[data-testid="cmp-ahead-row"]')}.find((r) => r.querySelector('.cmp__sub').textContent.trim() === ${lit(subject)}).querySelector('[data-testid="cmp-pick"]').click()`);
await pickBy('f3: terceiro');
await pickBy('f1: primeiro');
await sleep(200);
t.check('o botão conta os escolhidos', /\(2\)/.test(await t.text(`${P}[data-testid="cmp-pick-run"]`)) && (await t.ev(`${q('[data-testid="cmp-pick-run"]')}.disabled`)) === false);
t.check('escolher não abre o detalhe do commit (o clique na caixa não é o clique na linha)', (await t.count(`${P}.cmp__detail`)) === 0);
await t.ev(`${q('[data-testid="cmp-pick-run"]')}.click()`);
await t.until(`document.querySelector('[role="alertdialog"]')`, 5000);
const lines = await t.ev(`[...document.querySelectorAll('[role="alertdialog"] p')].map((p) => p.textContent.trim())`);
t.check('a confirmação lista os dois do mais antigo ao mais novo e diz em qual branch aplica', /f1: primeiro/.test(lines[0]) && /f3: terceiro/.test(lines[1]) && lines.some((l) => /em main/.test(l)), lines);
await t.shot('comparar-cherry-pick-varios');
await t.ev(`[...document.querySelectorAll('[role="alertdialog"] .dlg__btns button')].pop().click()`);
await t.until(`${q('[data-testid="cmp-pick-note"]')}`, 15000);
t.check('aplica os dois numa sequência só, na ordem certa (conferido no git)', JSON.stringify(subj('-2', 'main')) === JSON.stringify(['f3: terceiro', 'f1: primeiro']) && /2 commits aplicados/.test(await t.text(`${P}[data-testid="cmp-pick-note"]`)), { log: subj('-3', 'main'), note: await t.text(`${P}[data-testid="cmp-pick-note"]`) });
t.check('nenhuma operação ficou aberta', !git(R, 'status').includes('cherry-pick'));
await t.ev(`${q('[data-testid="cmp-pick-all"]')}.click()`);
await sleep(200);
t.check('a caixa do título do grupo marca todos os "a mais" e passa a dizer "Desmarcar todos"', (await t.ev(`${qa('[data-testid="cmp-pick"]')}.every((c) => c.checked)`)) && (await t.ev(`${q('[data-testid="cmp-pick-all"]')}.checked`)) && (await t.ev(`${q('[data-testid="cmp-pick-all"]')}.getAttribute('aria-label')`)) === 'Desmarcar todos');
await t.ev(`${q('[data-testid="cmp-pick-all"]')}.click()`);
await sleep(200);
t.check('a comparação continua aberta depois do cherry-pick (o grafo recarrega por trás)', (await t.count(`${P}[data-testid="cmp"]`)) === 1, await t.ev(`[...document.querySelectorAll('[data-testid="cmp"]')].length + ' cmp; panes: ' + [...document.querySelectorAll('.core__pane')].map((p) => p.getAttribute('style')).join('|')`));
t.check('sem conta conectada não há "Criar PR/MR"', (await t.count(`${P}[data-testid="cmp-cr"]`)) === 0);
await t.ev(`${q('[data-testid="cmp-close"]')}.click()`);
await sleep(300);

// 3. lista de tags: "Comparar" abre a comparação da tag com o commit atual
await t.ev(`[...document.querySelectorAll('[data-testid="repo-view-tab"]')].find((b) => /Ferramentas/.test(b.textContent))?.click()`);
await t.until(`${q('[data-testid="tools-nav"] [role="tab"][data-tool="tags"]')}`, 10000);
await t.ev(`${q('[data-testid="tools-nav"] [role="tab"][data-tool="tags"]')}.click()`);
await t.until(`document.querySelector('[data-tag="v1"] [data-testid="tag-compare"]')`, 15000);
await t.ev(`document.querySelector('[data-tag="v1"] [data-testid="tag-compare"]').click()`);
await t.until(`${q('[data-testid="cmp-summary"]')}`, 15000);
const sinceTag = subj('v1..HEAD');
t.check('"Comparar" na tag abre o grafo com base v1 e alvo HEAD, e o resumo confere com `git log v1..HEAD`', (await inputOf('cmp-base')) === 'v1' && (await inputOf('cmp-target')) === 'HEAD' && JSON.stringify(await sumNums()) === JSON.stringify([sinceTag.length, 0]), { base: await inputOf('cmp-base'), sum: await t.text(`${P}[data-testid="cmp-summary"]`), sinceTag });

t.check('sem erro de página', t.errors().filter((e) => !/favicon|Failed to fetch/.test(e)).length === 0, t.errors());
t.close();
