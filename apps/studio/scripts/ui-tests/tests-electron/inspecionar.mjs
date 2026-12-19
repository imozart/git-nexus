// #483: na JANELA REAL do Electron, o Inspecionar (DevTools) só abre com "Ferramentas de desenvolvedor" ligada em Configurações › Avançado.
// Desligada (o padrão), Ctrl+Shift+I e F12 não fazem nada e a ponte recusa; ligada, o atalho e a ponte abrem o DevTools (um alvo devtools:// na porta de depuração).
import { get } from 'node:http';
import { connect, git, mkRepo, sleep, tmpRoot } from '../lib.mjs';

const OUT = process.argv[2];
const report = {};
process.on('exit', () => console.log(JSON.stringify(report, null, 2)));
const t = await connect(OUT, report);
const CDP = Number(process.env.GN_UI_CDP_PORT ?? 9400);
// A lista de alvos da porta de depuração, sem keep-alive: um fetch deixava a conexão aberta e o processo do teste caía ao sair (Windows)
const targets = () =>
  new Promise((done, fail) => {
    get({ host: '127.0.0.1', port: CDP, path: '/json', agent: false, headers: { Connection: 'close' } }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (c) => (body += c));
      res.on('end', () => done(JSON.parse(body)));
    }).on('error', fail);
  });
const devtoolsOpen = async () => (await targets()).some((x) => String(x.url).startsWith('devtools://'));
const waitOpen = async (want) => {
  for (let i = 0; i < 20; i++) {
    if ((await devtoolsOpen()) === want) return true;
    await sleep(250);
  }
  return false;
};

await t.ev(`localStorage.setItem('gitnexus.locale', 'pt-BR')`);
const root = tmpRoot('gn-e2e-devtools-');
const repo = mkRepo(root, 'inspecionar', { files: { 'a.txt': 'um\n' } });
t.check('abre um repositório pela ponte real', await t.openRepo(repo, 'inspecionar'));
t.check('o git real responde', git(repo, 'rev-parse', '--abbrev-ref', 'HEAD').trim() === 'main');
await t.ev(`document.body.focus()`);

// desligada (padrão)
t.check('por padrão a opção está desligada', (await t.ev(`localStorage.getItem('gitnexus.devTools')`)) === null);
await t.key('I', 2 | 8);
await t.key('F12');
t.check('desligada: Ctrl+Shift+I e F12 não abrem o Inspecionar', await waitOpen(false));
t.check('desligada: a ponte recusa abrir', (await t.ev(`window.gitNexus.openDevTools()`)) === false);

// ligada pela tela: Configurações › Avançado
await t.ev(`window.gitNexus.setDevTools(true)`);
await t.ev(`document.body.focus()`);
await t.key('I', 2 | 8);
t.check('ligada: Ctrl+Shift+I abre o Inspecionar', await waitOpen(true));
t.check('ligada: a ponte também abre (e não duplica)', (await t.ev(`window.gitNexus.openDevTools()`)) === true);
await t.ev(`window.gitNexus.setDevTools(false)`);
t.check('desligar de novo faz a ponte recusar', (await t.ev(`window.gitNexus.openDevTools()`)) === false);
t.check('nenhum erro no console da janela', t.errors().length === 0, t.errors().slice(0, 3));
t.close();
