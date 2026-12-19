<script setup lang="ts">
// Lateral da tela inicial (#410): Todos, Favoritos, Abertos recentemente, os grupos (do time em uso ou os seus) e a saúde dos repositórios, cada um
// com a contagem. Escolher um item troca a visão da lista (store.view) e, num grupo, mostra só ele (store.groupFocus). Embaixo, com um time em uso,
// a política dele. Navegação: cada item é um botão; o escolhido leva aria-current.
import { computed } from 'vue';
import { GnButton, GnIcon, GnIconButton, type GnIconName } from '@git-nexus/ui-kit';
import { RECENT_MAX, type HomeView } from '../home-core';
import { t } from '../i18n';
import { useRepositoriesStore } from '../stores/repositories';
import { useTeamsStore } from '../stores/teams';
import { useWorkspaceStore } from '../stores/workspace';

const emit = defineEmits<{ newGroup: [] }>();
const store = useRepositoriesStore();
const teams = useTeamsStore();
const ws = useWorkspaceStore();

const ids = computed(() => new Set(store.scoped.map((r) => r.id)));
const inScope = (list: readonly string[]): number => list.filter((id) => ids.value.has(id)).length;
const top = computed<{ view: HomeView; icon: GnIconName; label: string; n: number | string }[]>(() => [
  { view: 'all', icon: 'repos', label: t('home.side.all'), n: store.scoped.length },
  { view: 'favorites', icon: 'star', label: t('home.side.favorites'), n: inScope(store.groups.favorites) },
  { view: 'recent', icon: 'history', label: t('home.side.recent'), n: Math.min(RECENT_MAX, store.scoped.filter((r) => r.lastOpenedAt > 0).length) },
]);
const optimize = computed(() => store.scoped.filter((r) => store.health[r.id]?.reasons.length).length);

const isOn = (view: HomeView, group: string | null = null): boolean => store.view === view && (view !== 'groups' || store.groupFocus === group);
function pick(view: HomeView, group: string | null = null): void {
  store.view = view;
  store.groupFocus = group;
}
</script>

<template>
  <nav class="hs" :aria-label="t('home.side.label')" data-testid="home-side">
    <ul class="hs__list">
      <li v-for="x in top" :key="x.view">
        <GnButton variant="ghost" class="hs__item" :class="{ 'hs__item--on': isOn(x.view) }" :aria-current="isOn(x.view) ? 'page' : undefined" :data-view="x.view" @click="pick(x.view)">
          <GnIcon :name="x.icon" /><span class="hs__text">{{ x.label }}</span><span class="hs__n">{{ x.n }}</span>
        </GnButton>
      </li>
    </ul>

    <div class="hs__head">
      <h2 class="hs__label" id="hs-groups">{{ teams.active ? t('home.side.teamGroups') : t('home.side.myGroups') }}</h2>
      <GnIconButton v-if="!teams.active" icon="plus" size="sm" :label="t('groups.newBtn')" data-testid="home-side-new-group" @click="emit('newGroup')" />
    </div>
    <ul class="hs__list" aria-labelledby="hs-groups">
      <li>
        <GnButton variant="ghost" class="hs__item" :class="{ 'hs__item--on': isOn('groups') }" :aria-current="isOn('groups') ? 'page' : undefined" data-view="groups" @click="pick('groups')">
          <GnIcon name="folder" /><span class="hs__text">{{ t('home.side.allGroups') }}</span><span class="hs__n">{{ store.groups.groups.length }}</span>
        </GnButton>
      </li>
      <li v-for="g in store.groups.groups" :key="g.id">
        <GnButton variant="ghost" class="hs__item" :class="{ 'hs__item--on': isOn('groups', g.id) }" :aria-current="isOn('groups', g.id) ? 'page' : undefined" data-view="group" :data-side-group="g.name" @click="pick('groups', g.id)">
          <GnIcon name="folder" /><span class="hs__text">{{ g.name }}</span><span class="hs__n">{{ inScope(g.repoIds) }}</span>
        </GnButton>
      </li>
      <li v-if="!store.groups.groups.length" class="hs__none">{{ t('home.side.noGroups') }}</li>
    </ul>

    <ul class="hs__list hs__list--sep">
      <li>
        <GnButton variant="ghost" class="hs__item" :class="{ 'hs__item--on': isOn('health') }" :aria-current="isOn('health') ? 'page' : undefined" data-view="health" @click="pick('health')">
          <GnIcon name="heartbeat" /><span class="hs__text">{{ t('home.side.health') }}</span>
          <span v-if="optimize" class="hs__n hs__n--warn" :aria-label="t('home.side.healthN', { n: optimize })">{{ optimize }}</span>
        </GnButton>
      </li>
    </ul>

    <span class="hs__grow" />
    <section v-if="teams.active" class="hs__policy" :aria-label="t('home.side.policy')" data-testid="home-side-policy">
      <strong><GnIcon name="shield" /> {{ t('home.side.policy') }}</strong>
      <p>{{ t('home.side.policyText', { name: teams.active.name }) }}</p>
      <GnButton size="sm" variant="ghost" @click="ws.openTeams()">{{ t('home.teamOpen') }}</GnButton>
    </section>
  </nav>
</template>

<style scoped lang="scss">
.hs {
  display: flex;
  flex-direction: column;
  gap: var(--gn-space-1);
  width: 236px;
  flex: none;
  padding: var(--gn-space-3) var(--gn-space-2);
  border-right: 1px solid var(--gn-divider);
  background: var(--gn-chrome);
  overflow-y: auto;

  &__list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 2px; }
  &__list--sep { margin-top: var(--gn-space-3); }
  &__item.gn-btn { width: 100%; justify-content: flex-start; gap: var(--gn-space-2); padding: 0 var(--gn-space-2); color: var(--gn-text-2); font-weight: var(--gn-fw-body); }
  &__item--on.gn-btn { background: color-mix(in srgb, var(--gn-accent) 14%, transparent); color: var(--gn-text); }
  &__text { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; text-align: left; }
  &__n { color: var(--gn-muted); font-size: var(--gn-fs-detail); font-variant-numeric: tabular-nums; }
  &__item--on &__n { color: var(--gn-text-2); } // no fundo azul tingido o --gn-muted fica abaixo de 4,5:1 no tema claro
  &__n--warn { color: var(--gn-t-amber); }
  &__head { display: flex; align-items: center; justify-content: space-between; margin: var(--gn-space-3) var(--gn-space-2) var(--gn-space-1); }
  &__label { margin: 0; font-size: var(--gn-fs-label); color: var(--gn-muted); text-transform: uppercase; letter-spacing: 0.05em; font-weight: var(--gn-fw-label); }
  &__none { padding: var(--gn-space-1) var(--gn-space-2); font-size: var(--gn-fs-detail); color: var(--gn-muted); }
  &__grow { flex: 1; }
  &__policy {
    margin-top: var(--gn-space-3);
    padding: var(--gn-space-3);
    border: 1px solid var(--gn-border);
    border-radius: var(--gn-radius);
    background: var(--gn-surface);
    strong { display: flex; align-items: center; gap: var(--gn-space-1); font-size: var(--gn-fs-detail); color: var(--gn-t-teal); }
    p { margin: var(--gn-space-1) 0; font-size: var(--gn-fs-detail); color: var(--gn-text-2); }
  }
}
</style>
