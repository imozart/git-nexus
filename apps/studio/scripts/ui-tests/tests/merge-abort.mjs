// Merge parado por conflitos: a faixa "Merge em andamento" aparece na tela do repositório e na de conflitos, Continuar só liga depois de resolver,
// e Abortar volta ao estado de antes. Git de verdade.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { connect, git, mkRepo, sleep, tmpRoot, lit } from '../lib.mjs';

const OUT = process.argv[2];
const report = {};
process.on('exit', () => console.log(JSON.stringify(report, null, 2)));
const t = await connect(OUT, report);
await t.ev(`localStorage.setItem('gitnexus.locale', 'pt-BR')`);
await t.ev(`localStorage.setItem('gitnexus.autoFetch', '0')`);

const root = tmpRoot('gn-ma-');
const repo = mkRepo(root, 'mergerepo', { files: { 'a.txt': 'base\n' } });
const commit = (f, c, m) => {
  writeFileSync(join(repo, f), c);
  git(repo, 'add', '.');
  git(repo, 'commit', '-qm', m);
};
git(repo, 'checkout', '-q', '-b', 'outro');
commit('a.txt', 'outro\n', 'outro muda');
git(repo, 'checkout', '-q', 'main');
commit('a.txt', 'main\n', 'main muda');
const before = git(repo, 'rev-parse', 'HEAD').trim();
const startMerge = () => {
  try {
    git(repo, 'merge', 'outro');
  } catch {
    /* conflito: é o esperado */
  }
};
startMerge();

await t.ev(`window.gitNexus.addRepositoryPath(${lit(repo)})`);
await t.ev('location.reload()');
await t.until(`document.querySelectorAll('li.repo').length >= 1`, 20000);
await t.until(`[...document.querySelectorAll('li.repo')].every((r) => !/carregando/i.test(r.textContent))`, 30000);
await t.ev(`document.querySelector('li.repo .repo__btns button').click()`);
await t.until(`document.querySelector('[data-testid="op-banner"]')`, 20000);

const banner = async () => (await t.text('[data-testid="op-banner"]')) ?? '';
const confirmDialog = async () => {
  await t.until(`document.querySelector('[role="alertdialog"]')`, 5000);
  await t.ev(`[...document.querySelectorAll('.dlg__btns button')].pop().click()`);
  await sleep(900);
};
const mergeInProgress = () => {
  try {
    git(repo, 'rev-parse', '-q', '--verify', 'MERGE_HEAD');
    return true;
  } catch {
    return false;
  }
};

t.check('a faixa "Merge em andamento" aparece na tela do repositório', /Merge em andamento/.test(await banner()), await banner());
t.check('diz quantos arquivos estão em conflito', /1 arquivo/.test(await banner()), await banner());
t.check('Continuar fica desligado enquanto há conflito', (await t.ev(`document.querySelector('[data-testid="op-continue"]').disabled`)) === true);
await t.shot('merge-em-andamento');

// a mesma faixa na tela de conflitos
await t.ev(`[...document.querySelectorAll('[data-testid="repo-view-tab"]')].find((b) => /Conflitos/.test(b.textContent))?.click()`);
await sleep(1200);
t.check('a tela de conflitos também mostra a faixa (dá para abortar de lá)', (await t.count('[data-testid="op-banner"]')) >= 1);

// --- abortar -------------------------------------------------------------------------------------------------------------------------------
await t.ev(`[...document.querySelectorAll('[data-testid="op-abort"]')].find((b) => b.offsetParent !== null).click()`);
await t.until(`document.querySelector('[role="alertdialog"]')`, 5000);
t.check('Abortar pede confirmação e fala em abortar o merge', /Abortar o merge/.test((await t.text('[role="alertdialog"]')) ?? ''));
await confirmDialog();
await sleep(1200);
t.check('o merge foi abortado no git (sem MERGE_HEAD)', mergeInProgress() === false);
t.check('o repositório voltou ao estado de antes (HEAD e arquivo)', git(repo, 'rev-parse', 'HEAD').trim() === before && readFileSync(join(repo, 'a.txt'), 'utf8') === 'main\n');
t.check('a faixa sumiu', (await t.count('[data-testid="op-banner"]')) === 0);

// --- mesclador externo (#333): o programa trabalha numa cópia, e nada muda sem o clique ---------------------------------------------------------
startMerge();
const argsFile = join(root, 'args.json');
const tool = join(root, 'mesclador.mjs');
// o "programa": só anota os caminhos que recebeu; quem salva o resultado é o teste
writeFileSync(tool, 'import { writeFileSync } from "node:fs"; writeFileSync(' + JSON.stringify(argsFile) + ', JSON.stringify(process.argv.slice(2)));');
const openConflicts = async (command) => {
  await t.ev(`localStorage.setItem('gitnexus.toolMerge', ${lit(JSON.stringify({ id: 'custom', command }))})`);
  await t.ev('location.reload()');
  await t.until(`document.querySelectorAll('li.repo').length >= 1`, 20000);
  await t.until(`[...document.querySelectorAll('li.repo')].every((r) => !/carregando/i.test(r.textContent))`, 30000);
  await t.ev(`document.querySelector('li.repo .repo__btns button').click()`);
  await t.until(`document.querySelector('[data-testid="op-banner"]')`, 20000);
  await t.ev(`[...document.querySelectorAll('[data-testid="repo-view-tab"]')].find((b) => /Conflitos/.test(b.textContent))?.click()`);
  await t.until(`document.querySelector('[data-testid="merge-tool-open"]')`, 15000);
};
const tid = (id) => t.ev(`document.querySelector('[data-testid="${id}"]').click()`);
const toolError = async (re) => {
  await t.until(`${re}.test(document.querySelector('[data-testid="merge-tool-error"][role="alert"]')?.textContent ?? '')`, 8000).catch(() => undefined);
  return re.test((await t.text('[data-testid="merge-tool-error"]')) ?? '');
};
await openConflicts('NEGAR {local} {remote} {merged}');
await tid('merge-tool-open');
t.check('mesclador: sem a permissão da pessoa, nada é executado e o erro vem em role="alert"', await toolError(/não permitido/));
await openConflicts(`"${process.execPath}" "${tool}" {base} {local} {remote} {merged}`);
await tid('merge-tool-open');
await t.until(`document.querySelector('[data-testid="merge-tool-use"]')`, 10000);
for (let i = 0; i < 40 && !existsSync(argsFile); i++) await sleep(150);
await sleep(200);
const got = JSON.parse(readFileSync(argsFile, 'utf8'));
const merged = got[3];
t.check('mesclador: o programa recebe as quatro versões do arquivo', got.length === 4 && readFileSync(got[0], 'utf8') === 'base\n' && readFileSync(got[1], 'utf8') === 'main\n' && readFileSync(got[2], 'utf8') === 'outro\n' && /<<<<<<</.test(readFileSync(merged, 'utf8')), got.length);
t.check('mesclador: a tela anuncia o programa aberto', /Aberto em .*Salve lá/.test((await t.text('[data-testid="merge-tool-status"][role="status"]')) ?? ''));
await t.shot('mesclador-aberto');
const disk = readFileSync(join(repo, 'a.txt'), 'utf8');
await tid('merge-tool-use');
t.check('mesclador: sem salvar, o app avisa e não usa nada', await toolError(/ainda não salvou/));
writeFileSync(merged, `topo\n${readFileSync(merged, 'utf8')}`);
await tid('merge-tool-use');
t.check('mesclador: com conflito no resultado, o app não usa', await toolError(/ainda tem conflitos/));
// trocar de tela não perde a cópia aberta
await t.ev(`[...document.querySelectorAll('[data-testid="repo-view-tab"]')].find((b) => /Staging|Alterações/.test(b.textContent))?.click()`);
await sleep(700);
await t.ev(`[...document.querySelectorAll('[data-testid="repo-view-tab"]')].find((b) => /Conflitos/.test(b.textContent))?.click()`);
await sleep(700);
t.check('mesclador: ir a outra tela e voltar mantém a cópia', (await t.count('[data-testid="merge-tool-use"]')) === 1);
t.check('mesclador: até aqui o arquivo do repositório não mudou', readFileSync(join(repo, 'a.txt'), 'utf8') === disk && git(repo, 'ls-files', '--unmerged').trim() !== '');
writeFileSync(merged, 'juntado\n');
await tid('merge-tool-use');
for (let i = 0; i < 40 && git(repo, 'ls-files', '--unmerged').trim(); i++) await sleep(200);
t.check('mesclador: "Usar o resultado" grava e marca como resolvido', readFileSync(join(repo, 'a.txt'), 'utf8') === 'juntado\n' && git(repo, 'ls-files', '--unmerged').trim() === '');
for (let i = 0; i < 20 && existsSync(merged); i++) await sleep(150);
t.check('mesclador: a cópia é apagada depois de usada', !existsSync(merged));
await t.ev(`localStorage.removeItem('gitnexus.toolMerge')`);
git(repo, 'merge', '--abort');

// --- resolver e continuar ---------------------------------------------------------------------------------------------------------------
startMerge();
writeFileSync(join(repo, 'a.txt'), 'resolvido\n');
git(repo, 'add', 'a.txt');
await t.ev('location.reload()');
await t.until(`document.querySelectorAll('li.repo').length >= 1`, 20000);
await t.until(`[...document.querySelectorAll('li.repo')].every((r) => !/carregando/i.test(r.textContent))`, 30000);
await t.ev(`document.querySelector('li.repo .repo__btns button').click()`);
await t.until(`document.querySelector('[data-testid="op-banner"]')`, 20000);
t.check('sem conflitos pendentes, Continuar liga', (await t.ev(`document.querySelector('[data-testid="op-continue"]').disabled`)) === false, await banner());
await t.ev(`document.querySelector('[data-testid="op-continue"]').click()`);
await t.until(`!document.querySelector('[data-testid="op-banner"]')`, 12000);
t.check('Continuar concluiu o merge (commit com 2 pais, sem merge em andamento)', mergeInProgress() === false && git(repo, 'rev-list', '--parents', '-n', '1', 'HEAD').trim().split(' ').length === 3);

const appErrors = t.errors().filter((e) => !/favicon|Failed to fetch|ERR_CONNECTION|Failed to load resource/.test(String(e)));
t.check('nenhum erro da interface no console', appErrors.length === 0, appErrors);
t.close();
