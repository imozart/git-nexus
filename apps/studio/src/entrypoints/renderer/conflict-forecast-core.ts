// Previsão de conflito (#298), a parte pura da tela: do resultado do núcleo para o selo (cor, ícone e texto). Sem Vue: testável.
import type { ConflictPreview, PreviewConflictKind } from '@git-nexus/git-core/pure';
import type { MessageKey } from './i18n';

export interface ForecastView {
  /** success: sem conflito; warn: vai conflitar; neutral: não deu para prever. */
  tone: 'success' | 'warn' | 'neutral';
  icon: 'check' | 'alert' | 'history';
  key: MessageKey;
  vars: Record<string, string | number>;
}

/** Nome de cada tipo de conflito, em palavras. */
export const KIND_KEY: Record<PreviewConflictKind, MessageKey> = {
  content: 'fc.kind.content',
  'both-added': 'fc.kind.bothAdded',
  'modify-delete': 'fc.kind.modifyDelete',
  rename: 'fc.kind.rename',
  binary: 'fc.kind.binary',
  submodule: 'fc.kind.submodule',
  other: 'fc.kind.other',
};

const UNAVAILABLE_KEY = {
  'old-git': 'fc.un.oldGit',
  unrelated: 'fc.un.unrelated',
  timeout: 'fc.un.timeout',
  aborted: 'fc.un.aborted',
  error: 'fc.un.error',
} as const satisfies Record<string, MessageKey>;

/** O selo de um resultado. Nunca diz "talvez": ou o Git respondeu, ou o selo diz por que não deu. */
export function forecastView(p: ConflictPreview): ForecastView {
  if (p.state === 'clean') {
    if (p.nothing) return { tone: 'success', icon: 'check', key: 'fc.nothing', vars: {} };
    if (p.op === 'rebase') return { tone: 'success', icon: 'check', key: 'fc.clean.rebase', vars: { n: p.steps ?? 0 } };
    if (p.op === 'cherry-pick') return { tone: 'success', icon: 'check', key: 'fc.clean.pick', vars: {} };
    return { tone: 'success', icon: 'check', key: 'fc.clean.merge', vars: {} };
  }
  if (p.state === 'conflict') return { tone: 'warn', icon: 'alert', key: 'fc.conflict', vars: { n: p.files.length } };
  return { tone: 'neutral', icon: 'history', key: UNAVAILABLE_KEY[p.reason], vars: { needs: p.needs ?? '2.38', msg: p.message ?? '' } };
}

/** Quantos arquivos a lista mostra; o resto vira "e mais N". */
export const FORECAST_LIST_MAX = 50;
