// Como a pessoa prefere ver um diff (lembrado no localStorage, como as demais preferências). Uma cópia só, compartilhada pelo Staging, pelo detalhe do commit e pela
// comparação (#344): trocar "Lado a lado | Unificado" num lugar vale nos outros.
import { ref, watch } from 'vue';

export type DiffMode = 'split' | 'unified';

const MODE_KEY = 'gitnexus.diffMode';
const WORDS_KEY = 'gitnexus.diffWords';

/** Lado a lado (padrão) ou unificado. */
export const diffMode = ref<DiffMode>(localStorage.getItem(MODE_KEY) === 'unified' ? 'unified' : 'split');
watch(diffMode, (m) => localStorage.setItem(MODE_KEY, m));

/** Marcar o que mudou dentro da linha (palavra por palavra) no detalhe e na comparação. Ligado até a pessoa desligar. */
export const diffWords = ref(localStorage.getItem(WORDS_KEY) !== '0');
watch(diffWords, (v) => localStorage.setItem(WORDS_KEY, v ? '1' : '0'));
