// Zoom da interface visto daqui. Quem manda é o processo principal (o teclado muda o zoom sem passar pela interface): aqui fica uma cópia, para a tela de
// Configurações mostrar e para a exportação levar.
import { ref } from 'vue';
import { api } from './api';

const KEY = 'gitnexus.zoom';
export const zoom = ref(1);

function keep(z: number): number {
  zoom.value = z;
  if (z === 1) localStorage.removeItem(KEY);
  else localStorage.setItem(KEY, String(z));
  return z;
}
export async function setZoom(to: 'in' | 'out' | 'reset' | number): Promise<number> {
  return keep(await api.setZoom(to));
}
export async function readZoom(): Promise<void> {
  keep(await api.getZoom());
}
let timer: ReturnType<typeof setTimeout> | undefined;
/** Mudar o zoom (por onde for) muda o tamanho da página em pixels: é o sinal para reler. */
export function watchZoom(): () => void {
  const onResize = (): void => {
    clearTimeout(timer);
    timer = setTimeout(() => void readZoom().catch(() => undefined), 300);
  };
  window.addEventListener('resize', onResize);
  void readZoom().catch(() => undefined);
  return () => {
    clearTimeout(timer);
    window.removeEventListener('resize', onResize);
  };
}
