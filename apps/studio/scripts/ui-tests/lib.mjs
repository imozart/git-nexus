// Utilitários dos testes de interface: conecta ao navegador (headless) ou à janela real do Electron por CDP e oferece ações/verificações simples.
// Quem sobe o harness e o navegador é o run.mjs; quem abre o app empacotado é o run-electron.mjs; cada teste só usa `connect`.
// Janela real (run-electron.mjs): GN_UI_REAL=1 não força o tamanho da janela e GN_UI_URL_MATCH escolhe a página (o app carrega file://).
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const git = (cwd, ...a) => execFileSync('git', a, { cwd, encoding: 'utf8' });
export const tmpRoot = (p) => {
  const dir = mkdtempSync(join(tmpdir(), p));
  // sai junto com o teste (passando, falhando ou sozinho fora do run.mjs): pasta temporária nunca fica para trás
  process.on('exit', () => {
    try {
      rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch {
      /* ainda aberta por um processo filho: o run.mjs apaga o TEMP inteiro da execução */
    }
  });
  return dir;
};

/** Valor como expressão JS da página, em base64: entra no código sem nunca poder virar código (nada de JSON.stringify montando script). */
export const lit = (s) => `new TextDecoder().decode(Uint8Array.from(atob('${Buffer.from(String(s), 'utf8').toString('base64')}'), (c) => c.charCodeAt(0)))`;

/** Repositório de teste com um commit inicial (identidade e opções locais, sem depender da configuração do git da máquina). */
/**
 * Para usar DENTRO de `t.ev`: `${ICON_TEXT}(el)` devolve o texto do elemento com cada ícone do kit (svg[data-icon]) trocado por um sinal legível
 * (seta ↓/↑, ! do alerta, ∅ do sem upstream; os outros viram [nome]). Assim o teste confere o ícone e o número juntos, como o usuário vê.
 */
export const ICON_TEXT = `((el) => { const M = { 'arrow-down': '↓', 'arrow-up': '↑', alert: '!', 'no-upstream': '∅' }; const c = el.cloneNode(true); c.querySelectorAll('svg[data-icon]').forEach((s) => s.replaceWith(M[s.dataset.icon] ?? '[' + s.dataset.icon + ']')); return c.textContent.replace(/\\s+/g, ' ').trim(); })`;

export function mkRepo(root, name, { branch = 'main', files = { 'a.txt': 'um\n' } } = {}) {
  const repo = join(root, name);
  mkdirSync(repo, { recursive: true });
  git(repo, 'init', '-b', 'main');
  // core.fsmonitor: com ele ligado na configuração global da máquina, cada repositório de teste deixaria um `git fsmonitor--daemon` vivo depois de apagado
  for (const [k, v] of [['user.name', 'T'], ['user.email', 't@e.com'], ['commit.gpgsign', 'false'], ['core.autocrlf', 'false'], ['core.fsmonitor', 'false']]) git(repo, 'config', k, v);
  for (const [f, c] of Object.entries(files)) {
    mkdirSync(dirname(join(repo, f)), { recursive: true });
    writeFileSync(join(repo, f), c);
  }
  git(repo, 'add', '.');
  git(repo, 'commit', '-qm', 'init');
  if (branch !== 'main') git(repo, 'checkout', '-qb', branch);
  return repo;
}

const CDP_PORT = Number(process.env.GN_UI_CDP_PORT ?? 9400);
const APP_PORT = Number(process.env.GN_UI_APP_PORT ?? 5199);
const REAL = process.env.GN_UI_REAL === '1';
const URL_MATCH = process.env.GN_UI_URL_MATCH ?? String(APP_PORT);

export async function connect(OUT, results) {
  mkdirSync(OUT, { recursive: true });
  const base = `http://127.0.0.1:${APP_PORT}`;
  const target = await (async () => {
    for (let i = 0; i < 60; i++) {
      try {
        const t = (await (await fetch(`http://127.0.0.1:${CDP_PORT}/json`)).json()).find((x) => x.type === 'page' && x.url.includes(URL_MATCH));
        if (t) return t;
      } catch {
        /* navegador ainda subindo */
      }
      await sleep(500);
    }
  })();
  if (!target) throw new Error('Não achei a página do app no navegador (CDP).');
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res) => (ws.onopen = res));
  let id = 0;
  const waiters = new Map();
  /** Erros da página desde que a conexão abriu: exceção não tratada, console.error e entradas de log de nível error. */
  const pageErrors = [];
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.id && waiters.has(d.id)) {
      waiters.get(d.id)(d);
      waiters.delete(d.id);
    } else if (d.method === 'Runtime.exceptionThrown') pageErrors.push(d.params.exceptionDetails?.exception?.description === 'Object' ? 'exceção: ' + JSON.stringify(d.params.exceptionDetails).slice(0, 400) : (d.params.exceptionDetails?.exception?.description ?? d.params.exceptionDetails?.text ?? 'exceção'));
    else if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error') pageErrors.push(d.params.args?.map((a) => a.value ?? (a.preview?.properties ? '{' + a.preview.properties.map((p) => p.name + ': ' + p.value).join(', ') + '}' : a.description)).join(' '));
    else if (d.method === 'Log.entryAdded' && d.params.entry.level === 'error') pageErrors.push(`${d.params.entry.text} ${d.params.entry.url ?? ''}`.trim());
  };
  const send = (method, params = {}) =>
    new Promise((res, rej) => {
      const i = ++id;
      const t = setTimeout(() => rej(new Error('TIMEOUT ' + method)), 40000);
      waiters.set(i, (d) => {
        clearTimeout(t);
        res(d);
      });
      ws.send(JSON.stringify({ id: i, method, params }));
    });
  const ev = async (expr) => {
    const x = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (x.result.exceptionDetails) throw new Error(JSON.stringify(x.result.exceptionDetails.exception?.description ?? x.result.exceptionDetails));
    return x.result.result.value;
  };
  const shot = async (n) => {
    await send('Page.bringToFront');
    writeFileSync(join(OUT, n + '.png'), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64'));
  };
  const VK = { Delete: 46, Enter: 13, Escape: 27, ArrowDown: 40, ArrowUp: 38, ArrowLeft: 37, ArrowRight: 39, Tab: 9, PageDown: 34, PageUp: 33, F5: 116, F7: 118, F12: 123 };
  /** Tecla real via CDP. mods: 1=Alt 2=Ctrl 4=Meta 8=Shift. */
  const key = async (k, mods = 0) => {
    const vk = VK[k] ?? k.toUpperCase().charCodeAt(0);
    const b = { key: k, code: k.length === 1 ? 'Key' + k.toUpperCase() : k, modifiers: mods, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk };
    await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...b });
    if (k === 'Enter') await send('Input.dispatchKeyEvent', { type: 'char', text: '\r', ...b });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', ...b });
  };
  const clickBtn = (text, scope = 'document') =>
    ev(`(() => { const b=[...${scope}.querySelectorAll('button')].find(x=>x.textContent.trim().startsWith(${lit(text)}) && !x.disabled); b?.click(); return !!b; })()`);
  const text = (sel) => ev(`document.querySelector(${lit(sel)})?.innerText.replace(/\\s+/g,' ').trim() ?? null`);
  const count = (sel) => ev(`document.querySelectorAll(${lit(sel)}).length`);
  /** Espera (até `ms`) a expressão JS ficar verdadeira na página; devolve o último valor. */
  const until = async (expr, ms = 12000) => {
    const end = Date.now() + ms;
    let v;
    while (Date.now() < end) {
      try {
        v = await ev(expr);
      } catch {
        v = null;
      }
      if (v) return v;
      await sleep(250);
    }
    return v;
  };
  /** Como `until`, mas sem meio-termo: se o tempo acaba, o teste para ali, dizendo o que esperava (em vez de seguir e esgotar cada espera seguinte). */
  const need = async (expr, ms = 12000, what = expr.slice(0, 120)) => {
    const v = await until(expr, ms);
    if (!v) throw new Error(`Espera esgotada (${Math.round(ms / 1000)} s): ${what}`);
    return v;
  };
  const check = (name, ok, extra) => {
    results[name] = ok ? 'OK' : 'FALHOU' + (extra !== undefined ? ' ' + JSON.stringify(extra) : '');
    process.stderr.write(`${ok ? '·' : '✘'} [${Math.round((Date.now() - started) / 1000)} s] ${name}\n`); // o progresso, para quem roda o teste sozinho
    lastCheck = name;
  };
  let lastCheck = '(nenhuma verificação ainda)';
  const started = Date.now();
  // o teste se encerra antes de o run.mjs matá-lo: assim o relatório sai, com o que já passou
  const budget = Number(process.env.GN_UI_BUDGET_MS ?? 0);
  if (budget > 0)
    setTimeout(() => {
      process.stderr.write(`Tempo do teste esgotado (${Math.round(budget / 1000)} s). Última verificação: ${lastCheck}\n`);
      process.exit(1);
    }, budget).unref();
  await send('Page.enable');
  // a escolha de idioma da primeira abertura cobriria a tela de todos os testes: marca como já mostrada, a menos que o teste dela peça o contrário (gitnexus.testNoSeed)
  const SEED = "try { if (localStorage.getItem('gitnexus.testNoSeed') === null) localStorage.setItem('gitnexus.localeAsked', '1'); if (localStorage.getItem('gitnexus.testTour') === null) localStorage.setItem('gitnexus.tour', '{\"done\":true,\"step\":0}'); if (localStorage.getItem('gitnexus.testGroupsTip') === null) localStorage.setItem('gitnexus.groupsTip', '1'); } catch {}";
  await send('Page.addScriptToEvaluateOnNewDocument', { source: SEED });
  await send('Runtime.evaluate', { expression: SEED + "; document.querySelector('[data-testid=\"first-run-close\"]')?.click()" });
  // GN_UI_THEME=light grava as capturas no tema claro em qualquer teste (só para regravar docs/media): a leitura de gitnexus.theme passa a dar
  // 'light', mesmo depois de o teste apagar ou trocar a escolha. Sem a variável, nada muda.
  if (process.env.GN_UI_THEME === 'light') {
    const FORCE = "(() => { const g = Storage.prototype.getItem; Storage.prototype.getItem = function (k) { return k === 'gitnexus.theme' ? 'light' : g.call(this, k); }; })()";
    await send('Page.addScriptToEvaluateOnNewDocument', { source: FORCE });
    await send('Runtime.evaluate', { expression: 'location.reload()' });
  }
  await send('Runtime.enable');
  await send('Log.enable');
  // no navegador headless a tela é fixa em 1500x900; na janela real do Electron vale o tamanho que o app abriu
  if (!REAL) await send('Emulation.setDeviceMetricsOverride', { width: 1500, height: 900, deviceScaleFactor: 1, mobile: false });
  // partida a frio (navegador novo, máquina lenta): só segue quando a interface montou
  for (let i = 0; i < 80; i++) {
    try {
      if ((await ev("!!document.querySelector('.core') && typeof window.gitNexus?.getKnownRepositories === 'function'")) === true) break;
    } catch {
      /* página ainda carregando */
    }
    await sleep(250);
  }
  await sleep(300);

  /** Cataloga o repositório, recarrega e abre a tela de staging dele. */
  async function openRepo(repo, name) {
    await ev(`window.gitNexus.addRepositoryPath(${lit(repo)})`);
    await ev('location.reload()');
    await sleep(1500);
    const ok = await ev(
      `(() => { const row=[...document.querySelectorAll('li.repo')].find(x=>x.querySelector('strong')?.textContent.trim()===${lit(name)}); const b=row && row.querySelector('.repo__btns button'); b?.click(); return !!b; })()`,
    );
    await sleep(2200);
    return ok;
  }
  // Tela inicial (#410): a visão vem da lateral; densidade e ordem, do menu "Exibir". Aceitam o id ou o texto em português.
  const HOME_VIEW_IDS = { Todos: 'all', Grupos: 'groups', Favoritos: 'favorites', Recentes: 'recent', Saúde: 'health' };
  const HOME_DENSITY_IDS = { Cartões: 'comfortable', Confortável: 'comfortable', Compacto: 'compact', Tabela: 'table' };
  /** Escolhe a visão na lateral (todos, grupos, favoritos, recentes, saúde) ou um grupo pelo nome (`{ group: 'Backend' }`). */
  async function homeView(v) {
    const sel = typeof v === 'object' ? `[data-side-group=${JSON.stringify(v.group)}]` : `[data-view="${HOME_VIEW_IDS[v] ?? v}"]`;
    const ok = await ev(`(() => { const b = document.querySelector(${lit(`[data-testid="home-side"] ${sel}`)}); b?.click(); return !!b; })()`);
    await sleep(250);
    return ok;
  }
  /** Um item do menu "Exibir": `d:<densidade>`, `s:<ordem>` ou `dir:asc|desc`. */
  async function homeDisplay(id) {
    await ev(`document.querySelector('[data-testid="home-display"]').click()`);
    await until(`document.querySelector('.ctx [data-id]')`, 3000);
    const ok = await ev(`(() => { const b = document.querySelector(${lit(`.ctx [data-id="${id}"]`)}); b?.click(); return !!b; })()`);
    await sleep(250);
    return ok;
  }
  const homeDensity = (d) => homeDisplay(`d:${HOME_DENSITY_IDS[d] ?? d}`);
  /** Abre um menu pelo botão `opener` (seletor) e escolhe o item `id`. */
  async function menuPick(opener, id) {
    await until(`document.querySelector(${lit(opener)})`, 20000);
    await ev(`document.querySelector(${lit(opener)}).click()`);
    await until(`document.querySelector('.ctx [data-id]')`, 3000);
    const ok = await ev(`(() => { const b = document.querySelector(${lit(`.ctx [data-id="${id}"]`)}); b?.click(); return !!b && !b.disabled; })()`);
    await sleep(200);
    return ok;
  }
  /** "Adicionar ▾" da tela inicial: folder, clone, init, scan, import. */
  const homeAdd = (id) => menuPick('[data-testid="home-add-menu"]', id);
  /** "···" do cabeçalho da tela inicial: fetchAll, pullSafe, select, newGroup, export, import. */
  const homeMore = (id) => menuPick('[data-testid="home-actions-more"]', id);
  /** Ajuda > Novidades (saiu da tela inicial no #410). */
  const openChangelog = () => menuPick('[data-nav="help"]', 'changelog');
  return {
    base,
    need,
    homeView,
    homeDisplay,
    homeDensity,
    menuPick,
    homeAdd,
    homeMore,
    openChangelog,
    send,
    ev,
    shot,
    key,
    clickBtn,
    text,
    count,
    until,
    check,
    openRepo,
    /** Erros da página até agora (vazio = nenhum). */
    // erro de script de extensão do navegador (bloqueador de anúncios etc., que o Edge instala em perfil novo) não é erro do app
    errors: () => pageErrors.filter((e) => !/chrome-extension:\/\/|Could not establish connection\. Receiving end does not exist/.test(String(e))),
    /** Encerra com código 1 se alguma verificação falhou. O resultado também sai em JSON no stdout para o run.mjs. */
    close: () => {
      ws.close();
      process.exit(Object.values(results).some((v) => v !== 'OK') ? 1 : 0);
    },
  };
}

/** Recarrega o status do repositório aberto pelo menu "Mais ações" do cabeçalho (o botão Recarregar saiu da barra na #411; F5 também recarrega). */
export async function reloadRepo(t) {
  const P = '.core__pane:not([style*="display: none"]) ';
  await t.ev(`document.querySelector(${lit(P + '[data-testid="more-actions"]')}).click()`);
  await t.until(`document.querySelector('[role="menu"]')`, 4000);
  await t.ev(`[...document.querySelectorAll('[role="menu"] [role="menuitem"], [role="menu"] button')].find((b) => b.textContent.trim() === 'Recarregar').click()`);
}
/** O caminho do repositório aberto (fica na dica do nome, no cabeçalho). */
export const repoPathOf = (t, ms = 15000) => t.until(`document.querySelector('.core__pane:not([style*="display: none"]) [data-testid="repo-path"]')?.dataset.tooltip`, ms);
