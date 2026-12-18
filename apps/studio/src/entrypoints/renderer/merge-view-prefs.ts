// Como o usuário prefere ver o resolvedor de conflitos (lembrado por usuário, no localStorage como as demais preferências):
// a visão lado a lado, ignorar diferença de espaços e mostrar caracteres invisíveis.
import { ref, watch } from 'vue';

const flag = (key: string, on = false) => {
  const r = ref(on ? localStorage.getItem(key) !== '0' : localStorage.getItem(key) === '1');
  watch(r, (v) => localStorage.setItem(key, v ? '1' : '0'));
  return r;
};

/** Três colunas (nosso | resultado | deles) em vez do arquivo com os cartões. É a visão padrão desde a #414: só '0' guardado a desliga. */
export const mergeSideBySide = flag('gitnexus.mergeView.sideBySide', true);
/** Espaços não contam na comparação: reclassifica os conflitos que só diferem neles. */
export const mergeIgnoreSpace = flag('gitnexus.mergeView.ignoreSpace');
/** Desenha espaço, tab e fim de linha. */
export const mergeShowInvisibles = flag('gitnexus.mergeView.invisibles');
