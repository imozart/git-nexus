// Primeiro uso em etapas (#422): aberto ou não, e a etapa. Abre sozinho só para quem chega (first-run-core); depois, pelas Configurações
// (Geral > Primeiro uso) ou pela paleta. Terminar, pular ou fechar marca como visto (a mesma marca da antiga escolha de idioma, que esta
// janela substitui: quem já a viu não vê o primeiro uso de novo).
import { defineStore } from 'pinia';
import { ref } from 'vue';
import { LOCALE_ASKED_KEY } from '../i18n/core';
import { FIRST_RUN_STEPS, shouldOpenFirstRun } from '../first-run-core';

const read = (k: string): string | null => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};

export const useFirstRunStore = defineStore('first-run', () => {
  /** Ainda não visto (decide se abre sozinho quando o Git estiver certo). */
  const pending = ref(shouldOpenFirstRun({ savedLocale: read('gitnexus.locale'), asked: read(LOCALE_ASKED_KEY), gitOk: true }));
  const open = ref(false);
  const step = ref(0);
  const total = FIRST_RUN_STEPS.length;

  /** Abre na primeira etapa (pelas Configurações ou pela paleta, mesmo depois de visto). */
  function show(): void {
    step.value = 0;
    open.value = true;
  }
  /** Abre sozinho, uma vez, quando o Git estiver certo. */
  function maybeShow(gitOk: boolean): void {
    if (pending.value && gitOk && !open.value) show();
  }
  /** Terminou, pulou tudo ou fechou: não abre sozinho de novo. */
  function finish(): void {
    open.value = false;
    pending.value = false;
    try {
      localStorage.setItem(LOCALE_ASKED_KEY, '1');
    } catch {
      /* sem armazenamento: vale só nesta sessão */
    }
  }
  const next = (): void => (step.value + 1 >= total ? finish() : void step.value++);
  const back = (): void => void (step.value = Math.max(0, step.value - 1));
  const go = (i: number): void => void (step.value = Math.min(total - 1, Math.max(0, i)));

  return { pending, open, step, total, show, maybeShow, finish, next, back, go };
});
