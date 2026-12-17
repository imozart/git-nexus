// Ferramentas › Submódulos, Git LFS e Versão e changelog no estilo novo (#416, parte 1). Submódulos: a tabela com submódulo, endereço, commit e situação, e o
// resumo no topo. Versão: o cartão "Próxima versão" com a tag grande, o motivo do incremento, as versões de cada incremento no seletor, a prévia do
// CHANGELOG.md e o Markdown igual ao que vai para o arquivo; criar a tag e gerar o changelog. O LFS tem o próprio teste (lfs.mjs). Git de verdade, nos dois temas.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { connect, git, mkRepo, sleep, tmpRoot, lit } from '../lib.mjs';

const OUT = process.argv[2];
const report = {};
process.on('exit', () => console.log(JSON.stringify(report, null, 2)));
const t = await connect(OUT, report);
await t.ev(`localStorage.setItem('gitnexus.locale', 'pt-BR')`);
await t.ev(`localStorage.setItem('gitnexus.autoFetch', '0')`);
await t.ev(`localStorage.setItem('gitnexus.toolsSection', 'version')`);

const root = tmpRoot('gn-tip-');
const lib = mkRepo(root, 'contratos', { files: { 'README.md': '# contratos\n' } });
const repo = mkRepo(root, 'publicar', { files: { 'README.md': '# publicar\n' } });
git(repo, 'config', 'protocol.file.allow', 'always');
git(repo, '-c', 'protocol.file.allow=always', 'submodule', 'add', '-q', lib, 'libs/contratos');
git(repo, 'commit', '-qm', 'chore: submódulo de contratos');
const cm = (file, content, msg) => {
  writeFileSync(join(repo, file), content);
  git(repo, 'add', '.');
  git(repo, 'commit', '-qm', msg);
};
cm('versao.txt', '1.2.0\n', 'chore: release 1.2.0');
git(repo, 'tag', '-a', 'v1.2.0', '-m', 'v1.2.0');
cm('relatorios.ts', 'export const filtro = 1;\n', 'feat(relatorios): filtro por região');
cm('gateway.ts', 'export const timeout = 30;\n', 'fix: timeout do gateway');

await t.ev(`window.gitNexus.addRepositoryPath(${lit(repo)})`);
await t.ev('location.reload()');
await t.until(`document.querySelectorAll('li.repo').length >= 1`, 20000);
await t.until(`[...document.querySelectorAll('li.repo')].every((r) => !/carregando/i.test(r.textContent))`, 30000);
await t.ev(`document.querySelector('li.repo .repo__btns button').click()`);
await t.until(`document.querySelector('.rv__btns')`, 20000);
await t.ev(`[...document.querySelectorAll('[data-testid="repo-view-tab"]')].find((b) => /Ferramentas/.test(b.textContent))?.click()`);
await t.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
const P = '.core__pane:not([style*="display: none"]) ';
const q = (js) => t.ev(`(() => { ${js} })()`);
const tool = async (id) => {
  await t.until(`document.querySelector(${lit(P + `[role="tab"][data-tool="${id}"]`)})`, 15000);
  await t.ev(`document.querySelector(${lit(P + `[role="tab"][data-tool="${id}"]`)}).click()`);
  await sleep(700);
};

// --- Versão e changelog --------------------------------------------------------------------------------------------------------------------------------
await tool('version');
await t.until(`document.querySelector(${lit(P + '[data-testid="ver-tag"]')})`, 20000);
await sleep(400);

t.check('a próxima versão aparece grande: v1.3.0, minor', (await t.text(P + '[data-testid="ver-tag"]')) === 'v1.3.0' && /minor/i.test((await t.text(P + '[data-testid="ver-bump"]')) ?? ''));
const why = (await t.text(P + '[data-testid="ver-reason"]')) ?? '';
t.check('o motivo conta os commits desde a última tag', /desde v1\.2\.0: 1 feat, 1 fix, nenhuma quebra/.test(why), why);
const opts = await q(`return [...document.querySelectorAll(${lit(P + '[data-testid="ver-bumps"] button, ' + P + '[data-testid="ver-bumps"] [role="radio"]')})].map((b) => b.textContent.trim())`);
t.check('o seletor mostra a versão de cada incremento', ['Patch 1.2.1', 'Minor 1.3.0', 'Major 2.0.0'].every((o) => opts.includes(o)), opts);
t.check('a prévia do CHANGELOG.md tem as seções Novidades e Correções', /Novidades.*Correções/.test((await q(`return [...document.querySelectorAll(${lit(P + '[data-testid="ver-section"] h5')})].map((h) => h.textContent.trim()).join('|')`)) ?? ''));
await t.shot('versao-novo');

await q(`[...document.querySelectorAll(${lit(P + '[data-testid="ver-bumps"] button, ' + P + '[data-testid="ver-bumps"] [role="radio"]')})].find((b) => b.textContent.trim() === 'Major 2.0.0').click()`);
await t.until(`document.querySelector(${lit(P + '[data-testid="ver-tag"]')})?.textContent.trim() === 'v2.0.0'`, 10000);
t.check('escolher Major leva a v2.0.0, no campo da tag e no botão', (await t.text(P + '[data-testid="ver-tag-field"]')) === 'v2.0.0' && /Criar tag v2\.0\.0/.test((await t.text(P + '[data-testid="ver-create"]')) ?? ''));
await q(`[...document.querySelectorAll(${lit(P + '[data-testid="ver-view"] button, ' + P + '[data-testid="ver-view"] [role="radio"]')})].find((b) => b.textContent.trim() === 'Markdown').click()`);
await t.until(`document.querySelector(${lit(P + '[data-testid="ver-md"]')})`, 5000);
const md = (await t.ev(`document.querySelector(${lit(P + '[data-testid="ver-md"]')}).textContent`)) ?? '';
t.check('o Markdown é o bloco que entra no arquivo', /^## \[v2\.0\.0\] - \d{4}-\d\d-\d\d\n\n### .*Novidades/.test(md) && /filtro por região/.test(md), md);

// gerar o changelog e criar a tag (de volta ao automático)
await q(`[...document.querySelectorAll(${lit(P + '[data-testid="ver-bumps"] button, ' + P + '[data-testid="ver-bumps"] [role="radio"]')})].find((b) => b.textContent.trim() === 'Automático').click()`);
await t.until(`document.querySelector(${lit(P + '[data-testid="ver-tag"]')})?.textContent.trim() === 'v1.3.0'`, 10000);
await t.ev(`document.querySelector(${lit(P + '[data-testid="ver-changelog"]')}).click()`);
await t.until(`/CHANGELOG\\.md/.test(document.querySelector(${lit(P + '[data-testid="ver-done"]')})?.textContent ?? '')`, 10000);
t.check('"Salvar no CHANGELOG.md" grava o arquivo', existsSync(join(repo, 'CHANGELOG.md')) && readFileSync(join(repo, 'CHANGELOG.md'), 'utf8').includes('## [v1.3.0]'));
await t.ev(`document.querySelector(${lit(P + '[data-testid="ver-create"]')}).click()`);
await t.until(`document.querySelector('.gn-dlg')`, 5000);
await q(`[...document.querySelectorAll('.gn-dlg button')].find((b) => b.textContent.trim() === 'Criar tag').click()`);
await t.until(`/Tag v1\\.3\\.0 criada/.test(document.querySelector(${lit(P + '[data-testid="ver-done"]')})?.textContent ?? '')`, 10000);
t.check('criar a tag cria v1.3.0 no repositório', git(repo, 'tag', '-l', 'v1.3.0').trim() === 'v1.3.0');
await t.until(`document.querySelector(${lit(P + '[data-testid="ver-nothing"]')})`, 10000);
t.check('depois da tag, não há nada novo e o botão fica desligado', (await t.ev(`document.querySelector(${lit(P + '[data-testid="ver-create"]')}).disabled`)) === true);

// --- Submódulos --------------------------------------------------------------------------------------------------------------------------------------------
await tool('submodules');
await t.until(`document.querySelector(${lit(P + '[data-testid="sub-row"]')})`, 30000);
await sleep(300);
t.check('o título e o resumo', (await t.text(P + '[data-testid="submodules-panel"] h2')) === 'Submódulos' && (await t.text(P + '[data-testid="sub-summary"]')) === '1 submódulo(s)');
const cols = await q(`return [...document.querySelectorAll(${lit(P + '.sm__cols span')})].map((c) => c.textContent.trim()).filter(Boolean)`);
t.check('a tabela tem Submódulo, Endereço, Commit e Situação', JSON.stringify(cols) === JSON.stringify(['Submódulo', 'Endereço', 'Commit', 'Situação']), cols);
const row = await q(`const r = document.querySelector(${lit(P + '[data-testid="sub-row"]')}); return { path: r.querySelector('.sm__path').textContent.trim(), sha: r.querySelector('.sm__sha').textContent.trim(), state: r.querySelector('[data-testid^="sub-state-"]').textContent.trim() }`);
t.check('a linha mostra o caminho, o commit curto e a situação', row.path === 'libs/contratos' && /^[0-9a-f]{7}$/.test(row.sha) && row.state === 'No commit registrado', row);
t.check('cabeçalho e linhas com as mesmas colunas', (await q(`return getComputedStyle(document.querySelector(${lit(P + '.sm__cols')})).gridTemplateColumns === getComputedStyle(document.querySelector(${lit(P + '.sm__row')})).gridTemplateColumns`)) === true);
await t.shot('submodulos-novo');
await t.send('Emulation.setDeviceMetricsOverride', { width: 1000, height: 800, deviceScaleFactor: 1, mobile: false });
await sleep(500);
t.check('estreita, a coluna do endereço sai', (await q(`return getComputedStyle(document.querySelector(${lit(P + '.sm__row .c-url')})).display`)) === 'none');
await t.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });

// --- tema claro -------------------------------------------------------------------------------------------------------------------------------------------
await t.ev(`localStorage.setItem('gitnexus.theme', 'light')`);
await t.ev('location.reload()');
await t.until(`document.querySelector('li.repo') || document.querySelector(${lit(P + '[role="tab"][data-tool="version"]')})`, 20000);
await sleep(500);
if (!(await t.ev(`!!document.querySelector(${lit(P + '[role="tab"][data-tool="version"]')})`))) {
  await t.ev(`document.querySelector('li.repo .repo__btns button')?.click()`);
  await t.until(`document.querySelector('.rv__btns')`, 20000);
  await t.ev(`[...document.querySelectorAll('[data-testid="repo-view-tab"]')].find((b) => /Ferramentas/.test(b.textContent))?.click()`);
}
await tool('version');
await t.until(`document.querySelector(${lit(P + '[data-testid="ver-tag"]')})`, 20000);
await sleep(500);
t.check('tema claro: o cartão da versão aparece, sem nada novo depois da tag', /^v1\.3\./.test((await t.text(P + '[data-testid="ver-tag"]')) ?? '') && !!(await t.text(P + '[data-testid="ver-nothing"]')));
await t.shot('versao-claro');
await t.ev(`localStorage.setItem('gitnexus.theme', 'dark')`);

const errs = t.errors().filter((e) => !/favicon|Failed to fetch|ERR_CONNECTION|Failed to load resource|chrome-extension|Could not establish connection|asynchronous response/.test(String(e)));
t.check('nenhum erro da interface no console', errs.length === 0, errs);
t.close();
