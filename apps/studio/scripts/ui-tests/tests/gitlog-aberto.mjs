// Abrir um repositório com o Log do Git já aberto (#373): não dá erro, e a lista abre rolada até o fim.
import { connect, lit, mkRepo, repoPathOf, sleep, tmpRoot } from '../lib.mjs';

const OUT = process.argv[2];
const report = {};
process.on('exit', () => console.log(JSON.stringify(report, null, 2)));
const t = await connect(OUT, report);
await t.ev(`localStorage.setItem('gitnexus.locale', 'pt-BR'); localStorage.setItem('gitnexus.autoFetch', '0'); localStorage.setItem('gitnexus.showGitLog', '1'); localStorage.setItem('gitnexus.gitLogFilter', 'all')`);

const repo = mkRepo(tmpRoot('gn-loga-'), 'aberto', { files: { 'a.txt': 'um\n' } });
await t.openRepo(repo, 'aberto');
await t.until(`document.querySelector('.log__body')`, 15000);
t.check('o painel já abre aberto', (await t.count('.log__body')) === 1);
// comandos suficientes para a lista passar da altura do painel
const tabRepo = await repoPathOf(t);
for (let i = 0; i < 4; i++) await t.ev(`Promise.all(Array.from({ length: 10 }, () => window.gitNexus.getGitStatus(${lit(tabRepo)})))`);
await t.until(`document.querySelectorAll('.log__row').length > 30`, 15000);
await sleep(500);
const pos = await t.ev(`(() => { const b = document.querySelector('.log__body'); return { top: b.scrollTop, end: b.scrollHeight - b.clientHeight }; })()`);
t.check('a lista acompanha o fim', pos.end > 50 && pos.end - pos.top < 14, pos);
t.check('a faixa de erro inesperado não aparece', (await t.count('[data-testid="app-error"]')) === 0, await t.text('[data-testid="app-error"]'));
await t.shot('log-aberto');
const appErrors = t.errors().filter((e) => !/favicon|Failed to fetch|ERR_CONNECTION|Failed to load resource/.test(String(e)));
t.check('sem erros no console', appErrors.length === 0, appErrors);
await t.ev(`localStorage.removeItem('gitnexus.showGitLog'); localStorage.removeItem('gitnexus.gitLogFilter')`);
t.close();
