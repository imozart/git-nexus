// Lockfile em conflito (issue #304), com Git e npm de verdade: o quadro "Arquivo gerado pelo npm" pede o manifesto primeiro, mostra o comando, pergunta
// uma vez por repositório, regenera partindo do lado escolhido, mostra o diff e só então marca como resolvido. Num Cargo.lock sem o cargo instalado, orienta
// e não oferece marcar; resolver o lockfile à mão pede confirmação.
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { connect, git, mkRepo, sleep, tmpRoot, lit } from '../lib.mjs';

const OUT = process.argv[2];
const report = {};
process.on('exit', () => console.log(JSON.stringify(report, null, 2)));
const t = await connect(OUT, report);
await t.ev(`localStorage.setItem('gitnexus.locale', 'pt-BR')`);
await t.ev(`localStorage.setItem('gitnexus.mergeView.sideBySide', '0')`); // estes testes são da visão em cartões; a de três colunas (padrão desde a #414) tem o conflitos-tres-colunas.mjs
await t.ev(`localStorage.setItem('gitnexus.autoFetch', '0')`);
await t.ev(`localStorage.setItem('gitnexus.newConflictResolver', '1')`);
await t.ev(`localStorage.removeItem('gitnexus.lockfileTrust')`);

const root = tmpRoot('gn-lk-');
const npm = (cwd, ...args) => {
  const r = spawnSync('npm', args, { cwd, shell: process.platform === 'win32', encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`npm ${args.join(' ')}: ${r.stderr || r.stdout}`);
};

// --- repositório npm: web/ com libs locais a, b e c; main acrescenta b, a branch acrescenta c ------------------------------------------------------------
const repo = mkRepo(root, 'loja-npm', { files: { '.gitignore': 'node_modules/\n' } });
const web = join(repo, 'web');
for (const lib of ['a', 'b', 'c']) {
  mkdirSync(join(web, 'libs', lib), { recursive: true });
  writeFileSync(join(web, 'libs', lib, 'package.json'), JSON.stringify({ name: `lib-${lib}`, version: '1.0.0' }, null, 2) + '\n');
}
const pkg = (deps) => JSON.stringify({ name: 'web', version: '1.0.0', private: true, dependencies: Object.fromEntries(deps.map((d) => [`lib-${d}`, `file:./libs/${d}`])) }, null, 2) + '\n';
const lock = (deps, msg) => {
  writeFileSync(join(web, 'package.json'), pkg(deps));
  npm(web, 'install', '--package-lock-only', '--ignore-scripts', '--no-audit', '--no-fund');
  git(repo, 'add', '-A');
  git(repo, 'commit', '-qm', msg);
};
lock(['a'], 'base');
git(repo, 'checkout', '-q', '-b', 'feat/c');
lock(['a', 'c'], 'acrescenta c');
git(repo, 'checkout', '-q', 'main');
lock(['a', 'b'], 'acrescenta b');
try {
  git(repo, 'merge', 'feat/c');
} catch {
  /* conflito: é o esperado */
}

const q = (js) => t.ev(`(() => { ${js} })()`);
const tid = (id) => `document.querySelector('[data-testid="${id}"]')`;
const text = (id) => q(`return ${tid(id)}?.textContent ?? ''`);
const openRepo = async (name) => {
  await t.ev('location.reload()');
  await t.until(`[...document.querySelectorAll('li.repo')].some((x) => x.querySelector('strong')?.textContent.trim() === ${lit(name)})`, 20000);
  await t.until(`[...document.querySelectorAll('li.repo')].every((r) => !/carregando/i.test(r.textContent))`, 30000);
  await t.ev(`[...document.querySelectorAll('li.repo')].find((x) => x.querySelector('strong')?.textContent.trim() === ${lit(name)}).querySelector('.repo__btns button').click()`);
  await t.until(`document.querySelector('[data-testid="op-banner"]')`, 20000);
  await t.ev(`[...document.querySelectorAll('[data-testid="repo-view-tab"]')].find((b) => /Conflitos/.test(b.textContent))?.click()`);
  await t.until(`document.querySelectorAll('[data-testid="mv-file"]').length > 0`, 15000);
};
const pick = async (file) => {
  await t.ev(`[...document.querySelectorAll('[data-testid="mv-file"]')].find((x) => x.querySelector('.item__name')?.textContent.trim() === ${lit(file)})?.click()`);
  await sleep(500);
};

await t.ev(`window.gitNexus.addRepositoryPath(${lit(repo)})`);
await openRepo('loja-npm');
const tags = await q(`return [...document.querySelectorAll('[data-testid="mv-file"]')].map((x) => x.querySelector('.item__name').textContent.trim() + ':' + !!x.querySelector('[data-testid="mv-file-lockfile"]'))`);
t.check('a lista marca só o lockfile ("lockfile: regenerar")', JSON.stringify(tags) === JSON.stringify(['web/package-lock.json:true', 'web/package.json:false']), tags);

await pick('web/package-lock.json');
await t.until(tid('lockfile-panel'), 15000);
t.check('o quadro diz qual gerenciador gera o arquivo', /Arquivo gerado pelo npm/.test(await text('lockfile-panel')));
t.check('com o package.json em conflito, pede para resolvê-lo primeiro', /Resolva primeiro o web\/package\.json/.test(await text('lock-manifest')));
t.check('o comando aparece antes de rodar, sem scripts', /npm install --package-lock-only --ignore-scripts/.test(await text('lock-command')), await text('lock-command'));
t.check('e "Regenerar" fica desligado', (await q(`return ${tid('lock-run')}.disabled`)) === true);
await t.shot('lockfile-manifesto');

// resolve o manifesto (as duas dependências) e marca como resolvido, como a pessoa faria no resolvedor
const merged = JSON.parse(git(repo, 'show', ':2:web/package.json'));
merged.dependencies['lib-c'] = 'file:./libs/c';
writeFileSync(join(web, 'package.json'), JSON.stringify(merged, null, 2) + '\n');
git(repo, 'add', 'web/package.json');
await t.ev(`document.querySelector('[data-testid="mv-refresh"]')?.click()`);
await t.until(`document.querySelectorAll('[data-testid="mv-file"]').length === 1`, 15000);
await pick('web/package-lock.json');
await t.until(`${tid('lock-run')} && !${tid('lock-run')}.disabled`, 15000);
t.check('com o manifesto resolvido, o aviso some e "Regenerar" liga', (await q(`return !${tid('lock-manifest')}`)) === true);
t.check('começa, por padrão, pela versão que chega', (await q(`return ${tid('lock-start-theirs')}.checked`)) === true);

await t.ev(`${tid('lock-run')}.click()`);
await t.until(`document.querySelector('[role="alertdialog"]')`, 5000);
const ask = await t.ev(`document.querySelector('[role="alertdialog"]').textContent`);
t.check('na primeira vez, pergunta antes de rodar, com o comando, a pasta e "sem scripts"', /npm install --package-lock-only/.test(ask) && /pasta web/.test(ask) && /Sem scripts de instalação/.test(ask), ask);
t.check('o foco fica em Cancelar', (await t.ev(`document.activeElement?.hasAttribute('data-cancel')`)) === true);
await t.ev(`[...document.querySelectorAll('[role="alertdialog"] button')].find((b) => /Regenerar/.test(b.textContent)).click()`);
await t.until(tid('lock-result'), 120000);
const res = await text('lock-result');
t.check('o resultado diz que regenerou e quantas linhas mudaram', (await q(`return ${tid('lock-result')}.dataset.ok`)) === 'true' && /Lockfile regenerado/.test(res), res);
t.check('o diff mostra a dependência que veio do outro lado (lib-b)', /lib-b/.test(await text('lock-diff')));
t.check('o arquivo continua em conflito até a pessoa marcar', git(repo, 'ls-files', '--unmerged').includes('web/package-lock.json'));
const onDisk = readFileSync(join(web, 'package-lock.json'), 'utf8');
t.check('o lockfile do disco tem as três dependências e nenhum marcador', ['lib-a', 'lib-b', 'lib-c'].every((d) => onDisk.includes(d)) && !onDisk.includes('<<<<<<<'));
await t.shot('lockfile-regenerado');
await t.ev(`${tid('lock-accept')}.click()`);
await t.until(`document.querySelector('[data-testid="mv-done"]')`, 15000);
t.check('"Marcar como resolvido" tira o lockfile do conflito', git(repo, 'ls-files', '--unmerged').trim() === '');
t.check('a confirmação fica lembrada para este repositório (e o npm)', ((await t.ev(`localStorage.getItem('gitnexus.lockfileTrust')`)) ?? '').includes('npm'));

// --- Cargo.lock sem o cargo: orienta e não marca; à mão pede confirmação ----------------------------------------------------------------------------------
const cargoMissing = spawnSync(process.platform === 'win32' ? 'where' : 'which', ['cargo']).status !== 0;
if (cargoMissing) {
  const r2 = mkRepo(root, 'motor-rust', { files: { 'Cargo.toml': '[package]\nname = "motor"\n', 'Cargo.lock': 'versao = 1\n' } });
  git(r2, 'checkout', '-q', '-b', 'outra');
  writeFileSync(join(r2, 'Cargo.lock'), 'versao = 2\n');
  git(r2, 'commit', '-qam', 'outra');
  git(r2, 'checkout', '-q', 'main');
  writeFileSync(join(r2, 'Cargo.lock'), 'versao = 3\n');
  git(r2, 'commit', '-qam', 'main');
  try {
    git(r2, 'merge', 'outra');
  } catch {
    /* conflito */
  }
  await t.ev(`window.gitNexus.addRepositoryPath(${lit(r2)})`);
  await openRepo('motor-rust');
  await t.until(tid('lock-missing'), 15000);
  t.check('sem o cargo, diz o que instalar', /Precisa do cargo/.test(await text('lock-missing')), await text('lock-missing'));
  t.check('e não oferece rodar nem marcar', (await q(`return ${tid('lock-run')}.disabled && !${tid('lock-accept')}`)) === true);
  t.check('o comando para copiar continua lá', /cargo update --workspace/.test(await text('lock-command')));
  await t.shot('lockfile-sem-cargo');
  await t.until(`document.querySelector('[data-testid="mr-card"]')`, 15000);
  await q(`document.querySelector('[data-testid="mr-card"] [data-testid="mr-use-mine"]').click()`);
  await sleep(300);
  await t.ev(`${tid('mr-resolve')}.click()`);
  await t.until(`document.querySelector('[role="alertdialog"]')`, 5000);
  t.check('resolver o lockfile à mão pede confirmação', /Resolver o lockfile à mão/.test(await t.ev(`document.querySelector('[role="alertdialog"]').textContent`)));
  t.check('e, antes de confirmar, nada foi gravado', git(r2, 'ls-files', '--unmerged').includes('Cargo.lock'));
  await t.ev(`[...document.querySelectorAll('[role="alertdialog"] button')].find((b) => /Revisei/.test(b.textContent)).click()`);
  await t.until(`document.querySelector('[data-testid="mv-done"]')`, 15000);
  t.check('confirmado, o arquivo é marcado como resolvido', git(r2, 'ls-files', '--unmerged').trim() === '');
}

const appErrors = t.errors().filter((e) => !/favicon|Failed to fetch|ERR_CONNECTION|Failed to load resource|A listener indicated an asynchronous response/.test(String(e)));
t.check('sem erro no console', appErrors.length === 0, appErrors);
t.close();
