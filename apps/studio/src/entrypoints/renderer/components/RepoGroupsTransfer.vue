<script setup lang="ts">
// Exportar e importar grupos (#307). Exportar: escolhe a pasta raiz e baixa o arquivo. Importar: lê o arquivo, mostra com o que cada repositório casou
// e deixa corrigir; nada é gravado antes de "Importar".
import { computed, onMounted, ref, shallowRef } from 'vue';
import { GnBadge, GnButton, GnDialog } from '@git-nexus/ui-kit';
import { MAX_GROUPS_FILE, type GroupsExport, type GroupsImportPlan } from '@git-nexus/git-core/pure';
import { api, errMsg } from '../api';
import { t } from '../i18n';
import { useRepositoriesStore } from '../stores/repositories';
import ComboBox from './ComboBox.vue';

const props = defineProps<{ mode: 'export' | 'import' }>();
const emit = defineEmits<{ (e: 'close'): void }>();

const store = useRepositoriesStore();
const root = ref('');
const busy = ref(false);
const error = ref('');
const exporting = props.mode === 'export';
const heading = t(exporting ? 'groups.export.title' : 'groups.import.title');

async function run(fn: () => Promise<void>): Promise<void> {
  if (busy.value) return;
  busy.value = true;
  error.value = '';
  try {
    await fn();
  } catch (e) {
    error.value = errMsg(e);
  } finally {
    busy.value = false;
  }
}
async function pickRoot(): Promise<void> {
  const [dir] = await api.pickDirectories();
  if (!dir) return;
  root.value = dir;
  refresh();
}

// --- exportar ---
const out = shallowRef<GroupsExport | null>(null);
const look = (dir: string | null): Promise<void> =>
  run(async () => {
    out.value = await api.exportRepoGroups(dir);
    root.value = out.value.root;
  });
function download(): void {
  if (!out.value) return;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(out.value.file, null, 2) + '\n'], { type: 'application/json' }));
  a.download = 'gitnexus-grupos.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  emit('close');
}

// --- importar ---
const fileEl = ref<HTMLInputElement>();
const fileName = ref('');
const text = ref('');
const plan = shallowRef<GroupsImportPlan | null>(null);
/** O repositório daqui para cada um do arquivo ('' = fica de fora). */
const chosen = ref<string[]>([]);
const withFavorites = ref(true);
async function onFile(ev: Event): Promise<void> {
  const input = ev.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = ''; // permite escolher o mesmo arquivo de novo
  if (!file) return;
  plan.value = null;
  fileName.value = file.name;
  chosen.value = [];
  if (file.size > MAX_GROUPS_FILE) error.value = t('groups.import.tooBig');
  else {
    text.value = await file.text();
    await match();
  }
}
/** Procura de novo (com ou sem a pasta raiz). O que a pessoa escolheu à mão continua, se ainda existe. */
const match = (): Promise<void> =>
  run(async () => {
    const before = plan.value;
    const next = await api.planRepoGroupsImport(text.value, root.value.trim() || null);
    const here = new Set(next.locals.map((l) => l.path));
    chosen.value = next.matches.map((m, i) => {
      const mine = before && chosen.value[i] !== (before.matches[i]?.path ?? '') ? chosen.value[i]! : null;
      return mine !== null && (mine === '' || here.has(mine)) ? mine : (m?.path ?? '');
    });
    plan.value = next;
  });
const refresh = (): void => void (exporting ? look(root.value.trim() || null) : plan.value && match());
const found = computed(() => chosen.value.filter(Boolean).length);
const options = computed(() => [{ value: '', label: t('groups.import.skip') }, ...(plan.value?.locals ?? []).map((l) => ({ value: l.path, label: l.name, hint: l.path }))]);
const how = (i: number): string => {
  const m = plan.value?.matches[i];
  if (!chosen.value[i]) return '';
  return t(m?.path !== chosen.value[i] ? 'groups.import.byHand' : m.how === 'remote' ? 'groups.import.byRemote' : 'groups.import.byPath');
};
/** Quantos repositórios escolhidos ainda não estão no catálogo. */
const added = computed(() => {
  const known = new Set((plan.value?.locals ?? []).filter((l) => l.known).map((l) => l.path));
  return new Set(chosen.value.filter((p) => p && !known.has(p))).size;
});
const canImport = computed(() => !busy.value && !!plan.value && (found.value > 0 || plan.value.file.groups.some((g) => !g.repos.length)));
const apply = (): Promise<void> =>
  run(async () => {
    await api.importRepoGroups(text.value, chosen.value.map((p) => p || null), withFavorites.value);
    await store.load();
    store.view = 'groups';
    store.message = { kind: 'info', text: t('groups.import.done', { n: found.value }) };
    emit('close');
  });

onMounted(() => {
  if (exporting) void look(null);
});
</script>

<template>
  <GnDialog :width="exporting ? 'min(560px, 92vw)' : 'min(760px, 94vw)'" :label="heading" :initial-focus="exporting ? '#rt-root' : '[data-file]'" @close="emit('close')">
    <div class="rt" data-testid="groups-transfer">
      <h3>{{ heading }}</h3>
      <p class="rt__muted">{{ t(exporting ? 'groups.export.hint' : 'groups.import.hint') }}</p>

      <div v-if="!exporting" class="rt__row">
        <GnButton data-file :disabled="busy" data-testid="groups-import-pick" @click="fileEl?.click()">{{ t('groups.import.pick') }}</GnButton>
        <span v-if="fileName" class="rt__muted rt__file">{{ fileName }}</span>
        <input ref="fileEl" class="rt__input" type="file" accept="application/json,.json" tabindex="-1" aria-hidden="true" data-testid="groups-import-file" @change="onFile" />
      </div>

      <form v-if="exporting || plan" class="rt__field" @submit.prevent="refresh">
        <label for="rt-root">{{ t(exporting ? 'groups.export.root' : 'groups.import.root') }}</label>
        <div class="rt__row">
          <input id="rt-root" v-model="root" class="rt__path" spellcheck="false" autocomplete="off" :placeholder="exporting ? '' : t('groups.import.rootPh')" data-testid="groups-root" />
          <GnButton type="button" :disabled="busy" @click="pickRoot">{{ t('clone.choose') }}</GnButton>
          <GnButton type="submit" :disabled="busy || (!exporting && !root.trim())" data-testid="groups-root-go">{{ t(exporting ? 'groups.export.use' : 'groups.import.search') }}</GnButton>
        </div>
      </form>

      <template v-if="exporting && out">
        <p role="status" data-testid="groups-export-sum">{{ t('groups.export.groups', { n: out.file.groups.length }) }} · {{ t('home.sec.total', { n: out.file.repos.length }) }}</p>
        <p v-if="out.lost.length" class="rt__warn" data-testid="groups-export-lost">{{ t('groups.export.lost', { names: out.lost.join(', ') }) }}</p>
      </template>

      <template v-if="plan">
        <p role="status" data-testid="groups-import-sum">{{ [t('groups.import.found', { n: found, total: plan.file.repos.length }), added ? t('groups.import.added', { n: added }) : ''].join(' ') }}</p>
        <ul v-if="plan.file.repos.length" class="rt__list">
          <li v-for="(r, i) in plan.file.repos" :key="i" :data-repo="r.name">
            <span class="rt__from"><strong>{{ r.name }}</strong><small v-if="r.path || r.remotes[0]">{{ r.remotes[0] ?? r.path }}</small></span>
            <ComboBox v-model="chosen[i]" block filterable :options="options" :disabled="busy" :aria-label="t('groups.import.for', { name: r.name })" />
            <span class="rt__how"><GnBadge v-if="how(i)" tone="neutral">{{ how(i) }}</GnBadge></span>
          </li>
        </ul>
        <label v-if="plan.file.favorites.length" class="rt__chk"><input v-model="withFavorites" type="checkbox" :disabled="busy" data-testid="groups-import-favs" /> {{ t('groups.import.favorites', { n: plan.file.favorites.length }) }}</label>
      </template>

      <p v-if="busy" class="rt__muted" role="status">{{ t('groups.transfer.busy') }}</p>
      <p v-if="error" class="rt__err" role="alert" data-testid="groups-transfer-error">{{ error }}</p>
      <div class="rt__btns">
        <GnButton @click="emit('close')">{{ t('dlg.cancel') }}</GnButton>
        <GnButton v-if="exporting" variant="primary" :disabled="busy || !out" data-testid="groups-export-go" @click="download">{{ t('groups.export.go') }}</GnButton>
        <GnButton v-else variant="primary" :disabled="!canImport" data-testid="groups-import-go" @click="apply">{{ t('groups.import.go') }}</GnButton>
      </div>
    </div>
  </GnDialog>
</template>

<style scoped lang="scss">
.rt {
  padding: 18px 20px;
  h3 { margin: 0 0 8px; font-size: 15px; }
  p { margin: 0 0 12px; }
  &__muted { color: var(--gn-muted); font-size: 12px; }
  &__row { display: flex; align-items: center; gap: 8px; min-width: 0; }
  &__field { display: grid; gap: 4px; margin: 12px 0; label { font-size: 12px; color: var(--gn-muted); } }
  &__path { flex: 1; min-width: 0; font-family: var(--gn-mono); }
  &__file { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  &__input { display: none; }
  &__warn { color: var(--gn-warn); overflow-wrap: anywhere; }
  &__list { list-style: none; margin: 0 0 12px; padding: 0; max-height: min(340px, 40vh); overflow: auto; }
  &__list li { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.2fr) 118px; align-items: center; gap: 10px; padding: 4px 2px; }
  &__from { display: grid; min-width: 0; strong, small { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } small { color: var(--gn-muted); font-family: var(--gn-mono); font-size: 11px; } }
  &__how { min-width: 0; }
  &__chk { display: flex; align-items: center; gap: 8px; margin-bottom: 12px; cursor: pointer; }
  &__err { color: var(--gn-danger); overflow-wrap: anywhere; }
  &__btns { display: flex; justify-content: flex-end; gap: 8px; margin-top: 14px; }
}
</style>
