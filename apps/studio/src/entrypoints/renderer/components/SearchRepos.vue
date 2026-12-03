<script setup lang="ts">
// Escolher onde pesquisar (fase 8 da #233): os repositórios do CATÁLOGO do app (nunca um caminho digitado), com os atalhos Todos, Abertos nas abas e Só este,
// os favoritos e os grupos da tela inicial (#307). É só o formulário: quem pesquisa é a janela, e a seleção vive nas preferências dela.
import { computed, onMounted, ref } from 'vue';
import { GnBadge, GnButton } from '@git-nexus/ui-kit';
import type { RepositoryMeta } from '@git-nexus/git-core/pure';
import { errMsg } from '../api';
import { t } from '../i18n';
import { useRepositoriesStore } from '../stores/repositories';
import { MAX_SELECTED, isWslPath, matchRepos, pickAll, pickOpen } from '../multi-search-core';

const props = defineProps<{ catalog: RepositoryMeta[]; modelValue: string[]; activeId: string; openIds: string[] }>();
const emit = defineEmits<{ (e: 'update:modelValue', v: string[]): void }>();

const store = useRepositoriesStore();

const query = ref('');
const groupName = ref('');
const error = ref('');
const saving = ref(false);
onMounted(() => void store.loadGroups().catch((e) => (error.value = errMsg(e))));
const shown = computed(() => matchRepos(props.catalog, query.value));
const picked = computed(() => new Set(props.modelValue));
const same = (a: readonly string[], b: readonly string[]): boolean => a.length === b.length && a.every((x) => b.includes(x));
/** A escolha atual aparece na cor de destaque. */
const toneOf = (on: boolean): 'accent' | undefined => (on ? 'accent' : undefined);

function toggle(id: string, on: boolean): void {
  const next = new Set(props.modelValue);
  if (on) next.add(id);
  else next.delete(id);
  emit('update:modelValue', props.catalog.map((r) => r.id).filter((i) => next.has(i)));
}
const all = (): void => emit('update:modelValue', pickAll(props.catalog));
const open = (): void => emit('update:modelValue', pickOpen(props.catalog, props.openIds));
const onlyThis = (): void => emit('update:modelValue', [props.activeId]);
/** Favoritos e grupos, só com quem está no catálogo. */
const inCatalog = (ids: readonly string[]): string[] => props.catalog.map((r) => r.id).filter((i) => ids.includes(i)).slice(0, MAX_SELECTED);
const picks = computed(() => [
  ...(store.groups.favorites.length ? [{ key: 'fav', name: t('home.sec.favorites'), ids: inCatalog(store.groups.favorites) }] : []),
  ...store.groups.groups.map((g) => ({ key: g.id, name: g.name, ids: inCatalog(g.repoIds) })),
]);
const trimmed = computed(() => groupName.value.trim().replace(/\s+/g, ' '));
/** Já existe um grupo com o nome digitado: salvar troca o conteúdo dele. */
const existing = computed(() => store.groups.groups.find((g) => g.name.toLocaleLowerCase() === trimmed.value.toLocaleLowerCase()));
async function saveGroup(): Promise<void> {
  if (!trimmed.value || !props.modelValue.length || saving.value) return;
  saving.value = true;
  error.value = '';
  try {
    const repoIds = [...props.modelValue];
    await store.changeGroups(existing.value ? { type: 'replace', id: existing.value.id, repoIds } : { type: 'create', name: trimmed.value, repoIds });
    groupName.value = '';
  } catch (e) {
    error.value = errMsg(e);
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <div id="sw-repos" class="sr" role="group" :aria-label="t('sw.mr.label')" data-testid="sw-repos">
    <div class="sr__row">
      <label class="sr__f sr__f--grow">
        <span>{{ t('sw.mr.filter') }}</span>
        <input v-model="query" class="sr__in" :placeholder="t('sw.mr.filterPh')" :aria-label="t('sw.mr.filter')" spellcheck="false" autocomplete="off" data-testid="sr-filter" />
      </label>
      <GnButton size="sm" :tone="toneOf(same(modelValue, catalog.map((r) => r.id)))" :aria-pressed="same(modelValue, catalog.map((r) => r.id))" data-testid="sr-all" @click="all">{{ t('sw.mr.all') }}</GnButton>
      <GnButton size="sm" :tone="toneOf(same(modelValue, pickOpen(catalog, openIds)))" :aria-pressed="same(modelValue, pickOpen(catalog, openIds))" data-testid="sr-open" @click="open">{{ t('sw.mr.open') }}</GnButton>
      <GnButton size="sm" :tone="toneOf(same(modelValue, [activeId]))" :aria-pressed="same(modelValue, [activeId])" data-testid="sr-this" @click="onlyThis">{{ t('sw.mr.onlyThis') }}</GnButton>
      <span class="sr__n" role="status" aria-live="polite" data-testid="sr-count">{{ t('sw.mr.selected', { n: modelValue.length, total: catalog.length }) }}</span>
    </div>
    <div class="sr__row" data-testid="sr-groups">
      <span id="sr-groups-lbl" class="sr__lbl">{{ t('home.view.groups') }}</span>
      <div v-if="picks.length" class="sr__groups" role="group" aria-labelledby="sr-groups-lbl">
        <GnButton v-for="g in picks" :key="g.key" size="sm" :disabled="!g.ids.length" :tone="toneOf(g.ids.length > 0 && same(modelValue, g.ids))" :aria-pressed="g.ids.length > 0 && same(modelValue, g.ids)" :data-group="g.name" data-testid="sr-group" @click="emit('update:modelValue', g.ids)">{{ g.name }} · {{ g.ids.length }}</GnButton>
      </div>
      <span v-else class="sr__muted" data-testid="sr-groups-none">{{ t('groups.none') }}</span>
      <label class="sr__f">
        <input v-model="groupName" class="sr__in sr__in--name" :placeholder="t('sw.mr.groupPh')" :aria-label="t('groups.name')" spellcheck="false" autocomplete="off" maxlength="60" data-testid="sr-group-name" @input="error = ''" @keydown.enter.prevent="saveGroup" />
      </label>
      <GnButton size="sm" :disabled="!trimmed || !modelValue.length || saving" data-testid="sr-group-save" @click="saveGroup">{{ t(existing ? 'sw.mr.groupUpdate' : 'sw.mr.groupSave') }}</GnButton>
    </div>
    <p v-if="error" class="sr__err" role="alert" data-testid="sr-group-error">{{ error }}</p>
    <ul class="sr__list" data-testid="sr-list">
      <li v-for="r in shown" :key="r.id" class="sr__item" data-testid="sr-item">
        <label>
          <input type="checkbox" :checked="picked.has(r.id)" :data-testid="'sr-chk-' + r.name" @change="toggle(r.id, ($event.target as HTMLInputElement).checked)" />
          <strong>{{ r.name }}</strong>
          <GnBadge v-if="isWslPath(r.path)" tone="neutral">{{ t('sw.mr.wsl') }}</GnBadge>
          <GnBadge v-if="r.id === activeId" tone="accent">{{ t('sw.mr.active') }}</GnBadge>
          <span class="sr__path">{{ r.path }}</span>
        </label>
      </li>
    </ul>
    <p v-if="!catalog.length" class="sr__muted" data-testid="sr-empty">{{ t('sw.mr.empty') }}</p>
    <p v-else-if="!shown.length" class="sr__muted" data-testid="sr-nomatch">{{ t('sw.mr.noMatch') }}</p>
  </div>
</template>

<style scoped lang="scss">
.sr { display: flex; flex-direction: column; gap: 8px; padding: 8px 14px 10px; background: var(--gn-surface-2); border-top: 1px solid var(--gn-border); border-bottom: 1px solid var(--gn-border); font-family: var(--gn-font-ui); }
.sr__row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; }
.sr__f { display: flex; align-items: center; gap: 8px; font-size: 12px; color: var(--gn-muted); &--grow { flex: 1 1 240px; min-width: 0; } }
.sr__in { flex: 1; min-width: 0; font-family: var(--gn-mono); &--name { width: 150px; flex: none; } }
.sr__lbl { font-size: 12px; color: var(--gn-muted); }
.sr__n { margin-left: auto; font-size: 12px; color: var(--gn-muted); }
.sr__muted { font-size: 12px; color: var(--gn-muted); margin: 0; }
.sr__groups { display: flex; flex-wrap: wrap; gap: 6px; max-height: 92px; overflow: auto; padding: 2px; }
.sr__err { margin: 0; font-size: 12px; color: var(--gn-danger); }
.sr__list { list-style: none; margin: 0; padding: 0; max-height: 168px; overflow: auto; display: grid; grid-template-columns: repeat(auto-fill, minmax(340px, 1fr)); gap: 2px 14px; }
.sr__item label { display: flex; align-items: center; gap: 8px; min-width: 0; padding: 3px 4px; border-radius: var(--gn-radius-sm); cursor: pointer; font-size: 12.5px; &:hover { background: color-mix(in srgb, var(--gn-accent) 10%, transparent); } }
.sr__path { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--gn-muted); font-family: var(--gn-mono); font-size: 11.5px; }
</style>
