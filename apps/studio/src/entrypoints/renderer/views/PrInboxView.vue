<script setup lang="ts">
// Caixa de pull requests (#417): os PRs/MRs abertos de todos os repositórios do time em uso, num lugar só. À esquerda, os filtros (Todos, Para eu
// revisar, Meus, Do time; por provedor; CI falhou e com conflito), com os números da caixa inteira. À direita, as linhas: título, projeto, número,
// autor, quando, selo do CI e da revisão e "Abrir no provedor". O título leva ao repositório, na ferramenta de PRs, com o PR escolhido.
// Sem conta conectada, a tela diz o que ligar. As consultas e o intervalo (3 a 15 min) ficam no store.
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
import type { ProviderKind } from '@git-nexus/git-core/pure';
import { GnAlert, GnBadge, GnButton, GnEmptyState, GnIcon, GnIconButton, GnSkeleton, GnTooltip, type GnIconName } from '@git-nexus/ui-kit';
import { api, errMsg } from '../api';
import { avatarOf } from '../graph-core';
import { t, type MessageKey } from '../i18n';
import { CI_BADGE, DEFAULT_FILTER, INBOX_GROUPS, applyFilter, inboxCounts, reviewBadge, type InboxFilter, type InboxGroup, type InboxRow } from '../pr-inbox-core';
import { agoText } from '../sync';
import { usePrInboxStore } from '../stores/pr-inbox';
import { useRepositoriesStore } from '../stores/repositories';
import { useTeamsStore } from '../stores/teams';
import { useWorkspaceStore } from '../stores/workspace';

const inbox = usePrInboxStore();
const repos = useRepositoriesStore();
const teams = useTeamsStore();
const ws = useWorkspaceStore();

// --- filtros e "Exibir" (guardados entre aberturas) --------------------------------------------------------------------------------------------------
const KEY = 'gitnexus.prInbox';
function readPrefs(): { drafts: boolean; separate: boolean } {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as { drafts?: unknown; separate?: unknown } | null;
    return { drafts: v?.drafts !== false, separate: v?.separate !== false };
  } catch {
    return { drafts: true, separate: true };
  }
}
const prefs = ref(readPrefs());
watch(prefs, (v) => localStorage.setItem(KEY, JSON.stringify(v)), { deep: true });

const filter = ref<InboxFilter>({ ...DEFAULT_FILTER });
const counts = computed(() => inboxCounts(inbox.rows));
const shown = computed(() => applyFilter(inbox.rows, { ...filter.value, drafts: prefs.value.drafts }));
const filtering = computed(() => filter.value.group !== 'all' || !!filter.value.host || filter.value.ciFailed || filter.value.conflict);
// um provedor que sumiu (conta desconectada) não pode deixar a caixa vazia sem explicação
watch(counts, (c) => {
  if (filter.value.host && !c.hosts.some((h) => h.host === filter.value.host)) filter.value.host = null;
});

const GROUP_LABEL: Record<'all' | InboxGroup, MessageKey> = { all: 'prx.g.all', review: 'prx.g.review', mine: 'prx.g.mine', team: 'prx.g.team' };
const GROUP_ICON: Record<'all' | InboxGroup, GnIconName> = { all: 'pull-request', review: 'eye', mine: 'person', team: 'users' };
const groupOptions = ['all', ...INBOX_GROUPS] as const;
const countOf = (g: 'all' | InboxGroup): number => counts.value[g];

/** As seções da lista: as três (Para eu revisar, Meus, Do time) ou uma só, conforme o filtro e o "Exibir". */
const sections = computed(() => {
  if (filter.value.group !== 'all' || !prefs.value.separate) return [{ id: filter.value.group, rows: shown.value }];
  return INBOX_GROUPS.map((g) => ({ id: g as 'all' | InboxGroup, rows: shown.value.filter((r) => r.group === g) })).filter((s) => s.rows.length);
});

const providerName = (k: ProviderKind): string => (k === 'gitlab' ? 'GitLab' : 'GitHub');
const crLabel = (r: InboxRow): string => (r.kind === 'gitlab' ? `!${r.number}` : `#${r.number}`);
const ciIcon = (r: InboxRow): GnIconName => (r.ci === 'success' ? 'success' : r.ci === 'failure' ? 'x' : r.ci === 'pending' ? 'refresh' : 'minus');
const badgeText = (b: { key: MessageKey; vars?: Record<string, number> }): string => t(b.key, b.vars);
const avatar = (login: string) => avatarOf(login, '');
const ago = (iso: string): string => agoText(Date.parse(iso));
const checkedText = computed(() => (inbox.checkedAt ? t('prx.checked', { ago: agoText(inbox.checkedAt) }) : ''));
const intro = computed(() => (teams.active ? t('prx.intro', { team: teams.active.name }) : t('prx.introPersonal')));

// --- ações ------------------------------------------------------------------------------------------------------------------------------------------------
const error = ref('');
const repoOf = (id: string) => repos.repos.find((r) => r.id === id);
/** O título leva ao repositório, na ferramenta de PRs, com este PR escolhido. */
function openInApp(r: InboxRow): void {
  const repo = repoOf(r.repoId);
  if (repo) ws.openTools(repo, 'hosting', undefined, `pr:${r.number}`);
}
async function openOnProvider(r: InboxRow): Promise<void> {
  const repo = repoOf(r.repoId);
  if (!repo) return;
  error.value = '';
  try {
    await api.hostingOpen(repo.path, r.url);
  } catch (e) {
    error.value = errMsg(e);
  }
}
/** Conectar a conta de um servidor: abre um repositório dele na ferramenta de PRs, onde o token é informado. */
function connect(repoId: string): void {
  const repo = repoOf(repoId);
  if (repo) ws.openTools(repo, 'hosting');
}

// setas andam entre os títulos (Home e End vão às pontas)
const listEl = ref<HTMLElement | null>(null);
function onListKey(e: KeyboardEvent): void {
  const keys = ['ArrowDown', 'ArrowUp', 'Home', 'End'];
  if (!keys.includes(e.key)) return;
  const items = [...(listEl.value?.querySelectorAll<HTMLElement>('[data-prx-open]') ?? [])];
  const i = items.indexOf(document.activeElement as HTMLElement);
  if (i < 0) return;
  e.preventDefault();
  const to = e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1 : Math.min(items.length - 1, Math.max(0, i + (e.key === 'ArrowDown' ? 1 : -1)));
  items[to]!.focus();
}

// --- "Exibir": popover não modal (Esc fecha, clique fora fecha, o foco volta ao botão) -------------------------------------------------------------------
const showOpen = ref(false);
const showBtn = ref<InstanceType<typeof GnButton>>();
const showPop = ref<HTMLElement>();
const btnEl = (): HTMLElement | undefined => showBtn.value?.$el as HTMLElement | undefined;
async function openShow(): Promise<void> {
  showOpen.value = true;
  await nextTick();
  showPop.value?.querySelector<HTMLElement>('input')?.focus();
  document.addEventListener('mousedown', onOutside, true);
}
function closeShow(back = true): void {
  showOpen.value = false;
  document.removeEventListener('mousedown', onOutside, true);
  if (back) btnEl()?.focus();
}
function onOutside(e: MouseEvent): void {
  const el = e.target as HTMLElement;
  if (showPop.value?.contains(el) || btnEl()?.contains(el)) return;
  closeShow(false);
}
function onShowKey(e: KeyboardEvent): void {
  if (e.key !== 'Escape') return;
  e.preventDefault();
  e.stopPropagation();
  closeShow();
}
onBeforeUnmount(() => document.removeEventListener('mousedown', onOutside, true));
</script>

<template>
  <div class="pxw" data-testid="pr-inbox">
  <div class="px">
    <nav class="px__side" :aria-label="t('prx.filters')">
      <ul class="px__group">
        <li v-for="g in groupOptions" :key="g">
          <GnButton variant="ghost" class="px__f" :aria-pressed="filter.group === g" :data-testid="`prx-group-${g}`" @click="filter.group = g">
            <GnIcon :name="GROUP_ICON[g]" /><span class="px__fl">{{ t(GROUP_LABEL[g]) }}</span><span class="px__n">{{ countOf(g) }}</span>
          </GnButton>
        </li>
      </ul>
      <template v-if="counts.hosts.length">
        <h3 class="px__h">{{ t('prx.byHost') }}</h3>
        <ul class="px__group">
          <li v-for="h in counts.hosts" :key="h.host">
            <GnButton variant="ghost" class="px__f" :aria-pressed="filter.host === h.host" data-testid="prx-host" :data-host="h.host" @click="filter.host = filter.host === h.host ? null : h.host">
              <GnIcon :name="h.kind === 'gitlab' ? 'brand-gitlab' : 'brand-github'" /><span class="px__fl">{{ h.host }}</span><span class="px__n">{{ h.n }}</span>
            </GnButton>
          </li>
        </ul>
      </template>
      <h3 class="px__h">{{ t('prx.byState') }}</h3>
      <ul class="px__group">
        <li>
          <GnButton variant="ghost" class="px__f" :aria-pressed="filter.ciFailed" data-testid="prx-ci-failed" @click="filter.ciFailed = !filter.ciFailed">
            <GnIcon name="x" class="px__i--danger" /><span class="px__fl">{{ t('prx.ciFailed') }}</span><span class="px__n">{{ counts.ciFailed }}</span>
          </GnButton>
        </li>
        <li>
          <GnButton variant="ghost" class="px__f" :aria-pressed="filter.conflict" data-testid="prx-conflict" @click="filter.conflict = !filter.conflict">
            <GnIcon name="alert" class="px__i--warn" /><span class="px__fl">{{ t('prx.conflict') }}</span><span class="px__n">{{ counts.conflict }}</span>
          </GnButton>
        </li>
      </ul>
    </nav>

    <main class="px__main">
      <header class="px__head">
        <div class="px__ht">
          <h1 class="px__title">{{ t('prx.title') }}</h1>
          <p class="px__intro">{{ intro }}</p>
        </div>
        <div class="px__acts">
          <GnButton variant="ghost" :disabled="inbox.loading" data-testid="prx-refresh" @click="inbox.refresh()">
            <GnIcon name="refresh" :class="{ 'px__spin': inbox.loading }" />{{ t('rv.refresh') }}
            <GnTooltip v-if="checkedText" :text="checkedText" />
          </GnButton>
          <div class="px__show">
            <GnButton ref="showBtn" aria-haspopup="dialog" :aria-expanded="showOpen" aria-controls="prx-show-pop" data-testid="prx-display" @click="showOpen ? closeShow() : openShow()">
              <GnIcon name="adjustments" />{{ t('gv.display') }}<GnIcon name="chevron-down" class="px__caret" />
            </GnButton>
            <div v-show="showOpen" id="prx-show-pop" ref="showPop" class="px__pop" role="dialog" aria-modal="false" :aria-label="t('gv.display')" data-testid="prx-display-pop" @keydown="onShowKey">
              <label class="px__chk"><input v-model="prefs.drafts" type="checkbox" data-testid="prx-drafts" /> {{ t('prx.drafts') }}</label>
              <label class="px__chk"><input v-model="prefs.separate" type="checkbox" data-testid="prx-separate" /> {{ t('prx.separate') }}</label>
            </div>
          </div>
        </div>
      </header>

      <GnAlert v-if="error" :dismiss-label="t('err.closeNote')" @dismiss="error = ''">{{ error }}</GnAlert>
      <div v-if="inbox.setup.errors.length" class="px__notes" data-testid="prx-errors">
        <GnAlert v-for="e in inbox.setup.errors" :key="e.host + e.message" class="px__alert" data-testid="prx-error">
          {{ t('prx.error', { host: e.host || e.repoName, message: e.message }) }}
          <template #actions>
            <GnButton size="sm" :disabled="inbox.loading" data-testid="prx-error-retry" @click="inbox.refresh()"><GnIcon name="refresh" /> {{ t('err.retry') }}</GnButton>
          </template>
        </GnAlert>
      </div>

      <!-- primeira leitura -->
      <div v-if="!inbox.loaded" class="px__loading" aria-busy="true" data-testid="prx-loading">
        <span class="gn-sr" role="status">{{ t('prx.loading') }}</span>
        <GnSkeleton variant="row" :rows="6" :row-height="44" columns="24px 1fr 120px" :cells="3" />
      </div>

      <!-- nenhum servidor conectado: o que ligar -->
      <section v-else-if="!inbox.setup.connected" class="px__setup" data-testid="prx-setup">
        <template v-if="inbox.setup.noToken.length || inbox.setup.unknownHost.length">
          <h2 class="px__st">{{ t('prx.setupTitle') }}</h2>
          <p class="px__sb">{{ t('prx.setupBody') }}</p>
          <ul class="px__hosts">
            <li v-for="h in inbox.setup.noToken" :key="h.host" class="px__hostrow" data-testid="prx-setup-host">
              <GnIcon name="key" /><span class="px__hn">{{ h.host }}</span><span class="px__hm">{{ t('prx.repos', { n: h.repos }) }}</span>
              <GnButton size="sm" tone="accent" :data-host="h.host" data-testid="prx-connect" @click="connect(h.repoId)">{{ t('prx.connect') }}</GnButton>
            </li>
            <li v-for="h in inbox.setup.unknownHost" :key="h.host" class="px__hostrow" data-testid="prx-setup-unknown">
              <GnIcon name="help" /><span class="px__hn">{{ h.host }}</span><span class="px__hm">{{ t('prx.unknownHost') }}</span>
              <GnButton size="sm" :data-host="h.host" @click="connect(h.repoId)">{{ t('prx.choose') }}</GnButton>
            </li>
          </ul>
        </template>
        <template v-else>
          <h2 class="px__st">{{ repos.scoped.length ? t('prx.noHostingTitle') : t('prx.noReposTitle') }}</h2>
          <p class="px__sb">{{ repos.scoped.length ? t('prx.noHosting') : t('prx.noRepos') }}</p>
        </template>
      </section>

      <template v-else>
        <!-- servidores ainda sem conta, com outros já conectados -->
        <ul v-if="inbox.setup.noToken.length" class="px__notes" data-testid="prx-partial">
          <li v-for="h in inbox.setup.noToken" :key="h.host" class="px__note">
            <GnIcon name="key" />{{ t('prx.partial', { host: h.host, repos: t('prx.repos', { n: h.repos }) }) }}
            <GnButton size="sm" variant="ghost" @click="connect(h.repoId)">{{ t('prx.connect') }}</GnButton>
          </li>
        </ul>

        <GnEmptyState v-if="!shown.length" :icon="filtering ? 'filter' : 'check'" :heading="filtering ? t('prx.emptyFiltered') : t('prx.emptyTitle')" :text="filtering ? undefined : t('prx.empty')" data-testid="prx-empty">
          <GnButton v-if="filtering" size="sm" data-testid="prx-empty-clear" @click="filter = { ...DEFAULT_FILTER }">{{ t('empty.clearFilters') }}</GnButton>
          <GnButton v-else size="sm" :disabled="inbox.loading" @click="inbox.refresh()"><GnIcon name="refresh" /> {{ t('rv.refresh') }}</GnButton>
        </GnEmptyState>
        <div v-else ref="listEl" class="px__list" @keydown="onListKey">
          <section v-for="s in sections" :key="s.id" class="px__sec" :data-group="s.id" data-testid="prx-section">
            <h2 v-if="s.id !== 'all'" class="px__sh">{{ t(GROUP_LABEL[s.id]) }} <span class="px__shn">{{ s.rows.length }}</span></h2>
            <ul class="px__rows" :aria-label="t(GROUP_LABEL[s.id])">
              <li v-for="r in s.rows" :key="r.key" class="px__row" :data-key="r.key" data-testid="prx-row">
                <GnIcon name="pull-request" class="px__ri" :class="{ 'px__ri--draft': r.draft }" />
                <div class="px__rm">
                  <GnButton variant="ghost" class="px__rt" data-prx-open data-testid="prx-open" @click="openInApp(r)">
                    {{ r.title }}
                    <GnTooltip :text="t('prx.openInApp', { repo: r.repoName })" />
                  </GnButton>
                  <div class="px__sub">
                    <span class="px__repo">{{ r.repoName }}</span><span aria-hidden="true">·</span><span>{{ crLabel(r) }}</span><span aria-hidden="true">·</span>
                    <span class="px__who"><span class="px__av" aria-hidden="true" :style="{ '--h': avatar(r.author).hue }">{{ avatar(r.author).initials }}</span>{{ r.author }}</span><span aria-hidden="true">·</span>
                    <span>{{ ago(r.updatedAt) }}</span>
                    <span v-if="r.conflict === true" class="px__conf" data-testid="prx-row-conflict"><GnIcon name="alert" />{{ t('prx.hasConflict') }}</span>
                  </div>
                </div>
                <div class="px__badges">
                  <GnBadge :tone="CI_BADGE[r.ci].tone" data-testid="prx-ci"><GnIcon :name="ciIcon(r)" />{{ badgeText(CI_BADGE[r.ci]) }}</GnBadge>
                  <GnBadge v-if="reviewBadge(r)" :tone="reviewBadge(r)!.tone" data-testid="prx-review">{{ badgeText(reviewBadge(r)!) }}</GnBadge>
                </div>
                <GnIconButton icon="external" :label="t('prx.openOn', { where: providerName(r.kind) })" data-testid="prx-external" @click="openOnProvider(r)" />
              </li>
            </ul>
          </section>
        </div>
      </template>
    </main>
  </div>
  </div>
</template>

<style scoped lang="scss">
.pxw { height: 100%; min-height: 0; container-type: inline-size; }
.px {
  display: grid;
  grid-template-columns: 244px minmax(0, 1fr);
  height: 100%;
  min-height: 0;

  &__side { display: flex; flex-direction: column; gap: 2px; padding: var(--gn-space-3) var(--gn-space-2); border-right: 1px solid var(--gn-divider); background: var(--gn-chrome); overflow: auto; }
  &__group { display: grid; gap: 2px; margin: 0; padding: 0; list-style: none; }
  &__h { margin: var(--gn-space-3) var(--gn-space-2) var(--gn-space-1); font-size: var(--gn-fs-detail); font-weight: var(--gn-fw-label); color: var(--gn-muted); text-transform: uppercase; letter-spacing: 0.06em; }
  &__f.gn-btn { width: 100%; justify-content: flex-start; gap: var(--gn-space-2); color: var(--gn-text-2); }
  &__f.gn-btn[aria-pressed='true'] { color: var(--gn-text); background: color-mix(in srgb, var(--gn-accent) 16%, transparent); }
  &__f.gn-btn[aria-pressed='true'] &__n { color: var(--gn-text-2); } // no fundo azul tingido o --gn-muted fica abaixo de 4,5:1 no tema claro
  &__fl { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; text-align: left; }
  &__n { color: var(--gn-muted); font-size: var(--gn-fs-detail); font-variant-numeric: tabular-nums; }
  &__i--danger { color: var(--gn-t-red); }
  &__i--warn { color: var(--gn-t-amber); }

  &__main { min-width: 0; overflow: auto; padding: var(--gn-space-4) var(--gn-space-5); display: flex; flex-direction: column; gap: var(--gn-space-3); }
  &__head { display: flex; align-items: flex-start; gap: var(--gn-space-3); }
  &__ht { flex: 1; min-width: 0; }
  &__title { margin: 0; font-size: var(--gn-fs-title); font-weight: var(--gn-fw-title); }
  &__intro { margin: 4px 0 0; max-width: 72ch; color: var(--gn-text-2); font-size: var(--gn-fs-detail); line-height: 1.6; }
  &__acts { display: flex; align-items: center; gap: var(--gn-space-2); flex: none; }
  &__spin { animation: px-spin var(--gn-motion-loop) linear infinite; }
  &__show { position: relative; }
  &__caret { width: 12px; height: 12px; opacity: 0.7; }
  &__pop {
    position: absolute; right: 0; top: 100%; z-index: var(--gn-z-popover); width: 300px; margin-top: 4px; padding: 10px 12px; display: grid; gap: 8px;
    background: var(--gn-surface); border: 1px solid var(--gn-border); border-radius: var(--gn-radius-lg); box-shadow: var(--gn-shadow-md);
  }
  &__chk { display: flex; align-items: flex-start; gap: 6px; font-size: 12.5px; line-height: 1.4; }

  &__notes { display: grid; gap: 6px; margin: 0; padding: 0; list-style: none; }
  &__note { display: flex; align-items: center; gap: var(--gn-space-2); padding: 6px 10px; border-radius: var(--gn-radius); background: var(--gn-surface-2); color: var(--gn-text-2); font-size: var(--gn-fs-detail); }
  &__alert { margin: 0; }
  &__empty { margin: var(--gn-space-4) 0; color: var(--gn-muted); }

  &__setup { max-width: 640px; margin-top: var(--gn-space-4); padding: var(--gn-space-4); border: 1px solid var(--gn-border); border-radius: var(--gn-radius-lg); background: var(--gn-surface); }
  &__st { margin: 0; font-size: var(--gn-fs-section); font-weight: var(--gn-fw-section); }
  &__sb { margin: 6px 0 var(--gn-space-3); color: var(--gn-text-2); line-height: 1.6; }
  &__hosts { display: grid; gap: 6px; margin: 0; padding: 0; list-style: none; }
  &__hostrow { display: flex; align-items: center; gap: var(--gn-space-2); }
  &__hn { font-weight: var(--gn-fw-label); }
  &__hm { flex: 1; color: var(--gn-muted); font-size: var(--gn-fs-detail); }

  &__list { display: grid; gap: var(--gn-space-4); }
  &__sec { display: grid; gap: 6px; }
  &__sh { margin: 0; display: flex; align-items: center; gap: 8px; font-size: var(--gn-fs-detail); font-weight: var(--gn-fw-label); color: var(--gn-muted); text-transform: uppercase; letter-spacing: 0.06em; }
  &__shn { padding: 0 6px; border-radius: 999px; background: var(--gn-surface-2); color: var(--gn-text-2); font-variant-numeric: tabular-nums; }
  &__rows { display: grid; gap: 6px; margin: 0; padding: 0; list-style: none; }
  &__row {
    display: flex; align-items: center; gap: var(--gn-space-3); padding: 10px 12px 10px 16px;
    border: 1px solid var(--gn-border); border-radius: var(--gn-radius-lg); background: var(--gn-surface);
    &:hover { border-color: color-mix(in srgb, var(--gn-text-2) 35%, var(--gn-border)); }
  }
  &__ri { flex: none; color: var(--gn-t-green); }
  &__ri--draft { color: var(--gn-muted); }
  &__rm { flex: 1; min-width: 0; display: grid; gap: 2px; justify-items: start; }
  &__rt.gn-btn { max-width: 100%; min-height: 0; padding: 0 2px; margin-left: -2px; font-weight: var(--gn-fw-section); color: var(--gn-text); justify-content: flex-start; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; display: block; text-align: left; }
  &__rt.gn-btn:hover { text-decoration: underline; background: transparent; }
  &__sub { display: flex; flex-wrap: wrap; align-items: center; gap: 2px 8px; color: var(--gn-text-2); font-size: var(--gn-fs-detail); }
  &__repo { color: var(--gn-text); }
  &__who { display: inline-flex; align-items: center; gap: 6px; }
  &__av { display: inline-grid; place-items: center; width: 16px; height: 16px; border-radius: 50%; font-size: 8px; font-weight: 700; color: var(--gn-on-accent); background: hsl(var(--h) 52% 36%); }
  &__conf { display: inline-flex; align-items: center; gap: 4px; color: var(--gn-t-amber); --gn-icon-size: 13px; }
  &__badges { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 6px; flex: none; }
}
@container (max-width: 760px) {
  .px { grid-template-columns: minmax(0, 1fr); }
  .px__side { flex-direction: row; flex-wrap: wrap; border-right: 0; border-bottom: 1px solid var(--gn-divider); }
  .px__group { display: flex; flex-wrap: wrap; }
  .px__h { display: none; }
  .px__f.gn-btn { width: auto; }
  .px__row { flex-wrap: wrap; }
  .px__badges { order: 3; width: 100%; justify-content: flex-start; padding-left: 28px; }
}
@keyframes px-spin { to { transform: rotate(360deg); } }
</style>
