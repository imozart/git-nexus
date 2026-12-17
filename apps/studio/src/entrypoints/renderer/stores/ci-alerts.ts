// Avisos de PR e CI (#313), a parte da tela. Guarda as preferências e o modo silencioso, recebe cada leitura do selo (PrBadge) e usa a regra pura
// (ci-alerts-core.ts) para decidir. Mostra o aviso de três jeitos: a notificação do sistema, o ponto na aba do repositório e o número no ícone do app.
// Clicar na notificação abre o repositório e os detalhes do selo.
import { defineStore } from 'pinia';
import { computed, ref, watch } from 'vue';
import type { BranchStatus, BranchStatusResult, NotifyAction, RepositoryMeta } from '@git-nexus/git-core/pure';
import { api } from '../api';
import {
  ALERT_TAB,
  AlertThrottle,
  alertAllowed,
  alertNotice,
  detectAlerts,
  logAlert,
  parseAlertLog,
  unseenByRepo,
  type AlertEntry,
  parseAlertPrefs,
  parseQuietUntil,
  quietUntilFor,
  repoAlertsOn,
  suppressedBy,
  worstAlert,
  type AlertKind,
  type AlertPrefs,
  type CiAlert,
  type QuietChoice,
} from '../ci-alerts-core';
import { t, type MessageKey } from '../i18n';
import { useRepositoriesStore } from './repositories';
import { useWorkspaceStore } from './workspace';

const KEY = 'gitnexus.ciAlerts';
const QUIET_KEY = 'gitnexus.ciAlertsQuiet';
/** A central de avisos (#418): o que chegou, com a hora e se já foi visto. */
const LOG_KEY = 'gitnexus.ciAlertsLog';

function readLog(): AlertEntry[] {
  try {
    return parseAlertLog(JSON.parse(localStorage.getItem(LOG_KEY) ?? 'null'), Date.now());
  } catch {
    return [];
  }
}

function readPrefs(): AlertPrefs {
  try {
    return parseAlertPrefs(JSON.parse(localStorage.getItem(KEY) ?? 'null'));
  } catch {
    return parseAlertPrefs(null);
  }
}

const tr = (key: string, vars?: Record<string, string | number>) => t(key as MessageKey, vars);

export const useCiAlertsStore = defineStore('ciAlerts', () => {
  const ws = useWorkspaceStore();
  const repos = useRepositoriesStore();

  const prefs = ref<AlertPrefs>(readPrefs());
  watch(prefs, (v) => localStorage.setItem(KEY, JSON.stringify(v)), { deep: true });

  // modo silencioso: só pausa a notificação do sistema; o ponto na aba continua
  const quietUntil = ref<number | null>(parseQuietUntil(localStorage.getItem(QUIET_KEY), Date.now()));
  let quietTimer: ReturnType<typeof setTimeout> | undefined;
  watch(
    quietUntil,
    (v) => {
      clearTimeout(quietTimer);
      if (v === null) return localStorage.removeItem(QUIET_KEY);
      localStorage.setItem(QUIET_KEY, String(v));
      // a hora passou: volta a avisar sozinho (setTimeout aceita até ~24 dias; "até amanhã" fica bem abaixo)
      quietTimer = setTimeout(() => (quietUntil.value = null), Math.max(0, v - Date.now()));
    },
    { immediate: true },
  );

  /** A central de avisos (#418), da mais nova para a mais velha; guardada entre aberturas. */
  const log = ref<AlertEntry[]>(readLog());
  watch(log, (v) => localStorage.setItem(LOG_KEY, JSON.stringify(v)), { deep: true });
  /** Avisos não vistos por repositório (o tipo de cada um, na ordem em que chegaram): o ponto da aba e o número no ícone. */
  const unseen = computed<Record<string, AlertKind[]>>(() => unseenByRepo(log.value));
  /** Texto da região viva: cada aviso novo é anunciado uma vez. */
  const announce = ref('');
  /** Pedido para o selo de um repositório abrir os detalhes (clique na notificação); `n` sobe a cada pedido. */
  const badgeRequest = ref<{ repoId: string; n: number } | null>(null);

  const last = new Map<string, BranchStatus>();
  const throttle = new AlertThrottle((batch) => void send(batch));

  // a janela está em primeiro plano? (com ela à frente e no repositório, a pessoa já está vendo o selo)
  const focused = ref(typeof document.hasFocus === 'function' ? document.hasFocus() : true);
  window.addEventListener('focus', () => (focused.value = true));
  window.addEventListener('blur', () => (focused.value = false));
  const activeRepoId = computed(() => ws.active?.repo?.id ?? null);

  const groupIds = (repoId: string): string[] => repos.groups.groups.filter((g) => g.repoIds.includes(repoId)).map((g) => g.id);
  /** Este repositório recebe avisos? Com avisos, o selo continua consultando com a janela em segundo plano. */
  const watching = (repoId: string): boolean => repoAlertsOn(repoId, prefs.value, groupIds(repoId));

  async function send(batch: CiAlert[]): Promise<void> {
    try {
      await api.notify(alertNotice(batch, tr));
    } catch {
      /* uma notificação que falha não pode atrapalhar o resto */
    }
  }

  function mark(a: CiAlert): void {
    log.value = logAlert(log.value, a, Date.now(), false);
    announce.value = t('alert.announce', { repo: a.repoName, what: tr(ALERT_TAB[a.kind]) });
  }

  /** Cada leitura do selo passa por aqui: compara com a anterior e avisa o que mudou. */
  function report(repo: RepositoryMeta, r: BranchStatusResult): void {
    if (r.state !== 'ok') return;
    const prev = last.get(repo.id) ?? null;
    last.set(repo.id, r.status);
    const now = Date.now();
    for (const a of detectAlerts(prev, r.status, repo)) {
      if (!alertAllowed(a, prefs.value, groupIds(repo.id)) || throttle.has(a.key)) continue;
      const why = suppressedBy(a, { now, quietUntil: quietUntil.value, windowFocused: focused.value, activeRepoId: activeRepoId.value });
      if (why === 'seen') {
        throttle.remember(a.key); // a pessoa está olhando o selo: nada de ponto nem de notificação, mas a central guarda (já visto)
        log.value = logAlert(log.value, a, now, true);
        continue;
      }
      mark(a);
      if (why === 'quiet') throttle.remember(a.key);
      else throttle.push(a);
    }
  }

  /** Os avisos do repositório foram vistos: some o ponto da aba (a última leitura continua guardada, para comparar com a próxima). */
  function clearUnseen(repoId: string): void {
    if (!unseen.value[repoId]) return;
    log.value = log.value.map((e) => (e.repoId === repoId && !e.seen ? { ...e, seen: true } : e));
  }
  /** "Marcar tudo como visto" da central. */
  function markAllSeen(): void {
    if (log.value.some((e) => !e.seen)) log.value = log.value.map((e) => (e.seen ? e : { ...e, seen: true }));
  }
  /** Clique num aviso da central: ele (e os outros não vistos daquele repositório, que a pessoa vai ver ao abrir) ficam vistos, e o repositório abre no selo. */
  function openEntry(e: AlertEntry): void {
    clearUnseen(e.repoId);
    openFrom({ repoId: e.repoId, target: 'prBadge' });
  }

  /** O selo saiu da tela (aba fechada): a próxima leitura volta a ser só o ponto de partida. */
  function forget(repoId: string): void {
    last.delete(repoId);
    clearUnseen(repoId);
  }

  // a pessoa abriu o repositório com a janela à frente: os avisos dele foram vistos
  watch([activeRepoId, focused], ([id, f]) => {
    if (f && id) clearUnseen(id);
  });

  /** O ponto da aba: o aviso mais urgente que a pessoa ainda não viu. */
  const tabAlert = (repoId: string): AlertKind | null => worstAlert(unseen.value[repoId] ?? []);

  // o número no ícone do app (ou o ponto vermelho na barra de tarefas do Windows)
  const total = computed(() => Object.values(unseen.value).reduce((n, l) => n + l.length, 0));
  // imediato: os avisos não vistos guardados da última vez (#418) já acendem o número ao abrir o app
  watch(
    total,
    (n) => {
      void api.setAttention({ count: n, label: n ? t('alert.attention', { n }) : '' }).catch(() => false);
    },
    { immediate: true },
  );

  /** Liga ou desliga os avisos. Ligar manda um aviso de exemplo: é nessa hora que o sistema pede permissão, nunca antes. */
  async function setEnabled(on: boolean): Promise<void> {
    prefs.value.enabled = on;
    if (on) {
      try {
        await api.notify({ title: t('alert.onTitle'), body: t('alert.onBody') });
      } catch {
        /* sem notificação de exemplo: os avisos continuam ligados */
      }
    } else {
      throttle.drop();
      markAllSeen();
    }
  }

  /** Exceção do repositório: `null` segue o padrão (e o grupo). */
  function setRepo(repoId: string, on: boolean | null): void {
    const { [repoId]: _old, ...rest } = prefs.value.repos;
    prefs.value.repos = on === null ? rest : { ...rest, [repoId]: on };
  }
  function setGroup(groupId: string, on: boolean): void {
    const { [groupId]: _old, ...rest } = prefs.value.groups;
    prefs.value.groups = on ? rest : { ...rest, [groupId]: false };
  }

  function quiet(choice: QuietChoice): void {
    quietUntil.value = quietUntilFor(choice, Date.now());
    throttle.drop();
  }
  function resume(): void {
    quietUntil.value = null;
  }

  // clique na notificação: abre o repositório (a janela já veio para a frente) e os detalhes do selo
  function openFrom(a: NotifyAction): void {
    const repo = repos.repos.find((r) => r.id === a.repoId);
    if (!repo) return;
    ws.open('repo', repo);
    if (a.target === 'prBadge') badgeRequest.value = { repoId: repo.id, n: (badgeRequest.value?.n ?? 0) + 1 };
  }
  api.onNotificationClick?.(openFrom);

  return { prefs, quietUntil, log, unseen, announce, markAllSeen, openEntry, badgeRequest, total, watching, report, forget, tabAlert, setEnabled, setRepo, setGroup, quiet, resume, openFrom };
});
