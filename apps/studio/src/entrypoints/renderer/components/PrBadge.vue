<script setup lang="ts">
// Selo de PR/MR e CI do branch atual, no cabeçalho do repositório (#312). Clicar abre os detalhes: revisores, checks, conversas abertas,
// conflito e as ações (abrir no navegador, atualizar, copiar o link, criar o PR/MR, ver no painel). Sem integração (sem token, host
// desconhecido) não aparece nada e nenhum pedido sai. As consultas seguem o agendador educado (`branch-poller.ts`).
// Cada leitura também vai para os avisos de PR e CI (#313): com avisos ligados para o repositório, as consultas continuam com a janela em segundo plano.
import { computed, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue';
import { GnAlert, GnButton, GnDialog, GnIcon } from '@git-nexus/ui-kit';
import type { BranchStatusResult, RepositoryMeta } from '@git-nexus/git-core/pure';
import { BranchPoller } from '../../../shared/branch-poller';
import { api, errMsg } from '../api';
import { t } from '../i18n';
import { CI_KEY, REVIEW_KEY, badgeView, hhmm, isHot, prLabel, sameStatus, shortDuration, type BadgePart } from '../pr-badge-core';
import { useCiAlertsStore } from '../stores/ci-alerts';
import { useSettingsStore } from '../stores/settings';
import { useWorkspaceStore } from '../stores/workspace';
import ComboBox from './ComboBox.vue';
import ChangeRequestDialog from './ChangeRequestDialog.vue';

const props = defineProps<{ repo: RepositoryMeta; branch: string }>();
const ws = useWorkspaceStore();
const alerts = useCiAlertsStore();
const settings = useSettingsStore();

const result = ref<BranchStatusResult | null>(null);
const loading = ref(false);
const view = computed(() => badgeView(result.value));
const say = (ps: BadgePart[], sep: string) => ps.map((p) => t(p.key, p.vars)).join(sep);
const text = computed(() => (view.value ? say(view.value.parts, ' · ') : ''));
const aria = computed(() => (view.value ? say(view.value.aria, ', ') : ''));
const status = computed(() => (result.value?.state === 'ok' ? result.value.status : null));
const cr = computed(() => (status.value?.kind === 'gitlab' ? 'MR' : 'PR'));

// região viva educada: anuncia só quando o estado MUDA (não na primeira leitura, nem a cada consulta igual)
const announce = ref('');
watch(aria, (v, old) => {
  if (old && v && v !== old) announce.value = v;
});

// --- consultas -------------------------------------------------------------------------------
let poller: BranchPoller<BranchStatusResult> | null = null;
function start(): void {
  poller?.stop();
  const path = props.repo.path;
  poller = new BranchPoller<BranchStatusResult>(
    async () => {
      loading.value = true;
      try {
        return await api.branchStatus(path);
      } finally {
        loading.value = false;
      }
    },
    (r) => {
      result.value = r;
      alerts.report(props.repo, r);
    },
    { same: sameStatus, hot: isHot, retryAt: (r) => (r.state === 'error' ? r.retryAt : undefined) },
  );
  poller.setVisible(visible());
  void poller.start();
}

// em segundo plano não consulta (janela minimizada ou sem foco, ou outra aba/visão na frente), a não ser que o repositório receba avisos
let focused = typeof document.hasFocus === 'function' ? document.hasFocus() || document.visibilityState === 'visible' : true;
const visible = () => (document.visibilityState === 'visible' && focused && ws.isViewActive(props.repo.id, 'repo')) || alerts.watching(props.repo.id);
const sync = () => poller?.setVisible(visible());
const onBlur = () => {
  focused = false;
  sync();
};
const onFocus = () => {
  focused = true;
  sync();
};
watch(() => ws.isViewActive(props.repo.id, 'repo'), sync);
watch(() => alerts.watching(props.repo.id), sync);

/** Atualizar agora: troca de branch, depois de um push, o botão "Atualizar". */
function refresh(): Promise<void> {
  return poller?.refresh() ?? Promise.resolve();
}
watch(
  () => props.branch,
  (b, old) => {
    if (!old || b === old) return;
    result.value = null; // o selo do branch anterior não vale para este
    void refresh();
  },
);

onMounted(() => {
  document.addEventListener('visibilitychange', sync);
  window.addEventListener('blur', onBlur);
  window.addEventListener('focus', onFocus);
  start();
});
onBeforeUnmount(() => {
  poller?.stop();
  alerts.forget(props.repo.id);
  document.removeEventListener('visibilitychange', sync);
  window.removeEventListener('blur', onBlur);
  window.removeEventListener('focus', onFocus);
});
watch(() => props.repo.path, start);
defineExpose({ refresh });

// --- detalhes ----------------------------------------------------------------------------------
const open = ref(false);
const titleId = useId();
const note = ref('');
const error = ref('');
const creating = ref<{ base: string; head: string; kind: 'github' | 'gitlab' } | null>(null);

const reviewText = (s: keyof typeof REVIEW_KEY) => t(REVIEW_KEY[s]);
const ciText = (s: keyof typeof CI_KEY) => (CI_KEY[s] ? t(CI_KEY[s]!) : t('prb.ci.none'));

async function openUrl(url: string): Promise<void> {
  error.value = '';
  try {
    await api.hostingOpen(props.repo.path, url);
  } catch (e) {
    error.value = errMsg(e);
  }
}
async function copyLink(url: string): Promise<void> {
  await api.copyText(url);
  note.value = t('prb.copied');
}
async function refreshNow(): Promise<void> {
  note.value = '';
  await refresh();
  note.value = result.value?.state === 'error' ? '' : t('prb.updated', { time: hhmm(Date.now()) });
}
async function createPr(): Promise<void> {
  error.value = '';
  try {
    const info = await api.hostingInfo(props.repo.path);
    if (!info.kind) throw new Error(info.reason ?? t('prb.err.other'));
    open.value = false;
    creating.value = { base: info.defaultBranch, head: info.currentBranch || props.branch, kind: info.kind };
  } catch (e) {
    error.value = errMsg(e);
  }
}
function toPanel(): void {
  open.value = false;
  ws.openTools(props.repo, 'hosting');
}
function onCreated(): void {
  void refresh();
}

// clique na notificação (#313): abre os detalhes assim que o selo tiver o que mostrar
const wantOpen = ref(false);
watch(
  () => alerts.badgeRequest,
  (req) => {
    if (req?.repoId !== props.repo.id) return;
    wantOpen.value = true;
    void refresh();
  },
);
watch([wantOpen, view], ([w, v]) => {
  if (w && v) {
    wantOpen.value = false;
    open.value = true;
  }
});

// avisos deste repositório: seguir o padrão, sempre ou nunca
const repoAlert = computed(() => {
  const v = alerts.prefs.repos[props.repo.id];
  return v === undefined ? 'default' : v ? 'on' : 'off';
});
const repoAlertOptions = computed(() => [
  { value: 'default', label: t('prb.d.alertsDefault') },
  { value: 'on', label: t('prb.d.alertsOn') },
  { value: 'off', label: t('prb.d.alertsOff') },
]);
function setRepoAlert(v: string): void {
  alerts.setRepo(props.repo.id, v === 'default' ? null : v === 'on');
}
function alertSetup(): void {
  open.value = false;
  settings.open('alerts', 'alerts-on');
}
</script>

<template>
  <span v-if="view" class="prb" data-testid="prb-wrap">
    <GnButton size="sm" variant="ghost" :tone="view.tone" class="prb__btn" data-testid="prb" :data-level="view.level" :aria-label="aria" aria-haspopup="dialog" @click="open = true">
      <GnIcon :name="view.icon" /><span class="prb__txt">{{ text }}</span>
    </GnButton>
  </span>
  <span class="prb__live" role="status" aria-live="polite" data-testid="prb-live">{{ announce }}</span>

  <GnDialog v-if="open && view" width="min(740px, 94vw)" max-height="86vh" :labelledby="titleId" initial-focus="[data-first]" @close="open = false">
    <div class="prd" data-testid="prd">
      <h3 :id="titleId">
        <template v-if="status?.pr">{{ t(prLabel(status.kind, status.pr.number).key, prLabel(status.kind, status.pr.number).vars) }}: {{ status.pr.title }}</template>
        <template v-else-if="status">{{ t('prb.d.noneTitle', { cr, branch: status.branch }) }}</template>
        <template v-else>{{ t('prb.d.errorTitle') }}</template>
      </h3>

      <p v-if="result?.state === 'error'" class="prd__err" role="alert" data-testid="prd-error">{{ text }}</p>
      <GnAlert v-if="error" :dismiss-label="t('err.closeNote')" @dismiss="error = ''">{{ error }}</GnAlert>

      <template v-if="status">
        <dl class="prd__facts" data-testid="prd-facts">
          <template v-if="status.pr">
            <dt>{{ t('prb.d.author') }}</dt>
            <dd>{{ status.pr.author }}</dd>
            <dt>{{ t('prb.d.state') }}</dt>
            <dd>{{ say(view.parts.slice(1), ' · ') || t('prb.d.open') }}</dd>
            <dt>{{ t('prb.d.target') }}</dt>
            <dd>
              <code>{{ status.pr.targetBranch }}</code>
            </dd>
            <dt>{{ t('prb.d.conflict') }}</dt>
            <dd data-testid="prd-conflict">{{ status.pr.conflict === null ? t('prb.d.conflictUnknown') : status.pr.conflict ? t('prb.d.conflictYes') : t('prb.d.conflictNo') }}</dd>
            <dt>{{ t('prb.d.unresolved') }}</dt>
            <dd data-testid="prd-unresolved">{{ status.pr.unresolved === null ? t('prb.d.unknown') : status.pr.unresolved }}</dd>
          </template>
          <template v-else>
            <dt>{{ t('prb.d.published') }}</dt>
            <dd>{{ status.published ? t('prb.d.yes') : t('prb.d.notPublished') }}</dd>
          </template>
        </dl>

        <section v-if="status.pr" class="prd__sec">
          <h4>{{ t('prb.d.reviewers') }}</h4>
          <ul v-if="status.pr.reviewers.length" class="prd__list" data-testid="prd-reviewers">
            <li v-for="r in status.pr.reviewers" :key="r.login" :data-state="r.state">
              <strong>{{ r.login }}</strong> <span class="prd__muted">{{ reviewText(r.state) }}</span>
            </li>
          </ul>
          <p v-else class="prd__muted">{{ t('prb.d.noReviewers') }}</p>
        </section>

        <section class="prd__sec">
          <h4>{{ t('prb.d.checks', { state: ciText(status.ci.state) }) }}</h4>
          <ul v-if="status.ci.checks.length" class="prd__list" data-testid="prd-checks">
            <li v-for="(c, i) in status.ci.checks" :key="i" :data-state="c.state" class="prd__check">
              <GnIcon :name="c.state === 'success' ? 'check' : c.state === 'failure' ? 'x' : 'history'" :class="`prd__ic prd__ic--${c.state}`" />
              <span class="prd__name">{{ c.name }}</span>
              <span class="prd__muted">{{ ciText(c.state) }}<template v-if="c.durationMs !== undefined"> · {{ shortDuration(c.durationMs) }}</template></span>
              <GnButton v-if="c.url" size="sm" variant="ghost" :aria-label="t('prb.d.logAria', { name: c.name })" @click="openUrl(c.url)">{{ t('prb.d.log') }}</GnButton>
            </li>
          </ul>
          <p v-else class="prd__muted">{{ t('prb.d.noChecks') }}</p>
        </section>
        <p class="prd__muted" data-testid="prd-checked">{{ t('prb.d.checkedAt', { time: hhmm(status.checkedAt) }) }}</p>
      </template>

      <div class="prd__alerts" data-testid="prd-alerts">
        <span>{{ t('prb.d.alerts') }}</span>
        <ComboBox v-if="alerts.prefs.enabled" class="prd__combo" :options="repoAlertOptions" :model-value="repoAlert" :aria-label="t('prb.d.alerts')" data-testid="prd-alerts-repo" @update:model-value="setRepoAlert($event as string)" />
        <template v-else>
          <span class="prd__muted">{{ t('prb.d.alertsOffAll') }}</span>
          <GnButton size="sm" variant="ghost" data-testid="prd-alerts-setup" @click="alertSetup">{{ t('prb.d.alertsSetup') }}</GnButton>
        </template>
      </div>

      <p class="prd__note" role="status" data-testid="prd-note">{{ note }}</p>
      <div class="prd__btns">
        <GnButton v-if="status?.pr" data-first data-testid="prd-open" @click="openUrl(status.pr.url)"><GnIcon name="external" />{{ t('prb.d.openBrowser') }}</GnButton>
        <GnButton v-if="status && !status.pr" data-first variant="primary" data-testid="prd-create" @click="createPr">{{ t('prb.d.create', { cr }) }}</GnButton>
        <GnButton :data-first="!status ? '' : undefined" :disabled="loading" data-testid="prd-refresh" @click="refreshNow"><GnIcon name="refresh" />{{ t('prb.d.refresh') }}</GnButton>
        <GnButton v-if="status?.pr" data-testid="prd-copy" @click="copyLink(status.pr.url)"><GnIcon name="copy" />{{ t('prb.d.copy') }}</GnButton>
        <GnButton data-testid="prd-panel" @click="toPanel">{{ t('prb.d.panel') }}</GnButton>
        <span class="prd__spacer" />
        <GnButton variant="ghost" data-testid="prd-close" @click="open = false">{{ t('hs.close') }}</GnButton>
      </div>
    </div>
  </GnDialog>

  <ChangeRequestDialog v-if="creating" :repo="repo" :base="creating.base" :head="creating.head" :kind="creating.kind" @created="onCreated" @close="creating = null" />
</template>

<style scoped lang="scss">
.prb {
  display: inline-flex;
  min-width: 0;
  &__btn.gn-btn { min-width: 0; max-width: 340px; height: 22px; padding: 0 6px; gap: 4px; font-size: 12px; font-weight: 500; }
  &__txt { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  &__live { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
}
.prd {
  padding: 18px 20px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-height: 0;
  h3 { margin: 0; font-size: 15px; overflow-wrap: anywhere; }
  h4 { margin: 0 0 4px; font-size: 12px; text-transform: uppercase; letter-spacing: 0.04em; color: var(--gn-muted); }
  &__err { margin: 0; color: var(--gn-danger); }
  &__facts { display: grid; grid-template-columns: max-content 1fr; gap: 3px 12px; margin: 0; font-size: 13px; dt { color: var(--gn-muted); } dd { margin: 0; } }
  &__sec { min-height: 0; }
  &__list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 3px; font-size: 13px; max-height: 240px; overflow: auto; }
  &__check { display: flex; align-items: center; gap: 6px; }
  &__name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  &__ic--success { color: var(--gn-success); }
  &__ic--failure { color: var(--gn-danger); }
  &__ic--pending { color: var(--gn-accent); }
  &__muted { color: var(--gn-muted); font-size: 12px; margin: 0; }
  &__note { margin: 0; min-height: 1em; font-size: 12px; color: var(--gn-success); }
  &__btns { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
  &__alerts { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; font-size: 13px; padding-top: 8px; border-top: 1px solid var(--gn-border); }
  &__combo { min-width: 180px; }
  &__spacer { flex: 1; }
}
</style>
