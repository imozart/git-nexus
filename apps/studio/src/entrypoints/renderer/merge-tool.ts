// Arquivos abertos no mesclador externo. Fica fora do componente: trocar de arquivo, de aba ou de tela não perde a cópia em que a pessoa está trabalhando.
import { reactive } from 'vue';

export const mergeToolSessions = reactive(new Map<string, { id: string; app: string }>());
export const mergeToolKey = (repoId: string, filePath: string): string => `${repoId}\n${filePath}`;
