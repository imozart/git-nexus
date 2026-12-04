<script setup lang="ts">
// Grupos do catálogo (#307). Dois usos: "Grupos de <repositório>", ou de vários (marcar em quais grupos ficam, e criar um) e "Novo grupo" / "Renomear grupo" (só o nome).
import { computed, onMounted, ref } from 'vue';
import { GnButton, GnDialog } from '@git-nexus/ui-kit';
import { MAX_GROUP_NAME, type RepoGroup, type RepoGroupAction, type RepositoryMeta } from '@git-nexus/git-core/pure';
import { errMsg } from '../api';
import { t } from '../i18n';
import { useRepositoriesStore } from '../stores/repositories';

/** `fresh`: o grupo acabou de ser criado arrastando; o nome provisório já vem selecionado, e fechar o mantém. */
const props = defineProps<{ repos?: RepositoryMeta[]; group?: RepoGroup; fresh?: boolean }>();
const emit = defineEmits<{ (e: 'close'): void }>();

const store = useRepositoriesStore();
const name = ref(props.group?.name ?? '');
const busy = ref(false);
const error = ref('');
const ids = computed(() => (props.repos ?? []).map((r) => r.id));
const heading = computed(() => {
  if (!props.repos) return props.fresh ? t('groups.nameNew') : props.group ? t('groups.rename') : t('groups.new');
  return props.repos.length === 1 ? t('groups.of', { name: props.repos[0]!.name }) : t('groups.ofMany', { n: props.repos.length });
});
/** Todos os repositórios, alguns ou nenhum estão neste grupo. */
const inGroup = (g: RepoGroup): 'all' | 'some' | 'none' => {
  const n = ids.value.filter((i) => g.repoIds.includes(i)).length;
  return n === 0 ? 'none' : n === ids.value.length ? 'all' : 'some';
};

const nameInput = ref<HTMLInputElement | null>(null);
// o diálogo já pôs o foco no campo: é só digitar o nome
onMounted(() => {
  if (props.fresh) nameInput.value?.select();
});

async function run(action: RepoGroupAction): Promise<boolean> {
  busy.value = true;
  error.value = '';
  try {
    await store.changeGroups(action);
    return true;
  } catch (e) {
    error.value = errMsg(e);
    return false;
  } finally {
    busy.value = false;
  }
}

async function submit(): Promise<void> {
  if (busy.value || !name.value.trim()) return;
  const ok = await run(props.group ? { type: 'rename', id: props.group.id, name: name.value } : { type: 'create', name: name.value, repoIds: ids.value });
  if (!ok) return;
  if (props.repos) name.value = '';
  else emit('close');
}
</script>

<template>
  <GnDialog width="min(440px, 92vw)" :label="heading" :initial-focus="repos && store.groups.groups.length ? 'input[type=checkbox]' : '[data-name]'" @close="emit('close')">
    <div class="rg" data-testid="groups-dialog">
      <h3>{{ heading }}</h3>
      <template v-if="repos">
        <ul v-if="store.groups.groups.length" class="rg__list" :aria-label="heading">
          <li v-for="g in store.groups.groups" :key="g.id">
            <label class="rg__chk"><input type="checkbox" :checked="inGroup(g) === 'all'" :indeterminate="inGroup(g) === 'some'" :disabled="busy" :data-group="g.name" @change="run({ type: 'assign', id: g.id, repoIds: ids, on: ($event.target as HTMLInputElement).checked })" /> {{ g.name }}</label>
          </li>
        </ul>
        <p v-else class="rg__muted">{{ t('groups.none') }}</p>
      </template>
      <form class="rg__form" @submit.prevent="submit">
        <label class="rg__field">
          <span>{{ repos ? t(repos.length === 1 ? 'groups.newHere' : 'groups.newHereMany') : t('groups.name') }}</span>
          <input ref="nameInput" v-model="name" data-name data-testid="groups-name" :maxlength="MAX_GROUP_NAME" spellcheck="false" autocomplete="off" />
        </label>
        <GnButton v-if="repos" type="submit" :disabled="busy || !name.trim()" data-testid="groups-create">{{ t('groups.create') }}</GnButton>
        <p v-if="error" class="rg__err" role="alert" data-testid="groups-error">{{ error }}</p>
        <div class="rg__btns">
          <GnButton type="button" data-testid="groups-close" @click="emit('close')">{{ repos ? t('home.close') : fresh && group ? t('groups.keep', { name: group.name }) : t('dlg.cancel') }}</GnButton>
          <GnButton v-if="!repos" type="submit" variant="primary" :disabled="busy || !name.trim()" data-testid="groups-create">{{ group ? t(fresh ? 'groups.save' : 'groups.renameGo') : t('groups.create') }}</GnButton>
        </div>
      </form>
    </div>
  </GnDialog>
</template>

<style scoped lang="scss">
.rg {
  padding: 18px 20px;
  h3 { margin: 0 0 12px; font-size: 15px; overflow-wrap: anywhere; }
  &__list { list-style: none; margin: 0 0 12px; padding: 0; max-height: 240px; overflow: auto; }
  &__chk { display: flex; align-items: center; gap: 8px; padding: var(--gn-gap-row) 0; cursor: pointer; overflow-wrap: anywhere; }
  &__muted { margin: 0 0 12px; color: var(--gn-muted); }
  &__form { display: grid; grid-template-columns: 1fr auto; align-items: end; gap: 8px; }
  &__field { display: grid; gap: 4px; > span { font-size: 12px; color: var(--gn-muted); } input { width: 100%; } }
  &__form:not(:has(> .gn-btn)) &__field { grid-column: 1 / -1; }
  &__err { grid-column: 1 / -1; margin: 0; color: var(--gn-danger); overflow-wrap: anywhere; }
  &__btns { grid-column: 1 / -1; display: flex; justify-content: flex-end; gap: 8px; margin-top: 8px; }
}
</style>
