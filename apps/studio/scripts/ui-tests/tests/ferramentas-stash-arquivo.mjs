// Ferramentas › Stash e Arquivo no estilo novo (#415, parte 2). Stash: o formulário atrás de "Guardar alterações", cartões com ref, branch e idade, o aviso
// do stash antigo, o detalhe com "escolha o que trazer" (aplicar só parte), "Nova branch", renomear e excluir em ícones. Arquivo: a lista dos commits que
// mudaram o arquivo, o blame com a idade de cada trecho, o blame numa versão antiga e o diff do commit. Git de verdade, nos dois temas.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { connect, git, mkRepo, sleep, tmpRoot, lit } from '../lib.mjs';

const OUT = process.argv[2];
const report = {};
process.on('exit', () => console.log(JSON.stringify(report, null, 2)));
const t = await connect(OUT, report);
await t.ev(`localStorage.setItem('gitnexus.locale', 'pt-BR')`);
await t.ev(`localStorage.setItem('gitnexus.autoFetch', '0')`);
await t.ev(`localStorage.setItem('gitnexus.toolsSection', 'stash')`);

// datas distintas para os commits (no CI eles cairiam no mesmo segundo e a barra de idade não teria o que mostrar); só no processo do teste
const at = (days) => (process.env.GIT_COMMITTER_DATE = process.env.GIT_AUTHOR_DATE = new Date(Date.now() - days * 86400_000).toISOString());
const now = () => {
  delete process.env.GIT_COMMITTER_DATE;
  delete process.env.GIT_AUTHOR_DATE;
};
const root = tmpRoot('gn-sa-');
at(90);
const repo = mkRepo(root, 'stasharq', { files: { 'a.txt': 'a1\na2\na3\n', 'b.txt': 'b\n', 'c.txt': 'c\n' } });
now();
// um stash antigo (60 dias), em outra branch
git(repo, 'checkout', '-qb', 'feat/frete');
writeFileSync(join(repo, 'c.txt'), 'c antigo\n');
// a data do stash só no processo do teste (o stash é de um repositório temporário)
process.env.GIT_COMMITTER_DATE = process.env.GIT_AUTHOR_DATE = new Date(Date.now() - 60 * 86400_000).toISOString();
git(repo, 'stash', 'push', '-q', '-m', 'teste de layout');
delete process.env.GIT_COMMITTER_DATE;
delete process.env.GIT_AUTHOR_DATE;
git(repo, 'checkout', '-q', 'main');
// a história do a.txt: três commits que mudam linhas diferentes
writeFileSync(join(repo, 'a.txt'), 'a1\nA2\na3\n');
at(20);
git(repo, 'commit', '-qam', 'feat: muda a linha 2');
now();
writeFileSync(join(repo, 'a.txt'), 'a1\nA2\nA3\n');
git(repo, 'commit', '-qam', 'feat: muda a linha 3');
// alterações para guardar pela tela
writeFileSync(join(repo, 'a.txt'), 'a1\nA2\nA3\nnova\n');
writeFileSync(join(repo, 'b.txt'), 'b mudado\n');

await t.ev(`window.gitNexus.addRepositoryPath(${lit(repo)})`);
await t.ev('location.reload()');
await t.until(`document.querySelectorAll('li.repo').length >= 1`, 20000);
await t.until(`[...document.querySelectorAll('li.repo')].every((r) => !/carregando/i.test(r.textContent))`, 30000);
await t.ev(`document.querySelector('li.repo .repo__btns button').click()`);
await t.until(`document.querySelector('.rv__btns')`, 20000);
await t.ev(`[...document.querySelectorAll('[data-testid="repo-view-tab"]')].find((b) => /Ferramentas/.test(b.textContent))?.click()`);
await t.until(`document.querySelectorAll('[data-testid="stash-item"]').length === 1`, 15000);
await sleep(500);

const P = '.core__pane:not([style*="display: none"]) ';
const tid = (id) => `document.querySelector(${lit(P + `[data-testid="${id}"]`)})`;
const q = (js) => t.ev(`(() => { ${js} })()`);
const items = () => q(`return [...document.querySelectorAll(${lit(P + '[data-testid="stash-item"]')})].map((e) => ({ name: e.querySelector('.item__name').textContent.trim(), meta: e.querySelector('[data-testid="stash-meta"]').textContent.trim(), old: e.querySelector('[data-testid="stash-old"]')?.textContent.trim() ?? '', on: e.dataset.selected === 'true' }))`);
const visiblePrimaries = () => q(`return [...document.querySelectorAll(${lit(P + '.st .gn-btn--solid')})].filter((b) => b.offsetParent).length`);
const status = () => git(repo, 'status', '--porcelain').split('\n').filter(Boolean).map((l) => l.slice(3)).sort();
const size = async (w) => {
  await t.send('Emulation.setDeviceMetricsOverride', { width: w, height: 900, deviceScaleFactor: 1, mobile: false });
  await sleep(600);
};
await size(1440);

// --- Stash: o topo e o formulário ------------------------------------------------------------------------------------------------------------------------
t.check('o topo tem o título, a explicação e "Guardar alterações"', /Stash/.test((await t.text(P + '.st__intro')) ?? '') && /Guardar alterações/.test((await t.text(P + '[data-testid="stash-save-open"]')) ?? ''));
t.check('com stash na lista, o formulário de guardar fica fechado', (await t.ev(`!${tid('stash-save')}`)) === true);
const list0 = await items();
t.check('o cartão traz a ref, a branch e a idade', /stash@\{0\}/.test(list0[0].meta) && /feat\/frete/.test(list0[0].meta) && /há 60 dias/.test(list0[0].meta), list0);
t.check('o stash de 60 dias tem o aviso "antigo: veja se ainda faz falta"', /antigo \(60 dias\): veja se ainda faz falta/.test(list0[0].old), list0[0].old);
await t.ev(`${tid('stash-save-open')}.click()`);
await t.until(tid('stash-name'), 5000);
await t.ev(`(() => { const i = ${tid('stash-name')}; i.value = 'wip: filtro de região'; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
await t.ev(`${tid('stash-save')}.querySelector('button[type="submit"]').click()`);
await t.until(`document.querySelectorAll(${lit(P + '[data-testid="stash-item"]')}).length === 2`, 15000);
await t.until(`${tid('stash-apply')}`, 10000);
await sleep(600);
const list1 = await items();
t.check('"Guardar" cria o stash, fecha o formulário e escolhe o novo', list1[0].name === 'wip: filtro de região' && list1[0].on && (await t.ev(`!${tid('stash-save')}`)) === true && status().length === 0, { list1, st: status() });

await t.until(`document.querySelectorAll(${lit(P + '.st .files li')}).length === 2 && /@@/.test(document.querySelector(${lit(P + '.st .diff')})?.textContent ?? '')`, 10000);
// --- o detalhe: escolha o que trazer -----------------------------------------------------------------------------------------------------------------------
const det = await q(`const d = ${tid('stash-detail')}; return { desc: d.querySelector('[data-testid="stash-desc"]').textContent, cap: d.querySelector('.st__filesbar').textContent.trim(), checked: [...d.querySelectorAll('.files input[type="checkbox"]')].map((c) => c.checked), diff: !!d.querySelector('.diff'), apply: ${tid('stash-apply')}.textContent.trim(), rename: ${tid('stash-rename')}.getAttribute('aria-label'), drop: ${tid('stash-drop')}.getAttribute('aria-label') }`);
t.check('o detalhe diz de onde veio e que nada se perde', /Criado em main agora há pouco/.test(det.desc) && /nada se perde/.test(det.desc), det.desc);
t.check('"2 arquivo(s) · escolha o que trazer", todos marcados, com o diff do primeiro à vista', /2 arquivo\(s\) · escolha o que trazer/i.test(det.cap) && det.checked.length === 2 && det.checked.every(Boolean) && det.diff, det);
t.check('Aplicar, Aplicar e remover e Nova branch à vista; Renomear e Excluir são ícones com nome', det.apply === 'Aplicar' && det.rename === 'Renomear' && det.drop === 'Excluir' && (await t.ev(`!!${tid('stash-apply-drop')} && !!${tid('stash-branch-open')}`)), det);
t.check('só uma ação sólida azul na tela', (await visiblePrimaries()) === 1, await visiblePrimaries());
await t.shot('stash-detalhe');

// desmarca o b.txt: Aplicar traz só o a.txt e o stash fica
await q(`[...${tid('stash-detail')}.querySelectorAll('.files li')].find((li) => /b\\.txt/.test(li.textContent)).querySelector('input').click(); return true`);
await sleep(300);
t.check('com parte marcada, o botão vira "Aplicar 1 arquivo(s)" e "Aplicar e remover" desliga', (await t.text(P + '[data-testid="stash-apply"]')) === 'Aplicar 1 arquivo(s)' && (await t.ev(`${tid('stash-apply-drop')}.disabled`)) === true);
await t.ev(`${tid('stash-apply')}.click()`);
await t.until(`/restaurado/.test(document.querySelector(${lit(P + '.st .ok')})?.textContent ?? '')`, 10000);
t.check('Aplicar 1 arquivo traz só o a.txt, e o stash continua na lista', JSON.stringify(status()) === '["a.txt"]' && (await items()).length === 2, status());
git(repo, 'checkout', '--', 'a.txt');

// Nova branch: aplica o stash numa branch nova e tira o stash da lista
await t.ev(`${tid('stash-branch-open')}.click()`);
await t.until(tid('stash-branch-name'), 5000);
await t.ev(`(() => { const i = ${tid('stash-branch-name')}; i.value = 'retomar-filtro'; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
await t.ev(`${tid('stash-branch-go')}.click()`);
await t.until(`document.querySelectorAll(${lit(P + '[data-testid="stash-item"]')}).length === 1`, 15000);
t.check('"Nova branch" cria a branch com o stash aplicado e tira o stash da lista', git(repo, 'branch', '--show-current').trim() === 'retomar-filtro' && status().length === 2, status());
git(repo, 'stash', 'push', '-q', '-m', 'wip: filtro de região');
git(repo, 'checkout', '-q', 'main');

// --- Arquivo -------------------------------------------------------------------------------------------------------------------------------------------------------
await t.ev(`document.querySelector(${lit(P + '[role="tab"][data-tool="file"]')}).click()`);
await t.until(`document.querySelector(${lit(P + '.fp input')})`, 10000);
t.check('sem arquivo, o título é "Arquivo" e a explicação aparece', (await t.text(P + '[data-testid="fp-title"]')) === 'Arquivo' && /Escolha um arquivo/.test((await t.text(P + '[data-testid="fp-intro"]')) ?? ''));
await t.ev(`(() => { const i = document.querySelector(${lit(P + '.fp input')}); i.focus(); i.value = 'a.txt'; i.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
await sleep(300);
await t.key('Enter');
await t.until(`document.querySelectorAll(${lit(P + '[data-testid="fp-blame"] .brow')}).length === 3`, 15000);
await sleep(400);
const fp = await q(`const p = document.querySelector(${lit(P + '.fp')}); return { title: p.querySelector('[data-testid="fp-title"]').textContent.trim(), count: p.querySelector('[data-testid="fp-count"]').textContent.trim(), revs: [...p.querySelectorAll('[data-testid="fp-rev"]')].map((r) => r.querySelector('.crow__sub').textContent.trim()), heads: p.querySelectorAll('[data-testid="fp-blame-commit"]').length, ages: [...p.querySelectorAll('[data-testid="fp-age"]')].map((a) => +getComputedStyle(a).opacity), legend: p.querySelector('.fp__legend')?.textContent ?? '' }`);
t.check('o título é o arquivo, e a lista tem "Versão atual" e os 3 commits que o mudaram', fp.title === 'a.txt' && fp.count === '3' && JSON.stringify(fp.revs) === JSON.stringify(['Versão atual', 'feat: muda a linha 3', 'feat: muda a linha 2', 'init']), fp);
t.check('o blame começa um trecho por commit, com avatar, hash e idade', fp.heads === 3, fp.heads);
t.check('a barra de idade: a linha mais nova é a mais forte e a mais velha, a mais fraca (com a legenda)', fp.ages[2] >= fp.ages[1] && fp.ages[1] >= fp.ages[0] && fp.ages[2] > fp.ages[0] && /mais fraca = mudou há mais tempo/.test(fp.legend), fp.ages);
await t.shot('arquivo-blame');

// o blame numa versão antiga: escolher "muda a linha 2" mostra o arquivo daquele momento
await q(`[...document.querySelectorAll(${lit(P + '[data-testid="fp-rev"]')})].find((r) => /linha 2/.test(r.textContent)).click(); return true`);
await t.until(`/a3/.test(document.querySelector(${lit(P + '[data-testid="fp-blame"]')})?.textContent ?? '')`, 10000);
t.check('escolher um commit mostra o blame do arquivo naquele momento ("Como estava em …")', /Como estava em [0-9a-f]{7}/.test((await t.text(P + '[data-testid="fp-at"]')) ?? '') && /a3/.test((await t.text(P + '[data-testid="fp-blame"]')) ?? ''));
// as setas trocam o commit
await q(`document.querySelector(${lit(P + '.crow.on')}).focus(); return true`);
await t.key('ArrowDown');
await sleep(800);
t.check('↓ escolhe o commit de baixo', /init/.test((await t.text(P + '.crow.on')) ?? ''));

// o hash de um trecho abre o diff daquele commit
await q(`[...document.querySelectorAll(${lit(P + '[data-testid="fp-rev"]')})][0].click(); return true`);
await sleep(800);
await q(`[...document.querySelectorAll(${lit(P + '[data-testid="fp-blame-commit"]')})].at(-1).click(); return true`);
await t.until(`document.querySelector(${lit(P + '[data-testid="fp-diff"]')})?.textContent.includes('+A3')`, 10000);
t.check('o hash de um trecho do blame abre o diff do commit, com o assunto dele', /muda a linha 3/.test((await t.text(P + '[data-testid="fp-at"]')) ?? ''));
await t.shot('arquivo-diff');

// --- tema claro ---------------------------------------------------------------------------------------------------------------------------------------------------
await t.ev(`localStorage.setItem('gitnexus.theme', 'light'); localStorage.setItem('gitnexus.toolsSection', 'stash'); location.reload()`);
await t.until(`document.querySelector('li.repo') || document.querySelector('[data-testid="stash-item"]')`, 20000);
if (!(await t.ev(`!!document.querySelector('[data-testid="stash-item"]')`))) {
  await t.ev(`document.querySelector('li.repo .repo__btns button')?.click()`);
  await t.until(`document.querySelector('.rv__btns')`, 20000);
  await t.ev(`[...document.querySelectorAll('[data-testid="repo-view-tab"]')].find((b) => /Ferramentas/.test(b.textContent))?.click()`);
}
await t.until(`document.querySelector(${lit(P + '[role="tab"][data-tool="stash"]')})`, 15000);
await t.ev(`document.querySelector(${lit(P + '[role="tab"][data-tool="stash"]')}).click()`);
await t.need(`document.querySelectorAll(${lit(P + '[data-testid="stash-item"]')}).length === 2`, 15000, 'os dois stashes no tema claro');
await q(`document.querySelectorAll(${lit(P + '[data-testid="stash-item"]')})[1].click(); return true`);
await t.until(tid('stash-apply'), 10000);
await sleep(600);
const light = await q(`const c = document.querySelectorAll(${lit(P + '[data-testid="stash-item"]')}); return { on: getComputedStyle(c[1]).borderTopColor, off: getComputedStyle(c[0]).borderTopColor, old: getComputedStyle(c[1].querySelector('[data-testid="stash-old"]')).color }`);
t.check('tema claro: o cartão escolhido se destaca e o aviso de antigo tem cor própria', light.on !== light.off && light.old !== 'rgb(0, 0, 0)', light);
await t.shot('stash-claro');
await t.ev(`localStorage.removeItem('gitnexus.theme')`);

const appErrors = t.errors().filter((e) => !/favicon|Failed to fetch|ERR_CONNECTION|Failed to load resource|A listener indicated an asynchronous response/.test(String(e)));
t.check('sem erro no console', appErrors.length === 0, appErrors);
t.close();
