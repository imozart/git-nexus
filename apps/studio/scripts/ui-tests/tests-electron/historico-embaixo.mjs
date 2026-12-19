// #476: na JANELA REAL do Electron, Histórico › Exibir › "Embaixo" põe o detalhe sob a lista, com o mouse de verdade (eventos do CDP, não `.click()`).
// A causa era o detalhe escondido (Esc ou "Mostrar o detalhe" desmarcado): a posição mudava num painel fechado. Agora escolher a posição o mostra.
import { connect, git, mkRepo, sleep, tmpRoot } from '../lib.mjs';

const OUT = process.argv[2];
const report = {};
process.on('exit', () => console.log(JSON.stringify(report, null, 2)));
const t = await connect(OUT, report);
await t.ev(`localStorage.setItem('gitnexus.locale', 'pt-BR')`);
const root = tmpRoot('gn-e2e-embaixo-');
const repo = mkRepo(root, 'embaixo', { files: { 'a.txt': 'um\n' } });
for (let i = 0; i < 5; i++) git(repo, 'commit', '-q', '--allow-empty', '-m', `c${i}`);
t.check('abre o repositório', await t.openRepo(repo, 'embaixo'));
const P = `[...document.querySelectorAll('.core__pane')].find((p) => p.offsetParent)`;
await t.ev(`[...${P}.querySelectorAll('[data-testid="repo-view-tab"]')].find((b) => /Histórico/.test(b.textContent)).click()`);
await t.until(`${P}?.querySelector('[data-testid="gv-row"]')`, 20000);
await sleep(800);
const mouse = async (sel) => {
  const r = await t.ev(`(() => { const e = ${sel}; if (!e) return null; e.scrollIntoView({ block: 'nearest' }); const b = e.getBoundingClientRect(); return { x: Math.round(b.left + b.width / 2), y: Math.round(b.top + b.height / 2) }; })()`);
  if (!r) return false;
  for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await t.send('Input.dispatchMouseEvent', { type, x: r.x, y: r.y, button: 'left', clickCount: 1 });
  return true;
};
const state = () => t.ev(`(() => { const b = ${P}.querySelector('.gv__body'); const d = ${P}.querySelector('.gv__detail'); return { cls: b.className, dir: getComputedStyle(b).flexDirection, detail: !!d && !!d.offsetParent, sep: ${P}.querySelector('[data-testid="gv-sep"]')?.getAttribute('aria-orientation') ?? null }; })()`);
await mouse(`${P}.querySelectorAll('[data-testid="gv-row"]')[1]`);
await sleep(500);
const exibir = `${P}.querySelector('[data-testid="gv-display"]')`;
t.check('o botão Exibir existe', await mouse(exibir));
await sleep(500);
const opt = (label) => `[...(${P}.querySelector('[data-testid="gv-split"]')?.querySelectorAll('button, [role="radio"]') ?? [])].find((b) => b.textContent.trim() === '${label}')`;
t.check('o popover Exibir abriu com a opção Embaixo', !!(await t.ev(`!!${opt('Embaixo')}`)));
await mouse(opt('Embaixo'));
await sleep(700);
const s1 = await state();
t.check('Embaixo, com o mouse: o detalhe vai para baixo da lista e a divisória fica horizontal', s1.dir === 'column' && s1.sep === 'horizontal', s1);
await t.shot('e2e-embaixo');

// o caso da #476: o detalhe escondido (Esc). Escolher a posição tem de mostrá-lo, senão "nada acontece".
await mouse(opt('Ao lado'));
await sleep(500);
await mouse(exibir); // fecha o popover
await sleep(300);
await mouse(`${P}.querySelectorAll('[data-testid="gv-row"]')[2]`);
await sleep(300);
await t.key('Escape');
await sleep(500);
const s2 = await state();
t.check('Esc esconde o detalhe', !s2.detail, s2);
await t.shot('e2e-escondido');
await mouse(exibir);
await sleep(500);
await mouse(opt('Embaixo'));
await sleep(700);
const s3 = await state();
t.check('com o detalhe escondido, escolher Embaixo mostra o detalhe, já embaixo', s3.detail && s3.dir === 'column' && s3.sep === 'horizontal', s3);
t.check('e "Mostrar o detalhe" fica marcado', await t.ev(`${P}.querySelector('[data-testid="gv-detail-toggle"]').checked`));
await t.shot('e2e-embaixo-escondido');
t.check('o git real tem os commits que a lista mostrou', git(repo, 'rev-list', '--count', 'HEAD').trim() === '6');
t.check('nenhum erro no console da janela', t.errors().length === 0, t.errors().slice(0, 3));
t.close();
