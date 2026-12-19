// Central de Configurações (#287), as seções novas: busca (pt-BR e en), abertura direta pela paleta, Git (identidade, assinatura e comportamento gravados com o
// `git config` do repositório), Atalhos (remapear, conflito, restaurar, valer na hora) e Avançado (exportar, importar, redefinir). Git de verdade; o escopo GLOBAL do
// git nunca é tocado aqui (só o do repositório de teste).
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { connect, git, lit, mkRepo, sleep, tmpRoot } from '../lib.mjs';

const OUT = process.argv[2];
const report = {};
process.on('exit', () => console.log(JSON.stringify(report, null, 2)));
const t = await connect(OUT, report);
await t.ev(`localStorage.setItem('gitnexus.locale', 'pt-BR'); localStorage.setItem('gitnexus.autoFetch', '0'); localStorage.setItem('gitnexus.theme', 'dark')`);

const root = tmpRoot('gn-cfg-');
const repo = mkRepo(root, 'configrepo');
git(repo, 'config', 'core.fsmonitor', 'false');
const localCfg = (k) => {
  try {
    return git(repo, 'config', '--local', k).trim();
  } catch {
    return null; // não definida
  }
};
await t.ev(`window.gitNexus.addRepositoryPath(${lit(repo)})`);
await t.ev('location.reload()');
await t.until(`document.querySelector('li.repo')`, 25000);
await t.ev(`document.querySelector('li.repo .repo__btns button').click()`);
await t.until(`document.querySelector('[data-testid="repo-views"]')`, 20000);
await sleep(500);

// desde a #420, as configurações são uma página numa aba fixa (antes, um diálogo): `dlg` é a página visível
const dlg = `document.querySelector('.core__pane:not([style*="display: none"]) [data-testid="settings-page"]')`;
const openSettings = async () => {
  await t.ev(`document.querySelector('[data-testid="settings-open"]').click()`);
  await t.until(dlg, 5000);
  await sleep(250);
};
const section = () => t.ev(`document.querySelector('.sd [role="tab"][aria-selected="true"]')?.dataset.section`);
const goSection = async (s) => {
  await t.ev(`document.querySelector('.sd [data-section="${s}"]').click()`);
  await sleep(300);
};
const type = async (sel, text) => {
  await t.ev(`(() => { const e = document.querySelector(${lit(sel)}); e.focus(); e.select?.(); })()`);
  await t.send('Input.insertText', { text });
};
const commit = (sel) => t.ev(`document.querySelector(${lit(sel)}).blur()`); // o campo grava ao sair (change)
const text = (sel) => t.text(sel);
const closeDialog = async () => {
  await t.key('Escape');
  await t.until(`!${dlg}`, 4000);
};

// ---- busca nas configurações ------------------------------------------------------------------------------------------------------------------------------------
await openSettings();
await type('[data-testid="settings-search"]', 'assinar');
await sleep(300);
const found = await t.ev(`[...document.querySelectorAll('[data-testid="settings-results"] [data-result]')].map((b) => b.dataset.result)`);
t.check('"assinar" acha as opções de assinatura (sinônimo, sem depender do nome exato)', found.includes('git-sign') && found.includes('git-key'), found);
await t.shot('config-busca');
await t.ev(`document.querySelector('[data-result="git-sign"]').click()`);
await sleep(400);
t.check('clicar no resultado abre a seção Git e põe o foco no campo', (await section()) === 'git' && (await t.ev(`document.activeElement?.getAttribute('data-testid')`)) === 'settings-git-sign');
await type('[data-testid="settings-search"]', 'tema escuro');
await sleep(300);
t.check('"tema escuro" acha o Tema; Esc limpa a busca sem sair da página', (await t.ev(`!!document.querySelector('[data-result="theme"]')`)) === true);
await t.key('Escape');
await sleep(250);
t.check('Esc na busca só limpa o texto (a página segue aberta)', (await t.ev(`!!${dlg} && document.querySelector('[data-testid="settings-search"]').value === ''`)) === true);
await closeDialog();

// ---- abertura direta pela paleta ---------------------------------------------------------------------------------------------------------------------------------
await t.key('k', 2); // Ctrl+K
await t.until(`document.querySelector('.cp, [role="combobox"], [data-testid="palette-input"]')`, 4000);
await t.send('Input.insertText', { text: 'identidade assinatura git' });
await sleep(400);
await t.key('Enter');
await t.until(dlg, 5000);
await sleep(300);
t.check('o comando da paleta abre as Configurações direto na seção Git', (await section()) === 'git', await section());

// ---- Git: grava com `git config` no escopo do repositório -------------------------------------------------------------------------------------------------------
await t.ev(`[...document.querySelectorAll('.sd .gn-seg__opt')].find((b) => /Só este repositório/.test(b.textContent)).click()`);
await sleep(400);
t.check('o escopo "Só este repositório: configrepo" fica selecionado (nada vai para o global)', (await t.ev(`document.querySelector('.sd .gn-seg__opt[aria-checked="true"], .sd .gn-seg__opt[aria-pressed="true"], .sd .gn-seg__opt--on')?.textContent.trim()`)) === 'Só este repositório: configrepo');
const emailBefore = localCfg('user.email'); // o mkRepo já define um e-mail de teste no repositório
await type('[data-testid="settings-git-email"]', 'sem-arroba');
await commit('[data-testid="settings-git-email"]');
await sleep(500);
t.check('e-mail inválido: o aviso vem em role="alert" e nada é gravado', /E-mail inválido/.test((await text('[data-testid="settings-git-error"]')) ?? '') && localCfg('user.email') === emailBefore, [await text('[data-testid="settings-git-error"]'), localCfg('user.email'), emailBefore]);
await type('[data-testid="settings-git-name"]', 'Fulana Local');
await commit('[data-testid="settings-git-name"]');
await type('[data-testid="settings-git-email"]', 'fulana@exemplo.com');
await commit('[data-testid="settings-git-email"]');
await sleep(700);
t.check('nome e e-mail válidos são gravados no `git config --local` e o aviso "Salvo." é anunciado', localCfg('user.name') === 'Fulana Local' && localCfg('user.email') === 'fulana@exemplo.com' && (await text('[data-testid="settings-git-status"]')) === 'Salvo.', [localCfg('user.name'), localCfg('user.email'), await text('[data-testid="settings-git-status"]'), await text('[data-testid="settings-git-error"]')]);
await t.ev(`document.querySelector('[data-testid="settings-git-sign"]').click()`);
await sleep(600);
t.check('"Assinar todos os commits" grava commit.gpgsign=true no repositório', localCfg('commit.gpgsign') === 'true');
await t.ev(`document.querySelector('[data-setting="git-pull"] .cbx__btn').click()`);
await t.until(`document.querySelector('.cbx__list')`, 3000);
await t.ev(`[...document.querySelectorAll('.cbx__opt')].find((o) => o.textContent.trim() === 'Rebase').dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))`);
await sleep(600);
t.check('Ao puxar: Rebase grava pull.rebase=true', localCfg('pull.rebase') === 'true');
await t.ev(`document.querySelector('#sd-panel').scrollTop = 0`);
await t.shot('config-git');
await t.ev(`[...document.querySelectorAll('[data-setting="git-name"] button')].find((b) => /Remover/.test(b.textContent)).click()`);
await sleep(600);
t.check('Remover tira o valor do escopo do repositório (volta a valer o herdado)', localCfg('user.name') === null);
await closeDialog();

// ---- Atalhos: remapear, conflito, valer na hora, restaurar -----------------------------------------------------------------------------------------------------
await openSettings();
await goSection('shortcuts');
await type('[data-testid="settings-sc-filter"]', 'Abrir Histórico');
await sleep(300);
await t.ev(`document.querySelector('[data-command="view.graph"] [data-testid="settings-sc-change"]').click()`);
await sleep(200);
t.check('Alterar põe o comando em captura ("Pressione o novo atalho…")', /Pressione o novo atalho/.test((await text('[data-command="view.graph"] .ss__key')) ?? ''));
await t.key('3', 3); // Ctrl+Alt+3 já é de Ferramentas
await sleep(300);
t.check('uma combinação já usada é recusada e diz quem a usa', /Já é usado por/.test((await text('[data-testid="settings-sc-warn"]')) ?? ''), await text('[data-testid="settings-sc-warn"]'));
await t.key('k', 2); // Ctrl+K é da paleta
await sleep(300);
t.check('a combinação da paleta é reservada', /paleta de comandos/.test((await text('[data-testid="settings-sc-warn"]')) ?? ''), await text('[data-testid="settings-sc-warn"]'));
await t.key('9', 3); // Ctrl+Alt+9
await sleep(300);
t.check('uma combinação livre é aceita e anunciada', /Atalho de .*Histórico.*Ctrl\+Alt\+9/.test((await text('[data-testid="settings-sc-status"]')) ?? '') && (await t.ev(`JSON.parse(localStorage.getItem('gitnexus.shortcuts') ?? '{}')['view.graph']`)) === 'Mod+Alt+9');
await t.shot('config-atalhos');
await closeDialog();
await t.key('1', 3); // Ctrl+Alt+1: Staging
await sleep(400);
await t.key('9', 3);
await sleep(500);
t.check('o atalho novo vale na hora (Ctrl+Alt+9 abre o Grafo) e o antigo (Ctrl+Alt+2) deixou de valer', (await t.ev(`document.querySelector('.core__pane:not([style*="display: none"]) [data-testid="repo-view-tab"][aria-selected="true"]')?.dataset.view`)) === 'graph');
await t.key('1', 3);
await sleep(300);
await t.key('2', 3);
await sleep(400);
t.check('Ctrl+Alt+2 não abre mais o Grafo', (await t.ev(`document.querySelector('.core__pane:not([style*="display: none"]) [data-testid="repo-view-tab"][aria-selected="true"]')?.dataset.view`)) === 'repo');
await openSettings();
await goSection('shortcuts');
await t.ev(`document.querySelector('[data-testid="settings-sc-reset-all"]').click()`);
await sleep(300);
t.check('Restaurar todos os atalhos apaga os remapeamentos', (await t.ev(`localStorage.getItem('gitnexus.shortcuts')`)) === null);
await closeDialog();

// ---- Geral e Aparência: canal, intervalo, iniciar em, confirmações, densidade e zoom (#333) ---------------------------------------------------------------------------
const ls = (k) => t.ev(`localStorage.getItem('gitnexus.${k}')`);
const openSection = async (sec) => {
  await t.key(',', 2);
  await t.until(`document.querySelector('[data-section="${sec}"]')`, 8000);
  await t.ev(`document.querySelector('[data-section="${sec}"]').click()`);
  await sleep(300);
};
const seg = (field, label) => t.ev(`[...document.querySelectorAll('[data-setting="${field}"] .gn-seg__opt')].find((o) => o.textContent.trim() === ${lit(label)}).click()`);
const combo = async (field, label) => {
  await t.ev(`document.querySelector('[data-setting="${field}"] .cbx__btn').click()`);
  await t.until(`document.querySelector('.cbx__list')`, 4000);
  await t.ev(`[...document.querySelectorAll('.cbx__list [role="option"]')].find((o) => o.textContent.trim() === ${lit(label)}).dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }))`);
  await sleep(300);
};
const closeSettings = async () => {
  await t.key('Escape');
  await t.until(`!document.querySelector('.core__pane:not([style*="display: none"]) .sd')`, 5000);
};
const Pane = '.core__pane:not([style*="display: none"]) ';
const ensureRepo = async () => {
  if (!(await t.count(`${Pane}[data-testid="repo-views"]`))) {
    await t.until(`document.querySelector('li.repo')`, 20000);
    await t.ev(`document.querySelector('li.repo .repo__btns button').click()`);
  }
  await t.until(`document.querySelector(${lit(`${Pane}[data-testid="repo-views"]`)})`, 20000);
  await t.ev(`document.querySelector(${lit(`${Pane}[data-view="repo"]`)}).click()`);
  await sleep(1200);
};
const reloadApp = async () => {
  await t.ev('window.__old = 1; location.reload()');
  await t.until(`window.__old === undefined && document.querySelector('.core')`, 25000);
  await sleep(1500);
};

await openSection('general');
for (const [q, id] of [['beta', 'update-channel'], ['interval', 'fetch-interval'], ['reabrir', 'start-in'], ['startup', 'start-in'], ['confirmação', 'confirms'], ['espaço', 'density'], ['lupa', 'zoom']]) {
  await t.ev(`(() => { const i = document.querySelector('[data-testid="settings-search"]'); i.value = ${lit(q)}; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await sleep(200);
  t.check(`a busca por "${q}" acha ${id}`, (await t.count(`[data-result="${id}"]`)) === 1);
}
await t.ev(`(() => { const i = document.querySelector('[data-testid="settings-search"]'); i.value = ''; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
await t.ev(`document.querySelector('[data-section="general"]').click()`);
await sleep(300);
// edição em uso (#479): a versão simulada é estável; o seletor de canal saiu (a beta é outro app, instalado ao lado)
t.check('Geral: mostra a edição em uso (Estável), o link para as betas e nenhum seletor de canal', await t.ev(`(() => { const f = document.querySelector('[data-setting="update-channel"]'); return f.querySelector('[data-testid="settings-edition"]')?.textContent.trim() === 'Estável' && !!f.querySelector('[data-testid="settings-beta-link"]') && !f.querySelector('.gn-seg, [role="radiogroup"]') && /instale-a ao lado/.test(f.textContent); })()`));
t.check('com a busca automática desligada, o intervalo fica travado', await t.ev(`document.querySelector('[data-setting="fetch-interval"] .cbx__btn').disabled`));
await t.ev(`document.querySelector('[data-testid="settings-auto-fetch"]').click()`);
await sleep(250);
await combo('fetch-interval', 'A cada 15 minutos');
await seg('start-in', 'Últimos repositórios');
await sleep(300);
t.check('Geral: intervalo e iniciar em ficam guardados na hora', (await ls('autoFetchMinutes')) === '15' && (await ls('startIn')) === 'last', [await ls('autoFetchMinutes'), await ls('startIn')]);
await t.shot('configuracoes-geral');
await combo('fetch-interval', 'A cada 5 minutos');
await t.ev(`document.querySelector('[data-testid="settings-auto-fetch"]').click()`);
await sleep(200);
t.check('voltar ao padrão não deixa chave guardada', (await ls('autoFetchMinutes')) === null);
await closeSettings();

// confirmações: com a opção ligada pergunta; desligada, descarta direto, com Desfazer
writeFileSync(join(repo, 'a.txt'), 'mexido\n');
await ensureRepo();
const rowA = `${Pane}.file[data-path="a.txt"]`;
// o app regrava o arquivo: por um instante ele pode não existir
const readA = () => {
  try {
    return readFileSync(join(repo, 'a.txt'), 'utf8');
  } catch {
    return null;
  }
};
const untilA = async (want) => {
  for (let i = 0; i < 40 && readA() !== want; i++) await sleep(200);
  return readA() === want;
};
const discardA = async () => {
  await t.ev(`window.dispatchEvent(new Event('focus'))`);
  await t.until(`document.querySelector(${lit(rowA)})`, 15000);
  await t.ev(`document.querySelector(${lit(rowA)}).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 200, clientY: 250 }))`);
  await sleep(400);
  await t.ev(`[...document.querySelectorAll('[role="menuitem"]')].find((e) => /Descartar/.test(e.textContent)).click()`);
  await sleep(700);
};
await discardA();
t.check('descartar pergunta antes (padrão)', (await t.count('[role="alertdialog"]')) === 1 && readA() === 'mexido\n');
await t.key('Escape');
await sleep(300);
await openSection('general');
await t.ev(`document.querySelector('[data-testid="settings-confirm-discard"]').click()`);
await sleep(200);
t.check('a confirmação desligada fica guardada', (await ls('confirmOff')) === 'discard');
await closeSettings();
await discardA();
await t.until(`document.querySelector('[data-testid="toast"]')`, 8000);
t.check('desligada: descarta direto, sem perguntar', (await t.count('[role="alertdialog"]')) === 0 && await untilA('um\n'));
await t.ev(`[...document.querySelectorAll('[data-testid="toast"] button')].find((b) => b.textContent.trim() === 'Desfazer').click()`);
for (let i = 0; i < 30 && readA() !== 'mexido\n'; i++) await sleep(200);
t.check('e o Desfazer devolve o arquivo', readA() === 'mexido\n');

// densidade: a linha de arquivo cresce na hora
await t.until(`document.querySelector(${lit(rowA)})`, 15000);
const rowH = async () => (await t.until(`document.querySelector(${lit(rowA)})`, 10000), t.ev(`document.querySelector(${lit(rowA)}).getBoundingClientRect().height`));
const h1 = await rowH();
await openSection('appearance');
await seg('density', 'Confortável');
await sleep(300);
await closeSettings(); // a página cobre o repositório: a linha é medida ao voltar
t.check('densidade confortável: a linha de arquivo ganha 4 px na hora', Math.round((await rowH()) - h1) === 4 && (await ls('density')) === 'comfortable', { antes: h1, depois: await rowH() });
await openSection('appearance');
await combo('zoom', '125%');
t.check('zoom: o valor escolhido vai ao processo principal e fica guardado', (await t.ev('window.gitNexus.getZoom()')) === 1.25 && (await ls('zoom')) === '1.25');
await t.shot('configuracoes-aparencia');
await combo('zoom', '100%');
await seg('density', 'Compacta');
await closeSettings();
t.check('compacta e 100% são o padrão (sem chave)', (await ls('density')) === null && (await ls('zoom')) === null && Math.round((await rowH()) - h1) === 0);

// iniciar em: reabre a aba da última vez
await reloadApp();
await t.until(`document.querySelector(${lit(`${Pane}[data-testid="repo-views"]`)})`, 20000);
t.check('Últimos repositórios: a aba volta aberta e na tela', (await t.count(`${Pane}[data-testid="repo-views"]`)) === 1);
await openSection('general');
await seg('start-in', 'Tela inicial');
await closeSettings();
await reloadApp();
t.check('Tela inicial: abre na lista de repositórios', (await t.count(`${Pane}[data-testid="repo-views"]`)) === 0 && (await t.count(`${Pane}[data-testid="home-list"]`)) === 1);
await t.ev(`localStorage.removeItem('gitnexus.confirmOff')`);
await reloadApp();
git(repo, 'checkout', '--', 'a.txt');

// ---- Busca e Git: padrão do índice, apagar índices, executável, editor e commit de prova (#333) -------------------------------------------------------------------------
await ensureRepo(); // o escopo "só este repositório" precisa de um repositório aberto
await openSection('search');
for (const [q, id] of [['acelerar', 'index-mode'], ['disk limit', 'index-limit'], ['liberar disco', 'index-delete'], ['executable', 'git-exe'], ['prova', 'git-sign-test'], ['nano', 'git-editor']]) {
  await t.ev(`(() => { const i = document.querySelector('[data-testid="settings-search"]'); i.value = ${lit(q)}; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await sleep(200);
  t.check(`a busca por "${q}" acha ${id}`, (await t.count(`[data-result="${id}"]`)) === 1);
}
await t.ev(`(() => { const i = document.querySelector('[data-testid="settings-search"]'); i.value = ''; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
await t.ev(`document.querySelector('[data-section="search"]').click()`);
await sleep(400);
const defaults = () => t.ev('window.gitNexus.getSearchIndexDefaults()');
await seg('index-mode', 'Nunca');
await sleep(400);
t.check('o modo padrão vai ao worker e fica guardado na hora', (await defaults()).mode === 'never' && /never/.test((await ls('searchIndexDefaults')) ?? ''), await defaults());
t.check('um repositório sem escolha própria passa a seguir o padrão', (await t.ev(`window.gitNexus.getSearchIndex(${lit(repo)}).then((i) => i.mode + '|' + i.ownMode)`)) === 'never|false');
await t.ev(`window.gitNexus.configureSearchIndex(${lit(repo)}, { mode: 'auto' })`);
t.check('com escolha própria, ele não segue mais', (await t.ev(`window.gitNexus.getSearchIndex(${lit(repo)}).then((i) => i.mode + '|' + i.ownMode)`)) === 'auto|true');
await t.ev(`window.gitNexus.configureSearchIndex(${lit(repo)}, { mode: null, limitMB: null })`);
await t.ev(`(() => { const i = document.querySelector('[data-testid="settings-index-limit"]'); i.value = '512'; i.dispatchEvent(new Event('change', { bubbles: true })); })()`);
await sleep(300);
t.check('o limite de disco também', (await defaults()).limitMB === 512);
await seg('index-mode', 'Sempre');
await t.until(`window.gitNexus.getSearchIndex(${lit(repo)}).then((i) => i.state === 'ready')`, 30000);
await t.ev(`document.querySelector('[data-section="general"]').click()`);
await sleep(200);
await t.ev(`document.querySelector('[data-section="search"]').click()`);
await t.until(`document.querySelector('[data-testid="settings-index-list"]')`, 8000);
t.check('"Sempre" cria o índice, e a tela mostra o espaço dele', /configrepo/.test((await text('[data-testid="settings-index-list"]')) ?? ''), await text('[data-testid="settings-index-list"]'));
await t.shot('configuracoes-busca');
await seg('index-mode', 'Automático');
await t.ev(`document.querySelector('[data-testid="settings-index-delete"]').click()`);
await t.until(`document.querySelector('[role="alertdialog"]')`, 5000);
t.check('apagar todos pede confirmação, com o foco em Cancelar', (await t.ev(`document.activeElement?.hasAttribute('data-cancel')`)) === true && (await t.ev('window.gitNexus.listSearchIndexes().then((l) => l.length)')) === 1);
await t.ev(`[...document.querySelectorAll('[role="alertdialog"] button')].find((b) => /Apagar/.test(b.textContent)).click()`);
await t.until(`/apagado/.test(document.querySelector('[data-testid="settings-search-status"]')?.textContent ?? '')`, 10000);
t.check('confirmado: apaga e anuncia', (await t.ev('window.gitNexus.listSearchIndexes().then((l) => l.length)')) === 0 && (await t.count('[data-testid="settings-index-list"]')) === 0);
await t.ev(`(() => { const i = document.querySelector('[data-testid="settings-index-limit"]'); i.value = '2048'; i.dispatchEvent(new Event('change', { bubbles: true })); })()`);
await sleep(300);
t.check('voltar ao padrão não deixa chave guardada', (await ls('searchIndexDefaults')) === null);

await t.ev(`document.querySelector('[data-section="git"]').click()`);
await t.until(`document.querySelector('[data-testid="settings-git-exe"]')`, 5000);
await sleep(400);
t.check('mostra a versão e que o Git foi detectado', /Git 2\.\d+.*detectado/.test((await text('[data-testid="settings-git-exe"]')) ?? ''), await text('[data-testid="settings-git-exe"]'));
await t.ev(`document.querySelector('[data-testid="settings-git-pick"]').click()`);
await t.until(`document.querySelector('[data-testid="settings-git-clear"]')`, 5000);
t.check('depois de escolher, diz que foi a pessoa e oferece voltar', /escolhido por você/.test((await text('[data-testid="settings-git-exe"]')) ?? ''));
await t.ev(`document.querySelector('[data-testid="settings-git-clear"]').click()`);
await t.until(`!document.querySelector('[data-testid="settings-git-clear"]')`, 5000);
t.check('"Usar o detectado" volta', /detectado/.test((await text('[data-testid="settings-git-exe"]')) ?? ''));
t.check('o editor de mensagem só aceita os da lista (um comando qualquer é recusado pelo worker)', (await t.ev(`window.gitNexus.setGitConfig(${lit(repo)}, 'local', 'core.editor', 'calc.exe').then(() => 'gravou', () => 'recusou')`)) === 'recusou' && localCfg('core.editor') === null);
await seg('git-scope', `Só este repositório: configrepo`);
await combo('git-editor', 'nano');
t.check('escolher um editor da lista grava core.editor no escopo', localCfg('core.editor') === 'nano');
// chave SSH que não existe: o motivo do Git aparece em role="alert"
git(repo, 'config', 'gpg.format', 'ssh');
git(repo, 'config', 'user.signingkey', join(root, 'nao-existe.pub'));
await t.ev(`document.querySelector('[data-testid="settings-git-sign-test"]').click()`);
await t.until(`document.querySelector('[data-testid="settings-git-sign-error"], [data-testid="settings-git-sign-ok"]:not(:empty)')`, 30000);
t.check('commit de prova com chave errada: o erro vem em role="alert"', ((await text('[data-testid="settings-git-sign-error"][role="alert"]')) ?? '').length > 5, await text('[data-testid="settings-git-sign-error"]'));
for (const k of ['gpg.format', 'user.signingkey', 'core.editor']) git(repo, 'config', '--unset', k);
await closeSettings();

// ---- Ferramentas externas: editor e terminal (#333) -----------------------------------------------------------------------------------------------------------------
// o comando próprio roda de verdade: o próprio Node grava num arquivo o caminho que recebeu
const toolOut = join(root, 'abriu.txt');
const script = join(root, 'ferramenta.mjs');
writeFileSync(script, 'import { writeFileSync } from "node:fs"; writeFileSync(' + JSON.stringify(toolOut) + ', process.argv.slice(2).join("|"));');
const readOut = async () => {
  for (let i = 0; i < 40; i++) {
    if (existsSync(toolOut)) {
      await sleep(150);
      const v = readFileSync(toolOut, 'utf8');
      rmSync(toolOut);
      return v;
    }
    await sleep(150);
  }
  return null;
};
const setCmd = (kind, v) => t.ev(`(() => { const i = document.querySelector('[data-testid="settings-tool-${kind}-command"]'); i.value = ${lit(v)}; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
const choose = async (kind, id) => {
  await t.ev(`document.querySelector('[data-setting="tool-${kind}"]').querySelector('.cbx__btn').click()`);
  await sleep(300);
  await t.ev(`[...document.querySelectorAll('[role="option"]')].find((o) => o.textContent.trim().startsWith(${lit(id)}))?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))`);
  await sleep(300);
};
await t.key(',', 2);
await t.until(`document.querySelector('[data-section="tools"]')`, 8000);
await t.ev(`document.querySelector('[data-testid="settings-search"]').focus()`);
for (const [q, id] of [['intellij', 'tool-editor'], ['console', 'tool-terminal'], ['kdiff3', 'tool-merge']]) {
  await t.ev(`(() => { const i = document.querySelector('[data-testid="settings-search"]'); i.value = ${lit(q)}; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await sleep(250);
  t.check(`a busca por "${q}" acha a ferramenta externa`, (await t.count(`[data-result="${id}"]`)) === 1);
}
await t.ev(`(() => { const i = document.querySelector('[data-testid="settings-search"]'); i.value = ''; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
await t.ev(`document.querySelector('[data-section="tools"]').click()`);
await t.until(`document.querySelector('[data-testid="settings-tool-editor"]')`, 5000);
await choose('editor', 'Outro comando');
t.check('"Outro comando" vazio: o erro vem em role="alert" e Testar fica desligado', /Escreva o comando/.test((await text('[data-testid="settings-tool-editor-error"][role="alert"]')) ?? '') && (await t.ev(`document.querySelector('[data-testid="settings-tool-editor-test"]').disabled`)));
for (const [cmd, msg] of [['ed {pasta}', /Só \{file\} e \{line\}/], ['"ed', /aspa/], ['code.cmd {file}', /\.cmd e \.bat/]]) {
  await setCmd('editor', cmd);
  await sleep(200);
  t.check(`comando inválido (${cmd}) explica o motivo`, msg.test((await text('[data-testid="settings-tool-editor-error"]')) ?? ''), await text('[data-testid="settings-tool-editor-error"]'));
}
await setCmd('editor', 'programa-que-nao-existe-gn {file}');
await sleep(200);
await t.ev(`document.querySelector('[data-testid="settings-tool-editor-test"]').click()`);
await t.until(`document.querySelector('[data-testid="settings-tool-editor-error"]')`, 8000);
t.check('um programa que não existe mostra o erro em role="alert"', /Não consegui abrir/.test((await text('[data-testid="settings-tool-editor-error"][role="alert"]')) ?? ''));
await setCmd('editor', 'NEGAR {file}');
await sleep(200);
await t.ev(`document.querySelector('[data-testid="settings-tool-editor-test"]').click()`);
await t.until(`/não permitido/.test(document.querySelector('[data-testid="settings-tool-editor-error"]')?.textContent ?? '')`, 8000);
t.check('sem a permissão da pessoa, nada é executado', /nada foi executado/.test((await text('[data-testid="settings-tool-editor-error"]')) ?? ''));
const nodeCmd = `"${process.execPath}" "${script}" {file} {line}`;
await setCmd('editor', nodeCmd);
await sleep(200);
await t.ev(`document.querySelector('[data-testid="settings-tool-editor-test"]').click()`);
t.check('Testar roda o comando de verdade, com {file} e {line} trocados', /\|1$/.test((await readOut()) ?? ''));
await t.until(`/Abriu/.test(document.querySelector('[data-testid="settings-tool-editor-status"]')?.textContent ?? '')`, 8000);
t.check('e anuncia o resultado', /Abriu: .*node/i.test((await text('[data-testid="settings-tool-editor-status"][role="status"]')) ?? ''));
await choose('terminal', 'Outro comando');
await setCmd('terminal', `"${process.execPath}" "${script}" terminal {file}`);
await sleep(200);
t.check('a escolha vale na hora e fica guardada, sem Salvar', (await t.ev(`JSON.parse(localStorage.getItem('gitnexus.toolEditor')).id`)) === 'custom' && (await t.ev(`JSON.parse(localStorage.getItem('gitnexus.toolTerminal')).id`)) === 'custom');
await choose('merge', 'Outro comando');
for (const [cmd, msg] of [['m {local} {remote}', /Faltou/], ['m {local} {remote} {merged} {file}', /Só \{base\}, \{local\}, \{remote\} e \{merged\}/]]) {
  await setCmd('merge', cmd);
  await sleep(200);
  t.check(`mesclador inválido (${cmd}) explica o motivo em role="alert"`, msg.test((await text('[data-testid="settings-tool-merge-error"][role="alert"]')) ?? ''), await text('[data-testid="settings-tool-merge-error"]'));
}
await setCmd('merge', `"${process.execPath}" "${script}" {base} {local} {remote} {merged}`);
await sleep(200);
await t.ev(`document.querySelector('[data-testid="settings-tool-merge-test"]').click()`);
t.check('Testar do mesclador roda o comando com os quatro arquivos', (await readOut()) === 'B|L|R|M');
t.check('a escolha do mesclador fica guardada, sem Salvar', (await t.ev(`JSON.parse(localStorage.getItem('gitnexus.toolMerge')).id`)) === 'custom');
await t.shot('configuracoes-ferramentas');
await t.key('Escape');
await sleep(400);
if (!(await t.count('.core__pane:not([style*="display: none"]) [data-testid="open-editor"]'))) {
  await t.ev(`document.querySelector('li.repo .repo__btns button').click()`);
  await t.until(`document.querySelector('[data-testid="open-editor"]')`, 15000);
  await sleep(800);
}
await t.ev(`document.querySelector('.core__pane:not([style*="display: none"]) [data-testid="open-editor"]').click()`);
const opened = await readOut();
t.check('o botão Editor do repositório usa o comando escolhido', /[\\/]configrepo\|1$/.test(opened ?? ''), opened); // só o fim: o Windows pode dar o nome curto da pasta temporária
await t.ev(`document.querySelector('.core__pane:not([style*="display: none"]) [data-testid="open-terminal"]').click()`);
const openedT = await readOut();
t.check('o botão Terminal também', /^terminal\|.*[\\/]configrepo$/.test(openedT ?? ''), openedT);
await t.ev(`localStorage.removeItem('gitnexus.toolEditor'); localStorage.removeItem('gitnexus.toolTerminal'); localStorage.removeItem('gitnexus.toolMerge')`);

// ---- Avançado: ferramentas de desenvolvedor (#483) ---------------------------------------------------------------------------------------------------------------
await openSettings();
await goSection('advanced');
const dtField = `document`;
t.check('Inspecionar: a opção existe, desligada por padrão, sem o botão e com a dica de cuidado', await t.ev(`(() => { const c = document.querySelector('[data-setting="devtools"] [data-testid="settings-devtools"]'); return !!c && !c.checked && !document.querySelector('[data-testid="settings-devtools-open"]') && /quem estiver na máquina/.test(document.querySelector('[data-testid="settings-devtools-hint"]')?.textContent ?? ''); })()`));
const paletteHas = async () => {
  await t.key('K', 2);
  await t.until(`document.querySelector('.cp__box input')`, 4000);
  await t.ev(`(() => { const i = document.querySelector('.cp__box input'); i.value = 'inspecionar'; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await sleep(300);
  const has = await t.ev(`[...document.querySelectorAll('.cp__box [role="option"]')].some((o) => /Abrir o Inspecionar/.test(o.textContent))`);
  await t.key('Escape');
  await sleep(200);
  return has;
};
t.check('Inspecionar: desligada, a paleta não oferece o comando', !(await paletteHas()));
await t.ev(`${dtField}.querySelector('[data-testid="settings-devtools"]').click()`);
await sleep(300);
t.check('Inspecionar: ligar fica guardado e mostra o botão "Abrir o Inspecionar"', (await ls('devTools')) === '1' && !!(await t.ev(`${dtField}.querySelector('[data-testid="settings-devtools-open"]')`)));
await t.ev(`document.querySelectorAll('[data-testid="toast"] button').forEach((b) => b.click())`);
await sleep(400);
await t.shot('configuracoes-avancado-inspecionar');
await t.ev(`(() => { const o = window.gitNexus.openDevTools; window.__dt = []; window.gitNexus.openDevTools = (...a) => o(...a).then((r) => (window.__dt.push(r), r)); })()`);
await t.ev(`${dtField}.querySelector('[data-testid="settings-devtools-open"]').click()`);
await sleep(300);
t.check('Inspecionar: o botão pede à ponte, que abre (a opção chegou ao processo principal)', JSON.stringify(await t.ev('window.__dt')) === '[true]', await t.ev('window.__dt'));
t.check('Inspecionar: ligada, a paleta oferece "Abrir o Inspecionar"', await paletteHas());
await openSettings();
await goSection('advanced');
await t.ev(`${dtField}.querySelector('[data-testid="settings-devtools"]').click()`);
await sleep(300);
t.check('Inspecionar: desligar apaga a chave e a ponte volta a recusar', (await ls('devTools')) === null && (await t.ev('window.gitNexus.openDevTools()')) === false);
await closeSettings();

// ---- Avançado: exportar, importar, redefinir -----------------------------------------------------------------------------------------------------------------------
await t.ev(`localStorage.setItem('gitnexus.mergeDraft', 'rascunho'); localStorage.setItem('gitnexus.theme', 'dark')`);
await openSettings();
await goSection('advanced');
await t.ev(`(() => { window.__exp = null; HTMLAnchorElement.prototype.click = function () { /* não baixa de verdade */ }; const o = URL.createObjectURL.bind(URL); URL.createObjectURL = (b) => { b.text().then((x) => (window.__exp = x)); return o(b); }; })()`);
await t.ev(`document.querySelector('[data-testid="settings-export"]').click()`);
await sleep(500);
const exp = JSON.parse((await t.ev(`window.__exp`)) ?? '{}');
t.check('exportar gera o JSON versionado, só com preferências (o rascunho não vai)', exp.app === 'gitnexus' && exp.version === 1 && exp.prefs['gitnexus.theme'] === 'dark' && !('gitnexus.mergeDraft' in exp.prefs), exp);
// importar um arquivo de verdade pelo seletor de arquivo (DOM.setFileInputFiles)
const good = join(root, 'ok.json');
writeFileSync(good, JSON.stringify({ app: 'gitnexus', version: 1, exportedAt: 'x', prefs: { 'gitnexus.theme': 'light', 'gitnexus.locale': 'en' } }));
const bad = join(root, 'ruim.json');
writeFileSync(bad, JSON.stringify({ app: 'outro', version: 1, prefs: {} }));
const setFile = async (path) => {
  const doc = (await t.send('DOM.getDocument', {})).result.root.nodeId;
  const node = (await t.send('DOM.querySelector', { nodeId: doc, selector: '[data-testid="settings-import-file"]' })).result.nodeId;
  await t.send('DOM.setFileInputFiles', { nodeId: node, files: [path] });
};
await setFile(bad);
await sleep(500);
t.check('importar um arquivo que não é do GitNexus mostra o erro e não muda nada', /não é uma exportação/.test((await text('[data-testid="settings-adv-error"]')) ?? '') && (await t.ev(`localStorage.getItem('gitnexus.theme')`)) === 'dark');
await setFile(good);
await t.until(`document.documentElement.dataset.theme === 'light' || localStorage.getItem('gitnexus.theme') === 'light'`, 8000);
await sleep(2200); // o app recarrega para aplicar
await t.until(`document.querySelector('li.repo, [data-testid="settings-open"]')`, 25000);
t.check('importar restaura as preferências do arquivo (tema claro, inglês) e o app recarrega', (await t.ev(`localStorage.getItem('gitnexus.theme')`)) === 'light' && (await t.ev(`document.documentElement.lang`)) === 'en', await t.ev(`document.documentElement.lang`));
await t.ev(`localStorage.setItem('gitnexus.locale', 'pt-BR')`);
await t.ev('location.reload()');
await t.until(`document.querySelector('[data-testid="settings-open"]')`, 25000);
await openSettings();
await goSection('advanced');
await t.ev(`document.querySelector('[data-testid="settings-reset-all"]').click()`);
await t.until(`document.querySelector('[role="alertdialog"]')`, 4000);
await t.ev(`[...document.querySelectorAll('.dlg__btns button')].pop().click()`);
await sleep(2500);
await t.until(`document.querySelector('[data-testid="settings-open"]')`, 25000);
t.check('Redefinir tudo apaga as preferências (volta ao padrão) e não toca na configuração do Git', (await t.ev(`localStorage.getItem('gitnexus.theme')`)) === null && localCfg('pull.rebase') === 'true');

const appErrors = t.errors().filter((e) => !/favicon|Failed to fetch|ERR_CONNECTION|Failed to load resource|chrome-extension|Could not establish connection/.test(String(e)));
t.check('nenhum erro da interface no console', appErrors.length === 0, appErrors);
t.close();
