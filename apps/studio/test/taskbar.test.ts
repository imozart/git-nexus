import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { SearchIndexInfo } from '@git-nexus/git-core/pure';
import { describe, expect, it } from 'vitest';
import { Taskbar } from '../src/entrypoints/taskbar';
import { MAIN_METHODS } from '../src/shared/channels';
import { parseTaskbarInput, taskbarProgress } from '../src/shared/taskbar';

const task = (id: string, percent: number | null) => ({ id, percent });

describe('taskbarProgress', () => {
  it('sem tarefas não há barra', () => expect(taskbarProgress([], false)).toEqual({ kind: 'none' }));
  it('sem número é indeterminado', () => expect(taskbarProgress([task('a', null)], false)).toEqual({ kind: 'indeterminate' }));
  it('com número é determinado, dentro de 0 a 1', () => {
    expect(taskbarProgress([task('a', 60)], false)).toEqual({ kind: 'normal', value: 0.6 });
    expect(taskbarProgress([task('a', 140)], false)).toEqual({ kind: 'normal', value: 1 });
    expect(taskbarProgress([task('a', -5)], false)).toEqual({ kind: 'normal', value: 0 });
  });
  it('várias tarefas: a média das que têm número', () => {
    expect(taskbarProgress([task('a', 20), task('b', 60)], false)).toEqual({ kind: 'normal', value: 0.4 });
    expect(taskbarProgress([task('a', 20), task('b', null)], false)).toEqual({ kind: 'normal', value: 0.2 });
  });
  it('erro: barra cheia sem tarefas, a média com elas', () => {
    expect(taskbarProgress([], true)).toEqual({ kind: 'error', value: 1 });
    expect(taskbarProgress([task('a', 50)], true)).toEqual({ kind: 'error', value: 0.5 });
  });
});

describe('parseTaskbarInput', () => {
  it('aceita o formato certo e descarta campos a mais', () => {
    expect(parseTaskbarInput({ enabled: true, failed: false, tasks: [{ id: 'a', percent: 1, x: 2 }], y: 1 })).toEqual({ enabled: true, failed: false, tasks: [task('a', 1)] });
  });
  it.each([null, 'x', {}, { enabled: true, failed: false, tasks: 'x' }, { enabled: 1, failed: false, tasks: [] }, { enabled: true, failed: false, tasks: [null] }, { enabled: true, failed: false, tasks: [{ id: 'a', percent: Number.NaN }] }, { enabled: true, failed: false, tasks: [{ id: '', percent: 1 }] }, { enabled: true, failed: false, tasks: Array.from({ length: 201 }, (_, i) => task(String(i), 1)) }])('recusa %j', (v) => {
    expect(parseTaskbarInput(v)).toBeNull();
  });
});

const setup = (platform: NodeJS.Platform = 'win32') => {
  const calls: [number, string | undefined][] = [];
  let destroyed = false;
  const bar = new Taskbar(() => [{ isDestroyed: () => destroyed, setProgressBar: (v, o) => void calls.push([v, o?.mode]) }], platform);
  const ui = (tasks: { id: string; percent: number | null }[], failed = false, enabled = true) => bar.setUi({ enabled, tasks, failed });
  return { bar, calls, ui, last: () => calls.at(-1), destroy: () => (destroyed = true) };
};
const index = (over: Partial<SearchIndexInfo>): SearchIndexInfo => ({ repoPath: 'C:/r', mode: 'auto', state: 'building', files: 0, alwaysChecked: 0, bytes: 0, limitBytes: 0, measured: { samples: 0 }, ...over });

describe('Taskbar (Windows)', () => {
  it('acende, anda e some ao fim; não repete a mesma chamada', () => {
    const { calls, ui } = setup();
    ui([task('clone:1', null)]);
    ui([task('clone:1', 25)]);
    ui([task('clone:1', 25)]);
    ui([]);
    expect(calls).toEqual([[2, 'indeterminate'], [0.25, 'normal'], [-1, 'none']]);
  });
  it('erro fica até a próxima tarefa ou até a pessoa usar a janela', () => {
    const { bar, ui, last } = setup();
    ui([task('clone:1', 25)]);
    ui([], true);
    expect(last()).toEqual([1, 'error']);
    ui([]);
    expect(last()).toEqual([1, 'error']);
    ui([task('clone:2', null)]);
    expect(last()).toEqual([2, 'indeterminate']);
    ui([], true);
    bar.acknowledge();
    expect(last()).toEqual([-1, 'none']);
  });
  it('terminar uma tarefa não apaga a outra', () => {
    const { ui, last } = setup();
    ui([task('a', 20), task('b', 60)]);
    expect(last()).toEqual([0.4, 'normal']);
    ui([task('b', 60)]);
    expect(last()).toEqual([0.6, 'normal']);
  });
  it('índice: só a construção conta; cancelar e pausar não deixam a barra presa', () => {
    const { bar, calls, last } = setup();
    bar.onIndex(index({ state: 'ready', builtAt: 1 }));
    bar.onIndex(index({ builtAt: 1, progress: { done: 1, total: 2 } }));
    expect(calls).toEqual([]);
    bar.onIndex(index({ progress: { done: 1, total: 4 } }));
    expect(last()).toEqual([0.25, 'normal']);
    bar.onIndex(index({ state: 'none' }));
    expect(last()).toEqual([-1, 'none']);
    bar.onIndex(index({}));
    expect(last()).toEqual([2, 'indeterminate']);
    bar.onIndex(index({ state: 'paused' }));
    expect(last()).toEqual([-1, 'none']);
  });
  it('índice com erro fica vermelho; um erro de antes, sem construção em andamento, não', () => {
    const { bar, calls, last } = setup();
    bar.onIndex(index({ state: 'error' }));
    expect(calls).toEqual([]);
    bar.onIndex(index({}));
    bar.onIndex(index({ state: 'error' }));
    expect(last()).toEqual([1, 'error']);
  });
  it('interface recarregada e worker caído limpam o que era deles', () => {
    const { bar, ui, last } = setup();
    ui([task('a', 20)]);
    bar.onIndex(index({ progress: { done: 3, total: 5 } }));
    expect(last()).toEqual([0.4, 'normal']);
    bar.uiGone();
    expect(last()).toEqual([0.6, 'normal']);
    bar.workerGone();
    expect(last()).toEqual([1, 'error']);
  });
  it('desligada apaga a barra; religada volta', () => {
    const { ui, last } = setup();
    ui([task('a', 20)]);
    ui([task('a', 20)], false, false);
    expect(last()).toEqual([-1, 'none']);
    ui([task('a', 30)]);
    expect(last()).toEqual([0.3, 'normal']);
  });
  it('janela já fechada não recebe nada', () => {
    const { ui, calls, destroy } = setup();
    destroy();
    ui([task('a', 20)]);
    expect(calls).toEqual([]);
  });
});

describe('Taskbar (outros sistemas)', () => {
  it('macOS: sem modo indeterminado nem cor de erro', () => {
    const { ui, calls } = setup('darwin');
    ui([task('a', null)]);
    ui([task('a', 50)]);
    ui([], true);
    expect(calls).toEqual([[0, 'indeterminate'], [0.5, 'normal'], [-1, 'none']]);
  });
  it('Linux: não chama nada', () => {
    const { bar, ui, calls } = setup('linux');
    ui([task('a', 50)]);
    expect([bar.supported, calls.length]).toEqual([false, 0]);
  });
});

it('o main trata setTaskbarProgress, o fim do worker, a recarga e o clique', () => {
  expect(MAIN_METHODS as readonly string[]).toContain('setTaskbarProgress');
  const main = readFileSync(join(__dirname, '..', 'src', 'entrypoints', 'main.ts'), 'utf8');
  for (const s of ["channel('setTaskbarProgress')", 'taskbar.onIndex(', 'taskbar.workerGone()', 'taskbar.uiGone()', 'taskbar.acknowledge()']) expect(main).toContain(s);
});
