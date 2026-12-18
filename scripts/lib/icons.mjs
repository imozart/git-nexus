// Ícones do app: a parte pura do scripts/sync-icons.mjs (sem disco), para testar.
// Todos vêm da Tabler Icons (MIT), na versão fixada no package.json da raiz. O app usa os próprios nomes (os que já existiam, como `git-branch` e
// `history`); a tabela abaixo diz de qual desenho da Tabler cada nome sai. Acrescentar um ícone = uma linha aqui e rodar `pnpm icons`.

/** Nome usado no app → nome do desenho na Tabler (contorno). Em ordem alfabética do nome do app. */
export const ICON_MAP = {
  alert: 'alert-triangle',
  'arrow-down': 'arrow-down',
  'arrow-right': 'arrow-right',
  'arrow-up': 'arrow-up',
  'arrows-swap': 'arrows-left-right',
  bell: 'bell',
  'brand-github': 'brand-github',
  'brand-gitlab': 'brand-gitlab',
  check: 'check',
  'cherry-pick': 'git-cherry-pick',
  'chevron-down': 'chevron-down',
  'chevron-right': 'chevron-right',
  code: 'code',
  commit: 'git-commit',
  copy: 'copy',
  cut: 'scissors',
  down: 'chevron-down',
  external: 'external-link',
  file: 'file',
  folder: 'folder',
  'git-branch': 'git-branch',
  'git-merge': 'git-merge',
  grip: 'grip-vertical',
  heartbeat: 'heartbeat',
  help: 'help-circle',
  info: 'info-circle',
  history: 'history',
  key: 'key',
  layout: 'layout-grid',
  left: 'chevron-left',
  minus: 'minus',
  more: 'dots',
  'no-upstream': 'cloud-off',
  package: 'package',
  pencil: 'pencil',
  person: 'user',
  plus: 'plus',
  point: 'point',
  pull: 'download',
  push: 'upload',
  stash: 'archive',
  filter: 'filter',
  'diff-split': 'layout-columns',
  compare: 'git-compare',
  adjustments: 'adjustments-horizontal',
  eye: 'eye',
  'diff-unified': 'layout-rows',
  'sidebar-collapse': 'layout-sidebar-left-collapse',
  'sidebar-expand': 'layout-sidebar-left-expand',
  'pull-request': 'git-pull-request',
  rebase: 'git-pull-request',
  refresh: 'refresh',
  repos: 'box-multiple',
  reset: 'arrow-back-up',
  revert: 'rotate',
  right: 'chevron-right',
  search: 'search',
  settings: 'settings',
  shield: 'shield-check',
  smile: 'mood-smile',
  star: 'star',
  success: 'circle-check',
  circle: 'circle',
  cloud: 'cloud',
  export: 'file-export',
  suggest: 'sparkles',
  switch: 'switch-horizontal',
  tag: 'tag',
  terminal: 'terminal-2',
  trash: 'trash',
  up: 'chevron-up',
  update: 'arrow-down-left',
  upgrade: 'circle-arrow-up',
  users: 'users',
  world: 'world',
  x: 'x',
};

const num = (n) => String(Math.round(n * 100) / 100);

/**
 * A única mudança nos desenhos: um ponto da Tabler é um traço de comprimento quase zero (`M12 16h.01`), que com traço 1,75 vira um ponto de 1,2 px
 * no ícone de 16 e menos de 1 px no de 12 (selos) e some na tela (#384). Vira um círculo de raio 0,4 no mesmo lugar, que o traço engrossa.
 */
export function dotsToCircles(d) {
  return d
    .split(/(?=M)/)
    .map((sub) => {
      const m = /^M\s*(-?[\d.]+)[ ,](-?[\d.]+)\s*([hvl])\s*(-?[\d.]+)(?:[ ,](-?[\d.]+))?\s*$/.exec(sub.trim());
      if (!m) return sub;
      const [x, y, a] = [Number(m[1]), Number(m[2]), Number(m[4])];
      const [dx, dy] = m[3] === 'h' ? [a, 0] : m[3] === 'v' ? [0, a] : [a, Number(m[5] ?? 0)];
      if (Math.hypot(dx, dy) >= 1) return sub;
      const cx = x + dx / 2, cy = y + dy / 2;
      return `M${num(cx - 0.4)} ${num(cy)}a.4 .4 0 1 0 .8 0a.4 .4 0 1 0 -.8 0`;
    })
    .join('');
}

/** O arquivo apps/ui-kit/src/components/icons.ts, sempre o mesmo para as mesmas entradas (ordem fixa, fim de linha LF). */
export function renderIcons(nodes, version, map = ICON_MAP) {
  const missing = Object.values(map).filter((n) => !nodes[n]);
  if (missing.length) throw new Error(`A Tabler ${version} não tem: ${missing.join(', ')}`);
  const lines = [];
  lines.push(
    '// GERADO por scripts/sync-icons.mjs: não edite à mão. Para acrescentar um ícone, ponha o nome em scripts/lib/icons.mjs e rode `pnpm icons`.',
    `// Desenhos da Tabler Icons ${version} (https://tabler.io/icons), licença MIT; o aviso de copyright e o texto da licença estão no`,
    '// THIRD_PARTY_NOTICES.md. Cada ícone é uma lista de caminhos SVG em grade 24x24 (nenhum HTML é interpolado); o GnIcon os desenha com traço 1,75.',
    '// Única mudança nos desenhos: os pontos viram um círculo pequeno (dotsToCircles), para não sumirem nos ícones de 12 e 16 px.',
    '',
    'export const ICONS = {',
  );
  for (const name of Object.keys(map).sort((a, b) => a.localeCompare(b, 'en'))) {
    const paths = nodes[map[name]].map(([tag, attrs]) => {
      if (tag !== 'path' || typeof attrs?.d !== 'string') throw new Error(`${map[name]}: elemento <${tag}> não suportado (só <path>)`);
      return dotsToCircles(attrs.d);
    });
    lines.push(`  ${/^[a-z]+$/.test(name) ? name : `'${name}'`}: [${paths.map((d) => `'${d}'`).join(', ')}],`);
  }
  lines.push('} as const satisfies Record<string, readonly string[]>;', '', 'export type GnIconName = keyof typeof ICONS;', '');
  return lines.join('\n');
}
