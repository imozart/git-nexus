// Ações em lote (#308): os tipos e o relatório, sem disco nem Git.
import { tm } from './messages.js';

export type BatchAction =
  | { type: 'fetch' }
  | { type: 'pull' }
  | { type: 'switch'; branch: string }
  /** Cria a branch a partir de `base` (vazia: de onde o repositório está), vai para ela e, com `publish`, a publica. */
  | { type: 'branch'; branch: string; base: string; publish: boolean }
  /** Cria uma tag anotada no commit atual e, com `publish`, a publica. */
  | { type: 'tag'; tag: string; message: string; publish: boolean }
  /** Publica uma tag que já existe aqui. */
  | { type: 'pushTag'; tag: string }
  /** Mede a saúde (só lê) ou compacta com `git gc`, sem apagar nada (#310). */
  | { type: 'analyze' }
  | { type: 'optimize' }
  /** Uma consulta de uma lista fechada: só lê. `count` vale para o `log`. */
  | { type: 'query'; query: BatchQuery; count: number };
export const BATCH_ACTIONS: BatchAction['type'][] = ['fetch', 'pull', 'switch', 'branch', 'tag', 'pushTag', 'analyze', 'optimize', 'query'];
export type BatchQuery = 'status' | 'log' | 'branches' | 'describe';
export const BATCH_QUERIES: BatchQuery[] = ['status', 'log', 'branches', 'describe'];
export const MAX_QUERY_COUNT = 100;

/** O que um repositório vai fazer, calculado sem alterar nada. `run` falso: fica de fora, e `text` diz por quê. */
export interface BatchPlan {
  run: boolean;
  text: string;
  /** Os comandos que vão rodar, como a pessoa digitaria. */
  commands: string[];
  /** O remoto que vai mudar, se a ação publica algo. */
  publishes?: string;
}
export interface BatchPlanItem extends BatchPlan {
  repoId: string;
}

export type BatchState = 'waiting' | 'running' | 'ok' | 'skipped' | 'failed' | 'stopped';
/** O andamento de um repositório. Só traz o que mudou. */
export interface BatchItemEvent {
  /** O lote (escolhido por quem chama). */
  id: string;
  repoId: string;
  state: BatchState;
  text?: string;
  commands?: string[];
  output?: string;
}
export interface BatchDoneEvent {
  id: string;
}

/** Uma linha do relatório. */
export interface BatchRow {
  name: string;
  path: string;
  state: BatchState;
  text: string;
  commands: string[];
  output?: string;
}

export function batchStateText(s: BatchState): string {
  switch (s) {
    case 'waiting':
      return tm('batch.state.waiting');
    case 'running':
      return tm('batch.state.running');
    case 'ok':
      return tm('batch.state.ok');
    case 'skipped':
      return tm('batch.state.skipped');
    case 'failed':
      return tm('batch.state.failed');
    case 'stopped':
      return tm('batch.state.stopped');
  }
}

const oneLine = (s: string): string => s.replace(/\s+/g, ' ').trim();
const cell = (s: string): string => oneLine(s).replace(/([\\|`<>*_[\]])/g, '\\$1');
/** Um trecho de código numa célula de tabela. Com `|` ou crase não há como escapar dentro de crases: vira `<code>`, com os caracteres especiais por número. */
function code(s: string): string {
  const one = oneLine(s);
  return /[|`]/.test(one) ? `<code>${one.replace(/[&<>|\\`]/g, (c) => `&#${c.charCodeAt(0)};`)}</code>` : `\`${one}\``;
}

/** Um bloco de código que o texto não consegue fechar: a cerca é maior que qualquer sequência de crases dele. */
function block(s: string): string {
  let longest = 0;
  let run = 0;
  for (const ch of s) {
    run = ch === '`' ? run + 1 : 0;
    longest = Math.max(longest, run);
  }
  const fence = '`'.repeat(Math.max(3, longest + 1));
  return `${fence}text\n${s.trimEnd()}\n${fence}`;
}

/** O relatório em Markdown. Nada do que veio dos repositórios vira formatação. `withOutput`: a saída de cada um vai depois da tabela (consultas). */
export function batchMarkdown(title: string, rows: readonly BatchRow[], withOutput = false): string {
  const head = [tm('batch.col.repo'), tm('batch.col.state'), tm('batch.col.result'), tm('batch.col.commands'), tm('batch.col.path')];
  const body = rows.map((r) => `| ${[cell(r.name), batchStateText(r.state), cell(r.text), r.commands.map(code).join('<br>'), code(r.path)].join(' | ')} |`);
  const outputs = withOutput ? rows.flatMap((r) => (r.output ? ['', `## ${cell(r.name)}`, '', block(r.output)] : [])) : [];
  return [`# ${cell(title)}`, '', `| ${head.join(' | ')} |`, `|${head.map(() => '---').join('|')}|`, ...body, ...outputs, ''].join('\n');
}

/** Um valor de CSV. O apóstrofo impede que a planilha execute como fórmula um texto que começa com `=`, `+`, `-` ou `@`. */
const csv = (s: string): string => `"${(/^[=+\-@\t\r]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`;

/** O relatório em CSV, com marca de UTF-8 (para a planilha ler os acentos). */
export function batchCsv(rows: readonly BatchRow[]): string {
  const head = [tm('batch.col.repo'), tm('batch.col.path'), tm('batch.col.state'), tm('batch.col.result'), tm('batch.col.commands'), tm('batch.col.output')];
  const body = rows.map((r) => [r.name, r.path, batchStateText(r.state), r.text, r.commands.join('; '), r.output ?? '']);
  return '\uFEFF' + [head, ...body].map((l) => l.map(csv).join(',')).join('\r\n') + '\r\n';
}
