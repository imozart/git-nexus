// Progresso no ícone do app (#331): o que a interface informa ao clonar, ao buscar em todos e ao falhar, e a opção de desligar. Aplicar na barra de
// tarefas é do processo principal (test/taskbar.test.ts); o efeito visual é conferido à mão.
import { join } from 'node:path';
import { connect, git, lit, mkRepo, tmpRoot } from '../lib.mjs';

const OUT = process.argv[2];
const report = {};
process.on('exit', () => console.log(JSON.stringify(report, null, 2)));
const t = await connect(OUT, report);
await t.ev(`localStorage.setItem('gitnexus.locale', 'pt-BR')`);
await t.ev(`localStorage.removeItem('gitnexus.taskbarProgress')`);

const root = tmpRoot('gn-barra-');
const bare = join(root, 'remoto.git');
git(root, 'init', '-q', '--bare', '-b', 'main', bare);
for (const name of ['um', 'dois']) {
  const repo = mkRepo(root, name, { files: { 'a.txt': 'a\n' }, branch: 'main' });
  git(repo, 'remote', 'add', 'origin', bare);
  if (name === 'um') git(repo, 'push', '-q', '-u', 'origin', 'main');
  await t.ev(`window.gitNexus.addRepositoryPath(${lit(repo)})`);
}
await t.ev('location.reload()');
await t.until(`document.querySelectorAll('li.repo').length >= 2`, 20000);
await t.until(`[...document.querySelectorAll('li.repo')].every((r) => !/carregando/i.test(r.textContent))`, 30000);

const calls = () => t.ev('window.__taskbarCalls');
const clear = () => t.ev('window.__taskbarCalls.length = 0');
const ended = () => t.until(`window.__taskbarCalls.length > 1 && window.__taskbarCalls.at(-1).tasks.length === 0`, 40000);
const first = (await calls())[0];
t.check('ao abrir, o app informa a preferência (ligada) sem tarefas', first?.enabled === true && first.tasks.length === 0 && first.failed === false, first);

// --- buscar em todos ---
const fetchAll = async () => {
  await clear();
  await t.ev(`[...document.querySelectorAll('button')].find((b) => /Buscar todos/.test(b.textContent)).click()`);
  await ended();
  return calls();
};
const c1 = await fetchAll();
t.check('buscar em todos: começa sem número, passa por 50 % e some ao fim, sem erro', c1[0].tasks[0]?.percent === null && c1.some((c) => c.tasks[0]?.percent === 50) && c1.at(-1).failed === false, c1);

// --- uma busca que falha ---
git(join(root, 'dois'), 'remote', 'set-url', 'origin', join(root, 'nao-existe.git'));
const c2 = await fetchAll();
t.check('uma busca que falha avisa o erro, e a barra não fica presa', c2.at(-1).failed === true && c2.at(-1).tasks.length === 0, c2.at(-1));

// --- clone ---
const clone = async (url, name) => {
  await clear();
  await t.ev(`document.querySelector('[data-testid="home-clone"]').click()`);
  await t.until(`document.querySelector('[data-testid="create-clone"]')`, 8000);
  const set = (id, v) => t.ev(`(() => { const e = document.querySelector('[data-testid="${id}"]'); e.value = ${lit(v)}; e.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await set('create-url', url);
  await set('create-parent', root);
  await set('create-name', name);
  await t.until(`!document.querySelector('[data-testid="create-submit"]').disabled`, 5000);
  await t.ev(`document.querySelector('[data-testid="create-submit"]').click()`);
  await ended();
  return calls();
};
const c3 = await clone(join(root, 'nao-existe.git'), 'ruim');
t.check('clone que falha: acende e termina com erro', /^clone:/.test(c3[0].tasks[0]?.id ?? '') && c3.at(-1).failed === true, c3);
await t.ev(`[...document.querySelectorAll('[data-testid="create-clone"] button')].find((b) => /Cancelar/.test(b.textContent)).click()`);
const c4 = await clone(bare, 'bom');
t.check('clone que dá certo: acende e some, sem erro', c4[0].tasks.length === 1 && c4.at(-1).failed === false, c4);

// --- a opção ---
await t.ev('location.reload()');
await t.until(`document.querySelectorAll('li.repo').length >= 2`, 20000);
await t.ev(`document.querySelector('[data-testid="settings-open"]').click()`);
await t.until(`document.querySelector('[data-testid="settings-taskbar"]')`, 8000);
t.check('a opção está em Geral e vem ligada', (await t.ev(`document.querySelector('[data-testid="settings-taskbar"]').checked`)) === true);
await t.ev(`document.querySelector('[data-setting="taskbar-progress"]').scrollIntoView({ block: 'center' })`);
await t.shot('barra-tarefas-opcao');
await clear();
await t.ev(`document.querySelector('[data-testid="settings-taskbar"]').click()`);
await t.until(`window.__taskbarCalls.length`, 5000);
t.check('desligar vale na hora e fica guardado', (await calls()).at(-1).enabled === false && (await t.ev(`localStorage.getItem('gitnexus.taskbarProgress')`)) === '0');
await t.ev('location.reload()');
await t.until(`window.__taskbarCalls?.length`, 20000);
t.check('ao reabrir, o app informa que está desligada', (await calls())[0].enabled === false);
await t.ev(`localStorage.removeItem('gitnexus.taskbarProgress')`);

const appErrors = t.errors().filter((e) => !/favicon|Failed to fetch|ERR_CONNECTION|Failed to load resource/.test(String(e)));
t.check('sem erros no console', appErrors.length === 0, appErrors);
t.close();
