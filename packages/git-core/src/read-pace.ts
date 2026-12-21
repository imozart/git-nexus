// Índice de busca (#322): quantos arquivos ler em paralelo na construção. Disco rápido aguenta mais leituras juntas; disco lento ou pasta de rede
// piora com elas. Mede a vazão de cada lote e fica com a largura que leu mais arquivos por segundo.

/** As larguras tentadas, da menor para a maior: 8 era a fixa de antes. */
export const READ_WIDTHS = [8, 16, 32] as const;
/** Lote pequeno demais não serve de medida (o tempo é ruído). */
const MIN_SAMPLE = 200;
/** Outra largura só ganha quando lê pelo menos 10% mais rápido. */
const GAIN = 1.1;

export class ReadPace {
  private at = 0;
  private readonly rates: Array<number | undefined> = READ_WIDTHS.map(() => undefined);

  get width(): number {
    return READ_WIDTHS[this.at]!;
  }

  /** Um lote de `files` arquivos levou `ms`: sobe uma vez para cada largura ainda não medida e depois fica com a mais rápida. */
  observe(files: number, ms: number): void {
    if (files < MIN_SAMPLE || ms <= 0) return;
    const rate = files / ms;
    const old = this.rates[this.at];
    this.rates[this.at] = old === undefined ? rate : (old + rate) / 2;
    const up = this.at + 1;
    // só sobe se a largura atual não ficou mais lenta que a anterior (no disco lento, para logo)
    const below = this.rates[this.at - 1];
    if (up < READ_WIDTHS.length && this.rates[up] === undefined && (below === undefined || this.rates[this.at]! >= below)) {
      this.at = up;
      return;
    }
    let best = this.at;
    for (let k = 0; k < READ_WIDTHS.length; k++) {
      const r = this.rates[k];
      if (r !== undefined && r > this.rates[best]! * GAIN) best = k;
    }
    this.at = best;
  }
}

/** Roda `next` em `width` filas ao mesmo tempo até ela devolver `null` (sem trabalho): sem esperar o mais lento de cada grupo. */
export async function runPool(width: number, next: () => Promise<void> | null): Promise<void> {
  const lane = async (): Promise<void> => {
    for (let p = next(); p; p = next()) await p;
  };
  await Promise.all(Array.from({ length: width }, lane));
}
