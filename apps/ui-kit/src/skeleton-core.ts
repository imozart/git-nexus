// Larguras e quantidade de linhas do GnSkeleton. Funções puras.

const WIDTHS = [72, 48, 86, 60, 40, 78, 54];

/** Largura da barra: varia de linha para linha (parece texto), mas é sempre a mesma na mesma posição (nada muda a cada desenho). */
export const skeletonWidth = (row: number, cell: number): string => `${WIDTHS[(row * 3 + cell * 2) % WIDTHS.length]}%`;

/** Quantas linhas cabem na área à vista, sem passar dela (não cria barra de rolagem). Sempre de 1 a `max`. */
export const rowsThatFit = (viewport: number, rowHeight: number, max = 60): number => Math.min(max, Math.max(1, Math.floor(viewport / Math.max(1, rowHeight)) || 1));
