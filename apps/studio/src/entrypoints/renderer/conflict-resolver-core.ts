// O resolvedor de conflitos novo é o padrão (issue #299). Puro (sem Vue nem localStorage), para os testes.
//
// - Promoção: quem nunca mexeu na preferência passa a usar a tela nova. Quem escolheu explicitamente a tela antiga (o valor '0' gravado) continua nela.
// - Rede de segurança: a tela antiga fica por duas versões estáveis, por um botão em cada arquivo e pela preferência, e sai na terceira.
// - O app guarda, SÓ neste computador, quando alguém volta para a tela antiga. Nada é enviado: o motivo, se a pessoa quiser, é copiado para uma issue.

/** A versão em que a tela antiga sai (a terceira estável depois da 1.34, que promove a nova). */
export const OLD_RESOLVER_REMOVED_IN = '1.37';

/** O valor gravado da preferência vira "usar a tela nova?": só um '0' gravado (a escolha explícita da tela antiga) mantém a antiga. */
export const useNewResolver = (stored: string | null): boolean => stored !== '0';

/** Quantos registros de "voltou para a tela antiga" ficam guardados (os mais recentes). */
export const LEGACY_LOG_MAX = 50;

/** Lê o registro (datas ISO). Qualquer coisa estranha vira um registro vazio. */
export function parseLegacyLog(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const v: unknown = JSON.parse(raw);
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(-LEGACY_LOG_MAX) : [];
  } catch {
    return [];
  }
}

/** Mais um uso da tela antiga, guardando só os últimos `LEGACY_LOG_MAX`. */
export const appendLegacyUse = (log: readonly string[], at: string): string[] => [...log, at].slice(-LEGACY_LOG_MAX);

/** O texto que a pessoa copia para abrir uma issue: o motivo, a versão e quantas vezes voltou. Sem caminho de arquivo nem nome de repositório. */
export function legacyReport(input: { reason: string; version: string; uses: number }, labels: { title: string; reason: string; version: string; uses: string }): string {
  const reason = input.reason.trim() || '-';
  return [`## ${labels.title}`, '', `**${labels.reason}:** ${reason}`, `**${labels.version}:** ${input.version}`, `**${labels.uses}:** ${input.uses}`].join('\n');
}
