// Faixas de largura de um contêiner (não da janela). Puro, para testar.

export type Band = 'wide' | 'compact' | 'narrow';
export interface Limits {
  /** Abaixo disto: compacto (só ícones). */
  compact: number;
  /** Abaixo disto: estreito (menu, textos escondidos). */
  narrow: number;
}
/** Largura 0 = elemento escondido (outra visão na tela): não é "estreito". */
export const bandOf = (width: number, l: Limits): Band => (width <= 0 ? 'wide' : width < l.narrow ? 'narrow' : width < l.compact ? 'compact' : 'wide');

export const HEAD_LIMITS: Limits = { compact: 1100, narrow: 800 };
export const DIFF_LIMITS: Limits = { compact: 760, narrow: 520 };
export const GRAPH_LIMITS: Limits = { compact: 1260, narrow: 900 }; // 1260: o contador com "· todas as branches" só aparece quando a barra cabe numa linha (a barra lateral do repositório, #411, tira ~230 px)
/** Ferramentas: com menos que isto, o detalhe abre dentro da lista em vez de ao lado. */
export const DETAIL_LIMITS: Limits = { compact: 860, narrow: 0 }; // 860: a 1500 px, com a barra lateral do repositório (#411) aberta, Tags e Operações ainda ficam lado a lado
export const BODY_LIMITS: Limits = { compact: 1200, narrow: 860 };

/** Largura dos painéis laterais do Staging em cada faixa: encolhem antes de esmagar o diff. */
export const PANELS: Record<Band, { files: number; commit: number }> = {
  wide: { files: 300, commit: 360 },
  compact: { files: 240, commit: 300 },
  narrow: { files: 165, commit: 225 }, // a barra da esquerda (#408) come 56 px: os painéis cedem para o diff
};
