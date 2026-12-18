<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { GnAlert, GnBadge, GnButton, GnDialog, GnEmptyState, GnIcon, GnIconButton, GnTooltip } from '@git-nexus/ui-kit';
import LoadError from '../LoadError.vue';
import type { FileEntry, RepositoryMeta, StashApplyPreview, StashEntry, StashFile } from '@git-nexus/git-core/pure';
import { api, errMsg } from '../../api';
import { useWorkspaceStore } from '../../stores/workspace';
import { agoText } from '../../sync';
import { dateLocale, t, type MessageKey } from '../../i18n';
import ConfirmDialog from '../ConfirmDialog.vue';
import StashRecoverDialog from './StashRecoverDialog.vue';

const props = defineProps<{ repo: RepositoryMeta }>();
const ws = useWorkspaceStore();

const stashes = ref<StashEntry[]>([]);
const selected = ref<StashEntry | null>(null);
const files = ref<StashFile[]>([]);
const pick = ref(new Set<string>());
const diffFile = ref('');
const diffText = ref('');
const error = ref('');
const loadError = ref('');
const info = ref('');
const loading = ref(false);

// criar
const form = reactive({ message: '', includeUntracked: true, keepIndex: false });
const changed = ref<FileEntry[]>([]);
const branch = ref('');
const only = ref(new Set<string>());
const showOnly = ref(false);

// diálogos
const confirm = ref<{ title: string; lines: string[]; label: string; danger?: boolean; icon?: 'trash'; run: () => Promise<void> } | null>(null);
const renaming = ref('');
const recovering = ref(false);
/** Prévia de aplicar (#301): o que muda, o que o Git vai recusar e o que vai conflitar, antes de mexer em qualquer arquivo. */
const preview = ref<{ entry: StashEntry; data: StashApplyPreview } | null>(null);
const newBranch = ref('');
const filter = ref('');
/** O formulário de guardar (#415): fica atrás do botão "Guardar alterações" do topo; abre sozinho quando não há stash e há o que guardar. */
const saving = ref(false);
/** "Nova branch" no detalhe: o nome da branch que recebe o stash. */
const branchOpen = ref(false);

/** Stash velho (#301): passou de 30 dias, a chance de o código ter mudado embaixo dele é grande. */
const OLD_DAYS = 30;
const ageDays = (s: StashEntry) => Math.max(0, Math.floor((Date.now() / 1000 - s.date) / 86400));
const shown = computed(() => {
  const q = filter.value.trim().toLowerCase();
  if (!q) return stashes.value;
  return stashes.value.filter((s) => s.message.toLowerCase().includes(q) || s.branch.toLowerCase().includes(q));
});
/** Sugestão de nome: a branch e o primeiro arquivo alterado, para o stash não virar mais um "WIP on main". */
const suggestedName = computed(() => {
  const first = (only.value.size ? [...only.value][0] : changed.value[0]?.path) ?? '';
  const file = first.split('/').pop() ?? '';
  return file ? t('stash.suggest', { branch: branch.value, file }) : t('stash.namePh');
});

const when = (s: number) => new Date(s * 1000).toLocaleString(dateLocale.value);
const ago = (s: StashEntry) => agoText(s.date * 1000);
const STATUS: Record<string, MessageKey> = { A: 'gv.st.A', M: 'gv.st.M', D: 'gv.st.D' };

async function load(): Promise<void> {
  loading.value = true;
  loadError.value = '';
  try {
    const [list, st] = await Promise.all([api.listStashes(props.repo.path), api.getGitStatus(props.repo.path)]);
    stashes.value = list;
    changed.value = st.entries;
    branch.value = st.branch;
    if (!list.length && st.entries.length) saving.value = true;
    const keep = list.find((s) => s.hash === selected.value?.hash);
    if (keep) selected.value = keep;
    else {
      selected.value = null;
      files.value = [];
    }
    if (selected.value) await loadFiles(selected.value);
  } catch (e) {
    loadError.value = errMsg(e);
  } finally {
    loading.value = false;
  }
}

async function select(s: StashEntry): Promise<void> {
  selected.value = s;
  renaming.value = '';
  branchOpen.value = false;
  await loadFiles(s);
}

/** Cada pedido de diff tem um número: só o último escreve (duas recargas seguidas não deixam o diff vazio). */
let diffSeq = 0;
async function loadFiles(s: StashEntry): Promise<void> {
  pick.value = new Set();
  diffSeq++;
  diffFile.value = '';
  diffText.value = '';
  try {
    files.value = await api.getStashFiles(props.repo.path, s.ref);
    // escolha o que trazer: começa com todos marcados, e o diff do primeiro à vista
    pick.value = new Set(files.value.map((f) => f.path));
    if (files.value[0]) await showDiff(files.value[0]);
  } catch (e) {
    error.value = errMsg(e);
  }
}

async function showDiff(f: StashFile): Promise<void> {
  if (!selected.value) return;
  const n = ++diffSeq;
  diffFile.value = f.path;
  const text = await api.getStashFileDiff(props.repo.path, selected.value.ref, f.path);
  if (n === diffSeq) diffText.value = text;
}

async function act(fn: () => Promise<string | void>): Promise<void> {
  error.value = '';
  info.value = '';
  try {
    const msg = await fn();
    if (msg) info.value = msg;
    ws.bump(props.repo.id); // staging e grafo
  } catch (e) {
    error.value = errMsg(e);
  }
  await load();
}

function create(): Promise<void> {
  return act(async () => {
    const e = await api.createStash(props.repo.path, {
      message: form.message,
      includeUntracked: form.includeUntracked,
      keepIndex: form.keepIndex,
      ...(only.value.size ? { paths: [...only.value] } : {}),
    });
    form.message = '';
    only.value = new Set();
    saving.value = false;
    selected.value = e;
    return t('stash.savedAs', { name: e.message });
  });
}

const toggle = (set: Set<string>, key: string) => (set.has(key) ? set.delete(key) : set.add(key));
const toggleOnly = (p: string) => (only.value = (toggle(only.value, p), new Set(only.value)));
const togglePick = (p: string) => (pick.value = (toggle(pick.value, p), new Set(pick.value)));
const allPicked = computed(() => files.value.length > 0 && files.value.every((f) => pick.value.has(f.path)));
/** Só parte dos arquivos marcada: Aplicar restaura só esses (o stash fica). */
const partial = computed(() => pick.value.size > 0 && !allPicked.value);
/** Todos desmarcados (depois de carregar a lista): não há o que trazer. Antes de a lista chegar, os botões não desligam. */
const noneChosen = computed(() => files.value.length > 0 && pick.value.size === 0);
const pickAll = () => (pick.value = allPicked.value ? new Set() : new Set(files.value.map((f) => f.path)));

/** Aplicar passa pela prévia: só abre a janela quando há algo a dizer (recusa, conflito, código que mudou); limpo, aplica direto. */
async function apply(drop: boolean): Promise<void> {
  const s = selected.value;
  if (!s) return;
  error.value = '';
  try {
    const data = await api.previewStashApply(props.repo.path, s.ref);
    if (data.blocked || data.conflicts.length || data.baseMoved) {
      newBranch.value = '';
      preview.value = { entry: s, data };
      return;
    }
  } catch (e) {
    error.value = errMsg(e);
    return;
  }
  await doApply(s, drop);
}
function doApply(s: StashEntry, drop: boolean): Promise<void> {
  preview.value = null;
  return act(async () => (await api.applyStash(props.repo.path, s.ref, drop)).message);
}
/** Aplicar: com todos os arquivos marcados, aplica o stash (passando pela prévia); com parte, restaura só esses. */
function applyChosen(drop: boolean): Promise<void> {
  return partial.value ? restore() : apply(drop);
}
function toBranch(): Promise<void> {
  const entry = preview.value?.entry ?? selected.value;
  const name = newBranch.value.trim();
  if (!entry || !name) return Promise.resolve();
  preview.value = null;
  branchOpen.value = false;
  return act(async () => {
    await api.stashToBranch(props.repo.path, entry.ref, name);
    return t('stash.toBranchDone', { name });
  });
}
function onlyFiles(): void {
  // "Aplicar só estes arquivos": a restauração por arquivo, já existente, com os arquivos do stash para marcar
  preview.value = null;
  info.value = t('stash.pickHint');
}
async function onRecovered(message: string): Promise<void> {
  recovering.value = false;
  info.value = t('stash.recovered', { name: message });
  ws.bump(props.repo.id); // o contador do stash nas ferramentas e o cartão do início
  await load();
  if (stashes.value[0]) await select(stashes.value[0]);
}

async function restore(overwrite = false): Promise<void> {
  const s = selected.value;
  if (!s || !pick.value.size) return;
  const list = [...pick.value];
  error.value = '';
  try {
    await api.restoreStashFiles(props.repo.path, s.ref, list, overwrite);
    info.value = t('stash.restored', { n: list.length });
    ws.bump(props.repo.id);
    await load();
  } catch (e) {
    const msg = errMsg(e);
    if (!overwrite && /alterações locais|already have local changes/.test(msg)) {
      confirm.value = {
        title: t('stash.overwriteTitle'),
        lines: [msg, t('stash.overwriteBody')],
        label: t('stash.overwrite'),
        danger: true,
        run: () => restore(true),
      };
    } else error.value = msg;
  }
}

async function askDrop(): Promise<void> {
  const s = selected.value;
  if (!s) return;
  // o resumo diz o que se perde: quantos arquivos e linhas, de quando e de qual branch
  const sum = await api.getStashSummary(props.repo.path, s.ref).catch(() => null);
  const lines = [t('stash.dropBody', { name: s.message, ref: s.ref })];
  if (sum) lines.push(t('stash.dropSummary', { files: sum.files, added: sum.added, removed: sum.removed, days: ageDays(s), branch: sum.branch }));
  lines.push(t('stash.dropUndo'));
  confirm.value = {
    title: t('stash.dropTitle'),
    lines,
    label: t('stash.drop'),
    danger: true,
    icon: 'trash',
    run: () => act(async () => { await api.dropStash(props.repo.path, s.ref); return t('stash.dropped'); }),
  };
}

function openBranch(): void {
  newBranch.value = '';
  branchOpen.value = !branchOpen.value;
}
function startRename(): void {
  renaming.value = selected.value?.message ?? '';
}
function doRename(): Promise<void> {
  const s = selected.value;
  const name = renaming.value;
  renaming.value = '';
  if (!s) return Promise.resolve();
  return act(async () => {
    await api.renameStash(props.repo.path, s.ref, name);
    selected.value = null; // a entrada é recriada no topo da lista; selecionada de volta abaixo
    return t('stash.renamed');
  }).then(async () => {
    if (!selected.value && stashes.value[0]) await select(stashes.value[0]);
  });
}

async function runConfirm(): Promise<void> {
  const c = confirm.value;
  confirm.value = null;
  await c?.run();
}

onMounted(load);
watch(() => ws.versions[props.repo.id], load);
</script>

<template>
  <div class="st">
    <header class="st__top">
      <div class="st__intro">
        <h2>{{ t('stash.title') }}</h2>
        <p class="muted">{{ t('stash.sub') }}</p>
      </div>
      <GnButton size="sm" variant="ghost" data-testid="stash-recover-open" @click="recovering = true">{{ t('stash.recoverOpen') }}</GnButton>
      <GnButton size="sm" :aria-expanded="saving" data-testid="stash-save-open" @click="saving = !saving"><GnIcon name="stash" /> {{ t('stash.saveChanges') }}</GnButton>
    </header>

    <section v-if="saving" class="box st__save" data-testid="stash-save">
      <form @submit.prevent="create">
        <input v-model="form.message" :placeholder="suggestedName" :aria-label="t('stash.nameLabel')" spellcheck="false" data-testid="stash-name" />
        <GnButton v-if="!form.message && changed.length" size="sm" variant="ghost" type="button" class="suggest" data-testid="stash-use-suggest" @click="form.message = suggestedName">{{ t('stash.useSuggest') }}</GnButton>
        <div class="st__opts">
          <label class="chk"><input v-model="form.includeUntracked" type="checkbox" /> {{ t('stash.includeUntracked') }}<GnTooltip :text="t('stash.untrackedTip')" /></label>
          <label class="chk"><input v-model="form.keepIndex" type="checkbox" /> {{ t('stash.keepIndex') }}<GnTooltip :text="t('stash.keepIndexTip')" /></label>
          <button type="button" class="link" @click="showOnly = !showOnly">
            <GnIcon :name="showOnly ? 'chevron-down' : 'chevron-right'" /> {{ t('stash.onlySome') }}{{ only.size ? ` (${only.size})` : '' }}
          </button>
        </div>
        <ul v-if="showOnly" class="files files--pick">
          <li v-for="e in changed" :key="e.path">
            <label><input type="checkbox" :checked="only.has(e.path)" @change="toggleOnly(e.path)" /> {{ e.path }}</label>
          </li>
          <li v-if="!changed.length" class="muted">{{ t('stash.noLocal') }}</li>
        </ul>
        <div class="st__savebtns">
          <GnButton size="sm" type="button" @click="saving = false">{{ t('dlg.cancel') }}</GnButton>
          <GnButton size="sm" variant="primary" type="submit" :disabled="!changed.length">
            {{ only.size ? t('stash.saveN', { n: only.size }) : t('stash.saveAll') }}
          </GnButton>
        </div>
      </form>
    </section>

    <GnAlert v-if="error" :dismiss-label="t('err.closeNote')" @dismiss="error = ''">{{ error }}</GnAlert>
    <LoadError v-if="loadError" :heading="t('stash.loadError')" :error="loadError" :busy="loading" :stale="stashes.length > 0" @retry="load" />
    <p v-if="info" class="ok"><GnIcon name="check" /> {{ info }}</p>

    <div v-if="!loadError || stashes.length" class="st__body">
      <aside class="st__left">
        <h3 class="list-title">{{ t('stash.saved', { n: stashes.length }) }}</h3>
        <input v-if="stashes.length > 3" v-model="filter" type="text" :placeholder="t('stash.filterPh')" :aria-label="t('stash.filterPh')" spellcheck="false" data-testid="stash-filter" />
        <GnEmptyState v-if="!stashes.length && !loading && !loadError" compact icon="stash" :heading="t('stash.emptyTitle')" :text="t('stash.emptyHint')" data-testid="stash-empty">
          <GnButton size="sm" data-testid="stash-empty-save" @click="saving = true"><GnIcon name="stash" /> {{ t('stash.saveChanges') }}</GnButton>
        </GnEmptyState>
        <GnEmptyState v-else-if="!shown.length" compact icon="search" :heading="t('stash.noMatch')" data-testid="stash-nomatch">
          <GnButton size="sm" @click="filter = ''">{{ t('empty.clearFilter') }}</GnButton>
        </GnEmptyState>
        <ul class="list">
          <li v-for="s in shown" :key="s.hash" class="item" :class="{ 'item--on': selected?.hash === s.hash }" :data-selected="selected?.hash === s.hash" data-testid="stash-item" @click="select(s)">
            <div class="item__top">
              <GnIcon name="stash" class="item__icon" />
              <strong class="item__name">{{ s.message }}<GnTooltip :text="s.message" /></strong>
              <GnBadge v-if="!s.named" tone="neutral">WIP</GnBadge>
            </div>
            <div class="muted item__meta" data-testid="stash-meta">{{ s.ref }} · <GnIcon name="git-branch" /> {{ s.branch }} · {{ ago(s) }}<GnTooltip :text="when(s.date)" /></div>
            <div v-if="ageDays(s) > OLD_DAYS" class="item__old" data-testid="stash-old">
              <GnIcon name="history" /> {{ t('stash.oldNote', { n: ageDays(s) }) }}<GnTooltip :text="t('stash.oldTip')" />
            </div>
          </li>
        </ul>
      </aside>

      <section class="st__right" :class="{ box: selected }" data-testid="stash-detail">
        <div v-if="!selected" class="muted placeholder">{{ t('stash.select') }}</div>
        <template v-else>
          <header class="st__head">
            <template v-if="renaming">
              <input v-model="renaming" class="rename" spellcheck="false" @keydown.enter="doRename" @keydown.esc="renaming = ''" />
              <GnButton size="sm" variant="primary" @click="doRename">{{ t('stash.save') }}</GnButton>
              <GnButton size="sm" @click="renaming = ''">{{ t('dlg.cancel') }}</GnButton>
            </template>
            <template v-else>
              <h2>{{ selected.message }}<GnTooltip :text="selected.message" /></h2>
              <div class="st__actions">
                <GnButton size="sm" :variant="saving ? undefined : 'primary'" :disabled="noneChosen" data-testid="stash-apply" @click="applyChosen(false)">
                  <GnIcon name="check" /> {{ partial ? t('stash.applyN', { n: pick.size }) : t('stash.apply') }}<GnTooltip :text="partial ? t('stash.applyNTip') : t('stash.applyKeepTip')" />
                </GnButton>
                <GnButton size="sm" :disabled="partial || noneChosen" data-testid="stash-apply-drop" @click="applyChosen(true)">{{ t('stash.applyDrop') }}<GnTooltip :text="partial ? t('stash.applyDropAllTip') : t('stash.applyDropTip')" /></GnButton>
                <GnButton size="sm" variant="ghost" :aria-expanded="branchOpen" data-testid="stash-branch-open" @click="openBranch"><GnIcon name="git-branch" /> {{ t('stash.pv.branchLabel') }}</GnButton>
                <GnIconButton icon="pencil" size="sm" :label="t('stash.rename')" data-testid="stash-rename" @click="startRename" />
                <GnIconButton icon="trash" size="sm" tone="danger" :label="t('stash.drop')" data-testid="stash-drop" @click="askDrop" />
              </div>
            </template>
          </header>
          <p class="muted st__desc" data-testid="stash-desc">{{ t('stash.desc', { branch: selected.branch, when: ago(selected) }) }}</p>
          <div v-if="branchOpen" class="st__branch">
            <input v-model="newBranch" spellcheck="false" :placeholder="t('stash.pv.branchPh')" :aria-label="t('stash.pv.branchLabel')" data-testid="stash-branch-name" @keydown.enter="toBranch" @keydown.esc="branchOpen = false" />
            <GnButton size="sm" tone="accent" :disabled="!newBranch.trim()" data-testid="stash-branch-go" @click="toBranch">{{ t('stash.pv.toBranch') }}</GnButton>
            <span class="muted">{{ t('stash.pv.branchHint') }}</span>
          </div>

          <div class="st__files">
            <div class="st__filesbar">
              <label class="chk cap"><input type="checkbox" :checked="allPicked" :aria-label="t('stash.pickAll')" @change="pickAll" /> {{ t('stash.nFilesPick', { n: files.length }) }}</label>
            </div>
            <ul class="files">
              <li v-for="f in files" :key="f.path" :class="{ 'files__on': diffFile === f.path }" @click="showDiff(f)">
                <input type="checkbox" :checked="pick.has(f.path)" :aria-label="f.path" @click.stop @change="togglePick(f.path)" />
                <GnBadge :tone="f.status === 'D' ? 'danger' : f.status === 'A' ? 'success' : 'warn'">{{ f.status }}<GnTooltip :text="STATUS[f.status] ? t(STATUS[f.status]!) : f.status" /></GnBadge>
                <span class="files__path">{{ f.path }}<GnTooltip :text="f.path" /></span>
                <GnBadge v-if="f.untracked" tone="warn">{{ t('status.untracked') }}</GnBadge>
              </li>
            </ul>
          </div>
          <pre v-if="diffFile && diffText" class="diff"><template v-for="(l, i) in diffText.split('\n')" :key="i"><span :class="l.startsWith('+') && !l.startsWith('+++') ? 'a' : l.startsWith('-') && !l.startsWith('---') ? 'd' : l.startsWith('@@') ? 'h' : ''">{{ l }}
</span></template></pre>
        </template>
      </section>
    </div>

    <ConfirmDialog
      v-if="confirm"
      :title="confirm.title"
      :lines="confirm.lines"
      :confirm-label="confirm.label"
      :danger="confirm.danger"
      :icon="confirm.icon"
      @confirm="runConfirm"
      @cancel="confirm = null"
    />
    <StashRecoverDialog v-if="recovering" :repo-path="repo.path" @close="recovering = false" @recovered="onRecovered" />
    <GnDialog v-if="preview" width="min(600px, 94vw)" labelledby="stash-prev-title" initial-focus="[data-cancel]" @close="preview = null">
      <div class="pv" data-testid="stash-preview">
        <h3 id="stash-prev-title">{{ t('stash.pv.title', { name: preview.entry.message }) }}</h3>
        <p class="muted">{{ t('stash.pv.files', { n: preview.data.files.length }) }}</p>
        <div v-if="preview.data.localChanges.length" class="pv__box pv__box--bad" role="alert" data-testid="stash-pv-local">
          <strong>{{ t('stash.pv.localTitle') }}</strong>
          <p>{{ t('stash.pv.localBody') }}</p>
          <ul><li v-for="f in preview.data.localChanges" :key="f">{{ f }}</li></ul>
        </div>
        <div v-if="preview.data.untrackedOverwrite.length" class="pv__box pv__box--bad" role="alert" data-testid="stash-pv-untracked">
          <strong>{{ t('stash.pv.untrackedTitle') }}</strong>
          <p>{{ t('stash.pv.untrackedBody') }}</p>
          <ul><li v-for="f in preview.data.untrackedOverwrite" :key="f">{{ f }}</li></ul>
        </div>
        <div v-if="!preview.data.blocked && preview.data.conflicts.length" class="pv__box pv__box--warn" data-testid="stash-pv-conflicts">
          <strong>{{ t('stash.pv.conflictsTitle', { n: preview.data.conflicts.length }) }}</strong>
          <p>{{ t('stash.pv.conflictsBody') }}</p>
          <ul><li v-for="f in preview.data.conflicts" :key="f">{{ f }}</li></ul>
        </div>
        <p v-if="!preview.data.blocked && !preview.data.conflicts.length && preview.data.baseMoved" class="pv__ok" data-testid="stash-pv-clean">{{ t('stash.pv.movedClean') }}</p>
        <div class="pv__branch">
          <label for="stash-pv-branch">{{ t('stash.pv.branchLabel') }}</label>
          <input id="stash-pv-branch" v-model="newBranch" spellcheck="false" :placeholder="t('stash.pv.branchPh')" data-testid="stash-pv-branch" @keydown.enter="toBranch" />
          <GnButton size="sm" :disabled="!newBranch.trim()" data-testid="stash-pv-tobranch" @click="toBranch">{{ t('stash.pv.toBranch') }}</GnButton>
        </div>
        <p class="muted">{{ t('stash.pv.branchHint') }}</p>
        <div class="pv__btns">
          <GnButton data-cancel @click="preview = null">{{ t('dlg.cancel') }}</GnButton>
          <GnButton data-testid="stash-pv-only" @click="onlyFiles">{{ t('stash.pv.only') }}</GnButton>
          <GnButton :disabled="preview.data.blocked" data-testid="stash-pv-keep" @click="doApply(preview.entry, false)">{{ t('stash.applyKeep') }}</GnButton>
          <GnButton tone="accent" :disabled="preview.data.blocked" data-testid="stash-pv-apply" @click="doApply(preview.entry, true)">{{ t('stash.applyDrop') }}</GnButton>
        </div>
      </div>
    </GnDialog>
  </div>
</template>

<style scoped lang="scss">
.st {
  display: flex; flex-direction: column; gap: 12px; height: 100%; padding: 16px 20px; overflow: auto;
  &__top { display: flex; align-items: flex-start; gap: 8px; }
  &__intro { flex: 1; min-width: 0; h2 { margin: 0; font-size: 16px; } p { margin: 2px 0 0; } }
  &__save { padding: 12px 14px; form { display: grid; gap: 8px; } }
  &__opts { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 16px; }
  &__savebtns { display: flex; justify-content: flex-end; gap: 8px; }
  &__body { display: grid; grid-template-columns: minmax(260px, 360px) minmax(0, 1fr); gap: 14px; align-items: start; }
  &__left { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
  &__right { display: flex; flex-direction: column; gap: 10px; min-width: 0; &.box { padding: 14px 16px; } }
  &__head { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; h2 { margin: 0; font-size: 14px; flex: 1; min-width: 160px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } }
  &__actions { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; }
  &__desc { margin: 0; }
  &__branch { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; font-size: 12px; input { flex: 1; min-width: 180px; } }
  &__filesbar { display: flex; justify-content: space-between; align-items: center; padding: 4px 0; }
}
h3 { margin: 0 0 8px; font-size: 13px; }
.list-title { margin: 0; font-size: 11px; font-weight: 600; letter-spacing: 0.06em; text-transform: uppercase; color: var(--gn-muted); }
.cap { font-size: 11px; font-weight: 600; letter-spacing: 0.06em; text-transform: uppercase; color: var(--gn-muted); }
.suggest { justify-self: start; }
.pv {
  padding: 18px 20px; display: flex; flex-direction: column; gap: 8px;
  h3 { margin: 0; font-size: 15px; overflow-wrap: anywhere; }
  p { margin: 0; }
  &__box { border: 1px solid var(--gn-border); border-radius: var(--gn-radius); padding: 8px 10px; font-size: 12px; ul { margin: 4px 0 0; padding-left: 18px; font-family: var(--gn-mono); max-height: 120px; overflow: auto; } }
  &__box--bad { border-color: var(--gn-danger); }
  &__box--warn { border-color: var(--gn-warn); }
  &__ok { color: var(--gn-success); font-size: 12px; }
  &__branch { display: flex; align-items: center; gap: 8px; font-size: 12px; input { flex: 1; } }
  &__btns { display: flex; justify-content: flex-end; flex-wrap: wrap; gap: 8px; margin-top: 6px; }
}
.box { border: 1px solid var(--gn-border); border-radius: var(--gn-radius); background: var(--gn-surface); }
.chk { display: flex; align-items: center; gap: 6px; font-size: 12px; }
.link { background: none; border: none; color: var(--gn-accent); font: inherit; font-size: 12px; text-align: left; cursor: pointer; padding: 0; }
.list { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
.item {
  padding: 10px 12px; border: 1px solid var(--gn-border); border-radius: var(--gn-radius); cursor: pointer; background: var(--gn-surface);
  &:not(.item--on):hover { background: var(--gn-surface-2); }
  &--on { border-color: var(--gn-accent); background: color-mix(in srgb, var(--gn-accent) 10%, var(--gn-surface)); }
  &__top { display: flex; align-items: center; gap: 8px; }
  &__icon { flex: none; color: var(--gn-muted); }
  &__name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  &__meta { font-size: 11.5px; margin-top: 4px; font-family: var(--gn-mono); }
  &__old {
    display: flex; align-items: center; gap: 6px; margin-top: 8px; padding: 3px 8px; border-radius: var(--gn-radius); font-size: 11.5px;
    color: var(--gn-warn); background: color-mix(in srgb, var(--gn-warn) 14%, transparent);
  }
}
.files {
  list-style: none; margin: 0; padding: 0; max-height: 260px; overflow: auto;
  li { display: flex; align-items: center; gap: 8px; padding: 4px 6px; border-radius: var(--gn-radius); cursor: pointer; font-size: 12px; &:hover { background: var(--gn-surface-2); } }
  &__on { background: color-mix(in srgb, var(--gn-accent) 15%, transparent); }
  &__path { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-family: var(--gn-mono); }
  &--pick { max-height: 160px; border: 1px solid var(--gn-border); border-radius: var(--gn-radius); }
}
.diff { margin: 0; padding: 10px 12px; border: 1px solid var(--gn-border); border-radius: var(--gn-radius); background: var(--gn-bg); font-family: var(--gn-mono); font-size: 12px; overflow: auto; max-height: 360px; .a { color: var(--gn-success); } .d { color: var(--gn-danger); } .h { color: var(--gn-accent); } }
.rename { flex: 1; }
.muted { color: var(--gn-muted); font-size: 12px; }
.err { color: var(--gn-danger); margin: 0; }
.ok { color: var(--gn-success); margin: 0; }
.placeholder { padding: 40px; text-align: center; }
</style>
