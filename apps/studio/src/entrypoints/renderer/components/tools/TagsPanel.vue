<script setup lang="ts">
// Tags do repositório: criar (leve ou anotada), ver, ir para a tag, enviar ao remoto e apagar (local e remota). Nada é forçado: se o remoto já
// tem uma tag com o mesmo nome em outro commit, o envio é recusado.
import { computed, onMounted, ref, watch } from 'vue';
import { GnAlert, GnBadge, GnButton, GnEmptyState, GnIcon, GnIconButton, GnSegmented, GnTooltip } from '@git-nexus/ui-kit';
import LoadError from '../LoadError.vue';
import type { RemoteTags, RepositoryMeta, TagInfo } from '@git-nexus/git-core/pure';
import { api, errMsg } from '../../api';
import { useWorkspaceStore } from '../../stores/workspace';
import { dateLocale, t } from '../../i18n';
import { countUnpushed, setUnpushed } from '../../tag-remote';
import { avatarOf } from '../../graph-core';
import { agoText } from '../../sync';
import { useListDetail } from '../../use-list-detail';
import ConfirmDialog from '../ConfirmDialog.vue';
import ToolDetail from './ToolDetail.vue';

const props = defineProps<{ repo: RepositoryMeta }>();
const ws = useWorkspaceStore();

const tags = ref<TagInfo[]>([]);
const remote = ref<RemoteTags | null>(null);
const loading = ref(false);
const error = ref('');
const loadError = ref('');
const done = ref('');
const filter = ref('');

const form = ref({ name: '', target: '', message: '' });
const creating = ref(false);

type Pending = { kind: 'delete-local' | 'delete-remote' | 'go'; tag: TagInfo };
const confirm = ref<Pending | null>(null);
/** A opção extra da confirmação: apagar a tag local e também a do remoto, numa ação só. */
const alsoRemote = ref(false);
watch(confirm, () => (alsoRemote.value = false));

const onRemote = (name: string) => !!remote.value?.ok && remote.value.names.includes(name);
/** Todas, só as locais (ainda não enviadas) ou só as que já estão no remoto; só aparece depois de consultar o servidor. */
const where = ref<'all' | 'local' | 'remote'>('all');
const whereOptions = computed(() => [
  { value: 'all' as const, label: t('tags.whereAll') },
  { value: 'local' as const, label: t('tags.whereLocal') },
  { value: 'remote' as const, label: t('tags.whereRemote') },
]);
const shown = computed(() => {
  const q = filter.value.trim().toLowerCase();
  const byText = q ? tags.value.filter((x) => `${x.name} ${x.subject} ${x.message ?? ''}`.toLowerCase().includes(q)) : tags.value;
  if (!remote.value?.ok || where.value === 'all') return byText;
  return byText.filter((x) => onRemote(x.name) === (where.value === 'remote'));
});
/** O formulário de criar fica atrás de "Criar tag"; abre sozinho quando o repositório ainda não tem tags. */
const formOpen = ref(false);
const ago = (s: number) => agoText(s * 1000);
const avatar = (name: string) => {
  const a = avatarOf(name);
  return { initials: a.initials, style: { background: `hsl(${a.hue} 52% 36%)` } };
};
const pushable = computed(() => countUnpushed(tags.value, remote.value) ?? 0);
const root = ref<HTMLElement | null>(null);
const keyOf = (x: TagInfo): string => x.name;
const { split, selected, tabStop, toggle, onKey } = useListDetail(shown, keyOf, root);
/** O que a tabela compacta esconde vai para o detalhe: commit, quem criou e quando. */
const metaOf = (x: TagInfo): string => [x.hash.slice(0, 7), x.tagger, when(x.date)].filter(Boolean).join(' · ');
const isSel = (x: TagInfo) => !!selected.value && keyOf(selected.value) === keyOf(x);
/** "12 tags. 1 ainda não foi enviada ao remoto." (a segunda frase só depois de consultar o servidor) */
const summary = computed(() => {
  const head = t('tags.summaryN', { n: tags.value.length });
  if (!remote.value?.ok) return head;
  return `${head} ${pushable.value ? t('tags.summaryLocal', { n: pushable.value }) : t('tags.summaryAllRemote')}`;
});

/** Recarrega a lista. NÃO limpa a mensagem da última ação (o erro de "nome inválido" some se a recarga o apagar). */
async function load(): Promise<void> {
  loading.value = true;
  loadError.value = '';
  try {
    tags.value = await api.listTags(props.repo.path);
    if (!tags.value.length) formOpen.value = true;
  } catch (e) {
    loadError.value = errMsg(e);
  } finally {
    loading.value = false;
  }
  await checkRemote();
}

const checking = ref(false);
let remoteSeq = 0;
/** O que o servidor tem: consulta a rede, então fica separado e uma falha não atrapalha a lista. Só este painel pergunta; o menu mostra o resultado. */
async function checkRemote(): Promise<void> {
  const mine = ++remoteSeq;
  const id = props.repo.id;
  checking.value = true;
  const r = await api.listRemoteTags(props.repo.path).catch(() => null);
  if (mine !== remoteSeq) return; // uma consulta mais nova já começou
  remote.value = r;
  checking.value = false;
  setUnpushed(id, countUnpushed(tags.value, r));
}

/** Roda a ação, mostra o resultado e recarrega. `onResult` roda logo que a ação termina (antes de recarregar, que consulta a rede e demora). */
async function act(fn: () => Promise<{ ok: boolean; message: string }>, onResult?: (ok: boolean) => void): Promise<boolean> {
  error.value = '';
  done.value = '';
  try {
    const r = await fn();
    if (r.ok) done.value = r.message;
    else error.value = r.message;
    onResult?.(r.ok);
    ws.bump(props.repo.id); // o grafo mostra as tags nos commits
    await load();
    return r.ok;
  } catch (e) {
    error.value = errMsg(e);
    onResult?.(false);
    return false;
  }
}

async function create(): Promise<void> {
  if (!form.value.name.trim()) return;
  creating.value = true;
  await act(
    () => api.createTag(props.repo.path, { name: form.value.name, target: form.value.target || undefined, message: form.value.message || undefined }),
    (ok) => {
      creating.value = false; // o botão volta já; recarregar (e consultar o remoto) pode demorar
      if (ok) form.value = { name: '', target: '', message: '' };
    },
  );
}

const push = (name?: string) => act(() => api.pushTag(props.repo.path, name));

async function runConfirm(): Promise<void> {
  const c = confirm.value;
  confirm.value = null;
  if (!c) return;
  if (c.kind === 'go') await act(() => api.checkoutRevision(props.repo.path, c.tag.name));
  else if (c.kind === 'delete-local' && alsoRemote.value && onRemote(c.tag.name)) {
    // primeiro no remoto: se falhar (sem acesso, tag protegida), a local continua e nada fica pela metade
    await act(async () => {
      const r = await api.deleteTag(props.repo.path, c.tag.name, true);
      if (!r.ok) return r;
      const l = await api.deleteTag(props.repo.path, c.tag.name, false);
      return l.ok ? { ok: true, message: t('tags.deletedBoth', { name: c.tag.name }) } : l;
    });
  } else await act(() => api.deleteTag(props.repo.path, c.tag.name, c.kind === 'delete-remote'));
}

const when = (s: number) => new Date(s * 1000).toLocaleDateString(dateLocale.value);

onMounted(load);
// "Criar tag aqui" no grafo traz o commit escolhido (vale também com a aba Ferramentas já aberta)
watch(
  () => ws.toolsTarget,
  (target) => {
    if (target && target.repoId === props.repo.id && target.section === 'tags' && target.file) form.value.target = target.file;
  },
  { immediate: true },
);
watch(() => ws.versions[props.repo.id], load);
</script>

<template>
  <div class="tg">
    <header class="tg__head">
      <div class="tg__intro">
        <h2>{{ t('tags.title') }}<GnTooltip :text="t('tags.intro')" /></h2>
        <p class="muted" data-testid="tags-summary">{{ summary }}</p>
      </div>
      <GnIconButton icon="refresh" :label="t('rv.refresh')" :disabled="loading" data-testid="tag-refresh" @click="load" />
      <GnButton size="sm" :disabled="!pushable" data-testid="tag-push-all" @click="push()"><GnIcon name="push" /> {{ t('tags.pushAll', { n: pushable }) }}<GnTooltip :text="t('tags.pushAllTip')" /></GnButton>
      <GnButton size="sm" :variant="formOpen ? undefined : 'primary'" :aria-expanded="formOpen" data-testid="tag-create-open" @click="formOpen = !formOpen"><GnIcon name="plus" /> {{ t('tags.createOpen') }}</GnButton>
    </header>

    <form v-if="formOpen" class="tg__new" data-testid="tag-form" @submit.prevent="create">
      <div class="tg__newrow">
        <input v-model="form.name" :placeholder="t('tags.namePh')" :aria-label="t('tags.name')" data-testid="tag-name" spellcheck="false" />
        <input v-model="form.target" :placeholder="t('tags.targetPh')" :aria-label="t('tags.target')" data-testid="tag-target" spellcheck="false" />
      </div>
      <textarea v-model="form.message" :placeholder="t('tags.messagePh')" :aria-label="t('tags.message')" data-testid="tag-message" rows="2" />
      <div class="tg__newbtns">
        <small class="muted">{{ form.message.trim() ? t('tags.annotatedHint') : t('tags.lightHint') }}</small>
        <span class="spacer" />
        <GnButton size="sm" type="button" @click="formOpen = false">{{ t('dlg.cancel') }}</GnButton>
        <GnButton size="sm" variant="primary" type="submit" :disabled="creating || !form.name.trim()" data-testid="tag-create">
          {{ form.message.trim() ? t('tags.createAnnotated') : t('tags.create') }}
        </GnButton>
      </div>
    </form>

    <GnAlert v-if="error" data-testid="tag-error" :dismiss-label="t('err.closeNote')" @dismiss="error = ''">{{ error }}</GnAlert>
    <LoadError v-if="loadError" :heading="t('tags.loadError')" :error="loadError" :busy="loading" :stale="tags.length > 0" @retry="load" />
    <p v-if="done" class="ok" role="status" data-testid="tag-done"><GnIcon name="check" /> {{ done }}</p>

    <div class="tg__bar">
      <input v-model="filter" type="text" class="tg__filter" :placeholder="t('tags.filter')" :aria-label="t('tags.filter')" spellcheck="false" />
      <GnSegmented v-if="remote?.ok" v-model="where" :options="whereOptions" :aria-label="t('tags.whereAria')" data-testid="tag-where" />
      <GnButton size="sm" variant="ghost" :disabled="checking" data-testid="tag-check" @click="checkRemote">{{ t('tags.check') }}<GnTooltip :text="t('tags.checkTip')" /></GnButton>
      <small v-if="remote && !remote.ok" class="muted">{{ t('tags.remoteUnknown') }}<GnTooltip :text="remote.message ?? ''" /></small>
    </div>

    <GnEmptyState v-if="!tags.length && !loading && !loadError" icon="tag" :heading="t('tags.emptyTitle')" :text="t('tags.emptyHint')" data-testid="tags-empty">
      <GnButton size="sm" data-testid="tags-empty-create" @click="formOpen = true"><GnIcon name="plus" /> {{ t('tags.createOpen') }}</GnButton>
    </GnEmptyState>
    <GnEmptyState v-else-if="tags.length && !shown.length" icon="search" :heading="t('tags.noMatch')" data-testid="tags-nomatch">
      <GnButton size="sm" @click="filter = ''">{{ t('empty.clearFilter') }}</GnButton>
    </GnEmptyState>

    <div ref="root" class="tg__split" :class="{ 'tg__split--two': split && selected }" data-testid="tags-split">
      <div v-if="shown.length" class="tg__table">
        <div class="tg__cols" aria-hidden="true">
          <span>{{ t('tags.colTag') }}</span>
          <span class="c-commit">{{ t('tags.colCommit') }}</span>
          <span>{{ t('tags.colType') }}</span>
          <span class="c-author">{{ t('tags.colAuthor') }}</span>
          <span class="c-when">{{ t('tags.colWhen') }}</span>
          <span>{{ t('tags.colRemote') }}</span>
          <span />
        </div>
        <ul class="tg__list">
          <li v-for="x in shown" :key="x.name" class="tag" :class="{ 'tag--on': isSel(x) }" :data-tag="x.name">
            <div class="tag__main">
              <GnButton
                size="sm"
                variant="ghost"
                class="tag__pick"
                :class="{ 'tag__pick--on': isSel(x) }"
                :aria-current="isSel(x)"
                :aria-expanded="split ? undefined : isSel(x)"
                :tabindex="tabStop(x) ? 0 : -1"
                data-pick
                @click="toggle(x)"
                @keydown="onKey($event, x)"
              >
                <GnIcon name="tag" class="tag__icon" /><strong class="tag__name">{{ x.name }}</strong>
              </GnButton>
              <span class="muted tag__sub">{{ x.message && x.message !== x.subject ? x.message.replace(/\s+/g, ' ') : x.subject }}<GnTooltip :text="x.message || x.subject" /></span>
            </div>
            <span class="mono muted c-commit">{{ x.hash.slice(0, 7) }}</span>
            <span><GnBadge :tone="x.annotated ? 'accent' : 'neutral'">{{ x.annotated ? t('tags.annotated') : t('tags.light') }}</GnBadge></span>
            <span class="tag__who c-author">
              <template v-if="x.tagger"><span class="avatar" :style="avatar(x.tagger).style" aria-hidden="true">{{ avatar(x.tagger).initials }}</span>{{ x.tagger }}</template>
              <span v-else class="muted">—</span>
            </span>
            <span class="muted c-when">{{ ago(x.date) }}<GnTooltip :text="when(x.date)" /></span>
            <span>
              <GnBadge v-if="remote?.ok" :tone="onRemote(x.name) ? 'success' : 'warn'">
                <GnIcon :name="onRemote(x.name) ? 'cloud' : 'no-upstream'" /> {{ onRemote(x.name) ? t('tags.onRemote') : t('tags.localOnly') }}
                <GnTooltip :text="onRemote(x.name) ? t('tags.onRemoteTip') : t('tags.localOnlyTip')" />
              </GnBadge>
              <span v-else class="muted">—</span>
            </span>
            <div class="tag__btns">
              <GnIconButton icon="switch" :label="t('tags.go')" :title="t('tags.goTip')" data-testid="tag-go" @click="confirm = { kind: 'go', tag: x }" />
              <GnIconButton icon="compare" :label="t('tags.compare')" :title="t('tags.compareTip', { tag: x.name })" data-testid="tag-compare" @click="ws.openCompare(repo, x.name, 'HEAD')" />
              <GnIconButton v-if="remote?.ok && !onRemote(x.name)" icon="push" :label="t('tags.push')" data-testid="tag-push" @click="push(x.name)" />
              <GnIconButton icon="trash" tone="danger" :label="t('tags.delete')" data-testid="tag-delete" @click="confirm = { kind: 'delete-local', tag: x }" />
              <GnIconButton v-if="onRemote(x.name)" icon="cloud" tone="danger" :label="t('tags.deleteRemote')" data-testid="tag-delete-remote" @click="confirm = { kind: 'delete-remote', tag: x }" />
            </div>
            <pre v-if="isSel(x) && x.message && x.message !== x.subject" class="tag__msg">{{ x.message }}</pre>
            <ToolDetail v-if="!split && isSel(x)" class="tag__detail" :repo="repo" :name="x.name" :hash="x.hash" :meta="metaOf(x)" />
          </li>
        </ul>
      </div>
      <ToolDetail v-if="split && selected" class="tg__detail" :repo="repo" :name="selected.name" :hash="selected.hash" :meta="metaOf(selected)" />
    </div>

    <ConfirmDialog
      v-if="confirm"
      :title="t(confirm.kind === 'go' ? 'tags.goTitle' : confirm.kind === 'delete-remote' ? 'tags.deleteRemoteTitle' : 'tags.deleteTitle', { name: confirm.tag.name })"
      :lines="[t(confirm.kind === 'go' ? 'tags.goBody' : confirm.kind === 'delete-remote' ? 'tags.deleteRemoteBody' : 'tags.deleteBody')]"
      :confirm-label="t(confirm.kind === 'go' ? 'tags.go' : 'tags.delete')"
      :danger="confirm.kind !== 'go'"
      :icon="confirm.kind === 'go' ? undefined : 'trash'"
      :option-label="confirm.kind === 'delete-local' && onRemote(confirm.tag.name) ? t('tags.alsoRemote') : undefined"
      v-model:option="alsoRemote"
      @confirm="runConfirm"
      @cancel="confirm = null"
    />
  </div>
</template>

<style scoped lang="scss">
.tg {
  padding: 16px 20px;
  display: flex; flex-direction: column; gap: 10px;
  &__head { display: flex; align-items: flex-start; gap: 8px; }
  &__intro { flex: 1; min-width: 0; h2 { margin: 0 0 2px; font-size: 16px; } p { margin: 0; } }
  &__new {
    display: grid; gap: 8px; padding: 12px; border: 1px solid var(--gn-border); border-radius: var(--gn-radius); background: var(--gn-surface);
    input, textarea { font: inherit; padding: 6px 8px; color: var(--gn-text); background: var(--gn-bg); border: 1px solid var(--gn-border); border-radius: var(--gn-radius); &:focus { outline: none; border-color: var(--gn-accent); } }
  }
  &__newrow { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 8px; }
  &__newbtns { display: flex; align-items: center; gap: 8px; }
  &__bar { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }
  &__filter { flex: 1; min-width: 200px; font: inherit; padding: 5px 8px; color: var(--gn-text); background: var(--gn-bg); border: 1px solid var(--gn-border); border-radius: var(--gn-radius); }
  &__split--two { display: grid; grid-template-columns: minmax(0, 1.5fr) minmax(260px, 1fr); gap: 14px; align-items: start; }
  /* a coluna de ações tem largura fixa (5 ícones): com auto, o cabeçalho (vazio) e as linhas ficariam desalinhados */
  &__table { --tg-acts: 146px; border: 1px solid var(--gn-border); border-radius: var(--gn-radius); background: var(--gn-surface); min-width: 0; overflow: hidden; }
  &__cols, .tag { display: grid; grid-template-columns: minmax(180px, 2fr) 76px 84px minmax(110px, 1.2fr) 108px 116px var(--tg-acts); align-items: center; column-gap: 12px; padding: 0 12px; }
  &__cols { padding-top: 8px; padding-bottom: 8px; font-size: 11px; font-weight: 600; letter-spacing: 0.06em; text-transform: uppercase; color: var(--gn-muted); border-bottom: 1px solid var(--gn-border); }
  &__list { list-style: none; margin: 0; padding: 0; }
  &__detail { position: sticky; top: 12px; max-height: calc(100vh - 140px); overflow: auto; }
}
.tag {
  min-height: 40px; padding-top: 4px; padding-bottom: 4px; border-top: 1px solid var(--gn-border); font-size: 12.5px;
  &:first-child { border-top: 0; }
  &:not(.tag--on):hover { background: var(--gn-surface-2); }
  &--on { background: color-mix(in srgb, var(--gn-accent) 10%, var(--gn-surface)); box-shadow: inset 3px 0 0 var(--gn-accent); }
  &__main { min-width: 0; display: flex; flex-direction: column; align-items: flex-start; }
  .tag__pick.gn-btn { min-width: 0; max-width: 100%; padding: 2px 4px; margin-left: -4px; font: inherit; color: var(--gn-text); border: 1px solid transparent; gap: 6px; &:focus-visible { outline: 2px solid var(--gn-accent); } }
  &__icon { color: var(--gn-warn); flex: none; }
  &__name { font-family: var(--gn-mono); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  &__sub { font-size: 11.5px; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  &__who { display: flex; align-items: center; gap: 6px; min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
  &__btns { display: flex; gap: 0; justify-content: flex-end; }
  &__msg { grid-column: 1 / -1; margin: 2px 0 6px; padding: 6px 8px; font-size: 12px; white-space: pre-wrap; background: var(--gn-bg); border-radius: var(--gn-radius); }
  &__detail { grid-column: 1 / -1; margin-bottom: 8px; }
}
.avatar { display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; width: 18px; height: 18px; border-radius: 50%; font-size: 8.5px; font-weight: 700; color: var(--gn-on-accent); }
.mono { font-family: var(--gn-mono); font-size: 11.5px; }
.muted { color: var(--gn-muted); }
.spacer { flex: 1; }
.err { color: var(--gn-danger); margin: 0; }
.ok { color: var(--gn-success); margin: 0; }
.empty { padding: 20px 0; }
/* a tabela se ajusta à própria largura (com o detalhe ao lado ela fica estreita): primeiro saem Commit e Autor, depois Quando; o detalhe mostra os três */
.tg__table { container-type: inline-size; }
@container (max-width: 860px) {
  .c-commit, .c-author { display: none; }
  .tg__cols, .tg .tag { grid-template-columns: minmax(120px, 2fr) 84px 96px 112px var(--tg-acts); }
}
@container (max-width: 600px) {
  .c-when { display: none; }
  .tg__cols, .tg .tag { grid-template-columns: minmax(100px, 1fr) 76px 108px var(--tg-acts); }
}
</style>
