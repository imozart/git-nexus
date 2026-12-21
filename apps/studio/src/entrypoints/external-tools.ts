// Abrir o repositório no terminal e no editor. Parte testável (sem Electron): quais programas tentar em cada sistema e como lançá-los.
// NUNCA passa pelo shell: o caminho do repositório vai como argumento (ou como diretório de trabalho), então nome de pasta com `&`, `;` ou aspas
// não executa nada. Programas que só existem como script (`code.cmd`, no Windows) ficam de fora de propósito: precisariam do shell.
// Os caminhos do Windows são montados com `win32.join` (e não com o `join` do sistema): assim o resultado é o mesmo em qualquer plataforma, inclusive no teste.
import { posix, win32 } from 'node:path';
import { parseWslPath, type MergeToolFiles } from '@git-nexus/git-core/pure';
import { buildCommand, type ToolChoice, type ToolInfo, type ToolKind } from '../shared/tool-command';

export interface Launch {
  /** Identifica o programa na escolha guardada (Configurações > Ferramentas externas). */
  id: string;
  /** Nome para a mensagem ("Windows Terminal", "VS Code"). */
  name: string;
  command: string;
  args: string[];
  /** Diretório de trabalho (alguns terminais só abrem na pasta do processo). */
  cwd?: string;
}

/** Terminais a tentar, do mais comum ao menos. O primeiro que iniciar vale. */
export function terminalLaunches(platform: NodeJS.Platform | string, dir: string): Launch[] {
  // repositório no WSL2: o terminal abre DENTRO da distribuição, na pasta Linux (o cmd nem entra num caminho \\wsl$; #318)
  const wsl = platform === 'win32' ? parseWslPath(dir) : null;
  if (wsl) {
    const inside = ['-d', wsl.distro, '--cd', wsl.linuxPath];
    return [
      { id: 'wt', name: 'Windows Terminal', command: 'wt.exe', args: ['wsl.exe', ...inside] },
      { id: 'wsl', name: 'WSL', command: 'wsl.exe', args: inside },
      { id: 'powershell', name: 'PowerShell', command: 'powershell.exe', args: ['-NoExit'], cwd: dir },
    ];
  }
  switch (platform) {
    case 'win32':
      return [
        { id: 'wt', name: 'Windows Terminal', command: 'wt.exe', args: ['-d', dir] },
        { id: 'powershell', name: 'PowerShell', command: 'powershell.exe', args: ['-NoExit'], cwd: dir },
        { id: 'cmd', name: 'Prompt de Comando', command: 'cmd.exe', args: [], cwd: dir },
      ];
    case 'darwin':
      return [{ id: 'terminal', name: 'Terminal', command: 'open', args: ['-a', 'Terminal', dir] }];
    default:
      return [
        { id: 'x-terminal', name: 'x-terminal-emulator', command: 'x-terminal-emulator', args: [], cwd: dir },
        { id: 'gnome-terminal', name: 'GNOME Terminal', command: 'gnome-terminal', args: [`--working-directory=${dir}`] },
        { id: 'konsole', name: 'Konsole', command: 'konsole', args: ['--workdir', dir] },
        { id: 'xfce4-terminal', name: 'xfce4-terminal', command: 'xfce4-terminal', args: [`--working-directory=${dir}`] },
        { id: 'xterm', name: 'xterm', command: 'xterm', args: [], cwd: dir },
      ];
  }
}

/**
 * Editores a tentar. No Windows o VS Code é procurado pelo `Code.exe` (instalação por usuário ou por máquina) e não pelo `code.cmd` do PATH;
 * `exists` diz se um caminho existe (injetado para o teste não depender da máquina).
 */
export function editorLaunches(platform: NodeJS.Platform | string, dir: string, env: Record<string, string | undefined>, exists: (p: string) => boolean): Launch[] {
  if (platform === 'win32') {
    const wsl = parseWslPath(dir);
    const roots = [env.LOCALAPPDATA && win32.join(env.LOCALAPPDATA, 'Programs'), env.ProgramFiles, env['ProgramFiles(x86)']].filter((r): r is string => !!r);
    const out: Launch[] = [];
    for (const [id, name, folder, exe] of [
      ['vscode', 'VS Code', 'Microsoft VS Code', 'Code.exe'],
      ['vscodium', 'VSCodium', 'VSCodium', 'VSCodium.exe'],
      ['intellij', 'IntelliJ IDEA', 'IntelliJ IDEA\\bin', 'idea64.exe'],
      ['sublime', 'Sublime Text', 'Sublime Text', 'sublime_text.exe'],
      ['notepadpp', 'Notepad++', 'Notepad++', 'notepad++.exe'],
    ] as const) {
      for (const r of roots) {
        const full = win32.join(r, folder, exe);
        // VS Code e VSCodium abrem um repositório do WSL2 pela extensão WSL (o editor roda lá dentro, sem o 9P; #318)
        const args = id === 'notepadpp' ? ['-openFoldersAsWorkspace', dir] : wsl && (id === 'vscode' || id === 'vscodium') ? ['--remote', `wsl+${wsl.distro}`, wsl.linuxPath] : [dir];
        if (exists(full)) out.push({ id, name, command: full, args });
      }
    }
    return out;
  }
  if (platform === 'darwin') {
    return [
      { id: 'vscode', name: 'VS Code', command: 'open', args: ['-a', 'Visual Studio Code', dir] },
      { id: 'vscodium', name: 'VSCodium', command: 'open', args: ['-a', 'VSCodium', dir] },
      { id: 'intellij', name: 'IntelliJ IDEA', command: 'open', args: ['-a', 'IntelliJ IDEA', dir] },
      { id: 'sublime', name: 'Sublime Text', command: 'open', args: ['-a', 'Sublime Text', dir] },
    ];
  }
  return [
    { id: 'vscode', name: 'VS Code', command: 'code', args: [dir] },
    { id: 'vscodium', name: 'VSCodium', command: 'codium', args: [dir] },
    { id: 'intellij', name: 'IntelliJ IDEA', command: 'idea', args: [dir] },
    { id: 'sublime', name: 'Sublime Text', command: 'subl', args: [dir] },
  ];
}

/**
 * Mescladores a tentar (os argumentos são os mesmos que o `git mergetool` usa). No macOS o programa é chamado de dentro do aplicativo: o `open -a` não entrega
 * argumentos a um aplicativo que já está aberto.
 */
export function mergeLaunches(platform: NodeJS.Platform | string, f: MergeToolFiles, env: Record<string, string | undefined>, exists: (p: string) => boolean): Launch[] {
  const args: Record<string, { name: string; args: string[] }> = {
    vscode: { name: 'VS Code', args: ['--wait', '--merge', f.remote, f.local, f.base, f.merged] },
    vscodium: { name: 'VSCodium', args: ['--wait', '--merge', f.remote, f.local, f.base, f.merged] },
    intellij: { name: 'IntelliJ IDEA', args: ['merge', f.local, f.remote, f.base, f.merged] },
    kdiff3: { name: 'KDiff3', args: [f.base, f.local, f.remote, '-o', f.merged] },
    meld: { name: 'Meld', args: ['--output', f.merged, f.local, f.base, f.remote] },
    bcompare: { name: 'Beyond Compare', args: [f.local, f.remote, f.base, f.merged] },
    p4merge: { name: 'P4Merge', args: [f.base, f.remote, f.local, f.merged] },
    winmerge: { name: 'WinMerge', args: ['-e', '-u', '-fl', '-dl', 'Local', '-dm', 'Base', '-dr', 'Remote', f.local, f.base, f.remote, '-o', f.merged] },
  };
  const make = (id: string, command: string): Launch => ({ id, command, ...args[id]! });
  if (platform === 'win32') {
    const roots = [env.LOCALAPPDATA && win32.join(env.LOCALAPPDATA, 'Programs'), env.ProgramFiles, env['ProgramFiles(x86)']].filter((r): r is string => !!r);
    const out: Launch[] = [];
    for (const [id, folder, exe] of [
      ['vscode', 'Microsoft VS Code', 'Code.exe'],
      ['vscodium', 'VSCodium', 'VSCodium.exe'],
      ['intellij', 'IntelliJ IDEA\\bin', 'idea64.exe'],
      ['kdiff3', 'KDiff3', 'kdiff3.exe'],
      ['kdiff3', 'KDiff3\\bin', 'kdiff3.exe'],
      ['meld', 'Meld', 'Meld.exe'],
      ['bcompare', 'Beyond Compare 5', 'BCompare.exe'],
      ['bcompare', 'Beyond Compare 4', 'BCompare.exe'],
      ['p4merge', 'Perforce', 'p4merge.exe'],
      ['winmerge', 'WinMerge', 'WinMergeU.exe'],
    ] as const) {
      for (const r of roots) {
        const full = win32.join(r, folder, exe);
        if (exists(full)) out.push(make(id, full));
      }
    }
    return out;
  }
  if (platform === 'darwin') {
    const out: Launch[] = [];
    for (const [id, path] of [
      ['vscode', 'Visual Studio Code.app/Contents/Resources/app/bin/code'],
      ['vscodium', 'VSCodium.app/Contents/Resources/app/bin/codium'],
      ['intellij', 'IntelliJ IDEA.app/Contents/MacOS/idea'],
      ['kdiff3', 'kdiff3.app/Contents/MacOS/kdiff3'],
      ['meld', 'Meld.app/Contents/MacOS/Meld'],
      ['bcompare', 'Beyond Compare.app/Contents/MacOS/bcomp'],
      ['p4merge', 'p4merge.app/Contents/MacOS/p4merge'],
    ] as const) {
      for (const r of ['/Applications', `${env.HOME ?? ''}/Applications`]) {
        const full = posix.join(r, path);
        if (exists(full)) out.push(make(id, full));
      }
    }
    return out;
  }
  return [make('vscode', 'code'), make('vscodium', 'codium'), make('intellij', 'idea'), make('meld', 'meld'), make('kdiff3', 'kdiff3'), make('bcompare', 'bcompare'), make('p4merge', 'p4merge')];
}

/** Se o programa existe: caminho inteiro, nome no PATH ou, no macOS, o aplicativo do `open -a`. */
export function isInstalled(l: Launch, platform: NodeJS.Platform | string, env: Record<string, string | undefined>, exists: (p: string) => boolean): boolean {
  if (platform === 'darwin' && l.command === 'open') {
    const app = `${l.args[1]}.app`;
    return ['/Applications', '/System/Applications', '/System/Applications/Utilities', `${env.HOME ?? ''}/Applications`].some((d) => exists(posix.join(d, app)));
  }
  const p = platform === 'win32' ? win32 : posix;
  if (p.isAbsolute(l.command)) return exists(l.command);
  return (env.PATH ?? env.Path ?? '').split(platform === 'win32' ? ';' : ':').some((d) => !!d && exists(p.join(d, l.command)));
}

/** Os programas para a lista da tela, um por id. */
export function listInstalled(launches: Launch[], platform: NodeJS.Platform | string, env: Record<string, string | undefined>, exists: (p: string) => boolean): ToolInfo[] {
  const out = new Map<string, ToolInfo>();
  for (const l of launches) if (!out.has(l.id) && isInstalled(l, platform, env, exists)) out.set(l.id, { id: l.id, name: l.name });
  return [...out.values()];
}

/** O que tentar para a escolha: automático = todos, na ordem; um programa = só ele; comando próprio = só o comando (`[]` se ele for inválido). */
export function launchesFor(kind: ToolKind, choice: ToolChoice, launches: Launch[], dir: string, files?: MergeToolFiles): Launch[] {
  if (choice.id === 'auto') return launches;
  if (choice.id !== 'custom') return launches.filter((l) => l.id === choice.id);
  const c = buildCommand(kind, choice.command ?? '', dir, files);
  return c ? [{ id: 'custom', name: c.command, ...c, cwd: dir }] : [];
}

/** O que `launchFirst` precisa de um processo filho (o `ChildProcess` do Node serve). */
export interface Spawned {
  once(event: 'spawn', cb: () => void): unknown;
  once(event: 'error', cb: (e: Error) => void): unknown;
  unref(): void;
}
export type SpawnFn = (command: string, args: string[], options: { cwd?: string; detached: true; stdio: 'ignore'; shell: false; windowsHide: false }) => Spawned;

/** Tenta cada opção até uma iniciar (`spawn`); `ENOENT` e afins passam para a próxima. Devolve o nome do que abriu ou `null`. */
export async function launchFirst(options: Launch[], spawn: SpawnFn): Promise<string | null> {
  for (const o of options) {
    const ok = await new Promise<boolean>((resolve) => {
      try {
        const child = spawn(o.command, o.args, { ...(o.cwd ? { cwd: o.cwd } : {}), detached: true, stdio: 'ignore', shell: false, windowsHide: false });
        child.once('spawn', () => {
          child.unref();
          resolve(true);
        });
        child.once('error', () => resolve(false));
      } catch {
        resolve(false);
      }
    });
    if (ok) return o.name;
  }
  return null;
}
