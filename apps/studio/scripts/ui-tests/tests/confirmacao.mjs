// Confirmação de ação que apaga (#421, parte 4). Confere, com Git de verdade e um remoto local:
// - apagar uma tag: o quadrado com a lixeira, a explicação ligada ao diálogo (aria-describedby), o foco em Cancelar e o botão vermelho sólido
//   com a lixeira; a tag local que está no remoto ganha "Apagar também no remoto", que apaga as duas numa ação só; a que não está, não;
// - descartar: "Não perguntar de novo" desliga a mesma opção de Configurações e avisa onde religar; o próximo descarte vai direto;
// - uma confirmação que não apaga (cherry-pick) fica sem o quadrado e com o botão azul;
// - tema claro e inglês, e o contraste do botão vermelho.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { connect, git, lit, mkRepo, sleep, tmpRoot } from '../lib.mjs';

const OUT = process.argv[2];
const report = {};
process.on('exit', () => console.log(JSON.stringify(report, null, 2)));
const t = await connect(OUT, report);
await t.ev(`localStorage.setItem('gitnexus.locale', 'pt-BR'); localStorage.setItem('gitnexus.autoFetch', '0'); localStorage.setItem('gitnexus.toolsSection', 'tags'); localStorage.removeItem('gitnexus.theme'); localStorage.removeItem('gitnexus.confirmOff')`);

const root = tmpRoot('gn-cf-');
const remote = join(root, 'remote.git');
git(root, 'init', '--bare', '-b', 'main', remote);
const repo = mkRepo(root, 'confirmar', { files: { 'a.txt': 'um\n' } });
git(repo, 'remote', 'add', 'origin', remote);
git(repo, 'push', '-q', '-u', 'origin', 'main');
git(repo, 'tag', 'v1.0.0');
git(repo, 'tag', 'v1.1.0');
git(repo, 'push', '-q', 'origin', 'v1.0.0', 'v1.1.0');
git(repo, 'tag', 'so-local');
const remoteTags = () => git(repo, 'ls-remote', '--tags', '--refs', 'origin').split('\n').map((l) => /refs\/tags\/(.+)$/.exec(l)?.[1]).filter(Boolean).sort();
const localTags = () => git(repo, 'tag').split('\n').filter(Boolean).sort();

const openRepo = async () => {
  await t.ev(`window.gitNexus.addRepositoryPath(${lit(repo)})`);
  await t.ev('location.reload()');
  await t.until(`document.querySelectorAll('li.repo').length >= 1`, 20000);
  await t.until(`[...document.querySelectorAll('li.repo')].every((r) => !/carregando|loading/i.test(r.textContent))`, 30000);
  await t.ev(`document.querySelector('li.repo .repo__btns button').click()`);
  await t.until(`document.querySelector('.rv__btns')`, 20000);
  await t.ev(`document.querySelector('[data-testid="app-error-close"]')?.click()`);
};
const tab = async (re) => {
  await t.ev(`[...document.querySelectorAll('[data-testid="repo-view-tab"]')].find((b) => ${re}.test(b.textContent))?.click()`);
  await sleep(400);
};
const row = (n) => `document.querySelector('[data-tag="${n}"]')`;
/** O que o diálogo aberto mostra e como está ligado. */
const dlg = () =>
  t.ev(`(() => {
    const d = document.querySelector('[role="alertdialog"]');
    if (!d) return null;
    const go = d.querySelector('[data-testid="confirm-go"]');
    const text = d.getAttribute('aria-describedby') && document.getElementById(d.getAttribute('aria-describedby'));
    const opt = d.querySelector('[data-testid="confirm-option"]');
    return {
      mark: !!d.querySelector('[data-testid="confirm-mark"] svg'), markHidden: d.querySelector('[data-testid="confirm-mark"]')?.getAttribute('aria-hidden') === 'true',
      described: !!text && text.textContent.trim().length > 0, focusCancel: document.activeElement?.hasAttribute('data-cancel') ?? false,
      goKind: go?.dataset.kind, goSolid: go?.classList.contains('gn-btn--solid') && go?.classList.contains('gn-btn--tone-danger'), goIcon: !!go?.querySelector('svg'),
      goText: go?.textContent.trim(), last: [...d.querySelectorAll('.dlg__btns button')].pop() === go,
      option: opt ? { label: opt.closest('label').textContent.trim(), checked: opt.checked } : null,
      goBg: go ? getComputedStyle(go).backgroundColor : '', goFg: go ? getComputedStyle(go).color : '',
    };
  })()`);
const contrast = (fg, bg) => {
  const rgb = (c) => c.match(/\d+(\.\d+)?/g).slice(0, 3).map(Number);
  const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const a = lum(rgb(fg)), b = lum(rgb(bg));
  return Math.round(((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)) * 100) / 100;
};
const confirm = async () => {
  await t.ev(`document.querySelector('[data-testid="confirm-go"]').click()`);
  await sleep(1200);
};

await openRepo();

// ---- 1. apagar a tag: o desenho da confirmação ---------------------------------------------------------------------------------------------
await tab(/Ferramentas/);
await t.until(`${row('v1.0.0')}`, 15000);
await t.until(`${row('v1.0.0')}?.querySelector('[data-testid="tag-delete-remote"]')`, 15000); // a consulta ao remoto terminou
await t.ev(`${row('v1.0.0')}.querySelector('[data-testid="tag-delete"]').click()`);
await t.until(`document.querySelector('[role="alertdialog"]')`, 5000);
await sleep(300);
const d1 = await dlg();
t.check('apagar a tag: o quadrado com o ícone de perigo (escondido do leitor de tela)', d1?.mark && d1.markHidden, d1);
t.check('a explicação está ligada ao diálogo (aria-describedby) e o foco começa em Cancelar', d1?.described && d1.focusCancel, d1);
t.check('o botão de apagar é vermelho sólido, com a lixeira, e é o último', d1?.goKind === 'primary' && d1.goSolid && d1.goIcon && d1.last && d1.goText === 'Apagar', d1);
t.check('o botão vermelho tem contraste de pelo menos 4,5:1', contrast(d1.goFg, d1.goBg) >= 4.5, { fg: d1.goFg, bg: d1.goBg, ratio: contrast(d1.goFg, d1.goBg) });
t.check('a tag que está no remoto ganha a opção "Apagar também no remoto", desmarcada', d1?.option?.label === 'Apagar também no remoto' && d1.option.checked === false, d1?.option);
await t.shot('confirmacao-tag');

// Enter com o foco em Cancelar não apaga
await t.key('Enter');
await sleep(500);
t.check('Enter (o foco está em Cancelar) não apaga', (await t.count('[role="alertdialog"]')) === 0 && localTags().includes('v1.0.0'));

// ---- 2. "Apagar também no remoto" --------------------------------------------------------------------------------------------------------
await t.ev(`${row('v1.0.0')}.querySelector('[data-testid="tag-delete"]').click()`);
await t.until(`document.querySelector('[data-testid="confirm-option"]')`, 5000);
await t.ev(`document.querySelector('[data-testid="confirm-option"]').click()`);
await confirm();
for (let i = 0; i < 25 && remoteTags().includes('v1.0.0'); i++) await sleep(200);
t.check('marcada: a tag sai daqui e do remoto numa ação só', !localTags().includes('v1.0.0') && !remoteTags().includes('v1.0.0') && remoteTags().includes('v1.1.0'), { local: localTags(), remote: remoteTags() });
t.check('e a tela diz que apagou nos dois lugares', /apagada aqui e no remoto/.test((await t.ev(`document.body.innerText`)) ?? ''));

// sem marcar, só a local; e quem não está no remoto não tem a opção
await t.ev(`${row('v1.1.0')}.querySelector('[data-testid="tag-delete"]').click()`);
await t.until(`document.querySelector('[role="alertdialog"]')`, 5000);
t.check('a opção começa desmarcada a cada vez', (await dlg())?.option?.checked === false);
await confirm();
t.check('sem marcar: só a local sai; a do remoto fica', !localTags().includes('v1.1.0') && remoteTags().includes('v1.1.0'), { local: localTags(), remote: remoteTags() });
await t.until(`${row('so-local')}`, 8000);
await t.ev(`${row('so-local')}.querySelector('[data-testid="tag-delete"]').click()`);
await t.until(`document.querySelector('[role="alertdialog"]')`, 5000);
t.check('a tag só local não tem a opção do remoto', (await dlg())?.option === null);
await t.key('Escape');
await sleep(300);

// ---- 3. descartar: "Não perguntar de novo" -----------------------------------------------------------------------------------------------
await tab(/Alterações/);
const P = '.core__pane:not([style*="display: none"]) ';
const rowA = `${P}.file[data-path="a.txt"]`;
const discardA = async () => {
  await t.ev(`window.dispatchEvent(new Event('focus'))`);
  await t.until(`document.querySelector(${lit(rowA)})`, 15000);
  await t.ev(`document.querySelector(${lit(rowA)}).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 200, clientY: 250 }))`);
  await sleep(400);
  await t.ev(`[...document.querySelectorAll('[role="menuitem"]')].find((e) => /Descartar|Discard/.test(e.textContent)).click()`);
  await sleep(700);
};
// o app regrava o arquivo ao descartar: por um instante ele pode não existir
const readA = () => {
  try {
    return readFileSync(join(repo, 'a.txt'), 'utf8');
  } catch {
    return null;
  }
};
writeFileSync(join(repo, 'a.txt'), 'mexido\n');
await discardA();
const d3 = await dlg();
t.check('descartar: a lixeira, o botão vermelho e a opção "Não perguntar de novo"', d3?.mark && d3.goSolid && d3.option?.label === 'Não perguntar de novo' && !d3.option.checked, d3);
await t.shot('confirmacao-descartar');
await t.ev(`document.querySelector('[data-testid="confirm-option"]').click()`);
await confirm();
for (let i = 0; i < 25 && readA() !== 'um\n'; i++) await sleep(200);
t.check('marcada: descarta e para de perguntar (a mesma opção de Configurações)', readA() === 'um\n' && (await t.ev(`localStorage.getItem('gitnexus.confirmOff')`)) === 'discard');
const told = await t.ev(`[...document.querySelectorAll('[data-testid="toast"]')].map((e) => e.innerText).join(' | ')`);
t.check('um aviso diz que não vai mais perguntar e onde religar', /Não vai mais perguntar antes/.test(told) && /Configurações > Geral > Perguntar antes de/.test(told), told);
writeFileSync(join(repo, 'a.txt'), 'de novo\n');
await discardA();
for (let i = 0; i < 25 && readA() !== 'um\n'; i++) await sleep(200);
t.check('o próximo descarte vai direto, sem perguntar', (await t.count('[role="alertdialog"]')) === 0 && readA() === 'um\n');
await t.ev(`localStorage.removeItem('gitnexus.confirmOff')`);

// ---- 4. uma confirmação que não apaga: cherry-pick no Grafo ------------------------------------------------------------------------------
git(repo, 'switch', '-q', '-c', 'outra');
writeFileSync(join(repo, 'b.txt'), 'b\n');
git(repo, 'add', '.');
git(repo, 'commit', '-qm', 'feat: b');
git(repo, 'switch', '-q', 'main');
await openRepo();
await tab(/Histórico|History/);
await t.until(`document.querySelector('.gv__detail, .row')`, 15000);
await sleep(500);
// o Grafo mostra a branch atual por padrão; o commit a aplicar está noutra: "Todos"
await t.ev(`document.querySelector('[data-testid="gf-btn"]').click()`);
await t.until(`document.querySelector('[data-testid="gf-scope"]')`, 5000);
await t.ev(`[...document.querySelector('[data-testid="gf-scope"]').querySelectorAll('button')].find((b) => b.textContent.trim() === 'Todos').click()`);
await t.ev(`document.querySelector('[data-testid="gf-close"]').click()`);
await sleep(900);
await t.until(`[...document.querySelectorAll('.row')].some((r) => r.textContent.includes('feat: b'))`, 15000);
await t.ev(`[...document.querySelectorAll('.row')].find((r) => r.textContent.includes('feat: b')).click()`);
await t.until(`document.querySelector('[data-testid="cherry-pick"]')`, 8000);
await t.ev(`document.querySelector('[data-testid="cherry-pick"]').click()`);
await t.until(`document.querySelector('[role="alertdialog"]')`, 5000);
await sleep(300);
const d4 = await dlg();
t.check('cherry-pick (não apaga): sem o quadrado de perigo, botão azul, com "Não perguntar de novo"', d4 && !d4.mark && d4.goKind === 'primary' && !d4.goSolid && d4.option?.label === 'Não perguntar de novo', d4);
await t.key('Escape');
await sleep(300);

// ---- 5. tema claro e inglês --------------------------------------------------------------------------------------------------------------
await t.ev(`localStorage.setItem('gitnexus.theme', 'light'); localStorage.setItem('gitnexus.locale', 'en')`);
git(repo, 'tag', 'v2.0.0');
git(repo, 'push', '-q', 'origin', 'v2.0.0');
await openRepo();
await tab(/Tools/);
await t.until(`${row('v2.0.0')}?.querySelector('[data-testid="tag-delete-remote"]')`, 15000);
await t.ev(`${row('v2.0.0')}.querySelector('[data-testid="tag-delete"]').click()`);
await t.until(`document.querySelector('[role="alertdialog"]')`, 5000);
await sleep(300);
const d5 = await dlg();
t.check('em inglês: "Also delete it on the remote" e o botão "Delete"', d5?.option?.label === 'Also delete it on the remote' && d5.goText === 'Delete', d5);
t.check('tema claro: o botão vermelho tem contraste de pelo menos 4,5:1', contrast(d5.goFg, d5.goBg) >= 4.5, { fg: d5.goFg, bg: d5.goBg, ratio: contrast(d5.goFg, d5.goBg) });
await t.shot('confirmacao-claro-en');
await t.key('Escape');
await t.ev(`localStorage.removeItem('gitnexus.theme'); localStorage.setItem('gitnexus.locale', 'pt-BR')`);

const appErrors = t.errors().filter((e) => !/favicon|Failed to fetch|ERR_CONNECTION|Failed to load resource|chrome-extension|Could not establish connection/.test(String(e)));
t.check('nenhum erro da interface no console', appErrors.length === 0, appErrors);
t.close();
