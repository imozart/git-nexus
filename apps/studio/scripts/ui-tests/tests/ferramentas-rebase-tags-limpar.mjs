// Ferramentas › Rebase, Tags e Limpar branches no estilo novo (#415, parte 3). Rebase: a legenda das ações, a cor do seletor pela ação, o resultado ao lado
// (descartado sai, fixup entra no de cima) e o aviso de --force-with-lease. Tags: o formulário atrás de "Criar tag", o resumo, a tabela com tipo, autor, idade e
// remoto, e o filtro Só locais / No remoto. Limpar: o título, o motivo em selo colorido, o cadeado nas protegidas e o rodapé com o total. Git de verdade, nos dois temas.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { connect, git, mkRepo, sleep, tmpRoot, lit } from '../lib.mjs';

const OUT = process.argv[2];
const report = {};
process.on('exit', () => console.log(JSON.stringify(report, null, 2)));
const t = await connect(OUT, report);
await t.ev(`localStorage.setItem('gitnexus.locale', 'pt-BR')`);
await t.ev(`localStorage.setItem('gitnexus.autoFetch', '0')`);
await t.ev(`localStorage.setItem('gitnexus.toolsSection', 'rebase')`);

const root = tmpRoot('gn-rtl-');
const bare = join(root, 'servidor.git');
git(root, 'init', '-q', '--bare', '-b', 'main', bare);
const repo = mkRepo(root, 'reescrever', { files: { 'README.md': '# reescrever\n' } });
git(repo, 'remote', 'add', 'origin', bare);
const cm = (file, content, msg) => {
  writeFileSync(join(repo, file), content);
  git(repo, 'add', '.');
  git(repo, 'commit', '-qm', msg);
};
// branches para limpar: uma mergeada e uma protegida (release/*)
for (const b of ['feat/pronta', 'release/1.0']) {
  git(repo, 'checkout', '-qb', b);
  cm(`${b.replace('/', '-')}.txt`, `${b}\n`, `feat: ${b}`);
  git(repo, 'checkout', '-q', 'main');
  git(repo, 'merge', '-q', '--no-ff', '-m', `merge ${b}`, b);
}
cm('login.ts', 'export const login = 1;\n', 'feat(auth): tela de login');
cm('botao.ts', 'export const botao = 1;\n', 'fix: ajusta o botão');
git(repo, 'push', '-q', '-u', 'origin', 'main'); // os dois primeiros já foram enviados
cm('teste.ts', 'export const teste = 0;\n', 'wip: teste rápido');
cm('docs.md', '# docs\n', 'docs: explica o login');
// tags: uma anotada enviada, uma leve só local
git(repo, 'tag', '-a', 'v1.0.0', '-m', 'Primeira versão', 'HEAD~2');
git(repo, 'push', '-q', 'origin', 'v1.0.0');
git(repo, 'tag', 'v1.1.0-rc.1');

await t.ev(`window.gitNexus.addRepositoryPath(${lit(repo)})`);
await t.ev('location.reload()');
await t.until(`document.querySelectorAll('li.repo').length >= 1`, 20000);
await t.until(`[...document.querySelectorAll('li.repo')].every((r) => !/carregando/i.test(r.textContent))`, 30000);
await t.ev(`document.querySelector('li.repo .repo__btns button').click()`);
await t.until(`document.querySelector('.rv__btns')`, 20000);
await t.ev(`[...document.querySelectorAll('[data-testid="repo-view-tab"]')].find((b) => /Ferramentas/.test(b.textContent))?.click()`);
await t.until(`document.querySelector('.rb input[type=number]')`, 15000);
await t.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await sleep(600);

const P = '.core__pane:not([style*="display: none"]) ';
const q = (js) => t.ev(`(() => { ${js} })()`);
const tool = async (id) => {
  await t.ev(`document.querySelector(${lit(P + `[role="tab"][data-tool="${id}"]`)}).click()`);
  await sleep(700);
};

// --- Rebase -----------------------------------------------------------------------------------------------------------------------------------------------
await t.ev(`(() => { const i = document.querySelector('.rb input[type=number]'); i.value = '4'; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
await t.ev(`[...document.querySelectorAll('.rb button')].find((b) => b.textContent.trim().startsWith('Carregar commits')).click()`);
await t.until(`document.querySelectorAll('.rb li.row').length === 4`, 15000);
await sleep(500);
const legend = await q(`return [...document.querySelectorAll('[data-testid="rb-legend"] .gn-badge')].map((b) => b.textContent.trim())`);
t.check('a legenda mostra as cinco ações', legend.length === 5, legend);
const res0 = await q(`return [...document.querySelectorAll('[data-testid="rb-result-item"]')].map((e) => e.textContent.trim())`);
t.check('sem mudança, o resultado ao lado tem os 4 commits e o botão fica desligado', res0.length === 4 && (await t.ev(`document.querySelector('[data-testid="rb-run"]').disabled`)) === true, res0);
t.check('2 dos commits já foram enviados: o aviso fala de --force-with-lease', /2 destes commits já foram enviados.*--force-with-lease/.test((await t.text('[data-testid="rb-published-warn"]')) ?? ''));
const pickAct = async (row, option) => {
  await t.ev(`document.querySelectorAll('.rb li.row')[${row}].querySelector('.cbx__btn').click()`);
  await t.until(`document.querySelector('.cbx__list')`, 3000);
  await t.ev(`[...document.querySelectorAll('.cbx__list [role="option"]')].find((o) => o.textContent.trim().startsWith(${lit(option)}))?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }))`);
  await sleep(400);
};
await pickAct(1, 'Juntar (fixup)');
await pickAct(2, 'Descartar');
const res1 = await q(`return [...document.querySelectorAll('[data-testid="rb-result-item"]')].map((e) => e.textContent.replace(/\\s+/g, ' ').trim())`);
t.check('o resultado acompanha: o descartado sai e o fixup entra no de cima ("+1 junto")', res1.length === 2 && /tela de login.*\+1 junto/.test(res1[0]) && /explica o login/.test(res1[1]), res1);
const colors = await q(`const r = document.querySelectorAll('.rb li.row'); const c = (i) => getComputedStyle(r[i].querySelector('.cbx__btn')).color; return { pick: c(0), fixup: c(1), drop: c(2), dropRow: r[2].dataset.action }`);
t.check('o seletor tem a cor da ação (pick, fixup e drop diferentes)', new Set([colors.pick, colors.fixup, colors.drop]).size === 3 && colors.dropRow === 'drop', colors);
t.check('com mudança, "Executar rebase…" liga (em amarelo, porque há commits enviados)', (await t.ev(`!document.querySelector('[data-testid="rb-run"]').disabled && document.querySelector('[data-testid="rb-run"]').className.includes('warn')`)) === true);
await t.shot('rebase-novo');

// --- Tags -----------------------------------------------------------------------------------------------------------------------------------------------
await tool('tags');
await t.until(`document.querySelectorAll(${lit(P + '.tag')}).length === 2`, 15000);
await t.until(`/ainda não foi/.test(document.querySelector(${lit(P + '[data-testid="tags-summary"]')})?.textContent ?? '')`, 15000);
t.check('com tags, o formulário fica atrás de "Criar tag"', (await t.ev(`!document.querySelector(${lit(P + '[data-testid="tag-form"]')})`)) === true);
t.check('o resumo: "2 tag(s). 1 ainda não foi(ram) enviada(s) ao remoto."', /2 tag\(s\)\. 1 ainda não foi\(ram\) enviada\(s\) ao remoto\./.test((await t.text(P + '[data-testid="tags-summary"]')) ?? ''));
const cols = await q(`return [...document.querySelectorAll(${lit(P + '.tg__cols span')})].map((s) => s.textContent.trim()).filter(Boolean)`);
t.check('a tabela tem Tag, Commit, Tipo, Autor, Quando e Remoto', JSON.stringify(cols) === JSON.stringify(['Tag', 'Commit', 'Tipo', 'Autor', 'Quando', 'Remoto']), cols);
const rowOf = (n) => q(`const r = document.querySelector(${lit(P + '[data-tag="')} + ${lit(n)} + '"]'); return r.innerText.replace(/\\s+/g, ' ')`);
// com o detalhe ao lado a tabela fica estreita e esconde Commit e Autor; o detalhe mostra o commit, quem criou e quando
const hidden = await q(`return getComputedStyle(document.querySelector(${lit(P + '.tag .c-author')})).display`);
const meta = await t.text(P + '[data-testid="tool-detail-meta"]');
t.check('com o detalhe ao lado, a tabela esconde Autor e o detalhe traz o commit, quem criou e quando', hidden === 'none' && /^[0-9a-f]{7} · T · /.test(meta ?? ''), { hidden, meta });
const fits = await q(`const tb = document.querySelector(${lit(P + '.tg__table')}).getBoundingClientRect(); return [...document.querySelectorAll(${lit(P + '.tag__btns button')})].every((b) => b.getBoundingClientRect().right <= tb.right + 1)`);
t.check('nenhum botão de ação fica cortado na tabela estreita', fits === true);
// numa janela larga sem o detalhe ao lado (estreita para o lado a lado, larga para a tabela) aparecem todas as colunas
await t.send('Emulation.setDeviceMetricsOverride', { width: 1180, height: 900, deviceScaleFactor: 1, mobile: false });
await sleep(800);
const align = await q(`const h = document.querySelector(${lit(P + '.tg__cols')}); const r = document.querySelector(${lit(P + '.tag')}); return getComputedStyle(h).gridTemplateColumns === getComputedStyle(r).gridTemplateColumns`);
t.check('o cabeçalho e as linhas usam as mesmas colunas', align === true);
const ann = await rowOf('v1.0.0');
const light = await rowOf('v1.1.0-rc.1');
t.check('a anotada mostra o tipo, a idade e "no remoto"; a leve, "leve" e "só local"', /anotada/.test(ann) && /agora há pouco|há \d+ min/.test(ann) && /no remoto/.test(ann) && /leve/.test(light) && /só local/.test(light), { ann, light });
t.check('"Enviar as que faltam (1)" liga', (await t.ev(`!document.querySelector(${lit(P + '[data-testid="tag-push-all"]')}).disabled`)) === true && /Enviar as que faltam \(1\)/.test((await t.text(P + '[data-testid="tag-push-all"]')) ?? ''));
await q(`[...document.querySelectorAll(${lit(P + '[data-testid="tag-where"] button')})].find((b) => /Só locais/.test(b.textContent)).click(); return true`);
await sleep(400);
t.check('"Só locais" deixa só a leve', JSON.stringify(await q(`return [...document.querySelectorAll(${lit(P + '.tag')})].map((r) => r.dataset.tag)`)) === '["v1.1.0-rc.1"]');
await q(`[...document.querySelectorAll(${lit(P + '[data-testid="tag-where"] button')})].find((b) => /Todas/.test(b.textContent)).click(); return true`);
await t.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await sleep(600);
await t.ev(`document.querySelector(${lit(P + '[data-testid="tag-create-open"]')}).click()`);
await t.until(`document.querySelector(${lit(P + '[data-testid="tag-name"]')})`, 5000);
t.check('"Criar tag" abre o formulário', true);
await t.shot('tags-novo');
await t.ev(`document.querySelector(${lit(P + '[data-testid="tag-create-open"]')}).click()`);

// --- Limpar branches ---------------------------------------------------------------------------------------------------------------------------------------
await tool('cleanup');
await t.until(`document.querySelector(${lit(P + '[data-testid="cleanup-preview"]')})`, 10000);
t.check('o painel tem o título "Limpar branches"', (await t.text(P + '.bc__head h2')) === 'Limpar branches');
await t.ev(`document.querySelector(${lit(P + '[data-testid="cleanup-preview"]')}).click()`);
await t.until(`document.querySelector(${lit(P + '[data-branch="feat/pronta"]')})`, 20000);
await t.ev(`document.querySelector(${lit(P + '[data-testid="cleanup-safe"]')}).click()`);
await sleep(400);
const why = await q(`const w = (n) => { const r = document.querySelector(${lit(P)} + '[data-branch="' + n + '"]'); const b = r.querySelector('[data-testid="cleanup-why"]'); return { text: b?.textContent.trim(), tone: [...(b?.classList ?? [])].find((c) => /tone|--/.test(c)) ?? '', lock: !!r.querySelector('[data-testid="cleanup-lock"]'), box: getComputedStyle(r.querySelector('input')).position }; }; return { ok: w('feat/pronta'), prot: w('release/1.0') }`);
t.check('o motivo vem num selo, verde na mergeada e neutro na protegida', /Mergeada/.test(why.ok.text) && /Protegida/.test(why.prot.text) && why.ok.tone !== why.prot.tone, why);
t.check('a protegida mostra o cadeado (a caixa desligada fica só para o leitor de tela)', why.prot.lock && why.prot.box === 'absolute' && !why.ok.lock, why);
t.check('o rodapé diz quantas estão marcadas e avisa do relatório, ao lado de "Apagar"', /Marcadas: 1 branch/.test((await t.text(P + '[data-testid="cleanup-foot"]')) ?? '') && /relatório/.test((await t.text(P + '[data-testid="cleanup-foot"]')) ?? '') && !!(await t.ev(`document.querySelector(${lit(P + '.bc__btns--foot [data-testid="cleanup-delete"]')})`)));
await t.shot('limpar-novo');

// --- tema claro -----------------------------------------------------------------------------------------------------------------------------------------
await t.ev(`localStorage.setItem('gitnexus.theme', 'light'); location.reload()`);
await t.until(`document.querySelector('li.repo') || document.querySelector('[data-testid="cleanup-panel"]')`, 20000);
if (!(await t.ev(`!!document.querySelector(${lit(P + '[role="tab"][data-tool="tags"]')})`))) {
  await t.ev(`document.querySelector('li.repo .repo__btns button')?.click()`);
  await t.until(`document.querySelector('.rv__btns')`, 20000);
  await t.ev(`[...document.querySelectorAll('[data-testid="repo-view-tab"]')].find((b) => /Ferramentas/.test(b.textContent))?.click()`);
  await t.until(`document.querySelector(${lit(P + '[role="tab"][data-tool="tags"]')})`, 15000);
}
await tool('tags');
await t.need(`document.querySelectorAll(${lit(P + '.tag')}).length === 2`, 15000, 'as tags no tema claro');
await t.need(`/no remoto/.test(document.querySelector(${lit(P + '[data-tag="v1.0.0"]')})?.innerText ?? '')`, 15000, 'o remoto no tema claro');
await sleep(400);
const lt = await q(`const r = (n) => getComputedStyle(document.querySelector(${lit(P)} + '[data-tag="' + n + '"] .gn-badge:last-of-type')).color; return { on: r('v1.0.0'), local: r('v1.1.0-rc.1') }`);
t.check('tema claro: "no remoto" e "só local" com cores diferentes', lt.on !== lt.local, lt);
await t.shot('tags-claro');
await t.ev(`localStorage.removeItem('gitnexus.theme')`);

const appErrors = t.errors().filter((e) => !/favicon|Failed to fetch|ERR_CONNECTION|Failed to load resource|A listener indicated an asynchronous response/.test(String(e)));
t.check('sem erro no console', appErrors.length === 0, appErrors);
t.close();
