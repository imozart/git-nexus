// Busca automática (fetch em segundo plano): mantém o adiante/atrás do indicador fiel ao remoto. Silenciosa: falha de rede ou de credencial
// só deixa de atualizar (o git nunca pergunta senha aqui; veja NO_PROMPT no núcleo) e nunca mostra erro. Uma operação por vez por repositório
// (a mesma trava dos botões de buscar, atualizar e enviar: veja sync-ops.ts).
import { ref, watch } from 'vue';
import { api } from './api';
import { AUTO_FETCH_MIN_MS, dueForFetch } from './auto-fetch-core';
import { DEFAULT_FETCH_MINUTES, parseFetchMinutes } from './prefs-core';
import { runSyncOp } from './sync-ops';

const KEY = 'gitnexus.autoFetch';

/** Preferência "Buscar automaticamente" (ligada por padrão; fica no localStorage, ou seja, no diretório portátil). */
export const autoFetchEnabled = ref(localStorage.getItem(KEY) !== '0');
watch(autoFetchEnabled, (v) => localStorage.setItem(KEY, v ? '1' : '0'));

/** De quantos em quantos minutos (Configurações > Geral). */
const MINUTES_KEY = 'gitnexus.autoFetchMinutes';
export const autoFetchMinutes = ref(parseFetchMinutes(localStorage.getItem(MINUTES_KEY)));
watch(autoFetchMinutes, (v) => (v === DEFAULT_FETCH_MINUTES ? localStorage.removeItem(MINUTES_KEY) : localStorage.setItem(MINUTES_KEY, String(v))));

/** Última tentativa de cada repositório (vale entre telas: reabrir o repositório não busca de novo antes de passar o intervalo). */
const attempts = new Map<string, number>();

/** Período da verificação em segundo plano (a busca em si só roda se `dueForFetch`). */
export const AUTO_FETCH_TICK_MS = Math.min(60_000, AUTO_FETCH_MIN_MS);

/**
 * Busca no remoto se a preferência estiver ligada, se já passou o intervalo e se não há outra operação em andamento neste repositório.
 * Devolve `true` só quando a busca terminou com sucesso (aí vale reler o resumo); em qualquer outro caso, `false` e sem erro.
 */
export async function autoFetch(repoPath: string, lastFetch: number | null | undefined, now = Date.now()): Promise<boolean> {
  if (!autoFetchEnabled.value || !dueForFetch(now, attempts.get(repoPath), lastFetch, autoFetchMinutes.value * 60_000)) return false;
  try {
    const r = await runSyncOp(
      repoPath,
      'fetch',
      () => {
        attempts.set(repoPath, now);
        return api.fetchRepo(repoPath, true); // em segundo plano: nunca abre diálogo de credencial
      },
      true,
    );
    return r?.ok === true;
  } catch {
    return false;
  }
}
