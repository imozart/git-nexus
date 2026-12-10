// Worktrees com interface (issue #302), com Git de verdade, em pastas com espaço e acento: a lista bate com o `git worktree list` (principal, branch,
// alterações, bloqueado, pasta ausente); "Novo worktree…" sugere a pasta ao lado, recusa caminho dentro do repositório e cria; bloquear com motivo
// segura a remoção; remover com alterações mostra o que se perde antes; a limpeza de entradas órfãs mostra a lista antes; o seletor de branch
// marca a branch aberta em outra pasta e leva até lá em vez de falhar; a tela em inglês.
import { existsSync, mkdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { connect, git, mkRepo, sleep, tmpRoot, lit } from '../lib.mjs';

const OUT = process.argv[2];
const report = {};
process.on('exit', () => console.log(JSON.stringify(report, null, 2)));
const t = await connect(OUT, report);
await t.ev(`localStorage.setItem('gitnexus.locale', 'pt-BR')`);
await t.ev(`localStorage.setItem('gitnexus.autoFetch', '0')`);
await t.ev(`localStorage.removeItem('gitnexus.worktreeBase')`);

const root = join(realpathSync.native(tmpRoot('gn-wt-')), 'pasta com espaço e ação'); // o nome longo (o TEMP pode vir em 8.3)
mkdirSync(root, { recursive: true });
const repo = mkRepo(root, 'loja', { files: { 'a.txt': 'a\n', '.gitignore': 'build/\n' } });
git(repo, 'branch', 'feat/login');
git(repo, 'branch', 'hotfix');
const hot = join(root, 'loja-hotfix ção');
git(repo, 'worktree', 'add', '-q', hot, 'hotfix');
const gitList = () => git(repo, 'worktree', 'list', '--porcelain');
const norm = (p) => p.replace(/\\/g, '/').toLowerCase();

await t.ev(`window.gitNexus.addRepositoryPath(${lit(repo)})`);
await t.ev('location.reload()');
await t.need(`document.querySelectorAll('li.repo').length >= 1`, 20000);
await t.need(`[...document.querySelectorAll('li.repo')].every((r) => !/carregando/i.test(r.textContent))`, 30000);
const P = '.core__pane:not([style*="display: none"]) ';
const qs = (sel) => `document.querySelector(${lit(P + sel)})`;
const tid = (id) => qs(`[data-testid="${id}"]`);
const dtid = (id) => `document.querySelector('[data-testid="${id}"]')`;
const setInput = (expr, v) => t.ev(`(() => { const el = ${expr}; el.value = ${lit(v)}; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); })()`);
const item = (branch) => `[...document.querySelectorAll(${lit(P + '[data-testid="wt-item"]')})].find((e) => e.dataset.branch === ${lit(branch)})`;
const itemBtn = (branch, id) => `${item(branch)}?.querySelector('[data-testid="${id}"]')`;
const dialogBtn = (label) => `[...document.querySelectorAll('.dlg__btns button')].find((b) => b.textContent.trim() === ${lit(label)})`;
const count = () => t.ev(`document.querySelectorAll(${lit(P + '[data-testid="wt-item"]')}).length`);

/** Da tela inicial até Ferramentas > Worktrees. */
async function openPanel() {
  await t.need(`document.querySelectorAll('li.repo').length >= 1`, 20000);
  await t.need(`[...document.querySelectorAll('li.repo')].every((r) => !/carregando|loading/i.test(r.textContent))`, 30000);
  await t.ev(`document.querySelector('li.repo[data-repo="loja"] .repo__btns button').click()`);
  await t.need(`document.querySelector('[data-testid="repo-views"]')`, 20000);
  await sleep(400);
  await t.ev(`${qs('[data-view="tools"]')}.click()`);
  await t.need(qs('[data-testid="tools-nav"] [data-tool="worktrees"]'), 10000);
  await t.ev(`${qs('[data-testid="tools-nav"] [data-tool="worktrees"]')}.click()`);
  await t.need(`document.querySelectorAll(${lit(P + '[data-testid="wt-item"]')}).length >= 1 && !${qs('[data-testid="wt-new"]')}?.disabled`, 15000);
}
await openPanel();
await t.need(`document.querySelectorAll(${lit(P + '[data-testid="wt-item"]')}).length === 2`, 15000);

// --- a lista ----------------------------------------------------------------------------------------------------------------------------------------------------------
const paths = await t.ev(`[...document.querySelectorAll(${lit(P + '[data-testid="wt-path"]')})].map((e) => e.textContent.trim())`);
t.check('a lista bate com o git (principal primeiro, a outra com espaço e acento)', norm(paths[0]) === norm(repo) && norm(paths[1]) === norm(hot), paths);
t.check('a principal vem marcada e sem Remover/Mover', await t.ev(`!!${item('main')}?.querySelector('.gn-badge') && !${itemBtn('main', 'wt-remove')} && !${itemBtn('main', 'wt-move')}`));
t.check('o item tem nome acessível com o estado', /hotfix.*Limpo/.test(await t.ev(`${item('hotfix')}.getAttribute('aria-label')`)));
writeFileSync(join(hot, 'a.txt'), 'mexido\n');
writeFileSync(join(hot, 'novo.txt'), 'n\n');
mkdirSync(join(hot, 'build'));
writeFileSync(join(hot, 'build', 'out.js'), 'x');
await t.ev(`${tid('wt-reload')}.click()`);
await t.need(`${itemBtn('hotfix', 'wt-changes')}?.textContent.includes('2 alterações')`, 10000);
t.check('mostra as alterações do worktree', true);
await t.shot('worktrees-lista');


// --- novo worktree ------------------------------------------------------------------------------------------------------------------------------------------------
await t.ev(`${tid('wt-new')}.click()`);
await t.need(dtid('wt-add'), 8000);
await setInput(dtid('wt-add-name'), 'feat/pagamento');
await sleep(500);
const suggested = await t.ev(`${dtid('wt-add-path')}.value`);
t.check('sugere a pasta ao lado do repositório, com o nome da branch', norm(suggested) === norm(join(root, 'loja-feat-pagamento')), suggested);
await setInput(dtid('wt-add-path'), join(repo, 'dentro'));
await t.need(`/dentro do repositório/.test(${dtid('wt-add-path-msg')}.textContent)`, 8000);
t.check('caminho dentro do repositório: erro em texto e Criar desabilitado', await t.ev(`${dtid('wt-add-go')}.disabled && ${dtid('wt-add-path')}.getAttribute('aria-invalid') === 'true'`));
await setInput(dtid('wt-add-path'), suggested);
await t.ev(`${dtid('wt-add-open')}.click()`); // fica nesta aba
await t.need(`!${dtid('wt-add-go')}.disabled`, 8000);
await t.shot('worktrees-novo');
await t.ev(`${dtid('wt-add-go')}.click()`);
await t.need(`document.querySelectorAll(${lit(P + '[data-testid="wt-item"]')}).length === 3`, 15000);
t.check('criou de verdade (git worktree list) com a branch nova', /branch refs\/heads\/feat\/pagamento/.test(gitList()) && existsSync(join(root, 'loja-feat-pagamento', 'a.txt')));
t.check('avisa o que fez', /Worktree criado/.test(await t.text(P + '[data-testid="wt-done"]')));

// --- bloquear ----------------------------------------------------------------------------------------------------------------------------------------------------
await t.ev(`${itemBtn('feat/pagamento', 'wt-lock')}.click()`);
await t.need(dtid('wt-lock-dialog'), 8000);
await setInput(dtid('wt-field-input'), 'disco externo');
await t.ev(`${dtid('wt-field-go')}.click()`);
await t.need(`!!${itemBtn('feat/pagamento', 'wt-locked')}`, 10000);
t.check('bloqueado com o motivo (git worktree list)', /locked disco externo/.test(gitList()));
t.check('bloqueado: Remover e Mover desabilitados', await t.ev(`${itemBtn('feat/pagamento', 'wt-remove')}.disabled && ${itemBtn('feat/pagamento', 'wt-move')}.disabled`));
await t.ev(`${itemBtn('feat/pagamento', 'wt-unlock')}.click()`);
await t.need(`!${itemBtn('feat/pagamento', 'wt-locked')}`, 10000);
t.check('desbloqueou', !/locked/.test(gitList()));

// --- remover com alterações ----------------------------------------------------------------------------------------------------------------------------------------
await t.ev(`${itemBtn('hotfix', 'wt-remove')}.click()`);
await t.need(dtid('wt-rm-list'), 8000);
const lost = await t.ev(`${dtid('wt-rm-list')}.textContent`);
t.check('a prévia mostra o que se perde (alterado, novo e ignorado)', /M a\.txt/.test(lost) && /\?\? novo\.txt/.test(lost) && /!! build\//.test(lost), lost);
t.check('o botão diz que perde as alterações', await t.ev(`!!${dialogBtn('Remover e perder as alterações')}`));
await t.shot('worktrees-remover');
await t.ev(`[...document.querySelectorAll('.dlg__btns button')].find((b) => /Cancelar/.test(b.textContent)).click()`);
await sleep(300);
t.check('cancelar não remove nada', existsSync(join(hot, 'novo.txt')));
await t.ev(`${itemBtn('hotfix', 'wt-remove')}.click()`);
await t.need(dtid('wt-rm-list'), 8000);
await t.ev(`${dialogBtn('Remover e perder as alterações')}.click()`);
await t.need(`document.querySelectorAll(${lit(P + '[data-testid="wt-item"]')}).length === 2`, 15000);
t.check('removeu a pasta e o registro', !existsSync(hot) && !/hotfix/.test(gitList()));
t.check('a branch continua', /hotfix/.test(git(repo, 'branch', '--list', 'hotfix')));

// --- pasta apagada fora do Git e limpeza ---------------------------------------------------------------------------------------------------------------------------
rmSync(join(root, 'loja-feat-pagamento'), { recursive: true, force: true });
await t.ev(`${tid('wt-reload')}.click()`);
await t.need(`!!${itemBtn('feat/pagamento', 'wt-missing')}`, 10000);
t.check('pasta ausente aparece marcada, sem Abrir', await t.ev(`${itemBtn('feat/pagamento', 'wt-open')}.disabled`));
await t.need(`!${tid('wt-prune')}.disabled`, 5000);
await t.ev(`${tid('wt-prune')}.click()`);
await t.need(`document.querySelector('.dlg__body')`, 8000);
t.check('a limpeza mostra antes o que sai', /loja-feat-pagamento/.test(await t.text('.dlg__body')));
await t.ev(`[...document.querySelectorAll('.dlg__btns button')].find((b) => /Limpar entradas/.test(b.textContent)).click()`);
await t.need(`document.querySelectorAll(${lit(P + '[data-testid="wt-item"]')}).length === 1`, 15000);
t.check('podou só a órfã', (gitList().match(/^worktree /gm) ?? []).length === 1);

// --- seletor de branch: branch aberta em outra pasta ----------------------------------------------------------------------------------------------------------------
const loginDir = join(root, 'loja-login');
git(repo, 'worktree', 'add', '-q', loginDir, 'feat/login');
await t.ev(`document.querySelector(${lit(P + '.bp__btn')}).click()`);
await t.need(`document.querySelector('.bp__panel .bp__row')`, 8000);
const row = `[...document.querySelectorAll('.bp__row')].find((r) => r.dataset.branch === 'local:feat/login')`;
await t.need(`!!${row}?.querySelector('[data-testid="bp-worktree"]')`, 8000);
t.check('a branch aberta em outro worktree vem marcada', true);
await t.ev(`${row}.click()`);
await t.need(`document.querySelector('.bp__fly')`, 5000);
const fly = await t.text('.bp__fly');
t.check('o menu dela leva à pasta (em vez de checkout) e não deixa excluir', /Abrir a pasta onde ela está/.test(fly) && !/^Checkout/m.test(fly), fly);
await t.shot('worktrees-seletor');
await t.ev(`[...document.querySelectorAll('.bp__fitem')].find((b) => /Abrir a pasta onde ela está/.test(b.textContent)).click()`);
await t.need(`document.querySelectorAll('[data-testid="repo-views"]').length >= 2 || [...document.querySelectorAll('.tab, [role="tab"]')].some((x) => /loja-login/.test(x.textContent))`, 15000);
t.check('abriu a pasta do worktree numa aba (catalogada)', await t.ev(`(async () => (await window.gitNexus.getKnownRepositories()).some((r) => /loja-login/.test(r.path)))()`));
t.check('o repositório original continua em main', git(repo, 'symbolic-ref', '--short', 'HEAD').trim() === 'main');

// --- tela em inglês ------------------------------------------------------------------------------------------------------------------------------------------------
await t.ev(`localStorage.setItem('gitnexus.locale', 'en')`);
await t.ev('location.reload()');
await openPanel();
t.check('em inglês: New worktree…, Clean up orphan entries, Open in GitNexus', /New worktree/.test(await t.text(P + '[data-testid="wt-new"]')) && /Clean up orphan entries/.test(await t.text(P + '[data-testid="wt-prune"]')) && /Open in GitNexus/.test(await t.text(P + '[data-testid="wt-open"]')));
await t.shot('worktrees-en');
const appErrors = t.errors().filter((e) => !/favicon|Failed to fetch|ERR_CONNECTION|Failed to load resource/.test(String(e)));
t.check('sem erros no console', appErrors.length === 0, appErrors);
t.close();
