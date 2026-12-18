// Caixa de pull requests (#417): consulta os PRs/MRs abertos de todos os repositórios do time em uso (ou de todos, em Pessoal), 3 por vez,
// com o mesmo agendador do selo de PR (#312): a cada 3 min, dobrando até 15 min quando nada muda, parado com a tela fora de vista e
// respeitando o pedido de espera do provedor. As respostas do provedor ficam guardadas com ETag no processo principal (repetir custa um 304).
import { defineStore } from 'pinia';
import { computed, ref, watch } from 'vue';
import { api } from '../api';
import { BranchPoller } from '../../../shared/branch-poller';
import { inboxHot, inboxRetryAt, inboxSetup, mergeInbox, sameInbox, type InboxSource } from '../pr-inbox-core';
import { useRepositoriesStore } from './repositories';
import { PRS_TAB, useWorkspaceStore } from './workspace';

export const usePrInboxStore = defineStore('prInbox', () => {
  const repos = useRepositoriesStore();
  const ws = useWorkspaceStore();

  const sources = ref<InboxSource[]>([]);
  const loading = ref(false);
  /** Já houve uma leitura completa (antes dela, a tela mostra "carregando"). */
  const loaded = ref(false);
  const checkedAt = ref<number | null>(null);

  const rows = computed(() => mergeInbox(sources.value));
  const setup = computed(() => inboxSetup(sources.value));

  async function readAll(): Promise<InboxSource[]> {
    loading.value = true;
    try {
      const list = [...repos.scoped];
      const out: InboxSource[] = new Array(list.length);
      let i = 0;
      await Promise.all(
        Array.from({ length: Math.min(3, list.length) }, async () => {
          for (let j = i++; j < list.length; j = i++) {
            const r = list[j]!;
            const result = await api.prInbox(r.path).catch((e: unknown) => ({ state: 'error' as const, code: 'other', message: e instanceof Error ? e.message : String(e), host: '' }));
            out[j] = { repo: { id: r.id, name: r.name }, result };
          }
        }),
      );
      return out;
    } finally {
      loading.value = false;
    }
  }

  const poller = new BranchPoller<InboxSource[]>(readAll, (s) => {
    sources.value = s;
    loaded.value = true;
    checkedAt.value = Date.now();
  }, { same: sameInbox, hot: inboxHot, retryAt: inboxRetryAt });
  let started = false;

  // só consulta com a tela à frente e a janela visível
  const onScreen = (): boolean => ws.activeId === PRS_TAB && document.visibilityState === 'visible';
  const sync = (): void => poller.setVisible(onScreen());
  document.addEventListener('visibilitychange', sync);
  watch(
    () => ws.activeId,
    () => {
      if (ws.activeId === PRS_TAB && !started) {
        started = true;
        void poller.start();
      }
      sync();
    },
    { immediate: true },
  );
  // trocou o time (ou a lista de repositórios): a caixa muda de fonte, então lê de novo
  watch(
    () => repos.scoped.map((r) => r.id).join(),
    () => {
      if (started) void poller.refresh();
    },
  );

  /** "Atualizar": consulta já (respeitando o pedido de espera do provedor). */
  const refresh = (): Promise<void> => (started ? poller.refresh() : ((started = true), poller.start()));

  return { sources, rows, setup, loading, loaded, checkedAt, refresh };
});
