// "Copiar relatório" do bisect (#303): o resultado em markdown, com o culpado (ou a lista ambígua), os passos da execução automática e o `git bisect log`.
// Parte pura (sem Vue nem DOM): recebe o tradutor para os textos.
import type { BisectState } from '@git-nexus/git-core/pure';
import type { MessageKey } from './i18n';

type Tr = (key: MessageKey, vars?: Record<string, string | number>) => string;

/** O que cada passo virou (chaves literais: o teste de chaves acha quem usa cada uma). */
export const VERDICT_KEY: Record<'good' | 'bad' | 'skip' | 'stop', MessageKey> = { good: 'bs.verdict.good', bad: 'bs.verdict.bad', skip: 'bs.verdict.skip', stop: 'bs.verdict.stop' };

/** Um bloco de código que o conteúdo não fecha (cerca maior que qualquer sequência de crases dentro dele). */
function fence(text: string): string {
  let max = 2;
  for (const m of text.matchAll(/`+/g)) max = Math.max(max, m[0].length);
  const f = '`'.repeat(max + 1);
  return `${f}\n${text.trimEnd()}\n${f}`;
}

/** Texto de uma linha para markdown: sem quebra e sem caracteres que viram formatação. */
const inline = (s: string): string => s.replace(/[\r\n]+/g, ' ').replace(/([\\`*_[\]<>|#])/g, '\\$1');

export function buildBisectReport(st: BisectState, tr: Tr): string {
  const out: string[] = [`## ${tr('bs.rep.title')}`, ''];
  if (st.culprit) {
    const c = st.culprit;
    out.push(`**${tr('bs.rep.culprit')}:** \`${c.short}\` ${inline(c.subject)}`, '', `- ${tr('bs.rep.author')}: ${inline(c.author)}`, `- ${tr('bs.rep.date')}: ${c.date}`, `- ${tr('bs.rep.hash')}: \`${c.hash}\``);
    if (c.files.length) out.push(`- ${tr('bs.rep.files')}: ${c.files.map((f) => `\`${f.replace(/`/g, "'")}\``).join(', ')}`);
    if (c.message && c.message !== c.subject) out.push('', fence(c.message));
  } else if (st.ambiguous.length) {
    out.push(tr('bs.rep.ambiguous', { n: st.ambiguous.length }), '');
    for (const c of st.ambiguous) out.push(`- \`${c.short}\` ${inline(c.subject)}`);
  } else {
    out.push(tr('bs.rep.unfinished', { n: st.remaining }));
  }
  const run = st.run;
  if (run?.steps.length) {
    out.push('', `### ${tr('bs.rep.run')}`, '', `\`${run.command.replace(/`/g, "'")}\``, '');
    for (const s of run.steps) out.push(`- \`${s.hash.slice(0, 7)}\` → ${tr(VERDICT_KEY[s.verdict])} (${tr('bs.rep.code', { code: s.code })})`);
  }
  if (st.log.trim()) out.push('', `### git bisect log`, '', fence(st.log));
  return out.join('\n') + '\n';
}
