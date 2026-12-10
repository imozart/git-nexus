// Divide os testes de interface em partes que rodam em paralelo no CI (ui-tests.yml), cada uma numa máquina.
// A divisão é por TEMPO, não por quantidade: poucos arquivos levam boa parte da suíte. Sem efeitos colaterais (testado em test/ui-shard.test.ts).

/** Segundos que os arquivos mais demorados levam no CI. Não precisa ser exato: um valor velho só desequilibra as partes. Um arquivo fora da lista usa o padrão. */
export const SECONDS = {
  'search-window.mjs': 119,
  'layout-font.mjs': 110,
  'search-historia.mjs': 109,
  'bisect.mjs': 85,
  'search-filters.mjs': 61,
  'worktrees.mjs': 40,
  'sync-button.mjs': 43,
  'grafo-100-mil.mjs': 41,
  'search-multi.mjs': 40,
  'detalhe-comparar.mjs': 32,
  'merge-choice.mjs': 30,
  'rebase-drag.mjs': 29,
  'search-replace.mjs': 29,
  'popovers.mjs': 28,
  'sync-indicator.mjs': 28,
  'auto-fetch.mjs': 27,
  'search-teclado.mjs': 27,
  'branch-picker.mjs': 26,
  'base-comparison.mjs': 25,
  'settings.mjs': 25,
  'find-replace.mjs': 24,
  'content-search.mjs': 23,
  'button-tones.mjs': 22,
  'dicas-contextuais.mjs': 22,
  'gitlog-origem.mjs': 22,
  'search-indice.mjs': 22,
  'configuracoes.mjs': 20,
};
/** Média dos arquivos que não estão na lista. */
export const DEFAULT_SECONDS = 10;

const weight = (file) => SECONDS[file] ?? DEFAULT_SECONDS;

/** Lê "2/4" (parte 2 de 4). Vazio = sem divisão (null). Valor inválido é erro: rodar a parte errada em silêncio esconderia testes. */
export function parseShard(text) {
  if (!text) return null;
  const m = /^([1-9]\d*)\/([1-9]\d*)$/.exec(text);
  const index = Number(m?.[1]);
  const total = Number(m?.[2]);
  if (!m || index > total) throw new Error(`GN_UI_SHARD inválido: "${text}". Use parte/total, por exemplo 2/4.`);
  return { index, total };
}

/** As partes, cada uma em ordem alfabética: do arquivo mais demorado ao mais rápido, cada um vai para a parte com menos tempo até ali. */
export function splitByTime(files, total) {
  const parts = Array.from({ length: total }, () => ({ seconds: 0, files: [] }));
  // empate pelo nome: todas as máquinas precisam chegar à mesma divisão
  const ordered = [...files].sort((a, b) => weight(b) - weight(a) || (a < b ? -1 : 1));
  for (const file of ordered) {
    const least = parts.reduce((best, p) => (p.seconds < best.seconds ? p : best));
    least.files.push(file);
    least.seconds += weight(file);
  }
  for (const p of parts) p.files.sort();
  return parts;
}
