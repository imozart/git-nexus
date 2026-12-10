// Preferência "resolvedor de conflitos": a tela nova (MergeResolver.vue) é a padrão desde a issue #299. A antiga (MergeConflictResolver.vue) continua por
// duas versões estáveis, pela preferência ("Usar a tela antiga") e por um botão em cada arquivo, e sai na versão `OLD_RESOLVER_REMOVED_IN`.
import { ref, watch } from 'vue';
import { LEGACY_LOG_MAX, appendLegacyUse, parseLegacyLog, useNewResolver } from './conflict-resolver-core';

const KEY = 'gitnexus.newConflictResolver';
/** Quando a pessoa voltou para a tela antiga (só neste computador, nunca enviado). Não é preferência: não entra na exportação. */
const LOG_KEY = 'gitnexus.oldResolverLog';
/** A pergunta do motivo aparece uma vez só. */
const ASKED_KEY = 'gitnexus.oldResolverAsked';

/** Fica no localStorage (no diretório portátil do app), como as demais preferências. Sem valor gravado = tela nova. */
export const newConflictResolver = ref(useNewResolver(localStorage.getItem(KEY)));
watch(newConflictResolver, (v) => localStorage.setItem(KEY, v ? '1' : '0'));

/** Quantas vezes (dos últimos `LEGACY_LOG_MAX` registros) a pessoa voltou para a tela antiga. */
export const legacyUses = ref(parseLegacyLog(localStorage.getItem(LOG_KEY)).length);

/** A janela que pergunta, uma vez, por que a pessoa voltou para a tela antiga (fica no App, para servir à tela de conflitos e às Configurações). */
export const askLegacyReason = ref(false);

/** Registra mais uma volta para a tela antiga e, na primeira vez, abre a pergunta do motivo. */
export function recordLegacyUse(now = new Date()): { ask: boolean } {
  const log = appendLegacyUse(parseLegacyLog(localStorage.getItem(LOG_KEY)), now.toISOString());
  localStorage.setItem(LOG_KEY, JSON.stringify(log));
  legacyUses.value = Math.min(log.length, LEGACY_LOG_MAX);
  const ask = localStorage.getItem(ASKED_KEY) !== '1';
  if (ask) {
    localStorage.setItem(ASKED_KEY, '1');
    askLegacyReason.value = true;
  }
  return { ask };
}

watch(newConflictResolver, (v, old) => {
  if (old && !v) recordLegacyUse();
});
