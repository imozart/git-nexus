// Configurações › Rede da empresa (#420). Confere: a seção no menu, depois das contas; o padrão (proxy do sistema, que aqui é direto; certificados
// públicos; limite de pedidos automático); o proxy manual com as recusas (sem endereço, com senha, exceção inválida) e o aceito, já normalizado;
// o Git do app passando DE VERDADE pelo proxy (um proxy simulado registra o pedido do `git fetch`) e as exceções indo direto; "Sem proxy";
// os certificados; a busca das configurações; em inglês. Volta ao padrão no fim (o harness é o mesmo para os outros testes).
import { createServer } from 'node:http';
import { connect, git, lit, mkRepo, sleep, tmpRoot } from '../lib.mjs';

const OUT = process.argv[2];
const report = {};
process.on('exit', () => console.log(JSON.stringify(report, null, 2)));
const t = await connect(OUT, report);
const DEFAULT = { proxy: 'system', proxyUrl: '', bypass: '', systemCerts: false };
await t.ev(`window.gitNexus.setNetworkSettings(JSON.parse(${lit(JSON.stringify(DEFAULT))}))`);
await t.ev(`localStorage.setItem('gitnexus.locale', 'pt-BR'); localStorage.setItem('gitnexus.autoFetch', '0'); localStorage.removeItem('gitnexus.theme')`);
await t.ev('location.reload()');
await t.until(`document.querySelector('.core')`, 15000);
await sleep(700);

// ---- o proxy simulado e um repositório com remotos HTTP que não existem ----------------------------------------------------------------------------------
const seen = [];
const proxy = await new Promise((resolve) => {
  const s = createServer((req, res) => {
    seen.push(req.url);
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('nada aqui');
  });
  s.listen(0, '127.0.0.1', () => resolve({ s, addr: `127.0.0.1:${s.address().port}` }));
});
const root = tmpRoot('gn-rede-');
const repo = mkRepo(root, 'repo');
git(repo, 'remote', 'add', 'origin', 'http://git.exemplo.test/time/app.git');
git(repo, 'remote', 'add', 'interno', 'http://git.empresa.test/time/app.git');
/** Um `git fetch --all` pelo app (o worker com as variáveis da rede): o que chegou ao proxy. Falhar é o esperado: os remotos não existem. */
const fetchAll = async () => {
  const before = seen.length;
  await t.ev(`window.gitNexus.fetchRepo(${lit(repo)}, true).then(() => 'ok', (e) => String(e?.message ?? e))`);
  await sleep(200);
  return seen.slice(before);
};

// ---- ajudas -------------------------------------------------------------------------------------------------------------------------------------------
const PAGE = '.core__pane:not([style*="display: none"]) [data-testid="settings-page"]';
const openNetwork = async () => {
  await t.key(',', 2);
  await t.until(`document.querySelector(${lit(PAGE)})`, 8000);
  await t.ev(`document.querySelector('[data-section="network"]').click()`);
  await t.until(`document.querySelector('[data-testid="settings-network"]')`, 5000);
  await sleep(400);
};
const view = () =>
  t.ev(`(() => {
    const q = (s) => document.querySelector(s);
    const hint = (id) => q('[data-setting="' + id + '"] .sd__hint')?.textContent.replace(/\\s+/g, ' ').trim() ?? null;
    return {
      mode: q('[data-testid="net-proxy"] [aria-checked="true"]')?.textContent.trim() ?? null,
      modes: [...document.querySelectorAll('[data-testid="net-proxy"] .gn-seg__opt')].map((b) => b.textContent.trim()).join('|'),
      proxyHint: hint('net-proxy'),
      url: q('[data-testid="net-proxy-url"]')?.value ?? null,
      bypass: q('[data-testid="net-bypass"]')?.value ?? null,
      certs: q('[data-testid="net-certs"]')?.checked ?? null,
      certsHint: q('[data-setting="net-certs"] + .sd__hint')?.textContent.trim() ?? null,
      rate: q('[data-testid="net-rate"]')?.textContent.trim() ?? null,
      rateHint: hint('net-rate'),
      status: q('[data-testid="net-status"]')?.textContent.trim() ?? '',
      error: q('[data-testid="net-error"]')?.textContent.trim() ?? '',
      focus: document.activeElement?.dataset?.testid ?? null,
    };
  })()`);
const pickMode = async (label) => {
  await t.ev(`[...document.querySelectorAll('[data-testid="net-proxy"] .gn-seg__opt')].find((b) => b.textContent.trim() === ${lit(label)}).click()`);
  await sleep(400);
};
const setField = async (testid, text) => {
  await t.ev(`(() => { const i = document.querySelector('[data-testid="${testid}"]'); i.focus(); i.value = ''; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await t.send('Input.insertText', { text });
  await sleep(100);
};
const apply = async () => {
  await t.ev(`document.querySelector('[data-testid="net-apply"]').click()`);
  await sleep(500);
};
const saved = () => t.ev(`window.gitNexus.networkSettings().then((s) => s.settings)`);

// ---- 1. a seção e o padrão ---------------------------------------------------------------------------------------------------------------------------
await openNetwork();
t.check('a seção "Rede da empresa" está no menu, depois das contas', (await t.ev(`[...document.querySelectorAll('.sd [role="tab"]')].map((x) => x.dataset.section).join('|')`)).includes('|accounts|network|conflicts|') && (await t.ev(`document.getElementById('sd-sec-title').textContent.trim()`)) === 'Rede da empresa');
const v0 = await view();
t.check(
  'padrão: proxy do sistema (aqui, direto), sem campos do manual, certificados públicos e limite de pedidos automático',
  v0.modes === 'Do sistema (PAC)|Manual|Sem proxy' && v0.proxyHint === 'Usado pelo Git e pelas chamadas aos provedores. O sistema indica agora: conexão direta.' && v0.url === null && v0.certs === false && v0.rate === 'automático' && v0.rateHint === 'O app espera quando o provedor pede e mostra até quando.' && /^Confia nos certificados instalados no|^Confia nos certificados das Chaves/.test(v0.certsHint ?? ''),
  v0,
);
t.check('o Git sem proxy do app: o fetch não passa pelo proxy simulado', (await fetchAll()).length === 0);
await t.shot('rede-padrao');

// ---- 2. proxy manual: recusas e o aceito -----------------------------------------------------------------------------------------------------------------
await pickMode('Manual');
const v1 = await view();
t.check('Manual sem endereço ainda: os campos aparecem, o foco vai ao endereço e nada é gravado', v1.url === '' && v1.bypass === '' && v1.focus === 'net-proxy-url' && (await saved()).proxy === 'system', v1);
await apply();
t.check('Aplicar sem endereço: diz o que falta', /Informe o endereço do proxy/.test((await view()).error));
await setField('net-proxy-url', 'http://ana:segredo@proxy:8080');
await apply();
const v2 = await view();
t.check('endereço com usuário e senha é recusado (o app não guarda senha de proxy)', /Sem usuário e senha/.test(v2.error) && (await saved()).proxy === 'system', v2);
await setField('net-proxy-url', proxy.addr);
await setField('net-bypass', 'localhost, http://x');
await apply();
t.check('exceção inválida é recusada', /Exceção inválida/.test((await view()).error));
await setField('net-bypass', 'localhost, *.empresa.test');
await t.ev(`document.querySelector('[data-testid="net-bypass"]').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))`);
await sleep(600);
const v3 = await view();
const s3 = await saved();
t.check('Enter aplica: gravado já normalizado (http://), com as exceções, e a confirmação aparece', s3.proxy === 'manual' && s3.proxyUrl === `http://${proxy.addr}` && s3.bypass === 'localhost, *.empresa.test' && v3.url === `http://${proxy.addr}` && /^Rede aplicada/.test(v3.status) && !v3.error, { v3, s3 });
await t.shot('rede-manual');

const viaProxy = await fetchAll();
t.check('o Git do app passa pelo proxy: o fetch chegou ao proxy simulado com o endereço do remoto', viaProxy.some((u) => u.startsWith('http://git.exemplo.test/time/app.git/info/refs')), viaProxy);
t.check('as exceções vão direto: o remoto em *.empresa.test não passa pelo proxy', viaProxy.every((u) => !u.includes('empresa.test')), viaProxy);
t.check('o .gitconfig do repositório não ganhou proxy (vale só para o app)', git(repo, 'config', '--local', '--list').includes('http.proxy') === false);

// ---- 3. sem proxy e os certificados ----------------------------------------------------------------------------------------------------------------------
await pickMode('Sem proxy');
const v4 = await view();
t.check('"Sem proxy" grava na hora e esconde os campos; o endereço manual fica guardado', (await saved()).proxy === 'none' && (await saved()).proxyUrl === `http://${proxy.addr}` && v4.url === null && /^Rede aplicada/.test(v4.status), v4);
t.check('sem proxy: o fetch não passa mais pelo proxy', (await fetchAll()).length === 0);
await pickMode('Manual');
t.check('voltar ao Manual com endereço guardado aplica na hora', (await saved()).proxy === 'manual' && (await view()).url === `http://${proxy.addr}`);
await t.ev(`document.querySelector('[data-testid="net-certs"]').click()`);
await sleep(500);
t.check('marcar "Certificados da empresa" grava sem mexer no proxy', (await saved()).systemCerts === true && (await saved()).proxy === 'manual' && (await view()).certs === true);

// ---- 4. a escolha volta com a página e a busca -----------------------------------------------------------------------------------------------------------
await t.ev('location.reload()');
await t.until(`document.querySelector('.core')`, 15000);
await sleep(700);
await openNetwork();
const v5 = await view();
t.check('depois de recarregar: Manual, o endereço, as exceções e os certificados continuam', v5.url === `http://${proxy.addr}` && v5.bypass === 'localhost, *.empresa.test' && v5.certs === true, v5);
const search = async (q) => {
  await t.ev(`(() => { const i = document.querySelector('[data-testid="settings-search"]'); i.value = ${lit(q)}; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await sleep(300);
};
await search('pac');
t.check('a busca "pac" acha o proxy da empresa', (await t.count('[data-result="net-proxy"]')) === 1);
await search('certificate');
t.check('a busca em inglês "certificate" acha os certificados', (await t.count('[data-result="net-certs"]')) === 1);
await t.ev(`document.querySelector('[data-result="net-certs"]').click()`);
await sleep(400);
t.check('o resultado leva à seção e ao campo', (await t.ev(`document.activeElement?.dataset?.testid ?? ''`)) === 'net-certs' && (await t.count('[data-testid="settings-network"]')) === 1);

// ---- 5. em inglês e o tema claro -------------------------------------------------------------------------------------------------------------------------
await t.ev(`localStorage.setItem('gitnexus.theme', 'light'); localStorage.setItem('gitnexus.locale', 'en'); location.reload()`);
await t.until(`document.querySelector('.core')`, 15000);
await sleep(700);
await openNetwork();
const en = await view();
t.check(
  'em inglês: "Company network", os modos e as linhas traduzidos',
  (await t.ev(`document.getElementById('sd-sec-title').textContent.trim()`)) === 'Company network' && en.modes === 'System (PAC)|Manual|No proxy' && en.rate === 'automatic' && en.proxyHint === 'Used by Git and by the calls to the providers.',
  en,
);
await t.shot('rede-claro-en');

// ---- volta ao padrão ---------------------------------------------------------------------------------------------------------------------------------
await t.ev(`window.gitNexus.setNetworkSettings(JSON.parse(${lit(JSON.stringify(DEFAULT))}))`);
await t.ev(`localStorage.removeItem('gitnexus.theme'); localStorage.setItem('gitnexus.locale', 'pt-BR')`);
t.check('de volta ao padrão', (await saved()).proxy === 'system');
proxy.s.close();
const appErrors = t.errors().filter((e) => !/favicon|Failed to fetch|ERR_CONNECTION|Failed to load resource|chrome-extension|Could not establish connection/.test(String(e)));
t.check('nenhum erro da interface no console', appErrors.length === 0, appErrors);
t.close();
