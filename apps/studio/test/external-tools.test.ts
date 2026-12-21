import { EventEmitter } from 'node:events';
import { describe, expect, it } from 'vitest';
import { editorLaunches, launchFirst, launchesFor, listInstalled, mergeLaunches, terminalLaunches, type Spawned } from '../src/entrypoints/external-tools';

describe('terminalLaunches', () => {
  it('Windows: Windows Terminal primeiro, depois PowerShell e cmd, sempre na pasta do repositório', () => {
    const l = terminalLaunches('win32', 'C:\\repos\\meu repo');
    expect(l.map((x) => x.name)).toEqual(['Windows Terminal', 'PowerShell', 'Prompt de Comando']);
    expect(l[0]).toMatchObject({ command: 'wt.exe', args: ['-d', 'C:\\repos\\meu repo'] });
    expect(l[1]).toMatchObject({ cwd: 'C:\\repos\\meu repo' });
  });

  it('Windows com repositório no WSL2: o terminal abre dentro da distribuição, na pasta Linux (#318)', () => {
    const l = terminalLaunches('win32', '\\\\wsl$\\Ubuntu\\home\\ana\\meu app');
    expect(l.map((x) => x.id)).toEqual(['wt', 'wsl', 'powershell']);
    expect(l[0]).toMatchObject({ command: 'wt.exe', args: ['wsl.exe', '-d', 'Ubuntu', '--cd', '/home/ana/meu app'] });
    expect(l[1]).toMatchObject({ command: 'wsl.exe', args: ['-d', 'Ubuntu', '--cd', '/home/ana/meu app'] });
    // fora do Windows o caminho não é do WSL
    expect(terminalLaunches('linux', '\\\\wsl$\\Ubuntu\\x')[0]!.command).toBe('x-terminal-emulator');
  });

  it('macOS abre o Terminal na pasta; Linux tenta os terminais comuns', () => {
    expect(terminalLaunches('darwin', '/Users/a/r')[0]).toMatchObject({ command: 'open', args: ['-a', 'Terminal', '/Users/a/r'] });
    const linux = terminalLaunches('linux', '/home/a/r');
    expect(linux.map((x) => x.command)).toEqual(['x-terminal-emulator', 'gnome-terminal', 'konsole', 'xfce4-terminal', 'xterm']);
    expect(linux[1]!.args).toEqual(['--working-directory=/home/a/r']);
  });

  it('o caminho NUNCA vira parte de uma linha de comando: pasta com caracteres de shell vai intacta, só como argumento ou diretório', () => {
    const esquisito = 'C:\\repos\\a & calc ; "x" $(z)';
    for (const l of [...terminalLaunches('win32', esquisito), ...terminalLaunches('linux', esquisito), ...terminalLaunches('darwin', esquisito)]) {
      expect(l.command).toMatch(/^[\w.-]+$/); // o comando é só o nome do programa, sem nada do caminho
      for (const a of l.args) expect(a.includes('calc') ? a.endsWith(esquisito) : true).toBe(true); // o caminho entra inteiro, num único argumento
    }
  });
});

describe('editorLaunches', () => {
  const env = { LOCALAPPDATA: 'C:\\Users\\u\\AppData\\Local', ProgramFiles: 'C:\\Program Files' };

  it('Windows: acha o Code.exe (por usuário ou por máquina) e só ele; nada de code.cmd', () => {
    const porUsuario = 'C:\\Users\\u\\AppData\\Local\\Programs\\Microsoft VS Code\\Code.exe';
    expect(editorLaunches('win32', 'C:\\r', env, (p) => p === porUsuario)).toEqual([{ id: 'vscode', name: 'VS Code', command: porUsuario, args: ['C:\\r'] }]);
    expect(editorLaunches('win32', 'C:\\r', env, () => false)).toEqual([]);
    expect(editorLaunches('win32', 'C:\\r', env, () => true).every((x) => x.command.endsWith('.exe'))).toBe(true);
  });

  it('Windows com repositório no WSL2: VS Code e VSCodium abrem pela extensão WSL; os outros recebem o caminho \\\\wsl$ (#318)', () => {
    const repo = '\\\\wsl.localhost\\Debian\\srv\\app';
    const l = editorLaunches('win32', repo, env, () => true);
    expect(l.find((x) => x.id === 'vscode')!.args).toEqual(['--remote', 'wsl+Debian', '/srv/app']);
    expect(l.find((x) => x.id === 'vscodium')!.args).toEqual(['--remote', 'wsl+Debian', '/srv/app']);
    expect(l.find((x) => x.id === 'sublime')!.args).toEqual([repo]);
  });

  it('macOS usa open -a; Linux tenta code e codium', () => {
    expect(editorLaunches('darwin', '/r', {}, () => false)[0]).toMatchObject({ command: 'open', args: ['-a', 'Visual Studio Code', '/r'] });
    expect(editorLaunches('linux', '/r', {}, () => false).map((x) => x.command)).toEqual(['code', 'codium', 'idea', 'subl']);
  });
});

describe('escolha da pessoa', () => {
  const all = terminalLaunches('win32', 'C:\\r');
  it('automático tenta todos; um programa, só ele; um id desconhecido, nenhum', () => {
    expect(launchesFor('terminal', { id: 'auto' }, all, 'C:\\r')).toEqual(all);
    expect(launchesFor('terminal', { id: 'cmd' }, all, 'C:\\r').map((l) => l.id)).toEqual(['cmd']);
    expect(launchesFor('terminal', { id: 'nada' }, all, 'C:\\r')).toEqual([]);
  });
  it('comando próprio roda só ele, na pasta; inválido não roda nada', () => {
    expect(launchesFor('editor', { id: 'custom', command: 'ed -g {file}' }, all, '/r')).toEqual([{ id: 'custom', name: 'ed', command: 'ed', args: ['-g', '/r'], cwd: '/r' }]);
    expect(launchesFor('editor', { id: 'custom', command: 'ed.cmd' }, all, '/r')).toEqual([]);
    expect(launchesFor('editor', { id: 'custom' }, all, '/r')).toEqual([]);
  });
  it('a lista da tela só traz o que existe, um por programa', () => {
    expect(listInstalled(all, 'win32', { Path: 'C:\\a;C:\\w' }, (p) => p === 'C:\\w\\cmd.exe')).toEqual([{ id: 'cmd', name: 'Prompt de Comando' }]);
    expect(listInstalled(terminalLaunches('linux', '/r'), 'linux', { PATH: '/usr/bin' }, (p) => p === '/usr/bin/konsole')).toEqual([{ id: 'konsole', name: 'Konsole' }]);
    expect(listInstalled(editorLaunches('darwin', '/r', {}, () => false), 'darwin', { HOME: '/Users/a' }, (p) => p === '/Applications/Sublime Text.app')).toEqual([{ id: 'sublime', name: 'Sublime Text' }]);
    expect(listInstalled(editorLaunches('win32', 'C:\\r', { LOCALAPPDATA: 'C:\\l', ProgramFiles: 'C:\\p' }, () => true), 'win32', {}, () => true).map((x) => x.id)).toEqual(['vscode', 'vscodium', 'intellij', 'sublime', 'notepadpp']);
  });
});

/** Processo filho falso: ou "inicia" (`spawn`) ou falha (`error`, como o ENOENT). */
function fake(behaviours: Record<string, 'ok' | 'enoent' | 'throw'>, log: string[] = []) {
  return (command: string, args: string[], options: { shell: false; detached: true }) => {
    log.push(`${command} ${args.join(' ')}|shell=${options.shell}|detached=${options.detached}`);
    const b = behaviours[command] ?? 'enoent';
    if (b === 'throw') throw new Error('EINVAL');
    const ee = new EventEmitter() as EventEmitter & Spawned;
    (ee as unknown as { unref: () => void }).unref = () => undefined;
    queueMicrotask(() => (b === 'ok' ? ee.emit('spawn') : ee.emit('error', Object.assign(new Error('not found'), { code: 'ENOENT' }))));
    return ee;
  };
}

describe('launchFirst', () => {
  const opts = [
    { name: 'A', command: 'a', args: ['x'] },
    { name: 'B', command: 'b', args: ['y'] },
    { name: 'C', command: 'c', args: ['z'] },
  ];

  it('pula os que não existem ou lançam e devolve o primeiro que inicia', async () => {
    const log: string[] = [];
    expect(await launchFirst(opts, fake({ a: 'enoent', b: 'throw', c: 'ok' }, log) as never)).toBe('C');
    expect(log).toHaveLength(3);
  });

  it('para no primeiro que funciona e nunca usa shell', async () => {
    const log: string[] = [];
    expect(await launchFirst(opts, fake({ a: 'ok', b: 'ok' }, log) as never)).toBe('A');
    expect(log).toEqual(['a x|shell=false|detached=true']);
  });

  it('nenhum funciona: devolve null (a tela explica em vez de falhar calada)', async () => {
    expect(await launchFirst(opts, fake({}) as never)).toBeNull();
    expect(await launchFirst([], fake({}) as never)).toBeNull();
  });
});

describe('mergeLaunches', () => {
  const f = { base: '/t/B & x', local: '/t/L & x', remote: '/t/R & x', merged: '/t/M & x' };
  const env = { LOCALAPPDATA: 'C:\\L', ProgramFiles: 'C:\\P', HOME: '/Users/a' };
  it('Windows e macOS: só os programas que existem, pelo caminho inteiro', () => {
    expect(mergeLaunches('win32', f, env, () => false)).toEqual([]);
    expect(mergeLaunches('win32', f, env, (p) => p === 'C:\\P\\KDiff3\\kdiff3.exe')).toEqual([{ id: 'kdiff3', name: 'KDiff3', command: 'C:\\P\\KDiff3\\kdiff3.exe', args: [f.base, f.local, f.remote, '-o', f.merged] }]);
    expect(mergeLaunches('win32', f, env, () => true).every((l) => l.command.endsWith('.exe'))).toBe(true);
    expect(mergeLaunches('darwin', f, env, (p) => p.startsWith('/Users/a/Applications/Meld.app')).map((l) => l.id)).toEqual(['meld']);
  });
  it('todo programa recebe os dois lados e onde salvar, cada caminho num argumento só', () => {
    for (const os of ['win32', 'darwin', 'linux'])
      for (const l of mergeLaunches(os, f, env, () => true)) for (const p of [f.local, f.remote, f.merged]) expect(l.args.filter((a) => a === p), `${os} ${l.id}`).toHaveLength(1);
  });
  it('a lista da tela traz cada programa uma vez', () => {
    const all = mergeLaunches('win32', f, env, () => true);
    const listed = listInstalled(all, 'win32', env, () => true).map((x) => x.id);
    expect(new Set(listed).size).toBe(listed.length);
    expect(listed).toContain('winmerge');
  });
  it('comando próprio roda só ele', () => {
    expect(launchesFor('merge', { id: 'custom', command: 'm {local} {remote} {merged}' }, [], '/r', f)).toEqual([{ id: 'custom', name: 'm', command: 'm', args: [f.local, f.remote, f.merged], cwd: '/r' }]);
    expect(launchesFor('merge', { id: 'custom', command: 'm {local}' }, [], '/r', f)).toEqual([]);
  });
});
