// Caixa de pull requests (#417), contra um GitHub e um GitLab simulados (servidores locais que imitam as APIs, como em ferramentas-prs-ci.mjs).
// Sem conta: a tela diz o que ligar. Com as contas: os PRs/MRs de todos os repositórios, sem repetir o de dois clones do mesmo projeto, em
// "Para eu revisar", "Meus" e "Do time"; os números e os filtros da lateral (provedor, CI falhou, com conflito); os selos; "Exibir"; o teclado;
// o título leva ao repositório, na ferramenta de PRs, com o PR escolhido; tema claro.
import { createServer } from 'node:http';
import { connect, git, lit, mkRepo, sleep, tmpRoot } from '../lib.mjs';

const OUT = process.argv[2];
const report = {};
process.on('exit', () => console.log(JSON.stringify(report, null, 2)));
const t = await connect(OUT, report);
await t.ev(`localStorage.setItem('gitnexus.locale', 'pt-BR'); localStorage.setItem('gitnexus.autoFetch', '0'); localStorage.removeItem('gitnexus.prInbox')`);

// ---- os provedores simulados ------------------------------------------------------------------------------------------------------------------------------
let gh = '';
let gl = '';
const hits = [];
const sha = (c) => c.repeat(40);
const recent = (min) => new Date(Date.now() - min * 60_000).toISOString();
const pull = (proj, number, title, author, c, over = {}) => ({
  number, title, user: { login: author }, state: 'open', draft: false, head: { ref: `b${number}`, sha: sha(c) }, base: { ref: 'main' },
  html_url: `http://${gh}/${proj}/pull/${number}`, created_at: recent(600), updated_at: recent(30), mergeable: true, mergeable_state: 'clean', requested_reviewers: [], ...over,
});
const PULLS = {
  'dono/api-pagamentos': [
    pull('dono/api-pagamentos', 41, 'fix: timeout do gateway', 'bruno', 'b', { requested_reviewers: [{ login: 'ana' }], updated_at: recent(30) }),
    pull('dono/api-pagamentos', 39, 'feat(checkout): Pix com QR', 'ana', 'c', { mergeable: false, mergeable_state: 'dirty', updated_at: recent(1500) }),
  ],
  'dono/api-pedidos': [
    pull('dono/api-pedidos', 42, 'feat(relatorios): filtro por região', 'ana', 'a', { updated_at: recent(5) }),
    pull('dono/api-pedidos', 12, 'chore: novo bucket de logs', 'davi', 'e', { draft: true, updated_at: recent(4000) }),
  ],
};
const REVIEWS = { 41: [], 39: [{ user: { login: 'beto' }, state: 'CHANGES_REQUESTED' }], 42: [{ user: { login: 'carla' }, state: 'APPROVED' }], 12: [] };
const RUNS = { a: 'success', b: null, c: 'failure', e: 'none' };
const ghServer = createServer((req, res) => {
  const u = req.url;
  hits.push(`gh ${u}`);
  const send = (data, status = 200) => {
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(data));
  };
  if (req.headers.authorization !== 'Bearer tok-gh') return send({ message: 'Bad credentials' }, 401);
  if (u === '/api/v3/user') return send({ login: 'ana' });
  const m = /^\/api\/v3\/repos\/(dono\/[\w-]+)\/(.*)$/.exec(u);
  if (!m) return send({ message: 'Not Found' }, 404);
  const [, proj, rest] = m;
  const list = PULLS[proj] ?? [];
  if (rest.startsWith('pulls?')) return send(list);
  const pr = /^pulls\/(\d+)(\/reviews)?/.exec(rest);
  if (pr) return pr[2] ? send(REVIEWS[pr[1]] ?? []) : send(list.find((p) => String(p.number) === pr[1]) ?? {});
  const cr = /^commits\/(\w)\w*\/check-runs/.exec(rest);
  if (cr) {
    const st = RUNS[cr[1]];
    if (st === 'none') return send({ check_runs: [] });
    return send({ check_runs: [{ name: 'build', status: st ? 'completed' : 'in_progress', conclusion: st, html_url: `http://${gh}/run` }] });
  }
  if (/^commits\/\w+\/status$/.test(rest)) return send({ statuses: [] });
  return send({ message: 'Not Found' }, 404);
});
const glServer = createServer((req, res) => {
  const u = req.url;
  hits.push(`gl ${u}`);
  const send = (data, status = 200) => {
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(data));
  };
  if (req.headers['private-token'] !== 'tok-gl') return send({ message: '401 Unauthorized' }, 401);
  const p = '/api/v4/projects/grupo%2Floja-web';
  if (u === '/api/v4/user') return send({ username: 'ana' });
  const mr = { iid: 77, title: 'feat: frete grátis acima de R$ 199', author: { username: 'carla' }, state: 'opened', draft: false, source_branch: 'feat/frete', target_branch: 'main', sha: sha('f'), reviewers: [{ username: 'ana' }, { username: 'davi' }], web_url: `http://${gl}/grupo/loja-web/-/merge_requests/77`, created_at: recent(3000), updated_at: recent(1400) };
  if (u.startsWith(`${p}/merge_requests?`)) return send([mr]);
  if (u === `${p}/merge_requests/77`) return send({ ...mr, has_conflicts: false, detailed_merge_status: 'mergeable', head_pipeline: { id: 5, status: 'success' } });
  if (u === `${p}/merge_requests/77/approvals`) return send({ approved_by: [{ user: { username: 'davi' } }] });
  if (u === `${p}/merge_requests/77/reviewers`) return send([{ user: { username: 'ana' }, state: 'unreviewed' }, { user: { username: 'davi' }, state: 'unreviewed' }]);
  return send({ message: '404 Not Found' }, 404);
});
await new Promise((r) => ghServer.listen(0, '127.0.0.1', r));
await new Promise((r) => glServer.listen(0, '127.0.0.1', r));
gh = `127.0.0.1:${ghServer.address().port}`;
gl = `127.0.0.1:${glServer.address().port}`;
process.on('exit', () => {
  ghServer.close();
  glServer.close();
});

const root = tmpRoot('gn-caixa-');
const mk = (name, remote) => {
  const d = mkRepo(root, name, { files: { 'a.txt': 'a\n' } });
  git(d, 'config', 'core.fsmonitor', 'false');
  if (remote) git(d, 'remote', 'add', 'origin', remote);
  return d;
};
const R1 = mk('api-pagamentos', `http://${gh}/dono/api-pagamentos.git`);
const R1b = mk('api-pagamentos-copia', `http://${gh}/dono/api-pagamentos.git`); // o mesmo projeto em outra pasta: os PRs não se repetem
const R2 = mk('api-pedidos', `http://${gh}/dono/api-pedidos.git`);
const R3 = mk('loja-web', `http://${gl}/grupo/loja-web.git`);
mk('rascunhos', null); // sem remoto: fica de fora sem erro

for (const r of [R1, R1b, R2, R3]) await t.ev(`window.gitNexus.addRepositoryPath(${lit(r)})`);
await t.ev(`window.gitNexus.addRepositoryPath(${lit(root + '/rascunhos')})`);
await t.ev('location.reload()');
await t.until(`document.querySelectorAll('li.repo').length >= 5`, 20000);
await t.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
const P = '.core__pane:not([style*="display: none"]) ';
const q = (body) => t.ev(`(() => { ${body} })()`);

// ---- sem conta: o que ligar --------------------------------------------------------------------------------------------------------------------------------
// os dois servidores ainda são desconhecidos (o endereço é um IP): primeiro o app pergunta o tipo; com o tipo dito, pede a conta
await t.ev(`document.querySelector('[data-nav="prs"]').click()`);
t.check('a barra da esquerda abre a caixa e "Pull requests" vira a área atual', !!(await t.until(`document.querySelector(${lit(P + '[data-testid="pr-inbox"]')}) && document.querySelector('[data-nav="prs"]').getAttribute('aria-current') === 'page'`, 10000)));
await t.until(`document.querySelector(${lit(P + '[data-testid="prx-setup"]')})`, 20000);
const unknown = await t.ev(`[...document.querySelectorAll(${lit(P + '[data-testid="prx-setup-unknown"]')})].map((x) => x.textContent.replace(/\\s+/g, ' ').trim())`);
t.check('host desconhecido: a tela pede para dizer se é GitHub ou GitLab', unknown.length === 2 && unknown.every((x) => /diga se é GitHub ou GitLab/.test(x)), unknown);
await t.ev(`window.gitNexus.hostingSaveToken(${lit(R1)}, 'tok-gh', 'github')`);
await t.ev(`window.gitNexus.hostingRemoveToken(${lit(R1)})`); // fica o tipo (GitHub), sai a conta
await t.ev(`window.gitNexus.hostingSaveToken(${lit(R3)}, 'tok-gl', 'gitlab')`);
await t.ev(`window.gitNexus.hostingRemoveToken(${lit(R3)})`);
const before = hits.length;
await t.ev(`document.querySelector(${lit(P + '[data-testid="prx-refresh"]')}).click()`);
await t.until(`document.querySelectorAll(${lit(P + '[data-testid="prx-setup-host"]')}).length === 2`, 20000);
const setup = await t.ev(`({ title: document.querySelector(${lit(P + '[data-testid="prx-setup"] h2')})?.textContent.trim(), hosts: [...document.querySelectorAll(${lit(P + '[data-testid="prx-setup-host"]')})].map((x) => x.textContent.replace(/\\s+/g, ' ').trim()) })`);
t.check('sem conta, a tela explica o que ligar: cada servidor, quantos repositórios e "Conectar"', setup.title === 'Conecte uma conta para ver os pull requests' && setup.hosts.some((x) => x.includes(gh) && /3 repositórios/.test(x) && /Conectar/.test(x)) && setup.hosts.some((x) => x.includes(gl) && /um repositório/.test(x)), setup);
t.check('sem conta, nenhum pedido sai para os provedores', hits.length === before, hits.slice(before));
await t.shot('caixa-sem-conta');
// "Conectar" leva a um repositório do servidor, na ferramenta de PRs, onde o token é informado
await t.ev(`document.querySelector(${lit(P + `[data-testid="prx-connect"][data-host="${gh}"]`)}).click()`);
t.check('"Conectar" abre um repositório do servidor na ferramenta de PRs', !!(await t.until(`document.querySelector(${lit(P + '[role="tab"][data-tool="hosting"][aria-selected="true"]')})`, 15000)));

// ---- com as contas ----------------------------------------------------------------------------------------------------------------------------------------
await t.ev(`window.gitNexus.hostingSaveToken(${lit(R1)}, 'tok-gh', 'github')`);
await t.ev(`window.gitNexus.hostingSaveToken(${lit(R3)}, 'tok-gl', 'gitlab')`);
await t.ev(`document.querySelector('[data-nav="prs"]').click()`);
await t.ev(`document.querySelector(${lit(P + '[data-testid="prx-refresh"]')}).click()`);
await t.until(`document.querySelectorAll(${lit(P + '[data-testid="prx-row"]')}).length === 5`, 30000);
await sleep(300);
const rows = () =>
  t.ev(`[...document.querySelectorAll(${lit(P + '[data-testid="prx-row"]')})].map((r) => ({ group: r.closest('[data-group]').dataset.group, title: r.querySelector('[data-testid="prx-open"]').textContent.trim(), sub: [...r.querySelector('.px__sub').children].map((c) => c.textContent.trim()).join(' '), ci: r.querySelector('[data-testid="prx-ci"]')?.textContent.trim(), review: r.querySelector('[data-testid="prx-review"]')?.textContent.trim() ?? '', ext: r.querySelector('[data-testid="prx-external"]').getAttribute('aria-label') }))`);
const all = await rows();
t.check('junta os PRs/MRs de todos os repositórios, sem repetir os do clone (5, não 7)', all.length === 5, all);
const order = await t.ev(`[...document.querySelectorAll(${lit(P + '[data-testid="prx-section"]')})].map((s) => s.dataset.group + ':' + s.querySelectorAll('[data-testid="prx-row"]').length + ':' + s.querySelector('h2').textContent.replace(/\\s+/g, ' ').trim())`);
t.check('seções Para eu revisar, Meus e Do time, com o número de cada', order.join('|') === 'review:2:Para eu revisar 2|mine:2:Meus 2|team:1:Do time 1', order);
const by = (title) => all.find((r) => r.title.startsWith(title)) ?? {};
t.check('pedido a mim e ainda sem revisão minha: "sua revisão" (GitHub e GitLab)', by('fix: timeout').group === 'review' && by('fix: timeout').review === 'sua revisão' && by('feat: frete').group === 'review', all.map((r) => [r.title, r.group, r.review]));
t.check('selos de CI: rodando, falhou, passou e sem CI', by('fix: timeout').ci === 'CI rodando' && by('feat(checkout)').ci === 'CI falhou' && by('feat(relatorios)').ci === 'CI passou' && by('chore:').ci === 'sem CI', all.map((r) => [r.title, r.ci]));
t.check('selos de revisão: mudanças pedidas, aprovado e rascunho', by('feat(checkout)').review === 'mudanças pedidas' && by('feat(relatorios)').review === 'aprovado' && by('chore:').review === 'rascunho', all.map((r) => [r.title, r.review]));
t.check('cada linha diz o projeto, o número, o autor e quando', /^api-pedidos · #42 · ANana · há 5 min/.test(by('feat(relatorios)').sub) && /^loja-web · !77 · CAcarla · há 23 h/.test(by('feat: frete').sub), all.map((r) => r.sub));
t.check('o conflito com a base aparece na linha', /conflito com a base/.test(by('feat(checkout)').sub));
t.check('"Abrir no GitHub" e "Abrir no GitLab" com nome acessível', by('fix: timeout').ext === 'Abrir no GitHub' && by('feat: frete').ext === 'Abrir no GitLab');
const side = await t.ev(`[...document.querySelectorAll(${lit(P + '.px__side .gn-btn')})].map((b) => [...b.querySelectorAll('span')].map((s) => s.textContent.trim()).join(' '))`);
t.check('a lateral conta a caixa inteira: grupos, provedores e situação', side.join('|') === `Todos 5|Para eu revisar 2|Meus 2|Do time 1|${gh} 4|${gl} 1|CI falhou 1|Com conflito 1`, side);
await t.shot('caixa-prs');

// ---- filtros ----------------------------------------------------------------------------------------------------------------------------------------------
const titles = async () => (await rows()).map((r) => r.title.split(':')[0]);
const click = (sel) => t.ev(`document.querySelector(${lit(P + sel)}).click()`);
await click('[data-testid="prx-group-mine"]');
await sleep(150);
t.check('"Meus": só os que eu abri, numa seção só', (await titles()).join() === 'feat(relatorios),feat(checkout)' && (await t.count(P + '[data-testid="prx-section"]')) === 1);
t.check('o filtro escolhido fica marcado (aria-pressed)', (await t.ev(`document.querySelector(${lit(P + '[data-testid="prx-group-mine"]')}).getAttribute('aria-pressed')`)) === 'true');
await click('[data-testid="prx-group-all"]');
await click(`[data-testid="prx-host"][data-host="${gl}"]`);
await sleep(150);
t.check('por provedor: só o GitLab', (await titles()).join() === 'feat');
await click(`[data-testid="prx-host"][data-host="${gl}"]`);
await click('[data-testid="prx-ci-failed"]');
await sleep(150);
t.check('"CI falhou"', (await titles()).join() === 'feat(checkout)');
await click('[data-testid="prx-ci-failed"]');
await click('[data-testid="prx-conflict"]');
await click('[data-testid="prx-group-review"]');
await sleep(150);
t.check('filtros juntos sem nada: a tela diz que não há PR com esses filtros', /Nenhum PR com esses filtros/.test(await t.ev(`document.querySelector(${lit(P + '[data-testid="prx-empty"]')})?.textContent ?? ''`)));
await click('[data-testid="prx-conflict"]');
await click('[data-testid="prx-group-all"]');

// ---- Exibir ------------------------------------------------------------------------------------------------------------------------------------------------
await click('[data-testid="prx-display"]');
t.check('"Exibir" abre um popover e o foco vai para a primeira opção', (await t.ev(`document.activeElement?.dataset.testid`)) === 'prx-drafts');
await click('[data-testid="prx-drafts"]');
await sleep(150);
t.check('sem rascunhos', (await rows()).length === 4);
await click('[data-testid="prx-separate"]');
await sleep(150);
t.check('sem separar: uma lista só, do mais recente ao mais antigo', (await t.count(P + '[data-testid="prx-section"]')) === 1 && (await titles()).join() === 'feat(relatorios),fix,feat,feat(checkout)', await titles());
await t.key('Escape');
await sleep(100);
t.check('Esc fecha o "Exibir" e o foco volta ao botão', (await t.ev(`document.activeElement?.dataset.testid`)) === 'prx-display' && !(await t.ev(`!!document.querySelector(${lit(P + '[data-testid="prx-display-pop"]')}).getClientRects().length`)));
t.check('as escolhas do "Exibir" ficam guardadas', (await t.ev(`localStorage.getItem('gitnexus.prInbox')`)) === '{"drafts":false,"separate":false}');
await t.ev(`localStorage.removeItem('gitnexus.prInbox')`);
await click('[data-testid="prx-display"]');
await click('[data-testid="prx-drafts"]');
await click('[data-testid="prx-separate"]');
await t.key('Escape');

// ---- teclado ----------------------------------------------------------------------------------------------------------------------------------------------
await t.ev(`document.querySelector(${lit(P + '[data-testid="prx-open"]')}).focus()`);
await t.key('ArrowDown');
await t.key('ArrowDown');
t.check('setas andam entre os PRs (inclusive de uma seção para a outra)', /^feat\(relatorios\)/.test(await t.ev(`document.activeElement?.textContent.trim()`)), await t.ev(`document.activeElement?.textContent.trim()`));
await t.key('End');
t.check('End vai ao último', /^chore:/.test(await t.ev(`document.activeElement?.textContent.trim()`)));

// ---- abrir no app -----------------------------------------------------------------------------------------------------------------------------------------
await t.ev(`[...document.querySelectorAll(${lit(P + '[data-testid="prx-open"]')})].find((b) => /Pix com QR/.test(b.textContent)).click()`);
const det = await t.until(`document.querySelector(${lit(P + '[data-testid="hp-detail"]')})?.textContent.includes('Pix com QR')`, 20000);
t.check('o título leva ao repositório, na ferramenta de PRs, com o PR escolhido', !!det && (await t.ev(`document.querySelector('[data-nav="prs"]').getAttribute('aria-current')`)) === null);
await t.ev(`document.querySelector('[data-nav="prs"]').click()`);
await sleep(300);
t.check('voltar à caixa mantém a lista', (await t.count(P + '[data-testid="prx-row"]')) === 5);

// ---- estreito ----------------------------------------------------------------------------------------------------------------------------------------------
await t.send('Emulation.setDeviceMetricsOverride', { width: 780, height: 800, deviceScaleFactor: 1, mobile: false });
await sleep(400);
t.check('estreito: os filtros vão para cima da lista', (await q(`const s = document.querySelector(${lit(P + '.px__side')}).getBoundingClientRect(); const m = document.querySelector(${lit(P + '.px__main')}).getBoundingClientRect(); return m.top >= s.bottom - 1`)) === true);
await t.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });

// ---- tema claro -------------------------------------------------------------------------------------------------------------------------------------------
await t.ev(`localStorage.setItem('gitnexus.theme', 'light'); location.reload()`);
await t.until(`document.querySelector('[data-nav="prs"]')`, 20000);
await t.ev(`document.querySelector('[data-nav="prs"]').click()`);
await t.until(`document.querySelectorAll(${lit(P + '[data-testid="prx-row"]')}).length === 5`, 30000);
await sleep(400);
t.check('tema claro: a caixa com os selos', (await t.count(P + '[data-testid="prx-ci"]')) === 5);
await t.shot('caixa-prs-claro');
await t.ev(`localStorage.setItem('gitnexus.theme', 'dark')`);

const errs = t.errors().filter((e) => !/favicon|Failed to fetch|ERR_CONNECTION|Failed to load resource|chrome-extension|Could not establish connection|asynchronous response/.test(String(e)));
t.check('nenhum erro da interface no console', errs.length === 0, errs);
t.close();
