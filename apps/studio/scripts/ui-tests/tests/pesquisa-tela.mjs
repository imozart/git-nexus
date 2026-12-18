// Pesquisa em vários repositórios (#419): a tela da área "Pesquisa" (barra da esquerda, Ctrl+3). O campo com Aa / ab / .*, as abas Código, Histórico
// e Arquivos com a contagem, os resultados por arquivo com o repositório no selo e o trecho destacado, "Onde procurar" (os grupos), os filtros, o
// estado do índice, o teclado, abrir a janela de pesquisa no arquivo, "Substituir…", a tela estreita e o tema claro.
import { connect, git, lit, mkRepo, sleep, tmpRoot } from '../lib.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const OUT = process.argv[2];
const report = {};
process.on('exit', () => console.log(JSON.stringify(report, null, 2)));
const t = await connect(OUT, report);

const root = tmpRoot('gn-pesquisa-');
const A = mkRepo(root, 'api-pedidos', { files: { 'README.md': '# api\n' } });
const B = mkRepo(root, 'loja-web', { files: { 'README.md': '# web\n' } });
const C = mkRepo(root, 'gateway-pix', { files: { 'README.md': '# pix\n' } });
const put = (repo, file, text, msg) => {
  writeFileSync(join(repo, ...file.split('/')), text);
  git(repo, 'add', '-A');
  git(repo, 'commit', '-qm', msg);
};
for (const r of [A, B, C]) git(r, 'config', 'core.fsmonitor', 'false');
for (const [r, d] of [[A, 'src/api'], [A, 'src/relatorios'], [B, 'src/relatorios'], [C, 'src']]) mkdirSync(join(r, ...d.split('/')), { recursive: true });
put(A, 'src/api/vendas.ts', 'export async function porRegiao(regiao: Regiao) {\n  return cache.get(`porRegiao:${regiao}`);\n}\n', 'feat: vendas por região');
put(A, 'src/relatorios/VendasRegiao.vue', '<script>\nconst linhas = computed(() => porRegiao(regiao.value));\n</script>\n', 'feat: relatório');
put(B, 'src/relatorios/util.ts', 'import { porRegiao } from "@pagamentos/api";\n', 'feat: util');
put(C, 'src/pix.ts', 'export const pix = 1;\n', 'feat: pix');
put(C, 'src/porRegiao.md', '# notas\n', 'docs: notas');
for (const r of [A, B, C]) await t.ev(`window.gitNexus.addRepositoryPath(${lit(r)})`);
const known = await t.ev(`window.gitNexus.getKnownRepositories()`);
const id = (n) => known.find((r) => r.name === n)?.id;
for (const g of (await t.ev('window.gitNexus.getRepoGroups()')).groups) await t.ev(`window.gitNexus.changeRepoGroups({ type: 'delete', id: ${lit(g.id)} })`);
const mk = (name, ids) => t.ev(`window.gitNexus.changeRepoGroups(JSON.parse(${lit(JSON.stringify({ type: 'create', name, repoIds: ids }))}))`);
await mk('Checkout', [id('api-pedidos'), id('loja-web')]);
await mk('Plataforma', [id('gateway-pix')]);
await t.ev(`localStorage.setItem('gitnexus.locale', 'pt-BR'); localStorage.setItem('gitnexus.autoFetch', '0'); localStorage.removeItem('gitnexus.searchView'); localStorage.setItem('gitnexus.theme', 'dark'); location.reload()`);
await t.until(`document.querySelectorAll('li.repo').length >= 3`, 20000);
await t.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await sleep(300);

// ---- abrir -----------------------------------------------------------------------------------------------------------------------------------------------
await t.ev(`document.querySelector('[data-nav="search"]').click()`);
t.check('"Pesquisa" na barra da esquerda abre a tela, mesmo sem repositório aberto', !!(await t.until(`document.querySelector('[data-testid="search-view"]')`, 5000)));
t.check('"Pesquisa" vira a área atual', (await t.ev(`document.querySelector('[data-nav="search"]').getAttribute('aria-current')`)) === 'page');
t.check('antes de digitar, a tela explica', /Digite o que procurar/.test((await t.text('[data-testid="pv-empty"]')) ?? ''));
const side = await t.ev(`[...document.querySelectorAll('[data-testid="pv-side"] label.pv__check')].map((l) => l.innerText.replace(/\\s+/g, ' ').trim())`);
t.check('"Onde procurar": todos e cada grupo, com quantos repositórios', side.join('|') === 'Todos os repositórios 3|Checkout 2|Plataforma 1', side);

// ---- buscar ----------------------------------------------------------------------------------------------------------------------------------------------
await t.ev(`document.querySelector('[data-testid="pv-field"] textarea, [data-testid="pv-field"] input').focus()`);
await t.send('Input.insertText', { text: 'porRegiao' });
await t.until(`document.querySelectorAll('[data-testid="pv-file"]').length === 3`, 20000);
await t.until(`/ocorrências em/.test(document.querySelector('[data-testid="pv-summary"]').textContent)`, 20000);
await sleep(600);
const files = await t.ev(`[...document.querySelectorAll('[data-testid="pv-file"]')].map((f) => ({ repo: f.dataset.repo, file: f.dataset.file, badge: f.querySelector('[data-testid="pv-repo"]').textContent.trim(), count: f.querySelector('.pv__count').textContent.trim(), lines: [...f.querySelectorAll('[data-testid="pv-line"]')].map((l) => l.querySelector('.pv__ln').textContent.trim()), marks: [...f.querySelectorAll('mark')].map((m) => m.textContent) }))`);
const byFile = Object.fromEntries(files.map((f) => [f.file, f]));
t.check('resultados agrupados por arquivo, com o repositório no selo', files.length === 3 && byFile['src/api/vendas.ts']?.badge === 'api-pedidos' && byFile['src/relatorios/util.ts']?.badge === 'loja-web', files);
t.check('as linhas com o número e o texto achado destacado', JSON.stringify(byFile['src/api/vendas.ts']?.lines) === '["1","2"]' && byFile['src/api/vendas.ts'].marks.every((m) => m === 'porRegiao'), byFile['src/api/vendas.ts']);
t.check('"2 ocorrências" no arquivo com duas linhas', byFile['src/api/vendas.ts']?.count === '2 ocorrências' && byFile['src/relatorios/util.ts']?.count === '1 ocorrência');
t.check('o resumo: ocorrências, arquivos e repositórios', (await t.text('[data-testid="pv-summary"]')) === '4 ocorrências em 3 arquivos de 2 repositórios', await t.text('[data-testid="pv-summary"]'));
await t.until(`/Histórico [1-9]/.test(document.querySelector('[data-testid="pv-tabs"]').textContent) && /Arquivos [1-9]/.test(document.querySelector('[data-testid="pv-tabs"]').textContent)`, 30000);
const tabs = await t.ev(`[...document.querySelectorAll('[data-testid="pv-tabs"] [role="radio"], [data-testid="pv-tabs"] button')].map((b) => b.textContent.trim())`);
t.check('as abas com a contagem: Código, Histórico, Arquivos', tabs.length === 3 && tabs[0] === 'Código 4' && /^Histórico [1-9]/.test(tabs[1]) && tabs[2] === 'Arquivos 1', tabs);
t.check('o estado do índice e o tempo da busca', /Sem índice|Índice pronto/.test((await t.text('[data-testid="pv-index"]')) ?? '') && /Resultados em \d+ ms/.test((await t.text('[data-testid="pv-index"]')) ?? ''), await t.text('[data-testid="pv-index"]'));
await t.shot('pesquisa');

// ---- teclado nas linhas -----------------------------------------------------------------------------------------------------------------------------------
await t.ev(`document.querySelector('[data-testid="pv-line"]').focus()`);
await t.key('ArrowDown');
await t.key('ArrowDown');
const lineLabels = await t.ev(`[...document.querySelectorAll('[data-testid="pv-line"]')].map((l) => l.getAttribute('aria-label'))`);
const focused = await t.ev(`document.activeElement?.getAttribute('aria-label')`);
t.check('as setas andam entre as linhas de todos os arquivos, e cada uma diz arquivo, linha e texto', lineLabels.length === 4 && focused === lineLabels[2] && /^src\/.+, linha \d+: .*porRegiao/.test(focused ?? ''), { focused, lineLabels });
await t.key('End');
t.check('End vai à última', (await t.ev(`document.activeElement?.getAttribute('aria-label')`)) === lineLabels[3]);

// ---- as outras abas ---------------------------------------------------------------------------------------------------------------------------------------
await t.ev(`[...document.querySelectorAll('[data-testid="pv-tabs"] [role="radio"], [data-testid="pv-tabs"] button')][1].click()`);
await sleep(200);
const commits = await t.ev(`[...document.querySelectorAll('[data-testid="pv-commit"]')].map((c) => c.innerText.replace(/\\s+/g, ' ').trim())`);
t.check('Histórico: os commits em que o texto entrou, com o repositório', commits.length >= 2 && commits.some((c) => /entrou .*feat: vendas por região.*api-pedidos/.test(c)) && commits.some((c) => /loja-web/.test(c)), commits);
await t.ev(`[...document.querySelectorAll('[data-testid="pv-tabs"] [role="radio"], [data-testid="pv-tabs"] button')][2].click()`);
await sleep(200);
const fl = await t.ev(`[...document.querySelectorAll('[data-testid="pv-fileitem"]')].map((c) => c.innerText.replace(/\\s+/g, ' ').trim())`);
t.check('Arquivos: os arquivos com o nome parecido', fl.length === 1 && /porRegiao\.md gateway-pix/.test(fl[0]), fl);
await t.ev(`[...document.querySelectorAll('[data-testid="pv-tabs"] [role="radio"], [data-testid="pv-tabs"] button')][0].click()`);
await sleep(200);

// ---- onde procurar e filtros -----------------------------------------------------------------------------------------------------------------------------
await t.ev(`document.querySelector('[data-testid="pv-group"][data-group="Plataforma"] input').click()`);
await t.until(`/Digite|Nada encontrado/.test(document.querySelector('[data-testid="pv-empty"]')?.textContent ?? '')`, 15000);
t.check('só o grupo Plataforma: nada (o texto não está lá)', (await t.text('[data-testid="pv-empty"]')) === 'Nada encontrado nos repositórios marcados.' && (await t.count('[data-testid="pv-file"]')) === 0);
await t.ev(`document.querySelector('[data-testid="pv-group"][data-group="Plataforma"] input').click()`);
await t.ev(`document.querySelector('[data-testid="pv-group"][data-group="Checkout"] input').click()`);
await t.until(`document.querySelectorAll('[data-testid="pv-file"]').length === 3`, 15000);
t.check('só Checkout: os 3 arquivos de novo, e "Todos" fica desmarcado', (await t.ev(`document.querySelector('[data-testid="pv-all"] input').checked`)) === false);
await t.ev(`(() => { const i = document.querySelector('[data-testid="pv-include"]'); i.value = '*.ts'; i.dispatchEvent(new Event('change')); })()`);
await t.until(`document.querySelectorAll('[data-testid="pv-file"]').length === 2`, 15000);
t.check('Arquivos "*.ts": só os .ts', (await t.ev(`[...document.querySelectorAll('[data-testid="pv-file"]')].every((f) => f.dataset.file.endsWith('.ts'))`)) === true);
await t.ev(`(() => { const i = document.querySelector('[data-testid="pv-exclude"]'); i.value = 'src/api/'; i.dispatchEvent(new Event('change')); })()`);
await t.until(`document.querySelectorAll('[data-testid="pv-file"]').length === 1`, 15000);
t.check('Ignorar "src/api/": a pasta sai', (await t.ev(`document.querySelector('[data-testid="pv-file"]').dataset.file`)) === 'src/relatorios/util.ts');
t.check('as preferências ficam guardadas', (await t.ev(`JSON.parse(localStorage.getItem('gitnexus.searchView'))`)).exclude === 'src/api/');
await t.ev(`(() => { for (const k of ['pv-include', 'pv-exclude']) { const i = document.querySelector('[data-testid="' + k + '"]'); i.value = ''; i.dispatchEvent(new Event('change')); } })()`);
await t.ev(`document.querySelector('[data-testid="pv-all"] input').click()`);
await t.until(`document.querySelectorAll('[data-testid="pv-file"]').length === 3`, 15000);

// ---- Aa: maiúsculas ---------------------------------------------------------------------------------------------------------------------------------------
await t.ev(`document.querySelector('[data-testid="pv-field"] [data-testid="sf-case"]').click()`);
await sleep(200);
await t.ev(`(() => { const i = document.querySelector('[data-testid="pv-field"] textarea, [data-testid="pv-field"] input'); i.focus(); i.select(); })()`);
await t.send('Input.insertText', { text: 'PORREGIAO' });
await t.until(`/Nada encontrado/.test(document.querySelector('[data-testid="pv-empty"]')?.textContent ?? '')`, 15000);
t.check('Aa ligado: "PORREGIAO" não acha "porRegiao"', (await t.count('[data-testid="pv-file"]')) === 0);
await t.ev(`document.querySelector('[data-testid="pv-field"] [data-testid="sf-case"]').click()`);
await t.until(`document.querySelectorAll('[data-testid="pv-file"]').length === 3`, 15000);
t.check('Aa desligado: acha de novo', (await t.count('[data-testid="pv-file"]')) === 3);

// ---- abrir no arquivo -------------------------------------------------------------------------------------------------------------------------------------
await t.ev(`[...document.querySelectorAll('[data-testid="pv-file"]')].find((f) => f.dataset.file === 'src/api/vendas.ts').querySelectorAll('[data-testid="pv-line"]')[1].click()`);
await t.until(`document.querySelector('[data-testid="search-window"]')`, 10000);
await t.until(`document.querySelector('[data-testid="sw-path"]')?.textContent.includes('vendas.ts')`, 15000);
// a seleção da linha clicada chega depois dos resultados: numa máquina lenta (CI), ela vem um pouco depois do caminho do arquivo
const SEL = `document.querySelector('[data-testid="sw-list"] [aria-selected="true"], [data-testid="sw-list"] .sw__row--sel')`;
await t.until(`${SEL}?.textContent.trim().startsWith('2')`, 10000).catch(() => undefined);
t.check('clicar numa linha abre o repositório e a janela de pesquisa naquele arquivo, na linha clicada', (await t.ev(`${SEL}?.textContent.trim().startsWith('2')`)) === true && (await t.ev(`[...document.querySelectorAll('.core__tabs [role="tab"][aria-selected="true"]')].some((x) => /api-pedidos/.test(x.textContent))`)) && /vendas\.ts/.test((await t.text('[data-testid="sw-path"]')) ?? ''), await t.ev(`${SEL}?.textContent.trim().slice(0, 60) ?? null`));
await t.ev(`document.querySelector('[data-testid="sw-close"]').click()`);
await sleep(400);

// ---- Ctrl+3 e Substituir ----------------------------------------------------------------------------------------------------------------------------------
await t.key('3', 2);
t.check('Ctrl+3 volta à tela de pesquisa, que lembra a busca', !!(await t.until(`document.querySelectorAll('.core__pane:not([style*="display: none"]) [data-testid="pv-file"]').length === 3`, 10000)));
await t.ev(`document.querySelector('[data-testid="pv-replace"]').click()`);
await t.until(`document.querySelector('[data-testid="sw-replace-row"]')`, 10000);
t.check('"Substituir…" abre a janela com a linha "Substituir por", nos repositórios da tela', (await t.ev(`!!document.querySelector('[data-testid="sw-repos-n"]')`)) === true, await t.text('[data-testid="sw-repos-toggle"]'));
await t.ev(`document.querySelector('[data-testid="sw-close"]').click()`);
await sleep(400);

// ---- estreito e tema claro --------------------------------------------------------------------------------------------------------------------------------
await t.key('3', 2);
await sleep(300);
await t.send('Emulation.setDeviceMetricsOverride', { width: 900, height: 800, deviceScaleFactor: 1, mobile: false });
await sleep(400);
t.check('estreito: o painel lateral vai para baixo dos resultados', (await t.ev(`(() => { const m = document.querySelector('.pv__main').getBoundingClientRect(); const s = document.querySelector('[data-testid="pv-side"]').getBoundingClientRect(); return s.top >= m.bottom - 1; })()`)) === true);
await t.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await t.ev(`localStorage.setItem('gitnexus.theme', 'light'); location.reload()`);
await t.until(`document.querySelector('[data-nav="search"]')`, 20000);
await t.ev(`document.querySelector('[data-nav="search"]').click()`);
await t.until(`document.querySelectorAll('[data-testid="pv-file"]').length === 3`, 20000);
await sleep(600);
t.check('tema claro: a busca guardada roda ao abrir', (await t.count('[data-testid="pv-file"]')) === 3);
await t.shot('pesquisa-claro');
await t.ev(`localStorage.setItem('gitnexus.theme', 'dark'); localStorage.removeItem('gitnexus.searchView')`);
for (const g of (await t.ev('window.gitNexus.getRepoGroups()')).groups) await t.ev(`window.gitNexus.changeRepoGroups({ type: 'delete', id: ${lit(g.id)} })`);

const errs = t.errors().filter((e) => !/favicon/.test(String(e)));
t.check('nenhum erro da interface no console', errs.length === 0, errs);
t.close();
