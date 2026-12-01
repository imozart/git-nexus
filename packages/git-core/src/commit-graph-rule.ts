// A regra do commit-graph sem Node (vale no renderer, pelo `@git-nexus/git-core/pure`): a partir de quantos commits o Grafo pede para escrevê-lo.

/** Abaixo disso o `--topo-order` já é rápido sem o commit-graph (5 mil commits: dezenas de ms); acima, o custo cresce com o repositório. */
export const COMMIT_GRAPH_MIN = 5000;

/** O Grafo deve pedir o commit-graph? `total` é o "M" do "N de M commits". */
export function wantsCommitGraph(total: number | null | undefined): boolean {
  return typeof total === 'number' && total >= COMMIT_GRAPH_MIN;
}

/** O que `ensureCommitGraph` fez: escreveu, já havia, desligado por configuração, clone raso, falhou ou o repositório é pequeno. */
export type CommitGraphResult = 'written' | 'present' | 'disabled' | 'shallow' | 'failed' | 'small';
