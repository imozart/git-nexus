// Times (#409) na interface: os times importados, o time em uso e o que muda quando ele muda (os grupos e a lista da tela inicial, a política
// mostrada no commit e na barra de status). Os arquivos dos times são lidos de novo quando a janela volta ao foco (no máximo a cada minuto).
import { defineStore } from 'pinia';
import { computed, ref } from 'vue';
import type { TeamsState } from '@git-nexus/git-core/pure';
import { api, errMsg } from '../api';
import { t } from '../i18n';
import { useRepositoriesStore } from './repositories';

const REFRESH_EVERY = 60_000;

export const useTeamsStore = defineStore('teams', () => {
  const repos = useRepositoriesStore();
  const state = ref<TeamsState>({ active: null, teams: [] });
  const loaded = ref(false);
  /** Servidores com conta conectada no app (para "conectado" nas contas do time). */
  const hosts = ref<string[]>([]);
  /** Sobe a cada mudança que pode trocar a política de um repositório (time em uso, arquivo atualizado): o commit e a barra de status releem. */
  const rev = ref(0);
  const message = ref<{ kind: 'info' | 'error'; text: string } | null>(null);
  const busy = ref(false);
  /** O formulário "Entrar num time" da tela Times aberto (o menu do seletor também o abre). */
  const joinOpen = ref(false);

  const active = computed(() => state.value.teams.find((x) => x.id === state.value.active) ?? null);

  /** O que vem com o time em uso: a lista da tela inicial e os grupos. */
  async function apply(next: TeamsState): Promise<void> {
    state.value = next;
    const team = next.teams.find((x) => x.id === next.active);
    repos.teamScope = team ? new Set(team.groups.flatMap((g) => g.repos.flatMap((r) => (r.repoId ? [r.repoId] : [])))) : null;
    rev.value++;
    await repos.loadGroups().catch(() => undefined);
  }

  async function load(): Promise<void> {
    try {
      await apply(await api.getTeams());
    } finally {
      loaded.value = true;
    }
    hosts.value = await api.hostingHosts().catch(() => hosts.value);
  }

  async function act(fn: () => Promise<void>): Promise<boolean> {
    busy.value = true;
    message.value = null;
    try {
      await fn();
      return true;
    } catch (e) {
      message.value = { kind: 'error', text: errMsg(e) };
      return false;
    } finally {
      busy.value = false;
    }
  }

  /** Entra no time do arquivo (ou da pasta com o arquivo) e passa a usá-lo. */
  const join = (path: string): Promise<boolean> =>
    act(async () => {
      const r = await api.importTeam(path);
      await apply(r);
      const team = r.teams.find((x) => x.id === r.imported);
      message.value = { kind: 'info', text: t('teams.joined', { name: team?.name ?? '' }) };
    });

  const use = (id: string | null): Promise<boolean> =>
    act(async () => {
      await apply(await api.setActiveTeam(id));
      message.value = { kind: 'info', text: id ? t('teams.using', { name: active.value?.name ?? '' }) : t('teams.usingPersonal') };
    });

  const leave = (id: string): Promise<boolean> =>
    act(async () => {
      const name = state.value.teams.find((x) => x.id === id)?.name ?? '';
      await apply(await api.removeTeam(id));
      message.value = { kind: 'info', text: t('teams.left', { name }) };
    });

  /** Grava o arquivo do time (ou um time novo com os grupos de Pessoal) na pasta. Devolve o caminho gravado. */
  async function exportTo(id: string | null, dir: string, name?: string): Promise<string | null> {
    let path: string | null = null;
    await act(async () => {
      path = (await api.exportTeam(id, dir, name)).path;
      message.value = { kind: 'info', text: t('teams.exported', { path }) };
    });
    return path;
  }

  let lastRefresh = 0;
  /** Lê de novo os arquivos dos times. `quiet`: na volta do foco, só avisa se algo mudou. */
  async function refresh(quiet = false): Promise<void> {
    if (!state.value.teams.length && quiet) return;
    lastRefresh = Date.now();
    const go = async (): Promise<void> => {
      const r = await api.refreshTeams();
      await apply(r);
      if (r.changed.length) message.value = { kind: 'info', text: t('teams.changed', { list: r.changed.join(', ') }) };
      else if (!quiet) message.value = { kind: 'info', text: t('teams.upToDate') };
    };
    if (quiet) await go().catch(() => undefined);
    else await act(go);
    hosts.value = await api.hostingHosts().catch(() => hosts.value);
  }
  /** Na volta do foco da janela, no máximo a cada minuto. */
  function refreshSoon(): void {
    if (Date.now() - lastRefresh >= REFRESH_EVERY) void refresh(true);
  }

  return { state, loaded, hosts, rev, message, busy, joinOpen, active, load, join, use, leave, exportTo, refresh, refreshSoon };
});
