// Preferência da pasta-base dos worktrees novos (#302, Configurações > Git): vazia = ao lado do repositório (`../<repo>-<branch>`).
import { ref, watch } from 'vue';

export const WORKTREE_BASE_KEY = 'gitnexus.worktreeBase';
export const worktreeBase = ref(localStorage.getItem(WORKTREE_BASE_KEY) ?? '');
watch(worktreeBase, (v) => {
  const s = v.trim();
  if (s) localStorage.setItem(WORKTREE_BASE_KEY, s);
  else localStorage.removeItem(WORKTREE_BASE_KEY);
});

/** O último pedido "Novo worktree…" já atendido (o painel remonta ao trocar de ferramenta: o mesmo pedido não reabre o diálogo). */
export const newWorktreeRequest = { handled: -1 };
