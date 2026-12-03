// Material da janela (Mica, vibrancy): a preferência (desligada por padrão) e o `data-material` do <html>, que o CSS da faixa de abas usa. Quem sabe se o
// sistema suporta e liga o efeito é o processo principal; sem suporte, a faixa fica no cinza de sempre.
import { ref, watch } from 'vue';
import { parseMaterialPref, type MaterialPref, type MaterialState } from '../../shared/window-material';
import { api } from './api';
import { themePref } from './theme';

const KEY = 'gitnexus.windowMaterial';

export const materialPref = ref<MaterialPref>(parseMaterialPref(localStorage.getItem(KEY)));
/** O que o sistema respondeu; null enquanto não respondeu. */
export const materialState = ref<MaterialState | null>(null);

let turn = 0;
/** Pede ao processo principal. Ao desligar, a faixa volta a ser opaca antes de o efeito sair (a janela nunca fica vazada). */
export async function applyMaterial(): Promise<void> {
  const mine = ++turn;
  const root = document.documentElement;
  if (materialPref.value === 'off') delete root.dataset.material;
  try {
    const s = await api.setWindowMaterial({ pref: materialPref.value, theme: themePref.value });
    if (mine !== turn) return;
    materialState.value = s;
    if (s.active) root.dataset.material = 'on';
    else delete root.dataset.material;
  } catch {
    if (mine === turn) delete root.dataset.material; // sem resposta: o cinza de sempre
  }
}

watch(materialPref, (p) => {
  if (p === 'off') localStorage.removeItem(KEY);
  else localStorage.setItem(KEY, p);
});
watch([materialPref, themePref], () => void applyMaterial(), { immediate: true });
