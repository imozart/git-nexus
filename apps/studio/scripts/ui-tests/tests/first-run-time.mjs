// Primeiro uso, o caminho completo de quem chega num time (#422, parte 2): idioma, Git, entrar no time pelo arquivo, Contas e Repositórios.
// Com um GitLab simulado (para conectar a conta que o time espera) e um servidor HTTP que serve repositórios de verdade (para clonar).
// Confere: as cinco etapas; Contas lista as do time, "Conectar" abre o diálogo de sempre já com o servidor e o provedor, e a linha passa a
// "conectada"; Repositórios separa os que já estão nesta máquina dos que faltam (sem repetir o que está em dois grupos), clona os marcados um
// a um, mostra o que falhou sem parar os outros, e os clonados entram na lista; varrer uma pasta traz os repositórios dela; sem time, as duas
// etapas dizem o que fazer; inglês.
import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { connect, git, lit, mkRepo, sleep, tmpRoot } from '../lib.mjs';

const OUT = process.argv[2];
const report = {};
process.on('exit', () => console.log(JSON.stringify(report, null, 2)));
const t = await connect(OUT, report);

// ---- o GitLab simulado (só o que o "Conectar" consulta) ------------------------------------------------------------------------------------------
const gl = await new Promise((resolve) => {
  const s = createServer((req, res) => {
    const send = (data, status = 200) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(data));
    };
    if (req.headers['private-token'] !== 'gl-tok-1') return send({ message: '401 Unauthorized' }, 401);
    if (req.url === '/api/v4/user') return send({ username: 'asouza' });
    if (req.url === '/api/v4/personal_access_tokens/self') return send({ expires_at: new Date(Date.now() + 80 * 86_400_000).toISOString().slice(0, 10), scopes: ['read_api'] });
    if (req.url === '/api/v4/version') return send({ version: '17.2.1-ee' });
    send({ message: 'Not Found' }, 404);
  });
  s.listen(0, '127.0.0.1', () => resolve({ s, host: `127.0.0.1:${s.address().port}` }));
});

// ---- os repositórios do time, servidos por HTTP "burro" (git update-server-info) ----------------------------------------------------------------
const root = tmpRoot('gn-fr2-');
const served = join(root, 'servidor');
mkdirSync(served);
for (const name of ['api', 'pix']) {
  const src = mkRepo(root, `${name}-src`);
  git(root, 'clone', '-q', '--bare', src, join(served, `${name}.git`));
  git(join(served, `${name}.git`), 'update-server-info');
}
const http = await new Promise((resolve) => {
  const s = createServer((req, res) => {
    const p = normalize(join(served, decodeURIComponent(req.url.split('?')[0])));
    if (!p.startsWith(served) || !existsSync(p) || !statSync(p).isFile()) {
      res.writeHead(404);
      return res.end();
    }
    res.writeHead(200, { 'Content-Type': extname(p) ? 'application/octet-stream' : 'text/plain' });
    res.end(readFileSync(p));
  });
  s.listen(0, '127.0.0.1', () => resolve({ s, base: `http://127.0.0.1:${s.address().port}` }));
});
// um que já está nesta máquina (pelo remoto), dois para clonar (um deles em dois grupos) e um que não existe no servidor
const here = mkRepo(root, 'web');
git(here, 'remote', 'add', 'origin', `${http.base}/web.git`);
const cfg = join(root, 'time');
mkdirSync(cfg);
writeFileSync(
  join(cfg, '.gitnexus-time.json'),
  JSON.stringify({
    app: 'gitnexus',
    kind: 'team',
    version: 1,
    name: 'Pagamentos',
    groups: [
      { name: 'Backend', repos: [`${http.base}/api.git`, `${http.base}/pix.git`, `${http.base}/web.git`] },
      { name: 'Todos', repos: [`${http.base}/pix.git`, `${http.base}/sumiu.git`] },
    ],
    accounts: [{ host: gl.host, provider: 'gitlab', org: 'pagamentos' }],
  }),
);
const clones = join(root, 'clones');
mkdirSync(clones);
const projetos = join(root, 'projetos');
mkdirSync(projetos);
mkRepo(projetos, 'notas');
mkRepo(projetos, 'scripts');

// ---- ajudas -----------------------------------------------------------------------------------------------------------------------------------------
const reload = async () => {
  await t.ev('window.__gnMarker = 1; location.reload()');
  await t.until(`window.__gnMarker === undefined && document.querySelector('.core')`, 30000);
  await sleep(800);
};
const step = () => t.ev(`document.querySelector('[data-testid="first-run"]')?.dataset.step ?? null`);
const click = async (sel) => {
  await t.ev(`document.querySelector(${lit(sel)}).click()`);
  await sleep(350);
};
const typeIn = async (sel, text) => {
  await t.ev(`(() => { const i = document.querySelector(${lit(sel)}); i.focus(); i.value = ''; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await t.send('Input.insertText', { text });
  await sleep(150);
};
const setVal = async (sel, v) => {
  await t.ev(`(() => { const i = document.querySelector(${lit(sel)}); i.value = ${lit(v)}; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await sleep(150);
};
const rows = (sel) => t.ev(`[...document.querySelectorAll(${lit(sel)})].map((r) => ({ state: r.dataset.state ?? null, host: r.dataset.host ?? null, text: r.textContent.replace(/\\s+/g, ' ').trim() }))`);

// começa sem nada: sem marcas, sem times, sem contas deste servidor e com o catálogo só com o repositório "web"
await t.ev(`(async () => { const s = await window.gitNexus.getTeams(); for (const x of s.teams) await window.gitNexus.removeTeam(x.id); })()`);
await t.ev(`window.gitNexus.addRepositoryPath(${lit(here)})`);
await t.ev(`localStorage.setItem('gitnexus.testNoSeed', '1'); localStorage.removeItem('gitnexus.locale'); localStorage.removeItem('gitnexus.localeAsked'); localStorage.removeItem('gitnexus.theme'); localStorage.setItem('gitnexus.autoFetch', '0')`);
await reload();

// ---- 1. idioma, Git e o time ------------------------------------------------------------------------------------------------------------------------
t.check('o primeiro uso aparece', (await step()) === 'look');
await click('[data-testid="first-run-locale"][value="pt-BR"]');
t.check('cinco etapas: Idioma e tema, Git encontrado, Seu time, Contas, Repositórios', (await t.ev(`[...document.querySelectorAll('[data-testid="first-run-step"]')].map((li) => li.textContent.replace(/\\s+/g, ' ').trim().replace(/^\\d+ /, '')).join('|')`)) === 'Idioma e tema|Git encontrado|Seu time|Contas|Repositórios' && (await t.text('[data-testid="first-run-count"]')) === 'Primeiro uso · 1 de 5');
await click('[data-testid="first-run-next"]');
await click('[data-testid="first-run-next"]');
await typeIn('[data-testid="first-run-where"]', cfg);
await click('[data-testid="first-run-next"]');
await t.until(`document.querySelector('[data-testid="first-run"]')?.dataset.step === 'accounts'`, 10000);
t.check('entrar no time leva à etapa Contas (e não fecha mais a janela)', (await step()) === 'accounts' && (await t.ev(`window.gitNexus.getTeams()`)).teams.some((x) => x.name === 'Pagamentos'));

// ---- 2. Contas ----------------------------------------------------------------------------------------------------------------------------------------
const acc1 = await rows('[data-testid="first-run-account"]');
t.check('Contas lista a do time: o servidor, a organização e "sem conta" com Conectar', acc1.length === 1 && acc1[0].host === gl.host && /pagamentos/.test(acc1[0].text) && /sem conta/i.test(acc1[0].text) && (await t.count('[data-testid="first-run-connect"]')) === 1, acc1);
await t.shot('first-run-contas');
await click('[data-testid="first-run-connect"]');
await t.until(`document.querySelector('[data-testid="acc-dialog"]')`, 5000);
const pre = await t.ev(`({ server: document.querySelector('[data-testid="acc-server"]').value, kind: document.querySelector('[data-testid="acc-kind"] [aria-checked="true"], [data-testid="acc-kind"] [aria-pressed="true"]')?.textContent.trim() })`);
t.check('"Conectar" abre o diálogo de sempre, já com o servidor e o provedor do time', pre.server === gl.host && pre.kind === 'GitLab', pre);
await typeIn('[data-testid="acc-server"]', `http://${gl.host}`);
await typeIn('[data-testid="acc-token"]', 'gl-tok-1');
await click('[data-testid="acc-send"]');
await t.until(`!document.querySelector('[data-testid="acc-dialog"]')`, 10000);
await t.until(`document.querySelector('[data-testid="first-run-account-on"]')`, 5000);
t.check('com a conta conectada, a linha passa a "conectada" e o primeiro uso continua aberto, na mesma etapa', (await t.count('[data-testid="first-run-account-on"]')) === 1 && (await step()) === 'accounts');
t.check('o token não aparece na página', !(await t.ev(`document.body.innerHTML.includes('gl-tok-1')`)));
await click('[data-testid="first-run-next"]');

// ---- 3. Repositórios ----------------------------------------------------------------------------------------------------------------------------------
t.check('Repositórios é a última etapa: Concluir', (await step()) === 'repos' && (await t.text('[data-testid="first-run-next"]')) === 'Concluir');
const r1 = await rows('[data-testid="first-run-repo"]');
t.check('os do time, sem repetir: "web" já nesta máquina; api, pix e sumiu para clonar, todos marcados', r1.length === 4 && r1[0].state === 'here' && /web/.test(r1[0].text) && r1.slice(1).every((r) => r.state === 'todo') && (await t.ev(`[...document.querySelectorAll('[data-testid="first-run-repo-pick"]')].every((c) => c.checked)`)), r1);
t.check('o botão conta os marcados, e espera a pasta', (await t.text('[data-testid="first-run-clone"]')) === 'Clonar 3 repositórios' && (await t.ev(`document.querySelector('[data-testid="first-run-clone"]').disabled`)));
await t.shot('first-run-repos');
await t.ev(`document.querySelectorAll('[data-testid="first-run-repo-pick"]')[1].click()`); // desmarca o pix
await sleep(200);
t.check('desmarcar um tira da conta', (await t.text('[data-testid="first-run-clone"]')) === 'Clonar 2 repositórios');
await typeIn('[data-testid="first-run-parent"]', clones);
await click('[data-testid="first-run-clone"]');
// terminou quando o botão volta e o "sumiu" falhou; o api fica "clonado" ou, depois que o time é lido de novo, "nesta máquina"
await t.until(`document.querySelector('[data-testid="first-run-repo"][data-state="error"]') && !document.querySelector('[data-testid="first-run-repo"][data-state="busy"]') && !document.querySelector('[data-testid="first-run-next"]').disabled`, 60000);
const r2 = await rows('[data-testid="first-run-repo"]');
t.check('clona um a um: api clonado; sumiu falhou, com o motivo, sem parar o outro; pix ficou como estava', ['done', 'here'].includes(r2.find((r) => /api/.test(r.text))?.state) && r2.find((r) => /sumiu/.test(r.text))?.state === 'error' && r2.find((r) => /pix/.test(r.text))?.state === 'todo' && (await t.count('[data-testid="first-run-repo-error"]')) === 1, r2);
t.check('o clonado está na pasta escolhida', existsSync(join(clones, 'api', '.git')));
await t.until(`/2 repositórios na lista/.test(document.querySelector('[data-testid="first-run-total"]')?.textContent ?? '')`, 10000);
t.check('e entra na lista (2 repositórios na lista)', /2 repositórios na lista/.test((await t.text('[data-testid="first-run-total"]')) ?? ''), await t.text('[data-testid="first-run-total"]'));

// varrer uma pasta
await setVal('[data-testid="first-run-scan-dir"]', projetos);
await click('[data-testid="first-run-scan"]');
await t.until(`document.querySelector('[data-testid="first-run-scanned"]')`, 30000);
await t.until(`/4 repositórios na lista/.test(document.querySelector('[data-testid="first-run-total"]')?.textContent ?? '')`, 10000);
t.check('varrer uma pasta traz os repositórios dela e diz quantos', /4 repositórios na lista/.test((await t.text('[data-testid="first-run-total"]')) ?? '') && !!(await t.text('[data-testid="first-run-scanned"]')), [await t.text('[data-testid="first-run-scanned"]'), await t.text('[data-testid="first-run-total"]')]);
await click('[data-testid="first-run-next"]');
t.check('Concluir fecha e conta como visto', !(await step()) && (await t.ev(`localStorage.getItem('gitnexus.localeAsked')`)) === '1');

// ---- 4. sem time; em inglês ---------------------------------------------------------------------------------------------------------------------------
await t.ev(`(async () => { const s = await window.gitNexus.getTeams(); for (const x of s.teams) await window.gitNexus.removeTeam(x.id); })()`);
await t.ev(`localStorage.removeItem('gitnexus.localeAsked'); localStorage.removeItem('gitnexus.locale'); localStorage.setItem('gitnexus.theme', 'light')`);
await reload();
await click('[data-testid="first-run-locale"][value="en"]');
await click('[data-testid="first-run-next"]');
await click('[data-testid="first-run-next"]');
await click('[data-testid="first-run-solo"]');
await click('[data-testid="first-run-next"]');
t.check('"Use on my own" segue para Accounts, que diz que nenhuma conta é esperada e oferece conectar uma', (await step()) === 'accounts' && /no account is expected/i.test((await t.text('[data-testid="first-run-accounts"]')) ?? '') && (await t.count('[data-testid="first-run-connect-any"]')) === 1);
await click('[data-testid="first-run-next"]');
t.check('Repositories, sem time: só varrer uma pasta, e o botão "Finish"', (await step()) === 'repos' && (await t.count('[data-testid="first-run-repo"]')) === 0 && (await t.count('[data-testid="first-run-scan"]')) === 1 && (await t.text('[data-testid="first-run-next"]')) === 'Finish');
await t.shot('first-run-repos-en');
await click('[data-testid="first-run-close"]');

await t.ev(`localStorage.removeItem('gitnexus.testNoSeed'); localStorage.removeItem('gitnexus.theme'); localStorage.setItem('gitnexus.locale', 'pt-BR')`);
gl.s.close();
http.s.close();
const appErrors = t.errors().filter((e) => !/favicon|Failed to fetch|ERR_CONNECTION|Failed to load resource|chrome-extension|Could not establish connection/.test(String(e)));
t.check('nenhum erro da interface no console', appErrors.length === 0, appErrors);
t.close();
