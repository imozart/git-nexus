// Roteiro do WSL2 na interface (#318): um repositório DENTRO de uma distribuição, aberto pelo caminho \\wsl$ (o git roda lá dentro). Lista com o selo
// WSL2, alterações com o diff, stage pela caixa do arquivo, commit pelo formulário (o ticket vem da branch), histórico e busca no conteúdo, com capturas.
// Só roda no Windows com GN_WSL_DISTROS=<distro>[,...] (usa a primeira); sem a variável, o run.mjs nem o inclui. O roteiro completo, com o que só
// uma pessoa confere, está em docs/ROTEIRO-WSL.md.
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { connect, lit, sleep } from '../lib.mjs';

const OUT = process.argv[2];
const report = {};
process.on('exit', () => console.log(JSON.stringify(report, null, 2)));
const distro = (process.env.GN_WSL_DISTROS ?? '').split(',')[0].trim();
const name = `gn-roteiro-${Date.now().toString(36)}`;
const linux = `/tmp/${name}/meu-app`;
const repo = `\\\\wsl$\\${distro}\\tmp\\${name}\\meu-app`;
/** Shell dentro da distribuição (montar o cenário e conferir o resultado no git de lá). */
const sh = (script) => execFileSync('wsl.exe', ['-d', distro, '--exec', 'sh', '-c', script], { encoding: 'utf8' });
process.on('exit', () => {
  try {
    sh(`rm -rf /tmp/${name}`);
  } catch {
    /* a distribuição já foi desligada */
  }
});
sh(
  `mkdir -p ${linux}/src && cd ${linux} && git init -q -b main && git config user.name Teste && git config user.email teste@example.com && git config commit.gpgsign false` +
    ` && printf 'export const soma = (a: number, b: number) => a + b;\\n' > src/conta.ts && git add -A && git commit -qm 'feat: conta' && git checkout -qb feature/WSL-1-roteiro`,
);

const t = await connect(OUT, report);
await t.ev(`localStorage.setItem('gitnexus.locale', 'pt-BR')`);
await t.ev(`localStorage.setItem('gitnexus.theme', 'dark')`);
await t.ev(`localStorage.setItem('gitnexus.autoFetch', '0')`);
const shot = async (n) => {
  await t.ev(`(() => { if (!document.getElementById('gn-nopath')) { const s = document.createElement('style'); s.id = 'gn-nopath'; s.textContent = '.rv__path, .sr__path, .repo__path { visibility: hidden !important; }'; document.head.appendChild(s); } })()`);
  await t.shot(n);
};

// ---- a lista: o repositório com o selo WSL2 --------------------------------------------------------------------------------------------------------------
await t.ev(`window.gitNexus.addRepositoryPath(${lit(repo)})`);
await t.ev('location.reload()');
await t.until(`[...document.querySelectorAll('li.repo')].some((x) => x.querySelector('strong')?.textContent.trim() === 'meu-app')`, 30000);
await t.until(`[...document.querySelectorAll('li.repo')].every((r) => !/carregando/i.test(r.textContent))`, 30000);
const row = await t.ev(`[...document.querySelectorAll('li.repo')].find((x) => x.querySelector('strong')?.textContent.trim() === 'meu-app').textContent.replace(/\\s+/g, ' ')`);
t.check('a lista mostra o repositório do WSL com o selo WSL2 e a branch de lá', /WSL2/.test(row) && /feature\/WSL-1-roteiro/.test(row), row);
await shot('wsl-lista');

// ---- alterações: o arquivo editado pelo Windows (9P) aparece, com o diff -------------------------------------------------------------------------------
writeFileSync(`${repo}\\src\\conta.ts`, 'export const soma = (a: number, b: number) => a + b;\nexport const dobro = (a: number) => soma(a, a);\n');
await t.ev(`[...document.querySelectorAll('li.repo')].find((x) => x.querySelector('strong')?.textContent.trim() === 'meu-app').querySelector('.repo__btns button').click()`);
await t.until(`document.querySelector('.rv__btns')`, 30000);
await t.until(`document.querySelector('.rv__id')`, 15000);
t.check('a tela do repositório tem o selo WSL2 ao lado do nome', /WSL2/.test((await t.text('.rv__id')) ?? ''), await t.text('.rv__id'));
await t.until(`[...document.querySelectorAll('.file__name')].some((x) => x.textContent.trim() === 'conta.ts')`, 30000);
await t.ev(`[...document.querySelectorAll('.file__name')].find((x) => x.textContent.trim() === 'conta.ts').click()`);
await t.until(`/dobro/.test(document.body.textContent)`, 15000);
t.check('o diff do arquivo mostra a linha nova', true);
await sleep(600);
await shot('wsl-alteracoes');

// ---- stage pela caixa do arquivo e commit pelo formulário -----------------------------------------------------------------------------------------------
await t.ev(`(() => { const n = [...document.querySelectorAll('.file__name')].find((x) => x.textContent.trim() === 'conta.ts'); let e = n; for (let k = 0; k < 4 && e; k++, e = e.parentElement) { const c = e.querySelector('input[type=checkbox]'); if (c) { c.click(); return true; } } return false; })()`);
await sleep(1500);
const staged = sh(`cd ${linux} && git diff --cached --name-only`).trim();
t.check('o stage chegou ao git da distribuição', staged === 'src/conta.ts', staged);
await t.ev(`(() => { const i = [...document.querySelectorAll('.cf input, .cf textarea')].find((x) => x.placeholder === 'resumo imperativo e curto'); i.value = 'adiciona o dobro'; i.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
await sleep(500);
await t.until(`document.querySelector('[data-testid="commit-submit"]') && !document.querySelector('[data-testid="commit-submit"]').disabled`, 10000);
await shot('wsl-commit');
await t.ev(`document.querySelector('[data-testid="commit-submit"]').click()`);
await t.until(`/commit/i.test(document.querySelector('.cf__out')?.textContent ?? '')`, 20000).catch(() => {});
await sleep(1500);
const head = sh(`cd ${linux} && git log -1 --format=%s%n%b`).trim();
t.check('o commit foi feito no git da distribuição, com o tipo da escolha e o ticket da branch', /adiciona o dobro/.test(head) && /WSL-1/.test(head), head);

// ---- histórico e busca no conteúdo ---------------------------------------------------------------------------------------------------------------------
await t.key('f', 2);
await t.until(`document.querySelector('[data-testid="search-window"]')`, 8000);
await t.ev(`(() => { const e = document.querySelector('[data-testid="search-window"] [data-testid="sf-input"]'); e.focus(); e.select(); })()`);
await t.send('Input.insertText', { text: 'soma(a, a)' });
await t.until(`/1 ocorrência/.test(document.querySelector('[data-testid="search-window"] [data-testid="sw-count"]')?.textContent ?? '')`, 20000);
t.check('a busca no conteúdo (git grep dentro da distribuição) acha a linha', true);
await sleep(500);
await shot('wsl-busca');

const appErrors = t.errors().filter((e) => !/favicon|Failed to fetch|ERR_CONNECTION|Failed to load resource|chrome-extension|Could not establish connection/.test(String(e)));
t.check('nenhum erro da interface no console', appErrors.length === 0, appErrors);
t.close();
