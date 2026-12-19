<script setup lang="ts">
// O detalhe do item escolhido em Operações (o que mudou entre antes e depois) e em Tags (o commit para onde a tag aponta): commits e arquivos, com as linhas contadas.
import { computed, ref, watch } from 'vue';
import { GnAlert, GnBadge, GnButton, GnIconButton } from '@git-nexus/ui-kit';
import type { CommitFile, CommitInfo, RepositoryMeta } from '@git-nexus/git-core/pure';
import { api, errMsg } from '../../api';
import { useWorkspaceStore } from '../../stores/workspace';
import { t } from '../../i18n';

const props = defineProps<{
  repo: RepositoryMeta;
  name: string;
  /** O estado depois (operação) ou o commit (tag). */
  hash: string;
  /** Operação: o estado antes; `null` = não há estado anterior. Ausente = detalhe de um commit. */
  before?: string | null;
  /** De qual item é o detalhe (#402): "pull · 03/12 18:33 · a007877 → 2e44014". */
  meta?: string;
  /** Mostra o X "Fechar o detalhe" (Operações, #475). */
  closable?: boolean;
}>();
const emit = defineEmits<{ close: [] }>();
const ws = useWorkspaceStore();
const MAX_FILES = 200;
const MAX_COMMITS = 20;

interface Data {
  message?: string;
  added: CommitInfo[];
  addedCount: number;
  removed: CommitInfo[];
  removedCount: number;
  files: CommitFile[];
  filesTotal: number;
}
const data = ref<Data | null>(null);
const error = ref('');
const loading = ref(false);
let seq = 0;

async function load(): Promise<void> {
  const mine = ++seq; // trocar de item depressa: só a resposta do último vale
  data.value = null;
  error.value = '';
  if (props.before === null) return;
  loading.value = true;
  try {
    const next = props.before === undefined ? await commit() : await change(props.before);
    if (mine === seq) data.value = next;
  } catch (e) {
    if (mine === seq) error.value = errMsg(e);
  } finally {
    if (mine === seq) loading.value = false;
  }
}
async function commit(): Promise<Data> {
  const d = await api.getCommitDetail(props.repo.path, props.hash);
  return { message: d.message, added: [], addedCount: 0, removed: [], removedCount: 0, files: d.files, filesTotal: d.files.length };
}
async function change(before: string): Promise<Data> {
  const r = await api.compareRevisions(props.repo.path, before, props.hash, 'two');
  if (!r.ok) throw new Error(t('tools.d.lost')); // o Git já apagou aquele estado (limpeza automática)
  return { added: r.ahead, addedCount: r.aheadCount, removed: r.behind, removedCount: r.behindCount, files: r.files, filesTotal: r.filesTotal };
}
watch(() => [props.repo.path, props.hash, props.before], load, { immediate: true });

const groups = computed(() => {
  const d = data.value;
  if (!d) return [];
  return [
    { id: 'added', title: t('tools.d.added', { n: d.addedCount }), list: d.added.slice(0, MAX_COMMITS), rest: d.addedCount - Math.min(d.added.length, MAX_COMMITS) },
    { id: 'removed', title: t('tools.d.removed', { n: d.removedCount }), list: d.removed.slice(0, MAX_COMMITS), rest: d.removedCount - Math.min(d.removed.length, MAX_COMMITS) },
  ].filter((g) => g.list.length);
});
const files = computed(() => data.value?.files.slice(0, MAX_FILES) ?? []);
const moreFiles = computed(() => (data.value ? data.value.filesTotal - files.value.length : 0));
/** O que o leitor de tela ouve ao trocar de item. */
const spoken = computed(() => {
  if (loading.value) return '';
  if (error.value) return `${props.name}: ${error.value}`;
  if (props.before === null) return `${props.name}: ${t('tools.d.noBefore')}`;
  return data.value ? `${props.name}: ${t('tools.d.files', { n: data.value.filesTotal })}` : '';
});
</script>

<template>
  <section class="td" :aria-label="t('tools.d.label', { name })" :aria-busy="loading" data-testid="tool-detail">
    <p class="gn-sr" role="status" data-testid="tool-detail-status">{{ spoken }}</p>
    <header class="td__head">
      <div class="td__title">
        <slot name="badge" />
        <h3>{{ name }}</h3>
      </div>
      <span class="td__acts">
        <GnButton v-if="before && before !== hash" size="sm" data-testid="tool-detail-graph" @click="ws.openCompare(repo, before, hash)">{{ t('tools.d.graph') }}</GnButton>
        <GnIconButton v-if="closable" icon="x" size="sm" variant="ghost" :label="t('tools.d.close')" data-testid="tool-detail-close" @click="emit('close')" />
      </span>
    </header>
    <p v-if="meta" class="td__meta" data-testid="tool-detail-meta">{{ meta }}</p>
    <GnAlert v-if="error" data-testid="tool-detail-error" :dismiss-label="t('err.closeNote')" @dismiss="error = ''">{{ error }}</GnAlert>
    <p v-else-if="before === null" class="muted">{{ t('tools.d.noBefore') }}</p>
    <p v-else-if="loading" class="muted">{{ t('tools.d.loading') }}</p>
    <template v-else-if="data">
      <pre v-if="data.message" class="td__msg" data-testid="tool-detail-message">{{ data.message }}</pre>
      <div v-for="g in groups" :key="g.id" :data-detail="g.id">
        <h4>{{ g.title }}</h4>
        <ul>
          <li v-for="c in g.list" :key="c.hash" class="td__commit"><code>{{ c.hash.slice(0, 7) }}</code><span>{{ c.subject }}</span></li>
        </ul>
        <p v-if="g.rest > 0" class="muted">{{ t('tools.d.more', { n: g.rest }) }}</p>
      </div>
      <div data-detail="files">
        <h4>{{ t('tools.d.files', { n: data.filesTotal }) }}</h4>
        <ul>
          <li v-for="f in files" :key="f.path" class="td__file">
            <GnBadge tone="neutral">{{ f.status }}</GnBadge>
            <span class="td__path">{{ f.oldPath ? `${f.oldPath} → ${f.path}` : f.path }}</span>
            <span v-if="f.added !== undefined" class="td__num"><span class="td__add">+{{ f.added }}</span> <span class="td__del">−{{ f.removed ?? 0 }}</span></span>
          </li>
        </ul>
        <p v-if="moreFiles > 0" class="muted">{{ t('tools.d.more', { n: moreFiles }) }}</p>
      </div>
    </template>
  </section>
</template>

<style scoped lang="scss">
.td {
  display: grid; gap: 10px; align-content: start; min-width: 0; padding: 12px;
  border: 1px solid var(--gn-border); border-radius: var(--gn-radius); background: var(--gn-surface);
  &__acts { display: inline-flex; align-items: center; gap: 4px; margin-left: auto; }
  &__head { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 8px; h3 { margin: 0; min-width: 0; font-size: 13.5px; overflow-wrap: anywhere; } }
  &__title { display: flex; align-items: center; gap: 8px; min-width: 0; }
  &__meta { color: var(--gn-muted); font-family: var(--gn-mono); font-size: 11.5px; }
  h4 { margin: 0 0 4px; font-size: 12px; color: var(--gn-muted); }
  p { margin: 0; }
  ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 3px; }
  &__msg { margin: 0; padding: 8px; font-size: 12px; white-space: pre-wrap; overflow-wrap: anywhere; background: var(--gn-bg); border-radius: var(--gn-radius); }
  &__commit, &__file { display: flex; align-items: baseline; gap: 8px; min-width: 0; font-size: 12px; }
  &__commit span, &__path { min-width: 0; overflow-wrap: anywhere; }
  &__path { flex: 1; font-family: var(--gn-mono); }
  &__num { flex: none; font-family: var(--gn-mono); }
  &__add { color: var(--gn-success); }
  &__del, &__err { color: var(--gn-danger); }
}
.muted { color: var(--gn-muted); font-size: 12px; }
</style>
