// Bissecção guiada (issue #303), com Git de verdade: 20 commits, o defeito entra no 13º. Começar com alterações locais oferece guardá-las num
// stash; marcar à mão (com a faixa no topo e "desfazer a última marca") acha o mesmo commit que o Git; encerrar volta à branch e devolve as
// alterações; a execução automática com um comando de teste acha o culpado sozinha, com os passos e a saída; "Encerrar e reverter" cria o revert;
// a tela em inglês.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { connect, git, mkRepo, sleep, tmpRoot, lit } from '../lib.mjs';

const OUT = process.argv[2];
const report = {};
process.on('exit', () => console.log(JSON.stringify(report, null, 2)));
const t = await connect(OUT, report);
await t.ev(`localStorage.setItem('gitnexus.locale', 'pt-BR')`);
await t.ev(`localStorage.setItem('gitnexus.autoFetch', '0')`);

const root = tmpRoot('gn-bis-');
const repo = mkRepo(root, 'calc', { files: { 'status': 'ok\n', 'app.txt': '0\n' } });
for (let i = 2; i <= 20; i++) {
  if (i === 13) writeFileSync(join(repo, 'status'), 'quebrado\n'); // o culpado só mexe em `status`: revertê-lo não conflita
  else writeFileSync(join(repo, 'app.txt'), `${i}\n`);
  git(repo, 'commit', '-qam', `commit ${i}`);
  if (i === 3) git(repo, 'tag', 'v1.0');
}
const culpritHash = git(repo, 'log', '--format=%h', '--grep=^commit 13$').trim();
const broken = () => readFileSync(join(repo, 'status'), 'utf8').includes('quebrado');
const head = () => git(repo, 'rev-parse', 'HEAD').trim();

await t.ev(`window.gitNexus.addRepositoryPath(${lit(repo)})`);
await t.ev('location.reload()');
const P = '.core__pane:not([style*="display: none"]) ';
const qs = (sel) => `document.querySelector(${lit(P + sel)})`;
const tid = (id) => qs(`[data-testid="${id}"]`);
const setInput = (expr, v) => t.ev(`(() => { const el = ${expr}; el.value = ${lit(v)}; el.dispatchEvent(new Event('input', { bubbles: true })); })()`);
const seg = (label) => t.ev(`[...document.querySelectorAll(${lit(P + '[data-testid="bisect-panel"] .gn-seg button')})].find((b) => b.textContent.trim() === ${lit(label)}).click()`);

async function openPanel() {
  await t.need(`document.querySelector('li.repo[data-repo="calc"] .repo__btns button')`, 20000, 'o cartão do repositório');
  await t.ev(`document.querySelector('li.repo[data-repo="calc"] .repo__btns button').click()`);
  await t.need(`document.querySelector('[data-testid="repo-views"]')`, 20000, 'a tela do repositório');
  await sleep(300);
  await t.ev(`${qs('[data-view="tools"]')}.click()`);
  await t.need(qs('[data-testid="tools-nav"] [data-tool="bisect"]'), 10000, 'a ferramenta na lista');
  await t.ev(`${qs('[data-testid="tools-nav"] [data-tool="bisect"]')}.click()`);
  await t.need(`${tid('bs-form')} && ${tid('bs-good')}?.querySelector('input')?.value`, 10000, 'o formulário com a tag sugerida');
}
await openPanel();

// --- começar, com alterações locais -------------------------------------------------------------------------------------------------------------------------------
t.check('o bom sugerido é a última tag', (await t.ev(`${tid('bs-good')}.querySelector('input').value`)) === 'v1.0');
writeFileSync(join(repo, 'app.txt'), 'não commitado\n');
await t.ev(`${tid('bs-start')}.click()`);
await t.need(tid('bs-start-stash'), 10000, 'a oferta de guardar as alterações');
t.check('com alterações locais, explica e oferece guardar num stash', /alterações/i.test(await t.text(P + '[data-testid="bs-error"]')));
await t.shot('bisect-alteracoes');
await t.ev(`${tid('bs-start-stash')}.click()`);
await t.need(tid('bs-active'), 15000, 'a bissecção em andamento');
t.check('guardou as alterações num stash do app', /GitNexus: guardado para a bissecção/.test(git(repo, 'stash', 'list')) && !git(repo, 'status', '--porcelain').trim(), git(repo, 'stash', 'list'));
t.check('mostra os passos que faltam', /Restam ~\d passos \(\d+ commits candidatos\)/.test(await t.text(P + '[data-testid="bs-progress"]')), await t.text(P + '[data-testid="bs-progress"]'));
await t.need(`document.querySelector('[data-testid="bisect-bar"]')`, 10000, 'a faixa da bissecção');
t.check('a faixa no topo diz o que está sendo testado', /testando [0-9a-f]{7}/.test(await t.text('[data-testid="bisect-bar-text"]')), await t.text('[data-testid="bisect-bar-text"]'));
await t.shot('bisect-andamento');

// --- marcar à mão e desfazer --------------------------------------------------------------------------------------------------------------------------------------
const mark = async (verdict) => {
  const before = head();
  await t.ev(`${tid(verdict === 'good' ? 'bs-good-btn' : 'bs-bad-btn')}.click()`);
  await t.need(`(${tid('bs-result')} || ${tid('bs-good-btn')}) && !${tid('bs-good-btn')}?.disabled`, 15000, 'a marca ser aplicada');
  for (let i = 0; i < 40 && head() === before && !(await t.ev(`!!${tid('bs-result')}`)); i++) await sleep(150);
};
const first = head();
await mark(broken() ? 'bad' : 'good');
t.check('a marca leva a outro commit', head() !== first);
await t.need(`!${tid('bs-undo')}.disabled`, 5000, 'Desfazer habilitado depois da marca');
await t.ev(`${tid('bs-undo')}.click()`);
await t.need(`/Última marca desfeita/.test(${tid('bs-note')}.textContent)`, 15000, 'o aviso de marca desfeita');
t.check('desfazer volta ao commit de antes', head() === first, [head(), first]);
for (let i = 0; i < 10 && !(await t.ev(`!!${tid('bs-result')}`)); i++) await mark(broken() ? 'bad' : 'good');
await t.need(tid('bs-result'), 10000, 'o resultado');
t.check('achou o commit 13, o mesmo do Git', (await t.text(P + '[data-testid="bs-culprit"]')) === culpritHash && /first '?bad'? commit/.test(git(repo, 'bisect', 'log')));
t.check('o resultado lista os arquivos do culpado', /status/.test(await t.text(P + '[data-testid="bs-files"]')));
await t.shot('bisect-resultado');
await t.ev(`${tid('bs-reset-done')}.click()`);
await t.need(`${tid('bs-form')} && !document.querySelector('[data-testid="bisect-bar"]')`, 15000, 'voltar ao formulário');
t.check('encerrar volta à branch e devolve as alterações', git(repo, 'symbolic-ref', '--short', 'HEAD').trim() === 'main' && readFileSync(join(repo, 'app.txt'), 'utf8') === 'não commitado\n' && !git(repo, 'stash', 'list').trim());
git(repo, 'checkout', '-q', '--', 'app.txt'); // a parte automática começa com a pasta limpa

// --- automática, com o comando ------------------------------------------------------------------------------------------------------------------------------------------
await seg('Com um comando');
await t.need(tid('bs-command'), 5000, 'o campo do comando');
await setInput(tid('bs-command'), `node -e "process.exit(require('fs').readFileSync('status','utf8').includes('quebrado') ? 1 : 0)"`);
await t.need(`!${tid('bs-start')}.disabled`, 5000, 'Começar habilitado');
await t.ev(`${tid('bs-start')}.click()`);
await t.need(tid('bs-result'), 40000, 'o resultado da automática');
t.check('a automática acha o mesmo commit', (await t.text(P + '[data-testid="bs-culprit"]')) === culpritHash);
const steps = await t.count(P + '[data-testid="bs-steps"] li');
t.check('mostra cada passo com o veredito (uns 5 para 18 commits)', steps >= 3 && steps <= 6, steps);
await t.shot('bisect-automatica');
await t.ev(`${tid('bs-revert')}.click()`);
await t.need(`[...document.querySelectorAll('.dlg__btns button')].find((b) => b.textContent.trim() === 'Encerrar e reverter este commit')`, 8000, 'a confirmação do revert');
t.check('a confirmação diz para onde volta', /main/.test(await t.text('.dlg__body')));
await t.ev(`[...document.querySelectorAll('.dlg__btns button')].find((b) => b.textContent.trim() === 'Encerrar e reverter este commit').click()`);
await t.need(`${tid('bs-form')}`, 15000, 'voltar ao formulário depois do revert');
for (let i = 0; i < 20 && !/^Revert "commit 13"/.test(git(repo, 'log', '-1', '--format=%s')); i++) await sleep(250);
t.check('encerrou e reverteu o culpado na main', git(repo, 'log', '-1', '--format=%s').startsWith('Revert "commit 13"') && !broken());

// --- tela em inglês -----------------------------------------------------------------------------------------------------------------------------------------------------
await t.ev(`localStorage.setItem('gitnexus.locale', 'en')`);
await t.ev('location.reload()');
await openPanel();
t.check('em inglês', /Find the commit that introduced a defect/.test(await t.text(P + '[data-testid="bisect-panel"]')) && (await t.text(P + '[data-testid="bs-start"]')) === 'Start');
await t.shot('bisect-en');

const appErrors = t.errors().filter((e) => !/favicon|Failed to fetch|ERR_CONNECTION|Failed to load resource/.test(String(e)));
t.check('sem erros no console', appErrors.length === 0, appErrors);
t.close();
