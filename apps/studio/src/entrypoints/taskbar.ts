// Progresso no ícone do app: junta as tarefas da interface (clone, lote) com as do índice de busca (eventos do worker) e aplica em `setProgressBar`.
// Fica no processo principal para nunca deixar a barra presa: se a interface recarrega ou o worker cai, as tarefas deles saem.
import type { SearchIndexInfo } from '@git-nexus/git-core/pure';
import { taskbarProgress, type TaskbarInput, type TaskbarTask } from '../shared/taskbar';

export interface ProgressWindow {
  isDestroyed(): boolean;
  setProgressBar(value: number, options?: { mode: 'none' | 'normal' | 'indeterminate' | 'error' | 'paused' }): void;
}

export class Taskbar {
  private enabled = true;
  private failed = false;
  private ui: TaskbarTask[] = [];
  private readonly indexes = new Map<string, TaskbarTask>();
  private last = '';
  /** Linux: sem suporte uniforme. */
  readonly supported: boolean;

  constructor(
    private readonly windows: () => ProgressWindow[],
    private readonly platform: NodeJS.Platform,
  ) {
    this.supported = platform === 'win32' || platform === 'darwin';
  }

  /** A interface informou as tarefas dela. Uma tarefa nova é a "próxima ação": apaga o erro anterior. */
  setUi(input: TaskbarInput): void {
    const had = new Set(this.ui.map((t) => t.id));
    if (input.tasks.some((t) => !had.has(t.id))) this.failed = false;
    if (input.failed) this.failed = true;
    this.enabled = input.enabled;
    this.ui = input.tasks;
    this.apply();
  }

  /** Andamento do índice de busca. Só a construção conta: a atualização depois de cada mudança (já com `builtAt`) é curta e fica em silêncio. */
  onIndex(info: SearchIndexInfo): void {
    const active = this.indexes.has(info.repoPath);
    if (info.mode !== 'never' && info.state === 'building' && !info.builtAt) {
      if (!active) this.failed = false;
      const p = info.progress;
      this.indexes.set(info.repoPath, { id: `index:${info.repoPath}`, percent: p && p.total ? (p.done / p.total) * 100 : null });
    } else if (active) {
      this.indexes.delete(info.repoPath);
      if (info.state === 'error') this.failed = true;
    } else return;
    this.apply();
  }

  /** A interface recarregou ou caiu: as tarefas dela acabaram. */
  uiGone(): void {
    this.ui = [];
    this.failed = false;
    this.apply();
  }

  /** O worker encerrou no meio de uma construção. */
  workerGone(): void {
    if (!this.indexes.size) return;
    this.indexes.clear();
    this.failed = true;
    this.apply();
  }

  /** A pessoa clicou ou digitou na janela: o erro já foi visto. */
  acknowledge(): void {
    if (!this.failed) return;
    this.failed = false;
    this.apply();
  }

  private apply(): void {
    if (!this.supported) return;
    const p = this.enabled ? taskbarProgress([...this.ui, ...this.indexes.values()], this.failed) : ({ kind: 'none' } as const);
    let value = -1;
    let mode: 'none' | 'normal' | 'indeterminate' | 'error' = p.kind;
    if (p.kind === 'indeterminate') value = this.platform === 'win32' ? 2 : 0; // no macOS não há modo indeterminado (2 apareceria como 100 %)
    else if (p.kind !== 'none') value = p.value;
    // o Dock não tem a cor de erro: sem tarefa correndo, uma barra cheia pareceria um andamento parado
    if (this.platform === 'darwin' && p.kind === 'error') {
      if (!this.ui.length && !this.indexes.size) value = -1;
      mode = value < 0 ? 'none' : 'normal';
    }
    if (value >= 0 && value <= 1) value = Math.round(value * 100) / 100;
    const key = `${mode}:${value}`;
    if (key === this.last) return;
    this.last = key;
    for (const w of this.windows()) if (!w.isDestroyed()) w.setProgressBar(value, { mode });
  }
}
