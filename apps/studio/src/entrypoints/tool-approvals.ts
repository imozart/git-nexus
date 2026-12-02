// Permissão para executar um comando escrito pela pessoa (Configurações > Ferramentas externas). A pergunta é do SISTEMA e a resposta fica num arquivo do processo
// principal: nem a interface nem um arquivo de configurações importado conseguem liberar um comando sozinhos. Vale para o texto exato: mudou o texto, pergunta de novo.
import { readFile, writeFile } from 'node:fs/promises';
import type { ToolKind } from '../shared/tool-command';

const MAX_APPROVED = 50;
const keyOf = (kind: ToolKind, command: string): string => `${kind}:${command.trim()}`;

export class ToolApprovals {
  private asking = new Map<string, Promise<boolean>>();

  constructor(
    private readonly file: string,
    private readonly ask: (kind: ToolKind, command: string) => Promise<boolean>,
  ) {}

  private async read(): Promise<string[]> {
    try {
      const v: unknown = JSON.parse(await readFile(this.file, 'utf8'));
      return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
    } catch {
      return []; // sem arquivo ou estragado: nada está liberado
    }
  }

  /** Se o comando pode rodar; pergunta na primeira vez. Dois pedidos iguais ao mesmo tempo fazem uma pergunta só. */
  async allowed(kind: ToolKind, command: string): Promise<boolean> {
    const key = keyOf(kind, command);
    if ((await this.read()).includes(key)) return true;
    const open = this.asking.get(key);
    if (open) return open;
    const p = this.ask(kind, command.trim())
      .then(async (yes) => {
        if (yes) await writeFile(this.file, JSON.stringify([key, ...(await this.read()).filter((k) => k !== key)].slice(0, MAX_APPROVED), null, 2) + '\n', 'utf8');
        return yes;
      })
      .finally(() => this.asking.delete(key));
    this.asking.set(key, p);
    return p;
  }
}
