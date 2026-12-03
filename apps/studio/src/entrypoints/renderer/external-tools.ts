// A escolha do editor, do terminal e do mesclador (Configurações > Ferramentas externas): guardada em preferência (entra na exportação) e mandada em cada abertura.
// Um arquivo importado pode TRAZER um comando, mas ele só roda depois que o processo principal pergunta à pessoa.
import { ref, watch, type Ref } from 'vue';
import { parseChoice, type ToolChoice, type ToolKind } from '../../shared/tool-command';

const KEYS: Record<ToolKind, string> = { editor: 'gitnexus.toolEditor', terminal: 'gitnexus.toolTerminal', merge: 'gitnexus.toolMerge' };

function pref(kind: ToolKind): Ref<ToolChoice> {
  const r = ref(parseChoice(localStorage.getItem(KEYS[kind])));
  watch(r, (v) => (v.id === 'auto' ? localStorage.removeItem(KEYS[kind]) : localStorage.setItem(KEYS[kind], JSON.stringify(v))), { deep: true });
  return r;
}
export const toolChoice: Record<ToolKind, Ref<ToolChoice>> = { editor: pref('editor'), terminal: pref('terminal'), merge: pref('merge') };
/** A escolha como objeto simples (o IPC não leva o proxy reativo). */
export const chosen = (kind: ToolKind): ToolChoice => ({ ...toolChoice[kind].value });
