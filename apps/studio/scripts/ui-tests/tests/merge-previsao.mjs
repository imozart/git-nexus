// Previsão de conflito (#298) na tela, com Git de verdade. No seletor de branch, a confirmação de merge e de rebase mostra
// "Prevendo conflitos…" e depois o selo: merge limpo, quantos arquivos vão conflitar (com a lista e o tipo) ou em que commit do rebase
// o primeiro conflito aparece. A previsão não muda nada no repositório; cancelar deixa tudo como estava; confirmar faz a operação.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { connect, git, lit, mkRepo, sleep, tmpRoot } from '../lib.mjs';

const OUT = process.argv[2];
const report = {};
process.on('exit', () => console.log(JSON.stringify(report, null, 2)));
const t = await connect(OUT, report);
await t.ev(`localStorage.setItem('gitnexus.locale', 'pt-BR'); localStorage.setItem('gitnexus.autoFetch', '0')`);

// ---- o repositório ----------------------------------------------------------------------------------------------------------------------------------
// base: f.txt com 3 linhas. main muda a linha 2. "limpa" só cria outro arquivo. "feat" tem 3 commits, e o 2º muda a mesma linha 2.
const root = tmpRoot('gn-previsao-');
const R = mkRepo(root, 'previsao', { files: { 'f.txt': '1\n2\n3\n' } });
git(R, 'config', 'core.fsmonitor', 'false');
const commit = (file, text, msg) => {
  writeFileSync(join(R, file), text);
  git(R, 'add', '-A');
  git(R, 'commit', '-q', '-m', msg);
};
git(R, 'branch', 'limpa');
git(R, 'branch', 'feat');
commit('f.txt', '1\n2 da main\n3\n', 'main muda a linha 2');
git(R, 'switch', '-q', 'limpa');
commit('outro.txt', 'outro\n', 'limpa cria outro arquivo');
git(R, 'switch', '-q', 'feat');
commit('a.txt', 'a\n', 'feat 1');
commit('f.txt', '1\n2 do feat\n3\n', 'feat 2 muda a linha 2');
commit('b.txt', 'b\n', 'feat 3');

const state = () => ({ status: git(R, 'status', '--porcelain=v2', '--branch'), refs: git(R, 'for-each-ref', '--format=%(refname) %(objectname)') });

// ---- ajudas da tela ---------------------------------------------------------------------------------------------------------------------------------
const setSearch = (value) => t.ev(`(() => { const i = document.querySelector('.bp__search input'); i.value = ${lit(value)}; i.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
/** Abre o menu da branch `name` no seletor e escolhe o item que começa com `start`. */
async function choose(name, start) {
  await t.ev(`document.querySelector('.bp__btn').click()`);
  await t.until(`document.querySelector('.bp__search input')`, 8000);
  await setSearch(name);
  // a lista filtra depois de digitar: espera a linha da branch aparecer (o texto visível da linha é o nome da branch)
  const row = `[...document.querySelectorAll('.bp__row')].find((x) => x.innerText.trim() === ${lit(name)})`;
  if (!(await t.until(row, 8000))) return false;
  await t.ev(`${row}.click()`);
  if (!(await t.until(`document.querySelector('.bp__fly')`, 5000))) return false;
  const ok = await t.ev(`(() => { const b = [...document.querySelectorAll('.bp__fitem')].find((x) => x.textContent.trim().startsWith(${lit(start)})); b?.click(); return !!b; })()`);
  await t.until(`document.querySelector('[data-testid="forecast"]')`, 5000);
  return ok;
}
const waitForecast = () => t.until(`document.querySelector('[data-testid="forecast"]')?.dataset.state !== 'loading'`, 30000);
const badge = () => t.text('[data-testid="forecast-badge"]');
const files = () => t.ev(`[...document.querySelectorAll('[data-testid="forecast-files"] li')].map((li) => li.innerText.replace(/\\s+/g, ' ').trim())`);
const cancel = async () => {
  await t.ev(`document.querySelector('[role="alertdialog"] [data-cancel]').click()`);
  await sleep(300);
};
const confirm = async () => {
  await t.ev(`document.querySelector('[role="alertdialog"] .dlg__btns button:last-child').click()`);
  await sleep(300);
};

t.check('o repositório abriu', (await t.openRepo(R, 'previsao')) || (await t.openRepo(R, 'previsao')));
await t.until(`document.querySelector('.bp__btn .bp__name')?.textContent.trim() === 'feat'`, 15000);

// ---- rebase: o conflito aparece no 2º de 3 commits ------------------------------------------------------------------------------------------------------
let before = state();
t.check('o rebase sobre a main está no menu', await choose('main', "Rebase de 'feat' sobre 'main'"));
t.check('enquanto calcula, diz "Prevendo conflitos…"', /Prevendo conflitos|conflito/.test((await t.text('[data-testid="forecast"]')) ?? ''));
await waitForecast();
t.check('o rebase vai conflitar: 1 arquivo', (await badge()) === '1 arquivo(s) em conflito', await badge());
t.check('e diz em que commit: o 2º de 3', (await t.text('[data-testid="forecast-step"]')) === 'O primeiro conflito aparece no commit 2 de 3: feat 2 muda a linha 2', await t.text('[data-testid="forecast-step"]'));
t.check('a lista diz o arquivo e o tipo', JSON.stringify(await files()) === JSON.stringify(['f.txt conteúdo']), await files());
t.check('o foco começa em Cancelar, e o selo fica numa região que o leitor de tela anuncia', (await t.ev(`document.activeElement?.hasAttribute('data-cancel')`)) === true && (await t.ev(`!!document.querySelector('[data-testid="forecast"] [role="status"] [data-testid="forecast-badge"]')`)) === true);
await t.shot('previsao-rebase');
await cancel();
t.check('a previsão e o cancelar não mudaram nada (status e referências iguais)', JSON.stringify(state()) === JSON.stringify(before));

// ---- merge com conflito -------------------------------------------------------------------------------------------------------------------------------
before = state();
t.check('o merge da main pede confirmação', await choose('main', "Merge de 'main' em 'feat'"));
t.check('a confirmação diz o que o merge faz', /Traz os commits de 'main' para 'feat'/.test((await t.text('[role="alertdialog"]')) ?? ''));
await waitForecast();
t.check('o merge da main vai conflitar em f.txt', (await badge()) === '1 arquivo(s) em conflito' && JSON.stringify(await files()) === JSON.stringify(['f.txt conteúdo']), [await badge(), await files()]);
t.check('lembra que é só uma previsão', /nada mudou no repositório/.test((await t.text('[data-testid="forecast"]')) ?? ''));
await t.shot('previsao-merge-conflito');
await cancel();
t.check('cancelar o merge: nada mudou', JSON.stringify(state()) === JSON.stringify(before));

// ---- merge limpo, confirmado de verdade ---------------------------------------------------------------------------------------------------------------
t.check('o merge da "limpa" pede confirmação', await choose('limpa', "Merge de 'limpa' em 'feat'"));
await waitForecast();
t.check('merge limpo', (await badge()) === 'Merge limpo: nenhum conflito', await badge());
await t.shot('previsao-merge-limpo');
await confirm();
await t.until(`/concluído|Merge/.test(document.querySelector('[data-testid="toast"]')?.textContent ?? '')`, 15000);
t.check('confirmar faz o merge de verdade', git(R, 'merge-base', '--is-ancestor', 'limpa', 'HEAD') === '' && /outro\.txt/.test(git(R, 'ls-files')));

// ---- inglês ------------------------------------------------------------------------------------------------------------------------------------------
await t.ev(`localStorage.setItem('gitnexus.locale', 'en')`);
await t.openRepo(R, 'previsao');
await t.until(`document.querySelector('.bp__btn .bp__name')?.textContent.trim() === 'feat'`, 15000);
await choose('main', "Merge 'main' into 'feat'");
await waitForecast();
t.check('em inglês: "1 file(s) in conflict" e o tipo', (await badge()) === '1 file(s) in conflict' && JSON.stringify(await files()) === JSON.stringify(['f.txt content']), [await badge(), await files()]);
await cancel();
await t.ev(`localStorage.setItem('gitnexus.locale', 'pt-BR')`);

const appErrors = t.errors().filter((e) => !/favicon/.test(String(e)));
t.check('sem erros na página', appErrors.length === 0, appErrors);
t.close();
