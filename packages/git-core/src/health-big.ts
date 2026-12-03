// Saúde do repositório (#310): os maiores arquivos de toda a história. Só lê, em fluxo (nada de guardar a lista inteira na memória), e pode ser parado.
import type { BigFile } from './health-pure.js';
import { checkStopped } from './health.js';
import { runGit } from './runner.js';

export const BIG_FILES = 20;
/** Quantos candidatos guardar: os que nenhuma branch ou tag alcança (restos de rebase, por exemplo) saem depois. */
const CANDIDATES = 1000;

/** Chama `line` para cada linha completa; os bytes que não são UTF-8 válido só aparecem trocados no caminho, nunca no hash. */
function lines(line: (l: string) => void): { push: (chunk: Buffer) => void; end: () => void } {
  const dec = new TextDecoder();
  let rest = '';
  const feed = (s: string): void => {
    const parts = (rest + s).split('\n');
    rest = parts.pop()!;
    for (const p of parts) line(p);
  };
  return {
    push: (c) => feed(dec.decode(c, { stream: true })),
    end: () => {
      feed(dec.decode());
      if (rest) line(rest);
      rest = '';
    },
  };
}

/** Guarda só os `max` maiores, sem ordenar tudo a cada linha. */
export function topBy(max: number): { add: (hash: string, size: number) => void; list: () => { hash: string; size: number }[] } {
  let kept: { hash: string; size: number }[] = [];
  let floor = -1;
  const trim = (): void => {
    kept.sort((a, b) => b.size - a.size || (a.hash < b.hash ? -1 : 1));
    kept = kept.slice(0, max);
    if (kept.length === max) floor = kept[max - 1]!.size;
  };
  return {
    add: (hash, size) => {
      if (size < floor) return;
      kept.push({ hash, size });
      if (kept.length >= max * 2) trim();
    },
    list: () => {
      trim();
      return kept;
    },
  };
}

/** Os maiores arquivos que alguma branch ou tag ainda alcança, com onde estão, quem os trouxe e se continuam no commit atual. */
export async function findBigFiles(repoPath: string, signal: AbortSignal, max = BIG_FILES): Promise<BigFile[]> {
  const stream = async (args: string[], line: (l: string) => void, check = true): Promise<void> => {
    const l = lines(line);
    await runGit(repoPath, args, { check, signal, discardStdout: true, onStdout: l.push });
    l.end();
    checkStopped(signal);
  };
  checkStopped(signal);

  const top = topBy(CANDIDATES);
  await stream(['cat-file', '--batch-check=%(objecttype) %(objectsize) %(objectname)', '--batch-all-objects', '--unordered'], (l) => {
    if (!l.startsWith('blob ')) return;
    const at = l.indexOf(' ', 5);
    top.add(l.slice(at + 1), Number(l.slice(5, at)));
  });
  const sizes = new Map(top.list().map((b) => [b.hash, b.size]));

  // o caminho de cada um; quem não aparece aqui não faz parte de nenhuma branch nem tag
  const paths = new Map<string, string>();
  await stream(['rev-list', '--objects', '--all'], (l) => {
    const at = l.indexOf(' ');
    if (at > 0 && sizes.has(l.slice(0, at)) && !paths.has(l.slice(0, at))) paths.set(l.slice(0, at), l.slice(at + 1));
  });
  const big = [...sizes].filter(([hash]) => paths.has(hash)).slice(0, max);

  const inHead = new Map<string, string>();
  const wanted = new Set(big.map(([hash]) => hash));
  const head = await runGit(repoPath, ['rev-parse', '--verify', '--quiet', 'HEAD^{commit}'], { check: false, signal });
  checkStopped(signal);
  if (head.code === 0) {
    await stream(['ls-tree', '-r', 'HEAD'], (l) => {
      // "100644 blob <hash>\t<caminho>" (o Git põe aspas num caminho incomum: vale o que já sabemos)
      const tab = l.indexOf('\t');
      const hash = l.slice(0, tab).split(' ')[2] ?? '';
      if (wanted.has(hash) && !inHead.has(hash)) inHead.set(hash, l[tab + 1] === '"' ? paths.get(hash)! : l.slice(tab + 1));
    });
  }

  // quem trouxe: o primeiro commit em que o arquivo aparece, olhando só os caminhos que interessam (uma passada, e não uma por arquivo)
  const from = new Map<string, NonNullable<BigFile['commit']>>();
  if (big.length) {
    let commit: NonNullable<BigFile['commit']> | null = null;
    const where = [...new Set(big.map(([hash]) => paths.get(hash)!))];
    await stream(['--literal-pathspecs', 'log', '--all', '--reverse', '--root', '--raw', '--no-abbrev', '--no-renames', '--no-color', '--no-show-signature', '--format=%x01%H%x00%an%x00%at%x00%s', '--', ...where], (l) => {
      if (l.startsWith('\x01')) {
        const [hash, author, at, subject] = l.slice(1).split('\0');
        commit = { hash: hash!, author: author ?? '', date: Number(at) * 1000, subject: subject ?? '' };
      } else if (l.startsWith(':') && commit) {
        const blob = l.split(' ')[3] ?? '';
        if (wanted.has(blob) && !from.has(blob)) from.set(blob, commit);
      }
    });
  }
  return big.map(([hash, size]) => ({ hash, size, path: inHead.get(hash) ?? paths.get(hash)!, inHead: inHead.has(hash), commit: from.get(hash) ?? null }));
}
