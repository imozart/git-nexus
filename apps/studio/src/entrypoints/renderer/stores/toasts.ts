// A fila única dos avisos que somem sozinhos (#421, parte 3). Qualquer tela avisa por aqui (`toast(...)`) e a ToastHost os mostra no mesmo canto.
// O tempo para enquanto o mouse ou o foco estão no aviso (dá para ler e chegar no Desfazer pelo teclado) e volta ao sair.
import { defineStore } from 'pinia';
import { shallowRef } from 'vue';
import { pushToast, TOAST_MS, TOAST_RESUME_MIN_MS, type Toast, type ToastAction, type ToastTone } from '../toasts-core';

export interface ToastInput {
  tone?: ToastTone;
  text: string;
  detail?: string;
  action?: ToastAction;
  group?: string;
  /** Quanto fica, em ms; `null` = até alguém armar o relógio (`arm`) ou fechar. O padrão vem do tom. */
  ms?: number | null;
}

interface Clock {
  timer?: ReturnType<typeof setTimeout>;
  left: number;
  started: number;
}

export const useToastsStore = defineStore('toasts', () => {
  const list = shallowRef<Toast[]>([]);
  const clocks = new Map<number, Clock>();
  let seq = 0;

  function stop(id: number): void {
    const c = clocks.get(id);
    if (c?.timer) clearTimeout(c.timer);
    clocks.delete(id);
  }
  function dismiss(id: number): void {
    stop(id);
    list.value = list.value.filter((x) => x.id !== id);
  }
  /** (Re)começa o relógio de um aviso. */
  function arm(id: number, ms: number): void {
    if (!list.value.some((x) => x.id === id)) return;
    stop(id);
    clocks.set(id, { left: ms, started: Date.now(), timer: setTimeout(() => dismiss(id), ms) });
  }
  /** Mostra um aviso e devolve o id (para fechar ou armar depois). */
  function toast(input: ToastInput): number {
    const id = ++seq;
    const tone = input.tone ?? 'info';
    const next = pushToast(list.value, { id, tone, text: input.text, detail: input.detail, action: input.action, group: input.group });
    for (const old of list.value) if (!next.some((x) => x.id === old.id)) stop(old.id);
    list.value = next;
    if (input.ms !== null) arm(id, input.ms ?? TOAST_MS[tone]);
    return id;
  }
  function pause(id: number): void {
    const c = clocks.get(id);
    if (!c?.timer) return;
    clearTimeout(c.timer);
    c.timer = undefined;
    c.left -= Date.now() - c.started;
  }
  function resume(id: number): void {
    const c = clocks.get(id);
    if (!c || c.timer) return;
    c.started = Date.now();
    c.left = Math.max(TOAST_RESUME_MIN_MS, c.left);
    c.timer = setTimeout(() => dismiss(id), c.left);
  }
  /** A ação do aviso: fecha e faz. */
  async function run(t: Toast): Promise<void> {
    const action = t.action;
    dismiss(t.id);
    await action?.run();
  }
  /** Fecha os avisos de um grupo (a tela que os criou foi fechada). */
  function clearGroup(group: string): void {
    for (const x of list.value) if (x.group === group) stop(x.id);
    list.value = list.value.filter((x) => x.group !== group);
  }

  return { list, toast, arm, dismiss, pause, resume, run, clearGroup };
});
