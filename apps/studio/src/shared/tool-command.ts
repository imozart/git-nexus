// O comando que a pessoa escreve para abrir o editor ou o terminal (Configurações > Ferramentas externas). Funções puras, usadas pela interface (para avisar o erro
// enquanto se digita) e pelo processo principal (que confere de novo antes de executar). Nunca passa pelo shell: o texto vira programa + argumentos, e o caminho do
// repositório entra inteiro em um argumento.

export type ToolKind = 'editor' | 'terminal';
/** O que a pessoa escolheu: `auto` (o primeiro que existir), o id de um programa detectado ou `custom` (o comando escrito). */
export interface ToolChoice {
  id: string;
  command?: string;
}
export interface ToolInfo {
  id: string;
  name: string;
}
export type CommandProblem = 'empty' | 'long' | 'newline' | 'quotes' | 'placeholder' | 'script';

export const MAX_COMMAND = 500;
const PLACEHOLDERS = new Set(['{file}', '{line}']);

/** Separa por espaços; aspas duplas juntam ("C:\Program Files\x.exe"). `null` se uma aspa ficou aberta. */
export function splitCommand(text: string): string[] | null {
  const out: string[] = [];
  let cur = '';
  let quoted = false;
  let started = false;
  for (const ch of text.trim()) {
    if (ch === '"') {
      quoted = !quoted;
      started = true;
    } else if (/\s/.test(ch) && !quoted) {
      if (started) out.push(cur);
      cur = '';
      started = false;
    } else {
      cur += ch;
      started = true;
    }
  }
  if (quoted) return null;
  if (started) out.push(cur);
  return out;
}

/** O que está errado no comando, ou `null`. */
export function commandProblem(text: string): CommandProblem | null {
  if (!text.trim()) return 'empty';
  if (text.length > MAX_COMMAND) return 'long';
  if (/[\r\n\0]/.test(text)) return 'newline';
  const parts = splitCommand(text);
  if (!parts) return 'quotes';
  const program = parts[0] ?? '';
  if (!program) return 'empty';
  // um programa não vem de dentro do repositório: {file} só vale nos argumentos
  if (/[{}]/.test(program)) return 'placeholder';
  // .cmd e .bat só rodam pelo shell, que leria o caminho do repositório como parte da linha de comando
  if (/\.(cmd|bat)$/i.test(program)) return 'script';
  for (const arg of parts.slice(1)) for (const m of arg.matchAll(/\{\w*\}/g)) if (!PLACEHOLDERS.has(m[0])) return 'placeholder';
  return null;
}

/** Programa e argumentos prontos. Sem `{file}`, o editor recebe o caminho no fim; o terminal só abre na pasta (diretório de trabalho). */
export function buildCommand(kind: ToolKind, text: string, dir: string): { command: string; args: string[] } | null {
  if (commandProblem(text)) return null;
  const [command, ...raw] = splitCommand(text)!;
  // replace com função: um "$&" no caminho não é interpretado
  const args = raw.map((a) => a.replace(/\{file\}|\{line\}/g, (m) => (m === '{file}' ? dir : '1')));
  if (kind === 'editor' && !raw.some((a) => a.includes('{file}'))) args.push(dir);
  return { command: command!, args };
}

/** Lê a escolha guardada (`localStorage`). Qualquer coisa estranha volta ao automático. */
export function parseChoice(text: string | null): ToolChoice {
  try {
    const v = JSON.parse(text ?? '') as Partial<ToolChoice> | null;
    if (!v || typeof v.id !== 'string' || !/^[a-z0-9-]{1,40}$/.test(v.id)) return { id: 'auto' };
    if (v.id !== 'custom') return { id: v.id };
    return typeof v.command === 'string' && v.command.length <= MAX_COMMAND ? { id: 'custom', command: v.command } : { id: 'auto' };
  } catch {
    return { id: 'auto' };
  }
}
