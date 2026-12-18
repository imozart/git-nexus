// Os avisos que somem sozinhos (#421, parte 3): uma fila só, no mesmo canto da tela, para o app inteiro ("Branch criada" com Desfazer, "Hash
// copiado", o desfecho de um pull). Funções puras: o store (stores/toasts.ts) cuida dos relógios e a ToastHost, da tela.

export type ToastTone = 'success' | 'info' | 'warn' | 'danger';

export interface ToastAction {
  label: string;
  run: () => void | Promise<void>;
}

export interface Toast {
  id: number;
  tone: ToastTone;
  /** A frase principal ("2 commits enviados para origin"). */
  text: string;
  /** A linha de baixo, menor (o branch, o motivo). */
  detail?: string;
  /** Uma ação só (Desfazer, Fazer pull, Ver saída). */
  action?: ToastAction;
  /**
   * Avisos do mesmo grupo (por exemplo, os de um repositório): só o mais novo mantém a ação. Desfazer uma ação antiga depois de outra gravaria
   * por cima do que veio no meio (o "Desfazer" do Staging regrava o arquivo inteiro).
   */
  group?: string;
}

/** Quantos avisos cabem na pilha: mais do que isso cobre a tela. */
export const MAX_TOASTS = 3;

/** Quanto tempo cada tom fica na tela, se quem avisa não diz: o que pede atenção fica mais. */
export const TOAST_MS: Record<ToastTone, number> = { success: 6000, info: 6000, warn: 10_000, danger: 12_000 };

/** O menor tempo que um aviso ainda fica depois de o mouse ou o foco saírem dele (para dar tempo de ler o fim). */
export const TOAST_RESUME_MIN_MS = 1500;

/** Põe um aviso novo no topo. Um texto repetido não empilha (o novo toma o lugar); do mesmo grupo, os mais velhos perdem a ação. */
export function pushToast(list: readonly Toast[], next: Toast): Toast[] {
  const older = list
    .filter((n) => n.text !== next.text)
    .map((n): Toast => (next.group && n.group === next.group && n.action ? { ...n, action: undefined } : n));
  return [next, ...older].slice(0, MAX_TOASTS);
}
