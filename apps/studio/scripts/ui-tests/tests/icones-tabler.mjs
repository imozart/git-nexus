// Ícones da Tabler (#407), com Git de verdade: todo ícone do app vem do kit (svg com data-icon, traço 1,75, 16 px em barras e listas, 12 px nos
// selos); o histórico de operações desenha cada tipo com o próprio ícone (commit, merge, reset, checkout…), sem símbolo de texto; o selo da
// tela inicial e o indicador de sincronização usam ícone com o significado no nome acessível; nenhum símbolo de texto faz papel de ícone nas telas
// visitadas, nos temas escuro e claro.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { connect, git, ICON_TEXT, lit, mkRepo, sleep, tmpRoot } from '../lib.mjs';

const OUT = process.argv[2];
const report = {};
process.on('exit', () => console.log(JSON.stringify(report, null, 2)));
const t = await connect(OUT, report);
await t.ev(`localStorage.setItem('gitnexus.locale', 'pt-BR')`);
await t.ev(`localStorage.setItem('gitnexus.autoFetch', '0')`);

// os mesmos símbolos que o ui-conventions.test.ts proíbe no código, agora na tela de verdade
const GLYPHS = '[●○◆■▲▼▸▾⑂⇣⇡↶↷↺↻⟲⟳✓✔✗✕✖★☆⚠⛔⇄⇅⋯✂✎⎇🗑🍒⬆⬇∅＋🛡🔑📄📦✦⠿]';

const root = tmpRoot('gn-icones-');
const repo = mkRepo(root, 'icones', { files: { 'a.txt': '1\n' } });
// operações no reflog: commit, checkout, merge, reset
git(repo, 'checkout', '-q', '-b', 'tema');
writeFileSync(join(repo, 'b.txt'), 'b\n');
git(repo, 'add', '.');
git(repo, 'commit', '-qm', 'feat: tema');
git(repo, 'checkout', '-q', 'main');
writeFileSync(join(repo, 'a.txt'), '1\n2\n');
git(repo, 'commit', '-qam', 'fix: a');
git(repo, 'merge', '-q', '--no-ff', '-m', 'merge tema', 'tema');
writeFileSync(join(repo, 'c.txt'), 'c\n');
git(repo, 'add', '.');
git(repo, 'commit', '-qm', 'chore: c');
git(repo, 'reset', '-q', '--hard', 'HEAD~1');
writeFileSync(join(repo, 'a.txt'), '1\n2\n3\n'); // alteração pendente: o selo da tela inicial
// um remoto com um commit a mais: a branch fica atrás (seta para baixo no indicador)
const remote = join(root, 'remoto.git');
git(root, 'clone', '-q', '--bare', repo, remote);
git(repo, 'remote', 'add', 'origin', remote);
git(repo, 'fetch', '-q', 'origin');
git(repo, 'branch', '-q', '--set-upstream-to=origin/main', 'main');
const other = join(root, 'outro');
git(root, 'clone', '-q', remote, other);
writeFileSync(join(other, 'd.txt'), 'd\n');
git(other, 'add', '.');
git(other, '-c', 'user.name=T', '-c', 'user.email=t@e.com', '-c', 'commit.gpgsign=false', 'commit', '-qm', 'feat: d');
git(other, 'push', '-q', 'origin', 'main');
git(repo, 'fetch', '-q', 'origin');

await t.ev(`window.gitNexus.addRepositoryPath(${lit(repo)})`);
await t.ev('location.reload()');
await t.until(`document.querySelectorAll('li.repo').length >= 1`, 20000);
await t.until(`[...document.querySelectorAll('li.repo')].every((r) => !/carregando/i.test(r.textContent))`, 30000);
await t.until(`document.querySelector('li.repo .repo__state .gn-badge--warn')`, 15000);

/** Ícones visíveis: nome, traço e tamanho; e o texto visível com algum símbolo proibido. */
const audit = () =>
  t.ev(`(() => {
    const svgs = [...document.querySelectorAll('svg')].filter((s) => s.getClientRects().length);
    const kit = svgs.filter((s) => s.classList.contains('gn-icon'));
    const glyph = new RegExp(${lit(GLYPHS)}, 'u');
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const bad = [];
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const el = n.parentElement;
      if (!el || !el.getClientRects().length || el.closest('.cm-editor, [data-testid="mr-lines"], .grp__name, .sec__name')) continue;
      if (glyph.test(n.textContent)) bad.push(n.textContent.trim().slice(0, 40));
    }
    return {
      kit: kit.length,
      noName: kit.filter((s) => !s.dataset.icon).length,
      stroke: [...new Set(kit.map((s) => s.getAttribute('stroke-width')))],
      sizes: [...new Set(kit.filter((s) => s.closest('.gn-btn') && !s.closest('.gn-badge') && !s.closest('[data-testid="app-nav"]')).map((s) => Math.round(s.getBoundingClientRect().width)))],
      badgeSizes: [...new Set(kit.filter((s) => s.closest('.gn-badge')).map((s) => Math.round(s.getBoundingClientRect().width)))],
      hidden: kit.every((s) => s.getAttribute('aria-hidden') === 'true'),
      bad,
    };
  })()`);

for (const theme of ['dark', 'light']) {
  await t.ev(`document.documentElement.dataset.theme = ${lit(theme)}`);
  await sleep(300);
  const a = await audit();
  t.check(`[${theme}] tela inicial: todo ícone é do kit, com nome, traço 1,75 e escondido do leitor de tela`, a.kit > 5 && a.noName === 0 && a.stroke.join() === '1.75' && a.hidden, a);
  t.check(`[${theme}] tela inicial: ícones de 16 px nos botões (a barra da esquerda usa 18 px) e 12 px nos selos`, a.sizes.every((w) => w === 16) && a.badgeSizes.every((w) => w === 12), a);
  t.check(`[${theme}] tela inicial: nenhum símbolo de texto faz papel de ícone`, a.bad.length === 0, a.bad);
}
await t.ev(`document.documentElement.dataset.theme = 'dark'`);

const row = `document.querySelector('li.repo')`;
const homeBadges = await t.ev(`[...${row}.querySelectorAll('.gn-badge')].map((b) => ({ t: b.textContent.trim(), icon: b.querySelector('svg')?.dataset.icon ?? null }))`);
t.check('o selo de alterações tem o ícone de ponto e o texto sem símbolo ("1 alteração")', homeBadges.some((b) => b.icon === 'point' && b.t === '1 alteração'), homeBadges);
t.check('o selo da branch tem o ícone de branch no lugar do ⎇', homeBadges.some((b) => b.icon === 'git-branch' && b.t === 'main'), homeBadges);
const sync = await t.ev(`(() => { const s = ${row}.querySelector('.sync'); return s ? { text: ${ICON_TEXT}(s), label: s.getAttribute('aria-label'), role: s.getAttribute('role') } : null; })()`);
t.check('o indicador de sincronização: seta para baixo em ícone, o número e o significado no nome acessível', sync?.text === '↓1' && sync.role === 'img' && /1 commit atrás/.test(sync.label ?? ''), sync);

// --- histórico de operações ------------------------------------------------------------------------------------------------------------
const P = '.core__pane:not([style*="display: none"]) ';
const qs = (sel) => `document.querySelector(${lit(P + sel)})`;
await t.ev(`document.querySelector('li.repo .repo__btns button').click()`);
await t.until(`document.querySelector('[data-testid="repo-views"]')`, 20000);
await sleep(400);
await t.ev(`${qs('[data-view="tools"]')}.click()`);
await t.until(qs('[data-testid="tools-nav"]'), 10000);
await t.ev(`${qs('[data-testid="tools-nav"] [data-tool="ops"]')}.click()`);
await t.until(`document.querySelectorAll(${lit(P + '.ops__list .op')}).length >= 5`, 15000);
const ops = await t.ev(`[...document.querySelectorAll(${lit(P + '.ops__list .op')})].map((o) => ({ kind: o.querySelector('.gn-badge')?.textContent.trim(), icon: o.querySelector('svg.op__icon')?.dataset.icon ?? null, text: o.querySelector('.op__icon')?.tagName }))`);
const iconOf = (kind) => ops.find((o) => o.kind === kind)?.icon;
t.check('cada operação tem o ícone do kit (svg), nunca um símbolo de texto', ops.every((o) => o.icon && o.text === 'svg'), ops);
t.check('commit, merge, reset e checkout têm cada um o seu ícone (git-commit, git-merge, voltar, trocar)', iconOf('commit') === 'commit' && iconOf('merge') === 'git-merge' && iconOf('reset') === 'reset' && iconOf('checkout') === 'switch', ops);
const opsAudit = await audit();
t.check('Operações: nenhum símbolo de texto faz papel de ícone, e os ícones das linhas têm 16 px', opsAudit.bad.length === 0 && (await t.ev(`[...document.querySelectorAll(${lit(P + 'svg.op__icon')})].every((s) => Math.round(s.getBoundingClientRect().width) === 16)`)), opsAudit);

// --- menu de colunas do grafo: item de marcar com ícone ------------------------------------------------------------------------------------
await t.ev(`${qs('[data-view="graph"]')}.click()`);
await t.until(qs('[data-testid="gv-colmenu"]'), 15000);
await t.ev(`${qs('[data-testid="gv-colmenu"]')}.click()`);
await t.until(`document.querySelector('.ctx')`, 4000);
const cols = await t.ev(`[...document.querySelectorAll('.ctx [role="menuitemcheckbox"]')].map((b) => ({ on: b.getAttribute('aria-checked'), icon: !!b.querySelector('svg[data-icon="check"]'), l: b.textContent.trim() }))`);
t.check('menu de colunas: menuitemcheckbox com aria-checked e o ícone de marcado só nas visíveis (sem ✓ no texto)', cols.length >= 3 && cols.every((c) => (c.on === 'true') === c.icon && !/✓/.test(c.l)), cols);
await t.key('Escape');

const appErrors = t.errors().filter((e) => !/favicon|Failed to fetch|ERR_CONNECTION|Failed to load resource|A listener indicated an asynchronous response/.test(String(e)));
t.check('sem erro no console', appErrors.length === 0, appErrors);
t.close();
