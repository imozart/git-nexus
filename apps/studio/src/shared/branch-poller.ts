// Agenda as consultas do selo de PR/CI (#312), sem pressa e sem gastar o limite do provedor:
// - começa a cada `base` (3 min) e, quando nada muda, dobra a espera até `max` (15 min); mudou, volta para `base`;
// - enquanto algo está "quente" (CI rodando), fica em `base`;
// - com a janela em segundo plano, não consulta; ao voltar, consulta logo se a hora já passou;
// - se o provedor pediu para esperar, só consulta depois da hora dada.
// Sem Electron nem Vue: o relógio e os timers são injetáveis, para testar contando as consultas.

export interface PollerOptions<T> {
  /** Espera inicial e depois de uma mudança (ms). Padrão: 3 min. */
  base?: number;
  /** Espera máxima quando nada muda (ms). Padrão: 15 min. */
  max?: number;
  /** Dois resultados iguais (nada mudou)? */
  same: (a: T, b: T) => boolean;
  /** Algo ainda está mudando (CI rodando): mantém a espera em `base`. */
  hot?: (r: T) => boolean;
  /** Hora (ms desde 1970) antes da qual o provedor pediu para não consultar. */
  retryAt?: (r: T) => number | undefined;
  now?: () => number;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (t: unknown) => void;
}

export const POLL_BASE = 3 * 60_000;
export const POLL_MAX = 15 * 60_000;

export class BranchPoller<T> {
  /** Espera atual até a próxima consulta (ms). */
  delay: number;
  /** Hora marcada para a próxima consulta (ms desde 1970), ou `null` se nada está marcado. */
  dueAt: number | null = null;
  private last: { value: T } | null = null;
  private timer: unknown = null;
  private visible = true;
  private running = false;
  private loading: Promise<void> | null = null;
  /** O próximo resultado volta a espera para `base`, mesmo sem mudança ("atualizar agora"). */
  private forceBase = false;
  private readonly base: number;
  private readonly max: number;
  private readonly now: () => number;
  private readonly setTimer: (fn: () => void, ms: number) => unknown;
  private readonly clearTimer: (t: unknown) => void;

  constructor(
    private readonly load: () => Promise<T>,
    private readonly onResult: (r: T) => void,
    private readonly opts: PollerOptions<T>,
  ) {
    this.base = opts.base ?? POLL_BASE;
    this.max = opts.max ?? POLL_MAX;
    this.delay = this.base;
    this.now = opts.now ?? Date.now;
    this.setTimer = opts.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
    this.clearTimer = opts.clearTimer ?? ((t) => clearTimeout(t as ReturnType<typeof setTimeout>));
  }

  /** Começa: consulta agora e agenda a próxima. */
  start(): Promise<void> {
    this.running = true;
    return this.refresh();
  }

  stop(): void {
    this.running = false;
    this.cancel();
    this.dueAt = null;
  }

  /** "Atualizar agora", troca de branch, push: consulta já e volta para a espera inicial (respeitando o pedido de espera do provedor). */
  refresh(): Promise<void> {
    if (!this.running) return Promise.resolve();
    const wait = this.last && this.opts.retryAt?.(this.last.value);
    if (wait !== undefined && wait !== null && wait > this.now()) {
      this.schedule(wait - this.now());
      return Promise.resolve();
    }
    this.delay = this.base;
    this.forceBase = true;
    return this.run();
  }

  /** A janela foi para o segundo plano (pausa) ou voltou (consulta se a hora já passou; senão, agenda o resto). */
  setVisible(v: boolean): void {
    if (v === this.visible) return;
    this.visible = v;
    if (!this.running) return;
    if (!v) {
      this.cancel();
      return;
    }
    if (this.dueAt === null || this.dueAt <= this.now()) void this.run();
    else this.arm(this.dueAt - this.now());
  }

  private run(): Promise<void> {
    if (this.loading) return this.loading;
    this.cancel();
    this.loading = (async () => {
      let r: T;
      try {
        r = await this.load();
      } catch {
        this.loading = null;
        if (this.running) this.schedule(this.delay);
        return;
      }
      this.loading = null;
      if (!this.running) return;
      const changed = !this.last || !this.opts.same(this.last.value, r);
      if (changed || this.forceBase || this.opts.hot?.(r)) this.delay = this.base;
      else this.delay = Math.min(this.delay * 2, this.max);
      this.forceBase = false;
      this.last = { value: r };
      this.onResult(r);
      const wait = this.opts.retryAt?.(r);
      this.schedule(wait !== undefined && wait > this.now() ? Math.max(this.delay, wait - this.now()) : this.delay);
    })();
    return this.loading;
  }

  private schedule(ms: number): void {
    this.dueAt = this.now() + ms;
    if (this.visible) this.arm(ms);
    else this.cancel();
  }

  private arm(ms: number): void {
    this.cancel();
    this.timer = this.setTimer(() => {
      this.timer = null;
      void this.run();
    }, ms);
  }

  private cancel(): void {
    if (this.timer !== null) this.clearTimer(this.timer);
    this.timer = null;
  }
}
