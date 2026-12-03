// Saúde do repositório (#310): os tipos, sem disco nem Git.

/** Por que vale a pena otimizar. */
export type HealthReason = 'loose' | 'packs';

/** Uma medida do repositório, com a hora em que foi feita. Tamanhos em bytes. */
export interface HealthInfo {
  at: number;
  /** Quanto a pasta `.git` inteira ocupa no disco (a comum, se é um worktree). */
  gitBytes: number;
  /** Objetos soltos: um arquivo cada, quase sem compactação. */
  loose: number;
  looseBytes: number;
  /** Objetos já dentro de pacotes. */
  packed: number;
  packs: number;
  packBytes: number;
  garbageBytes: number;
  /** Commits em todas as branches e tags. */
  commits: number;
  /** Arquivos versionados no commit atual e o tamanho deles. */
  files: number;
  filesBytes: number;
  reasons: HealthReason[];
}

export interface HealthOptimized {
  before: number;
  after: number;
  info: HealthInfo;
}
