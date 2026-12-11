<script setup lang="ts">
// Barra de status (#408), sempre embaixo: numa aba de repositório, a branch atual, os commits para enviar, o Log do Git (clique mostra ou esconde),
// a política do time (quando o repositório tem .gitnexus.json) e a sincronia com o remoto; na tela inicial, a sincronia de todos. O que vem no
// slot (a codificação do arquivo aberto) fica à direita. Texto sempre ao lado do ícone: a cor nunca é a única pista.
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import type { RepoSummary } from '@git-nexus/git-core/pure';
import { GnButton, GnIcon, GnTooltip } from '@git-nexus/ui-kit';
import { api } from '../api';
import { homeSyncLine, repoSyncLine } from '../app-frame-core';
import { t } from '../i18n';
import { shortcutLabel } from '../stores/commands';
import { useGitLogStore } from '../stores/gitlog';
import { useRepositoriesStore } from '../stores/repositories';
import { useTeamsStore } from '../stores/teams';
import { useWorkspaceStore } from '../stores/workspace';

const ws = useWorkspaceStore();
const repos = useRepositoriesStore();
const gitlog = useGitLogStore();
const teams = useTeamsStore();

const repo = computed(() => ws.active?.repo ?? null);
const summary = ref<RepoSummary | null>(null);
/** A política que vale aqui: a do repositório (.gitnexus.json) ou a do time dele (#409); null: nenhuma. */
const policy = ref<{ team: string | null } | null>(null);

let seq = 0;
let timer: ReturnType<typeof setTimeout> | undefined;
async function refresh(): Promise<void> {
  const r = repo.value;
  const mine = ++seq;
  if (!r) {
    summary.value = null;
    policy.value = null;
    return;
  }
  const [s, p] = await Promise.all([api.getRepoSummary(r.path).catch(() => null), api.getRepoPolicy(r.path).catch(() => null)]);
  if (mine !== seq) return; // trocou de aba no meio: vale a resposta mais nova
  summary.value = s;
  policy.value = p?.found ? { team: p.source === 'team' ? (p.team ?? null) : null } : null;
}
/** Junta as leituras: a tela do repositório publica o estado depois de cada leitura do status, às vezes várias seguidas. */
const soon = () => {
  clearTimeout(timer);
  timer = setTimeout(() => void refresh(), 250);
};
watch(() => repo.value?.id, () => void refresh(), { immediate: true });
watch(() => teams.rev, soon);
watch(() => [repo.value ? ws.versions[repo.value.id] : 0, repo.value ? ws.ops[repo.value.id] : null], soon, { deep: true });
onMounted(() => window.addEventListener('focus', soon));
onBeforeUnmount(() => {
  window.removeEventListener('focus', soon);
  clearTimeout(timer);
});

const sync = computed(() => (repo.value ? (summary.value ? repoSyncLine(summary.value) : null) : homeSyncLine(Object.values(repos.summaries))));
const actions = computed(() => (repo.value ? gitlog.total(repo.value.path) : 0));
</script>

<template>
  <footer class="sb" role="contentinfo" :aria-label="t('sb.label')" data-testid="statusbar">
    <template v-if="repo && summary">
      <span class="sb__it" data-testid="sb-branch" :aria-label="t('sb.branch', { name: summary.branch })"><GnIcon name="git-branch" /> {{ summary.branch }}</span>
      <span v-if="summary.ahead" class="sb__it" data-testid="sb-push"><GnIcon name="arrow-up" /> {{ t('sb.toPush', { n: summary.ahead }) }}<GnTooltip :text="t('sb.toPushTip', { n: summary.ahead })" /></span>
    </template>
    <GnButton v-if="repo" size="sm" variant="ghost" class="sb__btn" data-testid="sb-log" @click="ws.toggleLog(repo)">
      <GnIcon name="history" /> {{ t('sb.log', { n: actions }) }}<GnTooltip :text="t('sb.logTip', { key: shortcutLabel('Mod+Shift+L') })" />
    </GnButton>
    <span class="sb__sp" />
    <slot />
    <span v-if="repo && policy" class="sb__it sb__it--policy" data-testid="sb-policy"
      ><GnIcon name="shield" /> {{ policy.team ? t('sb.policyTeam', { name: policy.team }) : t('sb.policy') }}<GnTooltip :text="policy.team ? t('sb.policyTeamTip') : t('sb.policyTip')"
    /></span>
    <span v-if="sync" class="sb__it" :class="`sb__it--${sync.tone}`" data-testid="sb-sync"><GnIcon :name="sync.icon" /> {{ t(sync.key, sync.vars) }}</span>
  </footer>
</template>

<style scoped lang="scss">
.sb {
  display: flex;
  align-items: center;
  gap: var(--gn-space-3);
  min-height: 24px;
  padding: 0 var(--gn-space-3);
  background: var(--gn-chrome);
  border-top: 1px solid var(--gn-divider);
  font-size: var(--gn-fs-detail);
  color: var(--gn-text-2);
  white-space: nowrap;
  --gn-icon-size: 13px;

  &__it { display: inline-flex; align-items: center; gap: 5px; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
  &__it--ok { color: var(--gn-t-green); }
  &__it--warn { color: var(--gn-t-amber); }
  &__it--policy { color: var(--gn-t-teal); }
  &__btn.gn-btn { min-height: 20px; padding: 0 6px; gap: 5px; font-size: var(--gn-fs-detail); font-weight: var(--gn-fw-body); color: var(--gn-text-2); }
  &__sp { flex: 1; }
}
</style>
