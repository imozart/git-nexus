// Resolver conflitos em três colunas (issue #414), com git de verdade: merge, rebase e cherry-pick parados por conflito. A faixa diz o que entra onde e
// quantos arquivos faltam, "Concluir" só liga com tudo resolvido, cada coluna tem nome (Nosso | Resultado | Deles: a cor não é a única pista), as ações
// ficam embaixo de cada coluna, o quadro de atalhos aparece na lista e o conflito inteiro se resolve só com o teclado (Alt+↓, Alt+1/2/3, Alt+E, Alt+Enter).
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { connect, git, mkRepo, sleep, tmpRoot, lit } from '../lib.mjs';

const OUT = process.argv[2];
const report = {};
process.on('exit', () => console.log(JSON.stringify(report, null, 2)));
const t = await connect(OUT, report);
await t.ev(`localStorage.setItem('gitnexus.locale', 'pt-BR')`);
await t.ev(`localStorage.setItem('gitnexus.autoFetch', '0')`);
await t.ev(`localStorage.setItem('gitnexus.newConflictResolver', '1')`);
// a preferência guardada some: o padrão (três colunas) é o que se confere
for (const k of ['sideBySide', 'ignoreSpace', 'invisibles']) await t.ev(`localStorage.removeItem('gitnexus.mergeView.${k}')`);

const CALC = 'src/frete/calculo.ts';
const TAB = 'src/frete/tabela.json';
const calc = (ret, prazo) => ['// frete', 'export function frete(cep, peso) {', '  const base = tabela[regiao(cep)];', ret, '}', '// a', '// b', '// c', '// d', '// e', 'export function prazo(cep) {', prazo, '}', ''].join('\n');
const BASE = { [CALC]: calc('  return base * peso;', '  return 5;'), [TAB]: '{\n  "sul": 10\n}\n' };
const OURS = { [CALC]: calc('  return base * peso * 1.08;', '  return 4;'), [TAB]: '{\n  "sul": 12\n}\n' };
const THEIRS = { [CALC]: calc('  if (peso < 1) return 0;\n  return base * peso;', '  return 3;'), [TAB]: '{\n  "sul": 11\n}\n' };

const root = tmpRoot('gn-3col-');
/** Um repositório com main (OURS) e feat/frete-gratis (THEIRS), os dois a partir da mesma base. */
function scenario(name) {
  const repo = mkRepo(root, name, { files: BASE });
  const put = (files, msg) => {
    for (const [f, c] of Object.entries(files)) {
      mkdirSync(dirname(join(repo, f)), { recursive: true });
      writeFileSync(join(repo, f), c);
    }
    git(repo, 'add', '.');
    git(repo, 'commit', '-qm', msg);
  };
  git(repo, 'checkout', '-q', '-b', 'feat/frete-gratis');
  put(THEIRS, 'feat: frete grátis abaixo de 1 kg');
  git(repo, 'checkout', '-q', 'main');
  put(OURS, 'feat: reajuste de 8%');
  return repo;
}
const tryGit = (repo, ...args) => {
  try {
    git(repo, ...args);
  } catch {
    /* parar por conflito é o esperado */
  }
};

const P = '.core__pane:not([style*="display: none"]) ';
const q = (js) => t.ev(`(() => { const $ = (s) => document.querySelector(${lit(P)} + s); const $$ = (s) => [...document.querySelectorAll(${lit(P)} + s)]; ${js} })()`);
const states = () => q(`return $$('[data-testid="mr-card"]').map((c) => c.dataset.state)`);
const banner = () => q(`const b = $('[data-testid="op-banner"]'); return b ? { title: b.querySelector('[data-testid="op-title"]')?.textContent.trim(), refs: b.querySelector('[data-testid="op-refs"]')?.innerText.replace(/\\s+/g, ' ').trim() ?? '', count: b.querySelector('[data-testid="op-count"]')?.textContent.trim() ?? '', go: b.querySelector('[data-testid="op-continue"]')?.textContent.trim(), goOff: !!b.querySelector('[data-testid="op-continue"]')?.disabled, abort: b.querySelector('[data-testid="op-abort"]')?.textContent.trim() } : null`);
const currentFile = () => q(`return $('[data-testid="mr-file"]')?.textContent.trim() ?? null`);

/** Abre o repositório e a visão Conflitos; espera o resolvedor com o primeiro arquivo. */
async function openConflicts(repo, name) {
  await t.openRepo(repo, name);
  await t.until(`document.querySelector(${lit(P + '[data-testid="op-banner"]')})`, 20000);
  await q(`$$('[data-testid="repo-view-tab"]').find((b) => /Conflitos/.test(b.textContent))?.click(); return true`);
  await t.until(`document.querySelectorAll(${lit(P + '[data-testid="mr-card"]')}).length === 2`, 20000);
  await sleep(500);
}

/**
 * Resolve os dois arquivos só com o teclado: Alt+↓/Alt+↑ andam entre os trechos, Alt+1 fica com o nosso, Alt+E edita o segundo à mão (Tab até "Aplicar" e
 * Enter), Alt+Enter grava; no segundo arquivo, Alt+2 fica com o deles e Alt+Enter grava. Por fim, Tab até "Concluir" e Enter.
 */
async function resolveByKeyboard(label, repo) {
  await q(`document.activeElement?.blur?.(); return true`);
  const active = () => q(`return $('.sp--active')?.dataset.seg ?? null`);
  const segs = await q(`return $$('[data-testid="mr-card"]').map((c) => c.dataset.seg)`);
  const start = await active();
  await t.key('ArrowDown', 1); // Alt+↓: o próximo trecho pendente
  await sleep(300);
  const down = await active();
  await t.key('ArrowUp', 1); // Alt+↑: o anterior
  await sleep(300);
  const up = await active();
  t.check(`${label}: o arquivo abre no primeiro trecho pendente; Alt+↓ vai ao próximo e Alt+↑ volta`, start === segs[0] && down === segs[1] && up === segs[0], { start, down, up, segs });
  await t.key('1', 1); // Alt+1: o nosso
  await sleep(300);
  t.check(`${label}: Alt+1 fica com o nosso no trecho 1 e segue para o próximo pendente`, JSON.stringify(await states()) === '["resolved","pending"]' && (await q(`return $('.sp--active')?.dataset.seg ?? null`)) === segs[1], await states());
  await t.key('E', 1); // Alt+E: editar à mão o trecho atual
  await t.until(`document.activeElement?.tagName === 'TEXTAREA'`, 3000);
  await t.key('a', 2); // Ctrl+A
  await t.send('Input.insertText', { text: '  return 2;' });
  await t.key('Tab'); // Tab: "Aplicar"
  const onApply = await t.ev(`document.activeElement?.dataset.testid ?? ''`);
  await t.key('Enter');
  await sleep(300);
  t.check(`${label}: Alt+E abre a edição à mão do trecho 2; Tab chega a "Aplicar" e Enter aplica`, onApply === 'mr-edit-apply' && JSON.stringify(await states()) === '["resolved","edited"]', { onApply, s: await states() });
  await t.key('Enter', 1); // Alt+Enter: marcar o arquivo como resolvido
  await t.until(`document.querySelector(${lit(P + '[data-testid="mr-file"]')})?.textContent.includes('tabela.json')`, 15000);
  await sleep(500);
  t.check(`${label}: Alt+Enter grava o arquivo e a tela segue para o próximo arquivo`, (await currentFile())?.includes('tabela.json') && git(repo, 'diff', '--name-only', '--diff-filter=U').trim() === TAB, { f: await currentFile(), u: git(repo, 'diff', '--name-only', '--diff-filter=U') });
  await t.key('2', 1); // Alt+2: o deles
  await sleep(300);
  await t.key('Enter', 1);
  await t.until(`document.querySelector(${lit(P + '[data-testid="mv-done"]')})`, 15000);
  await sleep(500);
  t.check(`${label}: no segundo arquivo, Alt+2 e Alt+Enter: nenhum conflito no índice`, git(repo, 'ls-files', '--unmerged').trim() === '');
  // "Concluir" pelo teclado: Tab até ele
  await q(`document.activeElement?.blur?.(); return true`);
  let reached = false;
  for (let i = 0; i < 80 && !reached; i++) {
    await t.key('Tab');
    reached = (await t.ev(`document.activeElement?.dataset.testid ?? ''`)) === 'op-continue';
  }
  t.check(`${label}: com tudo resolvido, "Concluir" liga e o Tab chega a ele`, reached && !(await t.ev(`document.activeElement.disabled`)));
  await t.key('Enter');
}

// =================================================================================================================================== merge
const mergeRepo = scenario('loja-merge');
tryGit(mergeRepo, 'merge', 'feat/frete-gratis');
await openConflicts(mergeRepo, 'loja-merge');

const b1 = await banner();
t.check('merge: a faixa diz "Merge em andamento: feat/frete-gratis → main"', b1?.title === 'Merge em andamento:' && /^feat\/frete-gratis → .*main$/.test(b1.refs), b1);
t.check('merge: a faixa conta os arquivos ("0 de 2 arquivo(s) resolvido(s)")', /^0 de 2 arquivo/.test(b1?.count ?? ''), b1);
t.check('merge: "Abortar o merge" e "Concluir o merge", este desligado enquanto falta resolver', b1?.abort === 'Abortar o merge' && b1?.go === 'Concluir o merge' && b1?.goOff === true, b1);
t.check('a visão padrão é a de três colunas', (await q(`return $('[data-testid="merge-resolver"]')?.dataset.view`)) === 'split');

const heads = await q(`return $$('[data-testid="mr-col-head"]').map((h) => ({ col: h.dataset.col, name: h.querySelector('.mc__name')?.textContent.trim(), ref: h.querySelector('.mc__ref')?.textContent.trim(), dot: getComputedStyle(h.querySelector('.mc__dot')).backgroundColor }))`);
t.check('as três colunas têm nome em cima: Nosso | Resultado | Deles', JSON.stringify(heads.map((h) => [h.col, h.name])) === '[["mine","Nosso"],["result","Resultado"],["theirs","Deles"]]', heads);
t.check('a cor de cada coluna é diferente, mas o nome vem junto (a cor não é a única pista)', new Set(heads.map((h) => h.dot)).size === 3 && heads.every((h) => h.name), heads);
t.check('em cima das colunas, de onde vem cada lado: o nosso é o HEAD, o deles é feat/frete-gratis', heads[0]?.ref === 'HEAD' && heads[2]?.ref === 'feat/frete-gratis' && /commit/.test(heads[1]?.ref ?? ''), heads);
const groupName = await q(`return $('[data-testid="mr-cols"]')?.getAttribute('aria-label')`);
t.check('a linha dos nomes é um grupo nomeado para o leitor de tela', /nosso, resultado e deles/i.test(groupName ?? ''), groupName);
const trechoLabels = await q(`const c = $('[data-testid="mr-card"]'); return ['mine', 'theirs'].map((s) => c.querySelector('[data-col="' + s + '"] .sp__label strong')?.textContent.trim())`);
t.check('dentro de cada trecho, as colunas laterais repetem o nome (Nosso, Deles)', JSON.stringify(trechoLabels) === '["Nosso","Deles"]', trechoLabels);
const stripes = await q(`const c = $('[data-testid="mr-card"]'); return ['mine', 'result', 'theirs'].map((s) => getComputedStyle(c.querySelector('[data-col="' + s + '"]')).boxShadow)`);
t.check('o trecho em conflito é marcado por uma faixa na lateral de cada coluna', stripes.every((s) => /inset/.test(s) && /3px/.test(s)), stripes);

const foot = await q(`return $$('[data-testid="mr-col-foot"] [data-col]').map((c) => ({ col: c.dataset.col, btns: [...c.querySelectorAll('button')].map((b) => b.textContent.trim()) }))`);
t.check('embaixo das colunas: "Usar este lado" e "Usar os dois" nas laterais, "Editar à mão" no resultado', JSON.stringify(foot) === JSON.stringify([{ col: 'mine', btns: ['Usar este lado', 'Usar os dois'] }, { col: 'result', btns: ['Editar à mão'] }, { col: 'theirs', btns: ['Usar este lado', 'Usar os dois'] }]), foot);
t.check('o rodapé do resultado conta os trechos ("0 de 2 resolvido(s)")', /^0 de 2 resolvido/.test((await q(`return $('[data-testid="mr-foot-progress"]')?.textContent.trim()`)) ?? ''));
t.check('a barra do arquivo mostra o caminho e o botão do mesclador externo', (await currentFile()) === CALC && !!(await q(`return $('[data-testid="merge-resolver"] .mr__bar [data-testid="merge-tool-open"]')`)));
const keys = await q(`return $$('[data-testid="mv-shortcuts"] dt').map((d) => d.textContent.trim())`);
t.check('o quadro de atalhos aparece na lista: Alt+↑ / Alt+↓, Alt+1, Alt+2, Alt+3, Alt+E, Alt+Enter', JSON.stringify(keys) === JSON.stringify(['Alt+↑ / Alt+↓', 'Alt+1', 'Alt+2', 'Alt+3', 'Alt+E', 'Alt+Enter']), keys);
const list = await q(`return $$('[data-testid="mv-file"]').map((f) => ({ icon: f.querySelector('svg[data-icon]')?.dataset.icon, sum: f.querySelector('[data-testid="mv-file-summary"]')?.textContent.trim() }))`);
t.check('a lista mostra cada arquivo com o ícone de aviso e os trechos que faltam', list.length === 2 && list.every((f) => f.icon === 'alert') && /^2 conflito/.test(list[0].sum ?? ''), list);
await t.shot('tres-colunas-merge');

// o rodapé também decide (o mouse continua valendo): "Usar este lado" do deles no trecho 1, e Desfazer
await q(`$('[data-testid="mr-foot-theirs"]').click(); return true`);
await sleep(300);
t.check('"Usar este lado" embaixo de Deles decide o trecho atual com o deles', (await states())[0] === 'resolved' && /return 0/.test((await q(`return $('[data-testid="mr-card"] [data-col="result"]').textContent`)) ?? ''), await states());
await q(`$('[data-testid="mr-undo"]').click(); return true`);
await sleep(300);
t.check('e Desfazer volta o trecho a pendente', JSON.stringify(await states()) === '["pending","pending"]', await states());
await q(`$('[data-testid="mr-card"] .sp__head').click(); return true`); // o trecho 1 volta a ser o atual (o teclado começa dali)
await sleep(200);

await resolveByKeyboard('merge', mergeRepo);
await t.until(`!document.querySelector(${lit(P + '[data-testid="op-banner"]')})`, 15000);
await sleep(800);
t.check('merge: Enter em "Concluir o merge" cria o commit de merge (dois pais) e a operação acaba', !existsSync(join(mergeRepo, '.git', 'MERGE_HEAD')) && git(mergeRepo, 'rev-list', '--parents', '-n1', 'HEAD').trim().split(' ').length === 3);
const merged = readFileSync(join(mergeRepo, CALC), 'utf8');
t.check('merge: o arquivo gravado tem o nosso no trecho 1, o texto digitado no 2 e nenhum marcador', merged === calc('  return base * peso * 1.08;', '  return 2;') && readFileSync(join(mergeRepo, TAB), 'utf8') === THEIRS[TAB], JSON.stringify(merged));

// =================================================================================================================================== rebase
const rebaseRepo = scenario('loja-rebase');
git(rebaseRepo, 'checkout', '-q', 'feat/frete-gratis');
tryGit(rebaseRepo, '-c', 'core.editor=true', 'rebase', 'main');
await openConflicts(rebaseRepo, 'loja-rebase');
const b2 = await banner();
t.check('rebase: a faixa diz o passo e oferece "Continuar o rebase" (desligado) e "Abortar o rebase"', /^Rebase em andamento: passo 1 de 1/.test(b2?.title ?? '') && b2?.go === 'Continuar o rebase' && b2?.goOff === true && b2?.abort === 'Abortar o rebase', b2);
const heads2 = await q(`return $$('[data-testid="mr-col-head"]').map((h) => [h.querySelector('.mc__name')?.textContent.trim(), h.querySelector('.mc__ref')?.textContent.trim()])`);
t.check('rebase: as colunas continuam Nosso | Resultado | Deles, com o nosso sendo o commit que está sendo reaplicado', heads2[0]?.[0] === 'Nosso' && heads2[2]?.[0] === 'Deles' && /frete grátis/.test(heads2[0]?.[1] ?? ''), heads2);
const mineText = await q(`return $('[data-testid="mr-card"] [data-col="mine"]').textContent`);
t.check('rebase: no rebase, "Nosso" mostra a sua mudança (o commit de feat/frete-gratis), não a da main', /peso < 1/.test(mineText ?? ''), mineText);
await t.shot('tres-colunas-rebase');
await resolveByKeyboard('rebase', rebaseRepo);
await t.until(`!document.querySelector(${lit(P + '[data-testid="op-banner"]')})`, 15000);
await sleep(800);
t.check('rebase: Enter em "Continuar o rebase" termina o rebase (feat/frete-gratis por cima da main)', !existsSync(join(rebaseRepo, '.git', 'rebase-merge')) && git(rebaseRepo, 'rev-parse', 'HEAD~1').trim() === git(rebaseRepo, 'rev-parse', 'main').trim());
const rebased = readFileSync(join(rebaseRepo, CALC), 'utf8');
t.check('rebase: o arquivo tem o nosso (frete grátis) no trecho 1 e o texto digitado no 2', rebased === calc('  if (peso < 1) return 0;\n  return base * peso;', '  return 2;') && readFileSync(join(rebaseRepo, TAB), 'utf8') === OURS[TAB], JSON.stringify(rebased));

// =================================================================================================================================== cherry-pick
const cherryRepo = scenario('loja-cherry');
tryGit(cherryRepo, 'cherry-pick', 'feat/frete-gratis');
await openConflicts(cherryRepo, 'loja-cherry');
const b3 = await banner();
const sha = git(cherryRepo, 'rev-parse', '--short', 'feat/frete-gratis').trim();
t.check('cherry-pick: a faixa diz "Cherry-pick em andamento: <commit> → main" e "Concluir o cherry-pick"', b3?.title === 'Cherry-pick em andamento:' && b3.refs.startsWith(sha) && /main$/.test(b3.refs) && b3?.go === 'Concluir o cherry-pick' && b3?.goOff === true, { b3, sha });
await resolveByKeyboard('cherry-pick', cherryRepo);
await t.until(`!document.querySelector(${lit(P + '[data-testid="op-banner"]')})`, 15000);
await sleep(800);
t.check('cherry-pick: Enter em "Concluir o cherry-pick" cria o commit e a operação acaba', !existsSync(join(cherryRepo, '.git', 'CHERRY_PICK_HEAD')) && /frete grátis/.test(git(cherryRepo, 'log', '-1', '--format=%s')));

const appErrors = t.errors().filter((e) => !/favicon|Failed to fetch|ERR_CONNECTION|Failed to load resource|A listener indicated an asynchronous response/.test(String(e)));
t.check('sem erro no console', appErrors.length === 0, appErrors);
t.close();
