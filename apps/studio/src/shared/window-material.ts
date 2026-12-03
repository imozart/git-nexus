// Material da janela (Mica no Windows 11, vibrancy no macOS): a decisão, sem Electron. Só a faixa de abas fica translúcida; o resto é sempre opaco.

export const MATERIAL_PREFS = ['auto', 'off'] as const;
export type MaterialPref = (typeof MATERIAL_PREFS)[number];
export type MaterialTheme = 'dark' | 'light' | 'system';

/** Por que não há material: o sistema não tem, o Windows é antigo, a moldura é a do sistema ou a pessoa pediu menos transparência (ou alto contraste). */
export type MaterialBlock = 'platform' | 'old' | 'frame' | 'transparency';
export type MaterialKind = 'mica' | 'vibrancy';
export type MaterialState = { active: boolean; kind: MaterialKind | null; blocked: MaterialBlock | null };

/** Windows 11 22H2: a primeira versão em que o Electron liga o Mica. */
export const MICA_MIN_BUILD = 22621;

/** Quanto da cor do tema fica por cima do material na faixa de abas (%): mantém 4,5:1 no pior papel de parede do Mica (conta no teste). */
export const MATERIAL_TINT = 55;

/** O número da compilação em "10.0.26300" (`os.release()`), ou 0. */
export function windowsBuild(release: string): number {
  const m = /^\d+\.\d+\.(\d+)/.exec(release);
  return m ? Number(m[1]) : 0;
}

export interface MaterialSystem {
  platform: string;
  release: string;
  /** A moldura é a do sistema (GITNEXUS_NATIVE_FRAME=1). */
  nativeFrame: boolean;
  /** O sistema pede menos transparência ou alto contraste. */
  reduced: boolean;
}

export function windowMaterial(s: MaterialSystem, pref: MaterialPref): MaterialState {
  const none = (blocked: MaterialBlock): MaterialState => ({ active: false, kind: null, blocked });
  if (s.platform !== 'win32' && s.platform !== 'darwin') return none('platform');
  if (s.platform === 'win32' && windowsBuild(s.release) < MICA_MIN_BUILD) return none('old');
  if (s.nativeFrame) return none('frame');
  if (s.reduced) return none('transparency');
  return { active: pref === 'auto', kind: s.platform === 'win32' ? 'mica' : 'vibrancy', blocked: null };
}

/** A escolha guardada; sem escolha (ou valor desconhecido) é desligado. */
export const parseMaterialPref = (v: unknown): MaterialPref => (v === 'auto' ? 'auto' : 'off');

/** O pedido da interface (IPC). Devolve null se o formato não serve. */
export function parseMaterialInput(input: unknown): { pref: MaterialPref; theme: MaterialTheme } | null {
  const { pref, theme } = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  if (pref !== 'auto' && pref !== 'off') return null;
  if (theme !== 'dark' && theme !== 'light' && theme !== 'system') return null;
  return { pref, theme };
}
