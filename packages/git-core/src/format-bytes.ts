/** Tamanho legível (B, KB, MB, GB, TB), com a vírgula ou o ponto do idioma. */
export function formatBytes(bytes: number, locale: string): string {
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let v = Math.max(0, bytes);
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v.toLocaleString(locale, { maximumFractionDigits: i > 0 && v < 10 ? 1 : 0 })} ${units[i]}`;
}
