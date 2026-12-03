// Progresso no ícone do app (barra de tarefas, Dock): as tarefas da interface e a preferência (ligada por padrão). O índice de busca não passa por
// aqui: o processo principal já recebe os eventos dele (entrypoints/taskbar.ts).
import { ref, watch } from 'vue';
import type { TaskbarTask } from '../../shared/taskbar';
import { api } from './api';

const KEY = 'gitnexus.taskbarProgress';

/** Preferência (no localStorage, ou seja, no diretório de dados do portátil). */
export const taskbarEnabled = ref(localStorage.getItem(KEY) !== '0');
watch(taskbarEnabled, (v) => {
  if (v) localStorage.removeItem(KEY);
  else localStorage.setItem(KEY, '0');
  send(false);
});

const tasks = new Map<string, TaskbarTask>();
let next = 0;

/** Nunca lança: um ícone que falha não pode atrapalhar a tarefa. */
function send(failed: boolean): void {
  try {
    void api.setTaskbarProgress({ enabled: taskbarEnabled.value, tasks: [...tasks.values()].map((t) => ({ ...t })), failed }).catch(() => undefined);
  } catch {
    /* sem a ponte (testes de unidade) */
  }
}

/** Informa a preferência ao abrir o app (o processo principal começa com ela ligada). */
export const initTaskbar = (): void => send(false);

/** Uma tarefa nova no ícone. Chame `end` sempre (num `finally`), com `true` se falhou. */
export function startTaskbarTask(name: string): { update: (percent: number | null) => void; end: (failed?: boolean) => void } {
  const id = `${name}:${++next}`;
  tasks.set(id, { id, percent: null });
  send(false);
  return {
    update: (percent) => {
      const t = tasks.get(id);
      const p = percent === null ? null : Math.round(percent);
      if (!t || t.percent === p) return;
      t.percent = p;
      send(false);
    },
    end: (failed = false) => {
      if (tasks.delete(id)) send(failed);
    },
  };
}
