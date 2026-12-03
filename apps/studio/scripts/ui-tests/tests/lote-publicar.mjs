// Ações em lote que criam e publicam (#308), com git de verdade: criar branch e tag em vários, a confirmação com a lista exata antes de mexer no servidor, o que fica
// de fora, o envio recusado e repetir só o que falhou.
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { connect, git, lit, mkRepo, sleep, tmpRoot } from '../lib.mjs';

const OUT = process.argv[2];
const report = {};
process.on('exit', () => console.log(JSON.stringify(report, null, 2)));
const t = await connect(OUT, report);
await t.ev(`localStorage.setItem('gitnexus.locale', 'pt-BR'); localStorage.setItem('gitnexus.autoFetch', '0'); localStorage.setItem('gitnexus.home', '{"sort":"name"}')`);
const root = tmpRoot('gn-lotep-');
const names = ['api', 'caixa', 'loja', 'zero'];
for (const n of names) {
  const src = mkRepo(root, n === 'zero' ? n : `${n}-src`, { files: { 'a.txt': 'a\n' }, branch: 'main' });
  if (n !== 'zero') {
    git(root, 'clone', '-q', '--bare', src, `${n}.git`);
    git(root, 'clone', '-q', `${n}.git`, n);
    git(join(root, n), 'config', 'user.name', 'T');
    git(join(root, n), 'config', 'user.email', 't@t');
  }
  await t.ev(`window.gitNexus.addRepositoryPath(${lit(join(root, n))})`);
}
writeFileSync(join(root, 'caixa', 'a.txt'), 'mudou\n');
const server = (n) => git(join(root, `${n}.git`), 'for-each-ref', '--format=%(refname)');
await t.ev('location.reload()');
await t.until(`document.querySelectorAll('li.repo').length >= 4`, 20000);
await t.until(`[...document.querySelectorAll('li.repo')].every((r) => !/carregando/i.test(r.textContent))`, 30000);
const q = (id) => `[data-testid="${id}"]`;
const click = async (id, wait = 250) => {
  await t.ev(`document.querySelector(${lit(q(id))}).click()`);
  await sleep(wait);
};
const type = async (id, v) => {
  await t.ev(`(() => { const e = document.querySelector(${lit(q(id))}); e.value = ${lit(v)}; e.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await sleep(150);
};
const pick = async (label) => {
  await t.ev(`document.querySelector('.bt .cbx__btn').click()`);
  await t.until(`document.querySelector('.cbx__opt')`, 5000);
  await t.ev(`[...document.querySelectorAll('.cbx__opt')].find((o) => o.textContent.trim() === ${lit(label)}).dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }))`);
  await sleep(250);
};
const rows = () => t.ev(`Object.fromEntries([...document.querySelectorAll('.bt tbody tr')].map((r) => [r.dataset.repo, r.dataset.state + ' | ' + r.querySelector('.bt__text').firstChild.textContent.trim()]))`);
const preview = async () => {
  await click('batch-preview');
  await t.until(`document.querySelector(${lit(q('batch-run'))}) || document.querySelector(${lit(q('batch-error'))})`, 30000);
  await sleep(150);
};
const finish = () => t.until(`document.querySelector(${lit(q('batch-md'))})`, 60000);
const dialog = () => t.text('[role="alertdialog"]');
const confirm = (yes) => t.ev(`[...document.querySelectorAll('[role="alertdialog"] button')].find((b) => ${yes ? `!b.hasAttribute('data-cancel')` : `b.hasAttribute('data-cancel')`}).click()`);

// --- criar branch, sem publicar ---
await click('home-batch');
await pick('Criar branch');
t.check('sem nome não há prévia', await t.ev(`document.querySelector(${lit(q('batch-preview'))}).disabled`));
t.check('os campos têm nome para leitores de tela', (await t.ev(`['batch-branch', 'batch-base'].map((id) => document.querySelector('[data-testid="' + id + '"]').getAttribute('aria-label')).join('|')`)) === 'Nome da branch nova|Criar a partir de');
await type('batch-branch', 'feat/nota');
await type('batch-base', 'main; ls');
await preview();
t.check('uma base que não é nome de branch é recusada', /não é um nome de branch válido/.test((await t.text(q('batch-error'))) ?? ''), await t.text(q('batch-error')));
await type('batch-base', 'main');
await preview();
const p1 = await rows();
t.check('a prévia: cria em quem está limpo', /^waiting \| vai criar feat\/nota a partir de main/.test(p1.api) && /alterações pendentes/.test(p1.caixa) && /^waiting/.test(p1.zero), p1);
await click('batch-run');
await finish();
t.check('sem publicar, não pergunta nada e o servidor não muda', /api:|criada/.test(JSON.stringify(await rows())) && !server('api').includes('feat/nota') && git(join(root, 'api'), 'branch', '--show-current').trim() === 'feat/nota', await rows());

// --- publicar a que já existe aqui: só envia, com confirmação ---
await click('batch-publish');
t.check('marcar "Publicar também" apaga a prévia antiga', (await t.count('.bt tbody tr')) === 0);
await type('batch-base', '');
await preview();
const p2 = await rows();
t.check('a que já existe, no mesmo commit, vai só ser publicada; sem remoto fica de fora', /já existe aqui: vai só publicar em origin/.test(p2.api) && /já existe aqui/.test(p2.loja) && /não tem remoto/.test(p2.zero), p2);
await click('batch-run');
await t.until(`document.querySelector('[role="alertdialog"]')`, 5000);
t.check('publicar pede confirmação, com a lista e a contagem exatas', /Publicar em 2 repositórios\?/.test(await dialog()) && /api \(origin\), loja \(origin\)/.test(await dialog()) && !/caixa|zero/.test(await dialog()), await dialog());
t.check('o foco começa em Cancelar', await t.ev(`document.activeElement.hasAttribute('data-cancel')`));
await t.shot('lote-confirmar');
await confirm(false);
await sleep(300);
t.check('cancelar não roda nada', !server('api').includes('feat/nota') && (await rows()).api.startsWith('waiting'));
// um servidor que recusa o envio
mkdirSync(join(root, 'loja.git', 'hooks'), { recursive: true });
writeFileSync(join(root, 'loja.git', 'hooks', 'pre-receive'), '#!/bin/sh\nexit 1\n', { mode: 0o755 });
await click('batch-run');
await t.until(`document.querySelector('[role="alertdialog"]')`, 5000);
await confirm(true);
await finish();
const r2 = await rows();
t.check('publica; o que o servidor recusou aparece como falha', /^ok \| feat\/nota publicada em origin/.test(r2.api) && r2.loja.startsWith('failed') && server('api').includes('refs/heads/feat/nota') && !server('loja').includes('feat/nota'), r2);
rmSync(join(root, 'loja.git', 'hooks', 'pre-receive'));
await click('batch-retry');
await t.until(`document.querySelector(${lit(q('batch-run'))})`, 20000);
await click('batch-run');
await t.until(`document.querySelector('[role="alertdialog"]')`, 5000);
t.check('repetir pede confirmação só para o que falhou', /Publicar em 1 repositório\?/.test(await dialog()) && /loja \(origin\)/.test(await dialog()) && !/api/.test(await dialog()), await dialog());
await confirm(true);
await finish();
t.check('e agora chega ao servidor', server('loja').includes('refs/heads/feat/nota'), await rows());
await click('batch-close');

// --- tag ---
await click('home-batch');
await pick('Criar tag');
await type('batch-branch', 'v2.1.0');
t.check('a tag precisa de mensagem', await t.ev(`document.querySelector(${lit(q('batch-preview'))}).disabled`));
await type('batch-message', 'Versão 2.1 "final"');
await click('batch-publish');
await preview();
const p3 = await rows();
t.check('a prévia diz o commit e o remoto, e alterações pendentes não impedem', /vai criar a tag v2\.1\.0 no commit [0-9a-f]{7} e publicar em origin/.test(p3.caixa) && /não tem remoto/.test(p3.zero), p3);
await t.shot('lote-tag');
await click('batch-run');
await t.until(`document.querySelector('[role="alertdialog"]')`, 5000);
t.check('a confirmação lista os três', /Publicar em 3 repositórios\?/.test(await dialog()) && /v2\.1\.0/.test(await dialog()), await dialog());
await t.key('Escape');
await sleep(300);
t.check('Esc na confirmação volta para a prévia', (await t.count('[role="alertdialog"]')) === 0 && (await t.count(q('batch-run'))) === 1);
await click('batch-run');
await t.until(`document.querySelector('[role="alertdialog"]')`, 5000);
await confirm(true);
await finish();
t.check('a tag anotada chega aos três servidores, com a mensagem exata', ['api', 'caixa', 'loja'].every((n) => git(join(root, `${n}.git`), 'for-each-ref', '--format=%(contents:subject)', 'refs/tags/v2.1.0').trim() === 'Versão 2.1 "final"'), await rows());

// --- publicar uma tag que já existe ---
await pick('Publicar uma tag');
await type('batch-branch', 'v2.1.0');
await preview();
await click('batch-run');
await t.until(`document.querySelector('[role="alertdialog"]')`, 5000);
await confirm(true);
await finish();
t.check('a tag que o servidor já tem fica de fora', (await rows()).api === 'skipped | v2.1.0 já existe no servidor', await rows());
await click('batch-close');

// --- claro, em inglês ---
await t.ev(`localStorage.setItem('gitnexus.locale', 'en'); localStorage.setItem('gitnexus.theme', 'light')`);
await t.ev('location.reload()');
await t.until(`document.querySelectorAll('li.repo').length >= 4`, 20000);
await click('home-batch');
await pick('Create branch');
await type('batch-branch', 'feat/other');
await click('batch-publish');
await preview();
t.check('em inglês', /will create feat\/other from feat\/nota, switch to it and publish it to origin/.test((await rows()).api), await rows());
await t.shot('lote-branch-claro-en');
await t.ev(`localStorage.setItem('gitnexus.locale', 'pt-BR'); localStorage.removeItem('gitnexus.theme'); localStorage.removeItem('gitnexus.home')`);

const appErrors = t.errors().filter((e) => !/favicon|Failed to fetch|ERR_CONNECTION|Failed to load resource/.test(String(e)));
t.check('sem erros no console', appErrors.length === 0, appErrors);
t.close();
