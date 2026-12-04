// Saúde do repositório (#310): os tipos, sem disco nem Git.

/** Por que vale a pena otimizar. */
export type HealthReason = 'loose' | 'packs';

/** O que dá para ligar e desligar pela tela. */
export type HealthOption = 'fsmonitor' | 'untrackedCache' | 'maintenance';
/** Uma boa prática: um aviso (com exemplo) ou uma opção ligada ou desligada. `custom`: a pessoa usa outro programa, e o app não mexe. */
export type HealthTip =
  | { id: 'built'; n: number; sample: string }
  | { id: 'ignore'; sample: string }
  | { id: 'shallow' }
  | { id: 'partial' }
  | { id: HealthOption; on: boolean; custom?: boolean };

/** Um arquivo grande em algum ponto da história. */
export interface BigFile {
  hash: string;
  size: number;
  path: string;
  /** Está no commit atual (senão, só no histórico). */
  inHead: boolean;
  /** O commit que o trouxe; null se não deu para saber (por exemplo, só num merge). */
  commit: { hash: string; author: string; date: number; subject: string } | null;
}

/** A partir daqui um arquivo é destacado. */
export const HUGE_BYTES = 10 * 1024 * 1024;
/** A partir daqui a procura avisa antes: pode levar minutos. */
export const MANY_OBJECTS = 1_000_000;

const LFS_EXTENSIONS = new Set('7z aab ai apk avi bin bmp bz2 dll dmg doc docx dylib eot exe fbx flac gif gz ico iso jar jpeg jpg lib mkv mov mp3 mp4 msi obj ogg otf pdf png pptx psd rar so sqlite stl tar tgz tif tiff ttf wav webm webp woff woff2 xlsx xz zip'.split(' '));
/** A extensão costuma ser de arquivo binário, que o Git LFS guarda melhor. */
export function isLfsCandidate(path: string): boolean {
  const name = path.slice(path.lastIndexOf('/') + 1);
  const dot = name.lastIndexOf('.');
  return dot > 0 && LFS_EXTENSIONS.has(name.slice(dot + 1).toLowerCase());
}

/**
 * O comando que tiraria um arquivo de toda a história, só para copiar: o app NUNCA o executa. Um nome com algo que um terminal possa interpretar não ganha
 * comando (o nome vem do repositório, que pode ser de outra pessoa).
 */
export function filterRepoCommand(path: string): string | null {
  return /^[\p{L}\p{N}._/ +@=,-]+$/u.test(path) ? `git filter-repo --invert-paths --path="${path}"` : null;
}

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
  /** Boas práticas (as medidas feitas por uma versão anterior do app não têm). */
  tips?: HealthTip[];
  /** Os maiores arquivos da história, se a pessoa já procurou. */
  big?: { at: number; files: BigFile[] };
}

/** O que a tela inicial mostra da última medida. */
export type HealthBrief = Pick<HealthInfo, 'at' | 'gitBytes' | 'looseBytes' | 'reasons'>;
export const healthBrief = ({ at, gitBytes, looseBytes, reasons }: HealthInfo): HealthBrief => ({ at, gitBytes, looseBytes, reasons });

export interface HealthOptimized {
  before: number;
  after: number;
  info: HealthInfo;
}
