// Primeiro uso em etapas (#422, parte 1). Aparece só sem nada guardado (o harness marca como já visto, exceto aqui: gitnexus.testNoSeed).
// Confere: o diálogo modal com as etapas à esquerda (atual, feitas, por vir) e o foco no título de cada etapa; Idioma e tema (troca na hora e
// grava); Git encontrado (versão e caminho); Seu time (sozinho; entrar por arquivo; entrar pelo endereço de um repositório, que é clonado antes;
// erro que diz o que houve e deixa na etapa); voltar por uma etapa feita; pular; Esc e o X fecham tudo e não volta; reabrir pelas Configurações;
// quem atualiza de uma versão anterior não vê; inglês e tema claro.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { connect, git, lit, sleep, tmpRoot } from '../lib.mjs';

const OUT = process.argv[2];
const report = {};
process.on('exit', () => console.log(JSON.stringify(report, null, 2)));
const t = await connect(OUT, report);

const reload = async () => {
  // espera a página NOVA (a marca some com o recarregamento), não o .core da antiga que ainda está descarregando
  await t.ev('window.__gnMarker = 1; location.reload()');
  await t.until(`window.__gnMarker === undefined && document.querySelector('.core')`, 30000);
  await sleep(800);
};
const clear = () => t.ev(`localStorage.setItem('gitnexus.testNoSeed', '1'); localStorage.removeItem('gitnexus.locale'); localStorage.removeItem('gitnexus.localeAsked'); localStorage.removeItem('gitnexus.theme')`);
const ls = (k) => t.ev(`localStorage.getItem('${k}')`);
const open = () => t.ev(`!!document.querySelector('[data-testid="first-run"]')`);
const view = () =>
  t.ev(`(() => {
    const d = document.querySelector('[data-testid="first-run"]');
    if (!d) return null;
    const box = d.closest('[role="dialog"]');
    return {
      step: d.dataset.step, count: d.querySelector('[data-testid="first-run-count"]').textContent.trim(),
      title: document.getElementById(box.getAttribute('aria-labelledby'))?.textContent.trim(),
      described: !!document.getElementById(box.getAttribute('aria-describedby'))?.textContent.trim(),
      marks: [...d.querySelectorAll('[data-testid="first-run-step"]')].map((li) => li.dataset.mark + ':' + li.textContent.replace(/\\s+/g, ' ').trim()),
      current: d.querySelector('[aria-current="step"]')?.textContent.replace(/\\s+/g, ' ').trim(),
      focus: document.activeElement?.hasAttribute('data-fr-title') ?? false,
      next: d.querySelector('[data-testid="first-run-next"]').textContent.trim(), nextOff: d.querySelector('[data-testid="first-run-next"]').disabled,
      back: !!d.querySelector('[data-testid="first-run-back"]'),
    };
  })()`);
const click = async (id) => {
  await t.ev(`document.querySelector('[data-testid="${id}"]').click()`);
  await sleep(350);
};
const type = (sel, v) => t.ev(`(() => { const i = document.querySelector('${sel}'); i.value = ${lit(v)}; i.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
const teams = () => t.ev('window.gitNexus.getTeams()');

// os times de teste: um arquivo numa pasta e um repositório (bare) que tem o arquivo na raiz
const root = tmpRoot('gn-fr-');
const teamFile = (name) => JSON.stringify({ app: 'gitnexus', kind: 'team', version: 1, name, groups: [{ name: 'Backend', repos: ['https://github.com/exemplo-org/api.git'] }], accounts: [{ host: 'github.com', org: 'exemplo-org' }] }, null, 2);
const cfg = join(root, 'cfg-pagamentos');
mkdirSync(cfg);
writeFileSync(join(cfg, '.gitnexus-time.json'), teamFile('Pagamentos'));
const src = join(root, 'times-src');
mkdirSync(src);
git(src, 'init', '-q', '-b', 'main');
git(src, 'config', 'user.name', 'T');
git(src, 'config', 'user.email', 't@e.com');
writeFileSync(join(src, '.gitnexus-time.json'), teamFile('Plataforma'));
git(src, 'add', '.');
git(src, 'commit', '-qm', 'chore: arquivo do time');
const bare = join(root, 'times.git');
git(root, 'clone', '-q', '--bare', src, bare);
const cloneTo = join(root, 'clones');
mkdirSync(cloneTo);

// ---- 1. quem chega vê o primeiro uso, como diálogo modal com as etapas -----------------------------------------------------------------
await clear();
await reload();
t.check('sem nada guardado, o primeiro uso aparece', await open());
const v1 = await view();
t.check('é um diálogo modal com título e explicação ligados, e o fundo inerte', !!v1?.title && v1.described && (await t.ev(`document.getElementById('app').hasAttribute('inert')`)), v1);
t.check('as etapas à esquerda: Idioma e tema (atual); Git encontrado, Seu time, Contas e Repositórios (por vir)', v1?.marks.join('|') === 'current:1 Idioma e tema|todo:2 Git encontrado|todo:3 Seu time|todo:4 Contas|todo:5 Repositórios' || v1?.marks.join('|') === 'current:1 Language and theme|todo:2 Git found|todo:3 Your team|todo:4 Accounts|todo:5 Repositories', v1);
t.check('o foco começa no título da etapa', v1?.focus, v1);

// ---- 2. Idioma e tema --------------------------------------------------------------------------------------------------------------------
await t.ev(`document.querySelector('[data-testid="first-run-locale"][value="pt-BR"]').click()`);
await sleep(400);
const v2 = await view();
t.check('escolher Português troca a interface na hora e grava', v2?.title === 'Bem-vindo ao GitNexus' && v2.count === 'Primeiro uso · 1 de 5' && (await ls('gitnexus.locale')) === 'pt-BR', v2);
await t.ev(`[...document.querySelectorAll('[data-testid="first-run-theme"] button, [data-testid="first-run-theme"] [role="radio"]')].find((b) => b.textContent.trim() === 'Claro').click()`);
await sleep(300);
t.check('escolher Claro troca o tema na hora e grava', (await t.ev(`document.documentElement.dataset.theme`)) === 'light' && (await ls('gitnexus.theme')) === 'light');
await t.shot('first-run-idioma');

// ---- 3. Git encontrado ---------------------------------------------------------------------------------------------------------------------
await click('first-run-next');
const v3 = await view();
const gitText = await t.text('[data-testid="first-run-git"]');
t.check('Git encontrado: a versão e o caminho do executável', v3?.step === 'git' && /Git \d+\.\d+.* encontrado/.test(gitText ?? '') && /git/i.test(gitText ?? ''), gitText);
t.check('a etapa anterior fica marcada como feita, e o foco vai para o título novo', v3?.marks[0]?.startsWith('done:') && v3.marks[1]?.startsWith('current:') && v3.focus, v3);
// voltar por uma etapa feita (na coluna)
await t.ev(`document.querySelectorAll('[data-testid="first-run-step"] button')[0].click()`);
await sleep(300);
t.check('clicar numa etapa feita volta para ela', (await view())?.step === 'look');
t.check('as etapas por vir não dão para abrir antes', (await t.ev(`document.querySelectorAll('[data-testid="first-run-step"] button')[2].disabled`)) === true);
await click('first-run-next');
await click('first-run-next');

// ---- 4. Seu time: erro, depois entrar pelo arquivo -------------------------------------------------------------------------------------------
const v4 = await view();
t.check('Seu time: "Entrar num time" já vem marcado, e Continuar espera o arquivo', v4?.step === 'team' && v4.nextOff && v4.next === 'Continuar' && (await t.ev(`document.querySelector('[data-testid="first-run-join"]').checked`)), v4);
await t.shot('first-run-time');
await type('[data-testid="first-run-where"]', join(root, 'nao-existe'));
await click('first-run-next');
await t.until(`document.querySelector('[data-testid="first-run-error"]') || !document.querySelector('[data-testid="first-run"]')`, 8000);
t.check('um caminho que não tem o arquivo: o erro diz o que houve e a janela fica na etapa', (await open()) && (await view())?.step === 'team' && !!(await t.text('[data-testid="first-run-error"]')), await t.text('[data-testid="first-run-error"]'));
await type('[data-testid="first-run-where"]', cfg);
await click('first-run-next');
await t.until(`document.querySelector('[data-testid="first-run"]')?.dataset.step === 'accounts'`, 10000);
const st1 = await teams();
t.check('com a pasta do arquivo: entra no time, passa a usá-lo e segue para Contas', (await view())?.step === 'accounts' && st1.teams.some((x) => x.name === 'Pagamentos' && x.id === st1.active), st1.teams.map((x) => x.name));
await click('first-run-skip');
await click('first-run-skip');
t.check('"Pular e terminar" na última etapa fecha e conta como visto', !(await open()) && (await ls('gitnexus.localeAsked')) === '1');
await reload();
t.check('depois de terminar, não volta sozinho', !(await open()));

// ---- 5. reabrir pelas Configurações; entrar pelo endereço de um repositório ------------------------------------------------------------------
await t.ev(`document.querySelector('[data-testid="settings-open"]').click()`);
await t.until(`document.querySelector('[data-testid="settings-first-run"]')`, 5000);
await click('settings-first-run');
await t.until(`document.querySelector('[data-testid="first-run"]')`, 5000);
t.check('Configurações > Geral > "Abrir o primeiro uso" reabre na primeira etapa', (await view())?.step === 'look');
await click('first-run-next');
await click('first-run-next');
t.check('com um time em uso, a etapa diz em qual time você está', /Pagamentos/.test((await t.text('[data-testid="first-run-joined"]')) ?? ''));
// sair do time pela API, para entrar no outro pelo endereço
await t.ev(`(async () => { const s = await window.gitNexus.getTeams(); for (const x of s.teams) await window.gitNexus.removeTeam(x.id); })()`);
await reload();
await t.ev(`document.querySelector('[data-testid="settings-open"]').click()`);
await t.until(`document.querySelector('[data-testid="settings-first-run"]')`, 5000);
await click('settings-first-run');
await click('first-run-next');
await click('first-run-next');
const url = pathToFileURL(bare).href;
await type('[data-testid="first-run-where"]', url);
await sleep(200);
t.check('um endereço de repositório pede a pasta onde clonar (e Continuar espera por ela)', (await t.count('[data-testid="first-run-clone-to"]')) === 1 && (await view())?.nextOff);
await type('[data-testid="first-run-clone-to"]', cloneTo);
await sleep(200);
await click('first-run-next');
await t.until(`document.querySelector('[data-testid="first-run"]')?.dataset.step === 'accounts'`, 30000);
await click('first-run-close');
const st2 = await teams();
t.check('pelo endereço: clona o repositório do time e entra no time', st2.teams.some((x) => x.name === 'Plataforma' && x.id === st2.active), st2.teams.map((x) => x.name + ':' + x.source.path));

// ---- 6. sozinho, pular e fechar ----------------------------------------------------------------------------------------------------------------
await clear();
await reload();
await click('first-run-skip');
await click('first-run-skip');
t.check('"Pular" passa a etapa sem mudar nada', (await view())?.step === 'team');
await click('first-run-solo');
t.check('"Usar sozinho": Continuar já vale, sem arquivo', (await view())?.nextOff === false);
await click('first-run-next');
await click('first-run-next');
await click('first-run-next');
t.check('"Usar sozinho", depois Contas e Repositórios, e Concluir fecha', !(await open()) && (await ls('gitnexus.localeAsked')) === '1');
await clear();
await reload();
await t.key('Escape');
await sleep(400);
t.check('Esc fecha tudo e conta como visto', !(await open()) && (await ls('gitnexus.localeAsked')) === '1');
await clear();
await reload();
await click('first-run-close');
t.check('o X fecha tudo e conta como visto', !(await open()) && (await ls('gitnexus.localeAsked')) === '1' && (await ls('gitnexus.locale')) === null);
await reload();
t.check('depois de fechar, não volta sozinho', !(await open()));

// ---- 7. quem atualiza não vê; inglês e tema claro -------------------------------------------------------------------------------------------
await clear();
await t.ev(`localStorage.setItem('gitnexus.locale', 'en')`);
await reload();
t.check('com o idioma já guardado (quem atualiza), o primeiro uso não aparece', !(await open()));
await t.ev(`localStorage.removeItem('gitnexus.localeAsked'); localStorage.setItem('gitnexus.theme', 'light')`);
await t.ev(`localStorage.removeItem('gitnexus.locale')`);
await reload();
await t.ev(`document.querySelector('[data-testid="first-run-locale"][value="en"]').click()`);
await sleep(300);
await click('first-run-next');
await click('first-run-next');
const en = await view();
t.check('em inglês: "How will you use GitNexus?", "3 of 5", botão "Continue"', en?.title === 'How will you use GitNexus?' && en.count === 'First run · 3 of 5' && en.next === 'Continue', en);
await t.shot('first-run-claro-en');
await click('first-run-close');

await t.ev(`localStorage.removeItem('gitnexus.testNoSeed'); localStorage.removeItem('gitnexus.locale'); localStorage.removeItem('gitnexus.theme')`);
const appErrors = t.errors().filter((e) => !/favicon|Failed to fetch|ERR_CONNECTION|Failed to load resource|chrome-extension|Could not establish connection/.test(String(e)));
t.check('nenhum erro da interface no console', appErrors.length === 0, appErrors);
t.close();
