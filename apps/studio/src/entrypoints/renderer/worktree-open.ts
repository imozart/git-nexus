// Abrir a pasta de um worktree no GitNexus (#302): cataloga a pasta (o cartão da tela inicial agrupa os worktrees do mesmo repositório, #307) e abre
// a aba dela. Também tira do catálogo a pasta que deixou de existir (worktree removido ou movido pelo app).
import { trimTrailingSeparators } from '@git-nexus/git-core/pure';
import { api } from './api';
import { useRepositoriesStore } from './stores/repositories';
import { useWorkspaceStore } from './stores/workspace';

const key = (p: string): string => trimTrailingSeparators(p.replace(/\//g, '\\')).toLowerCase();

/** Cataloga (se preciso) e abre a aba da pasta. */
export async function openWorktreeFolder(path: string): Promise<void> {
  const meta = await api.addRepositoryPath(path);
  const repos = useRepositoriesStore();
  await repos.load();
  useWorkspaceStore().openRepo(meta);
}

/** A pasta saiu do disco pelo app: fecha a aba e tira do catálogo, se estava lá. */
export async function forgetWorktreeFolder(path: string): Promise<void> {
  const repos = useRepositoriesStore();
  const hit = repos.repos.find((r) => key(r.path) === key(path));
  if (!hit) return;
  useWorkspaceStore().closeRepo(hit.id);
  await repos.remove(hit.id);
}

/** A pasta mudou de lugar: o catálogo acompanha (só se a antiga estava catalogada). */
export async function movedWorktreeFolder(from: string, to: string): Promise<void> {
  const repos = useRepositoriesStore();
  if (!repos.repos.some((r) => key(r.path) === key(from))) return;
  await forgetWorktreeFolder(from);
  await api.addRepositoryPath(to).catch(() => undefined);
  await repos.load();
}
