// Preferências de Geral e Aparência (Configurações): iniciar em, confirmações e densidade. Guardadas no localStorage, valem na hora; o padrão não guarda chave.
import { ref, watch } from 'vue';
import { parseConfirmOff, parseStartIn, parseUiDensity, type OptionalConfirm, type StartIn, type UiDensity } from './prefs-core';

const PREFIX = 'gitnexus.';
function keep(key: string, value: string, standard: string): void {
  if (value === standard) localStorage.removeItem(PREFIX + key);
  else localStorage.setItem(PREFIX + key, value);
}

export const startIn = ref<StartIn>(parseStartIn(localStorage.getItem(`${PREFIX}startIn`)));
watch(startIn, (v) => keep('startIn', v, 'home'));

export const confirmOff = ref<OptionalConfirm[]>(parseConfirmOff(localStorage.getItem(`${PREFIX}confirmOff`)));
watch(confirmOff, (v) => keep('confirmOff', v.join(','), ''));
/** Esta ação ainda pergunta antes? */
export const asksBefore = (c: OptionalConfirm): boolean => !confirmOff.value.includes(c);
export function setAsksBefore(c: OptionalConfirm, on: boolean): void {
  confirmOff.value = on ? confirmOff.value.filter((x) => x !== c) : [...confirmOff.value.filter((x) => x !== c), c];
}

/** O atributo `data-density` do <html>, que os tokens de espaço do ui-kit leem (tokens.scss). */
export const uiDensity = ref<UiDensity>(parseUiDensity(localStorage.getItem(`${PREFIX}density`)));
watch(
  uiDensity,
  (v) => {
    keep('density', v, 'compact');
    if (v === 'comfortable') document.documentElement.dataset.density = v;
    else delete document.documentElement.dataset.density;
  },
  { immediate: true },
);
