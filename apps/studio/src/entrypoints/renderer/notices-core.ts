// Os avisos empilhados da tela do repositório ("Branch criada", "Linha descartada" com Desfazer). Funções puras: a tela cuida dos relógios.

export interface Notice {
  id: number;
  text: string;
  undo?: () => Promise<void>;
}

/** Quantos avisos cabem na pilha: mais do que isso tira espaço da lista de arquivos. */
export const MAX_NOTICES = 3;

/**
 * Põe um aviso novo no topo. Só o mais novo pode ter "Desfazer": desfazer uma ação antiga depois de outra gravaria por cima do que veio no meio
 * (o "Desfazer" regrava o arquivo inteiro). Um texto repetido não empilha: o novo toma o lugar do antigo.
 */
export function pushNotice(list: readonly Notice[], next: Notice): Notice[] {
  const older = list.filter((n) => n.text !== next.text).map(({ id, text }): Notice => ({ id, text }));
  return [next, ...older].slice(0, MAX_NOTICES);
}
