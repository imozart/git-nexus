// Central de avisos (#418), com uma central guardada de outra sessão (o formato que o app grava). A tela por dia, os não vistos destacados, o ponto
// na barra da esquerda e na aba, "Marcar tudo como visto", o clique que abre o repositório no selo, as preferências (valem na hora e ficam
// guardadas), o teclado, a tela estreita e o tema claro. Que os avisos de verdade (#313) chegam à central está em notificacoes.mjs.
import { connect, git, lit, mkRepo, sleep, tmpRoot } from '../lib.mjs';

const OUT = process.argv[2];
const report = {};
process.on('exit', () => console.log(JSON.stringify(report, null, 2)));
const t = await connect(OUT, report);

const root = tmpRoot('gn-central-');
const R = mkRepo(root, 'api-pagamentos', { files: { 'a.txt': 'a\n' } });
git(R, 'config', 'core.fsmonitor', 'false');
const R2 = mkRepo(root, 'loja-web', { files: { 'a.txt': 'a\n' } });
await t.ev(`window.gitNexus.addRepositoryPath(${lit(R)})`);
await t.ev(`window.gitNexus.addRepositoryPath(${lit(R2)})`);
const known = await t.ev(`window.gitNexus.getKnownRepositories()`);
const id = (name) => known.find((r) => r.name === name)?.id;
// O relógio da página fica em 12:00 de hoje: os avisos "de minutos atrás" e o silêncio de 2 h nunca mudam de dia, rode o CI a que horas rodar
// (perto da meia-noite o "há 12 min" caía em Ontem e o "até 01:24" ganhava a data).
const noon = new Date();
noon.setHours(12, 0, 0, 0);
const now = noon.getTime();
const clock = await t.send('Page.addScriptToEvaluateOnNewDocument', {
  source: `(() => { const off = ${now - Date.now()}; const R = Date; class D extends R { constructor(...a) { super(...(a.length ? a : [R.now() + off])); } static now() { return R.now() + off; } } window.Date = D; })()`,
});
const day = 86_400_000;
const at = (d, h, m = 0) => { const x = new Date(now - d * day); x.setHours(h, m, 0, 0); return x.getTime(); };
// hoje: 2 não vistos (há 12 e 25 min) e 1 visto; ontem: 2 vistos; uma data antes
const base = (kind, repo, key, when, seen, extra = {}) => ({ kind, repoId: id(repo), repoName: repo, branch: 'main', provider: 'github', pr: 39, key, at: when, seen, ...extra });
const LOG = [
  base('ciFailed', 'api-pagamentos', 'k1', now - 12 * 60_000, false),
  base('approved', 'loja-web', 'k2', now - 25 * 60_000, false, { pr: 42 }),
  base('comment', 'api-pagamentos', 'k3', now - 60 * 60_000, true, { pr: 118 }),
  base('merged', 'loja-web', 'k4', at(1, 16), true, { pr: 40, branch: 'feat/novo-extrato' }),
  base('ciPassed', 'loja-web', 'k5', at(1, 11), true, { afterFailure: true, branch: 'feat/frete', pr: undefined }),
  base('closed', 'api-pagamentos', 'k6', at(5, 9), true, { pr: 7 }),
];
await t.ev(`localStorage.setItem('gitnexus.locale', 'pt-BR'); localStorage.setItem('gitnexus.autoFetch', '0'); localStorage.setItem('gitnexus.ciAlerts', JSON.stringify({ enabled: true })); localStorage.removeItem('gitnexus.ciAlertsQuiet'); localStorage.setItem('gitnexus.ciAlertsLog', ${lit(JSON.stringify(LOG))})`);
await t.ev('location.reload()');
await t.until(`document.querySelectorAll('li.repo').length >= 2`, 20000);
await t.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await sleep(300);

t.check('com avisos não vistos guardados, o ícone de Avisos já abre com o ponto', (await t.count('[data-testid="nav-alerts-dot"]')) === 1);
t.check('o nome do botão diz quantos são', (await t.ev(`document.querySelector('[data-nav="alerts"]').getAttribute('aria-label')`)) === 'Avisos: 2 novos');
t.check('o ícone do app mostra os 2 não vistos', (await t.ev(`window.__attentionCalls.at(-1)?.count`)) === 2, await t.ev(`window.__attentionCalls.at(-1)`));

// ---- a tela --------------------------------------------------------------------------------------------------------------------------------------------------
await t.ev(`document.querySelector('[data-nav="alerts"]').click()`);
await t.until(`document.querySelector('[data-testid="alerts-center"]')`, 5000);
t.check('"Avisos" vira a área atual', (await t.ev(`document.querySelector('[data-nav="alerts"]').getAttribute('aria-current')`)) === 'page');
const days = await t.ev(`[...document.querySelectorAll('[data-testid="alc-day"]')].map((d) => d.querySelector('h2').textContent.trim() + ':' + d.querySelectorAll('[data-testid="alc-item"]').length)`);
t.check('por dia: Hoje, Ontem e a data de antes', days.length === 3 && days[0] === 'Hoje:3' && days[1] === 'Ontem:2' && /:1$/.test(days[2]) && !/Hoje|Ontem/.test(days[2]), days);
const items = await t.ev(`[...document.querySelectorAll('[data-testid="alc-item"]')].map((b) => ({ kind: b.dataset.kind, seen: b.dataset.seen, t: b.querySelector('.alc__t').textContent.trim(), d: b.querySelector('.alc__d').textContent.trim(), w: b.querySelector('.alc__when').textContent.trim(), label: b.getAttribute('aria-label') }))`);
t.check('cada aviso: o título com o repositório e o detalhe (branch e PR)', items[0].t === 'CI falhou: api-pagamentos' && items[0].d === 'Branch main · PR #39' && items[1].t === 'PR aprovado: loja-web', items.slice(0, 2));
t.check('"CI passou" depois de falhar diz isso', items[4].d === 'Depois de ter falhado · Branch feat/frete', items[4]);
t.check('hoje, "há 12 min"; nos outros dias, a hora', items[0].w === 'há 12 min' && items[3].w === '16:00', items.map((x) => x.w));
t.check('os não vistos ficam destacados e o leitor de tela ouve "não visto"', items[0].seen === 'false' && /não visto$/.test(items[0].label) && items[2].seen === 'true' && !/não visto/.test(items[2].label), items.map((x) => x.label));
t.check('o ponto azul dos não vistos', (await t.count('[data-testid="alerts-center"] .alc__dot--on')) === 2);
await t.shot('central-avisos');

// ---- teclado -------------------------------------------------------------------------------------------------------------------------------------------------
await t.ev(`document.querySelector('[data-testid="alc-item"]').focus()`);
await t.key('ArrowDown');
await t.key('ArrowDown');
t.check('setas andam entre os avisos', (await t.ev(`document.activeElement?.dataset.kind`)) === 'comment');
await t.key('End');
t.check('End vai ao último (de outro dia)', (await t.ev(`document.activeElement?.dataset.kind`)) === 'closed');

// ---- clicar abre o repositório no selo e marca como visto ---------------------------------------------------------------------------------------------------
await t.ev(`document.querySelector('[data-testid="alc-item"][data-kind="ciFailed"]').click()`);
t.check('clicar abre o repositório do aviso', !!(await t.until(`document.querySelector('.core__pane:not([style*="display: none"]) [data-testid="repo-views"]') && [...document.querySelectorAll('.core__tabs [role="tab"][aria-selected="true"]')].some((x) => /api-pagamentos/.test(x.textContent))`, 20000)));
await sleep(300);
t.check('o aviso daquele repositório ficou visto; o outro continua', (await t.ev(`document.querySelector('[data-nav="alerts"]').getAttribute('aria-label')`)) === 'Avisos: 1 novo');
await t.ev(`document.querySelector('[data-nav="alerts"]').click()`);
await sleep(300);
t.check('na central, só o de loja-web continua não visto', (await t.ev(`[...document.querySelectorAll('[data-testid="alc-item"][data-seen="false"]')].map((b) => b.dataset.kind).join()`)) === 'approved');

// ---- marcar tudo como visto --------------------------------------------------------------------------------------------------------------------------------
await t.ev(`document.querySelector('[data-testid="alc-mark-all"]').click()`);
await sleep(200);
t.check('"Marcar tudo como visto" apaga os pontos: na central, na barra da esquerda e no ícone do app', (await t.count('[data-testid="alc-item"][data-seen="false"]')) === 0 && (await t.count('[data-testid="nav-alerts-dot"]')) === 0 && (await t.ev(`window.__attentionCalls.at(-1)?.count`)) === 0);
t.check('sem nada novo, o botão fica desligado', (await t.ev(`document.querySelector('[data-testid="alc-mark-all"]').disabled`)) === true);
t.check('e fica guardado', JSON.parse(await t.ev(`localStorage.getItem('gitnexus.ciAlertsLog')`)).every((e) => e.seen));

// ---- preferências: valem na hora e ficam guardadas ---------------------------------------------------------------------------------------------------------
const prefs = () => t.ev(`JSON.parse(localStorage.getItem('gitnexus.ciAlerts'))`);
await t.ev(`document.querySelector('[data-testid="alc-kind-comment"] input').click()`);
await sleep(100);
t.check('desligar "Conversa nova" vale na hora e fica guardado', (await prefs()).kinds.comment === false);
await t.ev(`document.querySelector('[data-testid="alc-passed-after"] input').click()`);
await sleep(100);
t.check('"Só quando tinha falhado antes" também', (await prefs()).passedOnlyAfterFailure === false);
await t.ev(`document.querySelector('[data-testid="alc-quiet-2h"]').click()`);
await sleep(200);
t.check('silenciar por 2 h diz até quando e guarda', /^Em silêncio até 14:0\d\./.test((await t.text('[data-testid="alc-quiet-state"]')) ?? '') && Number(await t.ev(`localStorage.getItem('gitnexus.ciAlertsQuiet')`)) > now + 7_000_000, await t.text('[data-testid="alc-quiet-state"]'));
await t.ev(`document.querySelector('[data-testid="alc-resume"]').click()`);
await sleep(200);
t.check('"Voltar a avisar" desfaz o silêncio', (await t.count('[data-testid="alc-quiet-state"]')) === 0 && (await t.ev(`localStorage.getItem('gitnexus.ciAlertsQuiet')`)) === null);
await t.ev(`document.querySelector('[data-testid="alc-on"] input').click()`);
await sleep(200);
t.check('desligar tudo: a tela avisa e trava os tipos', (await t.count('[data-testid="alc-off"]')) === 1 && (await t.ev(`document.querySelector('[data-testid="alc-kind-ciFailed"] input').disabled`)) === true && (await prefs()).enabled === false);
await t.ev(`document.querySelector('[data-testid="alc-turn-on"]').click()`);
await sleep(300);
t.check('"Ligar os avisos" liga de novo (com o aviso de exemplo do sistema)', (await prefs()).enabled === true && (await t.count('[data-testid="alc-off"]')) === 0 && (await t.ev(`window.__notifyCalls.length`)) >= 1);
await t.ev(`location.reload()`);
await t.until(`document.querySelector('[data-nav="alerts"]')`, 20000);
await t.ev(`document.querySelector('[data-nav="alerts"]').click()`);
await t.until(`document.querySelector('[data-testid="alc-kind-comment"]')`, 5000);
t.check('depois de reabrir, as preferências continuam', (await t.ev(`document.querySelector('[data-testid="alc-kind-comment"] input').checked`)) === false && (await t.ev(`document.querySelector('[data-testid="alc-kind-ciFailed"] input').checked`)) === true);
t.check('e a central também', (await t.count('[data-testid="alc-item"]')) === 6);
t.check('"Exceções por repositório" leva às Configurações', !!(await (async () => {
  await t.ev(`document.querySelector('[data-testid="alc-settings"]').click()`);
  return t.until(`document.querySelector('[data-testid="alerts-on"]')`, 5000);
})()));
await t.key('Escape'); // a página de configurações volta à tela anterior
await sleep(300);

// ---- estreito ----------------------------------------------------------------------------------------------------------------------------------------------
await t.send('Emulation.setDeviceMetricsOverride', { width: 900, height: 800, deviceScaleFactor: 1, mobile: false });
await sleep(400);
t.check('estreito: as preferências vão para baixo da lista', (await t.ev(`(() => { const m = document.querySelector('.alc__main').getBoundingClientRect(); const s = document.querySelector('[data-testid="alc-prefs"]').getBoundingClientRect(); return s.top >= m.bottom - 1; })()`)) === true);
await t.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });

// ---- tema claro -------------------------------------------------------------------------------------------------------------------------------------------
await t.ev(`localStorage.setItem('gitnexus.ciAlertsLog', ${lit(JSON.stringify(LOG))}); localStorage.setItem('gitnexus.theme', 'light'); location.reload()`);
await t.until(`document.querySelector('[data-nav="alerts"]')`, 20000);
await t.ev(`document.querySelector('[data-nav="alerts"]').click()`);
await t.until(`document.querySelectorAll('[data-testid="alc-item"]').length === 6`, 5000);
await sleep(300);
t.check('tema claro: a central com os não vistos', (await t.count('[data-testid="alc-item"][data-seen="false"]')) === 2);
await t.shot('central-avisos-claro');
await t.ev(`localStorage.setItem('gitnexus.theme', 'dark')`);

const errs = t.errors().filter((e) => !/favicon/.test(String(e)));
t.check('nenhum erro da interface no console', errs.length === 0, errs);
await t.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: clock.result.identifier });
t.close();
