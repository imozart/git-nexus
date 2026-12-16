// Stash com recuperação e prévia (issue #301), com Git de verdade: excluir mostra o resumo e avisa que dá para desfazer; a operação aparece em
// Operações e "Recuperar stash" devolve o mesmo stash; "Recuperar apagado…" acha um stash apagado pelo terminal; aplicar com alteração local no caminho
// abre a prévia com o bloqueio; com o código mudado, a prévia aponta o conflito e "Aplicar em nova branch" resolve; o selo de idade e o filtro.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { connect, git, mkRepo, sleep, tmpRoot, lit } from '../lib.mjs';

const OUT = process.argv[2];
const report = {};
process.on('exit', () => console.log(JSON.stringify(report, null, 2)));
const t = await connect(OUT, report);
await t.ev(`localStorage.setItem('gitnexus.locale', 'pt-BR')`);
await t.ev(`localStorage.setItem('gitnexus.autoFetch', '0')`);

const root = tmpRoot('gn-str-');
const repo = mkRepo(root, 'gaveta', { files: { 'a.txt': '1\n2\n3\n', 'b.txt': 'b\n' } });
const stash = (msg, files, { date } = {}) => {
  for (const [f, c] of Object.entries(files)) writeFileSync(join(repo, f), c);
  if (date) process.env.GIT_COMMITTER_DATE = process.env.GIT_AUTHOR_DATE = date;
  git(repo, 'stash', 'push', '-q', '-m', msg);
  delete process.env.GIT_COMMITTER_DATE;
  delete process.env.GIT_AUTHOR_DATE;
};
const old = new Date(Date.now() - 45 * 86400_000).toISOString();
stash('ajuste antigo', { 'b.txt': 'b velho\n' }, { date: old });
stash('apagado no terminal', { 'b.txt': 'b terminal\n' });
git(repo, 'stash', 'drop', '-q'); // apagado por fora: só o fsck acha
stash('conflita com o commit', { 'a.txt': '1\nstash\n3\n' });
stash('tela de login', { 'a.txt': '1\nlogin\n3\n', 'b.txt': 'b login\n' });
writeFileSync(join(repo, 'a.txt'), '1\ncommit\n3\n'); // o código muda embaixo dos stashes que mexem em a.txt
git(repo, 'commit', '-qam', 'muda a linha 2');
const stashes = () => git(repo, 'stash', 'list', '--format=%s').trim().split('\n').filter(Boolean);

await t.ev(`window.gitNexus.addRepositoryPath(${lit(repo)})`);
await t.ev('location.reload()');
await t.until(`document.querySelectorAll('li.repo').length >= 1`, 20000);
await t.until(`[...document.querySelectorAll('li.repo')].every((r) => !/carregando/i.test(r.textContent))`, 30000);
const P = '.core__pane:not([style*="display: none"]) ';
const qs = (sel) => `document.querySelector(${lit(P + sel)})`;
const tid = (id) => qs(`[data-testid="${id}"]`);
const dtid = (id) => `document.querySelector('[data-testid="${id}"]')`;
await t.ev(`document.querySelector('li.repo .repo__btns button').click()`);
await t.until(`document.querySelector('[data-testid="repo-views"]')`, 20000);
await sleep(400);
await t.ev(`${qs('[data-view="tools"]')}.click()`);
await t.until(qs('[data-testid="tools-nav"]'), 10000);
await t.ev(`${qs('[data-testid="tools-nav"] [data-tool="stash"]')}.click()`);
await t.until(`document.querySelectorAll(${lit(P + '.st .item')}).length === 3`, 15000);
const items = () => t.ev(`[...document.querySelectorAll(${lit(P + '.st .item__name')})].map((e) => e.textContent.trim())`);
const pick = async (name) => {
  await t.ev(`[...document.querySelectorAll(${lit(P + '.st .item')})].find((e) => e.querySelector('.item__name').textContent.trim() === ${lit(name)}).click()`);
  await sleep(500);
};
const btn = (label) => `[...document.querySelectorAll(${lit(P + '.st__actions button')})].find((b) => (b.textContent.trim() || b.getAttribute('aria-label') || '').startsWith(${lit(label)}))`;
const dialogBtn = (label) => `[...document.querySelectorAll('.dlg__btns button')].find((b) => b.textContent.trim() === ${lit(label)})`;

t.check('a lista tem os três stashes', (await items()).length === 3, await items());
t.check('o stash com mais de 30 dias tem o selo de idade', (await t.ev(`[...document.querySelectorAll(${lit(P + '.st .item')})].filter((e) => e.querySelector('[data-testid="stash-old"]')).map((e) => e.querySelector('.item__name').textContent.trim()).join()`)) === 'ajuste antigo');

// --- excluir com resumo e desfazer em Operações ---------------------------------------------------------------------------------------
await pick('tela de login');
await t.ev(`${btn('Excluir')}.click()`);
await t.until(`document.querySelector('.dlg__body')`, 8000);
const body = await t.text('.dlg__body');
t.check('a confirmação mostra o resumo (arquivos, linhas, dias, branch)', /2 arquivo\(s\), \+2 −2 linhas, de há 0 dia\(s\), na branch main/.test(body), body);
t.check('a confirmação avisa que dá para desfazer em Operações', /Dá para desfazer/.test(body) && /Operações/.test(body));
await t.shot('stash-excluir-resumo');
await t.ev(`${dialogBtn('Excluir')}.click()`);
await t.until(`document.querySelectorAll(${lit(P + '.st .item')}).length === 2`, 10000);
t.check('excluiu de verdade (git stash list)', !stashes().includes('On main: tela de login'), stashes());

await t.ev(`${qs('[data-testid="tools-nav"] [data-tool="ops"]')}.click()`);
await t.until(qs('[data-testid="op-stash-restore"]'), 10000);
t.check('a exclusão aparece em Operações com "Recuperar stash"', /tela de login/.test(await t.text(P + '.ops')));
await t.ev(`${qs('[data-testid="op-stash-restore"]')}.click()`);
await t.until(`document.querySelector('.dlg__body')`, 8000);
t.check('a confirmação de recuperar fala do stash e não do HEAD', /Recuperar este stash\?/.test(await t.text('.dlg__body')) && !/Dá para refazer/.test(await t.text('.dlg__body')));
await t.ev(`${dialogBtn('Recuperar stash')}.click()`);
await sleep(1500);
t.check('o stash voltou com o mesmo nome', stashes().includes('On main: tela de login'), stashes());

// --- recuperar o apagado no terminal --------------------------------------------------------------------------------------------------
await t.ev(`${qs('[data-testid="tools-nav"] [data-tool="stash"]')}.click()`);
await t.until(`document.querySelectorAll(${lit(P + '.st .item')}).length === 3`, 15000);
await t.ev(`${tid('stash-recover-open')}.click()`);
await t.until(`${dtid('stash-rec-count')} && /Encontrados/.test(${dtid('stash-rec-count')}.textContent)`, 20000);
const recText = await t.text('[data-testid="stash-recover"]');
t.check('"Recuperar apagado…" acha o stash apagado no terminal', /apagado no terminal/.test(recText), recText);
t.check('e é honesto sobre o git gc', /git gc/.test(recText));
await t.shot('stash-recuperar-apagado');
await t.ev(`[...document.querySelectorAll('[data-testid="stash-rec-entry"]')].find((e) => /apagado no terminal/.test(e.textContent)).querySelector('[data-testid="stash-rec-go"]').click()`);
await t.until(`!document.querySelector('[data-testid="stash-recover"]')`, 10000);
await t.until(`document.querySelectorAll(${lit(P + '.st .item')}).length === 4`, 10000);
t.check('o apagado voltou à lista', stashes().some((s) => /apagado no terminal/.test(s)), stashes());

// --- prévia: alteração local no caminho bloqueia --------------------------------------------------------------------------------------
writeFileSync(join(repo, 'b.txt'), 'mexido aqui\n');
await pick('tela de login');
await t.ev(`${btn('Aplicar e remover')}.click()`);
await t.until(dtid('stash-preview'), 10000);
t.check('com b.txt alterado aqui, a prévia mostra o bloqueio', /b\.txt/.test(await t.text('[data-testid="stash-pv-local"]')));
t.check('e os botões de aplicar ficam desligados', (await t.ev(`${dtid('stash-pv-apply')}.disabled && ${dtid('stash-pv-keep')}.disabled`)) === true);
await t.ev(`document.querySelector('[data-testid="stash-preview"] [data-cancel]').click()`);
git(repo, 'checkout', '--', 'b.txt');
await sleep(600);

// --- prévia: conflito previsto, e aplicar em nova branch -----------------------------------------------------------------------------
await pick('conflita com o commit');
await t.ev(`${btn('Aplicar e remover')}.click()`);
await t.until(dtid('stash-preview'), 10000);
t.check('a prévia aponta a.txt em conflito (o código mudou)', /a\.txt/.test(await t.text('[data-testid="stash-pv-conflicts"]')));
await t.shot('stash-previa-conflito');
await t.ev(`(() => { const i = document.querySelector('[data-testid="stash-pv-branch"]'); i.value = 'retomar-stash'; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
await t.ev(`${dtid('stash-pv-tobranch')}.click()`);
await t.until(`/retomar-stash/.test(${qs('.st .ok')}?.textContent ?? '')`, 10000);
t.check('criou a branch com o stash aplicado, sem conflito', git(repo, 'branch', '--show-current').trim() === 'retomar-stash' && git(repo, 'show', 'HEAD:a.txt') !== undefined && /stash/.test(git(repo, 'diff')));
t.check('e o stash saiu da lista', !stashes().some((s) => /conflita/.test(s)), stashes());

// --- filtro ------------------------------------------------------------------------------------------------------------------------
git(repo, 'checkout', '-q', '--', '.');
git(repo, 'checkout', '-q', 'main');
writeFileSync(join(repo, 'b.txt'), 'quarto\n');
git(repo, 'stash', 'push', '-q', '-m', 'quarto');
await t.ev(`${qs('[data-testid="tools-nav"] [data-tool="ops"]')}.click()`);
await sleep(500);
await t.ev(`${qs('[data-testid="tools-nav"] [data-tool="stash"]')}.click()`);
await t.until(tid('stash-filter'), 10000);
await t.ev(`(() => { const i = ${tid('stash-filter')}; i.value = 'login'; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
await sleep(300);
t.check('o filtro deixa só o que combina', JSON.stringify(await items()) === JSON.stringify(['tela de login']), await items());

const appErrors = t.errors().filter((e) => !/favicon|Failed to fetch|ERR_CONNECTION|Failed to load resource|A listener indicated an asynchronous response/.test(String(e)));
t.check('sem erro no console', appErrors.length === 0, appErrors);
t.close();
