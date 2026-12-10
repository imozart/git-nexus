// Ferramentas > Resoluções gravadas (issue #305), com Git de verdade: lista o rr-cache (resolvida × pendente, arquivo quando o Git sabe, data, prévia),
// liga o autoupdate, reaplica, esquece uma (o conflito volta pendente), poda as antigas com a contagem antes e esquece todas com confirmação.
import { readdirSync, readFileSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { connect, git, mkRepo, sleep, tmpRoot, lit } from '../lib.mjs';

const OUT = process.argv[2];
const report = {};
process.on('exit', () => console.log(JSON.stringify(report, null, 2)));
const t = await connect(OUT, report);
await t.ev(`localStorage.setItem('gitnexus.locale', 'pt-BR')`);
await t.ev(`localStorage.setItem('gitnexus.autoFetch', '0')`);

const root = tmpRoot('gn-rrg-');
const repo = mkRepo(root, 'catalogo', { files: { 'a.txt': 'base a\n', 'b.txt': 'base b\n', 'c.txt': 'base c\n' } });
const tryGit = (...a) => {
  try {
    return git(repo, ...a);
  } catch (e) {
    return String(e.stdout ?? '') + String(e.stderr ?? '');
  }
};
git(repo, 'config', 'rerere.enabled', 'true');
git(repo, 'checkout', '-q', '-b', 'outra');
for (const f of ['a', 'b', 'c']) writeFileSync(join(repo, `${f}.txt`), `outra ${f}\n`);
git(repo, 'commit', '-qam', 'outra');
git(repo, 'checkout', '-q', 'main');
for (const f of ['a', 'b', 'c']) writeFileSync(join(repo, `${f}.txt`), `main ${f}\n`);
git(repo, 'commit', '-qam', 'main');
// grava a resolução de a e b; c fica sem resolução (pendente)
tryGit('merge', 'outra');
writeFileSync(join(repo, 'a.txt'), 'main a\noutra a\n');
writeFileSync(join(repo, 'b.txt'), 'outra b\n');
git(repo, 'add', 'a.txt', 'b.txt');
tryGit('rerere');
git(repo, 'merge', '--abort');
git(repo, 'reset', '-q', '--hard');
const cache = join(repo, '.git', 'rr-cache');
const old = new Date(Date.now() - 90 * 86400_000);
const ids = () => readdirSync(cache);

await t.ev(`window.gitNexus.addRepositoryPath(${lit(repo)})`);
await t.ev('location.reload()');
await t.until(`document.querySelectorAll('li.repo').length >= 1`, 20000);
await t.until(`[...document.querySelectorAll('li.repo')].every((r) => !/carregando/i.test(r.textContent))`, 30000);
const P = '.core__pane:not([style*="display: none"]) ';
const qs = (sel) => `document.querySelector(${lit(P + sel)})`;
const tid = (id) => qs(`[data-testid="${id}"]`);
await t.ev(`document.querySelector('li.repo .repo__btns button').click()`);
await t.until(`document.querySelector('[data-testid="repo-views"]')`, 20000);
await sleep(400);
await t.ev(`${qs('[data-view="tools"]')}.click()`);
await t.until(qs('[data-testid="tools-nav"]'), 10000);
await t.ev(`${qs('[data-testid="tools-nav"] [data-tool="rerere"]')}.click()`);
await t.until(tid('rerere-panel'), 10000);
await t.until(`document.querySelectorAll(${lit(P + '[data-testid="rr-entry"]')}).length === 3`, 15000);

const entries = () => t.ev(`[...document.querySelectorAll(${lit(P + '[data-testid="rr-entry"]')})].map((e) => e.dataset.state + ':' + e.querySelector('[data-testid="rr-files"]').textContent.trim())`);
/** "Recarregar" fica desligado enquanto uma leitura corre: espera liberar antes de clicar (senão o clique se perde e a lista fica a de antes). */
const reloadPanel = async () => {
  await t.until(`${tid('rr-reload')} && !${tid('rr-reload')}.disabled`, 15000);
  await t.ev(`${tid('rr-reload')}.click()`);
  await sleep(150);
  await t.until(`!${tid('rr-reload')}.disabled`, 15000);
};
const done = () => t.ev(`${tid('rr-done')}?.textContent ?? ''`);
const confirm = async (re) => {
  await t.until(`document.querySelector('[role="alertdialog"]')`, 5000);
  const txt = await t.ev(`document.querySelector('[role="alertdialog"]').textContent`);
  await t.ev(`[...document.querySelectorAll('[role="alertdialog"] button')].find((b) => ${re}.test(b.textContent) && !b.hasAttribute('data-cancel')).click()`);
  return txt;
};

// --- a lista ---------------------------------------------------------------------------------------------------------------------------------------------
const list = await entries();
t.check('lista as 3 entradas do rr-cache: 2 resolvidas e 1 pendente', list.filter((x) => x.startsWith('resolved')).length === 2 && list.filter((x) => x.startsWith('pending')).length === 1, list);
t.check('sem conflito aberto, explica que o Git não guarda o nome do arquivo', list.every((x) => /não guarda o nome/.test(x)), list);
t.check('o rerere aparece ligado neste repositório', (await t.ev(`${tid('rr-enabled')}.checked`)) === true);
await t.ev(`${qs('[data-testid="rr-entry"][data-state="resolved"] [data-testid="rr-preview-toggle"]')}.click()`);
await sleep(200);
const prev = await t.ev(`${tid('rr-preview')}?.textContent ?? ''`);
t.check('"Ver" mostra a prévia da resolução (o que entrou com +)', /\+/.test(prev) && /outra/.test(prev), prev);
t.check('o botão da prévia diz se está aberto (aria-expanded)', (await t.ev(`${qs('[data-testid="rr-preview-toggle"][aria-expanded="true"]')} !== null`)) === true);
await t.shot('rerere-lista');

// --- autoupdate -----------------------------------------------------------------------------------------------------------------------------------------
await t.ev(`${tid('rr-autoupdate')}.click()`);
await t.until(`/índice/.test(${tid('rr-done')}?.textContent ?? '')`, 10000);
t.check('"Pôr no índice o que o Git resolveu sozinho" grava rerere.autoupdate no repositório', tryGit('config', '--local', 'rerere.autoupdate').trim() === 'true');

// --- reaplicar: com o conflito aberto, o Git usa as resoluções; o conflito que ainda não tem resolução mostra o arquivo (o Git o lista no MERGE_RR) ----
tryGit('config', '--local', 'rerere.autoupdate', 'false');
tryGit('merge', 'outra');
await reloadPanel();
await t.until(`[...document.querySelectorAll(${lit(P + '[data-testid="rr-files"]')})].some((x) => /c\\.txt/.test(x.textContent))`, 15000);
t.check('com um conflito aberto, a entrada pendente mostra o arquivo (do MERGE_RR)', (await entries()).some((x) => /^pending:c\.txt$/.test(x)), [await entries(), await t.ev(`window.gitNexus.getRerereOverview(${lit(repo)}).then((o) => JSON.stringify(o.entries.map((e) => e.paths)))`), readFileSync(join(repo, '.git', 'MERGE_RR'), 'utf8'), ids(), ids().map((d) => readdirSync(join(cache, d)).join('+'))]);
await t.ev(`${tid('rr-reapply')}.click()`);
await t.until(`/Nenhum conflito|resolvido/.test(${tid('rr-done')}?.textContent ?? '')`, 15000);
t.check('"Reaplicar agora" diz o resultado', /resolvido|Nenhum conflito/.test(await done()), await done());

// --- esquecer uma ---------------------------------------------------------------------------------------------------------------------------------------
const before = ids().length;
t.check('o botão "Esquecer" tem nome acessível', (await t.ev(`${tid('rr-forget')}?.getAttribute('aria-label') ?? ''`)).startsWith('Esquecer a resolução gravada'));
await t.ev(`${qs('[data-testid="rr-entry"][data-state="resolved"] [data-testid="rr-forget"]')}.click()`);
await t.until(`/esquecida/.test(${tid('rr-done')}?.textContent ?? '')`, 10000);
t.check('"Esquecer" apaga só aquela resolução', ids().length === before - 1, [before, ids().length]);
git(repo, 'merge', '--abort');
git(repo, 'reset', '-q', '--hard');

// --- podar: com a contagem antes ------------------------------------------------------------------------------------------------------------------------
for (const id of ids()) for (const f of readdirSync(join(cache, id))) utimesSync(join(cache, id, f), old, old);
await reloadPanel();
await t.until(`/Podar antigas \\([1-9]/.test(${tid('rr-prune')}.textContent)`, 10000);
const n = Number((await t.ev(`${tid('rr-prune')}.textContent`)).match(/\((\d+)\)/)[1]);
await t.ev(`${tid('rr-prune')}.click()`);
const askPrune = await confirm(/Podar/);
t.check('podar pede confirmação com a contagem e os dias', new RegExp(`Podar ${n} resolu`).test(askPrune) && /60 dias/.test(askPrune) && /15 dias/.test(askPrune), askPrune);
await t.until(`/antiga\\(s\\) apagada/.test(${tid('rr-done')}?.textContent ?? '')`, 15000);
t.check('e apaga o que disse que ia apagar', new RegExp(`^${n} `).test(await done()) && ids().length === 0, [n, await done(), ids()]);

// --- esquecer todas -------------------------------------------------------------------------------------------------------------------------------------
tryGit('merge', 'outra');
for (const f of ['a', 'b']) writeFileSync(join(repo, `${f}.txt`), `junto ${f}\n`);
git(repo, 'add', 'a.txt', 'b.txt');
tryGit('rerere');
git(repo, 'merge', '--abort');
git(repo, 'reset', '-q', '--hard');
await reloadPanel();
await t.until(`document.querySelectorAll(${lit(P + '[data-testid="rr-entry"]')}).length === 3`, 15000);
await t.ev(`${tid('rr-forget-all')}.click()`);
const askAll = await confirm(/Esquecer todas/);
t.check('"Esquecer todas" pede confirmação com a contagem', /Esquecer as 3 resoluções/.test(askAll) && /Não dá para desfazer/.test(askAll), askAll);
await t.until(tid('rr-empty'), 10000);
t.check('e a lista fica vazia', ids().length === 0);
await t.shot('rerere-vazio');

const appErrors = t.errors().filter((e) => !/favicon|Failed to fetch|ERR_CONNECTION|Failed to load resource|A listener indicated an asynchronous response/.test(String(e)));
t.check('sem erro no console', appErrors.length === 0, appErrors);
t.close();
