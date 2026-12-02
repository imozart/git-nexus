// Regras (puras) das preferências de Geral e Aparência: o que é aceito e o padrão de cada uma. Um valor estranho (arquivo importado, versão futura) volta ao padrão.

export const FETCH_MINUTES = [1, 5, 15, 30, 60] as const;
export const DEFAULT_FETCH_MINUTES = 5;
export const parseFetchMinutes = (raw: string | null): number => FETCH_MINUTES.find((n) => String(n) === raw) ?? DEFAULT_FETCH_MINUTES;

export const START_IN = ['home', 'last'] as const;
export type StartIn = (typeof START_IN)[number];
export const parseStartIn = (raw: string | null): StartIn => (raw === 'last' ? 'last' : 'home');

export const UI_DENSITIES = ['compact', 'comfortable'] as const;
export type UiDensity = (typeof UI_DENSITIES)[number];
export const parseUiDensity = (raw: string | null): UiDensity => (raw === 'comfortable' ? 'comfortable' : 'compact');

/**
 * As confirmações que podem ser desligadas: só as de ações que têm volta (descartar guarda cópia e oferece Desfazer; cherry-pick e revert criam um commit novo).
 * As demais (apagar, forçar envio, abortar, reescrever a história) perguntam sempre e não entram aqui.
 */
export const OPTIONAL_CONFIRMS = ['discard', 'commitOps'] as const;
export type OptionalConfirm = (typeof OPTIONAL_CONFIRMS)[number];
/** Guardado como a lista das desligadas ("discard,commitOps"). */
export const parseConfirmOff = (raw: string | null): OptionalConfirm[] => OPTIONAL_CONFIRMS.filter((c) => (raw ?? '').split(',').includes(c));

/** Quantos repositórios reabrem de uma vez, no máximo (cada um lê o estado do Git). */
export const MAX_REOPEN = 8;
export interface OpenTabs {
  ids: string[];
  active: string | null;
}
/** As abas da última vez. `active` nulo = a tela inicial. */
export function parseOpenTabs(raw: string | null): OpenTabs {
  try {
    const v = JSON.parse(raw ?? '') as Partial<OpenTabs> | null;
    if (!v || !Array.isArray(v.ids)) return { ids: [], active: null };
    const ids = [...new Set(v.ids.filter((x): x is string => typeof x === 'string'))].slice(0, MAX_REOPEN);
    return { ids, active: typeof v.active === 'string' && ids.includes(v.active) ? v.active : null };
  } catch {
    return { ids: [], active: null };
  }
}
