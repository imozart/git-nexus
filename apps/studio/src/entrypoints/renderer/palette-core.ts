// Paleta de comandos no estilo novo (#419): o ícone de cada comando, as duas seções (Ações e Repositórios) e o texto à direita de um repositório.
// Sem Vue nem store, para o teste de unidade.
import type { GnIconName } from '@git-nexus/ui-kit';
import type { RepoGroups } from '@git-nexus/git-core/pure';

/** O que a paleta precisa saber de um comando (o resto fica no store). */
export interface PaletteItem {
  id: string;
  icon?: GnIconName;
  /** `repo` = abrir um repositório (vai para a seção Repositórios). */
  kind?: 'repo';
}

// pela ordem: a primeira regra que casa com o id dá o ícone
const ICON_RULES: Array<[RegExp, GnIconName]> = [
  [/^open\./, 'folder'],
  [/^go\.home$/, 'repos'],
  [/^(go\.prs|tools\.hosting)$/, 'pull-request'],
  [/^(go\.search|search\.)/, 'search'],
  [/^(go\.alerts|app\.notif|app\.alerts)/, 'bell'],
  [/^go\.teams$/, 'users'],
  [/^(go\.help|app\.shortcuts|app\.tour)$/, 'help'],
  [/^app\.palette$/, 'search'],
  [/^tab\./, 'layout'],
  [/^app\.zoom/, 'adjustments'],
  [/^app\.settings/, 'settings'],
  [/^app\.ligatures$/, 'code'],
  [/^app\.update/, 'update'],
  [/^app\.taskbar/, 'info'],
  [/^repo\.clone$/, 'copy'],
  [/^app\.(theme|font|lang)/, 'adjustments'],
  [/^(repo\.new|tools\.newWorktree)$/, 'plus'],
  [/^repo\.add$/, 'folder'],
  [/^repo\.scan$/, 'search'],
  [/(cleanup|discard)/i, 'trash'],
  [/(status|refresh)/i, 'refresh'],
  [/(fetch)/i, 'cloud'],
  [/(pull)/i, 'pull'],
  [/(push)/i, 'push'],
  [/^repo\.batch$/, 'repos'],
  [/(history|entered|lines)/i, 'history'],
  [/^view\.staging$/, 'commit'],
  [/^view\.graph$/, 'git-branch'],
  [/^(view\.tools|tools\.ops)$/, 'adjustments'],
  [/(merge)/i, 'git-merge'],
  [/^ops\.abort$/, 'x'],
  [/(stash)/i, 'stash'],
  [/^tools\.version$/, 'tag'],
  [/(rebase|autosquash|fixup)/i, 'rebase'],
  [/^tools\.rerere$/, 'reset'],
  [/(worktree|openFolder)/i, 'folder'],
  [/^tools\.bisect$/, 'search'],
  [/(\.file$|nextFile|prevFile)/, 'file'],
  [/(terminal)/i, 'terminal'],
  [/(copy)/i, 'copy'],
  [/(editor)/i, 'external'],
  [/(unstage)/i, 'minus'],
  [/(stage)/i, 'check'],
  [/(commit)/i, 'commit'],
  [/(nextDiff)/, 'arrow-down'],
  [/(prevDiff)/, 'arrow-up'],
  [/(view\.split)/, 'diff-split'],
  [/(view\.unified)/, 'diff-unified'],
  [/(blame)/i, 'person'],
  [/(lfs|submodule)/i, 'package'],
  [/(collapse|toggle)/i, 'layout'],
  [/(branch|checkout|switch)/i, 'git-branch'],
  [/(tag)/i, 'tag'],
  [/(cherry)/i, 'cherry-pick'],
  [/(revert)/i, 'revert'],
  [/(compare|diff)/i, 'compare'],
];

/** O ícone do comando: o que ele pede, senão o que a regra do id diz, senão uma seta. */
export function commandIcon(c: PaletteItem): GnIconName {
  if (c.icon) return c.icon;
  if (c.kind === 'repo') return 'folder';
  return ICON_RULES.find(([re]) => re.test(c.id))?.[1] ?? 'arrow-right';
}

export interface PaletteSection<T> {
  id: 'actions' | 'repos';
  items: T[];
  /** Posição do primeiro item na lista inteira (para o índice do teclado). */
  start: number;
}

/**
 * Separa a lista (já na ordem da busca) em Ações e Repositórios, sem mudar a ordem dentro de cada uma; seção vazia não aparece. Ações vêm antes,
 * a não ser que, numa busca (`ranked`), o melhor resultado seja um repositório ("api" acha api-pedidos antes de qualquer ação com a, p e i
 * espalhados). Sem busca a lista vem pelos usados há pouco, e as Ações ficam sempre antes.
 */
export function paletteSections<T extends PaletteItem>(list: readonly T[], ranked = false): PaletteSection<T>[] {
  const actions = list.filter((c) => c.kind !== 'repo');
  const repos = list.filter((c) => c.kind === 'repo');
  const order: Array<['actions' | 'repos', T[]]> = ranked && list[0]?.kind === 'repo' ? [['repos', repos], ['actions', actions]] : [['actions', actions], ['repos', repos]];
  const out: PaletteSection<T>[] = [];
  let start = 0;
  for (const [id, items] of order) {
    if (!items.length) continue;
    out.push({ id, items, start });
    start += items.length;
  }
  return out;
}

/** A lista na ordem em que aparece na tela: é por ela que as setas andam. */
export const paletteOrder = <T extends PaletteItem>(list: readonly T[], ranked = false): T[] => paletteSections(list, ranked).flatMap((s) => s.items);

/** O texto à direita de um repositório: os grupos em que ele está (no máximo 2, e "+N"), ou nada. */
export function repoHint(repoId: string, groups: Pick<RepoGroups, 'groups'>): string {
  const names = groups.groups.filter((g) => g.repoIds.includes(repoId)).map((g) => g.name);
  if (names.length <= 2) return names.join(', ');
  return `${names.slice(0, 2).join(', ')} +${names.length - 2}`;
}
