// Saúde do repositório: os maiores arquivos da história (#310), com git de verdade: o que existe, o que já foi apagado, LFS, o aviso de 10 MB, a explicação de como
// tirar do histórico (o app nunca executa), o que fica guardado e o inglês.
import { randomBytes } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { connect, git, lit, mkRepo, sleep, tmpRoot } from '../lib.mjs';

const OUT = process.argv[2];
const report = {};
process.on('exit', () => console.log(JSON.stringify(report, null, 2)));
const t = await connect(OUT, report);
await t.ev(`localStorage.setItem('gitnexus.locale', 'pt-BR'); localStorage.setItem('gitnexus.autoFetch', '0'); localStorage.removeItem('gitnexus.home')`);
const root = tmpRoot('gn-grandes-');
const repo = mkRepo(root, 'loja', { files: { 'a.txt': 'a\n' }, branch: 'main' });
const put = (f, size, msg) => {
  writeFileSync(join(repo, f), randomBytes(size));
  git(repo, '--literal-pathspecs', 'add', '--', f);
  git(repo, 'commit', '-qm', msg);
  return git(repo, 'rev-parse', '--short=7', 'HEAD').trim();
};
const video = put('vídeo da loja.mp4', 11 * 1024 * 1024, 'põe o vídeo');
git(repo, 'rm', '-q', 'vídeo da loja.mp4');
git(repo, 'commit', '-qm', 'tira o vídeo');
put('dados.csv', 300_000, 'dados');
put('a$(x).bin', 1_500_000, 'nome estranho');
await t.ev(`window.gitNexus.addRepositoryPath(${lit(repo)})`);
await t.ev('location.reload()');
await t.until(`document.querySelector('li.repo')`, 20000);
const q = (id) => `[data-testid="${id}"]`;
const click = async (id, wait = 250) => {
  await t.ev(`document.querySelector(${lit(q(id))}).click()`);
  await sleep(wait);
};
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
  await t.until(`document.querySelector(${lit(q('health-panel'))})`, 8000);
};
const row = (p) => t.ev(`[...document.querySelectorAll('.hp__table tbody tr')].find((r) => r.dataset.path === ${lit(p)})?.innerText.replace(/\\s+/g, ' ') ?? ''`);

await openTool();
// o botão só libera depois de ler a última medida
await t.until(`document.querySelector(${lit(q('health-analyze'))})?.disabled === false`, 10000);
t.check('antes de analisar não oferece procurar', (await t.count(q('health-big'))) === 0);
await click('health-analyze');
await t.until(`document.querySelector(${lit(q('health-big'))})`, 30000);
t.check('analisar não procura os arquivos grandes sozinho', (await t.count(q('health-big-table'))) === 0);
await t.ev(`document.querySelector(${lit(q('health-big'))}).focus()`);
await t.key('Enter');
await t.until(`document.querySelector(${lit(q('health-big-table'))})`, 60000);
t.check('pelo teclado: o maior vem primeiro, mesmo já apagado, com o aviso de 10 MB, o LFS e o commit que o trouxe', (await t.ev(`document.querySelector('.hp__table tbody tr').dataset.path`)) === 'vídeo da loja.mp4' && new RegExp(`11 MB.*só no histórico.*mais de 10 MB.*bom para LFS.*${video}`).test(await row('vídeo da loja.mp4')), await row('vídeo da loja.mp4'));
t.check('o que ainda existe diz que está no commit atual', /no commit atual/.test(await row('dados.csv')) && !/LFS|10 MB/.test(await row('dados.csv')), await row('dados.csv'));
t.check('a tabela tem cabeçalhos de coluna e de linha', (await t.ev(`[...document.querySelectorAll('.hp__table thead th')].map((h) => h.scope + ':' + h.textContent.trim()).join('|')`)) === 'col:Arquivo|col:Tamanho|col:Onde está|col:Entrou em' && (await t.ev(`document.querySelector('.hp__table tbody th').scope`)) === 'row');
await t.shot('saude-grandes');

// --- como tirar do histórico: só explica ---
const before = git(repo, 'rev-list', '--all');
await t.ev(`document.querySelector(${lit(q('health-big-how'))}).open = true`);
const how = await t.text(q('health-big-how'));
t.check('explica, avisa e mostra o comando pronto, sem executar', /O GitNexus não faz isso/.test(how) && /todo mundo precisa clonar de novo/.test(how) && how.includes('git filter-repo --invert-paths --path="vídeo da loja.mp4"') && !how.includes('dados.csv'), how);
t.check('um nome que um terminal poderia interpretar não ganha comando', !how.includes('a$(x).bin') && /a\$\(x\)\.bin/.test(await row('a$(x).bin')), how);
await t.ev(`document.querySelector(${lit(q('health-big-copy'))}).click()`);
await sleep(300);
t.check('copiar só copia', /Comando copiado\. Leia o aviso/.test(await t.text(q('health-done'))) && git(repo, 'rev-list', '--all') === before, await t.text(q('health-done')));

// --- fica guardado ---
await click('health-analyze');
await t.until(`!document.querySelector(${lit(q('health-doing'))}) && document.querySelector(${lit(q('health-big-table'))})`, 30000);
t.check('analisar de novo não apaga a lista', (await row('vídeo da loja.mp4')).includes('11 MB'));

// --- claro, em inglês ---
await t.ev(`localStorage.setItem('gitnexus.locale', 'en'); localStorage.setItem('gitnexus.theme', 'light')`);
await t.ev('location.reload()');
await t.until(`document.querySelector('li.repo, [data-testid="health-panel"]')`, 20000);
if (!(await t.count(q('health-panel')))) await t.ev(`document.querySelector('li.repo .repo__btns button').click()`);
await t.until(`document.querySelector('[data-testid="health-big-table"], [data-testid="tools-nav"]')`, 15000);
if (await t.count('[data-tool="health"]')) await t.ev(`document.querySelector('[data-tool="health"]').click()`);
await t.until(`document.querySelector(${lit(q('health-big-table'))})`, 10000);
t.check('em inglês, e a lista continua depois de recarregar', /only in the history.*over 10 MB.*good for LFS/.test(await row('vídeo da loja.mp4')), await row('vídeo da loja.mp4'));
await t.shot('saude-grandes-claro-en');
await t.ev(`localStorage.setItem('gitnexus.locale', 'pt-BR'); localStorage.removeItem('gitnexus.theme')`);

const appErrors = t.errors().filter((e) => !/favicon|Failed to fetch|ERR_CONNECTION|Failed to load resource/.test(String(e)));
t.check('sem erros no console', appErrors.length === 0, appErrors);
t.close();
