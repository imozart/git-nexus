// Saúde do repositório: as dicas (#310), com git de verdade: avisos, opções que ligam e desligam só neste repositório, a confirmação da manutenção (que o teste sempre
// cancela: ligar de verdade agendaria tarefas neste computador), o teclado e o inglês.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { connect, git, lit, mkRepo, sleep, tmpRoot } from '../lib.mjs';

const OUT = process.argv[2];
const report = {};
process.on('exit', () => console.log(JSON.stringify(report, null, 2)));
const t = await connect(OUT, report);
await t.ev(`localStorage.setItem('gitnexus.locale', 'pt-BR'); localStorage.setItem('gitnexus.autoFetch', '0'); localStorage.removeItem('gitnexus.home')`);
const root = tmpRoot('gn-dicas-');
const src = mkRepo(root, 'origem', { files: { 'a.txt': 'a\n' }, branch: 'main' });
for (let i = 0; i < 3; i++) git(src, 'commit', '-q', '--allow-empty', '-m', `c${i}`);
git(root, 'clone', '-q', '--depth', '1', `file:///${src.replace(/\\/g, '/').replace(/^\//, '')}`, 'loja');
const repo = join(root, 'loja');
mkdirSync(join(repo, 'web', 'node_modules', 'x'), { recursive: true });
writeFileSync(join(repo, 'web', 'node_modules', 'x', 'index.js'), '1\n');
git(repo, 'add', '-f', '.');
git(repo, '-c', 'user.name=T', '-c', 'user.email=t@t', 'commit', '-qm', 'x');
// o computador de quem roda o teste pode ter estas opções ligadas para todos os repositórios: aqui elas começam desligadas
for (const k of ['core.untrackedCache', 'core.fsmonitor']) git(repo, 'config', '--local', k, 'false');
await t.ev(`window.gitNexus.addRepositoryPath(${lit(repo)})`);
await t.ev('location.reload()');
await t.until(`document.querySelector('li.repo')`, 20000);
const q = (id) => `[data-testid="${id}"]`;
const idle = () => t.until(`!document.querySelector(${lit(q('health-doing'))})`, 30000);
const openTool = async () => {
  await t.ev(`document.querySelector('li.repo .repo__btns button').click()`);
  await t.until(`document.querySelector('.rv__btns')`, 20000);
  await t.key('k', 2);
  await t.until(`document.querySelector('.cp__input')`, 5000);
  await t.ev(`(() => { const i = document.querySelector('.cp__input'); i.value = 'ferramentas'; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await sleep(350);
  await t.key('Enter');
  await t.until(`document.querySelector('[data-tool="health"]')`, 10000);
  await t.ev(`document.querySelector('[data-tool="health"]').click()`);
  await t.until(`document.querySelector(${lit(q('health-analyze'))})?.disabled === false`, 10000);
};
const tip = (id) => t.ev(`document.querySelector('[data-tip="${id}"]')?.innerText.replace(/\\s+/g, ' ') ?? ''`);
const btn = (id) => `document.querySelector('[data-tip="${id}"] [data-testid="health-option"]')`;
const local = (key) => {
  try {
    return git(repo, 'config', '--local', '--get', key).trim();
  } catch {
    return '';
  }
};

await openTool();
await t.ev(`document.querySelector(${lit(q('health-analyze'))}).click()`);
await t.until(`document.querySelector(${lit(q('health-tips'))})`, 30000);
t.check('avisa de arquivos gerados que foram versionados, com um exemplo', /1 arquivo gerado está versionado.*web\/node_modules\/x\/index\.js.*atenção/.test(await tip('built')), await tip('built'));
t.check('avisa da cópia rasa e mostra o comando para completar', /Cópia rasa.*git fetch --unshallow.*Copiar/.test(await tip('shallow')), await tip('shallow'));
t.check('os avisos vêm antes das opções', (await t.ev(`[...document.querySelectorAll('[data-tip]')].map((x) => x.dataset.tip).join()`)).startsWith('built,shallow,'), await t.ev(`[...document.querySelectorAll('[data-tip]')].map((x) => x.dataset.tip).join()`));
t.check('as opções dizem se estão ligadas', /desligado.*Ligar$/.test(await tip('untrackedCache')), await tip('untrackedCache'));
t.check('o botão tem nome completo para leitores de tela', (await t.ev(`${btn('untrackedCache')}.getAttribute('aria-label')`)) === 'Ligar: Lembrar dos arquivos novos');
await t.shot('saude-dicas');

// --- ligar e desligar, pelo teclado ---
const when = await t.text(q('health-when'));
await t.ev(`${btn('untrackedCache')}.focus()`);
await t.key('Enter');
await t.until(`/ligado/.test(document.querySelector('[data-tip="untrackedCache"]').innerText) && /Desligar/.test(document.querySelector('[data-tip="untrackedCache"]').innerText)`, 15000);
t.check('pelo teclado: liga só neste repositório, sem analisar de novo', local('core.untrackedCache') === 'true' && (await t.text(q('health-when'))) === when, local('core.untrackedCache'));
await idle();
await t.ev(`${btn('untrackedCache')}.click()`);
await t.until(`/desligado/.test(document.querySelector('[data-tip="untrackedCache"]').innerText)`, 15000);
t.check('e desliga', local('core.untrackedCache') === 'false');
await idle();

// --- manutenção: pergunta antes (o teste cancela) ---
if (/desligado/.test(await tip('maintenance'))) {
  await t.ev(`${btn('maintenance')}.click()`);
  await t.until(`document.querySelector('[role="alertdialog"]')`, 5000);
  const ask = await t.text('[role="alertdialog"]');
  t.check('a manutenção explica a tarefa agendada e pergunta antes, com o foco em Cancelar', /tarefa agendada neste computador/.test(ask) && /mesmo com o app fechado/.test(ask) && (await t.ev(`document.activeElement.hasAttribute('data-cancel')`)), ask);
  await t.shot('saude-manutencao');
  await t.key('Escape');
  await sleep(400);
  t.check('cancelar não liga nada', /desligado/.test(await tip('maintenance')), await tip('maintenance'));
}

// --- um programa escolhido pela pessoa ---
if (await t.count('[data-tip="fsmonitor"]')) {
  git(repo, 'config', '--local', 'core.fsmonitor', 'meu-vigia-que-nao-existe');
  await t.ev(`${btn('untrackedCache')}.click()`);
  await t.until(`/programa que você escolheu/.test(document.querySelector('[data-tip="fsmonitor"]').innerText)`, 15000);
  t.check('um vigia escolhido pela pessoa aparece ligado, sem botão', /ligado/.test(await tip('fsmonitor')) && (await t.count('[data-tip="fsmonitor"] [data-testid="health-option"]')) === 0, await tip('fsmonitor'));
  git(repo, 'config', '--local', '--unset', 'core.fsmonitor');
}

// --- claro, em inglês ---
await t.ev(`localStorage.setItem('gitnexus.locale', 'en'); localStorage.setItem('gitnexus.theme', 'light')`);
await t.ev('location.reload()');
await t.until(`document.querySelector('li.repo, [data-testid="health-panel"]')`, 20000);
if (!(await t.count(q('health-panel')))) await t.ev(`document.querySelector('li.repo .repo__btns button').click()`);
await t.until(`document.querySelector('[data-testid="health-tips"], [data-testid="tools-nav"]')`, 15000);
if (await t.count('[data-tool="health"]')) await t.ev(`document.querySelector('[data-tool="health"]').click()`);
await t.until(`document.querySelector(${lit(q('health-tips'))})`, 10000);
t.check('em inglês, e as dicas continuam depois de recarregar', /1 generated file is versioned.*attention/.test(await tip('built')) && /Shallow copy/.test(await tip('shallow')), await tip('built'));
await t.shot('saude-dicas-claro-en');
await t.ev(`localStorage.setItem('gitnexus.locale', 'pt-BR'); localStorage.removeItem('gitnexus.theme')`);

const appErrors = t.errors().filter((e) => !/favicon|Failed to fetch|ERR_CONNECTION|Failed to load resource/.test(String(e)));
t.check('sem erros no console', appErrors.length === 0, appErrors);
t.close();
