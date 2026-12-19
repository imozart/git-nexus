// "Ferramentas de desenvolvedor" (#483): desligada por padrão. Ligada, o atalho (Ctrl+Shift+I, F12), o botão em Configurações › Avançado
// e o comando da paleta abrem o Inspecionar. O processo principal guarda a escolha, para o atalho valer sem perguntar à interface.
import { ref, watch } from 'vue';
import { api } from './api';

const KEY = 'gitnexus.devTools';
export const devToolsEnabled = ref(localStorage.getItem(KEY) === '1');
const send = (on: boolean): void => void api.setDevTools?.(on)?.catch?.(() => undefined);
watch(devToolsEnabled, (v) => {
  if (v) localStorage.setItem(KEY, '1');
  else localStorage.removeItem(KEY);
  send(v);
});
/** Na abertura: avisa o processo principal da escolha guardada. */
export const initDevTools = (): void => send(devToolsEnabled.value);
export const openDevTools = (): Promise<boolean> => api.openDevTools();
