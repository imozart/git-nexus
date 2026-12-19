// REGRAVAÇÃO das imagens e GIFs de docs/media (não é um teste: só roda com GN_MEDIA=1; sem isso sai na hora com sucesso, para o `ui-test` normal não gravar nada).
//
//   cd apps/studio && npx vite build
//   GN_MEDIA=1 GN_MEDIA_OUT=<pasta> node scripts/ui-tests/run.mjs media            # todas as cenas
//   GN_MEDIA=1 GN_MEDIA_ONLY=paleta GN_MEDIA_OUT=<pasta> node scripts/ui-tests/run.mjs media   # uma cena
//
// Cada cena monta um repositório de demonstração em C:\gn-demo (ou /tmp/gn-demo): caminho curto, sem nome de usuário nem dado de cliente, que aparece nas capturas.
// Janela 1320x760, pt-BR, tema escuro, fonte padrão. Cada quadro vira <cena>-<n>.png em GN_MEDIA_OUT; os GIFs são apresentações desses quadros (3 a 5, de 1,5 a 3 s cada),
// montadas com `apps/studio/scripts/ui-tests/montar-gifs.py` (Pillow). Veja docs/DESENVOLVIMENTO.md.
import { mkdirSync, readdirSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { connect, git, mkRepo, sleep } from '../lib.mjs';

if (process.env.GN_MEDIA !== '1') {
  console.log(JSON.stringify({ 'media: ignorado (defina GN_MEDIA=1 para regravar docs/media)': 'OK' }));
  process.exit(0);
}

const OUT = process.env.GN_MEDIA_OUT ?? process.argv[2];
const ONLY = process.env.GN_MEDIA_ONLY;
const report = {};
process.on('exit', () => console.log(JSON.stringify(report, null, 2)));
const t = await connect(OUT, report);
mkdirSync(OUT, { recursive: true });

const DEMO = process.platform === 'win32' ? 'C:\\gn-demo' : '/tmp/gn-demo';
const lit = (s) => `new TextDecoder().decode(Uint8Array.from(atob('${Buffer.from(String(s), 'utf8').toString('base64')}'), (c) => c.charCodeAt(0)))`;
const frame = async (scene, n) => {
  await sleep(500);
  await t.send('Page.captureScreenshot', { format: 'png' }).then((x) => writeFileSync(join(OUT, `${scene}-${n}.png`), Buffer.from(x.result.data, 'base64')));
};
const setWindow = () => t.send('Emulation.setDeviceMetricsOverride', { width: 1320, height: 760, deviceScaleFactor: 1, mobile: false });
const reload = async () => {
  await t.ev('location.reload()');
  await t.until(`document.querySelector('.core')`, 15000);
  await sleep(700);
};
const prefs = () => t.ev(`['gitnexus.fontUi', 'gitnexus.fontCode', 'gitnexus.ligatures', 'gitnexus.theme'].forEach((k) => localStorage.removeItem(k)); localStorage.setItem('gitnexus.locale', 'pt-BR'); localStorage.setItem('gitnexus.autoFetch', '0'); localStorage.setItem('gitnexus.showGitLog', '0')`);
/** Cena nova: pasta limpa de demonstração, repositório criado pela função e aberto na aba. */
const openDemo = async (name, build) => {
  const dir = join(DEMO, name);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(DEMO, { recursive: true });
  const repo = build(dir);
  await t.ev(`window.gitNexus.addRepositoryPath(${lit(repo)})`);
  await reload();
  await t.until(`[...document.querySelectorAll('li.repo')].some((x) => x.querySelector('strong')?.textContent.trim() === ${lit(name)})`, 20000);
  await t.until(`[...document.querySelectorAll('li.repo')].every((r) => !/carregando|loading/i.test(r.textContent))`, 30000);
  await t.ev(`[...document.querySelectorAll('li.repo')].find((x) => x.querySelector('strong')?.textContent.trim() === ${lit(name)}).querySelector('.repo__btns button').click()`);
  await t.until(`document.querySelector('.rv__btns')`, 20000);
  await sleep(1200);
  return repo;
};
/** Cria o repositório em DEMO/<name> (mkRepo cria em root/<name>). */
const mk = (name, files, branch = 'main') => (dir) => mkRepo(DEMO, name, { files, branch });
const pal = async (text) => {
  if (!(await t.ev(`!!document.querySelector('.cp__input')`))) {
    await t.key('k', 2);
    await t.until(`document.querySelector('.cp__input')`, 5000);
  }
  await t.ev(`(() => { const i = document.querySelector('.cp__input'); i.value = ${lit(text)}; i.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
  await sleep(350);
};
const palRun = async () => {
  await t.key('Enter');
  await sleep(900);
};

const scenes = {};

// ---------- paleta de comandos: aberta, "rebase", "stash", "blame" ----------
scenes.paleta = async () => {
  await openDemo('reescrever', mk('reescrever', { 'README.md': '# reescrever\n' }));
  await t.key('k', 2);
  await t.until(`document.querySelector('.cp__input')`, 5000);
  await frame('paleta', 1);
  for (const [n, q] of [[2, 'rebase'], [3, 'stash'], [4, 'blame']]) {
    await pal(q);
    await frame('paleta', n);
  }
  await t.key('Escape');
};

const setField = (placeholder, value) => t.ev(`(() => { const i = [...document.querySelectorAll('.cf input, .cf textarea')].find((x) => x.placeholder === ${lit(placeholder)}); i.value = ${lit(value)}; i.dispatchEvent(new Event('input', { bubbles: true })); return !!i; })()`);
const clickFile = (name) => t.ev(`[...document.querySelectorAll('.file__name')].find((x) => x.textContent.trim() === ${lit(name)})?.click()`);
/** Marca a caixa de seleção (stage) do arquivo na árvore de alterações. */
const stageFile = (name) => t.ev(`(() => { const n = [...document.querySelectorAll('.file__name')].find((x) => x.textContent.trim() === ${lit(name)}); let e = n; for (let k = 0; k < 4 && e; k++, e = e.parentElement) { const c = e.querySelector('input[type=checkbox]'); if (c) { c.click(); return true; } } return false; })()`);

// ---------- commit com linter: erros, mensagem inválida, aprovada e commit concluído (+ commit-linter.png) ----------
scenes['commit-linter'] = async () => {
  const login = [
    "import { hash } from './crypto';",
    '',
    'export async function login(email: string, password: string) {',
    '  const user = await findUser(email);',
    "  if (!user) throw new Error('Usuário não encontrado');",
    "  if (hash(password) !== user.hash) throw new Error('Senha inválida');",
    '  return createSession(user);',
    '}',
    '',
  ].join('\n');
  const repo = await openDemo('meu-app', (dir) => {
    const r = mkRepo(DEMO, 'meu-app', { files: { 'src/auth/login.ts': login, 'src/crypto.ts': 'export const hash = (s: string) => s;\n' }, branch: 'feature/PROJ-42-login' });
    const changed = login.replace("import { hash } from './crypto';", "import { hash } from './crypto';\nimport { validateEmail } from './validators';").replace('  const user = await findUser(email);', "  if (!validateEmail(email)) throw new Error('E-mail inválido');\n  const user = await findUser(email);").replace('  return createSession(user);', "  await auditLog('login', user.id);\n  return createSession(user);");
    writeFileSync(join(r, 'src/auth/login.ts'), changed);
    writeFileSync(join(r, 'src/auth/validators.ts'), "export const validateEmail = (e: string) => /^[^@\\s]+@[^@\\s]+$/.test(e);\n");
    return r;
  });
  await clickFile('login.ts');
  await sleep(1200);
  await frame('commit-linter', 1); // diff aberto, formulário vazio
  await stageFile('login.ts');
  await sleep(600);
  await setField('opcional', 'auth');
  await sleep(500);
  await frame('commit-linter', 2); // arquivo no stage e escopo preenchido: falta o título
  await setField('resumo imperativo e curto', 'Adiciona a validação de e-mail no login e registra a auditoria do acesso.');
  await sleep(500);
  await frame('commit-linter', 3); // mensagem fora da política: título longo e com ponto final
  await setField('resumo imperativo e curto', 'valida o e-mail no login');
  await sleep(500);
  await frame('commit-linter', 4); // aprovada (é também o commit-linter.png)
  await t.ev(`document.querySelector('[data-testid="commit-submit"]').click()`);
  await t.until(`document.querySelector('.cf__out, [role="status"]')`, 15000).catch(() => {});
  await sleep(1200);
  // o resultado do commit fica abaixo do botão: rola o formulário até o fim
  await t.ev(`[...document.querySelectorAll('*')].filter((e) => e.scrollHeight > e.clientHeight + 20 && /auto|scroll/.test(getComputedStyle(e).overflowY) && e.querySelector('.cf, [data-testid="commit-submit"]')).forEach((e) => (e.scrollTop = e.scrollHeight))`);
  await sleep(400);
  await frame('commit-linter', 5); // commit concluído
};

const clickText = (selector, text) => t.ev(`(() => { const b = [...document.querySelectorAll(${lit(selector)})].find((x) => x.textContent.trim().startsWith(${lit(text)}) && !x.disabled); b?.click(); return !!b; })()`);
const cm = (repo, file, content, msg) => {
  mkdirSync(join(repo, file, '..'), { recursive: true });
  writeFileSync(join(repo, file), content);
  git(repo, 'add', '.');
  git(repo, 'commit', '-qm', msg);
};
/** Abre uma seção de Ferramentas pela paleta (o que a pessoa faz com Ctrl+K). */
const tool = async (query) => {
  await pal(query);
  await palRun();
  await t.until(`document.querySelector('.tools')`, 10000);
  await sleep(800);
};

// ---------- desfazer de verdade: histórico de operações, confirmação e resultado ----------
scenes.desfazer = async () => {
  await openDemo('desfazer', (dir) => {
    const r = mkRepo(DEMO, 'desfazer', { files: { 'README.md': '# desfazer\n' } });
    cm(r, 'src/ajustes.ts', 'export const ajustes = {};\n', 'feat(ui): nova tela de ajustes');
    cm(r, 'src/busca.ts', 'export const foco = true;\n', 'fix: corrige o foco do campo de busca');
    return r;
  });
  await tool('histórico de operações');
  await frame('desfazer', 1);
  await clickText('[data-testid="op-undo"]', 'Desfazer');
  await t.until(`document.querySelector('[role="alertdialog"]')`, 5000);
  await frame('desfazer', 2);
  await clickText('[role="alertdialog"] button', 'Desfazer');
  await sleep(1500);
  await frame('desfazer', 3);
};

// ---------- rebase interativo visual: lista, ações, confirmação e resultado ----------
scenes.rebase = async () => {
  await openDemo('reescrever', (dir) => {
    const r = mkRepo(DEMO, 'reescrever', { files: { 'README.md': '# reescrever\n' } });
    cm(r, 'src/login.ts', 'export const login = () => true;\n', 'feat(auth): tela de login');
    cm(r, 'src/botao.ts', 'export const botao = 1;\n', 'fix: ajusta o botão');
    cm(r, 'src/teste.ts', 'export const teste = 0;\n', 'wip: teste rápido');
    cm(r, 'docs/login.md', '# login\n', 'docs: explica o login');
    return r;
  });
  await tool('rebase interativo');
  await t.ev(`(() => { const i = document.querySelector('.rb input[type=number]'); if (i) { i.value = '4'; i.dispatchEvent(new Event('input', { bubbles: true })); } })()`);
  await clickText('.rb button', 'Carregar commits');
  await t.until(`document.querySelectorAll('.rb .cbx').length >= 4`, 10000);
  await sleep(600);
  await frame('rebase', 1);
  const pick = async (row, option) => {
    await t.ev(`document.querySelectorAll('.rb .cbx')[${row}].querySelector('.cbx__btn').click()`);
    await t.until(`document.querySelector('.cbx__list')`, 3000);
    await t.ev(`[...document.querySelectorAll('.cbx__list [role="option"]')].find((o) => o.textContent.trim().startsWith(${lit(option)}))?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }))`);
    await sleep(300);
  };
  await pick(1, 'Juntar (fixup)');
  await pick(2, 'Descartar');
  await frame('rebase', 2);
  await clickText('.rb button', 'Executar rebase');
  await t.until(`document.querySelector('[role="alertdialog"]')`, 5000);
  await frame('rebase', 3);
  await clickText('[role="alertdialog"] button', 'Executar rebase');
  await t.until(`document.body.textContent.includes('Rebase concluído')`, 30000);
  await sleep(800);
  await frame('rebase', 4);
};

/** O que comparar (#412): fica no menu ··· da barra do diff. */
const diffSource = async (label) => {
  await t.ev(`document.querySelector('[data-testid="diff-more"]').click()`);
  await t.until(`document.querySelector('[role="menu"]')`, 4000);
  await t.ev(`[...document.querySelectorAll('[role="menu"] [role^="menuitem"]')].find((b) => b.textContent.trim().endsWith(': ${label}')).click()`);
};

// ---------- stage por linha: diff, modo pendente, uma linha incluída e o modo "no commit" ----------
scenes['stage-por-linha'] = async () => {
  const num = (n, alt = {}) => Array.from({ length: 21 }, (_, i) => `const linha${i + 1} = ${alt[i + 1] ?? i + 1};`).join('\n') + '\n';
  const repo = await openDemo('linhas', (dir) => {
    const r = mkRepo(DEMO, 'linhas', { files: { 'src/config.ts': num(0) } });
    writeFileSync(join(r, 'src/config.ts'), num(0, { 4: '40; // timeout maior', 5: 50, 18: '180; // limite de itens' }));
    return r;
  });
  await clickFile('config.ts');
  await sleep(1200);
  await frame('stage-por-linha', 1);
  await diffSource('Pendente');
  await sleep(600);
  await frame('stage-por-linha', 2);
  await t.ev(`document.querySelector('[data-tooltip="Incluir esta linha no commit"]')?.click()`);
  await t.until(`document.body.textContent.includes('Linha incluída')`, 10000);
  await sleep(600);
  await frame('stage-por-linha', 3);
  await diffSource('No commit');
  await sleep(900);
  await frame('stage-por-linha', 4);
};

// ---------- conflito: lista, três painéis com marcadores, resolvido e confirmação ----------
scenes.conflito = async () => {
  // esta cena mostra a tela antiga de conflitos (desde a #299 a nova é a padrão): escolha explícita
  await t.ev(`localStorage.setItem('gitnexus.newConflictResolver', '0')`);
  const cfg = (timeout) => `export const config = {\n  retries: 3,\n  timeout: ${timeout},\n  baseUrl: 'https://api.exemplo.com',\n};\n`;
  await openDemo('api-cliente', (dir) => {
    const r = mkRepo(DEMO, 'api-cliente', { files: { 'src/config.ts': cfg(5000) } });
    git(r, 'checkout', '-qb', 'feature/PROJ-7-timeout');
    cm(r, 'src/config.ts', cfg(10000), 'feat(config): aumenta o timeout para 10 s');
    git(r, 'checkout', '-q', 'main');
    cm(r, 'src/config.ts', cfg(8000), 'fix(config): timeout de 8 s');
    try {
      git(r, 'merge', 'feature/PROJ-7-timeout');
    } catch {
      /* o conflito é o ponto da cena */
    }
    return r;
  });
  await sleep(800);
  await frame('conflito', 1);
  await clickText('button', 'Resolver');
  await t.until(`document.querySelector('.merge, [class*="merge"]')`, 10000).catch(() => {});
  await sleep(1500);
  await frame('conflito', 2);
  await clickText('button', 'Ambos');
  await sleep(900);
  await frame('conflito', 3);
  await clickText('button', 'Marcar como Resolvido');
  await t.until(`document.body.textContent.includes('Nenhum conflito pendente')`, 15000);
  await sleep(600);
  await frame('conflito', 4);
};

// ---------- listas que carregam (#329): tela inicial, Staging e Grafo com as respostas atrasadas; vários quadros seguidos para o reflexo aparecer ----------
scenes.carregando = async () => {
  await t.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
  if (process.env.GN_MEDIA_THEME === 'light') await t.ev(`localStorage.setItem('gitnexus.theme', 'light')`);
  await openDemo('loja', (dir) => {
    const repo = mk('loja', { 'a.txt': 'um\n', 'b.txt': 'dois\n', 'c.txt': 'tres\n' })(dir);
    for (const m of ['feat: carrinho de compras', 'fix: total com desconto', 'docs: como instalar', 'feat: busca por nome', 'test: cobre o carrinho']) git(repo, 'commit', '-q', '--allow-empty', '-m', m);
    writeFileSync(join(repo, 'a.txt'), 'mudou\n');
    writeFileSync(join(repo, 'b.txt'), 'mudou\n');
    writeFileSync(join(repo, 'novo.txt'), 'novo\n');
    return repo;
  });
  // segura as respostas dos métodos em __hold até __free()
  const { result } = await t.send('Page.addScriptToEvaluateOnNewDocument', {
    source: `(() => { const real = window.fetch.bind(window); window.__held = []; window.__hold = new Set(['getKnownRepositories']);
      window.__free = () => { window.__hold.clear(); window.__held.splice(0).forEach((f) => f()); };
      window.fetch = (u, o) => { let m = ''; try { m = JSON.parse(o.body).m; } catch { /* não é /rpc */ }
        return window.__hold.has(m) ? new Promise((res, rej) => window.__held.push(() => real(u, o).then(res, rej))) : real(u, o); }; })()`,
  });
  let n = 0;
  const shoot = async () => t.send('Page.captureScreenshot', { format: 'png' }).then((x) => writeFileSync(join(OUT, `carregando-${++n}.png`), Buffer.from(x.result.data, 'base64')));
  /** Seis quadros do reflexo (animação parada em cada ponto, para o GIF não depender da velocidade da máquina) e um da tela pronta. */
  const loadingThenReady = async (ready) => {
    await sleep(500);
    for (let k = 0; k < 6; k++) {
      await t.ev(`for (const a of document.getAnimations()) if (/gn-shimmer/.test(a.animationName)) { a.pause(); a.currentTime = ${100 + k * 160}; }`);
      await shoot();
    }
    await t.ev('window.__free()');
    await t.until(ready, 15000);
    await sleep(700);
    await shoot();
  };
  await t.ev(`location.reload()`);
  await t.until(`document.querySelector('[data-testid="home-skeleton"]')`, 15000);
  await loadingThenReady(`document.querySelector('li.repo') && [...document.querySelectorAll('li.repo')].every((r) => !/carregando/.test(r.textContent))`);
  await t.ev(`window.__hold.add('getGitStatus'); [...document.querySelectorAll('li.repo')].find((x) => x.querySelector('strong')?.textContent.trim() === 'loja').querySelector('.repo__btns button').click()`);
  await t.until(`document.querySelector('.fileskel')`, 15000);
  await loadingThenReady(`document.querySelectorAll('.file[data-path]').length === 3`);
  await t.ev(`window.__hold.add('getHistory'); document.querySelector('[data-view="graph"]').click()`);
  await t.until(`document.querySelector('[data-testid="gv-skeleton"]')`, 15000);
  await loadingThenReady(`document.querySelectorAll('[data-testid="gv-row"]').length === 6`);
  await t.ev(`document.querySelector('[data-view="repo"]').click()`);
  await sleep(500);
  await t.key('F', 10); // Ctrl+Shift+F
  await t.until(`document.querySelector('[data-testid="search-window"]')`, 8000);
  await sleep(500);
  await t.ev(`window.__hold.add('startSearch'); (() => { const i = document.querySelector('[data-testid="search-window"] [data-testid="sf-input"]'); i.value = 'mudou'; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await t.until(`document.querySelector('[data-testid="sw-skeleton"]')`, 8000);
  await loadingThenReady(`document.querySelectorAll('.sw__row').length >= 2 && document.querySelector('[data-testid="sw-list"]').getAttribute('aria-busy') === 'false'`);
  await t.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: result.identifier });
};

// ---------- Configurações > Ferramentas externas (#333): busca, escolha, comando errado, comando certo e o teste ----------
scenes.ferramentas = async () => {
  if (process.env.GN_MEDIA_THEME === 'light') await t.ev(`localStorage.setItem('gitnexus.theme', 'light')`);
  await openDemo('loja', mk('loja', { 'README.md': '# loja\n' }));
  const set = (testid, v) => t.ev(`(() => { const i = document.querySelector('[data-testid="${testid}"]'); i.value = ${lit(v)}; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  const pick = async (kind, label) => {
    await t.ev(`document.querySelector('[data-setting="tool-${kind}"] .cbx__btn').click()`);
    await t.until(`document.querySelector('.cbx__list')`, 4000);
    return () => t.ev(`[...document.querySelectorAll('.cbx__list [role="option"]')].find((o) => o.textContent.trim().startsWith(${lit(label)})).dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }))`);
  };
  await t.key(',', 2);
  await t.until(`document.querySelector('[data-section="tools"]')`, 8000);
  await set('settings-search', 'editor');
  await frame('ferramentas', 1);
  await set('settings-search', '');
  await t.ev(`document.querySelector('[data-section="tools"]').click()`);
  await t.until(`document.querySelector('[data-testid="settings-tool-editor"]')`, 5000);
  const choose = await pick('editor', 'Outro comando');
  await frame('ferramentas', 2);
  await choose();
  await sleep(300);
  await set('settings-tool-editor-command', 'meu-editor {pasta}');
  await frame('ferramentas', 3);
  await set('settings-tool-editor-command', 'node --version {file}');
  await frame('ferramentas', 4);
  await t.ev(`document.querySelector('[data-testid="settings-tool-editor-test"]').click()`);
  await t.until(`/Abriu/.test(document.querySelector('[data-testid="settings-tool-editor-status"]')?.textContent ?? '')`, 8000);
  await frame('ferramentas', 5);
  await t.ev(`localStorage.removeItem('gitnexus.toolEditor')`);
};

// ---------- Grupos e favoritos na tela inicial (#307) ----------
scenes['grupos'] = async () => {
  if (process.env.GN_MEDIA_THEME === 'light') await t.ev(`localStorage.setItem('gitnexus.theme', 'light')`);
  for (const r of await t.ev('window.gitNexus.getKnownRepositories()')) await t.ev(`window.gitNexus.removeRepository(${lit(r.id)})`);
  await t.ev(`localStorage.setItem('gitnexus.home', JSON.stringify({ sort: 'name', density: 'compact' }))`);
  mkdirSync(DEMO, { recursive: true });
  for (const n of ['api-pedidos', 'api-pagamentos', 'loja-web', 'app-celular', 'documentos']) {
    rmSync(join(DEMO, n), { recursive: true, force: true });
    const repo = mkRepo(DEMO, n, { files: { 'a.txt': 'a\n' }, branch: 'main' });
    if (n === 'loja-web') writeFileSync(join(repo, 'a.txt'), 'b\n');
    await t.ev(`window.gitNexus.addRepositoryPath(${lit(repo)})`);
  }
  const ids = Object.fromEntries((await t.ev('window.gitNexus.getKnownRepositories()')).map((r) => [r.name, r.id]));
  const ready = async () => {
    await reload();
    await t.until(`document.querySelectorAll('li.repo').length >= 5`, 15000);
    await t.until(`[...document.querySelectorAll('li.repo')].every((r) => !/carregando/i.test(r.textContent))`, 20000);
  };
  await ready();
  await frame('grupos', 1);
  await t.ev(`document.querySelector('li.repo[data-repo="loja-web"] [data-testid="home-star"]').click()`);
  await t.until(`document.querySelector('[data-section="fav"]')`, 5000);
  await frame('grupos', 2);
  const change = (a) => t.ev(`window.gitNexus.changeRepoGroups(JSON.parse(${lit(JSON.stringify(a))}))`);
  await change({ type: 'create', name: 'Pagamentos', repoIds: [ids['api-pedidos'], ids['api-pagamentos']] });
  await change({ type: 'create', name: 'Telas', repoIds: [ids['loja-web'], ids['app-celular']] });
  await t.ev(`localStorage.setItem('gitnexus.home', JSON.stringify({ sort: 'name', density: 'compact', view: 'groups' }))`);
  await ready();
  await frame('grupos', 3);
  await t.ev(`document.querySelector('li.repo[data-repo="api-pedidos"] [data-testid="home-more"]').click()`);
  await t.until(`document.querySelector('.ctx__item')`, 5000);
  await t.ev(`[...document.querySelectorAll('.ctx__item')].find((i) => i.textContent.trim() === 'Grupos…').click()`);
  await t.until(`document.querySelector('[data-testid="groups-dialog"]')`, 5000);
  await frame('grupos', 4);
  await t.key('Escape');
  await sleep(300);
  for (const b of ['fav', 'none']) await t.ev(`document.querySelector('[data-section="${b}"] [data-testid="home-section"]').click()`);
  await frame('grupos', 5);
  await t.ev(`localStorage.removeItem('gitnexus.home')`);
};

// ---------- Fundamentos do redesenho (#405): tela inicial e tela do repositório, para as capturas de antes e depois ----------
const fundamentos = async (name) => {
  if (process.env.GN_MEDIA_THEME === 'light') await t.ev(`localStorage.setItem('gitnexus.theme', 'light')`);
  for (const r of await t.ev('window.gitNexus.getKnownRepositories()')) await t.ev(`window.gitNexus.removeRepository(${lit(r.id)})`);
  for (const g of (await t.ev('window.gitNexus.getRepoGroups()')).groups) await t.ev(`window.gitNexus.changeRepoGroups({ type: 'delete', id: ${lit(g.id)} })`);
  await t.ev(`localStorage.setItem('gitnexus.home', JSON.stringify({ sort: 'name', density: 'compact' }))`);
  mkdirSync(DEMO, { recursive: true });
  for (const n of ['api-pedidos', 'api-pagamentos', 'loja-web', 'app-celular', 'documentos']) {
    rmSync(join(DEMO, n), { recursive: true, force: true });
    const repo = mkRepo(DEMO, n, { files: { 'README.md': `# ${n}\n`, 'src/app.ts': 'export const versao = 1;\n' }, branch: 'main' });
    if (n === 'loja-web') {
      for (const [i, msg] of ['feat: carrinho de compras', 'fix: total com desconto', 'docs: como rodar'].entries()) {
        writeFileSync(join(repo, 'src', 'app.ts'), `export const versao = ${i + 2};\n`);
        git(repo, 'commit', '-qam', msg);
      }
      git(repo, 'branch', 'feat/checkout');
      writeFileSync(join(repo, 'src', 'app.ts'), 'export const versao = 5;\nexport const frete = 0;\n');
      writeFileSync(join(repo, 'src', 'frete.ts'), 'export const calcular = () => 0;\n');
    }
    await t.ev(`window.gitNexus.addRepositoryPath(${lit(repo)})`);
  }
  await reload();
  await t.until(`document.querySelectorAll('li.repo').length >= 5`, 15000);
  await t.until(`[...document.querySelectorAll('li.repo')].every((r) => !/carregando/i.test(r.textContent))`, 20000);
  await frame(name, 1);
  await t.ev(`document.querySelector('li.repo[data-repo="loja-web"] .repo__btns button').click()`);
  await t.until(`document.querySelector('.rv__btns')`, 20000);
  await sleep(1500);
  await frame(name, 2);
  if (name === 'moldura') {
    await t.ev(`document.querySelector('.core__pane:not([style*="display: none"]) [data-view="graph"]').click()`);
    await t.until(`document.querySelector('[data-testid="gv-row"]')`, 15000);
    await sleep(1200);
    await frame(name, 3);
  }
  await t.ev(`localStorage.removeItem('gitnexus.home')`);
};
scenes['fundamentos'] = () => fundamentos('fundamentos');
// ---------- Moldura do app (#408): tela inicial, Staging e Grafo, para as capturas de antes e depois ----------
scenes['moldura'] = () => fundamentos('moldura');

// ---------- Times e espaços de trabalho (#409): tela Times, tela inicial do time e painel de commit com a política do time ----------
// Serve também à captura de "antes" (sem times): cada passo só usa o que existe na versão em uso.
scenes['times'] = async () => {
  if (process.env.GN_MEDIA_THEME === 'light') await t.ev(`localStorage.setItem('gitnexus.theme', 'light')`);
  const hasTeams = await t.ev(`typeof window.gitNexus.importTeam === 'function'`);
  if (hasTeams) for (const x of (await t.ev('window.gitNexus.getTeams()')).teams) await t.ev(`window.gitNexus.removeTeam(${lit(x.id)})`);
  for (const r of await t.ev('window.gitNexus.getKnownRepositories()')) await t.ev(`window.gitNexus.removeRepository(${lit(r.id)})`);
  for (const g of (await t.ev('window.gitNexus.getRepoGroups()')).groups) await t.ev(`window.gitNexus.changeRepoGroups({ type: 'delete', id: ${lit(g.id)} })`);
  await t.ev(`localStorage.setItem('gitnexus.home', JSON.stringify({ sort: 'name', density: 'compact' }))`);
  mkdirSync(DEMO, { recursive: true });
  const remotes = { 'api-pedidos': 'https://github.com/pagamentos-org/api-pedidos.git', 'loja-web': 'git@github.com:pagamentos-org/loja-web.git', 'painel-dados': 'https://gitlab.com/dados/painel-dados.git', anotacoes: null };
  for (const [n, url] of Object.entries(remotes)) {
    rmSync(join(DEMO, n), { recursive: true, force: true });
    const repo = mkRepo(DEMO, n, { files: { 'README.md': `# ${n}\n`, 'src/app.ts': 'export const versao = 1;\n' }, branch: 'main' });
    if (url) git(repo, 'remote', 'add', 'origin', url);
    if (n === 'api-pedidos') writeFileSync(join(repo, 'src', 'app.ts'), 'export const versao = 2;\nexport const pix = true;\n');
    await t.ev(`window.gitNexus.addRepositoryPath(${lit(repo)})`);
  }
  const cfg = join(DEMO, 'cfg-pagamentos');
  rmSync(cfg, { recursive: true, force: true });
  mkdirSync(cfg, { recursive: true });
  writeFileSync(
    join(cfg, '.gitnexus-time.json'),
    JSON.stringify(
      {
        app: 'gitnexus',
        kind: 'team',
        version: 1,
        name: 'Pagamentos',
        description: 'Pedidos, checkout e Pix.',
        groups: [
          { name: 'Backend', repos: ['https://github.com/pagamentos-org/api-pedidos.git', 'git@gitlab.empresa.com.br:pagamentos/gateway-pix.git'] },
          { name: 'Front', repos: ['https://github.com/pagamentos-org/loja-web.git'] },
        ],
        policy: { commit: { types: ['feat', 'fix'], ticketRequired: true, ticketPattern: 'PAG-\\d+' }, branches: { protected: ['release/*'] }, secrets: { mode: 'block' } },
        accounts: [{ host: 'github.com', org: 'pagamentos-org' }, { host: 'gitlab.empresa.com.br', org: 'pagamentos' }],
        people: [{ name: 'Ana Nunes', role: 'Mantenedora' }, { name: 'Bruno Lima', role: 'Dev' }, { name: 'Carla Dias', role: 'Revisora' }],
      },
      null,
      2,
    ),
  );
  if (hasTeams) await t.ev(`window.gitNexus.importTeam(${lit(cfg)})`);
  await reload();
  await t.until(`document.querySelectorAll('li.repo').length >= 2`, 15000);
  await t.until(`[...document.querySelectorAll('li.repo')].every((r) => !/carregando/i.test(r.textContent))`, 20000);
  await t.ev(`document.querySelector('[data-nav="teams"]')?.click()`);
  await sleep(1200);
  await frame('times', 1);
  await t.key('Escape');
  await t.ev(`document.querySelector('[data-nav="repos"]')?.click()`);
  await sleep(800);
  await frame('times', 2);
  await t.ev(`document.querySelector('li.repo[data-repo="api-pedidos"] .repo__btns button').click()`);
  await t.until(`document.querySelector('.rv__btns')`, 20000);
  await sleep(1500);
  await frame('times', 3);
  if (hasTeams) await t.ev(`window.gitNexus.setActiveTeam(null)`);
  await t.ev(`localStorage.removeItem('gitnexus.home')`);
};

// ---------- Tela inicial (#410): cartões, um grupo, tabela com seleção e saúde, para as capturas de antes e depois ----------
// Serve também à captura de "antes" (sem a lateral): cada passo usa o que existe na versão em uso.
scenes['inicio'] = async () => {
  if (process.env.GN_MEDIA_THEME === 'light') await t.ev(`localStorage.setItem('gitnexus.theme', 'light')`);
  for (const r of await t.ev('window.gitNexus.getKnownRepositories()')) await t.ev(`window.gitNexus.removeRepository(${lit(r.id)})`);
  for (const g of (await t.ev('window.gitNexus.getRepoGroups()')).groups) await t.ev(`window.gitNexus.changeRepoGroups({ type: 'delete', id: ${lit(g.id)} })`);
  await t.ev(`localStorage.setItem('gitnexus.home', JSON.stringify({ sort: 'name', density: 'comfortable' })); localStorage.setItem('gitnexus.groupsTip', '1')`);
  mkdirSync(DEMO, { recursive: true });
  const names = ['api-pedidos', 'api-pagamentos', 'loja-web', 'gateway-pix', 'antifraude', 'design-system'];
  const ids = {};
  for (const n of names) {
    for (const x of [n, `${n}.git`, `${n}-outro`]) rmSync(join(DEMO, x), { recursive: true, force: true });
    const repo = mkRepo(DEMO, n, { files: { 'README.md': `# ${n}\n`, 'src/app.ts': 'export const versao = 1;\n' }, branch: 'main' });
    if (n !== 'design-system') {
      // um remoto local (na pasta de demonstração), para "atrás do remoto" e "em dia" serem de verdade
      const bare = join(DEMO, `${n}.git`);
      git(DEMO, 'clone', '-q', '--bare', repo, bare);
      git(repo, 'remote', 'add', 'origin', bare);
      git(repo, 'fetch', '-q', 'origin');
      git(repo, 'branch', '-q', '--set-upstream-to=origin/main', 'main');
      if (n === 'api-pagamentos' || n === 'loja-web' || n === 'gateway-pix') {
        const other = join(DEMO, `${n}-outro`);
        git(DEMO, 'clone', '-q', bare, other);
        writeFileSync(join(other, 'src', 'app.ts'), 'export const versao = 2;\n');
        git(other, '-c', 'user.name=Bruno Lima', '-c', 'user.email=bruno@exemplo.dev', 'commit', '-qam', 'feat: novo cálculo');
        git(other, 'push', '-q');
        git(repo, 'fetch', '-q', 'origin');
        rmSync(other, { recursive: true, force: true });
      }
    }
    if (n === 'api-pedidos') writeFileSync(join(repo, 'src', 'app.ts'), 'export const versao = 2;\nexport const pix = true;\n');
    await t.ev(`window.gitNexus.addRepositoryPath(${lit(repo)})`);
  }
  for (const r of await t.ev('window.gitNexus.getKnownRepositories()')) ids[r.name] = r.id;
  const change = (a) => t.ev(`window.gitNexus.changeRepoGroups(JSON.parse(${lit(JSON.stringify(a))}))`);
  await change({ type: 'create', name: 'Checkout', repoIds: [ids['api-pedidos'], ids['api-pagamentos'], ids['loja-web']] });
  await change({ type: 'create', name: 'Pix', repoIds: [ids['gateway-pix'], ids.antifraude] });
  await change({ type: 'favorite', repoId: ids['loja-web'], on: true });
  await reload();
  await t.until(`document.querySelectorAll('li.repo').length >= 6`, 15000);
  await t.until(`[...document.querySelectorAll('li.repo')].every((r) => !/carregando/i.test(r.textContent))`, 20000);
  await sleep(600);
  const side = await t.ev(`!!document.querySelector('[data-testid="home-side"]')`);
  await frame('inicio', 1);
  if (side) await t.ev(`document.querySelector('[data-testid="home-side"] [data-side-group="Checkout"]').click()`);
  else {
    await t.ev(`localStorage.setItem('gitnexus.home', JSON.stringify({ sort: 'name', density: 'comfortable', view: 'groups' }))`);
    await reload();
    await t.until(`[...document.querySelectorAll('li.repo')].every((r) => !/carregando/i.test(r.textContent))`, 20000);
  }
  await sleep(600);
  await frame('inicio', 2);
  await t.ev(`localStorage.setItem('gitnexus.home', JSON.stringify({ sort: 'name', density: 'table' }))`);
  await reload();
  await t.until(`[...document.querySelectorAll('li.repo')].every((r) => !/carregando/i.test(r.textContent))`, 20000);
  if (side) await t.ev(`document.querySelector('[data-testid="home-side"] [data-view="all"]').click()`);
  else await t.ev(`document.querySelector('[data-testid="home-select"]')?.click()`);
  await sleep(400);
  for (const n of ['api-pagamentos', 'gateway-pix']) await t.ev(`document.querySelector('li.repo[data-repo="${n}"] input[type=checkbox]')?.click()`);
  await sleep(500);
  await frame('inicio', 3);
  if (side) await t.ev(`document.querySelector('[data-testid="home-pick-done"]')?.click()`);
  else await t.ev(`document.querySelector('[data-testid="home-select"]')?.click()`);
  // saúde: medir dois e mostrar a visão de saúde (antes: a lista ordenada pelo tamanho do .git)
  for (const n of ['loja-web', 'api-pedidos', 'gateway-pix']) await t.ev(`window.gitNexus.analyzeHealth(${lit(join(DEMO, n))})`);
  if (side) {
    await reload();
    await t.ev(`document.querySelector('[data-testid="home-side"] [data-view="health"]').click()`);
  } else {
    await t.ev(`localStorage.setItem('gitnexus.home', JSON.stringify({ sort: 'size', density: 'comfortable' }))`);
    await reload();
  }
  await sleep(900);
  await frame('inicio', 4);
  await t.ev(`localStorage.removeItem('gitnexus.home')`);
};

// ---------- Ícones da Tabler (#407): selos da tela inicial, indicador de sincronização e histórico de operações ----------
scenes['icones'] = async () => {
  if (process.env.GN_MEDIA_THEME === 'light') await t.ev(`localStorage.setItem('gitnexus.theme', 'light')`);
  for (const r of await t.ev('window.gitNexus.getKnownRepositories()')) await t.ev(`window.gitNexus.removeRepository(${lit(r.id)})`);
  for (const g of (await t.ev('window.gitNexus.getRepoGroups()')).groups) await t.ev(`window.gitNexus.changeRepoGroups({ type: 'delete', id: ${lit(g.id)} })`);
  await t.ev(`localStorage.setItem('gitnexus.home', JSON.stringify({ sort: 'name', density: 'compact' }))`);
  mkdirSync(DEMO, { recursive: true });
  for (const n of ['api-pedidos', 'loja-web', 'loja-web.git', 'loja-web-outro', 'documentos']) rmSync(join(DEMO, n), { recursive: true, force: true });
  const loja = mkRepo(DEMO, 'loja-web', { files: { 'README.md': '# loja-web\n', 'src/app.ts': 'export const versao = 1;\n' }, branch: 'main' });
  // operações no reflog: troca de branch, commits, merge e reset
  git(loja, 'checkout', '-q', '-b', 'feat/checkout');
  writeFileSync(join(loja, 'src', 'checkout.ts'), 'export const pagar = () => true;\n');
  git(loja, 'add', '.');
  git(loja, 'commit', '-qm', 'feat: checkout');
  git(loja, 'checkout', '-q', 'main');
  writeFileSync(join(loja, 'src', 'app.ts'), 'export const versao = 2;\n');
  git(loja, 'commit', '-qam', 'fix: versão');
  git(loja, 'merge', '-q', '--no-ff', '-m', 'Merge feat/checkout', 'feat/checkout');
  writeFileSync(join(loja, 'src', 'tmp.ts'), 'x\n');
  git(loja, 'add', '.');
  git(loja, 'commit', '-qm', 'chore: rascunho');
  git(loja, 'reset', '-q', '--hard', 'HEAD~1');
  // remoto com um commit a mais (fica atrás) e um commit local a mais (fica à frente): divergida
  const bare = join(DEMO, 'loja-web.git');
  git(DEMO, 'clone', '-q', '--bare', loja, bare);
  git(loja, 'remote', 'add', 'origin', bare);
  git(loja, 'fetch', '-q', 'origin');
  git(loja, 'branch', '-q', '--set-upstream-to=origin/main', 'main');
  const outro = join(DEMO, 'loja-web-outro');
  git(DEMO, 'clone', '-q', bare, outro);
  writeFileSync(join(outro, 'LEIAME.md'), 'leia\n');
  git(outro, 'add', '.');
  git(outro, '-c', 'user.name=Equipe', '-c', 'user.email=equipe@exemplo.com', '-c', 'commit.gpgsign=false', 'commit', '-qm', 'docs: leia-me');
  git(outro, 'push', '-q', 'origin', 'main');
  rmSync(outro, { recursive: true, force: true });
  git(loja, 'fetch', '-q', 'origin');
  writeFileSync(join(loja, 'src', 'frete.ts'), 'export const frete = 0;\n');
  git(loja, 'add', '.');
  git(loja, 'commit', '-qm', 'feat: frete');
  writeFileSync(join(loja, 'src', 'app.ts'), 'export const versao = 3;\n'); // alteração pendente
  await t.ev(`window.gitNexus.addRepositoryPath(${lit(loja)})`);
  for (const n of ['api-pedidos', 'documentos']) await t.ev(`window.gitNexus.addRepositoryPath(${lit(mkRepo(DEMO, n, { files: { 'README.md': `# ${n}\n` }, branch: 'main' }))})`);
  await reload();
  await t.until(`document.querySelectorAll('li.repo').length >= 3`, 15000);
  await t.until(`[...document.querySelectorAll('li.repo')].every((r) => !/carregando/i.test(r.textContent))`, 20000);
  await sleep(800);
  await frame('icones', 1);
  await t.ev(`document.querySelector('li.repo[data-repo="loja-web"] .repo__btns button').click()`);
  await t.until(`document.querySelector('[data-testid="repo-views"]')`, 20000);
  await sleep(800);
  await t.ev(`document.querySelector('[data-view="tools"]').click()`);
  await t.until(`document.querySelector('[role="tab"][data-tool="ops"]')`, 10000);
  await t.ev(`document.querySelector('[role="tab"][data-tool="ops"]').click()`);
  await t.until(`document.querySelectorAll('.ops__list .op').length >= 5`, 10000);
  await sleep(600);
  await frame('icones', 2);
  await t.ev(`localStorage.removeItem('gitnexus.home')`);
  return loja;
};

// ---------- Arrastar para um grupo e selecionar vários (#307) ----------
scenes['grupos-arrastar'] = async () => {
  if (process.env.GN_MEDIA_THEME === 'light') await t.ev(`localStorage.setItem('gitnexus.theme', 'light')`);
  for (const r of await t.ev('window.gitNexus.getKnownRepositories()')) await t.ev(`window.gitNexus.removeRepository(${lit(r.id)})`);
  for (const g of (await t.ev('window.gitNexus.getRepoGroups()')).groups) await t.ev(`window.gitNexus.changeRepoGroups({ type: 'delete', id: ${lit(g.id)} })`);
  mkdirSync(DEMO, { recursive: true });
  for (const n of ['api-pedidos', 'api-pagamentos', 'loja-web', 'app-celular', 'documentos']) {
    rmSync(join(DEMO, n), { recursive: true, force: true });
    await t.ev(`window.gitNexus.addRepositoryPath(${lit(mkRepo(DEMO, n, { files: { 'a.txt': 'a\n' }, branch: 'main' }))})`);
  }
  const ids = Object.fromEntries((await t.ev('window.gitNexus.getKnownRepositories()')).map((r) => [r.name, r.id]));
  const change = (a) => t.ev(`window.gitNexus.changeRepoGroups(JSON.parse(${lit(JSON.stringify(a))}))`);
  await change({ type: 'create', name: 'Pagamentos', repoIds: [ids['api-pagamentos'], ids['api-pedidos']] });
  await change({ type: 'create', name: 'Telas', repoIds: [ids['loja-web']] });
  await t.ev(`localStorage.setItem('gitnexus.home', JSON.stringify({ sort: 'name', density: 'compact', view: 'groups' }))`);
  await reload();
  await t.until(`document.querySelectorAll('li.repo').length >= 5`, 15000);
  await t.until(`[...document.querySelectorAll('li.repo')].every((r) => !/carregando/i.test(r.textContent))`, 20000);
  await frame('grupos-arrastar', 1);
  await t.ev(`(() => { window.__dt = new DataTransfer(); window.__fire = (s, type) => document.querySelector(s).dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: window.__dt })); window.__fire('li.repo[data-repo="app-celular"] [data-testid="home-grip"]', 'dragstart'); window.__fire('[data-group="Telas"]', 'dragover'); })()`);
  await frame('grupos-arrastar', 2);
  await t.ev(`window.__fire('[data-group="Telas"]', 'drop')`);
  await t.until(`document.querySelector('[data-group="Telas"] li.repo[data-repo="app-celular"]')`, 5000);
  await frame('grupos-arrastar', 3);
  await t.ev(`document.querySelector('[data-testid="home-select"]').click()`);
  await sleep(300);
  for (const n of ['api-pedidos', 'documentos']) await t.ev(`document.querySelector('li.repo[data-repo="${n}"] .repo__main').click()`);
  await frame('grupos-arrastar', 4);
  await t.ev(`document.querySelector('[data-testid="home-pick-groups"]').click()`);
  await t.until(`document.querySelector('[data-testid="groups-dialog"]')`, 5000);
  await frame('grupos-arrastar', 5);
  await t.ev(`localStorage.removeItem('gitnexus.home')`);
};

// ---------- Os conjuntos da pesquisa viram grupos (#307) ----------
scenes['grupos-pesquisa'] = async () => {
  if (process.env.GN_MEDIA_THEME === 'light') await t.ev(`localStorage.setItem('gitnexus.theme', 'light')`);
  for (const r of await t.ev('window.gitNexus.getKnownRepositories()')) await t.ev(`window.gitNexus.removeRepository(${lit(r.id)})`);
  for (const g of (await t.ev('window.gitNexus.getRepoGroups()')).groups) await t.ev(`window.gitNexus.changeRepoGroups({ type: 'delete', id: ${lit(g.id)} })`);
  mkdirSync(DEMO, { recursive: true });
  for (const n of ['api-pedidos', 'api-pagamentos', 'loja-web', 'app-celular', 'documentos']) {
    rmSync(join(DEMO, n), { recursive: true, force: true });
    await t.ev(`window.gitNexus.addRepositoryPath(${lit(mkRepo(DEMO, n, { files: { 'frete.js': `export const frete = 25; // ${n}\n` }, branch: 'main' }))})`);
  }
  const ids = Object.fromEntries((await t.ev('window.gitNexus.getKnownRepositories()')).map((r) => [r.name, r.id]));
  const old = [{ name: 'Pagamentos', ids: [ids['api-pedidos'], ids['api-pagamentos']] }, { name: 'Telas', ids: [ids['loja-web'], ids['app-celular']] }];
  await t.ev(`localStorage.setItem('gitnexus.searchRepoSets', ${lit(JSON.stringify(old))}); localStorage.setItem('gitnexus.home', JSON.stringify({ sort: 'name', density: 'compact', view: 'groups' })); localStorage.removeItem('gitnexus.searchWindow')`);
  await reload();
  await t.until(`document.querySelector('[data-group="Telas"]')`, 15000);
  await t.until(`[...document.querySelectorAll('li.repo')].every((r) => !/carregando/i.test(r.textContent))`, 20000);
  await frame('grupos-pesquisa', 1);
  await t.ev(`document.querySelector('li.repo[data-repo="api-pedidos"] .repo__btns button').click()`);
  await t.until(`document.querySelector('.rv__btns')`, 20000);
  await t.key('f', 2);
  await t.until(`document.querySelector('[data-testid="sw-repos-toggle"]')`, 8000);
  await t.ev(`document.querySelector('[data-testid="sw-repos-toggle"]').click()`);
  await t.until(`document.querySelector('[data-testid="sr-group"]')`, 8000);
  await t.ev(`(() => { const i = document.querySelector('[data-testid="sw-dialog"] [data-testid="sf-input"], [data-testid="sf-input"]'); i.value = 'frete'; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await sleep(1200);
  await frame('grupos-pesquisa', 2);
  await t.ev(`document.querySelector('[data-testid="sr-group"][data-group="Pagamentos"]').click()`);
  await sleep(1200);
  await frame('grupos-pesquisa', 3);
  await t.ev(`document.querySelector('[data-testid="sr-chk-documentos"]').click()`);
  await t.ev(`(() => { const i = document.querySelector('[data-testid="sr-group-name"]'); i.value = 'Pagamentos'; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await sleep(1000);
  await frame('grupos-pesquisa', 4);
  await t.ev(`document.querySelector('[data-testid="sr-group-save"]').click()`);
  await sleep(700);
  await frame('grupos-pesquisa', 5);
  await t.ev(`localStorage.removeItem('gitnexus.home'); localStorage.removeItem('gitnexus.searchWindow')`);
};

// ---------- Exportar e importar grupos (#307) ----------
scenes['grupos-arquivo'] = async () => {
  if (process.env.GN_MEDIA_THEME === 'light') await t.ev(`localStorage.setItem('gitnexus.theme', 'light')`);
  const wipe = async () => {
    for (const r of await t.ev('window.gitNexus.getKnownRepositories()')) await t.ev(`window.gitNexus.removeRepository(${lit(r.id)})`);
    for (const g of (await t.ev('window.gitNexus.getRepoGroups()')).groups) await t.ev(`window.gitNexus.changeRepoGroups({ type: 'delete', id: ${lit(g.id)} })`);
  };
  const make = (dir, name, remote) => {
    rmSync(join(DEMO, dir, name), { recursive: true, force: true });
    mkdirSync(join(DEMO, dir), { recursive: true });
    const p = mkRepo(join(DEMO, dir), name, { files: { 'a.txt': 'a\n' }, branch: 'main' });
    if (remote) git(p, 'remote', 'add', 'origin', remote);
    return p;
  };
  const click = async (s, wait = 400) => {
    await t.ev(`document.querySelector(${lit(s)}).click()`);
    await sleep(wait);
  };
  await wipe();
  const all = [['api-pedidos', 'https://exemplo.com/loja/api-pedidos.git'], ['api-pagamentos', 'https://exemplo.com/loja/api-pagamentos.git'], ['loja-web', 'https://exemplo.com/loja/loja-web.git'], ['documentos', '']];
  for (const [n, u] of all) await t.ev(`window.gitNexus.addRepositoryPath(${lit(make('computador-1', n, u))})`);
  const ids = Object.fromEntries((await t.ev('window.gitNexus.getKnownRepositories()')).map((r) => [r.name, r.id]));
  const change = (a) => t.ev(`window.gitNexus.changeRepoGroups(JSON.parse(${lit(JSON.stringify(a))}))`);
  await change({ type: 'create', name: 'Pagamentos', repoIds: [ids['api-pagamentos'], ids['api-pedidos']] });
  await change({ type: 'create', name: 'Telas', repoIds: [ids['loja-web'], ids.documentos] });
  await t.ev(`localStorage.setItem('gitnexus.home', JSON.stringify({ sort: 'name', density: 'compact', view: 'groups' }))`);
  await reload();
  await t.until(`document.querySelector('[data-testid="home-actions-more"]')`, 15000);
  await t.until(`[...document.querySelectorAll('li.repo')].every((r) => !/carregando/i.test(r.textContent))`, 20000);
  await t.ev(`(() => { HTMLAnchorElement.prototype.click = function () {}; const o = URL.createObjectURL.bind(URL); URL.createObjectURL = (b) => { b.text().then((x) => (window.__exp = x)); return o(b); }; })()`);
  await click('[data-testid="home-actions-more"]');
  await frame('grupos-arquivo', 1);
  await t.ev(`[...document.querySelectorAll('.ctx__item')].find((i) => i.textContent.trim() === 'Exportar grupos…').click()`);
  await t.until(`document.querySelector('[data-testid="groups-export-sum"]')`, 15000);
  await frame('grupos-arquivo', 2);
  await click('[data-testid="groups-export-go"]', 700);
  const file = join(DEMO, 'gitnexus-grupos.json');
  writeFileSync(file, await t.ev('window.__exp'));
  await wipe();
  for (const [n, u] of all) make('computador-2', n === 'documentos' ? 'textos' : n, u.replace('https://exemplo.com/', 'git@exemplo.com:'));
  await t.ev(`localStorage.setItem('gitnexus.home', JSON.stringify({ sort: 'name', density: 'compact', view: 'all' }))`);
  await reload();
  await t.until(`document.querySelector('[data-testid="home-start-groups"]')`, 15000);
  await frame('grupos-arquivo', 3);
  await click('[data-testid="home-start-groups"]');
  const doc = (await t.send('DOM.getDocument', {})).result.root.nodeId;
  const node = (await t.send('DOM.querySelector', { nodeId: doc, selector: '[data-testid="groups-import-file"]' })).result.nodeId;
  await t.send('DOM.setFileInputFiles', { nodeId: node, files: [file] });
  await t.until(`document.querySelector('.rt__list li')`, 10000);
  await t.ev(`(() => { const e = document.querySelector('[data-testid="groups-root"]'); e.value = ${lit(join(DEMO, 'computador-2'))}; e.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await click('[data-testid="groups-root-go"]');
  await t.until(`/3 de 4/.test(document.querySelector('[data-testid="groups-import-sum"]').textContent)`, 15000);
  await frame('grupos-arquivo', 4);
  await t.ev(`document.querySelector('.rt__list li[data-repo="documentos"] .cbx__btn').click()`);
  await t.until(`document.querySelector('.cbx__opt')`, 5000);
  await t.ev(`[...document.querySelectorAll('.cbx__opt')].find((o) => /^textos/.test(o.textContent.trim())).dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }))`);
  await sleep(400);
  await frame('grupos-arquivo', 5);
  await click('[data-testid="groups-import-go"]');
  await t.until(`document.querySelector('[data-group="Telas"] li.repo')`, 15000);
  await t.until(`[...document.querySelectorAll('li.repo')].every((r) => !/carregando/i.test(r.textContent))`, 20000);
  await frame('grupos-arquivo', 6);
  await t.ev(`localStorage.removeItem('gitnexus.home')`);
};

// ---------- Worktrees num cartão só (#307) ----------
scenes['worktrees-cartao'] = async () => {
  if (process.env.GN_MEDIA_THEME === 'light') await t.ev(`localStorage.setItem('gitnexus.theme', 'light')`);
  for (const r of await t.ev('window.gitNexus.getKnownRepositories()')) await t.ev(`window.gitNexus.removeRepository(${lit(r.id)})`);
  for (const g of (await t.ev('window.gitNexus.getRepoGroups()')).groups) await t.ev(`window.gitNexus.changeRepoGroups({ type: 'delete', id: ${lit(g.id)} })`);
  const base = join(DEMO, 'wt');
  rmSync(base, { recursive: true, force: true });
  mkdirSync(base, { recursive: true });
  const loja = mkRepo(base, 'loja-web', { files: { 'a.txt': 'a\n' }, branch: 'main' });
  git(loja, 'worktree', 'add', '-q', '-b', 'fix/frete', join(base, 'loja-web-frete'));
  git(loja, 'worktree', 'add', '-q', '-b', 'feat/cupom', join(base, 'loja-web-cupom'));
  writeFileSync(join(base, 'loja-web-frete', 'a.txt'), 'mudou\n');
  for (const p of [loja, join(base, 'loja-web-frete'), join(base, 'loja-web-cupom'), mkRepo(base, 'api-pedidos', { files: { 'a.txt': 'a\n' }, branch: 'main' }), mkRepo(base, 'documentos', { files: { 'a.txt': 'a\n' }, branch: 'main' })]) await t.ev(`window.gitNexus.addRepositoryPath(${lit(p)})`);
  await t.ev(`localStorage.setItem('gitnexus.home', JSON.stringify({ sort: 'name', density: 'comfortable', view: 'all' }))`);
  await reload();
  await t.until(`document.querySelector('[data-testid="home-worktrees"]')`, 15000);
  await t.until(`[...document.querySelectorAll('li.repo')].every((r) => !/carregando/i.test(r.textContent))`, 20000);
  await frame('worktrees-cartao', 1);
  await t.ev(`document.querySelector('[data-testid="home-worktrees"]').click()`);
  await t.until(`document.querySelector('.ctx__item')`, 5000);
  await frame('worktrees-cartao', 2);
  await t.ev(`[...document.querySelectorAll('.ctx__item')].find((i) => i.textContent.trim() === 'Mostrar os cartões').click()`);
  await t.until(`document.querySelectorAll('li.repo').length === 5`, 5000);
  await sleep(500);
  await frame('worktrees-cartao', 3);
  await t.ev(`localStorage.removeItem('gitnexus.home')`);
};

// ---------- Ações em lote (#308) ----------
scenes['acoes-em-lote'] = async () => {
  if (process.env.GN_MEDIA_THEME === 'light') await t.ev(`localStorage.setItem('gitnexus.theme', 'light')`);
  for (const r of await t.ev('window.gitNexus.getKnownRepositories()')) await t.ev(`window.gitNexus.removeRepository(${lit(r.id)})`);
  for (const g of (await t.ev('window.gitNexus.getRepoGroups()')).groups) await t.ev(`window.gitNexus.changeRepoGroups({ type: 'delete', id: ${lit(g.id)} })`);
  const base = join(DEMO, 'lote');
  rmSync(base, { recursive: true, force: true });
  mkdirSync(base, { recursive: true });
  for (const n of ['api-pedidos', 'api-pagamentos', 'loja-web', 'app-celular', 'documentos']) {
    const src = mkRepo(join(base), `${n}-src`, { files: { 'a.txt': 'a\n' }, branch: 'main' });
    if (n !== 'documentos') git(src, 'branch', 'release/2.1');
    git(base, 'clone', '-q', '--bare', src, `${n}.git`);
    git(base, 'clone', '-q', `${n}.git`, n);
    await t.ev(`window.gitNexus.addRepositoryPath(${lit(join(base, n))})`);
  }
  writeFileSync(join(base, 'app-celular', 'a.txt'), 'mudou\n');
  await t.ev(`localStorage.setItem('gitnexus.home', JSON.stringify({ sort: 'name', density: 'compact', view: 'all' }))`);
  await reload();
  await t.until(`document.querySelectorAll('li.repo').length >= 5`, 15000);
  await t.until(`[...document.querySelectorAll('li.repo')].every((r) => !/carregando/i.test(r.textContent))`, 20000);
  await frame('acoes-em-lote', 1);
  await t.ev(`document.querySelector('[data-testid="home-batch"]').click()`);
  await t.until(`document.querySelector('[data-testid="batch"]')`, 5000);
  await t.ev(`document.querySelector('.bt .cbx__btn').click()`);
  await t.until(`document.querySelector('.cbx__opt')`, 5000);
  await t.ev(`[...document.querySelectorAll('.cbx__opt')].find((o) => o.textContent.trim() === 'Trocar de branch').dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }))`);
  await sleep(300);
  await t.ev(`(() => { const e = document.querySelector('[data-testid="batch-branch"]'); e.value = 'release/2.1'; e.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await sleep(200);
  await t.ev(`document.querySelector('[data-testid="batch-preview"]').click()`);
  await t.until(`document.querySelector('[data-testid="batch-run"]')`, 20000);
  await frame('acoes-em-lote', 2);
  await t.ev(`document.querySelector('[data-testid="batch-run"]').click()`);
  await t.until(`document.querySelector('[data-testid="batch-md"]')`, 30000);
  await sleep(600);
  await t.ev(`document.querySelector('.bt details').open = true`);
  await frame('acoes-em-lote', 3);
  await t.ev(`document.querySelector('[data-testid="batch-close"]').click()`);
  await sleep(1200);
  await frame('acoes-em-lote', 4);
  await t.ev(`localStorage.removeItem('gitnexus.home')`);
};

// ---------- Ações em lote: criar e publicar (#308) ----------
scenes['lote-publicar'] = async () => {
  if (process.env.GN_MEDIA_THEME === 'light') await t.ev(`localStorage.setItem('gitnexus.theme', 'light')`);
  for (const r of await t.ev('window.gitNexus.getKnownRepositories()')) await t.ev(`window.gitNexus.removeRepository(${lit(r.id)})`);
  for (const g of (await t.ev('window.gitNexus.getRepoGroups()')).groups) await t.ev(`window.gitNexus.changeRepoGroups({ type: 'delete', id: ${lit(g.id)} })`);
  const base = join(DEMO, 'lotep');
  rmSync(base, { recursive: true, force: true });
  mkdirSync(base, { recursive: true });
  for (const n of ['api-pedidos', 'api-pagamentos', 'loja-web', 'documentos']) {
    const src = mkRepo(base, n === 'documentos' ? n : `${n}-src`, { files: { 'a.txt': 'a\n' }, branch: 'main' });
    if (n !== 'documentos') {
      git(base, 'clone', '-q', '--bare', src, `${n}.git`);
      git(base, 'clone', '-q', `${n}.git`, n);
      git(join(base, n), 'config', 'user.name', 'T');
      git(join(base, n), 'config', 'user.email', 't@t');
    }
    await t.ev(`window.gitNexus.addRepositoryPath(${lit(join(base, n))})`);
  }
  await t.ev(`localStorage.setItem('gitnexus.home', JSON.stringify({ sort: 'name', density: 'compact', view: 'all' }))`);
  await reload();
  await t.until(`document.querySelectorAll('li.repo').length >= 4`, 15000);
  await t.until(`[...document.querySelectorAll('li.repo')].every((r) => !/carregando/i.test(r.textContent))`, 20000);
  const type = (id, v) => t.ev(`(() => { const e = document.querySelector('[data-testid="' + ${lit(id)} + '"]'); e.value = ${lit(v)}; e.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await t.ev(`document.querySelector('[data-testid="home-batch"]').click()`);
  await t.until(`document.querySelector('[data-testid="batch"]')`, 5000);
  await t.ev(`document.querySelector('.bt .cbx__btn').click()`);
  await t.until(`document.querySelector('.cbx__opt')`, 5000);
  await frame('lote-publicar', 1);
  await t.ev(`[...document.querySelectorAll('.cbx__opt')].find((o) => o.textContent.trim() === 'Criar tag').dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }))`);
  await sleep(300);
  await type('batch-branch', 'v2.1.0');
  await type('batch-message', 'Versão 2.1');
  await t.ev(`document.querySelector('[data-testid="batch-publish"]').click()`);
  await sleep(200);
  await t.ev(`document.querySelector('[data-testid="batch-preview"]').click()`);
  await t.until(`document.querySelector('[data-testid="batch-run"]')`, 20000);
  await frame('lote-publicar', 2);
  await t.ev(`document.querySelector('[data-testid="batch-run"]').click()`);
  await t.until(`document.querySelector('[role="alertdialog"]')`, 5000);
  await frame('lote-publicar', 3);
  await t.ev(`[...document.querySelectorAll('[role="alertdialog"] button')].find((b) => !b.hasAttribute('data-cancel')).click()`);
  await t.until(`document.querySelector('[data-testid="batch-md"]')`, 30000);
  await sleep(500);
  await frame('lote-publicar', 4);
  await t.ev(`localStorage.removeItem('gitnexus.home')`);
};

// ---------- Ações em lote: consultar (#308) ----------
scenes['lote-consultar'] = async () => {
  if (process.env.GN_MEDIA_THEME === 'light') await t.ev(`localStorage.setItem('gitnexus.theme', 'light')`);
  for (const r of await t.ev('window.gitNexus.getKnownRepositories()')) await t.ev(`window.gitNexus.removeRepository(${lit(r.id)})`);
  for (const g of (await t.ev('window.gitNexus.getRepoGroups()')).groups) await t.ev(`window.gitNexus.changeRepoGroups({ type: 'delete', id: ${lit(g.id)} })`);
  const base = join(DEMO, 'lotec');
  rmSync(base, { recursive: true, force: true });
  mkdirSync(base, { recursive: true });
  for (const n of ['api-pedidos', 'api-pagamentos', 'loja-web']) await t.ev(`window.gitNexus.addRepositoryPath(${lit(mkRepo(base, n, { files: { 'a.txt': 'a\n' }, branch: 'main' }))})`);
  writeFileSync(join(base, 'loja-web', 'a.txt'), 'mudou\n');
  writeFileSync(join(base, 'loja-web', 'novo.txt'), 'novo\n');
  git(join(base, 'api-pedidos'), 'switch', '-q', '-c', 'fix/frete');
  await t.ev(`localStorage.setItem('gitnexus.home', JSON.stringify({ sort: 'name', density: 'compact', view: 'all' }))`);
  await reload();
  await t.until(`document.querySelectorAll('li.repo').length >= 3`, 15000);
  await t.until(`[...document.querySelectorAll('li.repo')].every((r) => !/carregando/i.test(r.textContent))`, 20000);
  await t.ev(`document.querySelector('[data-testid="home-batch"]').click()`);
  await t.until(`document.querySelector('[data-testid="batch"]')`, 5000);
  await t.ev(`document.querySelector('.bt .cbx__btn').click()`);
  await t.until(`document.querySelector('.cbx__opt')`, 5000);
  await t.ev(`[...document.querySelectorAll('.cbx__opt')].find((o) => o.textContent.trim() === 'Consultar (só lê)').dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }))`);
  await sleep(300);
  await t.ev(`document.querySelectorAll('.bt .cbx__btn')[1].click()`);
  await t.until(`document.querySelector('.cbx__opt')`, 5000);
  await frame('lote-consultar', 1);
  await t.key('Escape');
  await sleep(250);
  await t.ev(`document.querySelector('[data-testid="batch-preview"]').click()`);
  await t.until(`document.querySelector('[data-testid="batch-run"]')`, 20000);
  await frame('lote-consultar', 2);
  await t.ev(`document.querySelector('[data-testid="batch-run"]').click()`);
  await t.until(`document.querySelector('[data-testid="batch-md"]')`, 30000);
  await sleep(500);
  await frame('lote-consultar', 3);
  await t.ev(`localStorage.removeItem('gitnexus.home')`);
};

// ---------- Saúde do repositório (#310) ----------
scenes['saude'] = async () => {
  if (process.env.GN_MEDIA_THEME === 'light') await t.ev(`localStorage.setItem('gitnexus.theme', 'light')`);
  const repo = await openDemo('loja', (dir) => {
    const r = mkRepo(DEMO, 'loja', { files: { 'frete.js': 'export const frete = 25;\n' }, branch: 'main' });
    git(r, 'config', 'gc.auto', '0');
    const big = Array.from({ length: 2100 }, (_, i) => i);
    for (const i of big) writeFileSync(join(dir, `item-${i}.txt`), `item ${i}\n`);
    const text = Array.from({ length: 60000 }, () => `${Math.random()}\n`).join('');
    for (let i = 0; i < 12; i++) {
      writeFileSync(join(dir, 'catalogo.csv'), `versão ${i}\n${text}`);
      git(r, 'add', '.');
      git(r, 'commit', '-qm', `feat: catálogo ${i}`);
    }
    return r;
  });
  void repo;
  await t.key('k', 2);
  await t.until(`document.querySelector('.cp__input')`, 5000);
  await t.ev(`(() => { const i = document.querySelector('.cp__input'); i.value = 'ferramentas'; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await sleep(400);
  await t.key('Enter');
  await t.until(`document.querySelector('[data-tool="health"]')`, 10000);
  await t.ev(`document.querySelector('[data-tool="health"]').click()`);
  await t.until(`document.querySelector('[data-testid="health-panel"]')`, 8000);
  await sleep(500);
  await frame('saude', 1);
  await t.ev(`document.querySelector('[data-testid="health-analyze"]').click()`);
  await t.until(`document.querySelector('[data-card="git"]')`, 60000);
  await sleep(300);
  await frame('saude', 2);
  await t.ev(`document.querySelector('[data-testid="health-optimize"]').click()`);
  await t.until(`document.querySelector('[role="alertdialog"]')`, 5000);
  await frame('saude', 3);
  await t.ev(`[...document.querySelectorAll('[role="alertdialog"] button')].find((b) => !b.hasAttribute('data-cancel')).click()`);
  await t.until(`document.querySelector('[data-testid="health-done"]')`, 120000);
  await sleep(300);
  await frame('saude', 4);
};

// ---------- Saúde: arquivos grandes (#310) ----------
scenes['saude-grandes'] = async () => {
  if (process.env.GN_MEDIA_THEME === 'light') await t.ev(`localStorage.setItem('gitnexus.theme', 'light')`);
  await openDemo('loja', (dir) => {
    const r = mkRepo(DEMO, 'loja', { files: { 'frete.js': 'export const frete = 25;\n' }, branch: 'main' });
    const put = (f, size, msg) => {
      writeFileSync(join(dir, f), Buffer.from(Uint8Array.from({ length: size }, () => Math.floor(Math.random() * 256))));
      git(r, 'add', '.');
      git(r, 'commit', '-qm', msg);
    };
    put('apresentacao.mp4', 12 * 1024 * 1024, 'docs: vídeo da loja');
    git(r, 'rm', '-q', 'apresentacao.mp4');
    git(r, 'commit', '-qm', 'docs: tira o vídeo');
    put('catalogo.zip', 4_500_000, 'feat: catálogo');
    put('banner.psd', 2_300_000, 'feat: banner');
    put('precos.csv', 900_000, 'feat: preços');
    return r;
  });
  await t.key('k', 2);
  await t.until(`document.querySelector('.cp__input')`, 5000);
  await t.ev(`(() => { const i = document.querySelector('.cp__input'); i.value = 'ferramentas'; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await sleep(400);
  await t.key('Enter');
  await t.until(`document.querySelector('[data-tool="health"]')`, 10000);
  await t.ev(`document.querySelector('[data-tool="health"]').click()`);
  await t.until(`document.querySelector('[data-testid="health-analyze"]')`, 8000);
  await sleep(500);
  await t.ev(`document.querySelector('[data-testid="health-analyze"]').click()`);
  await t.until(`document.querySelector('[data-testid="health-big"]')`, 30000);
  await frame('saude-grandes', 1);
  await t.ev(`document.querySelector('[data-testid="health-big"]').click()`);
  await t.until(`document.querySelector('[data-testid="health-big-table"]')`, 60000);
  await sleep(300);
  await frame('saude-grandes', 2);
  await t.ev(`document.querySelector('[data-testid="health-big-how"]').open = true; document.querySelector('[data-testid="health-big-how"]').scrollIntoView({ block: 'end' })`);
  await sleep(300);
  await frame('saude-grandes', 3);
};

// ---------- Saúde: dicas (#310) ----------
scenes['saude-dicas'] = async () => {
  if (process.env.GN_MEDIA_THEME === 'light') await t.ev(`localStorage.setItem('gitnexus.theme', 'light')`);
  await openDemo('loja', (dir) => {
    const r = mkRepo(DEMO, 'loja', { files: { 'frete.js': 'export const frete = 25;\n' }, branch: 'main' });
    for (const k of ['core.untrackedCache', 'core.fsmonitor']) git(r, 'config', '--local', k, 'false');
    mkdirSync(join(dir, 'web', 'node_modules', 'grafico'), { recursive: true });
    for (let i = 0; i < 40; i++) writeFileSync(join(dir, 'web', 'node_modules', 'grafico', `parte-${i}.js`), `${i}\n`);
    git(r, 'add', '-f', '.');
    git(r, 'commit', '-qm', 'feat: gráfico');
    return r;
  });
  await t.key('k', 2);
  await t.until(`document.querySelector('.cp__input')`, 5000);
  await t.ev(`(() => { const i = document.querySelector('.cp__input'); i.value = 'ferramentas'; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await sleep(400);
  await t.key('Enter');
  await t.until(`document.querySelector('[data-tool="health"]')`, 10000);
  await t.ev(`document.querySelector('[data-tool="health"]').click()`);
  await t.until(`document.querySelector('[data-testid="health-analyze"]')?.disabled === false`, 10000);
  await t.ev(`document.querySelector('[data-testid="health-analyze"]').click()`);
  await t.until(`document.querySelector('[data-testid="health-tips"]')`, 30000);
  await sleep(400);
  await frame('saude-dicas', 1);
  await t.ev(`document.querySelector('[data-tip="untrackedCache"] [data-testid="health-option"]').click()`);
  await t.until(`/Desligar/.test(document.querySelector('[data-tip="untrackedCache"]').innerText)`, 15000);
  await sleep(400);
  await frame('saude-dicas', 2);
  await t.ev(`document.querySelector('[data-tip="maintenance"] [data-testid="health-option"]').click()`);
  await t.until(`document.querySelector('[role="alertdialog"]')`, 5000);
  await frame('saude-dicas', 3);
  await t.key('Escape');
};

// ---------- Saúde de vários repositórios na tela inicial (#310) ----------
scenes['saude-inicio'] = async () => {
  if (process.env.GN_MEDIA_THEME === 'light') await t.ev(`localStorage.setItem('gitnexus.theme', 'light')`);
  for (const r of await t.ev('window.gitNexus.getKnownRepositories()')) await t.ev(`window.gitNexus.removeRepository(${lit(r.id)})`);
  for (const g of (await t.ev('window.gitNexus.getRepoGroups()')).groups) await t.ev(`window.gitNexus.changeRepoGroups({ type: 'delete', id: ${lit(g.id)} })`);
  const base = join(DEMO, 'saudei');
  rmSync(base, { recursive: true, force: true });
  mkdirSync(base, { recursive: true });
  const make = (n, versions, items) => {
    const r = mkRepo(base, n, { files: { 'leia-me.md': `# ${n}\n` }, branch: 'main' });
    git(r, 'config', 'gc.auto', '0');
    for (let i = 0; i < items; i++) writeFileSync(join(r, `item-${i}.txt`), `item ${i}\n`);
    const text = Array.from({ length: 30000 }, () => `${Math.random()}\n`).join('');
    for (let i = 0; i < versions; i++) {
      writeFileSync(join(r, 'catalogo.csv'), `versão ${i}\n${text}`);
      git(r, 'add', '.');
      git(r, 'commit', '-qm', `feat: catálogo ${i}`);
    }
    return r;
  };
  for (const [n, v, items] of [['loja-web', 12, 2100], ['api-pedidos', 3, 0], ['documentos', 1, 0]]) await t.ev(`window.gitNexus.addRepositoryPath(${lit(make(n, v, items))})`);
  await t.ev(`localStorage.setItem('gitnexus.home', JSON.stringify({ sort: 'size', density: 'compact', view: 'all' }))`);
  const home = async () => {
    await reload();
    await t.until(`document.querySelectorAll('li.repo').length >= 3`, 15000);
    await t.until(`[...document.querySelectorAll('li.repo')].every((r) => !/carregando/i.test(r.textContent))`, 20000);
    await sleep(400);
  };
  const batch = async (label) => {
    await t.ev(`document.querySelector('[data-testid="home-batch"]').click()`);
    await t.until(`document.querySelector('[data-testid="batch"]')`, 5000);
    await t.ev(`document.querySelector('.bt .cbx__btn').click()`);
    await t.until(`document.querySelector('.cbx__opt')`, 5000);
    await t.ev(`[...document.querySelectorAll('.cbx__opt')].find((o) => o.textContent.trim() === ${lit(label)}).dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }))`);
    await sleep(300);
    await t.ev(`document.querySelector('[data-testid="batch-preview"]').click()`);
    await t.until(`document.querySelector('[data-testid="batch-run"]')`, 20000);
    await t.ev(`document.querySelector('[data-testid="batch-run"]').click()`);
    await t.until(`document.querySelector('[data-testid="batch-md"]')`, 120000);
    await sleep(500);
  };
  await home();
  await frame('saude-inicio', 1);
  await batch('Analisar a saúde');
  await frame('saude-inicio', 2);
  await t.ev(`document.querySelector('[data-testid="batch-close"]').click()`);
  // um repositório que entrou depois: "não analisado"
  await t.ev(`window.gitNexus.addRepositoryPath(${lit(make('app-celular', 1, 0))})`);
  await home();
  await frame('saude-inicio', 3);
  await batch('Otimizar');
  await frame('saude-inicio', 4);
  await t.ev(`document.querySelector('[data-testid="batch-close"]').click()`);
  await sleep(1200);
  await frame('saude-inicio', 5);
  await t.ev(`localStorage.removeItem('gitnexus.home')`);
};

// ---------- Arrastar pela alça e criar grupos (#385) ----------
scenes['grupos-alca'] = async () => {
  if (process.env.GN_MEDIA_THEME === 'light') await t.ev(`localStorage.setItem('gitnexus.theme', 'light')`);
  for (const r of await t.ev('window.gitNexus.getKnownRepositories()')) await t.ev(`window.gitNexus.removeRepository(${lit(r.id)})`);
  for (const g of (await t.ev('window.gitNexus.getRepoGroups()')).groups) await t.ev(`window.gitNexus.changeRepoGroups({ type: 'delete', id: ${lit(g.id)} })`);
  const base = join(DEMO, 'alca');
  rmSync(base, { recursive: true, force: true });
  mkdirSync(base, { recursive: true });
  for (const n of ['financeiro-api', 'financeiro-web', 'loja-app', 'loja-web', 'pagamentos']) await t.ev(`window.gitNexus.addRepositoryPath(${lit(mkRepo(base, n, { files: { 'leia-me.md': `# ${n}
` }, branch: 'main' }))})`);
  await t.ev(`localStorage.setItem('gitnexus.home', JSON.stringify({ sort: 'name', dir: 'asc', density: 'compact', view: 'all' }))`);
  await reload();
  await t.until(`document.querySelectorAll('li.repo').length >= 5`, 15000);
  await t.until(`[...document.querySelectorAll('li.repo')].every((r) => !/carregando/i.test(r.textContent))`, 20000);
  const card = (n) => `document.querySelector('li.repo[data-repo="${n}"]')`;
  // arrasta pela alça e para em cima, sem soltar (a tela mostra o que vai acontecer)
  const hold = (n, to) => t.ev(`(async () => { window.__dt = new DataTransfer(); window.__fire = (el, type) => el.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: window.__dt })); window.__src = ${card(n)}.querySelector('[data-testid="home-grip"]'); window.__fire(window.__src, 'dragstart'); await new Promise((r) => setTimeout(r, 60)); window.__dst = ${to}; window.__fire(window.__dst, 'dragover'); })()`);
  const drop = () => t.ev(`(() => { window.__fire(window.__dst, 'drop'); window.__fire(window.__src, 'dragend'); })()`);
  // o nome abre no título do grupo, já selecionado; `emoji`: escolhe na lista do botão ao lado antes de digitar
  const name = async (text, emoji) => {
    await t.until(`document.activeElement?.dataset.testid === 'home-group-name'`, 5000);
    await frame('grupos-alca', step++);
    if (emoji) {
      await t.ev(`document.querySelector('[data-testid="home-group-emoji"]').click()`);
      await t.until(`document.querySelector('.ctx__item')`, 5000);
      await frame('grupos-alca', step++);
      await t.ev(`[...document.querySelectorAll('.ctx__item')].find((i) => i.textContent.trim() === ${lit(emoji)}).click()`);
      await sleep(300);
      await t.ev(`(() => { const i = document.querySelector('[data-testid="home-group-name"]'); i.setSelectionRange(i.value.length, i.value.length); })()`);
    }
    await t.send('Input.insertText', { text });
    await frame('grupos-alca', step++);
    await t.key('Enter');
    await sleep(600);
  };
  let step = 1;
  await frame('grupos-alca', step++);
  await hold('pagamentos', card('financeiro-api'));
  await frame('grupos-alca', step++);
  await drop();
  await name('💰 Sistema financeiro');
  await frame('grupos-alca', step++);
  await hold('loja-web', `document.querySelector('[data-testid="home-new-zone"]')`);
  await t.ev(`document.querySelector('[data-testid="home-new-zone"]').scrollIntoView({ block: 'center' })`);
  await frame('grupos-alca', step++);
  await drop();
  await name('Sistema comercial', '🛒');
  await hold('financeiro-web', `document.querySelector('.sec[aria-label="💰 Sistema financeiro"]')`);
  await frame('grupos-alca', step++);
  await drop();
  await sleep(600);
  await t.ev('window.scrollTo(0, 0)');
  await frame('grupos-alca', step++);
  await t.ev(`localStorage.removeItem('gitnexus.home')`);
};

// ---------- A dica de primeira vez, arrastar pelo teclado e mudar a ordem dos grupos (#385) ----------
scenes['grupos-ordem'] = async () => {
  if (process.env.GN_MEDIA_THEME === 'light') await t.ev(`localStorage.setItem('gitnexus.theme', 'light')`);
  for (const r of await t.ev('window.gitNexus.getKnownRepositories()')) await t.ev(`window.gitNexus.removeRepository(${lit(r.id)})`);
  for (const g of (await t.ev('window.gitNexus.getRepoGroups()')).groups) await t.ev(`window.gitNexus.changeRepoGroups({ type: 'delete', id: ${lit(g.id)} })`);
  const base = join(DEMO, 'ordem');
  rmSync(base, { recursive: true, force: true });
  mkdirSync(base, { recursive: true });
  for (const n of ['documentos', 'financeiro-api', 'financeiro-web', 'loja-app', 'loja-web', 'pagamentos']) await t.ev(`window.gitNexus.addRepositoryPath(${lit(mkRepo(base, n, { files: { 'leia-me.md': `# ${n}
` }, branch: 'main' }))})`);
  // a dica aparece só para quem ainda não a viu (a semente dos testes a esconde)
  await t.ev(`localStorage.setItem('gitnexus.testGroupsTip', '1'); localStorage.removeItem('gitnexus.groupsTip'); localStorage.setItem('gitnexus.home', JSON.stringify({ sort: 'name', dir: 'asc', density: 'compact', view: 'all' }))`);
  const home = async () => {
    await reload();
    await t.until(`document.querySelectorAll('li.repo').length >= 6`, 15000);
    await t.until(`[...document.querySelectorAll('li.repo')].every((r) => !/carregando/i.test(r.textContent))`, 20000);
    await sleep(400);
  };
  await home();
  await frame('grupos-ordem', 1);
  await t.ev(`document.querySelector('[data-testid="home-groups-tip-ok"]').click()`);
  const ids = Object.fromEntries((await t.ev('window.gitNexus.getKnownRepositories()')).map((r) => [r.name, r.id]));
  const change = (a) => t.ev(`window.gitNexus.changeRepoGroups(JSON.parse(${lit(JSON.stringify(a))}))`);
  await change({ type: 'create', name: '💰 Financeiro', repoIds: [ids['financeiro-api'], ids['financeiro-web']] });
  await change({ type: 'create', name: '🛒 Comercial', repoIds: [ids['loja-app'], ids['loja-web']] });
  await change({ type: 'create', name: '📚 Documentação' });
  await t.ev(`localStorage.setItem('gitnexus.home', JSON.stringify({ sort: 'name', dir: 'asc', density: 'compact', view: 'groups' }))`);
  await home();
  await frame('grupos-ordem', 2);
  // pelo teclado: Espaço na alça pega, ↓ escolhe, Espaço solta
  await t.ev(`document.querySelector('li.repo[data-repo="pagamentos"] [data-testid="home-grip"]').focus()`);
  await t.key(' ');
  await sleep(300);
  await frame('grupos-ordem', 3);
  await t.key(' ');
  await sleep(700);
  await frame('grupos-ordem', 4);
  await t.ev('document.activeElement?.blur()');
  // pela alça do título: arrasta o grupo para cima do primeiro
  await t.ev(`(async () => {
    window.__dt = new DataTransfer();
    const src = document.querySelector('.sec[data-group="📚 Documentação"] [data-testid="home-group-grip"]');
    const dst = document.querySelector('.sec[data-group="💰 Financeiro"]');
    const r = dst.getBoundingClientRect();
    window.__fire = (el, type) => el.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: window.__dt, clientX: r.left + 60, clientY: r.top + 6 }));
    window.__src = src; window.__dst = dst;
    window.__fire(src, 'dragstart');
    await new Promise((x) => setTimeout(x, 60));
    window.__fire(dst, 'dragover');
  })()`);
  await frame('grupos-ordem', 5);
  await t.ev(`(() => { window.__fire(window.__dst, 'drop'); window.__fire(window.__src, 'dragend'); })()`);
  await sleep(700);
  await frame('grupos-ordem', 6);
  await t.ev(`localStorage.removeItem('gitnexus.home'); localStorage.removeItem('gitnexus.testGroupsTip'); localStorage.setItem('gitnexus.groupsTip', '1')`);
};

// ---------- Selo de PR e CI no cabeçalho (#312): CI rodando, os detalhes, CI falhou com mudanças pedidas, CI passou e aprovado ----------
// Um GitHub simulado (servidor local) responde pelo remoto do repositório de demonstração; nada sai para a internet.
scenes['selo-pr'] = async () => {
  if (process.env.GN_MEDIA_THEME === 'light') await t.ev(`localStorage.setItem('gitnexus.theme', 'light')`);
  const SHA = 'e'.repeat(40);
  const st = { reviews: [], runs: [] };
  let host = '';
  const pull = () => ({ number: 42, title: 'feat: relatório de vendas por região', user: { login: 'ana' }, state: 'open', draft: false, head: { ref: 'feat/relatorio-vendas', sha: SHA }, base: { ref: 'main' }, html_url: `http://${host}/time/painel/pull/42`, created_at: '2026-12-01T10:00:00Z', updated_at: '2026-12-04T10:00:00Z', mergeable: true, mergeable_state: 'clean', requested_reviewers: st.reviews.length ? [] : [{ login: 'bruno' }] });
  const server = createServer((req, res) => {
    req.resume();
    req.on('end', () => {
      const u = req.url;
      const send = (d) => {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(d));
      };
      if (u === '/api/v3/user') return send({ login: 'ana' });
      if (u.startsWith('/api/v3/repos/time/painel/pulls?')) return send([pull()]);
      if (/\/pulls\/42\/reviews/.test(u)) return send(st.reviews);
      if (/\/pulls\/42$/.test(u)) return send(pull());
      if (u.includes('/check-runs')) return send({ check_runs: st.runs });
      if (u.endsWith('/status')) return send({ statuses: [] });
      if (u === '/api/graphql') return send({ data: { repository: { pullRequest: { reviewThreads: { nodes: [{ isResolved: false }] } } } } });
      res.writeHead(404);
      res.end('{}');
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  host = `127.0.0.1:${server.address().port}`;
  const ago = (s) => new Date(Date.now() - s * 1000).toISOString();
  st.runs = [
    { name: 'build', status: 'completed', conclusion: 'success', started_at: ago(400), completed_at: ago(250) },
    { name: 'testes', status: 'in_progress', conclusion: null, started_at: ago(200) },
    { name: 'lint', status: 'completed', conclusion: 'success', started_at: ago(400), completed_at: ago(362) },
  ];
  const repo = await openDemo('painel', () => {
    const r = mkRepo(DEMO, 'painel', { files: { 'leia-me.md': '# painel\n' }, branch: 'main' });
    git(r, 'remote', 'add', 'origin', `http://${host}/time/painel.git`);
    git(r, 'update-ref', 'refs/remotes/origin/main', 'HEAD');
    git(r, 'switch', '-q', '-c', 'feat/relatorio-vendas');
    git(r, 'update-ref', 'refs/remotes/origin/feat/relatorio-vendas', 'HEAD');
    return r;
  });
  await t.ev(`window.gitNexus.hostingSaveToken(${lit(repo)}, 'tok-demo', 'github')`);
  await reload();
  await t.ev(`[...document.querySelectorAll('li.repo')].find((x) => x.querySelector('strong')?.textContent.trim() === 'painel').querySelector('.repo__btns button').click()`);
  await t.until(`document.querySelector('[data-testid="prb"]')`, 20000);
  await sleep(600);
  await frame('selo-pr', 1);
  const open = async () => {
    await t.ev(`(() => { const b = document.querySelector('.core__pane:not([style*="display: none"]) [data-testid="prb"]'); b.focus(); b.click(); })()`);
    await t.until(`document.querySelector('[data-testid="prd"]')`, 5000);
    await sleep(400);
  };
  const refresh = async () => {
    await t.ev(`document.querySelector('[data-testid="prd-refresh"]').click()`);
    await t.until(`/Atualizado/.test(document.querySelector('[data-testid="prd-note"]')?.textContent ?? '')`, 15000);
    await t.ev(`document.querySelector('[data-testid="prd-close"]').click()`);
    await sleep(600);
  };
  await open();
  await frame('selo-pr', 2);
  st.reviews = [{ user: { login: 'bruno' }, state: 'CHANGES_REQUESTED' }];
  st.runs = [st.runs[0], { name: 'testes', status: 'completed', conclusion: 'failure', started_at: ago(200), completed_at: ago(20) }, st.runs[2]];
  await refresh();
  await frame('selo-pr', 3);
  await open();
  st.reviews = [{ user: { login: 'bruno' }, state: 'APPROVED' }];
  st.runs = st.runs.map((r) => ({ ...r, status: 'completed', conclusion: 'success' }));
  await refresh();
  await frame('selo-pr', 4);
  server.close();
};

// ---------- Previsão de conflito (#298): o rebase que vai conflitar no 2º commit, o merge com conflito e o merge limpo ----------
scenes.previsao = async () => {
  if (process.env.GN_MEDIA_THEME === 'light') await t.ev(`localStorage.setItem('gitnexus.theme', 'light')`);
  const repo = await openDemo('relatorios', () => {
    const r = mkRepo(DEMO, 'relatorios', { files: { 'src/vendas.ts': 'export const meta = 100;\nexport const moeda = "BRL";\n' }, branch: 'main' });
    const save = (file, text, msg) => {
      mkdirSync(join(r, file, '..'), { recursive: true });
      writeFileSync(join(r, file), text);
      git(r, 'add', '-A');
      git(r, 'commit', '-q', '-m', msg);
    };
    git(r, 'branch', 'docs/leia-me');
    git(r, 'branch', 'feat/relatorio-mensal');
    save('src/vendas.ts', 'export const meta = 120;\nexport const moeda = "BRL";\n', 'ajusta a meta de vendas');
    git(r, 'switch', '-q', 'docs/leia-me');
    save('LEIA-ME.md', '# relatórios\n', 'docs: leia-me');
    git(r, 'switch', '-q', 'feat/relatorio-mensal');
    save('src/mensal.ts', 'export const mensal = true;\n', 'relatório mensal: estrutura');
    save('src/vendas.ts', 'export const meta = 150;\nexport const moeda = "BRL";\n', 'relatório mensal: nova meta');
    save('src/grafico.ts', 'export const grafico = "barras";\n', 'relatório mensal: gráfico');
    return r;
  });
  void repo;
  const choose = async (name, start) => {
    await t.ev(`document.querySelector('.bp__btn').click()`);
    await t.until(`document.querySelector('.bp__search input')`, 8000);
    await t.ev(`(() => { const i = document.querySelector('.bp__search input'); i.value = ${lit(name)}; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    const row = `[...document.querySelectorAll('.bp__row')].find((x) => x.innerText.trim() === ${lit(name)})`;
    await t.until(row, 8000);
    await t.ev(`${row}.click()`);
    await t.until(`document.querySelector('.bp__fly')`, 5000);
    await t.ev(`[...document.querySelectorAll('.bp__fitem')].find((x) => x.textContent.trim().startsWith(${lit(start)})).click()`);
    await t.until(`document.querySelector('[data-testid="forecast"]')?.dataset.state !== 'loading'`, 30000);
    await sleep(500);
  };
  const cancel = async () => {
    await t.ev(`document.querySelector('[role="alertdialog"] [data-cancel]').click()`);
    await sleep(500);
  };
  await choose('main', "Rebase de 'feat/relatorio-mensal' sobre 'main'");
  await frame('previsao', 1);
  await cancel();
  await choose('main', "Merge de 'main' em 'feat/relatorio-mensal'");
  await frame('previsao', 2);
  await cancel();
  await choose('docs/leia-me', "Merge de 'docs/leia-me' em 'feat/relatorio-mensal'");
  await frame('previsao', 3);
  await cancel();
};

// ---------- Resolvedor novo como padrão (#299): a tela nova abre sem preferência, "Linha em branco: entre as duas", a volta para a tela antiga com a pergunta
// do motivo e a preferência invertida nas Configurações ----------
scenes['resolvedor-padrao'] = async () => {
  if (process.env.GN_MEDIA_THEME === 'light') await t.ev(`localStorage.setItem('gitnexus.theme', 'light')`);
  for (const k of ['newConflictResolver', 'oldResolverLog', 'oldResolverAsked', 'mergeView.sideBySide']) await t.ev(`localStorage.removeItem('gitnexus.${k}')`);
  await t.ev(`localStorage.setItem('gitnexus.mergeView.sideBySide', '0')`); // a cena é da visão em cartões (a de três colunas é a cena "conflitos", #414)
  const rotas = (extra) => ['export const rotas = [', "  '/inicio',", ...extra, '];', ''].join('\n');
  await openDemo('loja-web', () => {
    const r = mkRepo(DEMO, 'loja-web', { files: { 'src/rotas.ts': rotas([]) } });
    git(r, 'checkout', '-qb', 'feat/pedidos');
    cm(r, 'src/rotas.ts', rotas(["  '/pedidos',", "  '/pedidos/:id',"]), 'feat: rotas de pedidos');
    git(r, 'checkout', '-q', 'main');
    cm(r, 'src/rotas.ts', rotas(["  '/clientes',"]), 'feat: rota de clientes');
    git(r, 'checkout', '-q', 'feat/pedidos');
    try {
      git(r, 'merge', 'main');
    } catch {
      /* o conflito é o ponto da cena */
    }
    return r;
  });
  // a aba Conflitos só aparece depois que o status é lido: espera ela existir antes de clicar
  await t.until(`[...document.querySelectorAll('[data-testid="repo-view-tab"]')].some((b) => /Conflitos/.test(b.textContent))`, 15000);
  await t.ev(`[...document.querySelectorAll('[data-testid="repo-view-tab"]')].find((b) => /Conflitos/.test(b.textContent))?.click()`);
  await t.until(`document.querySelector('[data-testid="mr-card"]')`, 15000);
  await sleep(800);
  await frame('resolvedor-padrao', 1);
  const card = `document.querySelector('[data-testid="mr-card"]')`;
  await t.ev(`${card}.querySelector('[data-testid="mr-use-both"]').click()`);
  await sleep(400);
  await t.ev(`${card}.querySelector('[data-testid="mr-blank-between"]').click()`);
  await sleep(600);
  await frame('resolvedor-padrao', 2);
  await t.ev(`document.querySelector('[data-testid="mv-use-legacy"]').click()`);
  await t.until(`document.querySelector('[data-testid="legacy-dialog"]')`, 8000);
  await t.ev(`(() => { const e = document.querySelector('[data-testid="legacy-reason"]'); e.value = ${lit('Quis comparar com a tela de antes.')}; e.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await sleep(400);
  await frame('resolvedor-padrao', 3);
  await t.ev(`document.querySelector('[data-testid="legacy-close"]').click()`);
  await sleep(300);
  await t.ev(`document.querySelector('[data-testid="mv-use-new"]').click()`);
  await sleep(500);
  await t.ev(`document.querySelector('[data-testid="settings-open"]').click()`);
  await t.until(`document.querySelector('.core__pane:not([style*="display: none"]) [data-testid="settings-page"]')`, 5000);
  await t.ev(`document.querySelector('.sd [data-section="conflicts"]').click()`);
  await sleep(600);
  await frame('resolvedor-padrao', 4);
  await t.key('Escape');
};

// ---------- Avisos de PR e CI (#313): ligar nas Configurações, o ponto vermelho na aba quando a CI falha, o ponto visto da tela inicial e o clique na notificação ----------
// A notificação do sistema não aparece na captura (é do sistema operacional): o harness registra o pedido e simula o clique.
scenes['avisos-pr'] = async () => {
  if (process.env.GN_MEDIA_THEME === 'light') await t.ev(`localStorage.setItem('gitnexus.theme', 'light')`);
  await t.ev(`localStorage.removeItem('gitnexus.ciAlerts'); localStorage.removeItem('gitnexus.ciAlertsQuiet')`);
  const SHA = 'f'.repeat(40);
  const st = { runs: [{ name: 'build', status: 'in_progress', conclusion: null }] };
  let host = '';
  const pull = () => ({ number: 42, title: 'feat: relatório de vendas por região', user: { login: 'ana' }, state: 'open', draft: false, head: { ref: 'feat/relatorio-vendas', sha: SHA }, base: { ref: 'main' }, html_url: `http://${host}/time/vendas/pull/42`, created_at: '2026-12-01T10:00:00Z', updated_at: '2026-12-04T10:00:00Z', mergeable: true, mergeable_state: 'clean', requested_reviewers: [] });
  const server = createServer((req, res) => {
    req.resume();
    req.on('end', () => {
      const u = req.url;
      const send = (d) => {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(d));
      };
      if (u === '/api/v3/user') return send({ login: 'ana' });
      if (u.startsWith('/api/v3/repos/time/vendas/pulls?')) return send([pull()]);
      if (/\/pulls\/42\/reviews/.test(u)) return send([]);
      if (/\/pulls\/42$/.test(u)) return send(pull());
      if (u.includes('/check-runs')) return send({ check_runs: st.runs });
      if (u.endsWith('/status')) return send({ statuses: [] });
      if (u === '/api/graphql') return send({ data: { repository: { pullRequest: { reviewThreads: { nodes: [] } } } } });
      res.writeHead(404);
      res.end('{}');
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  host = `127.0.0.1:${server.address().port}`;
  const repo = await openDemo('vendas', () => {
    const r = mkRepo(DEMO, 'vendas', { files: { 'leia-me.md': '# vendas\n' }, branch: 'main' });
    git(r, 'remote', 'add', 'origin', `http://${host}/time/vendas.git`);
    git(r, 'update-ref', 'refs/remotes/origin/main', 'HEAD');
    git(r, 'switch', '-q', '-c', 'feat/relatorio-vendas');
    git(r, 'update-ref', 'refs/remotes/origin/feat/relatorio-vendas', 'HEAD');
    return r;
  });
  await t.ev(`window.gitNexus.hostingSaveToken(${lit(repo)}, 'tok-demo', 'github')`);
  await reload();
  await t.ev(`[...document.querySelectorAll('li.repo')].find((x) => x.querySelector('strong')?.textContent.trim() === 'vendas').querySelector('.repo__btns button').click()`);
  await t.until(`document.querySelector('[data-testid="prb"]')`, 20000);
  await sleep(600);
  // 1. liga nas Configurações
  await t.ev(`document.querySelector('[data-testid="settings-open"]').click()`);
  await t.until(`document.querySelector('[data-section="alerts"]')`, 5000);
  await t.ev(`document.querySelector('[data-section="alerts"]').click()`);
  await t.until(`document.querySelector('[data-testid="alerts-on"]')`, 5000);
  await t.ev(`document.querySelector('[data-testid="alerts-on"]').click()`);
  await sleep(400);
  await frame('avisos-pr', 1);
  await t.key('Escape');
  await sleep(400);
  // 2. a janela vai para o segundo plano e a CI falha: o ponto vermelho aparece na aba
  await t.ev(`window.dispatchEvent(new Event('blur'))`);
  st.runs = [{ name: 'build', status: 'completed', conclusion: 'failure' }];
  await t.ev(`document.querySelector('.core__pane:not([style*="display: none"]) [data-testid="prb"]').click()`);
  await t.until(`document.querySelector('[data-testid="prd"]')`, 5000);
  await t.ev(`document.querySelector('[data-testid="prd-refresh"]').click()`);
  await t.until(`/Atualizado/.test(document.querySelector('[data-testid="prd-note"]')?.textContent ?? '')`, 15000);
  await t.ev(`document.querySelector('[data-testid="prd-close"]').click()`);
  await t.until(`document.querySelector('[data-testid="tab-dot"]')`, 5000);
  await sleep(600);
  await frame('avisos-pr', 2);
  // 3. da tela inicial, a aba continua avisando
  await t.ev(`document.querySelector('[data-nav="repos"]').click()`);
  await sleep(700);
  await frame('avisos-pr', 3);
  // 4. o clique na notificação abre o repositório e os detalhes do selo
  await t.ev(`window.__clickNotification(window.__notifyCalls.at(-1).action)`);
  await t.until(`document.querySelector('[data-testid="prd"]')`, 10000);
  await sleep(700);
  await frame('avisos-pr', 4);
  await t.ev(`document.querySelector('[data-testid="prd-close"]').click()`);
  await t.ev(`window.dispatchEvent(new Event('focus')); localStorage.removeItem('gitnexus.ciAlerts')`);
  server.close();
};

// ---------- Limpar branches de um grupo (#309): o menu do grupo, a prévia por repositório, confirmar e o resultado ----------
scenes['limpeza-lote'] = async () => {
  if (process.env.GN_MEDIA_THEME === 'light') await t.ev(`localStorage.setItem('gitnexus.theme', 'light')`);
  for (const r of await t.ev('window.gitNexus.getKnownRepositories()')) await t.ev(`window.gitNexus.removeRepository(${lit(r.id)})`);
  for (const g of (await t.ev('window.gitNexus.getRepoGroups()')).groups) await t.ev(`window.gitNexus.changeRepoGroups({ type: 'delete', id: ${lit(g.id)} })`);
  const base = join(DEMO, 'limpeza-lote');
  rmSync(base, { recursive: true, force: true });
  mkdirSync(base, { recursive: true });
  for (const n of ['api-pedidos', 'api-pagamentos', 'loja-web']) {
    const bare = join(base, `${n}.git`);
    git(base, 'init', '-q', '--bare', '-b', 'main', bare);
    const r = mkRepo(base, n, { files: { 'leia-me.md': `# ${n}\n` }, branch: 'main' });
    git(r, 'remote', 'add', 'origin', bare);
    git(r, 'push', '-q', '-u', 'origin', 'main');
    git(r, 'remote', 'set-head', 'origin', 'main');
    for (const b of ['feat/checkout', 'fix/arredondamento']) {
      git(r, 'switch', '-q', '-c', b, 'main');
      writeFileSync(join(r, `${b.replace(/\//g, '-')}.txt`), `${b}\n`);
      git(r, 'add', '.');
      git(r, 'commit', '-qm', `${b}: pronto`);
      git(r, 'switch', '-q', 'main');
      git(r, 'merge', '-q', '--no-ff', '-m', `merge ${b}`, b);
    }
    git(r, 'push', '-q', 'origin', 'main', 'feat/checkout', 'fix/arredondamento');
    await t.ev(`window.gitNexus.addRepositoryPath(${lit(r)})`);
  }
  const ids = (await t.ev('window.gitNexus.getKnownRepositories()')).map((r) => r.id);
  await t.ev(`window.gitNexus.changeRepoGroups(JSON.parse(${lit(JSON.stringify({ type: 'create', name: 'Pagamentos', repoIds: ids }))}))`);
  await t.ev(`localStorage.setItem('gitnexus.home', JSON.stringify({ sort: 'name', density: 'compact', view: 'groups' }))`);
  await reload();
  await t.until(`document.querySelector('[data-group="Pagamentos"] li.repo')`, 15000);
  await t.until(`[...document.querySelectorAll('li.repo')].every((r) => !/carregando/i.test(r.textContent))`, 20000);
  await t.ev(`document.querySelector('[data-group="Pagamentos"] [data-testid="home-group-more"]').click()`);
  await t.until(`document.querySelector('.ctx__item')`, 5000);
  await frame('limpeza-lote', 1);
  await t.ev(`[...document.querySelectorAll('.ctx__item')].find((i) => i.textContent.trim() === 'Limpar branches mergeadas…').click()`);
  await t.until(`document.querySelector('[data-testid="gc"]')`, 5000);
  await t.ev(`[...document.querySelectorAll('[data-testid="gc-scope"] .gn-seg__opt')].find((o) => o.textContent.trim() === 'As duas').click()`);
  await sleep(200);
  await t.ev(`document.querySelector('[data-testid="gc-preview"]').click()`);
  await t.until(`document.querySelector('[data-testid="gc-summary"]')`, 30000);
  await sleep(400);
  await t.ev(`document.querySelector('[data-testid="gc-safe"]').click()`);
  await sleep(300);
  await frame('limpeza-lote', 2);
  await t.ev(`document.querySelector('[data-testid="gc-delete"]').click()`);
  await sleep(300);
  await t.ev(`(() => { const i = document.querySelector('[data-testid="gc-typed"]'); i.value = '6'; i.dispatchEvent(new Event('input', { bubbles: true })); i.focus(); })()`);
  await sleep(300);
  await frame('limpeza-lote', 3);
  await t.ev(`document.querySelector('[data-testid="gc-go"]').click()`);
  await t.until(`document.querySelector('[data-testid="gc-report"]')`, 60000);
  await sleep(600);
  await frame('limpeza-lote', 4);
  await t.ev(`localStorage.removeItem('gitnexus.home')`);
};

// ---------- Limpar branches mergeadas (#297): prévia, confirmar digitando o número e o resultado ----------
scenes['limpar-branches'] = async () => {
  if (process.env.GN_MEDIA_THEME === 'light') await t.ev(`localStorage.setItem('gitnexus.theme', 'light')`);
  const base = join(DEMO, 'limpeza');
  rmSync(base, { recursive: true, force: true });
  mkdirSync(base, { recursive: true });
  const bare = join(base, 'remoto.git');
  git(base, 'init', '-q', '--bare', '-b', 'main', bare);
  const repo = await openDemo('loja-web', (dir) => {
    const r = mkRepo(DEMO, 'loja-web', { files: { 'leia-me.md': '# loja-web\n' }, branch: 'main' });
    git(r, 'remote', 'add', 'origin', bare);
    git(r, 'push', '-q', '-u', 'origin', 'main');
    git(r, 'remote', 'set-head', 'origin', 'main');
    const branch = (name, how) => {
      git(r, 'switch', '-q', '-c', name, 'main');
      writeFileSync(join(r, `${name.replace(/\//g, '-')}.txt`), `${name}\n`);
      git(r, 'add', '.');
      git(r, 'commit', '-qm', `${name}: pronto`);
      git(r, 'switch', '-q', 'main');
      if (how === 'merge') git(r, 'merge', '-q', '--no-ff', '-m', `merge ${name}`, name);
      if (how === 'squash') {
        git(r, 'merge', '-q', '--squash', name);
        git(r, 'commit', '-qm', `${name} (squash)`);
      }
    };
    branch('feat/carrinho', 'merge');
    branch('feat/frete', 'squash');
    branch('fix/cupom', 'merge');
    branch('release/2.0', 'merge');
    branch('feat/checkout-novo');
    git(r, 'push', '-q', 'origin', 'main', 'feat/carrinho', 'feat/frete', 'fix/cupom', 'feat/checkout-novo');
    return r;
  });
  await pal('limpar branches');
  await palRun();
  await t.until(`document.querySelector('[data-testid="cleanup-panel"]')`, 10000);
  await t.ev(`[...document.querySelectorAll('[data-testid="cleanup-scope"] .gn-seg__opt')].find((o) => o.textContent.trim() === 'As duas').click()`);
  await sleep(300);
  await frame('limpar-branches', 1);
  await t.ev(`document.querySelector('[data-testid="cleanup-preview"]').click()`);
  await t.until(`document.querySelector('[data-testid="cleanup-status"]')?.textContent.includes('Base:')`, 30000);
  await sleep(400);
  await t.ev(`document.querySelector('[data-testid="cleanup-safe"]').click()`);
  await sleep(300);
  await frame('limpar-branches', 2);
  await t.ev(`document.querySelector('[data-testid="cleanup-delete"]').click()`);
  await sleep(300);
  await t.ev(`(() => { const i = document.querySelector('[data-testid="cleanup-typed"]'); i.value = String(document.querySelectorAll('[data-testid="cleanup-panel"] tbody tr[data-branch^="origin/"] input:checked').length); i.dispatchEvent(new Event('input', { bubbles: true })); i.focus(); })()`);
  await sleep(300);
  await frame('limpar-branches', 3);
  await t.ev(`document.querySelector('[data-testid="cleanup-go"]').click()`);
  await t.until(`document.querySelector('[data-testid="cleanup-report"]')`, 30000);
  await sleep(500);
  await frame('limpar-branches', 4);
  // o histórico de operações mostra a limpeza, e o Desfazer pergunta antes
  await t.ev(`document.querySelector('[role="tab"][data-tool="ops"]').click()`);
  await t.until(`document.querySelector('[data-testid="ops-cleanups"]')`, 10000);
  await sleep(500);
  await frame('limpar-branches', 5);
  await t.ev(`document.querySelector('[data-testid="ops-cleanup-undo"]').click()`);
  await t.until(`document.querySelector('[role="alertdialog"]')`, 5000);
  await sleep(300);
  await frame('limpar-branches', 6);
  await t.key('Escape');
  return repo;
};

// ---------- Progresso no ícone (#331): a opção e os comandos (a barra de tarefas do sistema não aparece na página) ----------
scenes['progresso-icone'] = async () => {
  if (process.env.GN_MEDIA_THEME === 'light') await t.ev(`localStorage.setItem('gitnexus.theme', 'light')`);
  await openDemo('loja', () => mkRepo(DEMO, 'loja', { files: { 'frete.js': 'export const frete = 25;\n' }, branch: 'main' }));
  await t.key(',', 2);
  await t.until(`document.querySelector('[data-testid="settings-taskbar"]')`, 8000);
  await t.ev(`document.querySelector('[data-setting="taskbar-progress"]').scrollIntoView({ block: 'center' })`);
  await frame('progresso-icone', 1);
  await t.ev(`document.querySelector('[data-testid="settings-taskbar"]').click()`);
  await frame('progresso-icone', 2);
  await t.key('Escape');
  await sleep(400);
  await pal('andamento');
  await frame('progresso-icone', 3);
  await t.key('Enter');
  await sleep(600);
  await frame('progresso-icone', 4);
};

// ---------- Ferramentas com detalhe (#339): Operações e Tags, e o número de tags fora do servidor ----------
scenes['ferramentas-detalhe'] = async () => {
  if (process.env.GN_MEDIA_THEME === 'light') await t.ev(`localStorage.setItem('gitnexus.theme', 'light')`);
  const server = join(DEMO, 'loja-servidor.git');
  rmSync(server, { recursive: true, force: true });
  await openDemo('loja', (dir) => {
    const repo = mkRepo(DEMO, 'loja', { files: { 'frete.js': 'export const frete = 25;\n' }, branch: 'main' });
    const put = (f, c, m) => {
      writeFileSync(join(dir, f), c);
      git(repo, 'add', '.');
      git(repo, 'commit', '-qm', m);
    };
    git(DEMO, 'init', '-q', '--bare', '-b', 'main', server);
    git(repo, 'remote', 'add', 'origin', server);
    git(repo, 'tag', '-a', 'v1.0.0', '-m', 'Primeira versão');
    put('carrinho.js', 'export const itens = [];\nexport const soma = () => 0;\n', 'feat: carrinho');
    git(repo, 'tag', '-a', 'v1.1.0', '-m', 'Carrinho de compras');
    git(repo, 'push', '-q', '-u', 'origin', 'main', 'v1.0.0');
    put('frete.js', 'export const frete = 25;\nexport const gratis = 150;\n', 'feat: frete grátis acima de 150');
    git(repo, 'checkout', '-q', '-b', 'feat/cupom');
    put('cupom.js', 'export const cupom = 10;\n', 'feat: cupom de desconto');
    return repo;
  });
  await t.ev(`[...document.querySelectorAll('[data-testid="repo-view-tab"]')].find((b) => /Ferramentas/.test(b.textContent)).click()`);
  await t.until(`document.querySelector('[data-testid="ops-split"] [data-pick]')`, 15000);
  await t.until(`/arquivo/.test(document.querySelector('[data-testid="tool-detail-status"]')?.textContent ?? '')`, 10000);
  await frame('ferramentas-detalhe', 1);
  await t.ev(`[...document.querySelectorAll('[data-testid="ops-split"] [data-pick]')].find((b) => /carrinho/.test(b.textContent)).click()`);
  await t.until(`/carrinho.*arquivo/.test(document.querySelector('[data-testid="tool-detail-status"]')?.textContent ?? '')`, 10000);
  await frame('ferramentas-detalhe', 2);
  await t.ev(`document.querySelector('[role="tab"][data-tool="tags"]').click()`);
  await t.until(`document.querySelector('[data-count="tags"]')`, 15000);
  await t.until(`/arquivo/.test(document.querySelector('[data-testid="tool-detail-status"]')?.textContent ?? '')`, 10000);
  await frame('ferramentas-detalhe', 3);
  await t.ev(`document.querySelector('[data-tag="v1.0.0"] [data-pick]').click()`);
  await t.until(`/^v1.0.0/.test(document.querySelector('[data-testid="tool-detail-status"]')?.textContent ?? '')`, 10000);
  await frame('ferramentas-detalhe', 4);
};

// ---------- Mesclador externo (#333): escolher, abrir, o aviso sem salvar e usar o resultado (o programa é simulado; quem salva a cópia é a cena) ----------
scenes.mesclador = async () => {
  if (process.env.GN_MEDIA_THEME === 'light') await t.ev(`localStorage.setItem('gitnexus.theme', 'light')`);
  await t.ev(`localStorage.setItem('gitnexus.toolMerge', JSON.stringify({ id: 'kdiff3' }))`);
  const FILE = 'frete.js';
  const body = (v) => ['export function frete(total) {', `  if (total > ${v}) return 0;`, '  return 25;', '}', ''].join('\n');
  await openDemo('loja', (dir) => {
    const repo = mkRepo(DEMO, 'loja', { files: { [FILE]: body('200') }, branch: 'main' });
    const put = (v, m) => {
      writeFileSync(join(dir, FILE), body(v));
      git(repo, 'commit', '-qam', m);
    };
    git(repo, 'checkout', '-q', '-b', 'feat/frete');
    put('150', 'feat: frete grátis acima de 150');
    git(repo, 'checkout', '-q', 'main');
    put('300', 'feat: frete grátis acima de 300');
    try {
      git(repo, 'merge', 'feat/frete');
    } catch {
      /* conflito: é o esperado */
    }
    return repo;
  });
  const tid = (id) => t.ev(`document.querySelector('[data-testid="${id}"]').click()`);
  await t.key(',', 2);
  await t.until(`document.querySelector('[data-section="tools"]')`, 8000);
  await t.ev(`document.querySelector('[data-section="tools"]').click()`);
  await t.until(`document.querySelector('[data-testid="settings-tool-merge"]')`, 5000);
  await frame('mesclador', 1);
  await t.key('Escape');
  await sleep(400);
  await t.ev(`[...document.querySelectorAll('[data-testid="repo-view-tab"]')].find((b) => /Conflitos/.test(b.textContent)).click()`);
  await t.until(`document.querySelector('[data-testid="merge-tool-open"]')`, 15000);
  await frame('mesclador', 2);
  await tid('merge-tool-open');
  await t.until(`document.querySelector('[data-testid="merge-tool-use"]')`, 10000);
  await frame('mesclador', 3);
  await tid('merge-tool-use');
  await t.until(`document.querySelector('[data-testid="merge-tool-error"]')`, 8000);
  await frame('mesclador', 4);
  const copies = readdirSync(tmpdir()).filter((n) => n.startsWith('gitnexus-merge-')).map((n) => join(tmpdir(), n));
  const last = copies.sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)[0];
  writeFileSync(join(last, 'frete.RESULT.js'), body('150'));
  await tid('merge-tool-use');
  await t.until(`document.querySelector('[data-testid="mv-done"]')`, 10000);
  await frame('mesclador', 5);
  await t.ev(`localStorage.removeItem('gitnexus.toolMerge')`);
};

// ---------- Configurações > Geral e Aparência (#333): as opções novas, e a densidade e o zoom valendo na hora ----------
scenes['geral-aparencia'] = async () => {
  if (process.env.GN_MEDIA_THEME === 'light') await t.ev(`localStorage.setItem('gitnexus.theme', 'light')`);
  await openDemo('loja', (dir) => {
    const repo = mk('loja', { 'a.txt': 'um\n', 'b.txt': 'dois\n', 'c.txt': 'tres\n', 'd.txt': 'quatro\n' })(dir);
    for (const f of ['a', 'b', 'c', 'd']) writeFileSync(join(repo, `${f}.txt`), 'mudou\n');
    return repo;
  });
  const seg = (field, label) => t.ev(`[...document.querySelectorAll('[data-setting="${field}"] .gn-seg__opt')].find((o) => o.textContent.trim() === ${lit(label)}).click()`);
  await t.until(`document.querySelectorAll('.file[data-path]').length === 4`, 10000);
  await frame('geral-aparencia', 1);
  await t.key(',', 2);
  await t.until(`document.querySelector('[data-section="general"]')`, 8000);
  await seg('start-in', 'Últimos repositórios');
  await t.ev(`document.querySelector('.sd__body').scrollTop = 120`);
  await frame('geral-aparencia', 2);
  await t.ev(`document.querySelector('.sd__body').scrollTop = 9999`);
  await t.ev(`document.querySelector('[data-testid="settings-confirm-discard"]').click()`);
  await frame('geral-aparencia', 3);
  await t.ev(`document.querySelector('[data-section="appearance"]').click()`);
  await sleep(300);
  await seg('density', 'Confortável');
  await frame('geral-aparencia', 4);
  await t.key('Escape');
  await sleep(400);
  await frame('geral-aparencia', 5);
  await t.ev(`['startIn', 'confirmOff', 'density'].forEach((k) => localStorage.removeItem('gitnexus.' + k))`);
};

// ---------- Configurações > Busca e Git (#333): padrão do índice, espaço, apagar com confirmação, executável e commit de prova ----------
scenes['busca-git'] = async () => {
  if (process.env.GN_MEDIA_THEME === 'light') await t.ev(`localStorage.setItem('gitnexus.theme', 'light')`);
  const repo = await openDemo('loja', mk('loja', { 'README.md': '# loja\n', 'a.txt': 'um\n' }));
  // assinatura só deste repositório, com uma chave que não existe: a cena mostra como o motivo aparece
  git(repo, 'config', 'gpg.format', 'ssh');
  git(repo, 'config', 'user.signingkey', 'C:/chaves/minha-chave.pub');
  const seg = (field, label) => t.ev(`[...document.querySelectorAll('[data-setting="${field}"] .gn-seg__opt')].find((o) => o.textContent.trim().startsWith(${lit(label)})).click()`);
  const go = async (s) => {
    await t.ev(`document.querySelector('[data-section="${s}"]').click()`);
    await sleep(500);
  };
  await t.key(',', 2);
  await t.until(`document.querySelector('[data-section="search"]')`, 8000);
  await go('search');
  await frame('busca-git', 1);
  await seg('index-mode', 'Sempre');
  await t.until(`window.gitNexus.getSearchIndex(${lit(repo)}).then((i) => i.state === 'ready')`, 30000);
  await go('general');
  await go('search');
  await frame('busca-git', 2);
  await t.ev(`document.querySelector('[data-testid="settings-index-delete"]').click()`);
  await t.until(`document.querySelector('[role="alertdialog"]')`, 5000);
  await frame('busca-git', 3);
  await t.key('Escape');
  await sleep(300);
  await seg('index-mode', 'Automático');
  await go('git');
  await frame('busca-git', 4);
  await seg('git-scope', 'Só este repositório');
  await t.ev(`document.querySelector('[data-testid="settings-git-sign-test"]').click()`);
  await t.until(`document.querySelector('[data-testid="settings-git-sign-error"]')`, 20000);
  await t.ev(`document.querySelector('[data-testid="settings-git-sign-error"]').scrollIntoView({ block: 'center' })`);
  await frame('busca-git', 5);
};

// ---------- Lockfile em conflito (#304): o manifesto primeiro, o comando e a confirmação da primeira vez, e o lockfile regenerado com o diff ----------
scenes['lockfile'] = async () => {
  if (process.env.GN_MEDIA_THEME === 'light') await t.ev(`localStorage.setItem('gitnexus.theme', 'light')`);
  await t.ev(`localStorage.removeItem('gitnexus.lockfileTrust')`);
  const npm = (cwd) => {
    const r = spawnSync('npm', ['install', '--package-lock-only', '--ignore-scripts', '--no-audit', '--no-fund'], { cwd, shell: process.platform === 'win32', encoding: 'utf8' });
    if (r.status !== 0) throw new Error(r.stderr || r.stdout);
  };
  const pkg = (deps) => JSON.stringify({ name: 'loja', version: '1.0.0', private: true, dependencies: Object.fromEntries(deps.map((d) => [`@loja/${d}`, `file:./pacotes/${d}`])) }, null, 2) + '\n';
  const repo = await openDemo('loja-web', (dir) => {
    const r = mkRepo(DEMO, 'loja-web', { files: { '.gitignore': 'node_modules/\n' } });
    for (const d of ['carrinho', 'pagamento', 'frete']) {
      mkdirSync(join(r, 'pacotes', d), { recursive: true });
      writeFileSync(join(r, 'pacotes', d, 'package.json'), JSON.stringify({ name: `@loja/${d}`, version: '1.0.0' }, null, 2) + '\n');
    }
    const step = (deps, msg) => {
      writeFileSync(join(r, 'package.json'), pkg(deps));
      npm(r);
      git(r, 'add', '-A');
      git(r, 'commit', '-qm', msg);
    };
    step(['carrinho'], 'chore: base');
    git(r, 'checkout', '-qb', 'feat/frete');
    step(['carrinho', 'frete'], 'feat: cálculo de frete');
    git(r, 'checkout', '-q', 'main');
    step(['carrinho', 'pagamento'], 'feat: pagamento');
    try {
      git(r, 'merge', 'feat/frete');
    } catch {
      /* o conflito é o ponto da cena */
    }
    return r;
  });
  // a aba Conflitos só aparece depois que o status é lido: espera ela existir antes de clicar
  await t.until(`[...document.querySelectorAll('[data-testid="repo-view-tab"]')].some((b) => /Conflitos/.test(b.textContent))`, 15000);
  await t.ev(`[...document.querySelectorAll('[data-testid="repo-view-tab"]')].find((b) => /Conflitos/.test(b.textContent))?.click()`);
  await t.until(`document.querySelectorAll('[data-testid="mv-file"]').length === 2`, 15000);
  await t.ev(`[...document.querySelectorAll('[data-testid="mv-file"]')].find((x) => /package-lock/.test(x.textContent)).click()`);
  await t.until(`document.querySelector('[data-testid="lock-manifest"]')`, 15000);
  await sleep(600);
  await frame('lockfile', 1);
  const merged = JSON.parse(git(repo, 'show', ':2:package.json'));
  merged.dependencies['@loja/frete'] = 'file:./pacotes/frete';
  writeFileSync(join(repo, 'package.json'), JSON.stringify(merged, null, 2) + '\n');
  git(repo, 'add', 'package.json');
  await t.ev(`document.querySelector('[data-testid="mv-refresh"]')?.click()`);
  await t.until(`document.querySelectorAll('[data-testid="mv-file"]').length === 1`, 15000);
  await t.ev(`document.querySelector('[data-testid="mv-file"]').click()`);
  await t.until(`document.querySelector('[data-testid="lock-run"]') && !document.querySelector('[data-testid="lock-run"]').disabled`, 15000);
  await sleep(400);
  await t.ev(`document.querySelector('[data-testid="lock-run"]').click()`);
  await t.until(`document.querySelector('[role="alertdialog"]')`, 5000);
  await frame('lockfile', 2);
  await t.ev(`[...document.querySelectorAll('[role="alertdialog"] button')].find((b) => /Regenerar/.test(b.textContent)).click()`);
  await t.until(`document.querySelector('[data-testid="lock-result"]')`, 120000);
  await sleep(500);
  await frame('lockfile', 3);
  await t.ev(`document.querySelector('[data-testid="lock-accept"]').click()`);
  await t.until(`document.querySelector('[data-testid="mv-done"]')`, 15000);
  await sleep(500);
  await frame('lockfile', 4);
};

// ---------- Resoluções gravadas (#305): a lista do rr-cache com a prévia, podar com a contagem e esquecer todas ----------
scenes['rerere-gestao'] = async () => {
  if (process.env.GN_MEDIA_THEME === 'light') await t.ev(`localStorage.setItem('gitnexus.theme', 'light')`);
  await openDemo('precos', () => {
    const r = mkRepo(DEMO, 'precos', { files: { 'src/precos.ts': 'export const base = 10;\n', 'src/frete.ts': 'export const frete = 5;\n', 'src/taxa.ts': 'export const taxa = 1;\n' } });
    git(r, 'config', 'rerere.enabled', 'true');
    const tg = (...a) => {
      try {
        git(r, ...a);
      } catch {
        /* conflito esperado */
      }
    };
    git(r, 'checkout', '-qb', 'feat/promocao');
    cm(r, 'src/precos.ts', 'export const base = 8; // promoção\n', 'feat: preço da promoção');
    writeFileSync(join(r, 'src/frete.ts'), 'export const frete = 0; // frete grátis\n');
    writeFileSync(join(r, 'src/taxa.ts'), 'export const taxa = 0;\n');
    git(r, 'commit', '-qam', 'feat: frete grátis');
    git(r, 'checkout', '-q', 'main');
    writeFileSync(join(r, 'src/precos.ts'), 'export const base = 12;\n');
    writeFileSync(join(r, 'src/frete.ts'), 'export const frete = 7;\n');
    writeFileSync(join(r, 'src/taxa.ts'), 'export const taxa = 2;\n');
    git(r, 'commit', '-qam', 'feat: reajuste');
    tg('merge', 'feat/promocao');
    writeFileSync(join(r, 'src/precos.ts'), 'export const base = 12;\nexport const promocao = 8;\n');
    writeFileSync(join(r, 'src/frete.ts'), 'export const frete = 7;\nexport const freteGratisAcimaDe = 200;\n');
    git(r, 'add', 'src/precos.ts', 'src/frete.ts');
    tg('rerere');
    git(r, 'merge', '--abort');
    git(r, 'reset', '-q', '--hard');
    // uma das resoluções ficou velha: é a que "Podar antigas" apaga
    const cache = join(r, '.git', 'rr-cache');
    const old = new Date(Date.now() - 120 * 86400_000);
    const first = readdirSync(cache).sort()[0];
    for (const f of readdirSync(join(cache, first))) utimesSync(join(cache, first, f), old, old);
    return r;
  });
  await tool('resoluções gravadas');
  await t.until(`document.querySelectorAll('[data-testid="rr-entry"]').length >= 2`, 15000);
  await t.ev(`document.querySelector('[data-testid="rr-entry"][data-state="resolved"] [data-testid="rr-preview-toggle"]').click()`);
  await sleep(600);
  await frame('rerere-gestao', 1);
  await t.ev(`document.querySelector('[data-testid="rr-prune"]').click()`);
  await t.until(`document.querySelector('[role="alertdialog"]')`, 5000);
  await frame('rerere-gestao', 2);
  await t.ev(`[...document.querySelectorAll('[role="alertdialog"] button')].find((b) => /Podar/.test(b.textContent) && !b.hasAttribute('data-cancel')).click()`);
  await t.until(`document.querySelector('[data-testid="rr-done"]')`, 10000);
  await sleep(500);
  await frame('rerere-gestao', 3);
  await t.ev(`document.querySelector('[data-testid="rr-forget-all"]').click()`);
  await t.until(`document.querySelector('[role="alertdialog"]')`, 5000);
  await frame('rerere-gestao', 4);
  await t.key('Escape');
};

// ---------- Commit como fixup (#300): a sugestão, o selo no grafo e "Juntar agora" com a prévia ----------
scenes.fixup = async () => {
  if (process.env.GN_MEDIA_THEME === 'light') await t.ev(`localStorage.setItem('gitnexus.theme', 'light')`);
  const precos = (base, frete, taxa) => `export const base = ${base};\nexport const frete = ${frete};\nexport const taxa = ${taxa};\n\nexport function total(qtd: number): number {\n  return qtd * base + frete + taxa;\n}\n`;
  let repo = '';
  await openDemo('loja', (dir) => {
    const r = mkRepo(DEMO, 'loja', { files: { 'src/precos.ts': precos(10, 5, 1), 'README.md': '# loja\n' } });
    const remote = join(DEMO, 'loja-remoto.git');
    rmSync(remote, { recursive: true, force: true });
    git(DEMO, 'init', '-q', '--bare', '-b', 'main', remote);
    git(r, 'remote', 'add', 'origin', remote);
    git(r, 'push', '-q', '-u', 'origin', 'main');
    git(r, 'checkout', '-qb', 'feat/frete');
    cm(r, 'src/frete.ts', 'export function frete(cep: string): number {\n  return cep.startsWith("0") ? 0 : 12;\n}\n', 'feat: frete por CEP');
    cm(r, 'README.md', '# loja\n\nFrete grátis na capital.\n', 'docs: frete grátis');
    // a correção de agora: o frete de fora da capital estava errado
    writeFileSync(join(r, 'src/frete.ts'), 'export function frete(cep: string): number {\n  return cep.startsWith("0") ? 0 : 15;\n}\n');
    git(r, 'add', '.');
    repo = r;
    void dir;
    return r;
  });
  await t.until(`document.querySelector('[data-testid="fixup-toggle"]')`, 15000);
  await t.ev(`document.querySelector('[data-testid="fixup-toggle"]').click()`);
  await t.until(`document.querySelector('[data-testid="fixup-suggestion"]')`, 15000);
  await sleep(500);
  await frame('fixup', 1);
  await t.ev(`document.querySelector('[data-testid="commit-submit"]').click()`);
  await t.until(`document.querySelector('[data-testid="autosquash-bar"]')`, 15000);
  await sleep(400);
  await frame('fixup', 2);
  await t.ev(`document.querySelector('.core__pane:not([style*="display: none"]) [data-view="graph"]').click()`);
  await t.until(`document.querySelector('[data-testid="gv-fixup"]')`, 15000);
  await sleep(600);
  await frame('fixup', 3);
  await t.ev(`document.querySelector('.core__pane:not([style*="display: none"]) [data-view="repo"]').click()`);
  await t.until(`document.querySelector('[data-testid="autosquash-open"]')`, 15000);
  await t.ev(`document.querySelector('[data-testid="autosquash-open"]').click()`);
  await t.until(`document.querySelector('[data-testid="autosquash-dialog"]')`, 10000);
  await frame('fixup', 4);
  await t.ev(`document.querySelector('[data-testid="autosquash-run"]').click()`);
  await t.until(`!document.querySelector('[data-testid="autosquash-dialog"]')`, 20000);
  await t.ev(`document.querySelector('.core__pane:not([style*="display: none"]) [data-view="graph"]').click()`);
  await t.until(`!document.querySelector('[data-testid="gv-fixup"]')`, 15000);
  await sleep(600);
  await frame('fixup', 5);
  void repo;
};

// ---------- Stash (#301): excluir com resumo, desfazer em Operações, recuperar o apagado pelo terminal e a prévia de conflito ----------
scenes['stash-recuperar'] = async () => {
  if (process.env.GN_MEDIA_THEME === 'light') await t.ev(`localStorage.setItem('gitnexus.theme', 'light')`);
  await openDemo('cadastro', () => {
    const r = mkRepo(DEMO, 'cadastro', { files: { 'src/form.ts': 'export const campos = ["nome", "email"];\n', 'src/valida.ts': 'export const minimo = 3;\n' } });
    const st = (msg, files) => {
      for (const [f, c] of Object.entries(files)) writeFileSync(join(r, f), c);
      git(r, 'stash', 'push', '-q', '-m', msg);
    };
    st('telefone no cadastro', { 'src/form.ts': 'export const campos = ["nome", "email", "telefone"];\n' });
    st('teste rápido', { 'src/valida.ts': 'export const minimo = 1;\n' });
    git(r, 'stash', 'drop', '-q'); // apagado no terminal
    st('validação mais rígida', { 'src/valida.ts': 'export const minimo = 5;\n', 'src/form.ts': 'export const campos = ["nome", "email"]; // revisar\n' });
    writeFileSync(join(r, 'src/form.ts'), 'export const campos = ["nome", "email", "cpf"];\n');
    git(r, 'commit', '-qam', 'feat: CPF no cadastro');
    return r;
  });
  await tool('ferramentas: stash');
  await t.until(`document.querySelectorAll('.st .item').length === 2`, 15000);
  await t.ev(`[...document.querySelectorAll('.st .item')].find((e) => /validação/.test(e.textContent)).click()`);
  await sleep(500);
  await t.ev(`document.querySelector('[data-testid="stash-drop"]').click()`);
  await t.until(`document.querySelector('.dlg__body')`, 5000);
  await frame('stash-recuperar', 1);
  await t.ev(`[...document.querySelectorAll('.dlg__btns button')].find((b) => b.textContent.trim() === 'Excluir').click()`);
  await t.until(`document.querySelectorAll('.st .item').length === 1`, 10000);
  await tool('ferramentas: operações');
  await t.until(`document.querySelector('[data-testid="op-stash-restore"]')`, 10000);
  await sleep(400);
  await frame('stash-recuperar', 2);
  await t.ev(`document.querySelector('[data-testid="op-stash-restore"]').click()`);
  await t.until(`document.querySelector('.dlg__body')`, 5000);
  await t.ev(`[...document.querySelectorAll('.dlg__btns button')].find((b) => b.textContent.trim() === 'Recuperar stash').click()`);
  await sleep(1000);
  await tool('ferramentas: stash');
  await t.until(`document.querySelectorAll('.st .item').length === 2`, 15000);
  await t.ev(`document.querySelector('[data-testid="stash-recover-open"]').click()`);
  await t.until(`document.querySelector('[data-testid="stash-rec-entry"]')`, 20000);
  await sleep(400);
  await frame('stash-recuperar', 3);
  await t.ev(`document.querySelector('[data-testid="stash-rec-go"]').click()`);
  await t.until(`!document.querySelector('[data-testid="stash-recover"]')`, 10000);
  await t.until(`document.querySelectorAll('.st .item').length === 3`, 10000);
  await t.ev(`[...document.querySelectorAll('.st .item')].find((e) => /telefone/.test(e.textContent)).click()`);
  await sleep(500);
  await t.ev(`[...document.querySelectorAll('.st__actions button')].find((b) => /^Aplicar e remover/.test(b.textContent.trim())).click()`);
  await t.until(`document.querySelector('[data-testid="stash-preview"]')`, 10000);
  await t.ev(`(() => { const i = document.querySelector('[data-testid="stash-pv-branch"]'); i.value = 'cadastro-telefone'; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await sleep(300);
  await frame('stash-recuperar', 4);
  await t.key('Escape');
};

// ---------- Stash e Arquivo no estilo novo (#415, parte 2): cartões com idade e aviso de antigo, o detalhe com "escolha o que trazer" e o blame com a idade ----------
// Usa só seletores que o código antigo também tem, para a mesma cena gravar o antes e o depois.
scenes['stash-arquivo'] = async () => {
  if (process.env.GN_MEDIA_THEME === 'light') await t.ev(`localStorage.setItem('gitnexus.theme', 'light')`);
  await openDemo('api-pedidos', () => {
    process.env.GIT_COMMITTER_DATE = process.env.GIT_AUTHOR_DATE = new Date(Date.now() - 60 * 86400_000).toISOString();
    const r = mkRepo(DEMO, 'api-pedidos', { files: { 'src/relatorios/vendas.ts': 'export function vendas(linhas) {\n  return linhas;\n}\n', 'src/api/pedidos.ts': 'export const pedidos = [];\n' } });
    delete process.env.GIT_COMMITTER_DATE;
    delete process.env.GIT_AUTHOR_DATE;
    const st = (msg, files, date) => {
      for (const [f, c] of Object.entries(files)) writeFileSync(join(r, f), c);
      if (date) process.env.GIT_COMMITTER_DATE = process.env.GIT_AUTHOR_DATE = date;
      git(r, 'stash', 'push', '-q', '-m', msg);
      delete process.env.GIT_COMMITTER_DATE;
      delete process.env.GIT_AUTHOR_DATE;
    };
    git(r, 'checkout', '-qb', 'feat/frete');
    st('teste de layout', { 'src/api/pedidos.ts': 'export const pedidos = [{ id: 1 }];\n' }, new Date(Date.now() - 981 * 86400_000).toISOString());
    git(r, 'checkout', '-q', 'main');
    const dated = (days, fn) => {
      process.env.GIT_COMMITTER_DATE = process.env.GIT_AUTHOR_DATE = new Date(Date.now() - days * 86400_000).toISOString();
      fn();
      delete process.env.GIT_COMMITTER_DATE;
      delete process.env.GIT_AUTHOR_DATE;
    };
    dated(6, () => cm(r, 'src/relatorios/vendas.ts', 'export function vendas(linhas) {\n  return linhas.filter((l) => l.ok);\n}\n', 'feat: status em tempo real'));
    dated(0.01, () => cm(r, 'src/relatorios/vendas.ts', 'export function vendas(linhas, regiao) {\n  return linhas.filter((l) => l.ok);\n}\n', 'feat: filtro por região'));
    st('antes do rebase', { 'src/api/pedidos.ts': 'export const pedidos = [];\nexport const total = 0;\n' });
    git(r, 'checkout', '-qb', 'feat/relatorio-vendas');
    st('wip: filtro de região', { 'src/relatorios/vendas.ts': 'export function vendas(linhas, regiao) {\n  return linhas.filter((l) => l.ok && l.regiao === regiao);\n}\n', 'src/api/pedidos.ts': 'export const pedidos = [];\nexport const porRegiao = {};\n' });
    return r;
  });
  await tool('ferramentas: stash');
  await t.until(`document.querySelectorAll('.st .item').length === 3`, 15000);
  await t.ev(`document.querySelector('.st .item').click()`);
  await t.until(`/@@/.test(document.querySelector('.st .diff')?.textContent ?? '') || !document.querySelector('[data-testid="stash-detail"]')`, 10000);
  if (!(await t.ev(`!!document.querySelector('[data-testid="stash-detail"]')`))) {
    // o antigo não mostrava o diff sozinho: clica no primeiro arquivo
    await t.ev(`document.querySelector('.st .files li')?.click()`);
  }
  await sleep(900);
  await frame('stash-arquivo', 1);
  await t.ev(`document.querySelector('.core__pane:not([style*="display: none"]) [role="tab"][data-tool="file"]').click()`);
  await t.until(`document.querySelector('.fp input')`, 10000);
  await t.ev(`(() => { const i = document.querySelector('.fp input'); i.focus(); i.value = 'src/relatorios/vendas.ts'; i.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
  await sleep(300);
  await t.key('Enter');
  await sleep(1200);
  await clickText('.fp button', 'Blame');
  await t.until(`document.querySelectorAll('.fp .brow').length === 3`, 10000);
  await sleep(800);
  await frame('stash-arquivo', 2);
};

// ---------- Pesquisa em vários repositórios (#419): a área "Pesquisa" da barra da esquerda, buscando um nome de função em três repositórios. Antes,
// sem repositório aberto, a área abria a paleta; depois, a tela. Só seletores que o código antigo também tem ----------
scenes['pesquisa'] = async () => {
  if (process.env.GN_MEDIA_THEME === 'light') await t.ev(`localStorage.setItem('gitnexus.theme', 'light')`);
  mkdirSync(DEMO, { recursive: true });
  const files = {
    'api-pedidos': { 'README.md': '# api-pedidos\n', 'src/api/vendas.ts': 'export async function porRegiao(regiao: Regiao) {\n  return cache.get(`porRegiao:${regiao}`);\n}\n', 'src/relatorios/VendasRegiao.vue': '<script setup lang="ts">\nconst linhas = computed(() => porRegiao(regiao.value));\n</script>\n' },
    'loja-web': { 'README.md': '# loja-web\n', 'src/relatorios/util.ts': 'import { porRegiao } from "@pagamentos/api";\n' },
    'gateway-pix': { 'README.md': '# gateway-pix\n', 'src/pix.ts': 'export const pix = 1;\n' },
  };
  for (const [n, f] of Object.entries(files)) {
    rmSync(join(DEMO, n), { recursive: true, force: true });
    await t.ev(`window.gitNexus.addRepositoryPath(${lit(mkRepo(DEMO, n, { files: f }))})`);
  }
  const known = await t.ev(`window.gitNexus.getKnownRepositories()`);
  const id = (n) => known.find((r) => r.name === n)?.id;
  for (const g of (await t.ev('window.gitNexus.getRepoGroups()')).groups) await t.ev(`window.gitNexus.changeRepoGroups({ type: 'delete', id: ${lit(g.id)} })`);
  await t.ev(`window.gitNexus.changeRepoGroups(JSON.parse(${lit(JSON.stringify({ type: 'create', name: 'Checkout', repoIds: [id('api-pedidos'), id('loja-web')] }))}))`);
  await t.ev(`window.gitNexus.changeRepoGroups(JSON.parse(${lit(JSON.stringify({ type: 'create', name: 'Plataforma', repoIds: [id('gateway-pix')] }))}))`);
  await t.ev(`localStorage.removeItem('gitnexus.searchView')`);
  await reload();
  await t.until(`document.querySelectorAll('li.repo').length >= 3`, 20000);
  await t.ev(`document.querySelector('[data-testid="app-error-close"]')?.click()`);
  await sleep(300);
  await t.ev(`document.querySelector('[data-nav="search"]').click()`);
  await sleep(800);
  await t.send('Input.insertText', { text: 'porRegiao' });
  await sleep(3500);
  // um aviso de erro do app traz o caminho do log da máquina: nunca entra na captura
  await t.ev(`document.querySelector('[data-testid="app-error-close"]')?.click()`);
  await frame('pesquisa', 1);
  await t.key('Escape');
  await t.ev(`localStorage.removeItem('gitnexus.searchView')`);
  for (const g of (await t.ev('window.gitNexus.getRepoGroups()')).groups) await t.ev(`window.gitNexus.changeRepoGroups({ type: 'delete', id: ${lit(g.id)} })`);
};

// ---------- Contas e integrações (#420): um GitHub Enterprise vencendo e um GitLab próprio, simulados. O código antigo não tem a seção: o "antes"
// mostra a página como era (sem Contas), e cada passo novo só roda se o seletor existir ----------
scenes['contas'] = async () => {
  if (process.env.GN_MEDIA_THEME === 'light') await t.ev(`localStorage.setItem('gitnexus.theme', 'light')`);
  const day = 86_400_000;
  const fake = (routes) =>
    new Promise((resolve) => {
      const s = createServer((req, res) => {
        const auth = req.headers.authorization ?? req.headers['private-token'];
        const send = (data, status = 200, headers = {}) => {
          res.writeHead(status, { 'Content-Type': 'application/json', ...headers });
          res.end(JSON.stringify(data));
        };
        if (auth !== 'Bearer ghe-demo' && auth !== 'gl-demo') return send({ message: 'Bad credentials' }, 401);
        // as rotas num Map: o endereço do pedido só escolhe entre as respostas cadastradas
        const r = routes.get(req.url ?? '');
        return r ? send(...r) : send({ message: 'Not Found' }, 404);
      });
      s.listen(0, '127.0.0.1', () => resolve({ s, host: `127.0.0.1:${s.address().port}` }));
    });
  const utc = (ms) => new Date(ms).toISOString().replace('T', ' ').replace(/\.\d+Z$/, ' UTC');
  const ghe = await fake(
    new Map([
      ['/api/v3/user', [{ login: 'ana-souza' }, 200, { 'github-authentication-token-expiration': utc(Date.now() + 5.5 * day) }]],
      ['/api/v3/meta', [{ installed_version: '3.12.4' }]],
    ]),
  );
  const gl = await fake(
    new Map([
      ['/api/v4/user', [{ username: 'asouza' }]],
      ['/api/v4/personal_access_tokens/self', [{ expires_at: new Date(Date.now() + 120 * day).toISOString().slice(0, 10) }]],
      ['/api/v4/version', [{ version: '17.2.1-ee' }]],
    ]),
  );
  await reload();
  await t.ev(`document.querySelector('[data-testid="app-error-close"]')?.click()`);
  await t.ev(`document.querySelector('[data-testid="settings-open"]').click()`);
  await t.until(`document.querySelector('[data-section="general"]')`, 8000);
  // a seção nova existe? (o harness é o mesmo nas duas gravações; quem muda é a tela)
  const hasAccounts = await t.ev(`!!document.querySelector('[data-section="accounts"]')`);
  if (hasAccounts) {
    await t.ev(`window.gitNexus.hostingConnect({ server: ${lit(`http://${ghe.host}`)}, kind: 'github', token: 'ghe-demo' })`);
    await t.ev(`window.gitNexus.hostingConnect({ server: ${lit(`http://${gl.host}`)}, kind: 'gitlab', token: 'gl-demo' })`);
  }
  await t.ev(`(() => { const b = document.querySelector('[data-section="accounts"]') ?? document.querySelector('[data-section="git"]'); b.focus(); b.click(); })()`);
  await sleep(800);
  await t.ev(`document.querySelector('[data-testid="app-error-close"]')?.click()`);
  await frame('contas', 1);
  if (hasAccounts) {
    await t.ev(`document.querySelector('[data-testid="acc-connect"]').click()`);
    await t.until(`document.querySelector('[data-testid="acc-dialog"]')`, 5000);
    await t.ev(`[...document.querySelectorAll('[data-testid="acc-kind"] .gn-seg__opt')].find((b) => b.textContent.trim() === 'GitLab').click()`);
    await sleep(300);
  }
  await frame('contas', 2);
  if (hasAccounts) {
    await t.key('Escape');
    await sleep(300);
    const more = `[data-testid="acc-row"][data-host="${ghe.host}"] [data-testid="acc-more"]`;
    await t.ev(`document.querySelector(${lit(more)}).click()`);
    await sleep(400);
  }
  await frame('contas', 3);
  await t.key('Escape');
  if (hasAccounts) for (const h of [ghe.host, gl.host]) await t.ev(`window.gitNexus.hostingDisconnect(${lit(h)})`);
  await t.key('Escape');
  await sleep(300);
  ghe.s.close();
  gl.s.close();
};

// ---------- Estados vazios (#421, parte 1): Favoritos, Stash e Tags vazios. Os seletores existem no código antigo (o texto solto) e no novo ----------
scenes['vazios'] = async () => {
  if (process.env.GN_MEDIA_THEME === 'light') await t.ev(`localStorage.setItem('gitnexus.theme', 'light')`);
  await openDemo('vitrine', mk('vitrine', { 'README.md': '# vitrine\n' }));
  await t.ev(`document.querySelector('[data-testid="app-error-close"]')?.click()`);
  await t.key('1', 2);
  await t.until(`document.querySelector('[data-testid="home-side"]')`, 8000);
  await t.ev(`document.querySelector('[data-testid="home-side"] [data-view="favorites"]').click()`);
  await sleep(800);
  await t.ev(`document.querySelector('[data-testid="app-error-close"]')?.click()`);
  await frame('vazios', 1);
  await t.ev(`document.querySelector('[data-testid="home-side"] [data-view="all"]').click()`);
  await sleep(300);
  await t.ev(`[...document.querySelectorAll('li.repo')].find((x) => x.querySelector('strong')?.textContent.trim() === 'vitrine').querySelector('.repo__btns button').click()`);
  await t.until(`document.querySelector('.rv__btns')`, 20000);
  await t.ev(`[...document.querySelectorAll('[data-testid="repo-view-tab"]')].find((b) => /Ferramentas|Tools/.test(b.textContent))?.click()`);
  await t.until(`document.querySelector('[data-testid="tools-nav"]')`, 15000);
  await t.ev(`document.querySelector('[data-testid="tools-nav"] [data-tool="stash"]').click()`);
  await sleep(1200);
  await frame('vazios', 2);
  await t.ev(`document.querySelector('[data-testid="tools-nav"] [data-tool="tags"]').click()`);
  await sleep(1200);
  // a seção Tags abre o formulário sozinha quando não há tag: fecha, para o estado vazio aparecer inteiro
  await t.ev(`document.querySelector('[data-testid="tag-form"] button[type="button"]')?.click()`);
  await sleep(400);
  await frame('vazios', 3);
};

// ---------- Os nomes na tela (#423): as áreas Alterações e Histórico, Fetch e Pull no botão de sincronizar ----------
scenes['termos'] = async () => {
  if (process.env.GN_MEDIA_THEME === 'light') await t.ev(`localStorage.setItem('gitnexus.theme', 'light')`);
  await t.ev(`localStorage.setItem('gitnexus.autoFetch', '0')`);
  await openDemo('vitrine', (dir) => {
    const r = mkRepo(DEMO, 'vitrine', { files: { 'README.md': '# vitrine\n', 'src/app.ts': 'export const versao = 1;\n' } });
    const remote = join(DEMO, 'vitrine-remoto.git');
    rmSync(remote, { recursive: true, force: true });
    git(DEMO, 'init', '-q', '--bare', '-b', 'main', remote);
    git(r, 'remote', 'add', 'origin', remote);
    git(r, 'push', '-q', '-u', 'origin', 'main');
    // um commit novo no remoto, por outro clone: a branch fica atrás (↓1) depois do fetch
    const other = join(DEMO, 'vitrine-outro');
    rmSync(other, { recursive: true, force: true });
    git(DEMO, 'clone', '-q', remote, other);
    git(other, 'config', 'user.name', 'Ana Souza');
    git(other, 'config', 'user.email', 'ana@exemplo.com');
    writeFileSync(join(other, 'README.md'), '# vitrine\n\nNovidade.\n');
    git(other, 'commit', '-qam', 'docs: novidade no README');
    git(other, 'push', '-q');
    git(r, 'fetch', '-q');
    writeFileSync(join(r, 'src/app.ts'), 'export const versao = 2;\n');
    return r;
  });
  await t.ev(`document.querySelector('[data-testid="app-error-close"]')?.click()`);
  await t.until(`/↓1/.test(document.querySelector('[data-testid="sync-main"]')?.textContent ?? '')`, 15000);
  await sleep(500);
  await frame('termos', 1);
  await t.ev(`document.querySelector('[data-testid="sync-details"]').click()`);
  await t.until(`document.querySelector('[data-testid="sync-panel"]')`, 8000);
  await sleep(800);
  await frame('termos', 2);
  await t.key('Escape');
  await sleep(300);
  await t.ev(`document.querySelectorAll('[data-testid="repo-view-tab"]')[1]?.click()`);
  await t.until(`document.querySelector('[data-testid="gv-row"]')`, 15000);
  await sleep(800);
  await frame('termos', 3);
};

// ---------- Contraste e teclado (#424): contagem do item escolhido na lateral do Início e da Caixa de PRs, o Log do Git e o foco na pesquisa ----------
scenes['acessibilidade'] = async () => {
  if (process.env.GN_MEDIA_THEME === 'light') await t.ev(`localStorage.setItem('gitnexus.theme', 'light')`);
  await t.ev(`localStorage.setItem('gitnexus.showGitLog', '1')`);
  await openDemo('vitrine', mk('vitrine', { 'README.md': '# vitrine\n', 'src/app.ts': 'export const versao = 1;\n' }));
  writeFileSync(join(DEMO, 'vitrine', 'src/app.ts'), 'export const versao = 2;\n');
  await t.ev(`document.querySelector('[data-testid="app-error-close"]')?.click()`);
  await t.ev(`document.querySelector('[data-testid="app-nav"] [data-nav="repos"]').click()`);
  await t.until(`document.querySelector('li.repo')`, 15000);
  await sleep(800);
  await frame('acessibilidade', 1);
  await t.ev(`document.querySelector('[data-testid="app-nav"] [data-nav="prs"]').click()`);
  await sleep(1200);
  await frame('acessibilidade', 2);
  await t.ev(`document.querySelector('[data-testid="app-nav"] [data-nav="repos"]').click()`);
  await t.until(`document.querySelector('li.repo .repo__btns button')`, 15000);
  await t.ev(`document.querySelector('li.repo .repo__btns button').click()`);
  await t.until(`document.querySelector('[data-testid="log-bg"]')`, 20000);
  await sleep(800);
  await frame('acessibilidade', 3);
  await t.ev(`document.querySelector('[data-testid="settings-open"]').click()`);
  await t.until(`document.querySelector('[data-testid="settings-search"]')`, 8000);
  await t.ev(`document.activeElement?.blur?.()`);
  for (let i = 0; i < 40 && !(await t.ev(`document.activeElement?.dataset.testid === 'settings-search'`)); i++) await t.key('Tab');
  await t.ev(`document.querySelectorAll('*').forEach((e) => { if (e.scrollTop) e.scrollTop = 0; })`);
  await sleep(500);
  await frame('acessibilidade', 4);
  await t.ev(`localStorage.setItem('gitnexus.showGitLog', '0')`);
};

// ---------- Janela estreita (USO.md "Janela estreita"): Alterações e Histórico em 1500, 1100 e 800 px ----------
scenes['larguras'] = async () => {
  if (process.env.GN_MEDIA_THEME === 'light') await t.ev(`localStorage.setItem('gitnexus.theme', 'light')`);
  const repo = await openDemo('loja', (dir) => {
    const r = mk('loja', { 'README.md': '# loja\n', 'src/carrinho.ts': 'export const total = 0;\n', 'src/frete.ts': 'export const frete = 10;\n' })(dir);
    for (const m of ['feat: carrinho de compras', 'fix: total com desconto', 'docs: como instalar', 'feat: frete por região', 'test: cobre o carrinho']) git(r, 'commit', '-q', '--allow-empty', '-m', m);
    writeFileSync(join(r, 'src/carrinho.ts'), 'export const total = 0;\nexport const desconto = 0.1;\n');
    writeFileSync(join(r, 'src/frete.ts'), 'export const frete = 12;\n');
    return r;
  });
  void repo;
  await t.ev(`document.querySelector('[data-testid="app-error-close"]')?.click()`);
  let n = 0;
  for (const tab of [0, 1]) {
    await t.ev(`document.querySelectorAll('[data-testid="repo-view-tab"]')[${tab}]?.click()`);
    await sleep(900);
    for (const width of [1500, 1100, 800]) {
      await t.send('Emulation.setDeviceMetricsOverride', { width, height: 760, deviceScaleFactor: 1, mobile: false });
      await sleep(900);
      await frame('larguras', ++n);
    }
    await setWindow();
  }
};

// ---------- Primeiro uso em etapas (#422): a janela da primeira abertura. Antes era só a escolha de idioma (locale-welcome) ----------
scenes['primeiro-uso'] = async () => {
  const light = process.env.GN_MEDIA_THEME === 'light';
  await t.ev(`localStorage.setItem('gitnexus.testNoSeed', '1'); localStorage.removeItem('gitnexus.locale'); localStorage.removeItem('gitnexus.localeAsked'); ${light ? "localStorage.setItem('gitnexus.theme', 'light')" : "localStorage.removeItem('gitnexus.theme')"}`);
  await reload();
  await t.until(`document.querySelector('[data-testid="first-run"], [data-testid="locale-welcome"]')`, 15000);
  await t.ev(`document.querySelector('[data-testid="first-run-locale"][value="pt-BR"], [data-testid="locale-welcome"] input[value="pt-BR"]')?.click()`);
  await sleep(600);
  await frame('primeiro-uso', 1);
  if (await t.ev(`!!document.querySelector('[data-testid="first-run"]')`)) {
    // até a última etapa (3 antes da #422 parte 2, 5 depois), "Usar sozinho" na do time
    for (let i = 2; i <= 5; i++) {
      await t.ev(`document.querySelector('[data-testid="first-run-solo"]')?.click()`);
      await sleep(200);
      const before = await t.ev(`document.querySelector('[data-testid="first-run"]').dataset.step`);
      await t.ev(`document.querySelector('[data-testid="first-run-next"]').click()`);
      await sleep(600);
      if (!(await t.ev(`!!document.querySelector('[data-testid="first-run"]')`)) || before === (await t.ev(`document.querySelector('[data-testid="first-run"]').dataset.step`))) break;
      await frame('primeiro-uso', i);
    }
    await t.ev(`document.querySelector('[data-testid="first-run-close"]')?.click()`);
  } else await t.ev(`document.querySelector('[data-testid="locale-welcome-continue"]')?.click()`);
  await t.ev(`localStorage.removeItem('gitnexus.testNoSeed'); localStorage.setItem('gitnexus.localeAsked', '1')`);
};

// ---------- Confirmação de ação que apaga (#421, parte 4): apagar uma tag que está no remoto e descartar um arquivo. Os seletores existem no
// código antigo e no novo ----------
scenes['confirmacao'] = async () => {
  if (process.env.GN_MEDIA_THEME === 'light') await t.ev(`localStorage.setItem('gitnexus.theme', 'light')`);
  await t.ev(`localStorage.setItem('gitnexus.toolsSection', 'tags'); localStorage.removeItem('gitnexus.confirmOff')`);
  const repo = await openDemo('vitrine', () => {
    const r = mkRepo(DEMO, 'vitrine', { files: { 'README.md': '# vitrine\n', 'src/app.ts': 'export const versao = 1;\n' } });
    const remote = join(DEMO, 'vitrine-remoto.git');
    rmSync(remote, { recursive: true, force: true });
    git(DEMO, 'init', '-q', '--bare', '-b', 'main', remote);
    git(r, 'remote', 'add', 'origin', remote);
    git(r, 'push', '-q', '-u', 'origin', 'main');
    git(r, 'tag', 'v1.0.0');
    git(r, 'push', '-q', 'origin', 'v1.0.0');
    return r;
  });
  await t.ev(`document.querySelector('[data-testid="app-error-close"]')?.click()`);
  await t.ev(`[...document.querySelectorAll('[data-testid="repo-view-tab"]')].find((b) => /Ferramentas|Tools/.test(b.textContent))?.click()`);
  await t.until(`document.querySelector('[data-tag="v1.0.0"] [data-testid="tag-delete-remote"]')`, 15000);
  await t.ev(`document.querySelector('[data-tag="v1.0.0"] [data-testid="tag-delete"]').click()`);
  await t.until(`document.querySelector('[role="alertdialog"]')`, 5000);
  await sleep(500);
  await frame('confirmacao', 1);
  await t.key('Escape');
  await sleep(300);
  await t.ev(`[...document.querySelectorAll('[data-testid="repo-view-tab"]')].find((b) => /Alterações/.test(b.textContent))?.click()`);
  writeFileSync(join(repo, 'src/app.ts'), 'export const versao = 2;\n');
  await t.ev(`window.dispatchEvent(new Event('focus'))`);
  await t.until(`document.querySelector('.file[data-path="src/app.ts"]')`, 15000);
  await t.ev(`document.querySelector('.file[data-path="src/app.ts"]').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 200, clientY: 250 }))`);
  await sleep(400);
  await t.ev(`[...document.querySelectorAll('[role="menuitem"]')].find((e) => /Descartar|Discard/.test(e.textContent)).click()`);
  await t.until(`document.querySelector('[role="alertdialog"]')`, 5000);
  await sleep(500);
  await frame('confirmacao', 2);
  await t.key('Escape');
};

// ---------- Avisos que somem sozinhos (#421, parte 3): dois avisos empilhados, o Desfazer de um descarte e "Caminho copiado". Os seletores existem
// no código antigo e no novo (o aviso antigo ficava no alto da tela do repositório) ----------
scenes['avisos'] = async () => {
  if (process.env.GN_MEDIA_THEME === 'light') await t.ev(`localStorage.setItem('gitnexus.theme', 'light')`);
  const repo = await openDemo('vitrine', mk('vitrine', { 'README.md': '# vitrine\n', 'src/app.ts': 'export const versao = 1;\n' }));
  await t.ev(`document.querySelector('[data-testid="app-error-close"]')?.click()`);
  await t.ev(`document.querySelector('[data-testid="open-terminal"]').click()`);
  await sleep(500);
  await t.ev(`document.querySelector('[data-testid="open-editor"]').click()`);
  await sleep(900);
  await frame('avisos', 1);
  await t.ev(`document.querySelectorAll('[data-testid="toast-close"], .rv__notice button').forEach((b) => b.click())`);
  writeFileSync(join(repo, 'src/app.ts'), 'export const versao = 2;\n');
  await t.ev(`window.dispatchEvent(new Event('focus'))`);
  await t.until(`document.querySelector('.file[data-path="src/app.ts"]')`, 15000);
  await t.ev(`document.querySelector('.file[data-path="src/app.ts"]').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 200, clientY: 250 }))`);
  await sleep(400);
  await t.ev(`[...document.querySelectorAll('[role="menuitem"]')].find((e) => /Descartar|Discard/.test(e.textContent)).click()`);
  await t.until(`document.querySelector('[role="alertdialog"]')`, 5000);
  await t.ev(`[...document.querySelectorAll('.dlg__btns button')].pop().click()`);
  await sleep(1200);
  await frame('avisos', 2);
  await t.ev(`document.querySelectorAll('[data-testid="toast-close"], .rv__notice button:last-child').forEach((b) => b.click())`);
  await sleep(300);
  await t.ev(`document.querySelector('[data-testid="repo-path"]').click()`);
  await sleep(500);
  await frame('avisos', 3);
};

// ---------- Estados de erro (#421, parte 2): o Stash sem conseguir ler, a atualização das Operações que falhou com a lista na tela e o erro de uma
// ação (tag com nome inválido). A falha é simulada trocando o método do window.gitNexus; os seletores existem no código antigo e no novo ----------
scenes['erros'] = async () => {
  if (process.env.GN_MEDIA_THEME === 'light') await t.ev(`localStorage.setItem('gitnexus.theme', 'light')`);
  await openDemo('vitrine', mk('vitrine', { 'README.md': '# vitrine\n' }));
  await t.ev(`document.querySelector('[data-testid="app-error-close"]')?.click()`);
  const FAIL = 'fatal: não foi possível ler o repositório (arquivo de índice corrompido)';
  await t.ev(`window.__o = { s: window.gitNexus.listStashes, o: window.gitNexus.getOperations }; window.gitNexus.listStashes = async () => { throw new Error(${lit(FAIL)}); }`);
  await t.ev(`[...document.querySelectorAll('[data-testid="repo-view-tab"]')].find((b) => /Ferramentas|Tools/.test(b.textContent))?.click()`);
  await t.until(`document.querySelector('[data-testid="tools-nav"]')`, 15000);
  await t.ev(`document.querySelector('[data-testid="tools-nav"] [data-tool="stash"]').click()`);
  await sleep(1200);
  await t.ev(`document.querySelector('[data-testid="load-error-details"]')?.click()`);
  await sleep(300);
  await frame('erros', 1);
  await t.ev(`window.gitNexus.listStashes = window.__o.s`);
  await t.ev(`document.querySelector('[data-testid="tools-nav"] [data-tool="ops"]').click()`);
  await sleep(1200);
  await t.ev(`window.gitNexus.getOperations = async () => { throw new Error(${lit(FAIL)}); }`);
  await t.ev(`document.querySelector('.ops__head button').click()`);
  await sleep(1000);
  await frame('erros', 2);
  await t.ev(`window.gitNexus.getOperations = window.__o.o`);
  await t.ev(`document.querySelector('[data-testid="tools-nav"] [data-tool="tags"]').click()`);
  await sleep(1200);
  await t.ev(`(() => { const i = document.querySelector('[data-testid="tag-name"]'); i.value = 'versão 1'; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await t.ev(`document.querySelector('[data-testid="tag-create"]').click()`);
  await sleep(1200);
  await frame('erros', 3);
};

// ---------- Rede da empresa (#420, parte 3): proxy, certificados e limite de pedidos. No código antigo a seção não existe: o "antes" é o menu sem ela ----------
scenes['rede'] = async () => {
  if (process.env.GN_MEDIA_THEME === 'light') await t.ev(`localStorage.setItem('gitnexus.theme', 'light')`);
  const DEFAULT = { proxy: 'system', proxyUrl: '', bypass: '', systemCerts: false };
  await reload();
  await t.ev(`document.querySelector('[data-testid="app-error-close"]')?.click()`);
  await t.ev(`document.querySelector('[data-testid="settings-open"]').click()`);
  await t.until(`document.querySelector('[data-section="general"]')`, 8000);
  const hasNetwork = await t.ev(`!!document.querySelector('[data-section="network"]')`);
  await t.ev(`(() => { const b = document.querySelector('[data-section="network"]') ?? document.querySelector('[data-section="accounts"]') ?? document.querySelector('[data-section="git"]'); b.focus(); b.click(); })()`);
  await sleep(800);
  await t.ev(`document.querySelector('[data-testid="app-error-close"]')?.click()`);
  await frame('rede', 1);
  if (hasNetwork) {
    // o proxy manual de exemplo (não existe): só vale durante a cena, e volta ao padrão no fim
    await t.ev(`window.gitNexus.setNetworkSettings(JSON.parse(${lit(JSON.stringify({ proxy: 'manual', proxyUrl: 'proxy.empresa.com.br:8080', bypass: 'localhost, *.empresa.com.br', systemCerts: true }))}))`);
    await t.ev(`document.querySelector('[data-section="general"]').click()`);
    await sleep(300);
    await t.ev(`document.querySelector('[data-section="network"]').click()`);
    await sleep(800);
  }
  await frame('rede', 2);
  if (hasNetwork) {
    await t.ev(`(() => { const i = document.querySelector('[data-testid="settings-search"]'); i.value = 'certificado'; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    await sleep(500);
  }
  await frame('rede', 3);
  if (hasNetwork) {
    await t.ev(`window.gitNexus.setNetworkSettings(JSON.parse(${lit(JSON.stringify(DEFAULT))}))`);
    await t.ev(`(() => { const i = document.querySelector('[data-testid="settings-search"]'); i.value = ''; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  }
  await t.key('Escape');
  await sleep(300);
};

// ---------- Configurações em página (#420): Geral, Aparência, Git e a busca "assinar". Só seletores que o código antigo (o diálogo) também tem ----------
scenes['configuracoes'] = async () => {
  if (process.env.GN_MEDIA_THEME === 'light') await t.ev(`localStorage.setItem('gitnexus.theme', 'light')`);
  await openDemo('loja', mk('loja', { 'README.md': '# loja\n', 'a.txt': 'um\n' }));
  await t.ev(`document.querySelector('[data-testid="app-error-close"]')?.click()`);
  const go = async (s) => {
    await t.ev(`(() => { const b = document.querySelector('[data-section="${s}"]'); b.focus(); b.click(); })()`); // como um clique de verdade, o foco vai junto
    await sleep(500);
  };
  await t.ev(`document.querySelector('[data-testid="settings-open"]').click()`);
  await t.until(`document.querySelector('[data-section="general"]')`, 8000);
  await sleep(500);
  // um aviso de erro do app traz o caminho do log da máquina: nunca entra na captura
  await t.ev(`document.querySelector('[data-testid="app-error-close"]')?.click()`);
  await frame('configuracoes', 1);
  await go('appearance');
  await frame('configuracoes', 2);
  await go('git');
  await frame('configuracoes', 3);
  await t.ev(`document.querySelector('[data-testid="settings-search"]').focus()`);
  await t.send('Input.insertText', { text: 'assinar' });
  await sleep(500);
  await frame('configuracoes', 4);
  await t.key('Escape');
  await t.key('Escape');
  await sleep(300);
};

// ---------- Paleta de comandos (#419), cena `paleta-grupos` (a `paleta` é a do README): Ctrl+K sem busca e com "api" (os repositórios de um grupo). Só seletores que o código antigo também tem ----------
scenes['paleta-grupos'] = async () => {
  if (process.env.GN_MEDIA_THEME === 'light') await t.ev(`localStorage.setItem('gitnexus.theme', 'light')`);
  mkdirSync(DEMO, { recursive: true });
  const names = ['api-pagamentos', 'api-pedidos', 'loja-web'];
  for (const n of names) {
    rmSync(join(DEMO, n), { recursive: true, force: true });
    await t.ev(`window.gitNexus.addRepositoryPath(${lit(mkRepo(DEMO, n, { files: { 'README.md': `# ${n}\n` } }))})`);
  }
  const known = await t.ev(`window.gitNexus.getKnownRepositories()`);
  const ids = names.map((n) => known.find((r) => r.name === n)?.id).filter(Boolean);
  for (const g of (await t.ev('window.gitNexus.getRepoGroups()')).groups) await t.ev(`window.gitNexus.changeRepoGroups({ type: 'delete', id: ${lit(g.id)} })`);
  await t.ev(`window.gitNexus.changeRepoGroups(JSON.parse(${lit(JSON.stringify({ type: 'create', name: 'Checkout', repoIds: ids.slice(0, 2) }))}))`);
  await t.ev(`window.gitNexus.changeRepoGroups(JSON.parse(${lit(JSON.stringify({ type: 'create', name: 'Plataforma', repoIds: ids.slice(2) }))}))`);
  await t.ev(`localStorage.removeItem('gitnexus.recentCommands')`);
  await reload();
  await t.until(`document.querySelectorAll('li.repo').length >= 3`, 20000);
  // um aviso de erro do app traz o caminho do log da máquina: nunca entra na captura
  await t.ev(`document.querySelector('[data-testid="app-error-close"]')?.click()`);
  await sleep(300);
  await t.key('k', 2);
  await t.until(`document.querySelector('.cp__input')`, 5000);
  await frame('paleta-grupos', 1);
  await t.send('Input.insertText', { text: 'api' });
  await t.key('ArrowDown');
  await frame('paleta-grupos', 2);
  await t.key('Escape');
  for (const g of (await t.ev('window.gitNexus.getRepoGroups()')).groups) await t.ev(`window.gitNexus.changeRepoGroups({ type: 'delete', id: ${lit(g.id)} })`);
};

// ---------- Central de avisos (#418), com uma central guardada (o formato que o app grava). A barra da esquerda abre "Avisos": antes, o menu
// dos não vistos; depois, a central com as preferências ao lado. Só seletores que o código antigo também tem ----------
scenes['central-avisos'] = async () => {
  if (process.env.GN_MEDIA_THEME === 'light') await t.ev(`localStorage.setItem('gitnexus.theme', 'light')`);
  mkdirSync(DEMO, { recursive: true });
  const names = ['api-pagamentos-av', 'api-pedidos-av', 'loja-web-av'];
  for (const n of names) {
    rmSync(join(DEMO, n), { recursive: true, force: true });
    await t.ev(`window.gitNexus.addRepositoryPath(${lit(mkRepo(DEMO, n, { files: { 'README.md': `# ${n}\n` } }))})`);
  }
  const known = await t.ev(`window.gitNexus.getKnownRepositories()`);
  const id = (n) => known.find((r) => r.name === n)?.id;
  const now = Date.now();
  const yesterday = (h, m) => { const x = new Date(now - 86_400_000); x.setHours(h, m, 0, 0); return x.getTime(); };
  const e = (kind, repo, key, at, seen, extra = {}) => ({ kind, repoId: id(repo), repoName: repo.replace(/-av$/, ''), branch: 'main', provider: 'github', key, at, seen, ...extra });
  const log = [
    e('ciFailed', 'api-pagamentos-av', 'm1', now - 12 * 60_000, false, { pr: 39 }),
    e('approved', 'api-pedidos-av', 'm2', now - 25 * 60_000, false, { pr: 42, branch: 'feat/relatorio-vendas' }),
    e('comment', 'api-pagamentos-av', 'm3', now - 62 * 60_000, true, { pr: 118, branch: 'feat/score-v2' }),
    e('merged', 'api-pedidos-av', 'm4', yesterday(17, 40), true, { pr: 40, branch: 'feat/novo-extrato' }),
    e('ciPassed', 'loja-web-av', 'm5', yesterday(11, 5), true, { afterFailure: true, branch: 'feat/frete' }),
  ];
  await t.ev(`localStorage.setItem('gitnexus.ciAlerts', JSON.stringify({ enabled: true, kinds: { comment: false } })); localStorage.setItem('gitnexus.ciAlertsLog', ${lit(JSON.stringify(log))})`);
  await reload();
  await t.until(`document.querySelector('[data-nav="alerts"]')`, 20000);
  await t.ev(`document.querySelector('[data-nav="alerts"]').click()`);
  await t.until(`document.querySelector('.ctx') || document.querySelector('[data-testid="alc-item"]')`, 10000);
  await sleep(600);
  // um aviso de erro do app traz o caminho do log da máquina: nunca entra na captura
  await t.ev(`document.querySelector('[data-testid="app-error-close"]')?.click()`);
  await sleep(300);
  await frame('central-avisos', 1);
  await t.ev(`localStorage.removeItem('gitnexus.ciAlertsLog'); localStorage.removeItem('gitnexus.ciAlerts')`);
};

// ---------- Caixa de pull requests (#417), contra um GitHub e um GitLab simulados. A barra da esquerda abre "Pull requests": antes, os PRs do
// repositório aberto; depois, a caixa com os de todos os repositórios. Só seletores que o código antigo também tem ----------
scenes['caixa-prs'] = async () => {
  if (process.env.GN_MEDIA_THEME === 'light') await t.ev(`localStorage.setItem('gitnexus.theme', 'light')`);
  let gh = '';
  let gl = '';
  const ago = (min) => new Date(Date.now() - min * 60_000).toISOString();
  const pull = (proj, number, title, author, c, min, over = {}) => ({
    number, title, user: { login: author }, state: 'open', draft: false, head: { ref: `b${number}`, sha: c.repeat(40) }, base: { ref: 'main' },
    html_url: `http://${gh}/pagamentos-org/${proj}/pull/${number}`, created_at: ago(min + 600), updated_at: ago(min), mergeable: true, mergeable_state: 'clean', requested_reviewers: [], ...over,
  });
  const pulls = {
    'api-pagamentos': [
      pull('api-pagamentos', 41, 'fix: timeout do gateway', 'bruno-lima', 'b', 30, { requested_reviewers: [{ login: 'ana-souza' }] }),
      pull('api-pagamentos', 39, 'feat(checkout): Pix com QR', 'ana-souza', 'c', 1500),
    ],
    'api-pedidos': [pull('api-pedidos', 42, 'feat(relatorios): filtro por região', 'ana-souza', 'a', 5)],
    'antifraude-regras': [pull('antifraude-regras', 118, 'feat: score v2 com novo peso', 'davi-rocha', 'd', 120, { requested_reviewers: [{ login: 'ana-souza' }] })],
    'infra-terraform': [pull('infra-terraform', 12, 'chore: novo bucket de logs', 'davi-rocha', 'e', 4300, { draft: true })],
  };
  const reviews = { 39: [{ user: { login: 'bruno-lima' }, state: 'CHANGES_REQUESTED' }], 42: [{ user: { login: 'carla-dias' }, state: 'APPROVED' }] };
  const ci = { a: 'success', b: null, c: 'failure', d: 'success', e: 'none' };
  const send = (res, d, s = 200) => {
    res.writeHead(s, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(d));
  };
  const ghSrv = createServer((req, res) => {
    const u = req.url;
    if (req.headers.authorization !== 'Bearer tok-demo') return send(res, { message: 'Bad credentials' }, 401);
    if (u === '/api/v3/user') return send(res, { login: 'ana-souza' });
    const m = /^\/api\/v3\/repos\/pagamentos-org\/([\w-]+)\/(.*)$/.exec(u);
    if (!m) return send(res, { message: 'Not Found' }, 404);
    const list = pulls[m[1]] ?? [];
    if (/^pulls\?/.test(m[2])) return send(res, /state=closed|head=/.test(m[2]) ? [] : list);
    const pr = /^pulls\/(\d+)(\/reviews)?/.exec(m[2]);
    if (pr) return pr[2] ? send(res, reviews[pr[1]] ?? []) : send(res, list.find((p) => String(p.number) === pr[1]) ?? {});
    const cr = /^commits\/(\w)\w*\/check-runs/.exec(m[2]);
    if (cr) return send(res, { check_runs: ci[cr[1]] === 'none' ? [] : [{ name: 'build', status: ci[cr[1]] ? 'completed' : 'in_progress', conclusion: ci[cr[1]], html_url: `http://${gh}/run` }] });
    if (/\/status$/.test(m[2])) return send(res, { statuses: [] });
    if (u === '/api/graphql') return send(res, { data: { repository: { pullRequest: { reviewThreads: { nodes: [] } } } } });
    return send(res, { message: 'Not Found' }, 404);
  });
  const glSrv = createServer((req, res) => {
    const u = req.url;
    if (req.headers['private-token'] !== 'tok-demo') return send(res, { message: '401 Unauthorized' }, 401);
    const p = '/api/v4/projects/loja%2Floja-web';
    const mr = { iid: 77, title: 'feat: frete grátis acima de R$ 199', author: { username: 'carla-dias' }, state: 'opened', draft: false, source_branch: 'feat/frete', target_branch: 'main', sha: 'f'.repeat(40), reviewers: [{ username: 'bruno-lima' }, { username: 'davi-rocha' }], web_url: `http://${gl}/loja/loja-web/-/merge_requests/77`, created_at: ago(2000), updated_at: ago(1400) };
    if (u === '/api/v4/user') return send(res, { username: 'ana-souza' });
    if (u.startsWith(`${p}/merge_requests?`)) return send(res, /state=(merged|closed)/.test(u) ? [] : [mr]);
    if (u === `${p}/merge_requests/77`) return send(res, { ...mr, has_conflicts: false, detailed_merge_status: 'mergeable', head_pipeline: { id: 5, status: 'success' } });
    if (u === `${p}/merge_requests/77/approvals`) return send(res, { approved_by: [{ user: { username: 'bruno-lima' } }] });
    if (u === `${p}/merge_requests/77/reviewers`) return send(res, [{ user: { username: 'bruno-lima' }, state: 'reviewed' }, { user: { username: 'davi-rocha' }, state: 'unreviewed' }]);
    if (u.startsWith(`${p}/pipelines`)) return send(res, [{ id: 5, status: 'success' }]);
    return send(res, { message: '404 Not Found' }, 404);
  });
  await new Promise((r) => ghSrv.listen(0, '127.0.0.1', r));
  await new Promise((r) => glSrv.listen(0, '127.0.0.1', r));
  gh = `127.0.0.1:${ghSrv.address().port}`;
  gl = `127.0.0.1:${glSrv.address().port}`;
  try {
    const mkp = (name, remote) => {
      const dir = join(DEMO, name);
      rmSync(dir, { recursive: true, force: true });
      const r = mkRepo(DEMO, name, { files: { 'README.md': `# ${name}\n` } });
      git(r, 'remote', 'add', 'origin', remote);
      git(r, 'update-ref', 'refs/remotes/origin/main', 'HEAD');
      return r;
    };
    mkdirSync(DEMO, { recursive: true });
    const others = [mkp('pagamentos-cx', `http://${gh}/pagamentos-org/api-pagamentos.git`), mkp('antifraude-cx', `http://${gh}/pagamentos-org/antifraude-regras.git`), mkp('infra-cx', `http://${gh}/pagamentos-org/infra-terraform.git`), mkp('loja-web-cx', `http://${gl}/loja/loja-web.git`)];
    for (const r of others) await t.ev(`window.gitNexus.addRepositoryPath(${lit(r)})`);
    const repo = await openDemo('api-pedidos-cx', () => mkp('api-pedidos-cx', `http://${gh}/pagamentos-org/api-pedidos.git`));
    await t.ev(`window.gitNexus.hostingSaveToken(${lit(repo)}, 'tok-demo', 'github')`);
    await t.ev(`window.gitNexus.hostingSaveToken(${lit(others[3])}, 'tok-demo', 'gitlab')`);
    const pane = '.core__pane:not([style*="display: none"]) ';
    await t.ev(`document.querySelector('[data-nav="prs"]').click()`);
    await sleep(800);
    // antes: a ferramenta de PRs do repositório aberto (pode ter aberto antes do token: Recarregar); depois: a caixa
    await t.ev(`document.querySelector(${lit(pane + '[data-testid="hp-refresh"]')})?.click() ?? document.querySelector(${lit(pane + '[data-testid="prx-refresh"]')})?.click()`);
    await t.until(`document.querySelectorAll(${lit(pane + '[data-testid="prx-row"]')}).length === 6 || document.querySelectorAll(${lit(pane + '[data-testid="hp-item"]')}).length === 1`, 30000);
    await sleep(2500); // o CI e as revisões chegam em segundo plano
    // um aviso de erro do app traz o caminho do log da máquina: nunca entra na captura
    await t.ev(`document.querySelector('[data-testid="app-error-close"]')?.click()`);
    await sleep(300);
    await frame('caixa-prs', 1);
  } finally {
    ghSrv.close();
    glSrv.close();
  }
};

// ---------- PRs e CI no estilo novo (#416, parte 2), contra um GitHub simulado. Só seletores que o código antigo também tem: grava o antes e o depois ----------
scenes['prs-estilo'] = async () => {
  if (process.env.GN_MEDIA_THEME === 'light') await t.ev(`localStorage.setItem('gitnexus.theme', 'light')`);
  let host = '';
  const pull = (number, title, author, ref, c, over = {}) => ({
    number, title, user: { login: author }, state: 'open', draft: false, head: { ref, sha: c.repeat(40) }, base: { ref: 'main' },
    html_url: `http://${host}/pagamentos-org/api-pedidos/pull/${number}`, created_at: '2026-12-10T10:00:00Z', updated_at: new Date(Date.now() - 3 * 3600e3).toISOString(),
    mergeable: true, mergeable_state: 'clean', requested_reviewers: [], ...over,
  });
  const open = [
    pull(42, 'feat(relatorios): filtro por região', 'ana-nunes', 'feat/relatorio-vendas', 'a'),
    pull(41, 'fix: timeout do gateway', 'bruno-lima', 'fix/timeout', 'b', { requested_reviewers: [{ login: 'ana-nunes' }] }),
    pull(39, 'feat(checkout): Pix com QR', 'ana-nunes', 'feat/checkout-pix', 'c'),
    pull(36, 'docs: guia do time', 'eduarda-p', 'docs/guia', 'e', { draft: true }),
  ];
  const reviews = { 42: [{ user: { login: 'davi-rocha' }, state: 'APPROVED' }, { user: { login: 'carla-dias' }, state: 'APPROVED' }], 41: [{ user: { login: 'davi-rocha' }, state: 'APPROVED' }], 39: [{ user: { login: 'bruno-lima' }, state: 'CHANGES_REQUESTED' }] };
  const run = (name, conclusion, secs) => ({ name, status: conclusion ? 'completed' : 'in_progress', conclusion, html_url: `http://${host}/x/${name}`, started_at: '2026-12-16T10:00:00Z', completed_at: secs ? new Date(Date.parse('2026-12-16T10:00:00Z') + secs * 1000).toISOString() : null });
  const runs = { a: [run('build', 'success', 150), run('testes', 'success', 252), run('lint', 'success', 38)], b: [run('build', null, 0)], c: [run('build', 'success', 140), run('testes', 'failure', 95)] };
  const srv = createServer((req, res) => {
    const u = req.url;
    const send = (d, s = 200) => {
      res.writeHead(s, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(d));
    };
    if (req.headers.authorization !== 'Bearer tok-demo') return send({ message: 'Bad credentials' }, 401);
    const gh = '/api/v3/repos/pagamentos-org/api-pedidos';
    if (u === '/api/v3/user') return send({ login: 'ana-nunes' });
    if (u.startsWith(`${gh}/pulls?`)) return send(/state=closed|head=/.test(u) ? [] : open);
    const pr = /\/pulls\/(\d+)(\/reviews)?/.exec(u);
    if (pr) return pr[2] ? send(reviews[pr[1]] ?? []) : send(open.find((p) => String(p.number) === pr[1]) ?? {});
    const cr = /\/commits\/(\w)\w*\/check-runs/.exec(u);
    if (cr) return send({ check_runs: runs[cr[1]] ?? [] });
    if (/\/status$/.test(u)) return send({ statuses: [] });
    if (u === '/api/graphql') return send({ data: { repository: { pullRequest: { reviewThreads: { nodes: [] } } } } });
    return send({ message: 'Not Found' }, 404);
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  host = `127.0.0.1:${srv.address().port}`;
  try {
    const repo = await openDemo('api-pedidos-prs', () => {
      const r = mkRepo(DEMO, 'api-pedidos-prs', { files: { 'README.md': '# api-pedidos\n' } });
      git(r, 'remote', 'add', 'origin', `http://${host}/pagamentos-org/api-pedidos.git`);
      git(r, 'update-ref', 'refs/remotes/origin/main', 'HEAD');
      return r;
    });
    await t.ev(`window.gitNexus.hostingSaveToken(${lit(repo)}, 'tok-demo', 'github')`);
    const pane = '.core__pane:not([style*="display: none"]) ';
    await t.ev(`[...document.querySelectorAll('[data-testid="repo-view-tab"]')].find((b) => /Ferramentas/.test(b.textContent))?.click()`);
    await t.until(`document.querySelector(${lit(pane + '[role="tab"][data-tool="hosting"]')})`, 15000);
    await t.ev(`document.querySelector(${lit(pane + '[role="tab"][data-tool="hosting"]')}).click()`);
    await sleep(800);
    // o painel pode ter aberto antes do token: recarregar mostra a lista
    await t.ev(`document.querySelector(${lit(pane + '[data-testid="hp-refresh"]')})?.click() ?? [...document.querySelectorAll(${lit(pane + '.hp button')})].find((b) => b.textContent.trim() === 'Recarregar')?.click()`);
    await t.until(`document.querySelectorAll(${lit(pane + '[data-testid="hp-item"], ' + pane + '.cr')}).length === 4`, 20000);
    await sleep(3000); // o CI e as revisões chegam em segundo plano
    // um aviso de erro do app traz o caminho do log da máquina: nunca entra na captura
    await t.ev(`document.querySelector('[data-testid="app-error-close"]')?.click()`);
    await sleep(300);
    await frame('prs-estilo', 1);
  } finally {
    srv.close();
  }
};

// ---------- Rebase, Tags e Limpar branches no estilo novo (#415, parte 3). Só seletores que o código antigo também tem: grava o antes e o depois ----------
scenes['reescrever-estilo'] = async () => {
  if (process.env.GN_MEDIA_THEME === 'light') await t.ev(`localStorage.setItem('gitnexus.theme', 'light')`);
  const server = join(DEMO, 'api-pedidos-servidor.git');
  rmSync(server, { recursive: true, force: true });
  await openDemo('api-pedidos', () => {
    const r = mkRepo(DEMO, 'api-pedidos', { files: { 'README.md': '# api-pedidos\n' } });
    git(DEMO, 'init', '-q', '--bare', '-b', 'main', server);
    git(r, 'remote', 'add', 'origin', server);
    for (const b of ['feat/frete', 'feat/novo-extrato', 'release/2.1']) {
      git(r, 'checkout', '-qb', b);
      cm(r, `src/${b.replace('/', '-')}.ts`, `export const x = 1;\n`, `feat: ${b}`);
      git(r, 'checkout', '-q', 'main');
      git(r, 'merge', '-q', '--no-ff', '-m', `merge ${b}`, b);
    }
    git(r, 'tag', '-a', 'v2.0.0', '-m', 'Versão 2.0');
    cm(r, 'src/relatorios.ts', 'export const filtro = 1;\n', 'feat(relatorios): filtro por região');
    git(r, 'tag', '-a', 'v2.1.0', '-m', 'Versão 2.1');
    git(r, 'push', '-q', '-u', 'origin', 'main', 'v2.0.0', 'v2.1.0');
    cm(r, 'test/filtro.test.ts', 'test(1);\n', 'test: casos do filtro vazio');
    cm(r, 'src/relatorios.ts', 'export const filtro = 2;\n', 'wip ajustes');
    cm(r, 'src/debug.ts', 'console.log(1);\n', 'chore: log de depuração');
    cm(r, 'docs/filtro.md', '# filtro\n', 'docs: explica o filtro');
    git(r, 'tag', 'v2.2.0-rc.1');
    return r;
  });
  await tool('rebase interativo');
  await t.ev(`(() => { const i = document.querySelector('.rb input[type=number]'); if (i) { i.value = '5'; i.dispatchEvent(new Event('input', { bubbles: true })); } })()`);
  await clickText('.rb button', 'Carregar commits');
  await t.until(`document.querySelectorAll('.rb .cbx').length >= 5`, 10000);
  const act = async (row, option) => {
    await t.ev(`document.querySelectorAll('.rb .cbx')[${row}].querySelector('.cbx__btn').click()`);
    await t.until(`document.querySelector('.cbx__list')`, 3000);
    await t.ev(`[...document.querySelectorAll('.cbx__list [role="option"]')].find((o) => o.textContent.trim().startsWith(${lit(option)}))?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }))`);
    await sleep(300);
  };
  await act(1, 'Juntar (squash)');
  await act(3, 'Descartar');
  await t.ev(`document.activeElement?.blur()`);
  await sleep(600);
  await frame('reescrever-estilo', 1);
  await t.ev(`document.querySelector('.core__pane:not([style*="display: none"]) [role="tab"][data-tool="tags"]').click()`);
  await t.until(`document.querySelectorAll('[data-tag]').length === 3`, 15000);
  await t.until(`/no remoto/.test(document.querySelector('[data-tag="v2.0.0"]')?.innerText ?? '')`, 15000);
  await sleep(800);
  await frame('reescrever-estilo', 2);
  await t.ev(`document.querySelector('.core__pane:not([style*="display: none"]) [role="tab"][data-tool="cleanup"]').click()`);
  await t.until(`document.querySelector('[data-testid="cleanup-preview"]')`, 10000);
  await t.ev(`document.querySelector('[data-testid="cleanup-preview"]').click()`);
  await t.until(`document.querySelector('[data-branch="feat/frete"]')`, 20000);
  await t.ev(`document.querySelector('[data-testid="cleanup-safe"]').click()`);
  await sleep(700);
  await frame('reescrever-estilo', 3);
};

// ---------- Submódulos, Git LFS e Versão e changelog no estilo novo (#416, parte 1). Só seletores que o código antigo também tem: grava o antes e o depois ----------
scenes['integracao-estilo'] = async () => {
  if (process.env.GN_MEDIA_THEME === 'light') await t.ev(`localStorage.setItem('gitnexus.theme', 'light')`);
  await openDemo('api-pagamentos', () => {
    for (const n of ['contratos', 'ui-tokens', 'sdk-pix']) rmSync(join(DEMO, `lib-${n}`), { recursive: true, force: true }); // os da gravação anterior
    const libs = ['contratos', 'ui-tokens', 'sdk-pix'].map((n) => mkRepo(DEMO, `lib-${n}`, { files: { 'README.md': `# ${n}\n` } }));
    const r = mkRepo(DEMO, 'api-pagamentos', { files: { 'README.md': '# api-pagamentos\n' } });
    git(r, 'config', 'protocol.file.allow', 'always');
    git(r, '-c', 'protocol.file.allow=always', 'submodule', 'add', '-q', libs[0], 'libs/contratos');
    git(r, '-c', 'protocol.file.allow=always', 'submodule', 'add', '-q', libs[1], 'libs/ui-tokens');
    // o endereço que o time veria (o submódulo continua apontando para a pasta local, só o .gitmodules mostra o do servidor)
    git(r, 'config', '-f', '.gitmodules', 'submodule.libs/contratos.url', 'git@github.com:pagamentos-org/contratos.git');
    git(r, 'config', '-f', '.gitmodules', 'submodule.libs/ui-tokens.url', 'git@github.com:pagamentos-org/ui-tokens.git');
    writeFileSync(join(r, '.gitattributes'), '*.psd filter=lfs diff=lfs merge=lfs -text\nassets/*.mp4 filter=lfs diff=lfs merge=lfs -text\n');
    mkdirSync(join(r, 'assets'), { recursive: true });
    const ptr = (n, size) => `version https://git-lfs.github.com/spec/v1\noid sha256:${String(n).repeat(64).slice(0, 64)}\nsize ${size}\n`;
    writeFileSync(join(r, 'assets', 'banner.psd'), ptr(1, 48_300_000));
    writeFileSync(join(r, 'assets', 'tutorial.mp4'), ptr(2, 215_000_000));
    writeFileSync(join(r, 'assets', 'logo.psd'), ptr(3, 6_200_000));
    git(r, 'add', '-A');
    git(r, 'commit', '-qm', 'chore: submódulos e arquivos grandes');
    // um terceiro submódulo, registrado mas não inicializado neste clone
    git(r, '-c', 'protocol.file.allow=always', 'submodule', 'add', '-q', libs[2], 'vendor/sdk-pix');
    git(r, 'config', '-f', '.gitmodules', 'submodule.vendor/sdk-pix.url', 'https://github.com/banco/sdk-pix.git');
    git(r, 'commit', '-qam', 'chore: sdk do pix');
    git(r, 'submodule', 'deinit', '-q', '-f', 'vendor/sdk-pix');
    git(r, 'tag', '-a', 'v2.1.0', '-m', 'v2.1.0');
    cm(r, 'src/relatorios.ts', 'export const filtro = 1;\n', 'feat(relatorios): filtro por região (#42)');
    cm(r, 'src/extrato.ts', 'export const csv = 1;\n', 'feat(extrato): exporta CSV (#40)');
    cm(r, 'src/checkout.ts', 'export const centavos = 1;\n', 'fix(checkout): arredonda centavos do Pix (#38)');
    cm(r, 'src/gateway.ts', 'export const timeout = 30;\n', 'fix: timeout do gateway (#41)');
    cm(r, 'package.json', '{ "devDependencies": { "vue": "^3.6.0" } }\n', 'chore: atualiza vue 3.6');
    return r;
  });
  const pane = '.core__pane:not([style*="display: none"]) ';
  const open = async (id, ready) => {
    await t.until(`document.querySelector(${lit(pane + `[role="tab"][data-tool="${id}"]`)})`, 15000);
    await t.ev(`document.querySelector(${lit(pane + `[role="tab"][data-tool="${id}"]`)}).click()`);
    await t.until(ready, 20000);
    await sleep(900);
  };
  await t.ev(`[...document.querySelectorAll('[data-testid="repo-view-tab"]')].find((b) => /Ferramentas/.test(b.textContent))?.click()`);
  await open('submodules', `document.querySelectorAll(${lit(pane + '[data-testid="sub-row"]')}).length === 3`);
  await frame('integracao-estilo', 1);
  await open('lfs', `document.querySelectorAll(${lit(pane + '[data-testid="lfs-row"]')}).length === 3`);
  await frame('integracao-estilo', 2);
  await open('version', `/v2\\.2\\.0/.test(document.querySelector(${lit(pane + '[data-testid="version-panel"], ' + pane + '.vp')})?.textContent ?? '')`);
  await frame('integracao-estilo', 3);
};

// ---------- Worktrees (#302): a lista com o estado de cada pasta, o novo worktree, a prévia da remoção e o seletor de branch ----------
scenes['worktrees'] = async () => {
  if (process.env.GN_MEDIA_THEME === 'light') await t.ev(`localStorage.setItem('gitnexus.theme', 'light')`);
  const extra = [join(DEMO, 'loja-hotfix'), join(DEMO, 'loja-revisao-pr-42'), join(DEMO, 'loja-feat-checkout')];
  for (const d of extra) rmSync(d, { recursive: true, force: true });
  const repo = await openDemo('loja', () => {
    const r = mkRepo(DEMO, 'loja', { files: { 'src/carrinho.ts': 'export const itens = [];\n', '.gitignore': 'dist/\n' } });
    git(r, 'branch', 'hotfix/frete');
    git(r, 'branch', 'revisao/pr-42');
    git(r, 'worktree', 'add', '-q', extra[0], 'hotfix/frete');
    git(r, 'worktree', 'add', '-q', extra[1], 'revisao/pr-42');
    writeFileSync(join(extra[0], 'src/carrinho.ts'), 'export const itens = [];\nexport const frete = 0;\n');
    git(r, 'worktree', 'lock', '--reason', 'disco externo', extra[1]);
    return r;
  });
  await tool('ferramentas: worktrees');
  await t.until(`document.querySelectorAll('[data-testid="wt-item"]').length === 3`, 15000);
  await sleep(500);
  await frame('worktrees', 1);
  await t.ev(`document.querySelector('[data-testid="wt-new"]').click()`);
  await t.until(`document.querySelector('[data-testid="wt-add-name"]')`, 8000);
  await t.ev(`(() => { const i = document.querySelector('[data-testid="wt-add-name"]'); i.value = 'feat/checkout'; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await t.until(`!document.querySelector('[data-testid="wt-add-go"]').disabled`, 8000);
  await sleep(400);
  await frame('worktrees', 2);
  await t.key('Escape');
  await sleep(300);
  await t.ev(`[...document.querySelectorAll('[data-testid="wt-item"]')].find((e) => e.dataset.branch === 'hotfix/frete').querySelector('[data-testid="wt-remove"]').click()`);
  await t.until(`document.querySelector('[data-testid="wt-rm-list"]')`, 8000);
  await sleep(400);
  await frame('worktrees', 3);
  await t.key('Escape');
  await sleep(300);
  await t.ev(`document.querySelector('.core__pane:not([style*="display: none"]) .bp__btn').click()`);
  await t.until(`document.querySelector('[data-testid="bp-worktree"]')`, 8000);
  await t.ev(`[...document.querySelectorAll('.bp__row')].find((r) => r.dataset.branch === 'local:hotfix/frete').click()`);
  await t.until(`document.querySelector('.bp__fly')`, 5000);
  await sleep(400);
  await frame('worktrees', 4);
  await t.key('Escape');
  void repo;
};

// ---------- Bissecção (#303): começar pelo grafo, a faixa com o passo, a execução automática e o resultado ----------
scenes['bisect'] = async () => {
  if (process.env.GN_MEDIA_THEME === 'light') await t.ev(`localStorage.setItem('gitnexus.theme', 'light')`);
  const subjects = ['feat: carrinho', 'feat: cupom', 'fix: arredonda o total', 'refactor: separa o cálculo', 'feat: frete por CEP', 'test: casos de cupom', 'feat: parcela no cartão', 'perf: cache do frete', 'feat: troca o arredondamento', 'docs: README do checkout', 'feat: brinde', 'fix: texto do botão', 'chore: atualiza dependências', 'feat: resumo do pedido'];
  await openDemo('checkout', () => {
    const r = mkRepo(DEMO, 'checkout', { files: { 'src/total.js': 'module.exports = (v) => Math.round(v * 100) / 100;\n', 'test.js': "const total = require('./src/total');\nprocess.exit(total(10.005) === 10.01 ? 0 : 1);\n", 'src/log.txt': '0\n' } });
    subjects.forEach((s, i) => {
      if (i === 2) git(r, 'tag', 'v2.0');
      if (s === 'feat: troca o arredondamento') writeFileSync(join(r, 'src/total.js'), 'module.exports = (v) => Math.floor(v * 100) / 100;\n');
      else writeFileSync(join(r, 'src/log.txt'), `${i + 1}\n`);
      git(r, 'commit', '-qam', s);
    });
    return r;
  });
  await tool('ferramentas: achar o commit');
  await t.until(`document.querySelector('[data-testid="bs-form"]') && document.querySelector('[data-testid="bs-good"] input')?.value`, 15000);
  await t.ev(`[...document.querySelectorAll('[data-testid="bisect-panel"] .gn-seg button')].find((b) => b.textContent.trim() === 'Com um comando').click()`);
  await t.until(`document.querySelector('[data-testid="bs-command"]')`, 5000);
  await t.ev(`(() => { const i = document.querySelector('[data-testid="bs-command"]'); i.value = 'node test.js'; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await sleep(400);
  await frame('bisect', 1);
  await t.ev(`[...document.querySelectorAll('[data-testid="bisect-panel"] .gn-seg button')].find((b) => b.textContent.trim() === 'À mão').click()`);
  await sleep(200);
  await t.ev(`document.querySelector('[data-testid="bs-start"]').click()`);
  await t.until(`document.querySelector('[data-testid="bisect-bar"]') && document.querySelector('[data-testid="bs-active"]')`, 15000);
  await sleep(600);
  await frame('bisect', 2);
  await t.ev(`(() => { const i = document.querySelector('[data-testid="bs-command-live"]'); i.value = 'node test.js'; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await sleep(200);
  await t.ev(`document.querySelector('[data-testid="bs-run"]').click()`);
  await t.until(`document.querySelector('[data-testid="bs-result"]')`, 40000);
  await sleep(600);
  await t.ev(`document.querySelector('[data-testid="bs-steps"]')?.scrollIntoView({ block: 'center' })`);
  await sleep(300);
  await frame('bisect', 3);
  await t.ev(`document.querySelector('[data-testid="bs-result"]').scrollIntoView({ block: 'start' })`);
  await t.ev(`document.querySelector('[data-testid="bs-revert"]').click()`);
  await t.until(`document.querySelector('.dlg__body')`, 5000);
  await sleep(400);
  await frame('bisect', 4);
  await t.key('Escape');
  await t.ev(`document.querySelector('[data-testid="bs-reset-done"]')?.click()`);
  await sleep(800);
};

// ---------- barra lateral do repositório e cabeçalho refeito (#411): a tela, o seletor de branch com as ações na linha, o menu de uma branch e a barra dobrada ----------
scenes['repo-lateral'] = async () => {
  const remote = join(DEMO, 'api-pedidos-remoto.git');
  const wt = join(DEMO, 'api-pedidos-hotfix');
  if (process.env.GN_MEDIA_THEME === 'light') await t.ev(`localStorage.setItem('gitnexus.theme', 'light')`);
  await openDemo('api-pedidos', () => {
    for (const d of [remote, wt]) rmSync(d, { recursive: true, force: true });
    const r = mkRepo(DEMO, 'api-pedidos', { files: { 'src/relatorios/vendas.ts': 'export const vendas = [];\n', 'README.md': '# api-pedidos\n' } });
    git(DEMO, 'init', '-q', '--bare', '-b', 'main', remote);
    git(r, 'remote', 'add', 'origin', remote);
    git(r, 'push', '-q', '-u', 'origin', 'main');
    git(r, 'tag', 'v2.0.0');
    for (const b of ['feat/relatorio-vendas', 'fix/arredondamento', 'chore/deps-dez']) git(r, 'branch', b);
    git(r, 'push', '-q', 'origin', 'feat/relatorio-vendas');
    writeFileSync(join(r, 'src/relatorios/vendas.ts'), 'export const vendas = [];\nexport const porRegiao = () => [];\n');
    git(r, 'stash', 'push', '-q', '-m', 'wip: filtro de região');
    git(r, 'worktree', 'add', '-q', '-b', 'hotfix/frete', wt);
    git(r, 'checkout', '-q', 'feat/relatorio-vendas');
    writeFileSync(join(r, 'src/relatorios/vendas.ts'), 'export const vendas = [];\nexport const total = () => 0;\n');
    return r;
  });
  await t.until(`document.querySelector('[data-section="worktrees"] [data-row]') || !document.querySelector('[data-testid="repo-sidebar"]')`, 10000);
  await sleep(600);
  await frame('repo-lateral', 1); // a tela: cabeçalho numa linha e a barra lateral
  await t.ev(`document.querySelector('.bp__btn').click()`);
  await t.until(`document.querySelector('.bp__panel .bp__row')`, 8000);
  const row = await t.ev(`(() => { const r = [...document.querySelectorAll('.bp__row')].find((x) => x.dataset.branch === 'local:fix/arredondamento'); if (!r) return null; const b = r.getBoundingClientRect(); return { x: b.left + 60, y: b.top + b.height / 2 }; })()`);
  if (row) await t.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: row.x, y: row.y });
  await frame('repo-lateral', 2); // o seletor: busca no topo, ações na linha, rodapé
  await t.key('Escape');
  await sleep(300);
  if (await t.ev(`!!document.querySelector('[data-row="local:fix/arredondamento"]')`)) {
    await t.ev(`(() => { const b = document.querySelector('[data-row="local:fix/arredondamento"]'); const r = b.getBoundingClientRect(); b.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.left + 40, clientY: r.top + 10 })); })()`);
    await t.until(`document.querySelector('[role="menu"]')`, 4000);
    await frame('repo-lateral', 3); // o menu de uma branch na lateral
    await t.key('Escape');
    await sleep(200);
    await t.ev(`document.querySelector('[data-testid="rsb-toggle"]').click()`);
    await sleep(400);
    await frame('repo-lateral', 4); // a barra dobrada: só os ícones, com a contagem
    await t.ev(`document.querySelector('[data-testid="rsb-toggle"]').click()`);
    await t.ev(`localStorage.removeItem('gitnexus.repoSidebar')`);
  }
};

// ---------- alterações e painel de commit no estilo novo (#412): grupos, barra do diff, menu ··· e o formulário preenchido ----------
scenes.alteracoes = async () => {
  if (process.env.GN_MEDIA_THEME === 'light') await t.ev(`localStorage.setItem('gitnexus.theme', 'light')`);
  const vue = (titulo, extra = '') =>
    `<template>\n  <section class="vendas">\n    ${titulo}\n    <TabelaVendas :linhas="linhas" />\n${extra}  </section>\n</template>\n\n<script setup lang="ts">\nimport { computed } from 'vue';\n</script>\n`;
  await openDemo('api-pedidos', () => {
    const r = mkRepo(DEMO, 'api-pedidos', {
      files: {
        'src/relatorios/VendasRegiao.vue': vue('<h2>Vendas por região</h2>', '    <p v-if="!linhas.length">Sem vendas.</p>\n'),
        'src/api/vendas.ts': 'export const listar = () => fetch(\'/vendas\');\n',
        'src/legado/cronograma.ts': 'export const cronograma = [];\n',
      },
    });
    writeFileSync(join(r, 'src/relatorios/VendasRegiao.vue'), vue(`<h2 v-text="t('vendas.titulo')" />\n    <RegiaoFiltro v-model="regiao" />`, '    <EstadoVazio v-if="!linhas.length" />\n'));
    writeFileSync(join(r, 'src/api/vendas.ts'), "export const listar = (regiao?: string) => fetch(`/vendas?regiao=${regiao ?? ''}`);\n");
    git(r, 'add', 'src/relatorios/VendasRegiao.vue', 'src/api/vendas.ts');
    rmSync(join(r, 'src/legado/cronograma.ts'));
    mkdirSync(join(r, 'dados'), { recursive: true });
    writeFileSync(join(r, 'dados/regioes.json'), '["norte", "sul"]\n');
    return r;
  });
  await t.until(`document.querySelectorAll('.file[data-path]').length === 4`, 15000);
  await clickFile('VendasRegiao.vue');
  await sleep(1200);
  await frame('alteracoes', 1); // a tela: grupos, a barra do diff e o painel de commit
  if (await t.ev(`!!document.querySelector('[data-testid="diff-more"]')`)) {
    await t.ev(`document.querySelector('[data-testid="diff-more"]').click()`);
    await t.until(`document.querySelector('[role="menu"]')`, 4000);
    await frame('alteracoes', 2); // o menu ···: navegar, o que comparar, recolher iguais
    await t.key('Escape');
    await sleep(200);
  }
  await t.ev(`[...document.querySelectorAll('.cf .gn-chip')].find((c) => c.textContent.trim() === 'feat')?.click()`);
  const typeIn = (sel, v) => t.ev(`(() => { const e = document.querySelector(${lit(sel)}); if (!e) return; e.focus(); e.value = ${lit(v)}; e.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await typeIn('.cf__row .cf__field input', 'relatorios');
  await typeIn('.cf__row .cf__field:nth-child(2) input', 'PAG-1290');
  await typeIn('[data-focus="commit-subject"]', 'filtro por região no relatório');
  await sleep(500);
  await frame('alteracoes', 3); // o formulário preenchido: tipo, escopo, título com o contador
};

// ---------- histórico no estilo novo (#413): grafo leve, detalhe do commit, a barra "Exibir" e a comparação com os commits marcados ----------
scenes.historico = async () => {
  if (process.env.GN_MEDIA_THEME === 'light') await t.ev(`localStorage.setItem('gitnexus.theme', 'light')`);
  await t.ev(`Object.keys(localStorage).filter((k) => /^gitnexus\.(graph|repoView)/.test(k)).forEach((k) => localStorage.removeItem(k))`);
  const remote = join(DEMO, 'api-pedidos-remoto.git');
  await openDemo('api-pedidos', () => {
    rmSync(remote, { recursive: true, force: true });
    const r = mkRepo(DEMO, 'api-pedidos', { files: { 'README.md': '# api-pedidos\n' } });
    git(DEMO, 'init', '-q', '--bare', '-b', 'main', remote);
    git(r, 'remote', 'add', 'origin', remote);
    let n = 0;
    const POVO = { Ana: 'Ana Nunes', Bruno: 'Bruno Lima', Carla: 'Carla Dias', Davi: 'Davi Rocha', Elisa: 'Elisa Prado' };
    const as = (who, hours, ...a) => {
      const d = new Date(Date.now() - hours * 3_600_000).toISOString();
      const nome = POVO[who];
      const env = { ...process.env, GIT_AUTHOR_NAME: nome, GIT_AUTHOR_EMAIL: `${who.toLowerCase()}@exemplo.dev`, GIT_COMMITTER_NAME: nome, GIT_COMMITTER_EMAIL: `${who.toLowerCase()}@exemplo.dev`, GIT_AUTHOR_DATE: d, GIT_COMMITTER_DATE: d };
      spawnSync('git', a, { cwd: r, env });
    };
    const commit = (who, hours, msg, file = `src/f${++n}.ts`) => {
      mkdirSync(join(r, file, '..'), { recursive: true });
      writeFileSync(join(r, file), `export const v${n} = ${n};\n`);
      git(r, 'add', '-A');
      as(who, hours, 'commit', '-qm', msg);
    };
    commit('Ana', 150, 'feat(pedidos): status em tempo real');
    commit('Davi', 120, 'ci: cache do pnpm', '.github/ci.yml');
    git(r, 'checkout', '-qb', 'feat/score-v2');
    commit('Ana', 74, 'feat(antifraude): score v2', 'src/antifraude/score.ts');
    git(r, 'checkout', '-q', 'main');
    commit('Bruno', 98, 'fix: timeout do gateway', 'src/gateway.ts');
    commit('Elisa', 72, 'docs: guia de contribuição do time', 'CONTRIBUTING.md');
    commit('Davi', 50, 'chore(deps): atualiza vue 3.6', 'package.json');
    git(r, 'tag', 'v2.1.0');
    git(r, 'checkout', '-qb', 'feat/extrato');
    commit('Carla', 49, 'refactor(extrato): separa o serviço', 'src/extrato/servico.ts');
    commit('Carla', 30, 'feat(extrato): exporta CSV', 'src/extrato/exportar-csv.ts');
    git(r, 'checkout', '-q', 'main');
    as('Carla', 26, 'merge', '--no-ff', '-q', '-m', 'Merge da PR #40: novo extrato', 'feat/extrato');
    git(r, 'branch', '-q', '-D', 'feat/extrato');
    git(r, 'push', '-q', '-u', 'origin', 'main');
    git(r, 'checkout', '-qb', 'fix/arredondamento');
    commit('Bruno', 2, 'fix(checkout): arredonda centavos do Pix', 'src/checkout/pix.ts');
    git(r, 'checkout', '-q', 'main');
    git(r, 'checkout', '-qb', 'feat/relatorio-vendas');
    commit('Ana', 0.7, 'test: casos do filtro vazio', 'test/relatorios/filtro.test.ts');
    commit('Ana', 0.1, 'feat(relatorios): filtro por região', 'src/relatorios/filtro.ts');
    return r;
  });
  const P = '.core__pane:not([style*="display: none"]) ';
  await t.ev(`document.querySelector(${lit(P + '[data-view="graph"]')}).click()`);
  await t.until(`document.querySelectorAll(${lit(P + '[data-testid="gv-row"]')}).length >= 10`, 15000);
  await sleep(900);
  await t.ev(`[...document.querySelectorAll(${lit(P + '[data-testid="gv-row"]')})].find((r) => r.querySelector('.row__subject')?.textContent.trim() === 'Merge da PR #40: novo extrato')?.click()`);
  await t.until(`document.querySelector(${lit(P + '[data-testid="cf-list"]')})`, 8000).catch(() => undefined);
  await sleep(900);
  await frame('historico', 1); // a lista com o grafo e o detalhe do merge ao lado
  if (await t.ev(`!!document.querySelector(${lit(P + '[data-testid="gv-display"]')})`)) {
    await t.ev(`document.querySelector(${lit(P + '[data-testid="gv-display"]')}).click()`);
    await sleep(400);
    await frame('historico', 2); // "Exibir": detalhe, densidade e colunas
    await t.key('Escape');
    await sleep(200);
  }
  await t.ev(`document.querySelector(${lit(P + '[data-testid="gv-compare"]')}).click()`);
  await t.until(`document.querySelector(${lit(P + '[data-testid="cmp-base"] input')})`, 8000);
  for (const [id, v] of [['cmp-base', 'main'], ['cmp-target', 'feat/relatorio-vendas']]) await t.ev(`(() => { const i = document.querySelector(${lit(P + `[data-testid="${id}"] input`)}); i.focus(); i.value = ${lit(v)}; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await sleep(300);
  await t.ev(`document.querySelector(${lit(P + '[data-testid="cmp-go"]')})?.click()`);
  await t.until(`document.querySelector(${lit(P + '[data-testid="cmp-summary"]')})`, 15000);
  await t.key('Escape'); // fecha a lista do campo, se ficou aberta
  await sleep(1200); // o campo, ao perder o foco, refaz a comparação: escolher depois dela
  await t.ev(`document.querySelector(${lit(P + '[data-testid="cmp-pick"]')})?.click()`);
  await t.ev(`document.querySelector(${lit(P + '[data-testid="cmp-ahead-row"]')})?.click()`);
  await sleep(1000);
  await frame('historico', 3); // a comparação: resumo, commits marcados para o cherry-pick e o detalhe
};

// ---------- conflitos em três colunas (#414): a faixa "Merge em andamento: X → Y", a lista com os trechos, Nosso | Resultado | Deles com as ações embaixo e
// o quadro de atalhos; resolve o primeiro trecho com Alt+1 e mostra o menu "Mais" do segundo ----------
scenes.conflitos = async () => {
  if (process.env.GN_MEDIA_THEME === 'light') await t.ev(`localStorage.setItem('gitnexus.theme', 'light')`);
  for (const k of ['mergeView.sideBySide', 'mergeView.ignoreSpace', 'mergeView.invisibles']) await t.ev(`localStorage.removeItem('gitnexus.${k}')`);
  await t.ev(`localStorage.setItem('gitnexus.newConflictResolver', '1')`);
  const calc = (ret, prazo) => ['export function frete(cep: string, peso: number) {', '  const base = tabela[regiao(cep)];', ret, '}', '', '// prazo em dias úteis', 'export function prazo(cep: string) {', '  const r = regiao(cep);', prazo, '}', ''].join('\n');
  const tabela = (sul) => `{\n  "sudeste": 9.9,\n  "sul": ${sul},\n  "norte": 19.9\n}\n`;
  await openDemo('loja-web', () => {
    const r = mkRepo(DEMO, 'loja-web', { files: { 'src/frete/calculo.ts': calc('  return base * peso;', '  return r === "norte" ? 9 : 5;'), 'src/frete/tabela.json': tabela('12.9'), 'README.md': '# loja-web\n' } });
    git(r, 'checkout', '-qb', 'feat/frete-gratis');
    cm(r, 'src/frete/calculo.ts', calc('  if (peso < 1) return 0;\n  return base * peso;', '  return r === "norte" ? 8 : 4;'), 'feat(frete): grátis abaixo de 1 kg');
    cm(r, 'src/frete/tabela.json', tabela('11.9'), 'feat(frete): tabela do sul');
    git(r, 'checkout', '-q', 'main');
    cm(r, 'src/frete/calculo.ts', calc('  return base * peso * 1.08;', '  return r === "norte" ? 10 : 6;'), 'feat(frete): reajuste de 8%');
    cm(r, 'src/frete/tabela.json', tabela('13.9'), 'feat(frete): reajuste do sul');
    try {
      git(r, 'merge', 'feat/frete-gratis');
    } catch {
      /* para no conflito: é a cena */
    }
    return r;
  });
  const P = '.core__pane:not([style*="display: none"]) ';
  await t.until(`document.querySelector(${lit(P + '[data-testid="op-banner"]')})`, 20000);
  await t.ev(`[...document.querySelectorAll(${lit(P + '[data-testid="repo-view-tab"]')})].find((b) => /Conflitos/.test(b.textContent))?.click()`);
  await t.until(`document.querySelectorAll(${lit(P + '[data-testid="mr-card"]')}).length === 2`, 20000);
  await sleep(1200);
  await frame('conflitos', 1); // a faixa, a lista, as três colunas com nome e as ações embaixo
  await t.ev(`document.activeElement?.blur?.()`);
  await t.key('1', 1); // Alt+1: o nosso no trecho 1, e a tela segue para o trecho 2
  await sleep(900);
  await frame('conflitos', 2);
  await t.ev(`document.querySelectorAll(${lit(P + '[data-testid="mr-sp-more"]')})[1]?.click()`);
  await sleep(500);
  await frame('conflitos', 3); // o menu "Mais" do trecho: os dois lados, trocar a ordem, nenhuma linha, editar à mão
  await t.key('Escape');
  await sleep(200);
};

for (const [name, run] of Object.entries(scenes)) {
  if (ONLY && ONLY !== name) continue;
  await setWindow();
  await prefs();
  await reload();
  await run();
  report[`cena ${name}`] = 'OK';
}
t.close();
