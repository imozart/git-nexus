<script setup lang="ts">
// Tela Times (#409): à esquerda, Pessoal e os times importados; à direita, o escolhido: os grupos (com o que falta clonar), a política, as contas
// esperadas (conectada ou não nesta máquina) e as pessoas. Daqui se entra num time (arquivo ou pasta com o arquivo), se troca o time em uso, se
// lê o arquivo de novo, se cria um time a partir dos grupos de Pessoal e se exporta a configuração. Nada aqui mostra ou pede token.
import { computed, nextTick, ref, watch } from 'vue';
import type { TeamInfo } from '@git-nexus/git-core/pure';
import { GnBadge, GnButton, GnField, GnIcon, GnTooltip } from '@git-nexus/ui-kit';
import { api } from '../api';
import { initials } from '../app-frame-core';
import { t } from '../i18n';
import { accountConnected, policyRows, repoOnHost, teamCounts } from '../teams-core';
import { useRepositoriesStore } from '../stores/repositories';
import { useTeamsStore } from '../stores/teams';
import { HOME_TAB, useWorkspaceStore } from '../stores/workspace';

const teams = useTeamsStore();
const repos = useRepositoriesStore();
const ws = useWorkspaceStore();

/** O time escolhido na lista ('' = Pessoal). Começa no time em uso. */
const selected = ref<string>(teams.state.active ?? '');
watch(
  () => teams.state.active,
  (a) => (selected.value = a ?? ''),
);
const team = computed<TeamInfo | null>(() => teams.state.teams.find((x) => x.id === selected.value) ?? null);
const counts = computed(() => (team.value ? teamCounts(team.value) : null));
const rows = computed(() => (team.value ? policyRows(team.value.policy) : []));
const repoName = (id: string | null): string => repos.repos.find((r) => r.id === id)?.name ?? '';

// --- entrar num time --------------------------------------------------------------------------------------------------------------------
const joinPath = ref('');
const joinEl = ref<HTMLInputElement>();
watch(
  () => teams.joinOpen,
  async (on) => {
    if (!on) return;
    await nextTick();
    joinEl.value?.focus();
  },
  { immediate: true },
);
async function pickJoin(): Promise<void> {
  const [dir] = await api.pickDirectories().catch(() => [] as string[]);
  if (dir) joinPath.value = dir;
}
async function join(): Promise<void> {
  if (!joinPath.value.trim()) return;
  if (await teams.join(joinPath.value.trim())) {
    teams.joinOpen = false;
    joinPath.value = '';
  }
}

// --- novo time a partir de Pessoal ------------------------------------------------------------------------------------------------------
const newName = ref('');
const newDir = ref('');
const created = ref<string | null>(null);
async function pickNewDir(): Promise<void> {
  const [dir] = await api.pickDirectories().catch(() => [] as string[]);
  if (dir) newDir.value = dir;
}
async function create(): Promise<void> {
  created.value = await teams.exportTo(null, newDir.value.trim(), newName.value.trim());
}
async function joinCreated(): Promise<void> {
  if (created.value && (await teams.join(created.value))) created.value = null;
}

// --- exportar o time escolhido ----------------------------------------------------------------------------------------------------------
async function exportTeam(): Promise<void> {
  if (!team.value) return;
  const [dir] = await api.pickDirectories().catch(() => [] as string[]);
  if (dir) await teams.exportTo(team.value.id, dir);
}

/** Clona um repositório do time que não está nesta máquina: abre o diálogo de clonar da tela inicial já com o endereço. */
function clone(url: string): void {
  ws.activeId = HOME_TAB;
  repos.cloneUrl = url;
  repos.createDialog = 'clone';
}
function openRepo(id: string): void {
  const r = repos.repos.find((x) => x.id === id);
  if (r) ws.open('repo', r);
}
/** Conecta a conta de um servidor pelo painel de PRs/MRs de um repositório do time nele. */
function connect(host: string): void {
  const id = team.value ? repoOnHost(team.value, host) : null;
  const r = repos.repos.find((x) => x.id === id);
  if (r) ws.openTools(r, 'hosting');
}
/** Mostra o arquivo do time no gerenciador de arquivos (o de dentro da pasta, quando o time veio de uma pasta). */
const showIn = (x: TeamInfo): Promise<void> => api.showItemInFolder(x.source.path, x.source.kind === 'folder' ? '.gitnexus-time.json' : '').catch(() => undefined);
const when = (iso: string): string => new Date(iso).toLocaleString();
</script>

<template>
  <div class="tv" data-testid="teams-view">
    <header class="tv__head">
      <div>
        <h1>{{ t('teams.title') }}</h1>
        <p class="tv__sub">{{ t('teams.subtitle') }}</p>
      </div>
      <div class="tv__actions">
        <GnButton :disabled="teams.busy || !teams.state.teams.length" data-testid="teams-refresh" @click="teams.refresh()"><GnIcon name="refresh" /> {{ t('teams.refresh') }}<GnTooltip :text="t('teams.refreshTip')" /></GnButton>
        <GnButton variant="primary" :aria-expanded="teams.joinOpen" aria-controls="tv-join" data-testid="teams-join-open" @click="teams.joinOpen = !teams.joinOpen"><GnIcon name="plus" /> {{ t('teams.join') }}</GnButton>
      </div>
    </header>

    <p v-if="teams.message" class="tv__msg" :class="`tv__msg--${teams.message.kind}`" :role="teams.message.kind === 'error' ? 'alert' : 'status'" data-testid="teams-message">
      <GnIcon :name="teams.message.kind === 'error' ? 'alert' : 'success'" /> <span class="tv__msgtext">{{ teams.message.text }}</span>
    </p>

    <form v-if="teams.joinOpen" id="tv-join" class="tv__card tv__join" data-testid="teams-join" @submit.prevent="join">
      <h2>{{ t('teams.joinTitle') }}</h2>
      <p class="tv__muted">{{ t('teams.joinHelp') }}</p>
      <GnField v-slot="f" :label="t('teams.joinPath')" :hint="t('teams.joinHint')">
        <div class="tv__row">
          <input ref="joinEl" v-bind="f.attrs" v-model="joinPath" class="tv__input" spellcheck="false" :placeholder="t('teams.joinPlaceholder')" data-testid="teams-join-path" />
          <GnButton type="button" @click="pickJoin">{{ t('teams.pickFolder') }}</GnButton>
        </div>
      </GnField>
      <div class="tv__row tv__row--end">
        <GnButton type="button" variant="ghost" @click="teams.joinOpen = false">{{ t('teams.cancel') }}</GnButton>
        <GnButton type="submit" variant="primary" :disabled="teams.busy || !joinPath.trim()" data-testid="teams-join-go">{{ t('teams.joinGo') }}</GnButton>
      </div>
    </form>

    <div class="tv__body">
      <nav class="tv__card tv__list" :aria-label="t('teams.listLabel')">
        <h2 class="tv__label">{{ t('teams.list') }} <span class="tv__count">{{ teams.state.teams.length + 1 }}</span></h2>
        <ul>
          <li>
            <GnButton variant="ghost" class="tv__item" :class="{ 'tv__item--on': selected === '' }" :aria-current="selected === '' ? 'true' : undefined" data-testid="teams-item" data-team="" @click="selected = ''">
              <span class="tv__mark tv__mark--personal" aria-hidden="true"><GnIcon name="person" /></span>
              <span class="tv__itemtext">
                <strong>{{ t('team.personal') }}</strong>
                <small>{{ t('teams.personalLine', { n: repos.repos.length }) }}</small>
              </span>
              <GnBadge v-if="!teams.state.active" tone="accent">{{ t('teams.inUse') }}</GnBadge>
            </GnButton>
          </li>
          <li v-for="x in teams.state.teams" :key="x.id">
            <GnButton variant="ghost" class="tv__item" :class="{ 'tv__item--on': selected === x.id }" :aria-current="selected === x.id ? 'true' : undefined" data-testid="teams-item" :data-team="x.id" @click="selected = x.id">
              <span class="tv__mark" aria-hidden="true">{{ initials(x.name) }}</span>
              <span class="tv__itemtext">
                <strong>{{ x.name }}</strong>
                <small>{{ t('teams.line', { n: teamCounts(x).total, people: x.people.length }) }}</small>
              </span>
              <GnBadge v-if="teams.state.active === x.id" tone="accent">{{ t('teams.inUse') }}</GnBadge>
              <GnIcon v-if="x.stale" name="alert" class="tv__stale" />
            </GnButton>
          </li>
        </ul>
      </nav>

      <!-- Pessoal: o que é e como criar um time a partir dos seus grupos -->
      <section v-if="!team" class="tv__detail" :aria-label="t('team.personal')" data-testid="teams-personal">
        <div class="tv__card tv__hero">
          <span class="tv__mark tv__mark--lg tv__mark--personal" aria-hidden="true"><GnIcon name="person" /></span>
          <div class="tv__herotext">
            <h2>{{ t('team.personal') }}</h2>
            <p class="tv__muted">{{ t('teams.personalHelp') }}</p>
          </div>
          <GnButton v-if="teams.state.active" data-testid="teams-use" @click="teams.use(null)">{{ t('teams.usePersonal') }}</GnButton>
          <GnBadge v-else tone="accent">{{ t('teams.inUse') }}</GnBadge>
        </div>
        <form class="tv__card" data-testid="teams-new" @submit.prevent="create">
          <h2><GnIcon name="users" /> {{ t('teams.newTitle') }}</h2>
          <p class="tv__muted">{{ t('teams.newHelp', { n: repos.groups.groups.length }) }}</p>
          <GnField v-slot="f" :label="t('teams.newName')">
            <input v-bind="f.attrs" v-model="newName" class="tv__input" maxlength="60" data-testid="teams-new-name" />
          </GnField>
          <GnField v-slot="f" :label="t('teams.newDir')" :hint="t('teams.newDirHint')">
            <div class="tv__row">
              <input v-bind="f.attrs" v-model="newDir" class="tv__input" spellcheck="false" data-testid="teams-new-dir" />
              <GnButton type="button" @click="pickNewDir">{{ t('teams.pickFolder') }}</GnButton>
            </div>
          </GnField>
          <div class="tv__row tv__row--end">
            <GnButton type="submit" variant="primary" :disabled="teams.busy || !newName.trim() || !newDir.trim() || !!teams.state.active" data-testid="teams-new-go">{{ t('teams.newGo') }}</GnButton>
          </div>
          <p v-if="teams.state.active" class="tv__muted">{{ t('teams.newOnlyPersonal') }}</p>
          <p v-if="created" class="tv__done" role="status" data-testid="teams-new-done">
            {{ t('teams.newDone', { path: created }) }}
            <GnButton size="sm" variant="primary" @click="joinCreated">{{ t('teams.newJoin') }}</GnButton>
          </p>
        </form>
      </section>

      <!-- um time: cabeçalho, grupos, política, contas e pessoas -->
      <section v-else class="tv__detail" :aria-label="team.name" data-testid="teams-detail">
        <div class="tv__card tv__hero">
          <span class="tv__mark tv__mark--lg" aria-hidden="true">{{ initials(team.name) }}</span>
          <div class="tv__herotext">
            <h2 data-testid="teams-name">{{ team.name }}</h2>
            <p class="tv__muted">
              {{ t('teams.summary', { groups: team.groups.length, n: counts!.total, here: counts!.here }) }} ·
              <span class="tv__path">{{ team.source.path }}<GnTooltip :text="t('teams.sourceTip', { when: when(team.updatedAt) })" /></span>
            </p>
            <p v-if="team.description" class="tv__desc">{{ team.description }}</p>
          </div>
          <div class="tv__heroactions">
            <GnButton v-if="teams.state.active !== team.id" variant="primary" data-testid="teams-use" @click="teams.use(team.id)">{{ t('teams.use') }}</GnButton>
            <GnBadge v-else tone="accent">{{ t('teams.inUse') }}</GnBadge>
            <GnButton variant="ghost" data-testid="teams-export" @click="exportTeam"><GnIcon name="export" /> {{ t('teams.export') }}<GnTooltip :text="t('teams.exportTip')" /></GnButton>
            <GnButton variant="ghost" @click="showIn(team)"><GnIcon name="folder" /> {{ t('teams.showFile') }}</GnButton>
            <GnButton variant="ghost" tone="danger" data-testid="teams-leave" @click="teams.leave(team.id)">{{ t('teams.leave') }}<GnTooltip :text="t('teams.leaveTip')" /></GnButton>
          </div>
        </div>

        <p v-if="team.stale" class="tv__msg tv__msg--error" role="alert" data-testid="teams-stale"><GnIcon name="alert" /> <span class="tv__msgtext">{{ t('teams.stale', { why: team.stale }) }}</span></p>
        <details v-if="team.problems.length" class="tv__card tv__problems" data-testid="teams-problems">
          <summary><GnIcon name="alert" /> {{ t('teams.problems', { n: team.problems.length }) }}</summary>
          <ul>
            <li v-for="p in team.problems" :key="p">{{ p }}</li>
          </ul>
        </details>

        <div class="tv__grid">
          <section class="tv__card" :aria-labelledby="`tv-pol-${team.id}`" data-testid="teams-policy">
            <h3 :id="`tv-pol-${team.id}`"><GnIcon name="shield" /> {{ t('teams.policy') }}</h3>
            <p class="tv__muted">{{ t('teams.policyHelp') }}</p>
            <ul class="tv__rows">
              <li v-for="r in rows" :key="r.id" class="tv__rule" :data-rule="r.id" :data-on="r.on">
                <GnIcon :name="r.on ? 'success' : 'circle'" :class="r.on ? 'tv__on' : 'tv__off'" />
                <span>
                  <strong>{{ t(r.title) }}</strong> <span class="tv__sr">{{ r.on ? t('teams.ruleOn') : t('teams.ruleOff') }}</span>
                  <small>{{ t(r.detail, r.vars) }}</small>
                </span>
              </li>
            </ul>
          </section>

          <div class="tv__col">
            <section class="tv__card" :aria-labelledby="`tv-acc-${team.id}`" data-testid="teams-accounts">
              <h3 :id="`tv-acc-${team.id}`"><GnIcon name="cloud" /> {{ t('teams.accounts') }}</h3>
              <p v-if="!team.accounts.length" class="tv__muted">{{ t('teams.accountsNone') }}</p>
              <ul class="tv__rows">
                <li v-for="a in team.accounts" :key="a.host" class="tv__account" :data-host="a.host">
                  <GnIcon name="cloud" />
                  <span class="tv__host">{{ a.host }}<template v-if="a.org">/{{ a.org }}</template></span>
                  <GnBadge v-if="accountConnected(a.host, teams.hosts)" tone="success" data-testid="teams-account-on">{{ t('teams.connected') }}</GnBadge>
                  <template v-else>
                    <GnBadge tone="warn">{{ t('teams.notConnected') }}</GnBadge>
                    <GnButton size="sm" :disabled="!repoOnHost(team, a.host)" @click="connect(a.host)">{{ t('teams.connect') }}<GnTooltip :text="repoOnHost(team, a.host) ? t('teams.connectTip') : t('teams.connectNoRepo')" /></GnButton>
                  </template>
                </li>
              </ul>
              <p class="tv__muted tv__note">{{ t('teams.accountsNote') }}</p>
            </section>

            <section class="tv__card" :aria-labelledby="`tv-ppl-${team.id}`" data-testid="teams-people">
              <h3 :id="`tv-ppl-${team.id}`"><GnIcon name="users" /> {{ t('teams.people') }}</h3>
              <p v-if="!team.people.length" class="tv__muted">{{ t('teams.peopleNone') }}</p>
              <ul class="tv__people">
                <li v-for="p in team.people" :key="p.name">
                  <span class="tv__avatar" aria-hidden="true">{{ initials(p.name) }}</span> {{ p.name }}<span v-if="p.role" class="tv__muted"> · {{ p.role }}</span>
                </li>
              </ul>
            </section>
          </div>
        </div>

        <section class="tv__card" :aria-labelledby="`tv-grp-${team.id}`" data-testid="teams-groups">
          <h3 :id="`tv-grp-${team.id}`"><GnIcon name="repos" /> {{ t('teams.groups') }}</h3>
          <p v-if="!team.groups.length" class="tv__muted">{{ t('teams.groupsNone') }}</p>
          <div v-for="g in team.groups" :key="g.name" class="tv__group">
            <h4>{{ g.name }} <span class="tv__count">{{ g.repos.length }}</span></h4>
            <ul class="tv__rows">
              <li v-for="r in g.repos" :key="r.key" class="tv__repo" :data-repo="r.name">
                <GnIcon name="git-branch" />
                <span class="tv__reponame">
                  <strong>{{ r.name }}</strong>
                  <small class="tv__muted">{{ r.url }}</small>
                </span>
                <template v-if="r.repoId">
                  <GnBadge tone="success">{{ t('teams.here') }}</GnBadge>
                  <GnButton size="sm" :aria-label="t('teams.openRepo', { name: repoName(r.repoId) || r.name })" @click="openRepo(r.repoId)">{{ t('teams.open') }}</GnButton>
                </template>
                <template v-else>
                  <GnBadge>{{ t('teams.missing') }}</GnBadge>
                  <GnButton size="sm" :aria-label="t('teams.cloneRepo', { name: r.name })" data-testid="teams-clone" @click="clone(r.url)">{{ t('teams.clone') }}</GnButton>
                </template>
              </li>
            </ul>
          </div>
        </section>
      </section>
    </div>
  </div>
</template>

<style scoped lang="scss">
.tv {
  height: 100%;
  overflow: auto;
  padding: var(--gn-space-5) var(--gn-space-5) var(--gn-space-5);

  h1 { margin: 0; font-size: var(--gn-fs-title); }
  h2 { margin: 0; font-size: var(--gn-fs-section); }
  h3 { display: flex; align-items: center; gap: var(--gn-space-2); margin: 0 0 var(--gn-space-2); font-size: var(--gn-fs-group); }
  h4 { margin: var(--gn-space-3) 0 var(--gn-space-1); font-size: var(--gn-fs-body); }
  ul { list-style: none; margin: 0; padding: 0; }

  &__head { display: flex; align-items: flex-start; justify-content: space-between; gap: var(--gn-space-4); margin-bottom: var(--gn-space-4); }
  &__sub, &__muted { margin: var(--gn-space-1) 0 0; color: var(--gn-text-2); }
  &__sub { max-width: 80ch; }
  &__muted { color: var(--gn-muted); font-size: var(--gn-fs-detail); }
  &__actions, &__heroactions { display: flex; flex-wrap: wrap; align-items: center; gap: var(--gn-space-2); }
  &__actions { flex: none; flex-wrap: nowrap; }
  &__msg { display: flex; align-items: flex-start; gap: var(--gn-space-2); margin: 0 0 var(--gn-space-3); padding: var(--gn-space-2) var(--gn-space-3); border-radius: var(--gn-radius); background: color-mix(in srgb, var(--gn-success) 12%, transparent); color: var(--gn-text); }
  &__msg--error { background: color-mix(in srgb, var(--gn-danger) 12%, transparent); }
  &__msgtext { white-space: pre-line; }
  &__card { padding: var(--gn-space-4); background: var(--gn-surface); border: 1px solid var(--gn-border); border-radius: var(--gn-radius-lg); }
  &__join { display: flex; flex-direction: column; gap: var(--gn-space-3); margin-bottom: var(--gn-space-4); max-width: 760px; }
  &__row { display: flex; gap: var(--gn-space-2); align-items: center; }
  &__row--end { justify-content: flex-end; }
  &__input { flex: 1; min-width: 0; }

  &__body { display: grid; grid-template-columns: minmax(220px, 280px) minmax(0, 1fr); gap: var(--gn-space-4); align-items: start; }
  &__list { padding: var(--gn-space-3); }
  &__label { display: flex; align-items: center; justify-content: space-between; margin: 0 var(--gn-space-1) var(--gn-space-2); font-size: var(--gn-fs-label); color: var(--gn-text-2); text-transform: uppercase; letter-spacing: 0.04em; }
  &__count { padding: 0 6px; border-radius: var(--gn-radius-sm); background: var(--gn-surface-2); color: var(--gn-text-2); font-size: var(--gn-fs-detail); font-weight: var(--gn-fw-body); }
  &__item.gn-btn {
    justify-content: flex-start;
    gap: var(--gn-space-3);
    width: 100%;
    min-height: 48px;
    padding: var(--gn-space-2);
    color: var(--gn-text);
    font-weight: var(--gn-fw-body);
    text-align: left;
  }
  &__item--on.gn-btn { background: color-mix(in srgb, var(--gn-accent) 14%, transparent); }
  &__itemtext { display: flex; flex: 1; min-width: 0; flex-direction: column; small { color: var(--gn-muted); font-size: var(--gn-fs-detail); } strong { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } }
  &__stale { color: var(--gn-t-amber); }
  &__mark {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 28px;
    height: 28px;
    flex: none;
    border-radius: var(--gn-radius);
    background: color-mix(in srgb, var(--gn-teal) 22%, transparent);
    color: var(--gn-t-teal);
    font-weight: var(--gn-fw-section);
    font-size: var(--gn-fs-detail);
  }
  &__mark--personal { background: color-mix(in srgb, var(--gn-accent) 18%, transparent); color: var(--gn-t-accent); }
  &__mark--lg { width: 40px; height: 40px; font-size: var(--gn-fs-section); --gn-icon-size: 20px; }

  &__detail { display: flex; flex-direction: column; gap: var(--gn-space-4); min-width: 0; }
  &__hero { display: flex; align-items: flex-start; gap: var(--gn-space-3); flex-wrap: wrap; }
  &__herotext { flex: 1; min-width: 240px; }
  &__path { font-family: var(--gn-mono); word-break: break-all; }
  &__desc { margin: var(--gn-space-2) 0 0; }
  &__problems summary { display: flex; align-items: center; gap: var(--gn-space-2); cursor: pointer; color: var(--gn-t-amber); }
  &__problems ul { margin-top: var(--gn-space-2); padding-left: var(--gn-space-4); list-style: disc; font-size: var(--gn-fs-detail); }

  &__grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: var(--gn-space-4); align-items: start; }
  &__col { display: flex; flex-direction: column; gap: var(--gn-space-4); }
  &__rows > li { display: flex; align-items: center; gap: var(--gn-space-2); padding: var(--gn-space-2) 0; border-top: 1px solid var(--gn-divider); }
  &__rows > li:first-child { border-top: 0; }
  &__rule { align-items: flex-start !important; span { display: flex; flex-direction: column; } small { color: var(--gn-muted); font-size: var(--gn-fs-detail); } }
  &__on { color: var(--gn-t-green); margin-top: 2px; }
  &__off { color: var(--gn-muted); margin-top: 2px; }
  &__sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
  &__host { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-family: var(--gn-mono); }
  &__note { margin-top: var(--gn-space-2); }
  &__people { display: flex; flex-wrap: wrap; gap: var(--gn-space-2) var(--gn-space-4); li { display: inline-flex; align-items: center; gap: var(--gn-space-2); } }
  &__avatar { display: inline-flex; align-items: center; justify-content: center; width: 24px; height: 24px; border-radius: 50%; background: var(--gn-accent-solid); color: var(--gn-on-accent); font-size: 10px; font-weight: var(--gn-fw-section); }
  &__reponame { display: flex; flex: 1; min-width: 0; flex-direction: column; small { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } }
  &__done { display: flex; align-items: center; gap: var(--gn-space-2); flex-wrap: wrap; margin: var(--gn-space-2) 0 0; }
}
form.tv__card:not(.tv__join) { display: flex; flex-direction: column; gap: var(--gn-space-3); }
</style>
