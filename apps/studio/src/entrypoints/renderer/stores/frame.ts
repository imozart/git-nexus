import { defineStore } from 'pinia';
import { ref } from 'vue';
import type { RepositoryMeta } from '@git-nexus/git-core/pure';
import { t } from '../i18n';
import type { NavArea } from '../app-frame-core';
import { useCommandsStore } from './commands';
import { useSearchStore } from './search';
import { useUpdateStore } from './update';
import { HOME_TAB, useWorkspaceStore } from './workspace';

/**
 * Moldura do app (#408): o que a barra da esquerda, o seletor de time e os atalhos Ctrl+1…5 fazem. Fica num store porque a barra, a paleta de
 * comandos e o seletor no alto chamam as mesmas ações. Os menus (Avisos, Times, Ajuda) abrem ancorados no elemento que os pediu.
 */
export const useFrameStore = defineStore('frame', () => {
  const ws = useWorkspaceStore();
  const cmds = useCommandsStore();
  const search = useSearchStore();
  const upd = useUpdateStore();

  /** Menu aberto e onde (canto do elemento que o abriu). */
  const menu = ref<{ kind: 'alerts' | 'teams' | 'help'; x: number; y: number } | null>(null);
  /** O time em uso. Sem times da empresa ainda (#409), é sempre o espaço pessoal. */
  const team = ref<{ id: string; name: string | null }>({ id: 'personal', name: null });

  /** O repositório para as áreas que precisam de um: o da aba ativa ou, se a tela inicial estiver na frente, o da última aba aberta. */
  function currentRepo(): RepositoryMeta | null {
    if (ws.active?.repo) return ws.active.repo;
    const last = [...ws.tabs].reverse().find((tab) => tab.repo);
    return last?.repo ?? null;
  }

  /** Abre o menu ancorado no elemento (embaixo dele; na barra da esquerda, ao lado). */
  function openMenu(kind: 'alerts' | 'teams' | 'help', anchor?: Element | null): void {
    if (menu.value?.kind === kind) return void (menu.value = null);
    const r = anchor?.getBoundingClientRect();
    const side = !!anchor?.closest('.nav');
    menu.value = r ? { kind, x: side ? r.right + 6 : r.left, y: side ? r.top : r.bottom + 4 } : { kind, x: 64, y: 48 };
  }

  function go(area: NavArea, anchor?: Element | null): void {
    if (area === 'repos') {
      ws.activeId = HOME_TAB;
      return;
    }
    if (area === 'prs') {
      const repo = currentRepo();
      if (!repo) {
        ws.activeId = HOME_TAB;
        upd.say(t('nav.prsNoRepo'));
        return;
      }
      ws.openTools(repo, 'hosting');
      return;
    }
    if (area === 'search') {
      const repo = currentRepo();
      if (repo) search.open(repo);
      else cmds.open(); // sem repositório aberto, a paleta é a pesquisa (repositórios, telas e comandos)
      return;
    }
    if (area === 'alerts') return openMenu('alerts', anchor ?? document.querySelector('[data-nav="alerts"]'));
    openMenu('teams', anchor ?? document.querySelector('[data-testid="team-picker"]'));
  }

  return { menu, team, currentRepo, openMenu, go };
});
