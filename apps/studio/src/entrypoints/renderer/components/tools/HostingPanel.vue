<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { GnAlert, GnBadge, GnButton, GnEmptyState, GnIcon, GnIconButton, GnSegmented, GnTooltip, type GnIconName } from '@git-nexus/ui-kit';
import LoadError from '../LoadError.vue';
import type { ChangeRequest, ChangeRequestReview, ChangeRequestState, CiState, CiStatus, HostingInfo, ProviderKind, RepositoryMeta, ReviewState } from '@git-nexus/git-core/pure';
import { api, errMsg } from '../../api';
import { useSettingsStore } from '../../stores/settings';
import { useWorkspaceStore } from '../../stores/workspace';
import ComboBox from '../ComboBox.vue';
import { dateLocale, t, type MessageKey } from '../../i18n';
import { avatarOf } from '../../graph-core';
import { REVIEW_KEY, shortDuration } from '../../pr-badge-core';

const props = defineProps<{ repo: RepositoryMeta }>();
const settings = useSettingsStore();
const ws = useWorkspaceStore();

const info = ref<HostingInfo | null>(null);
const error = ref('');
const loadError = ref('');
const done = ref('');
const loading = ref(false);
const mode = ref<'list' | 'create'>('list');

// --- conexão (token) ---------------------------------------------------------------------------
const token = ref('');
const kindChoice = ref<ProviderKind>('gitlab');
const connecting = ref(false);

const label = computed(() => (info.value?.kind === 'gitlab' ? 'GitLab' : info.value?.kind === 'github' ? 'GitHub' : t('hp.remote')));
const crName = computed(() => (info.value?.kind === 'gitlab' ? 'merge request' : 'pull request'));
const crShort = computed(() => (info.value?.kind === 'gitlab' ? 'MR' : 'PR'));

async function loadInfo(): Promise<void> {
  loading.value = true;
  error.value = loadError.value = '';
  try {
    info.value = await api.hostingInfo(props.repo.path);
    if (info.value.supported && info.value.hasToken) await loadList();
  } catch (e) {
    loadError.value = errMsg(e);
  } finally {
    loading.value = false;
  }
}

async function connect(): Promise<void> {
  connecting.value = true;
  error.value = '';
  done.value = '';
  try {
    const r = await api.hostingSaveToken(props.repo.path, token.value, info.value?.needsKind ? kindChoice.value : undefined);
    token.value = '';
    done.value = t('hp.connectedAs', { login: r.login });
    await loadInfo();
  } catch (e) {
    error.value = errMsg(e);
  } finally {
    connecting.value = false;
  }
}

async function disconnect(): Promise<void> {
  await api.hostingRemoveToken(props.repo.path);
  items.value = [];
  ci.clear();
  reviews.clear();
  done.value = t('hp.disconnected');
  await loadInfo();
}

const open = (url: string) => api.hostingOpen(props.repo.path, url).catch((e) => (error.value = errMsg(e)));

// --- lista de PRs/MRs ----------------------------------------------------------------------------
const state = ref<ChangeRequestState>('open');
const items = ref<ChangeRequest[]>([]);
const ci = reactive(new Map<string, CiStatus | 'loading' | 'error'>());
const STATE_LABEL: Record<ChangeRequestState, MessageKey> = { open: 'hp.state.open', merged: 'hp.state.merged', closed: 'hp.state.closed' };
// "Abertos 4": o número só da situação que está carregada (as outras pediriam uma consulta cada)
const stateOptions = computed(() => (Object.keys(STATE_LABEL) as ChangeRequestState[]).map((k) => ({ value: k, label: k === state.value && items.value.length ? `${t(STATE_LABEL[k])} ${items.value.length}` : t(STATE_LABEL[k]) })));
const STATE_ONE: Record<ChangeRequestState, MessageKey> = { open: 'hp.none.open', merged: 'hp.none.merged', closed: 'hp.none.closed' };
const STATE_BADGE: Record<ChangeRequestState, MessageKey> = { open: 'hp.badge.open', merged: 'hp.badge.merged', closed: 'hp.badge.closed' };

// --- revisões de cada item (só dos abertos: são os que ainda esperam alguém) -------------------------------------------------------------------
const reviews = reactive(new Map<number, ChangeRequestReview | 'loading' | 'error'>());
async function loadReviews(list: ChangeRequest[]): Promise<void> {
  const queue = list.filter((x) => x.state === 'open' && !reviews.has(x.number));
  queue.forEach((x) => reviews.set(x.number, 'loading'));
  await Promise.all(
    Array.from({ length: 3 }, async () => {
      for (let r = queue.shift(); r; r = queue.shift()) {
        try {
          reviews.set(r.number, await api.getChangeRequestReview(props.repo.path, r.number));
        } catch {
          reviews.set(r.number, 'error');
        }
      }
    }),
  );
}
const reviewOf = (n: number): ChangeRequestReview | undefined => {
  const r = reviews.get(n);
  return r && r !== 'loading' && r !== 'error' ? r : undefined;
};
/** O selo de revisão da linha: aprovado, mudanças pedidas, "1 de 2 revisões" ou nada. */
function reviewBadge(it: ChangeRequest): { text: string; tone: 'success' | 'danger' | 'neutral' } | null {
  if (it.draft) return { text: t('hp.draft'), tone: 'neutral' };
  const r = reviewOf(it.number);
  if (!r) return it.requested?.length ? { text: t('hp.rvOf', { n: 0, total: it.requested.length }), tone: 'neutral' } : null;
  if (r.review === 'changes') return { text: t('prb.rv.changes'), tone: 'danger' };
  const done = r.reviewers.filter((x) => x.state === 'approved').length;
  if (r.review === 'approved' && done === r.reviewers.length) return { text: t('prb.rv.approved'), tone: 'success' };
  return r.reviewers.length ? { text: t('hp.rvOf', { n: done, total: r.reviewers.length }), tone: 'neutral' } : null;
}
const reviewersOf = (it: ChangeRequest): string[] => reviewOf(it.number)?.reviewers.map((r) => r.login) ?? it.requested ?? [];
const RV_TONE: Record<ReviewState, 'success' | 'danger' | 'neutral' | 'accent'> = { approved: 'success', changes: 'danger', commented: 'accent', pending: 'neutral' };

// --- quem: todos, os meus, os que esperam a minha revisão ------------------------------------------------------------------------------------------------
const who = ref<'all' | 'mine' | 'review'>('all');
const whoOptions = computed(() => [
  { value: 'all', label: t('hp.whoAll') },
  { value: 'mine', label: t('hp.whoMine') },
  { value: 'review', label: t('hp.whoReview') },
]);
const waitsForMe = (it: ChangeRequest, me: string): boolean => {
  const r = reviewOf(it.number);
  return r ? r.reviewers.some((x) => x.login === me && x.state === 'pending') : !!it.requested?.includes(me);
};
const shown = computed(() => {
  const me = info.value?.login;
  if (!me || who.value === 'all') return items.value;
  return items.value.filter((it) => (who.value === 'mine' ? it.author === me : waitsForMe(it, me)));
});

// --- o item escolhido (o detalhe ao lado) -------------------------------------------------------------------------------------------------------------------
const picked = ref<number | null>(null);
const sel = computed(() => shown.value.find((x) => x.number === picked.value) ?? shown.value[0] ?? null);
const listEl = ref<HTMLElement | null>(null);
function onListKey(e: KeyboardEvent): void {
  const list = shown.value;
  if (!list.length) return;
  const i = Math.max(0, list.findIndex((x) => x.number === sel.value?.number));
  const next = e.key === 'ArrowDown' ? i + 1 : e.key === 'ArrowUp' ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? list.length - 1 : -2;
  if (next === -2) return;
  e.preventDefault();
  const n = list[Math.min(list.length - 1, Math.max(0, next))]!.number;
  picked.value = n;
  requestAnimationFrame(() => listEl.value?.querySelector<HTMLElement>(`[data-number="${n}"]`)?.focus());
}
const ciIcon = (s: CiState): GnIconName => (s === 'success' ? 'success' : s === 'failure' ? 'x' : s === 'pending' ? 'circle' : 'minus');
const ciSummary = (c: CiStatus): string => {
  const fail = c.checks.filter((x) => x.state === 'failure').length;
  if (fail) return t('hp.checksFailed', { n: fail });
  if (c.checks.some((x) => x.state === 'pending')) return t('hp.checksRunning');
  return c.checks.length ? t('hp.checksAllOk') : t('hp.noChecks');
};
const conflictText = (r: ChangeRequestReview | undefined): string => (!r ? '' : r.conflict === true ? t('hp.conflict') : r.conflict === false ? t('hp.noConflict') : t('hp.conflictUnknown'));
async function copyLink(url: string): Promise<void> {
  await api.copyText(url);
  done.value = t('hp.linkCopied');
}

async function loadList(): Promise<void> {
  error.value = loadError.value = '';
  try {
    items.value = await api.listChangeRequests(props.repo.path, state.value);
    void loadReviews(items.value);
    // o CI de cada item é consultado em segundo plano (3 por vez), sem travar a lista
    const queue = items.value.filter((x) => x.sha && !ci.has(x.sha));
    queue.forEach((x) => ci.set(x.sha, 'loading'));
    await Promise.all(
      Array.from({ length: 3 }, async () => {
        for (let r = queue.shift(); r; r = queue.shift()) {
          try {
            ci.set(r.sha, await api.getCiStatus(props.repo.path, r.sha));
          } catch {
            ci.set(r.sha, 'error');
          }
        }
      }),
    );
  } catch (e) {
    loadError.value = errMsg(e);
  }
}
/** PR pedido de fora (a caixa de pull requests, #417): abre a lista de abertos com ele escolhido. */
let wanted: number | null = null;
watch(state, () => {
  picked.value = wanted;
  wanted = null;
  void loadList();
});
watch(
  () => ws.toolsTarget,
  (tg) => {
    const n = tg && tg.repoId === props.repo.id && tg.section === 'hosting' && /^pr:\d+$/.test(tg.mode ?? '') ? Number(tg.mode!.slice(3)) : null;
    if (n === null) return;
    mode.value = 'list';
    who.value = 'all'; // o PR pedido tem de estar na lista
    if (state.value === 'open') {
      picked.value = n;
      // a conta pode ter sido conectada em outro lugar (caixa de PRs, Configurações) com este painel já aberto: recarrega (ao montar, o onMounted carrega)
      if (info.value) void loadInfo();
    } else {
      wanted = n;
      state.value = 'open';
    }
  },
  { immediate: true },
);

// os mesmos textos do selo do cabeçalho ("CI passou")
const CI_LABEL: Record<CiState, MessageKey> = { success: 'prb.ci.success', failure: 'prb.ci.failure', pending: 'prb.ci.pending', none: 'prb.ci.none' };
const CI_TONE: Record<CiState, 'success' | 'danger' | 'warn' | 'neutral'> = { success: 'success', failure: 'danger', pending: 'warn', none: 'neutral' };
const ciOf = (sha: string) => ci.get(sha);
const when = (s: string) => new Date(s).toLocaleString(dateLocale.value);

// --- criar PR/MR -----------------------------------------------------------------------------------
const form = reactive({ title: '', body: '', base: 'main', draft: false, push: false });
const suggestion = ref<{ head: string; commits: Array<{ short: string; subject: string }>; headPublished: boolean } | null>(null);
const created = ref<{ url: string; number: number } | null>(null);
const creating = ref(false);

async function suggest(): Promise<void> {
  error.value = '';
  try {
    const s = await api.suggestChangeRequest(props.repo.path, form.base);
    form.title = s.title;
    form.body = s.body;
    form.push = !s.headPublished;
    suggestion.value = { head: s.head, commits: s.commits, headPublished: s.headPublished };
  } catch (e) {
    suggestion.value = null;
    error.value = errMsg(e);
  }
}

async function startCreate(): Promise<void> {
  mode.value = 'create';
  created.value = null;
  form.base = info.value?.defaultBranch ?? 'main';
  await suggest();
}

async function create(): Promise<void> {
  if (!suggestion.value) return;
  creating.value = true;
  error.value = '';
  try {
    const r = await api.createChangeRequest(props.repo.path, {
      title: form.title,
      body: form.body,
      base: form.base,
      head: suggestion.value.head,
      draft: form.draft,
      push: form.push,
    });
    created.value = { url: r.url, number: r.number };
    done.value = t(r.pushed ? 'hp.createdPushed' : 'hp.created', { cr: crShort.value, n: r.number });
    ws.bump(props.repo.id);
  } catch (e) {
    error.value = errMsg(e);
  } finally {
    creating.value = false;
  }
}

const tokenHelp = computed(() => ((info.value?.kind ?? kindChoice.value) === 'github' ? t('hp.tokenHelpGithub') : t('hp.tokenHelpGitlab')));

watch(() => ws.versions[props.repo.id], loadInfo);
onMounted(loadInfo);
</script>

<template>
  <div class="hp" data-testid="hosting-panel">
    <header class="hp__head">
      <div class="hp__intro">
        <h2>{{ t('hp.titleCi', { crs: crShort === 'MR' ? 'Merge requests' : 'Pull requests' }) }}</h2>
        <p v-if="info?.supported" class="muted" data-testid="hp-where">
          <a href="#" @click.prevent="open(info.webUrl!)">{{ info.host }}/{{ info.projectPath }}</a>
          <template v-if="info.hasToken && info.login"> · {{ t('hp.connectedAsShort', { login: info.login }) }}</template>
          <template v-else> · {{ label }}</template>
        </p>
      </div>
      <GnButton v-if="info?.supported && info.hasToken" size="sm" variant="ghost" tone="danger" data-testid="hp-disconnect" @click="disconnect">{{ t('hp.disconnect') }}<GnTooltip :text="t('hp.disconnectTip')" /></GnButton>
      <!-- todas as contas (de todos os servidores), com validade, Testar e Renovar, ficam nas Configurações (#420) -->
      <GnIconButton icon="settings" :label="t('hp.accounts')" data-testid="hp-accounts" @click="settings.open('accounts', 'accounts-list')" />
      <GnIconButton icon="refresh" :label="t('rv.refresh')" :disabled="loading" data-testid="hp-refresh" @click="loadInfo" />
      <GnButton
        v-if="info?.supported && info.hasToken"
        size="sm"
        :variant="mode === 'list' ? 'primary' : undefined"
        data-testid="hp-create"
        @click="mode === 'list' ? startCreate() : (mode = 'list')"
      >
        <GnIcon :name="mode === 'list' ? 'plus' : 'left'" />{{ mode === 'list' ? t('hp.createCr', { cr: crShort }) : t('hp.backToList') }}
      </GnButton>
    </header>

    <GnAlert v-if="error" :dismiss-label="t('err.closeNote')" @dismiss="error = ''">{{ error }}</GnAlert>
    <LoadError v-if="loadError" icon="cloud" :heading="t('hp.loadError', { cr: crName })" :text="t('err.stillWorksNet')" :error="loadError" :busy="loading" :stale="items.length > 0" @retry="loadInfo" />
    <p v-if="done" class="ok" role="status"><GnIcon name="check" /> {{ done }}</p>

    <p v-if="info && !info.supported && !info.needsKind" class="muted box">{{ info.reason }}</p>

    <!-- conectar uma conta -->
    <section v-if="info && (info.needsKind || (info.supported && !info.hasToken))" class="box">
      <h3>{{ t('hp.connectTitle') }}</h3>
      <p class="muted">
        {{ t('hp.connectIntro', { cr: crName }) }}
        <template v-if="info && !info.secureStorage">
          <br /><span class="warn"><GnIcon name="alert" /> {{ t('hp.noSecureStorage') }}</span>
        </template>
      </p>
      <div v-if="info.needsKind" class="hp__kind">
        <span>{{ t('hp.hostIs') }}</span>
        <label><input v-model="kindChoice" type="radio" value="github" /> {{ t('hp.githubEnterprise') }}</label>
        <label><input v-model="kindChoice" type="radio" value="gitlab" /> GitLab</label>
      </div>
      <form class="hp__conn" @submit.prevent="connect">
        <input v-model="token" type="password" :placeholder="t('hp.tokenPh')" autocomplete="off" spellcheck="false" />
        <GnButton type="submit" variant="primary" :disabled="connecting || !token.trim()">{{ connecting ? t('hp.validating') : t('hp.connect') }}</GnButton>
      </form>
      <p class="muted small">{{ tokenHelp }}</p>
    </section>

    <template v-if="info?.supported && info.hasToken">
      <!-- lista e detalhe -->
      <div v-if="mode === 'list'" class="hp__split">
        <section class="box hp__list">
          <div class="hp__bar">
            <GnSegmented v-model="state" :options="stateOptions" :aria-label="t('hp.stateAria')" data-testid="hp-state" />
            <span class="spacer" />
            <GnSegmented v-if="info.login" v-model="who" :options="whoOptions" :aria-label="t('hp.whoAria')" data-testid="hp-who" />
          </div>
          <GnEmptyState v-if="!shown.length && !loading && !loadError" icon="pull-request" :heading="items.length ? t('hp.noneHere') : t(STATE_ONE[state], { cr: crName })" data-testid="hp-empty">
            <GnButton v-if="items.length" size="sm" @click="who = 'all'">{{ t('empty.showAll') }}</GnButton>
            <GnButton v-else size="sm" @click="loadList"><GnIcon name="refresh" /> {{ t('rv.refresh') }}</GnButton>
          </GnEmptyState>
          <div v-else ref="listEl" class="hp__rows" role="listbox" :aria-label="t('hp.listAria', { cr: crName })" @keydown="onListKey">
            <div
              v-for="it in shown"
              :key="it.number"
              class="cr"
              :class="{ 'cr--on': sel?.number === it.number, 'cr--draft': it.draft }"
              role="option"
              :aria-selected="sel?.number === it.number"
              :tabindex="sel?.number === it.number ? 0 : -1"
              :data-number="it.number"
              data-testid="hp-item"
              @click="picked = it.number"
            >
              <GnIcon :name="it.state === 'merged' ? 'git-merge' : 'pull-request'" class="cr__icon" :class="`cr__icon--${it.state}`" />
              <span class="cr__main">
                <strong class="cr__title">{{ it.title }}</strong>
                <span class="cr__sub">
                  <span class="cr__n">#{{ it.number }} ·</span><span class="mono">{{ it.sourceBranch }}</span><span aria-hidden="true">·</span>
                  <span class="av" :style="{ '--h': avatarOf(it.author, '').hue }" aria-hidden="true">{{ avatarOf(it.author, '').initials }}</span>
                  <span class="gn-sr">{{ it.author }}</span>
                </span>
              </span>
              <span class="cr__badges">
                <span v-if="ciOf(it.sha) === 'loading'" class="muted small">CI…</span>
                <GnBadge v-else-if="ciOf(it.sha) === 'error'" tone="neutral">CI ?<GnTooltip :text="t('hp.ciError')" /></GnBadge>
                <GnBadge v-else-if="ciOf(it.sha)" :tone="CI_TONE[(ciOf(it.sha) as CiStatus).state]" data-testid="hp-ci">
                  <GnIcon :name="ciIcon((ciOf(it.sha) as CiStatus).state)" />{{ t(CI_LABEL[(ciOf(it.sha) as CiStatus).state]) }}
                </GnBadge>
                <GnBadge v-if="reviewBadge(it)" :tone="reviewBadge(it)!.tone" data-testid="hp-review">{{ reviewBadge(it)!.text }}</GnBadge>
                <GnBadge v-if="it.state !== 'open'" :tone="it.state === 'merged' ? 'accent' : 'danger'">{{ t(STATE_BADGE[it.state]) }}</GnBadge>
                <span v-if="reviewersOf(it).length" class="avs" data-testid="hp-avatars">
                  <span v-for="l in reviewersOf(it).slice(0, 3)" :key="l" class="av" :style="{ '--h': avatarOf(l, '').hue }" aria-hidden="true">{{ avatarOf(l, '').initials }}</span>
                  <GnTooltip :text="reviewersOf(it).join(', ')" />
                </span>
              </span>
            </div>
          </div>
        </section>

        <aside v-if="sel" class="box hp__detail" data-testid="hp-detail" :aria-label="`${crShort} #${sel.number}`">
          <div class="hp__dtop">
            <GnBadge tone="accent"><GnIcon name="pull-request" />{{ crShort }} #{{ sel.number }}</GnBadge>
            <span class="spacer" />
            <GnButton size="sm" variant="ghost" data-testid="hp-open" @click="open(sel.url)"><GnIcon name="external" />{{ t('hp.openOn', { where: label }) }}</GnButton>
            <GnIconButton icon="copy" :label="t('hp.copyLink')" data-testid="hp-copy" @click="copyLink(sel.url)" />
          </div>
          <h3 class="hp__dtitle">{{ sel.title }}</h3>
          <p class="muted hp__dmeta" data-testid="hp-meta">
            <span class="mono">{{ sel.sourceBranch }} → {{ sel.targetBranch }}</span> · {{ t('hp.byAuthor', { a: sel.author }) }} · {{ t('hp.updated', { when: when(sel.updatedAt) }) }}
            <template v-if="conflictText(reviewOf(sel.number))"> · <span :class="{ warn: reviewOf(sel.number)?.conflict }">{{ conflictText(reviewOf(sel.number)) }}</span></template>
          </p>

          <h4 class="hp__cap">{{ t('hp.reviewsTitle') }}</h4>
          <p v-if="reviews.get(sel.number) === 'loading'" class="muted">…</p>
          <p v-else-if="sel.state !== 'open'" class="muted">{{ t('hp.reviewsClosed') }}</p>
          <p v-else-if="!reviewOf(sel.number)?.reviewers.length" class="muted" data-testid="hp-no-reviewers">{{ t('hp.noReviewers') }}</p>
          <ul v-else class="hp__people" data-testid="hp-reviewers">
            <li v-for="r in reviewOf(sel.number)!.reviewers" :key="r.login">
              <span class="av" :style="{ '--h': avatarOf(r.login, '').hue }" aria-hidden="true">{{ avatarOf(r.login, '').initials }}</span>
              <span>{{ r.login }}</span>
              <GnBadge :tone="RV_TONE[r.state]">{{ t(REVIEW_KEY[r.state]) }}</GnBadge>
            </li>
          </ul>

          <template v-if="ciOf(sel.sha) && typeof ciOf(sel.sha) === 'object'">
            <h4 class="hp__cap">{{ t('hp.checksTitle') }} · {{ ciSummary(ciOf(sel.sha) as CiStatus) }}</h4>
            <ul class="hp__checks" data-testid="hp-checks">
              <li v-for="c in (ciOf(sel.sha) as CiStatus).checks" :key="c.name" :class="`ck--${c.state}`">
                <GnIcon :name="ciIcon(c.state)" class="ck__icon" />
                <span class="ck__name">{{ c.name }}</span>
                <span class="muted">{{ c.durationMs !== undefined ? shortDuration(c.durationMs) : '' }}</span>
                <GnButton v-if="c.url" size="sm" variant="ghost" :tone="c.state === 'failure' ? 'danger' : undefined" data-testid="hp-log" @click="open(c.url)">{{ t('hp.log') }}</GnButton>
              </li>
            </ul>
          </template>
        </aside>
      </div>

      <!-- criar -->
      <section v-else class="box">
        <template v-if="created">
          <p class="ok">{{ t('hp.created', { cr: crShort, n: created.number }) }}</p>
          <GnButton variant="primary" @click="open(created.url)">{{ t('hp.openBrowser') }}</GnButton>
        </template>
        <form v-else class="hp__form" @submit.prevent="create">
          <div class="hp__row">
            <label>
              {{ t('hp.sourceBranch') }}
              <input :value="suggestion?.head ?? info.currentBranch" readonly />
            </label>
            <label>
              {{ t('hp.target') }}
              <ComboBox v-model="form.base" block mono :options="[...new Set([info.defaultBranch, ...info.branches])]" :aria-label="t('hp.target')" @commit="suggest" />
            </label>
          </div>
          <p v-if="suggestion" class="muted small">
            {{ t('hp.commitsOver', { n: suggestion.commits.length, base: form.base }) }}
            {{ suggestion.commits.slice(0, 4).map((c) => c.subject).join(' · ') }}{{ suggestion.commits.length > 4 ? ' …' : '' }}
          </p>
          <label>
            {{ t('hp.titleLabel') }}
            <input v-model="form.title" spellcheck="false" />
          </label>
          <label>
            {{ t('hp.descLabel') }} <span class="muted small">{{ t('hp.descNote') }}</span>
            <textarea v-model="form.body" rows="12" spellcheck="false" />
          </label>
          <div class="hp__opts">
            <label class="chk"><input v-model="form.draft" type="checkbox" /> {{ t('hp.asDraft') }}</label>
            <label class="chk">
              <input v-model="form.push" type="checkbox" /> {{ t('hp.pushFirst') }}
              <span v-if="suggestion?.headPublished" class="muted small">{{ t('hp.alreadyRemote') }}</span>
            </label>
            <GnButton size="sm" type="button" @click="suggest">{{ t('hp.regenerate') }}</GnButton>
          </div>
          <div class="hp__opts">
            <GnButton type="submit" variant="primary" tone="success" :disabled="creating || !form.title.trim() || !suggestion">
              {{ creating ? t('hp.creating') : t('hp.createCr', { cr: crShort }) }}
            </GnButton>
          </div>
        </form>
      </section>
    </template>
  </div>
</template>

<style scoped lang="scss">
.hp {
  padding: 16px 22px;
  display: grid;
  gap: 12px;
  container-type: inline-size;
  &__head { display: flex; align-items: flex-start; gap: 8px; }
  &__intro { flex: 1; min-width: 0; h2 { margin: 0 0 2px; font-size: 16px; } p { margin: 0; } }
  &__kind { display: flex; align-items: center; gap: 14px; margin: 8px 0; label { display: inline-flex; gap: 5px; align-items: center; } }
  &__conn { display: flex; gap: 8px; margin: 8px 0; input { flex: 1; } }
  &__form { display: grid; gap: 10px; max-width: 900px; label { display: grid; gap: 4px; font-size: 12px; color: var(--gn-muted); } textarea { font-family: var(--gn-mono); font-size: 12px; } }
  &__row { display: grid; grid-template-columns: 1fr 220px; gap: 10px; }
  &__opts { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; }
  &__split { display: grid; grid-template-columns: minmax(0, 1.6fr) minmax(260px, 1fr); gap: 14px; align-items: start; }
  &__list { padding: 0; overflow: hidden; container-type: inline-size; }
  &__bar { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; padding: 8px 10px; border-bottom: 1px solid var(--gn-border); }
  &__empty { margin: 0; padding: 14px; }
  &__rows { outline: none; }
  &__detail { display: grid; gap: 8px; align-content: start; }
  &__dtop { display: flex; align-items: center; gap: 4px; white-space: nowrap; }
  &__dtitle { margin: 2px 0 0; font-size: 14px; }
  &__dmeta { margin: 0; line-height: 1.6; }
  &__cap { margin: 8px 0 0; font-size: 11px; font-weight: 600; letter-spacing: 0.06em; text-transform: uppercase; color: var(--gn-muted); }
  &__people, &__checks { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; li { display: flex; align-items: center; gap: 8px; } }
}
.cr {
  display: grid; grid-template-columns: 18px minmax(0, 1fr) auto; align-items: center; gap: 12px; padding: 10px 14px; cursor: pointer; border-left: 2px solid transparent;
  & + & { border-top: 1px solid var(--gn-border); }
  &:hover { background: var(--gn-surface-2); }
  &:focus-visible { outline: 2px solid var(--gn-accent); outline-offset: -2px; }
  &--on { background: color-mix(in srgb, var(--gn-accent) 9%, transparent); border-left-color: var(--gn-accent); }
  &__icon { color: var(--gn-success); &--merged { color: var(--gn-accent); } &--closed { color: var(--gn-danger); } }
  &--draft &__icon { color: var(--gn-muted); }
  &__main { display: grid; gap: 3px; min-width: 0; }
  &__title { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  &__sub { display: flex; align-items: center; gap: 6px; font-size: 11.5px; color: var(--gn-muted); min-width: 0; white-space: nowrap; .mono { min-width: 0; overflow: hidden; text-overflow: ellipsis; } }
  &__n { flex-shrink: 0; }
  &__badges { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; justify-content: flex-end; }
}
.av { display: inline-grid; place-items: center; width: 18px; height: 18px; flex-shrink: 0; border-radius: 50%; font-size: 8.5px; font-weight: 700; color: var(--gn-on-accent); background: hsl(var(--h) 52% 36%); }
.avs { display: inline-flex; .av + .av { margin-left: -5px; box-shadow: 0 0 0 2px var(--gn-surface); } }
.ck__icon { flex-shrink: 0; }
.ck--success .ck__icon { color: var(--gn-success); }
.ck--failure .ck__icon { color: var(--gn-danger); }
.ck--pending .ck__icon { color: var(--gn-warn); }
.ck__name { flex: 1; min-width: 0; font-family: var(--gn-mono); font-size: 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.box { border: 1px solid var(--gn-border); border-radius: var(--gn-radius); background: var(--gn-surface); padding: 12px 14px; h3 { margin: 0 0 6px; font-size: 14px; } p { margin: 4px 0; } }
.chk { display: inline-flex !important; align-items: center; gap: 6px; flex-direction: row; }
.mono { font-family: var(--gn-mono); font-size: 12px; }
.spacer { flex: 1; }
.muted { color: var(--gn-muted); font-size: 12px; }
.small { font-size: 11px; }
.err { color: var(--gn-danger); margin: 0; }
.ok { color: var(--gn-success); margin: 0; }
.warn { color: var(--gn-warn); }
a { color: var(--gn-accent); }
/* lista estreita (o detalhe ao lado): os selos descem para baixo do título, que fica inteiro */
@container (max-width: 600px) {
  .cr { grid-template-columns: 18px minmax(0, 1fr); row-gap: 6px; }
  .cr__badges { grid-column: 2; justify-content: flex-start; }
}
@container (max-width: 720px) {
  .hp__split { grid-template-columns: minmax(0, 1fr); }
}
</style>
