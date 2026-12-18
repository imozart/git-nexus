// Primeiro uso em etapas (#422): a parte pura (sem tela), testada à parte. A janela (FirstRunDialog) e o estado (stores/first-run) usam isto.
import { shouldAskLocale } from './i18n/core';

/** As etapas, na ordem da coluna da esquerda. */
export const FIRST_RUN_STEPS = ['look', 'git', 'team'] as const;
export type FirstRunStep = (typeof FIRST_RUN_STEPS)[number];

/**
 * Abrir o primeiro uso sozinho? Só para quem chega (nada guardado: quem atualiza de uma versão anterior já tem o idioma e não o vê) e só com o
 * Git certo: sem Git, a tela que bloqueia o app (GitGate) vem antes, e o primeiro uso aparece quando ela sai.
 */
export function shouldOpenFirstRun(o: { savedLocale: string | null; asked: string | null; gitOk: boolean }): boolean {
  return shouldAskLocale(o.savedLocale, o.asked) && o.gitOk;
}

/** O que a coluna mostra em cada etapa: feita (já passou por ela), a atual, ou ainda por vir. */
export type StepMark = 'done' | 'current' | 'todo';
export function stepMark(i: number, current: number): StepMark {
  return i < current ? 'done' : i === current ? 'current' : 'todo';
}

/**
 * O texto do campo "Seu time" é o endereço de um repositório (clonar e entrar), e não um arquivo ou pasta deste computador? `https://`,
 * `ssh://`, `git://`, `file://` e o formato do scp (`git@servidor:grupo/repo`). Um caminho do Windows (`C:\times`) tem ":" mas não é endereço.
 */
export function isRepoAddress(text: string): boolean {
  const s = text.trim();
  if (/^(https?|ssh|git):\/\/[^\s/]+\/\S+/i.test(s)) return true;
  if (/^file:\/\/\/?\S+/i.test(s)) return true; // um repositório nesta máquina ou na rede, pelo endereço (o git aceita)
  // scp: usuário@servidor:caminho (sem espaço; o servidor tem mais de uma letra, então "C:\..." não casa)
  return /^[\w.-]+@[\w.-]{2,}:[^\s\\]\S*$/.test(s);
}
