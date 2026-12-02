// O padrão geral do índice de busca (Configurações > Busca). Puro: a interface e o worker conferem com as mesmas regras.
import { INDEX_RULE } from './search-index-pure.js';
import type { SearchIndexDefaults, SearchIndexMode } from './types/ipc.js';

export const INDEX_MODES: readonly SearchIndexMode[] = ['auto', 'always', 'never'];
export const MIN_LIMIT_MB = 16;
export const MAX_LIMIT_MB = 1024 * 1024;
/** O que a tela oferece para a regra de ativação. */
export const RULE_FILES = [10_000, 50_000, 100_000] as const;
export const RULE_TEXT_GB = [1, 2, 5] as const;
export const RULE_SLOW_MS = [1000, 1500, 3000] as const;

export const clampLimitMB = (n: number): number => Math.min(MAX_LIMIT_MB, Math.max(MIN_LIMIT_MB, Math.floor(n)));

export const standardDefaults = (): SearchIndexDefaults => ({ mode: 'auto', limitMB: 2048, rule: { files: INDEX_RULE.files, textBytes: INDEX_RULE.textBytes, slowMs: INDEX_RULE.slowMs } });

/** Lê o que vier (arquivo, preferência importada): cada valor estranho volta ao padrão, sem derrubar os outros. */
export function parseIndexDefaults(v: unknown): SearchIndexDefaults {
  const d = standardDefaults();
  if (!v || typeof v !== 'object') return d;
  const o = v as { mode?: unknown; limitMB?: unknown; rule?: unknown };
  const mode = INDEX_MODES.find((x) => x === o.mode);
  if (mode) d.mode = mode;
  if (typeof o.limitMB === 'number' && Number.isFinite(o.limitMB)) d.limitMB = clampLimitMB(o.limitMB);
  const r = (o.rule && typeof o.rule === 'object' ? o.rule : {}) as Record<string, unknown>;
  d.rule.files = RULE_FILES.find((x) => x === r.files) ?? d.rule.files;
  d.rule.textBytes = RULE_TEXT_GB.map((g) => g * 1024 ** 3).find((x) => x === r.textBytes) ?? d.rule.textBytes;
  d.rule.slowMs = RULE_SLOW_MS.find((x) => x === r.slowMs) ?? d.rule.slowMs;
  return d;
}
