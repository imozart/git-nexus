#!/usr/bin/env node
// Testes de interface SEM Electron: serve o renderer compilado (dist/renderer) pelo harness, ligado ao mesmo código de Git do app,
// abre num Chrome/Edge headless e dirige a tela por CDP. Cada arquivo de tests/*.mjs roda com harness e navegador novos (estado limpo).
//
//   pnpm --filter @git-nexus/studio build        # gera dist/renderer
//   pnpm --filter @git-nexus/studio ui-test      # todos os testes
//   pnpm --filter @git-nexus/studio ui-test git-log   # só os que têm "git-log" no nome
//
// Variáveis: CHROME_PATH (navegador), GN_UI_OUT (pasta das capturas de tela), GN_UI_APP_PORT / GN_UI_CDP_PORT,
// GN_UI_SHARD=2/4 (só a parte 2 de 4; é como o CI divide a suíte entre máquinas, ver shard.mjs). GN_WSL_DISTROS=Debian (no Windows) inclui os testes wsl-*.
// No CI, um arquivo que falha é repetido UMA vez (partida a frio de navegador em máquina lenta dá falso negativo); na máquina local, não (ver LIMIT_S).

import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { createWorkDir, killByProfile, killTree, rmDir, sleep, waitFor } from './proc.mjs';
import { parseShard, splitByTime } from './shard.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const studio = resolve(here, '..', '..');
const APP_PORT = Number(process.env.GN_UI_APP_PORT ?? 5199);
const CDP_PORT = Number(process.env.GN_UI_CDP_PORT ?? 9400);
const OUT = process.env.GN_UI_OUT ?? join(tmpdir(), 'gitnexus-ui-tests');
// Limite por arquivo: no CI, folga para máquina lenta e uma repetição; na máquina de quem desenvolve, curto e sem repetir (falhou, falhou).
// GN_UI_TIMEOUT (segundos) e GN_UI_RETRY=1 mudam isso; GN_UI_VERBOSE=1 mostra cada verificação ao vivo, com o tempo. O teste se encerra 10 s antes, com o relatório do que já passou (ver lib.mjs).
const CI = !!process.env.CI;
const LIMIT_S = Number(process.env.GN_UI_TIMEOUT ?? (CI ? 240 : 150));
const RETRY = CI || process.env.GN_UI_RETRY === '1';

// O git bloqueia submódulos a partir de pastas locais (protocol.file) desde 2022; os testes montam submódulos assim. Vale só para os processos
// deste teste (o harness e os testes herdam o ambiente), e soma às variáveis GIT_CONFIG_* que já existirem.
const gitCfg = Number(process.env.GIT_CONFIG_COUNT ?? 0) || 0;
process.env[`GIT_CONFIG_KEY_${gitCfg}`] = 'protocol.file.allow';
process.env[`GIT_CONFIG_VALUE_${gitCfg}`] = 'always';
process.env.GIT_CONFIG_COUNT = String(gitCfg + 1);

function findBrowser() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  ].filter(Boolean);
  const found = candidates.find((p) => existsSync(p));
  if (!found) throw new Error('Nenhum Chrome/Edge encontrado. Defina CHROME_PATH com o caminho do executável.');
  return found;
}

/** Variáveis só de um teste (valem para o harness e para o próprio teste). `search-indice`: a regra de ativação do índice baixa para 100 arquivos, senão a proposta exigiria 50 mil. */
const TEST_ENV = { 'search-indice.mjs': { GN_INDEX_RULE: '{"files":100}' } };

/** Roda um arquivo de teste com harness e navegador novos. Devolve `{ ok, checks, lines }`. */
async function runOne({ file, work, harness, dist, browser }) {
  const data = mkdtempSync(join(work, 'data-'));
  const profile = mkdtempSync(join(work, 'profile-'));
  const detached = process.platform !== 'win32';
  const env = { ...process.env, ...(TEST_ENV[file] ?? {}) };
  const server = spawn(process.execPath, [harness, dist, data, String(APP_PORT)], { stdio: 'ignore', detached, env });
  let chrome;
  try {
    await waitFor(`http://127.0.0.1:${APP_PORT}/`, 'harness');
    chrome = spawn(
      browser,
      [
        '--headless=new',
        `--remote-debugging-port=${CDP_PORT}`,
        `--user-data-dir=${profile}`,
        '--window-size=1500,900',
        '--no-first-run',
        '--disable-gpu',
        // nada de baixar componentes e extensões do navegador: cada teste usa um perfil novo, então o Edge baixava tudo de novo (1,3 GB em 4 minutos) e, morto no
        // meio, deixava sobras na pasta temporária do sistema
        '--disable-background-networking',
        '--disable-component-update',
        '--disable-component-extensions-with-background-pages',
        '--disable-default-apps',
        '--disable-extensions',
        '--no-default-browser-check',
        // movimento reduzido: um teste que age logo depois de uma troca não pega a animação no meio. Quem testa movimento liga com Emulation.setEmulatedMedia
        '--force-prefers-reduced-motion',
        ...(process.env.CI ? ['--no-sandbox'] : []),
        `http://127.0.0.1:${APP_PORT}/`,
      ],
      { stdio: 'ignore', detached },
    );
    await waitFor(`http://127.0.0.1:${CDP_PORT}/json/version`, 'navegador (CDP)');

    const r = await new Promise((done) => {
      const p = spawn(process.execPath, [join(here, 'tests', file), OUT], { env: { ...env, GN_UI_BUDGET_MS: String((LIMIT_S - 10) * 1000) }, stdio: ['ignore', 'pipe', 'pipe'] });
      let out = '';
      let err = '';
      p.stdout.on('data', (d) => (out += d));
      p.stderr.on('data', (d) => {
        err += d;
        if (process.env.GN_UI_VERBOSE === '1') process.stdout.write(d); // o progresso ao vivo, com o tempo de cada verificação
      });
      const timer = setTimeout(() => {
        p.kill('SIGKILL');
        err += `\nTempo esgotado (${LIMIT_S} s).`;
      }, LIMIT_S * 1000);
      p.on('close', (code) => {
        clearTimeout(timer);
        done({ code, out, err });
      });
    });

    let report = {};
    try {
      report = JSON.parse(r.out.slice(r.out.indexOf('{')));
    } catch {
      /* sem relatório: o teste quebrou antes de terminar */
    }
    const checks = Object.keys(report).length;
    const bad = Object.entries(report).filter(([, v]) => v !== 'OK');
    const lines = bad.map(([k, v]) => `    ✘ ${k}: ${v}`);
    if (r.code !== 0 || bad.length || !checks) {
      const tail = (checks ? r.err : `${r.out}\n${r.err}`).trim().split('\n').filter((l) => !l.startsWith('· ')).slice(-8);
      lines.push(...tail.filter(Boolean).map((l) => '    ' + l));
    }
    return { ok: r.code === 0 && !bad.length && checks > 0, checks, lines };
  } catch (e) {
    return { ok: false, checks: 0, lines: [`    ${e instanceof Error ? e.message : e}`] };
  } finally {
    killTree(chrome);
    killByProfile(profile); // o navegador de verdade não é o PID do lançador (ver proc.mjs)
    killTree(server);
    await sleep(800);
    rmDir(profile); // já agora, sem esperar o fim da execução inteira
  }
}

async function main() {
  const dist = join(studio, 'dist', 'renderer');
  if (!existsSync(join(dist, 'index.html'))) throw new Error('dist/renderer não existe: rode `pnpm --filter @git-nexus/studio build` antes.');
  const filter = process.argv[2];
  // "nome.mjs" roda só aquele arquivo; sem a extensão, todos os que têm o trecho no nome
  // `wsl-*`: só com uma distribuição WSL disponível (GN_WSL_DISTROS, no Windows); fora disso nem entram na lista (#318)
  const wsl = process.platform === 'win32' && !!process.env.GN_WSL_DISTROS;
  const all = readdirSync(join(here, 'tests'))
    .filter((f) => f.endsWith('.mjs') && (!filter || (filter.endsWith('.mjs') ? f === filter : f.includes(filter))) && (wsl || !f.startsWith('wsl-')))
    .sort();
  if (!all.length) throw new Error(`Nenhum teste combina com "${filter}".`);
  const shard = parseShard(process.env.GN_UI_SHARD);
  const tests = shard ? splitByTime(all, shard.total)[shard.index - 1].files : all;
  if (!tests.length) throw new Error(`A parte ${shard.index}/${shard.total} ficou sem testes: há só ${all.length} arquivo(s).`);

  const work = createWorkDir('gn-ui-'); // o TEMP desta execução fica dentro dela e some no fim (ver proc.mjs)
  // A configuração global do Git de quem roda os testes nunca é lida nem escrita: um teste que grave no escopo global (a seção Git das configurações, por
  // exemplo) escreve numa cópia de exemplo, que some no fim. Nas imagens da documentação, o nome e o e-mail de quem grava também não aparecem.
  const gitConfig = join(work, 'gitconfig-exemplo');
  writeFileSync(gitConfig, ['[user]', 'name = Ana Souza', 'email = ana@example.com', ''].join('\n'));
  process.env.GIT_CONFIG_GLOBAL = gitConfig;
  // o do sistema (o filtro do LFS, o autocrlf) continua valendo; só a gravação da documentação o deixa de fora
  if (process.env.GN_MEDIA === '1') process.env.GIT_CONFIG_NOSYSTEM = '1';
  const harness = join(work, 'harness.mjs');
  await build({
    entryPoints: [join(studio, 'scripts', 'ui-harness', 'server.ts')],
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node24',
    outfile: harness,
    // dependências CommonJS (iconv-lite) pedem módulos do Node com require(): num bundle ESM ele não existe sem isto
    banner: { js: "import { createRequire as __gnRequire } from 'node:module'; const require = __gnRequire(import.meta.url);" },
    logLevel: 'warning',
  });
  const browser = findBrowser();
  mkdirSync(OUT, { recursive: true });
  console.log(`Navegador: ${browser}\nCapturas em: ${OUT}\n`);
  if (shard) console.log(`Parte ${shard.index} de ${shard.total}: ${tests.length} de ${all.length} arquivos.\n`);

  let failed = 0;
  for (const file of tests) {
    const t0 = Date.now();
    let r = await runOne({ file, work, harness, dist, browser });
    if (!r.ok && RETRY) {
      console.log(`↻ ${file} falhou; repetindo uma vez (partida a frio dá falso negativo)`);
      for (const l of r.lines) console.log(l); // o motivo da 1ª tentativa também importa: uma falha que só a repetição esconde é instabilidade
      r = await runOne({ file, work, harness, dist, browser });
    }
    console.log(`${r.ok ? '✔' : '✘'} ${file} (${r.checks} verificações, ${Math.round((Date.now() - t0) / 1000)} s)`);
    for (const l of r.lines) console.log(l);
    if (!r.ok) failed++;
  }
  console.log(failed ? `\n${failed} de ${tests.length} arquivo(s) de teste falharam.` : `\nTodos os ${tests.length} arquivos de teste passaram.`);
  process.exit(failed ? 1 : 0);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
