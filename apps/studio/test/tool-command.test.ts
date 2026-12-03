import { describe, expect, it } from 'vitest';
import { MAX_COMMAND, buildCommand, commandProblem, parseChoice, splitCommand } from '../src/shared/tool-command';

describe('splitCommand', () => {
  it('separa por espaços e as aspas juntam', () => {
    expect(splitCommand('  code  -g {file} ')).toEqual(['code', '-g', '{file}']);
    expect(splitCommand('"C:\\Program Files\\Ed\\ed.exe" --novo "a b"')).toEqual(['C:\\Program Files\\Ed\\ed.exe', '--novo', 'a b']);
    expect(splitCommand('ed ""')).toEqual(['ed', '']);
    expect(splitCommand('"ed')).toBeNull();
  });
});

describe('commandProblem', () => {
  it.each([
    ['', 'empty'],
    ['   ', 'empty'],
    ['""', 'empty'],
    ['x'.repeat(MAX_COMMAND + 1), 'long'],
    ['ed\ncalc', 'newline'],
    ['"ed', 'quotes'],
    ['ed {pasta}', 'placeholder'],
    ['{file}', 'placeholder'],
    ['{file}/run.exe x', 'placeholder'],
    ['code.cmd {file}', 'script'],
    ['"C:\\x\\run.BAT"', 'script'],
  ])('recusa %j (%s)', (text, problem) => {
    expect(commandProblem(text)).toBe(problem);
    expect(buildCommand('editor', text, '/r')).toBeNull();
  });

  it.each(['code', 'code -g {file}:{line}', '"C:\\Program Files\\Ed\\ed.exe" {file}', 'ed --x={file}'])('aceita %j', (text) => {
    expect(commandProblem(text)).toBeNull();
  });
});

describe('buildCommand', () => {
  it('troca {file} e {line}; sem {file} o editor recebe o caminho no fim e o terminal não', () => {
    expect(buildCommand('editor', 'ed -g {file}:{line}', '/r')).toEqual({ command: 'ed', args: ['-g', '/r:1'] });
    expect(buildCommand('editor', 'ed -n', '/r')).toEqual({ command: 'ed', args: ['-n', '/r'] });
    expect(buildCommand('terminal', 'term -x', '/r')).toEqual({ command: 'term', args: ['-x'] });
    expect(buildCommand('terminal', 'term -d {file}', '/r')).toEqual({ command: 'term', args: ['-d', '/r'] });
  });

  it('um caminho com caracteres de shell, espaços ou $& entra inteiro, num só argumento', () => {
    const dir = 'C:\\r\\a & calc ; "x" $& $(z) {line}';
    expect(buildCommand('editor', 'ed {file}', dir)).toEqual({ command: 'ed', args: [dir] });
  });

  it('um ponto e vírgula ou && no comando é só um argumento, não outro comando', () => {
    expect(buildCommand('terminal', 'term && calc', '/r')).toEqual({ command: 'term', args: ['&&', 'calc'] });
  });
});

describe('parseChoice', () => {
  it('lê o que foi guardado', () => {
    expect(parseChoice('{"id":"vscode"}')).toEqual({ id: 'vscode' });
    expect(parseChoice('{"id":"custom","command":"ed {file}"}')).toEqual({ id: 'custom', command: 'ed {file}' });
  });
  it.each([null, '', 'x', '[]', 'null', '{"id":5}', '{"id":"../x"}', '{"id":"custom"}', `{"id":"custom","command":"${'x'.repeat(MAX_COMMAND + 1)}"}`])('%j volta ao automático', (text) => {
    expect(parseChoice(text)).toEqual({ id: 'auto' });
  });
});

describe('mesclador', () => {
  const files = { base: '/t/a.BASE.ts', local: '/t/a.LOCAL.ts', remote: '/t/a.REMOTE.ts', merged: '/t/a & "x" $&.RESULT.ts' };
  it.each([
    ['', 'empty'],
    ['m {local} {remote}', 'mergeMissing'],
    ['m {base} {local} {merged}', 'mergeMissing'],
    ['m {local} {remote} {merged} {file}', 'mergePlaceholder'],
    ['{merged} {local} {remote}', 'mergePlaceholder'],
    ['m.cmd {local} {remote} {merged}', 'script'],
  ])('recusa %j (%s)', (text, problem) => {
    expect(commandProblem(text, 'merge')).toBe(problem);
    expect(buildCommand('merge', text, '/r', files)).toBeNull();
  });
  it('troca os quatro nomes, cada caminho inteiro num argumento; a base é opcional', () => {
    expect(buildCommand('merge', 'm {base} {local} {remote} -o={merged}', '/r', files)).toEqual({ command: 'm', args: [files.base, files.local, files.remote, `-o=${files.merged}`] });
    expect(buildCommand('merge', 'm {local} {remote} {merged}', '/r', files)?.args).toEqual([files.local, files.remote, files.merged]);
  });
  it('sem os arquivos não há comando', () => {
    expect(buildCommand('merge', 'm {local} {remote} {merged}', '/r')).toBeNull();
  });
  it('o editor não aceita os nomes do mesclador', () => {
    expect(commandProblem('ed {merged}')).toBe('placeholder');
  });
});
