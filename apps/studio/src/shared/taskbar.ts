// Progresso no ícone do app (barra de tarefas do Windows, Dock do macOS): as regras, sem Electron. Quem aplica é `entrypoints/taskbar.ts`.

/** Uma tarefa em andamento. `percent` (0 a 100) é null enquanto não há número. */
export interface TaskbarTask {
  id: string;
  percent: number | null;
}

/** O que a interface informa, sempre por inteiro. `failed`: uma tarefa acabou de falhar (vale só para este aviso). */
export interface TaskbarInput {
  enabled: boolean;
  tasks: TaskbarTask[];
  failed: boolean;
}

export type TaskbarProgress = { kind: 'none' } | { kind: 'indeterminate' } | { kind: 'normal' | 'error'; value: number };

/**
 * O que o ícone mostra: a média das tarefas que já têm número (nenhuma tem: indeterminado). Depois de uma falha fica em erro, com a média do que
 * ainda corre ou a barra cheia. `value` vai de 0 a 1.
 */
export function taskbarProgress(tasks: readonly TaskbarTask[], failed: boolean): TaskbarProgress {
  const known = tasks.flatMap((t) => (t.percent === null ? [] : [Math.min(100, Math.max(0, t.percent))]));
  const value = known.length ? known.reduce((a, b) => a + b, 0) / known.length / 100 : null;
  if (failed) return { kind: 'error', value: value ?? 1 };
  if (!tasks.length) return { kind: 'none' };
  return value === null ? { kind: 'indeterminate' } : { kind: 'normal', value };
}

/** Valida o que veio da interface (nada dela é confiável). Devolve null se o formato não serve. */
export function parseTaskbarInput(input: unknown): TaskbarInput | null {
  const i = input as Partial<TaskbarInput> | null;
  if (!i || typeof i !== 'object' || typeof i.enabled !== 'boolean' || typeof i.failed !== 'boolean' || !Array.isArray(i.tasks) || i.tasks.length > 200) return null;
  const tasks: TaskbarTask[] = [];
  for (const t of i.tasks as unknown[]) {
    const { id, percent } = (t ?? {}) as Partial<TaskbarTask>;
    if (typeof id !== 'string' || !id || id.length > 2000) return null;
    if (percent !== null && (typeof percent !== 'number' || !Number.isFinite(percent))) return null;
    tasks.push({ id, percent });
  }
  return { enabled: i.enabled, tasks, failed: i.failed };
}
