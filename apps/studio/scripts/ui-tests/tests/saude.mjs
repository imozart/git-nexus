// Saúde do repositório (#310), com git de verdade: nada roda ao abrir, a análise confere com o git, otimizar pede confirmação, mostra a economia e não muda a história,
// a última medida fica guardada, e o teclado.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { connect, git, lit, mkRepo, sleep, tmpRoot } from '../lib.mjs';

const OUT = process.argv[2];
const report = {};
process.on('exit', () => console.log(JSON.stringify(report, null, 2)));
const t = await connect(OUT, report);
await t.ev(`localStorage.setItem('gitnexus.locale', 'pt-BR'); localStorage.setItem('gitnexus.autoFetch', '0'); localStorage.removeItem('gitnexus.home')`);
const root = tmpRoot('gn-saude-');
const repo = mkRepo(root, 'pesado', { files: { 'a.txt': 'a\n' }, branch: 'main' });
git(repo, 'config', 'gc.auto', '0');
const text = Array.from({ length: 4000 }, () => `${Math.random()}\n`).join('');
for (let i = 0; i < 12; i++) {
  writeFileSync(join(repo, 'grande.txt'), `versão ${i}\n${text}`);
  git(repo, 'add', '.');
  git(repo, 'commit', '-qm', `c${i}`);
}
const photo = () => [git(repo, 'for-each-ref'), git(repo, 'rev-list', '--all'), git(repo, 'reflog', '--format=%H')].join('\n');
await t.ev(`window.gitNexus.addRepositoryPath(${lit(repo)})`);
await t.ev('location.reload()');
await t.until(`document.querySelector('li.repo')`, 20000);
const q = (id) => `[data-testid="${id}"]`;
const click = async (id, wait = 250) => {
  await t.ev(`document.querySelector(${lit(q(id))}).click()`);
  await sleep(wait);
};
const openTool = async () => {
  await t.ev(`document.querySelector('li.repo .repo__btns button').click()`);
  await t.until(`document.querySelector('.rv__btns')`, 20000);
  await t.key('k', 2);
  await t.until(`document.querySelector('.cp__input')`, 5000);
  await t.ev(`(() => { const i = document.querySelector('.cp__input'); i.value = 'ferramentas'; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await sleep(350);
  await t.key('Enter');
  await t.until(`document.querySelector('[data-testid="tools-nav"]')`, 10000);
  await t.ev(`document.querySelector('[data-tool="health"]').click()`);
  await t.until(`document.querySelector(${lit(q('health-panel'))})`, 8000);
};
const card = (id) => t.ev(`document.querySelector('[data-card="${id}"]')?.innerText ?? ''`);

await openTool();
await sleep(800);
t.check('abrir não analisa sozinho: diz que ainda não foi analisado', /Ainda não analisado/.test((await t.text(q('health-none'))) ?? '') && (await t.ev(`window.gitNexus.getHealth(${lit(repo)})`)) === null);
t.check('a ferramenta fica em "Inspecionar"', (await t.ev(`document.querySelector('[data-tool="health"]').closest('[data-group]').dataset.group`)) === 'inspect');
await t.ev(`document.querySelector(${lit(q('health-analyze'))}).focus()`);
await t.key('Enter');
await t.until(`document.querySelector('[data-card="git"]')`, 30000);
const count = Object.fromEntries(git(repo, 'count-objects', '-v').trim().split('\n').map((l) => l.split(': ')));
t.check('pelo teclado: analisa, e os números são os do Git', (await card('loose')).includes(`${count.count} objetos`) && (await card('commits')).includes(String(Number(git(repo, 'rev-list', '--count', '--all')))) && (await card('files')).includes('2 no commit atual'), [await card('loose'), count]);
t.check('com poucos objetos, diz que está tudo certo', /Está tudo certo/.test(await t.text(q('health-advice'))), await t.text(q('health-advice')));
t.check('cada número tem nome (lista de definições)', (await t.ev(`[...document.querySelectorAll('.hp__cards dt')].map((d) => d.textContent.trim()).join('|')`)) === 'Pasta .git|Compactado|Solto|Arquivos versionados|Commits');
await t.shot('saude-analisado');

// --- otimizar ---
const before = photo();
await click('health-optimize');
await t.until(`document.querySelector('[role="alertdialog"]')`, 5000);
t.check('otimizar explica e pede confirmação, com o foco em Cancelar', /Nada é apagado e a história não muda/.test(await t.text('[role="alertdialog"]')) && (await t.ev(`document.activeElement.hasAttribute('data-cancel')`)), await t.text('[role="alertdialog"]'));
await t.shot('saude-confirmar');
await t.key('Escape');
await sleep(300);
t.check('cancelar não roda nada', git(repo, 'count-objects').startsWith(`${count.count} `));
await click('health-optimize');
await t.until(`document.querySelector('[role="alertdialog"]')`, 5000);
await t.ev(`[...document.querySelectorAll('[role="alertdialog"] button')].find((b) => !b.hasAttribute('data-cancel')).click()`);
await t.until(`document.querySelector(${lit(q('health-done'))})`, 60000);
t.check('mostra a economia real', /Pronto: .* a menos \(de .* para .*\)/.test(await t.text(q('health-done'))), await t.text(q('health-done')));
t.check('a história, as branches e o registro de desfazer não mudaram', photo() === before);
t.check('os números são atualizados', (await card('loose')).includes('0 objetos') && (await card('packed')).includes('1 pacote'), [await card('loose'), await card('packed')]);
await t.shot('saude-otimizado');

// --- a medida fica guardada ---
await t.ev('location.reload()');
await t.until(`document.querySelector('li.repo, [data-testid="health-panel"]')`, 20000);
if (!(await t.count(q('health-panel')))) await openTool();
await t.until(`document.querySelector('[data-card="git"]')`, 10000);
t.check('ao voltar, mostra a última medida e a hora, sem analisar de novo', /Medido em /.test(await t.text(q('health-when'))) && (await t.count(q('health-doing'))) === 0, await t.text(q('health-when')));
t.check('depois da primeira vez, o botão diz "Analisar de novo"', (await t.text(q('health-analyze'))).trim() === 'Analisar de novo');

// --- erro em texto ---
writeFileSync(join(repo, '.git', 'MERGE_HEAD'), git(repo, 'rev-parse', 'HEAD'));
await click('health-optimize');
await t.until(`document.querySelector('[role="alertdialog"]')`, 5000);
await t.ev(`[...document.querySelectorAll('[role="alertdialog"] button')].find((b) => !b.hasAttribute('data-cancel')).click()`);
await t.until(`document.querySelector(${lit(q('health-error'))})`, 15000);
t.check('com um merge pela metade, explica por que não roda', /operação em andamento/.test(await t.text(q('health-error'))), await t.text(q('health-error')));

// --- claro, em inglês ---
await t.ev(`localStorage.setItem('gitnexus.locale', 'en'); localStorage.setItem('gitnexus.theme', 'light')`);
await t.ev('location.reload()');
await t.until(`document.querySelector('li.repo, [data-testid="health-panel"]')`, 20000);
if (!(await t.count(q('health-panel')))) await t.ev(`document.querySelector('li.repo .repo__btns button').click()`);
await t.until(`document.querySelector('[data-card="git"], [data-testid="tools-nav"]')`, 15000);
if (await t.count('[data-tool="health"]')) await t.ev(`document.querySelector('[data-tool="health"]').click()`);
await t.until(`document.querySelector('[data-card="git"]')`, 10000);
t.check('em inglês', /Versioned files/.test(await card('files')) && /Measured on/.test(await t.text(q('health-when'))), await card('files'));
await t.shot('saude-claro-en');
await t.ev(`localStorage.setItem('gitnexus.locale', 'pt-BR'); localStorage.removeItem('gitnexus.theme')`);

const appErrors = t.errors().filter((e) => !/favicon|Failed to fetch|ERR_CONNECTION|Failed to load resource/.test(String(e)));
t.check('sem erros no console', appErrors.length === 0, appErrors);
t.close();
