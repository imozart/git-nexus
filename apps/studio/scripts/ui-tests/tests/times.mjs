// Times e espaços de trabalho (#409), com Git de verdade e dois times: entrar num time pelo arquivo (pela tela Times e pela pasta do repositório
// do time); trocar de time pelo seletor do alto (a tela inicial passa a mostrar só os repositórios do time, com aviso; os grupos são os do time;
// voltar a Pessoal devolve tudo como estava); a política do time no painel de commit e na barra de status de um repositório do time sem
// .gitnexus.json, e a do repositório quando ele tem o seu; a tela Times mostra grupos (nesta máquina ou "Clonar", que abre o diálogo com o
// endereço), política, contas e pessoas; arquivo com token é recusado com o motivo em texto; mudar o arquivo e "Atualizar" aplica a mudança;
// exportar grava o arquivo sem token; teclado e leitor de tela na lista; tema claro.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { connect, git, lit, mkRepo, sleep, tmpRoot } from '../lib.mjs';

const OUT = process.argv[2];
const report = {};
process.on('exit', () => console.log(JSON.stringify(report, null, 2)));
const t = await connect(OUT, report);
await t.ev(`localStorage.setItem('gitnexus.locale', 'pt-BR')`);
await t.ev(`localStorage.setItem('gitnexus.autoFetch', '0')`);

const root = tmpRoot('gn-times-');
const mk = (name, url) => {
  const r = mkRepo(root, name);
  if (url) git(r, 'remote', 'add', 'origin', url);
  return r;
};
const api = mk('api-pedidos', 'https://github.com/pagamentos-org/api-pedidos.git');
const web = mk('loja-web', 'git@github.com:pagamentos-org/loja-web.git'); // ssh no clone, https no arquivo: o mesmo repositório
const dados = mk('painel-dados', 'https://gitlab.com/dados/painel-dados.git');
writeFileSync(join(dados, '.gitnexus.json'), JSON.stringify({ commit: { types: ['feat', 'fix', 'chore'] } })); // o do repositório vence
git(dados, 'add', '.');
git(dados, 'commit', '-qm', 'chore: política do repositório');
const notas = mk('anotacoes', null); // só de Pessoal
for (const r of [api, web, dados, notas]) await t.ev(`window.gitNexus.addRepositoryPath(${lit(r)})`);

const pagFile = (extra = {}) => ({
  app: 'gitnexus',
  kind: 'team',
  version: 1,
  name: 'Pagamentos',
  description: 'Pedidos, checkout e Pix.',
  groups: [
    { name: 'Backend', repos: [{ name: 'api-pedidos', url: 'https://github.com/pagamentos-org/api-pedidos.git' }, { name: 'gateway-pix', url: 'git@gitlab.empresa.com.br:pagamentos/gateway-pix.git' }] },
    { name: 'Front', repos: ['https://github.com/pagamentos-org/loja-web.git'] },
  ],
  policy: { commit: { types: ['feat', 'fix'], ticketRequired: true, ticketPattern: 'PAG-\\d+' }, branches: { protected: ['release/*'] }, secrets: { mode: 'block' } },
  accounts: [{ host: 'github.com', org: 'pagamentos-org' }, { host: 'gitlab.empresa.com.br', org: 'pagamentos' }],
  people: [{ name: 'Ana Nunes', role: 'Mantenedora' }, { name: 'Bruno Lima', role: 'Dev' }],
  ...extra,
});
const pagDir = join(root, 'cfg-pagamentos');
mkdirSync(pagDir);
const pagPath = join(pagDir, '.gitnexus-time.json');
writeFileSync(pagPath, JSON.stringify(pagFile(), null, 2));
// o segundo time vem de um repositório do time que tem o arquivo na raiz
const dadosCfg = mk('config-dados', null);
writeFileSync(join(dadosCfg, '.gitnexus-time.json'), JSON.stringify({ app: 'gitnexus', kind: 'team', version: 1, name: 'Dados', groups: [{ name: 'Painéis', repos: ['https://gitlab.com/dados/painel-dados.git'] }], policy: { commit: { types: ['docs'] } }, accounts: ['gitlab.com'] }, null, 2));
const bad = join(root, 'cfg-ruim');
mkdirSync(bad);
writeFileSync(join(bad, '.gitnexus-time.json'), JSON.stringify({ app: 'gitnexus', kind: 'team', version: 1, name: 'Vazado', accounts: [{ host: 'github.com', token: 'ghp_0123456789abcdefghijABCDEFGHIJ012345' }] }));

await t.ev('location.reload()');
await t.until(`document.querySelectorAll('li.repo').length === 4`, 20000);
await t.until(`[...document.querySelectorAll('li.repo')].every((r) => !/carregando/i.test(r.textContent))`, 30000);
const names = () => t.ev(`[...document.querySelectorAll('li.repo strong')].map((s) => s.textContent.trim()).sort().join()`);
const setInput = (sel, v) => t.ev(`(() => { const i = document.querySelector(${lit(sel)}); i.value = ${lit(v)}; i.dispatchEvent(new Event('input')); })()`);
const msg = () => t.ev(`document.querySelector('[data-testid="teams-message"]')?.textContent.trim() ?? ''`);
const join_ = async (path) => {
  if (!(await t.ev(`!!document.querySelector('[data-testid="teams-join-path"]')`))) await t.ev(`document.querySelector('[data-testid="teams-join-open"]').click()`);
  await t.until(`document.querySelector('[data-testid="teams-join-path"]')`, 3000);
  await setInput('[data-testid="teams-join-path"]', path);
  await t.ev(`document.querySelector('[data-testid="teams-join-go"]').click()`);
  await sleep(1200);
};

// --- tela Times: Pessoal e entrar num time ---------------------------------------------------------------------------------------------
await t.ev(`document.querySelector('[data-nav="teams"]').click()`);
await t.until(`document.querySelector('[data-testid="teams-view"]')`, 5000);
t.check('a tela Times abre com Pessoal em uso e a opção de criar um time dos seus grupos', !!(await t.ev(`document.querySelector('[data-testid="teams-personal"]')`)) && /Em uso/.test(await t.text('[data-testid="teams-item"][data-team=""]')) && !!(await t.ev(`document.querySelector('[data-testid="teams-new"]')`)));

await join_(bad);
const badMsg = await msg();
t.check('arquivo com token é recusado: o motivo em texto, sem mostrar o token, e nada entra na lista', /token|senha/i.test(badMsg) && !/ghp_0123/.test(badMsg) && (await t.count('[data-testid="teams-item"]')) === 1 && (await t.ev(`document.querySelector('[data-testid="teams-message"]').getAttribute('role')`)) === 'alert', badMsg);

await join_(pagPath);
await t.until(`document.querySelector('[data-testid="teams-detail"]')`, 8000);
t.check('entrar pelo arquivo: o time aparece em uso, com o aviso', /Pagamentos/.test(await t.text('[data-testid="teams-name"]')) && /entrou no time Pagamentos/.test(await msg()) && /Em uso/.test(await t.text('[data-testid="teams-item"][data-team="pagamentos"]')));
t.check('o seletor do alto passa a dizer Pagamentos', /Time: Pagamentos/.test(await t.ev(`document.querySelector('[data-testid="team-picker"]').getAttribute('aria-label')`)));
const repos = await t.ev(`[...document.querySelectorAll('[data-testid="teams-groups"] [data-repo]')].map((li) => li.dataset.repo + ':' + (li.querySelector('[data-testid="teams-clone"]') ? 'falta' : 'aqui'))`);
t.check('grupos do time: api-pedidos e loja-web (ssh × https) nesta máquina, gateway-pix a clonar', repos.join() === 'api-pedidos:aqui,gateway-pix:falta,loja-web:aqui', repos);
const pol = await t.ev(`[...document.querySelectorAll('[data-testid="teams-policy"] [data-rule]')].filter((x) => x.dataset.on === 'true').map((x) => x.dataset.rule).join()`);
t.check('política do time: tipos, ticket, branches protegidas, segredos e lockfiles', pol === 'types,ticket,branches,secrets,lockfiles', pol);
const acc = await t.ev(`[...document.querySelectorAll('[data-testid="teams-accounts"] [data-host]')].map((x) => x.dataset.host + ':' + /sem conta/.test(x.textContent))`);
t.check('contas do time: só o servidor, sem conta conectada nesta máquina', acc.join() === 'github.com:true,gitlab.empresa.com.br:true', acc);
t.check('pessoas do time com o papel', /Ana Nunes · Mantenedora/.test((await t.text('[data-testid="teams-people"]')).replace(/\s+/g, ' ')));
await t.shot('times-escuro');

await t.ev(`document.querySelector('[data-testid="teams-clone"]').click()`);
await t.until(`document.querySelector('[data-testid="create-clone"] input')`, 5000);
const cloneUrl = await t.ev(`[...document.querySelectorAll('[data-testid="create-clone"] input')].map((i) => i.value).find((v) => v.includes('gateway-pix')) ?? ''`);
t.check('"Clonar" abre o diálogo de clonar da tela inicial já com o endereço do repositório do time', cloneUrl === 'git@gitlab.empresa.com.br:pagamentos/gateway-pix.git', cloneUrl);
await t.key('Escape');
await sleep(300);

// --- tela inicial do time ---------------------------------------------------------------------------------------------------------------
await t.ev(`document.querySelector('[data-nav="repos"]').click()`);
await t.until(`document.querySelector('[data-testid="home-team"]')`, 5000);
t.check('na tela inicial, só os repositórios do time e o aviso de quantos estão aqui', (await names()) === 'api-pedidos,loja-web' && /2 de 3/.test(await t.text('[data-testid="home-team"]')), await names());
await t.ev(`[...document.querySelectorAll('[role="radio"], button')].find((b) => b.textContent.trim() === 'Grupos')?.click()`);
await sleep(600);
const groups = await t.ev(`document.body.innerText`);
t.check('na visão Grupos, os grupos do time (Backend e Front)', /Backend/.test(groups) && /Front/.test(groups));
await t.ev(`[...document.querySelectorAll('[role="radio"], button')].find((b) => b.textContent.trim() === 'Todos')?.click()`);
await sleep(300);

// --- política do time no commit e na barra de status ------------------------------------------------------------------------------------
await t.ev(`[...document.querySelectorAll('li.repo')].find((r) => r.querySelector('strong')?.textContent.trim() === 'api-pedidos').querySelector('.repo__btns button').click()`);
await t.until(`document.querySelector('[data-testid="sb-policy"]')`, 20000);
await t.until(`document.querySelector('[data-testid="commit-policy"]')`, 10000);
const policyName = await t.ev(`document.querySelector('[data-testid="commit-policy"]').getAttribute('aria-label')`);
t.check('repositório do time sem .gitnexus.json: o selo do painel de commit diz que vale a política do time (#412: no nome do selo "Política do time")', /Política do time Pagamentos ativa/.test(policyName) && (await t.text('[data-testid="commit-policy"]')) === 'Política do time', policyName);
t.check('e a barra de status também (Política: Pagamentos)', (await t.text('[data-testid="sb-policy"]')) === 'Política: Pagamentos');
const chips = await t.ev(`[...document.querySelectorAll('.cf .gn-chip, .cf [role="checkbox"]')].map((c) => c.textContent.trim()).filter((x) => /^[a-z]+$/.test(x)).join()`);
t.check('os tipos de commit oferecidos são os do time (feat, fix)', chips === 'feat,fix', chips);
await t.shot('times-commit');

// --- trocar de time pelo seletor --------------------------------------------------------------------------------------------------------
await t.ev(`document.querySelector('[data-nav="teams"]').click()`);
await t.until(`document.querySelector('[data-testid="teams-view"]')`, 5000);
await join_(dadosCfg);
t.check('entrar pela pasta do repositório do time (o arquivo na raiz)', /entrou no time Dados/.test(await msg()));
await t.ev(`document.querySelector('[data-testid="team-picker"]').click()`);
await t.until(`document.querySelector('.ctx')`, 3000);
const menu = await t.ev(`[...document.querySelectorAll('.ctx [role="menuitemcheckbox"]')].map((b) => b.textContent.trim() + ':' + b.getAttribute('aria-checked')).join()`);
t.check('o seletor lista Pessoal e os dois times, com Dados marcado', menu === 'Pessoal:false,Dados:true,Pagamentos:false' || menu === 'Pessoal:false,Pagamentos:false,Dados:true', menu);
await t.ev(`[...document.querySelectorAll('.ctx [role="menuitemcheckbox"]')].find((b) => b.textContent.trim() === 'Pagamentos').click()`);
await sleep(800);
t.check('trocar pelo seletor: em uso Pagamentos', /Time: Pagamentos/.test(await t.ev(`document.querySelector('[data-testid="team-picker"]').getAttribute('aria-label')`)));
// o repositório aberto (api-pedidos) continua com a política do time dele
await t.ev(`document.querySelector('.core__tabs [role="tab"]').click()`);
await t.until(`document.querySelector('[data-testid="sb-policy"]')`, 10000);
t.check('com o time trocado, o repositório aberto segue com a política do time dele', (await t.text('[data-testid="sb-policy"]')) === 'Política: Pagamentos');

// --- o .gitnexus.json do repositório vence --------------------------------------------------------------------------------------------
await t.ev(`document.querySelector('[data-testid="team-picker"]').click()`);
await t.until(`document.querySelector('.ctx')`, 3000);
await t.ev(`[...document.querySelectorAll('.ctx [role="menuitemcheckbox"]')].find((b) => b.textContent.trim() === 'Dados').click()`);
await sleep(800);
await t.ev(`document.querySelector('[data-nav="repos"]').click()`);
await t.until(`document.querySelectorAll('li.repo').length === 1`, 5000);
t.check('time Dados: a tela inicial mostra só painel-dados', (await names()) === 'painel-dados', await names());
await t.ev(`document.querySelector('li.repo .repo__btns button').click()`);
await t.until(`[...document.querySelectorAll('[data-testid="sb-policy"]')].some((e) => e.getClientRects().length)`, 20000);
await sleep(500);
const own = await t.ev(`[...document.querySelectorAll('[data-testid="sb-policy"]')].find((e) => e.getClientRects().length).textContent.trim()`);
t.check('repositório com .gitnexus.json próprio: vale o dele, não o do time', own === 'Política do time', own);

// --- voltar a Pessoal não perde nada --------------------------------------------------------------------------------------------------
await t.ev(`document.querySelector('[data-testid="team-picker"]').click()`);
await t.until(`document.querySelector('.ctx')`, 3000);
await t.ev(`[...document.querySelectorAll('.ctx [role="menuitemcheckbox"]')].find((b) => b.textContent.trim() === 'Pessoal').click()`);
await sleep(800);
await t.ev(`document.querySelector('[data-nav="repos"]').click()`);
await t.until(`document.querySelectorAll('li.repo').length === 4`, 5000);
t.check('de volta a Pessoal: os 4 repositórios e nenhum aviso de time', (await names()) === 'anotacoes,api-pedidos,loja-web,painel-dados' && !(await t.ev(`document.querySelector('[data-testid="home-team"]')`)));

// --- o arquivo mudou: Atualizar aplica -----------------------------------------------------------------------------------------------
writeFileSync(pagPath, JSON.stringify(pagFile({ name: 'Pagamentos e Pix', people: [{ name: 'Ana Nunes', role: 'Mantenedora' }] }), null, 2));
await t.ev(`document.querySelector('[data-nav="teams"]').click()`);
await t.until(`document.querySelector('[data-testid="teams-refresh"]')`, 5000);
await t.ev(`document.querySelector('[data-testid="teams-refresh"]').click()`);
await sleep(1200);
t.check('Recarregar lê o arquivo de novo e diz o que mudou', /mudou/.test(await msg()) && /Pagamentos e Pix/.test(await t.text('[data-testid="teams-item"][data-team="pagamentos"]')), await msg());

// --- exportar ------------------------------------------------------------------------------------------------------------------------
const exp = join(root, 'export');
mkdirSync(exp);
const res = await t.ev(`window.gitNexus.exportTeam(null, ${lit(exp)}, 'Meu time')`);
const out = readFileSync(join(exp, '.gitnexus-time.json'), 'utf8');
t.check('exportar a partir de Pessoal grava o arquivo do time, sem token nem senha', existsSync(res.path) && /"kind": "team"/.test(out) && !/token|password|ghp_/i.test(out), out.slice(0, 200));

// --- teclado e leitor de tela ---------------------------------------------------------------------------------------------------------
await t.ev(`document.querySelector('[data-testid="teams-item"][data-team=""]').focus()`);
await t.key('Tab');
const kb = await t.ev(`({ team: document.activeElement?.dataset.team, current: document.querySelector('[data-testid="teams-item"][data-team=""]').getAttribute('aria-current') })`);
t.check('na lista, o Tab passa de um time ao outro e o escolhido leva aria-current', kb.team !== undefined && kb.team !== '' && kb.current === 'true', kb);
await t.key('Enter');
await sleep(300);
t.check('Enter abre o time no detalhe', !!(await t.ev(`document.querySelector('[data-testid="teams-detail"]')`)));

await t.ev(`document.documentElement.dataset.theme = 'light'`);
await sleep(300);
await t.shot('times-claro');
const appErrors = t.errors().filter((e) => !/favicon|Failed to fetch|ERR_CONNECTION|Failed to load resource|A listener indicated an asynchronous response/.test(String(e)));
t.check('sem erro no console', appErrors.length === 0, appErrors);
t.close();
