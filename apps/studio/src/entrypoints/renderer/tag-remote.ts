// Quantas tags ainda não estão no servidor, por repositório. Só o painel Tags pergunta ao servidor (ao abrir ou em "Verificar no servidor"); o menu de Ferramentas
// apenas mostra o que já se sabe. Sem resposta do servidor não há número.
import { reactive } from 'vue';
import type { RemoteTags, TagInfo } from '@git-nexus/git-core/pure';

export const unpushedTags = reactive(new Map<string, number>());

export const countUnpushed = (tags: TagInfo[], remote: RemoteTags | null): number | null => {
  if (!remote?.ok) return null;
  const there = new Set(remote.names);
  return tags.filter((x) => !there.has(x.name)).length;
};

export function setUnpushed(repoId: string, n: number | null): void {
  if (n === null) unpushedTags.delete(repoId);
  else unpushedTags.set(repoId, n);
}
