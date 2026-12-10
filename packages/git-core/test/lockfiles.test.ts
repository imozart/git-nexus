// Lockfiles em conflito (issue #304). A parte pura (reconhecer, montar o comando, limpar o ambiente) sempre; com Git de verdade, a regeneração roda o
// gerenciador que estiver instalado (npm, pnpm, yarn) e pula com aviso o que não estiver. As dependências são pastas locais (`file:`): nada vai à rede.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import {
  acceptLockfile,
  cleanEnv,
  declaredManager,
  detectLockfile,
  findExecutable,
  formatCommand,
  getLockfilePlan,
  parseMajor,
  regenerateArgs,
  regenerateLockfile,
  runGit,
} from '../src/index.js';

const dirs: string[] = [];
afterAll(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));
const g = (cwd: string, ...a: string[]) => runGit(cwd, a, { check: false });

describe('reconhecer o lockfile', () => {
  it('pelo nome, com o manifesto na mesma pasta', () => {
    expect(detectLockfile('pnpm-lock.yaml')).toMatchObject({ manager: 'pnpm', manifestPath: 'package.json', dir: '' });
    expect(detectLockfile('apps/web/package-lock.json')).toMatchObject({ manager: 'npm', manifestPath: 'apps/web/package.json', dir: 'apps/web' });
    expect(detectLockfile('a\\b\\yarn.lock')).toMatchObject({ manager: 'yarn', path: 'a/b/yarn.lock' });
    expect(detectLockfile('composer.lock')?.manifest).toBe('composer.json');
    expect(detectLockfile('Cargo.lock')?.manifest).toBe('Cargo.toml');
    expect(detectLockfile('poetry.lock')?.manifest).toBe('pyproject.toml');
    expect(detectLockfile('Gemfile.lock')?.bin).toBe('bundle');
    expect(detectLockfile('src/lock.ts')).toBeNull();
    expect(detectLockfile('package.json')).toBeNull();
  });

  it('o packageManager do package.json diz o gerenciador e a versão', () => {
    expect(declaredManager('{"packageManager":"pnpm@12.18.0+sha512.abc"}')).toEqual({ name: 'pnpm', version: '12.18.0', major: 12 });
    expect(declaredManager('{"packageManager":"yarn@4.1.0"}')?.major).toBe(4);
    expect(declaredManager('{}')).toBeNull();
    expect(declaredManager('não é json')).toBeNull();
    expect(parseMajor('Composer version 2.7.1 2024-02-09')).toBe(2);
    expect(parseMajor('cargo 1.80.0 (376290515 2024-07-16)')).toBe(1);
    expect(parseMajor('')).toBeNull();
    const t0 = Date.now();
    expect(parseMajor('9'.repeat(50_000))).toBeNull(); // saída enorme sem ponto: responde na hora
    expect(Date.now() - t0).toBeLessThan(200);
  });
});

describe('o comando', () => {
  it('nunca roda script de instalação e regenera só o lockfile', () => {
    expect(regenerateArgs('pnpm', 12)).toEqual(expect.arrayContaining(['--lockfile-only', '--ignore-scripts']));
    expect(regenerateArgs('npm', 11)).toEqual(expect.arrayContaining(['--package-lock-only', '--ignore-scripts']));
    expect(regenerateArgs('yarn', 4)).toEqual(['install', '--mode', 'update-lockfile']);
    expect(regenerateArgs('yarn', 1)).toContain('--ignore-scripts');
    expect(regenerateArgs('composer', 2)).toEqual(expect.arrayContaining(['--lock', '--no-install', '--no-scripts', '--no-plugins']));
    expect(formatCommand('pnpm', regenerateArgs('pnpm', 12))).toBe('pnpm install --lockfile-only --ignore-scripts --prefer-offline');
    expect(formatCommand('a b', ['c"d', 'e\\f', 'g'])).toBe('"a b" "c\\"d" "e\\\\f" g'); // aspas e barra invertida escapadas
  });

  it('o ambiente vai sem tokens nem senhas, e com os scripts desligados', () => {
    const env = cleanEnv({ PATH: '/bin', HOME: '/h', NPM_TOKEN: 'x', GITHUB_TOKEN: 'x', NODE_AUTH_TOKEN: 'x', COMPOSER_AUTH: 'x', CARGO_REGISTRY_TOKEN: 'x', DB_PASSWORD: 'x', CI: 'true', AWS_SECRET_ACCESS_KEY: 'x' });
    expect(env.PATH).toBe('/bin');
    expect(env.HOME).toBe('/h');
    for (const k of ['NPM_TOKEN', 'GITHUB_TOKEN', 'NODE_AUTH_TOKEN', 'COMPOSER_AUTH', 'CARGO_REGISTRY_TOKEN', 'DB_PASSWORD', 'AWS_SECRET_ACCESS_KEY', 'CI']) expect(env[k]).toBeUndefined();
    expect(env.npm_config_ignore_scripts).toBe('true');
  });

  it('acha o executável no PATH e devolve null quando não há', () => {
    expect(findExecutable('gitnexus-nao-existe-xyz')).toBeNull();
    expect(findExecutable('node')).toBeTruthy();
  });
});

/** Repositório com um projeto Node em `web/`: libs locais a, b e c; main acrescenta b e outro acrescenta c, e o lockfile entra em conflito. */
async function nodeRepo(manager: 'npm' | 'pnpm' | 'yarn', lockfile: string, install: string[], sub = 'web'): Promise<string | null> {
  const exe = findExecutable(manager);
  if (!exe) return null;
  const r = mkdtempSync(join(tmpdir(), `gitnexus-lock-${manager}-`));
  dirs.push(r);
  await g(r, 'init', '-b', 'main');
  for (const [k, v] of [['user.email', 't@e.com'], ['user.name', 'T'], ['commit.gpgsign', 'false'], ['core.autocrlf', 'false']]) await g(r, 'config', k!, v!);
  const web = sub ? join(r, sub) : r;
  for (const lib of ['a', 'b', 'c']) {
    mkdirSync(join(web, 'libs', lib), { recursive: true });
    writeFileSync(join(web, 'libs', lib, 'package.json'), JSON.stringify({ name: `lib-${lib}`, version: '1.0.0' }, null, 2) + '\n');
  }
  writeFileSync(join(r, '.gitignore'), 'node_modules/\n');
  const pkg = (deps: string[]) => JSON.stringify({ name: 'web', version: '1.0.0', private: true, dependencies: Object.fromEntries(deps.map((d) => [`lib-${d}`, `file:./libs/${d}`])) }, null, 2) + '\n';
  const lock = async (deps: string[], msg: string) => {
    writeFileSync(join(web, 'package.json'), pkg(deps));
    const { spawnSync } = await import('node:child_process');
    const res = spawnSync(exe, install, { cwd: web, shell: process.platform === 'win32', encoding: 'utf8', env: cleanEnv(process.env) });
    if (res.status !== 0) throw new Error(`${manager} falhou: ${res.stderr || res.stdout}`);
    await g(r, 'add', '-A');
    await g(r, 'commit', '-m', msg);
  };
  await lock(['a'], 'base');
  await g(r, 'checkout', '-b', 'outro');
  await lock(['a', 'c'], 'acrescenta c');
  await g(r, 'checkout', 'main');
  await lock(['a', 'b'], 'acrescenta b');
  await g(r, 'merge', 'outro');
  const unmerged = (await g(r, 'ls-files', '--unmerged')).stdout;
  if (!unmerged.includes(sub ? `${sub}/${lockfile}` : lockfile)) throw new Error(`o lockfile não ficou em conflito: ${unmerged}`);
  return r;
}

const MANAGERS = [
  { manager: 'npm', lockfile: 'package-lock.json', install: ['install', '--package-lock-only', '--ignore-scripts', '--no-audit', '--no-fund'] },
  { manager: 'pnpm', lockfile: 'pnpm-lock.yaml', install: ['install', '--lockfile-only', '--ignore-scripts'] },
  { manager: 'yarn', lockfile: 'yarn.lock', install: ['install', '--ignore-scripts', '--non-interactive'] },
] as const;

describe.each(MANAGERS)('regenerar o lockfile do $manager (Git de verdade)', ({ manager, lockfile, install }) => {
  const present = !!findExecutable(manager);
  if (!present) {
    it.skip(`${manager} não está instalado nesta máquina: a regeneração não foi testada`, () => undefined);
    return;
  }

  it('com o manifesto em conflito, pede para resolver o manifesto primeiro e não roda nada', async () => {
    const r = (await nodeRepo(manager, lockfile, [...install]))!;
    const plan = (await getLockfilePlan(r, `web/${lockfile}`))!;
    expect(plan).toMatchObject({ manager, manifestPath: 'web/package.json', manifestPending: true, available: true, dir: 'web' });
    const res = await regenerateLockfile(r, `web/${lockfile}`, 'theirs');
    expect(res).toMatchObject({ ok: false, reason: 'manifest' });
    expect(readFileSync(join(r, 'web', lockfile), 'utf8')).toContain('<<<<<<<'); // nada mudou
  }, 120_000);

  it('depois do manifesto resolvido, o lockfile regenerado tem as dependências dos dois lados e continua em conflito até ser aceito', async () => {
    const r = (await nodeRepo(manager, lockfile, [...install]))!;
    const pkg = JSON.parse((await g(r, 'show', ':2:web/package.json')).stdout);
    pkg.dependencies['lib-c'] = 'file:./libs/c';
    writeFileSync(join(r, 'web', 'package.json'), JSON.stringify(pkg, null, 2) + '\n');
    await g(r, 'add', 'web/package.json');
    const plan = (await getLockfilePlan(r, `web/${lockfile}`))!;
    expect(plan.manifestPending).toBe(false);
    const res = await regenerateLockfile(r, `web/${lockfile}`, 'theirs');
    expect(res.ok, res.output).toBe(true);
    expect(res.command).toBe(plan.command);
    const text = readFileSync(join(r, 'web', lockfile), 'utf8');
    expect(text).not.toContain('<<<<<<<');
    for (const lib of ['lib-a', 'lib-b', 'lib-c']) expect(text).toContain(lib);
    expect(res.added).toBeGreaterThan(0); // partiu do lado "deles" (sem b) e ganhou o b
    expect(res.diff).toContain('lib-b');
    expect((await g(r, 'ls-files', '--unmerged', '--', `web/${lockfile}`)).stdout).not.toBe(''); // ainda em conflito: nada marcado sozinho
    expect(await acceptLockfile(r, `web/${lockfile}`)).toBe(true);
    expect((await g(r, 'ls-files', '--unmerged')).stdout).toBe('');
  }, 180_000);

  it('com o lockfile na raiz do repositório (a pasta de trabalho é a própria raiz)', async () => {
    const r = (await nodeRepo(manager, lockfile, [...install], ''))!;
    const pkg = JSON.parse((await g(r, 'show', ':2:package.json')).stdout);
    pkg.dependencies['lib-c'] = 'file:./libs/c';
    writeFileSync(join(r, 'package.json'), JSON.stringify(pkg, null, 2) + '\n');
    await g(r, 'add', 'package.json');
    expect((await getLockfilePlan(r, lockfile))!).toMatchObject({ dir: '', manifestPath: 'package.json', manifestPending: false });
    const res = await regenerateLockfile(r, lockfile, 'ours');
    expect(res.ok, res.output).toBe(true);
    const text = readFileSync(join(r, lockfile), 'utf8');
    for (const lib of ['lib-a', 'lib-b', 'lib-c']) expect(text).toContain(lib);
  }, 180_000);
});

describe('segurança e orientação (Git de verdade, sem gerenciador)', () => {
  async function cargoRepo(): Promise<string> {
    const r = mkdtempSync(join(tmpdir(), 'gitnexus-lock-x-'));
    dirs.push(r);
    await g(r, 'init', '-b', 'main');
    for (const [k, v] of [['user.email', 't@e.com'], ['user.name', 'T'], ['commit.gpgsign', 'false']]) await g(r, 'config', k!, v!);
    writeFileSync(join(r, 'Cargo.toml'), '[package]\nname = "x"\n');
    writeFileSync(join(r, 'Cargo.lock'), 'versão 1\n');
    await g(r, 'add', '-A');
    await g(r, 'commit', '-m', 'base');
    await g(r, 'checkout', '-b', 'outro');
    writeFileSync(join(r, 'Cargo.lock'), 'versão do outro\n');
    await g(r, 'commit', '-am', 'outro');
    await g(r, 'checkout', 'main');
    writeFileSync(join(r, 'Cargo.lock'), 'versão da main\n');
    await g(r, 'commit', '-am', 'main');
    await g(r, 'merge', 'outro');
    return r;
  }

  it('o caminho de fora do repositório é recusado: nada roda fora dele', async () => {
    const r = await cargoRepo();
    await expect(getLockfilePlan(r, '../fora/package-lock.json')).rejects.toThrow();
    await expect(regenerateLockfile(r, '../../package-lock.json', 'ours')).rejects.toThrow();
    await expect(getLockfilePlan(r, join(tmpdir(), 'package-lock.json'))).rejects.toThrow();
  });

  it('sem o gerenciador instalado, orienta (comando para copiar) e não marca como resolvido', async () => {
    if (findExecutable('cargo')) return; // máquina com cargo: o caso "sem gerenciador" não se monta aqui
    const r = await cargoRepo();
    const plan = (await getLockfilePlan(r, 'Cargo.lock'))!;
    expect(plan).toMatchObject({ manager: 'cargo', available: false, version: null, command: 'cargo update --workspace' });
    const res = await regenerateLockfile(r, 'Cargo.lock', 'ours');
    expect(res).toMatchObject({ ok: false, reason: 'missing' });
    expect(readFileSync(join(r, 'Cargo.lock'), 'utf8')).toContain('<<<<<<<'); // o disco não mudou
    expect(await acceptLockfile(r, 'Cargo.lock')).toBe(false); // com marcador, não marca
    expect((await g(r, 'ls-files', '--unmerged')).stdout).not.toBe('');
  });

  it('a política do time pode proibir a regeneração', async () => {
    const r = await cargoRepo();
    expect((await getLockfilePlan(r, 'Cargo.lock', { allowed: false }))!.blockedByPolicy).toBe(true);
    expect(await regenerateLockfile(r, 'Cargo.lock', 'ours', { allowed: false })).toMatchObject({ ok: false, reason: 'policy' });
  });

  it('arquivo que não é lockfile: sem plano', async () => {
    const r = await cargoRepo();
    expect(await getLockfilePlan(r, 'Cargo.toml')).toBeNull();
    expect(await acceptLockfile(r, 'Cargo.toml')).toBe(false);
  });
});
