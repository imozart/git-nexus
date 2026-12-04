// Ícones do app: traços simples em grade 24x24, desenhados para o GitNexus (não são o conjunto Octicons; a única marca de terceiros do app é a do
// GitHub, em GitHubButton.vue, que precisa ficar intacta). Cada ícone é uma lista de caminhos SVG: nenhum HTML é interpolado.
// Acrescentar um ícone = uma linha aqui; o GnIcon e o GnIconButton aceitam o novo nome sozinhos.

export const ICONS = {
  up: ['M6 15l6-6 6 6'],
  down: ['M6 9l6 6 6-6'],
  left: ['M15 6l-6 6 6 6'],
  right: ['M9 6l6 6-6 6'],
  'chevron-down': ['M7 10l5 5 5-5'],
  'chevron-right': ['M10 7l5 5-5 5'],
  'arrow-right': ['M5 12h14M13 6l6 6-6 6'],
  external: ['M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 01-1 1H5a1 1 0 01-1-1V7a1 1 0 011-1h5'],
  plus: ['M12 5v14M5 12h14'],
  minus: ['M5 12h14'],
  x: ['M6 6l12 12M18 6L6 18'],
  check: ['M5 12l5 5 9-10'],
  alert: ['M12 4l9 16H3z', 'M12 9.5v4', 'M12 16.4a.6.6 0 100 1.2.6.6 0 000-1.2z'],
  trash: ['M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6'],
  refresh: ['M20 11a8 8 0 10-2.3 5.7M20 4v7h-7'],
  history: ['M3 12a9 9 0 109-9 9 9 0 00-7 3.4M3 4v5h5M12 7v5l3 2'],
  person: ['M12 4a4 4 0 100 8 4 4 0 000-8z', 'M4 21c0-4 4-6 8-6s8 2 8 6'],
  'git-branch': ['M6 3v12', 'M6 21a3 3 0 100-6 3 3 0 000 6z', 'M18 9a3 3 0 100-6 3 3 0 000 6z', 'M18 9c0 5-6 6-12 6'],
  search: ['M11 4a7 7 0 100 14 7 7 0 000-14z', 'M21 21l-5-5'],
  update: ['M19 5L6 18', 'M6 9v9h9'],
  tag: ['M3 3h8l10 10-8 8L3 11z', 'M7.5 6.7a.8.8 0 100 1.6.8.8 0 000-1.6z'],
  settings: [
    'M9.9 5.1L10.4 2.6L13.6 2.6L14.1 5.1L15.4 5.6L17.5 4.2L19.8 6.5L18.4 8.6L18.9 9.9L21.4 10.4L21.4 13.6L18.9 14.1L18.4 15.4L19.8 17.5L17.5 19.8L15.4 18.4L14.1 18.9L13.6 21.4L10.4 21.4L9.9 18.9L8.6 18.4L6.5 19.8L4.2 17.5L5.6 15.4L5.1 14.1L2.6 13.6L2.6 10.4L5.1 9.9L5.6 8.6L4.2 6.5L6.5 4.2L8.6 5.6z',
    'M12 9a3 3 0 100 6 3 3 0 000-6z',
  ],
  folder: ['M3 7a1 1 0 011-1h5l2 2h9a1 1 0 011 1v9a1 1 0 01-1 1H4a1 1 0 01-1-1z'],
  terminal: ['M4 5h16a1 1 0 011 1v12a1 1 0 01-1 1H4a1 1 0 01-1-1V6a1 1 0 011-1z', 'M7 10l3 2-3 2M12 15h5'],
  code: ['M9 7l-5 5 5 5', 'M15 7l5 5-5 5'],
  copy: ['M9 9h11v11H9z', 'M5 15V5a1 1 0 011-1h10'],
  // a alça de arrastar: seis pontos (círculos de verdade)
  grip: ['M9 4.6a1.4 1.4 0 100 2.8 1.4 1.4 0 000-2.8z', 'M15 4.6a1.4 1.4 0 100 2.8 1.4 1.4 0 000-2.8z', 'M9 10.6a1.4 1.4 0 100 2.8 1.4 1.4 0 000-2.8z', 'M15 10.6a1.4 1.4 0 100 2.8 1.4 1.4 0 000-2.8z', 'M9 16.6a1.4 1.4 0 100 2.8 1.4 1.4 0 000-2.8z', 'M15 16.6a1.4 1.4 0 100 2.8 1.4 1.4 0 000-2.8z'],
  pencil: ['M16.2 3.8a2.2 2.2 0 013.1 3.1L7.5 18.7 3.5 20.5l1.8-4z', 'M14.5 5.5l4 4'],
  // o rosto com olhos de verdade (círculos), não traços sem tamanho
  smile: ['M12 3a9 9 0 100 18 9 9 0 000-18z', 'M8.2 14.2c1 1.4 2.3 2.1 3.8 2.1s2.8-.7 3.8-2.1', 'M9 8.6a1.3 1.3 0 100 2.6 1.3 1.3 0 000-2.6z', 'M15 8.6a1.3 1.3 0 100 2.6 1.3 1.3 0 000-2.6z'],
  star: ['M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9-4.3-4.1 5.9-.8z'],
  // pontos de verdade (um círculo de 5 na grade de 24, ou 2,5 px no ícone pequeno): um traço sem tamanho some na tela
  more: ['M5 10.4a1.6 1.6 0 100 3.2 1.6 1.6 0 000-3.2z', 'M12 10.4a1.6 1.6 0 100 3.2 1.6 1.6 0 000-3.2z', 'M19 10.4a1.6 1.6 0 100 3.2 1.6 1.6 0 000-3.2z'],
} as const satisfies Record<string, readonly string[]>;

export type GnIconName = keyof typeof ICONS;
