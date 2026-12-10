// Commits fixup e autosquash guiado (issue #300), com Git de verdade: a caixa "Corrigir um commit anterior" lista os commits não enviados e sugere o
// que escreveu as linhas alteradas; commitar cria o "fixup!"; o grafo mostra o selo "fixup de abc1234"; a barra "Juntar agora" abre a prévia e junta
// (o fixup some e a mudança entra no commit certo); amend! troca a mensagem; commit enviado pede confirmação; a paleta abre o modo fixup.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { connect, git, mkRepo, sleep, tmpRoot, lit } from '../lib.mjs';

const OUT = process.argv[2];
const report = {};
process.on('exit', () => console.log(JSON.stringify(report, null, 2)));
const t = await connect(OUT, report);
await t.ev(`localStorage.setItem('gitnexus.locale', 'pt-BR')`);
await t.ev(`localStorage.setItem('gitnexus.autoFetch', '0')`);

const root = tmpRoot('gn-fx-');
const lines = (n, f) => Array.from({ length: n }, (_, i) => f(i + 1)).join('\n') + '\n';
const repo = mkRepo(root, 'conserto', { files: { 'f.txt': lines(30, (i) => `base ${i}`) } });
const remote = join(root, 'remote.git');
git(root, 'init', '-q', '--bare', '-b', 'main', remote);
git(repo, 'remote', 'add', 'origin', remote);
git(repo, 'push', '-q', '-u', 'origin', 'main');
git(repo, 'checkout', '-q', '-b', 'feat/x');
const edit = (from, to, tag) => {
  const l = readFileSync(join(repo, 'f.txt'), 'utf8').split('\n');
  for (let i = from; i <= to; i++) l[i - 1] = `${tag} ${i}`;
  writeFileSync(join(repo, 'f.txt'), l.join('\n'));
};
edit(3, 6, 'A');
git(repo, 'commit', '-qam', 'feat: parte A', '-m', 'Refs: ABC-1');
edit(14, 17, 'B');
git(repo, 'commit', '-qam', 'feat: parte B', '-m', 'Refs: ABC-2');
// a correção de agora mexe nas linhas de B
edit(15, 15, 'B corrigida');
git(repo, 'add', 'f.txt');
const subjects = () => git(repo, 'log', '--format=%s', 'main..HEAD').trim().split('\n');

await t.ev(`window.gitNexus.addRepositoryPath(${lit(repo)})`);
await t.ev('location.reload()');
await t.until(`document.querySelectorAll('li.repo').length >= 1`, 20000);
await t.until(`[...document.querySelectorAll('li.repo')].every((r) => !/carregando/i.test(r.textContent))`, 30000);
await t.ev(`document.querySelector('li.repo .repo__btns button').click()`);
await t.until(`document.querySelector('[data-testid="fixup-toggle"]')`, 20000);
await t.until(`!document.querySelector('.rv__btns button')?.disabled`, 15000);
await sleep(800);
const P = '.core__pane:not([style*="display: none"]) ';
const tid = (id) => `document.querySelector(${lit(`${P}[data-testid="${id}"]`)})`;
const submit = () => t.ev(`(() => { const b = ${tid('commit-submit')}; return { text: b.textContent.trim(), disabled: b.disabled }; })()`);
const candidates = () => t.ev(`[...document.querySelectorAll(${lit(P + '[data-testid="fixup-candidate"]')})].map((e) => e.querySelector('.fx__subj').textContent.trim() + (e.getAttribute('aria-selected') === 'true' ? '*' : ''))`);
const pickCandidate = (subject) => t.ev(`[...document.querySelectorAll(${lit(P + '[data-testid="fixup-candidate"]')})].find((e) => e.querySelector('.fx__subj').textContent.trim() === ${lit(subject)}).click()`);

// --- ligar o modo fixup: lista e sugestão ---------------------------------------------------------------------------------------------
await t.ev(`${tid('fixup-toggle')}.click()`);
await t.until(`document.querySelectorAll(${lit(P + '[data-testid="fixup-candidate"]')}).length === 2`, 15000);
t.check('lista só os commits ainda não enviados, do mais novo ao mais antigo', JSON.stringify((await candidates()).map((c) => c.replace(/\*$/, ''))) === JSON.stringify(['feat: parte B', 'feat: parte A']), await candidates());
t.check('sugere e já escolhe o commit que escreveu as linhas alteradas (B)', (await candidates())[0] === 'feat: parte B*' && /Sugerido/.test(await t.text(P + '[data-testid="fixup-suggestion"]')), await candidates());
t.check('os campos do commit comum somem no fixup! (não leva mensagem)', (await t.count(P + '[data-focus="commit-subject"]')) === 0);
let b = await submit();
t.check('o botão vira "Commitar como fixup!"', /Commitar como fixup!/.test(b.text) && !b.disabled, b);
await t.shot('fixup-escolher');

// --- commitar --------------------------------------------------------------------------------------------------------------------------
await t.ev(`${tid('commit-submit')}.click()`);
await t.until(`/fixup! .* criado/.test(document.querySelector(${lit(P + '.cf__out')})?.textContent ?? '')`, 15000);
t.check('criou o commit "fixup! feat: parte B"', subjects()[0] === 'fixup! feat: parte B', subjects());
await t.until(tid('autosquash-bar'), 10000);
t.check('a barra avisa do fixup pendente', /1 commit\(s\) fixup!/.test(await t.text(P + '[data-testid="autosquash-bar"]')));

// --- selo no grafo -------------------------------------------------------------------------------------------------------------------
await t.ev(`document.querySelector(${lit(P + '[data-view="graph"]')}).click()`);
await t.until(`document.querySelector(${lit(P + '[data-testid="gv-fixup"]')})`, 15000);
const shortB = git(repo, 'rev-parse', '--short=7', 'HEAD~1').trim();
const badge = await t.text(P + '[data-testid="gv-fixup"]');
t.check('o grafo mostra o selo "fixup de <hash de B>"', badge.includes(`fixup de ${shortB}`), [badge, shortB]);
await t.shot('fixup-grafo');
await t.ev(`document.querySelector(${lit(P + '[data-view="repo"]')})?.click()`);
await t.until(tid('autosquash-open'), 10000);

// --- juntar agora ---------------------------------------------------------------------------------------------------------------------
await t.ev(`${tid('autosquash-open')}.click()`);
await t.until(`document.querySelector('[data-testid="autosquash-dialog"]')`, 10000);
const dlg = await t.text('[data-testid="autosquash-dialog"]');
t.check('a prévia mostra B recebendo o fixup! (o trecho começa no alvo mais antigo: A fica fora)', /feat: parte B[\s\S]*fixup!/.test(dlg) && !/parte A/.test(dlg), dlg);
t.check('sem commit enviado no trecho, não pede confirmação', (await t.count('[data-testid="autosquash-published"]')) === 0);
await t.shot('fixup-juntar');
const fileBefore = readFileSync(join(repo, 'f.txt'), 'utf8');
await t.ev(`document.querySelector('[data-testid="autosquash-run"]').click()`);
await t.until(`!document.querySelector('[data-testid="autosquash-dialog"]')`, 20000);
t.check('juntou: o fixup! sumiu e sobraram B e A', JSON.stringify(subjects()) === JSON.stringify(['feat: parte B', 'feat: parte A']), subjects());
t.check('a correção entrou em B (o arquivo final é o mesmo)', git(repo, 'show', 'HEAD:f.txt') === fileBefore && /B corrigida 15/.test(git(repo, 'show', 'HEAD:f.txt')));
t.check('A não mudou', !/B corrigida/.test(git(repo, 'show', 'HEAD~1:f.txt')));
t.check('ficou o backup do rebase', /refs\/gitnexus\/rebase-backup\/feat\/x\//.test(git(repo, 'for-each-ref', '--format=%(refname)', 'refs/gitnexus/rebase-backup')));
await t.until(`!${tid('autosquash-bar')}`, 10000);

// --- amend!: troca só a mensagem de A ---------------------------------------------------------------------------------------------------
await t.ev(`${tid('fixup-kind-amend')}.click()`);
await sleep(300);
await t.until(`document.querySelectorAll(${lit(P + '[data-testid="fixup-candidate"]')}).length === 2`, 10000);
await pickCandidate('feat: parte A');
await sleep(400);
await t.until(`document.querySelector(${lit(P + '[data-focus="commit-subject"]')})`, 5000);
t.check('no amend! os campos voltam, começando pelo assunto do alvo', (await t.ev(`document.querySelector(${lit(P + '[data-focus="commit-subject"]')}).value`)) === 'parte A', await t.ev(`document.querySelector(${lit(P + '[data-focus="commit-subject"]')}).value`));
await t.ev(`(() => { const set = (el, v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); }; set(document.querySelector(${lit(P + '[data-focus="commit-subject"]')}), 'parte A, com nome melhor'); const tk = [...document.querySelectorAll(${lit(P + '.cf input')})].find((i) => i.placeholder && /ABC|ticket/i.test(i.placeholder)); if (tk) set(tk, 'ABC-1'); })()`);
await sleep(400);
b = await submit();
t.check('amend! sem stage pode commitar (só troca a mensagem)', /Commitar como amend!/.test(b.text) && !b.disabled, b);
await t.ev(`${tid('commit-submit')}.click()`);
await t.until(`/amend! .* criado/.test(document.querySelector(${lit(P + '.cf__out')})?.textContent ?? '')`, 15000);
t.check('criou "amend! feat: parte A" com a mensagem nova no corpo', subjects()[0] === 'amend! feat: parte A' && /feat: parte A, com nome melhor/.test(git(repo, 'log', '-1', '--format=%b')), git(repo, 'log', '-1', '--format=%B'));
await t.until(tid('autosquash-open'), 10000);
await t.ev(`${tid('autosquash-open')}.click()`);
await t.until(`document.querySelector('[data-testid="autosquash-dialog"]')`, 10000);
t.check('a prévia mostra a mensagem nova', /Nova mensagem:\s*feat: parte A, com nome melhor/.test(await t.text('[data-testid="autosquash-dialog"]')));
await t.ev(`document.querySelector('[data-testid="autosquash-run"]').click()`);
await t.until(`!document.querySelector('[data-testid="autosquash-dialog"]')`, 20000);
t.check('juntou o amend!: A tem a mensagem nova', JSON.stringify(subjects()) === JSON.stringify(['feat: parte B', 'feat: parte A, com nome melhor']), subjects());

// --- commit enviado pede confirmação ----------------------------------------------------------------------------------------------------
edit(1, 1, 'na base');
git(repo, 'add', 'f.txt');
await t.ev(`${tid('fixup-kind-fixup')}.click()`);
const reloadBtn = `[...document.querySelectorAll(${lit(P + '[data-testid="repo-actions"] button')})].find((x) => (x.getAttribute('aria-label') ?? '').startsWith('Recarregar'))`;
await t.until(`!${reloadBtn}.disabled`, 15000);
await t.ev(`${reloadBtn}.click()`);
await t.until(`![...document.querySelectorAll(${lit(P + '.cf small')})].some((x) => /Faça stage/.test(x.textContent))`, 15000);
await t.until(`${tid('fixup-all')}`, 10000);
await t.ev(`${tid('fixup-all')}.click()`);
await t.until(`[...document.querySelectorAll(${lit(P + '[data-testid="fixup-candidate"]')})].some((e) => /init/.test(e.textContent))`, 10000);
await pickCandidate('init');
await t.until(tid('fixup-published'), 5000);
b = await submit();
t.check('commit enviado: avisa do push --force e só libera com a confirmação', /push --force/.test(await t.text(P + '[data-testid="fixup-published"]')) && b.disabled, b);
await t.ev(`${tid('fixup-published-ok')}.click()`);
await t.until(`!${tid('commit-submit')}.disabled`, 10000);
t.check('confirmado, o botão libera', (await submit()).disabled === false, [await submit(), await t.ev(`${tid('fixup-published-ok')}.checked`), await t.ev(`[...document.querySelectorAll(${lit(P + '.cf small')})].map((x) => x.textContent.trim())`), await t.ev(`document.querySelector(${lit(P + '.cf__out')})?.textContent ?? ''`)]);
await t.ev(`${tid('fixup-toggle')}.click()`);
await sleep(300);

// --- paleta -------------------------------------------------------------------------------------------------------------------------------
await t.key('k', 2);
await t.until(`document.querySelector('.cp__input')`, 5000);
await t.ev(`(() => { const i = document.querySelector('.cp__input'); i.value = 'Commit como fixup'; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
await sleep(400);
await t.key('Enter');
await sleep(700);
t.check('a paleta ("Commit como fixup…") liga o modo fixup', (await t.ev(`${tid('fixup-toggle')}.checked`)) === true);

const appErrors = t.errors().filter((e) => !/favicon|Failed to fetch|ERR_CONNECTION|Failed to load resource|A listener indicated an asynchronous response/.test(String(e)));
t.check('sem erro no console', appErrors.length === 0, appErrors);
t.close();
