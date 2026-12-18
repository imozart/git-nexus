<script setup lang="ts">
// Comparar duas revisões (#295): base e alvo (branch, tag, hash ou HEAD~3, validados no núcleo), "desde o ancestral comum" ou "entre os dois estados", e o resultado em três abas:
// Commits (o que o alvo tem a mais e a menos, cada um abrindo o detalhe), Arquivos (estado, renomeação e contagem) e Diff (o do arquivo escolhido). Revisão inválida vira texto, sem lançar.
// Ações (#344): cherry-pick dos commits escolhidos entre os "a mais" (uma sequência só do git) e "Criar PR/MR" do alvo para a base.
// Estilo novo (#413): cabeçalho numa linha (base → alvo, inverter, as ações à direita), resumo em selos (a mais, a menos, arquivos e o conflito previsto ao
// trazer o alvo para a base) e os commits "a mais" numa lista com caixa de marcar e "marcar todos" no título do grupo.
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import { GnAlert, GnBadge, GnButton, GnIcon, GnIconButton, GnSegmented, GnTabs, GnTooltip } from '@git-nexus/ui-kit';
import type { CommitInfo, CompareMode, CompareResult, ConflictPreview, RepositoryMeta } from '@git-nexus/git-core/pure';
import { api, errMsg } from '../api';
import { t } from '../i18n';
import { changeRequestRefs, commitsMarkdown, pickOrder, swapped, type BranchNames } from '../commit-detail-core';
import { agoText } from '../sync';
import { avatarOf } from '../graph-core';
import ChangeRequestDialog from './ChangeRequestDialog.vue';
import ComboBox from './ComboBox.vue';
import ConfirmDialog from './ConfirmDialog.vue';
import ConflictForecast from './ConflictForecast.vue';
import CommitDetailPane from './CommitDetailPane.vue';
import CommitFiles from './CommitFiles.vue';
import DiffPre from './DiffPre.vue';

const props = defineProps<{ repo: RepositoryMeta; base: string; target: string }>();
const emit = defineEmits<{
  close: [];
  'cherry-pick': [hash: string, subject: string];
  revert: [hash: string, subject: string];
  'file-at': [hash: string, path: string];
  'file-history': [path: string];
  blame: [path: string];
  /** O repositório mudou (cherry-pick de vários): as telas recarregam. */
  changed: [];
  /** O cherry-pick de vários parou por conflitos: leva a pessoa até eles. */
  conflict: [];
}>();

const base = ref(props.base);
const target = ref(props.target);
const mode = ref<CompareMode>('three');
const result = ref<Extract<CompareResult, { ok: true }> | null>(null);
const error = ref('');
const busy = ref(false);
const tab = ref<'commits' | 'files' | 'diff'>('commits');
const picked = ref<CommitInfo | null>(null);
const file = ref('');
const diffText = ref('');
const note = ref('');
let gen = 0;

const options = ref<string[]>([]);
const names = ref<BranchNames>({ locals: [], remotes: [], current: null });
/** Provedor do remoto com conta conectada (GitHub ou GitLab): sem isso não há "Criar PR/MR". */
const host = ref<'github' | 'gitlab' | null>(null);
onMounted(async () => {
  try {
    const l = await api.listBranches(props.repo.path);
    options.value = [...new Set(['HEAD', ...l.locals.map((x) => x.name), ...l.remotes.map((x) => x.name), ...l.tags])];
    names.value = { locals: l.locals.map((x) => x.name), remotes: l.remotes.map((x) => x.name), current: l.current || null };
  } catch {
    options.value = ['HEAD'];
  }
  if (base.value && target.value) void run();
  api
    .hostingInfo(props.repo.path)
    .then((i) => (host.value = i.supported && i.hasToken && i.kind ? i.kind : null))
    .catch(() => undefined);
});

const modeOptions = computed(() => [
  { value: 'three', label: t('cmp.mode.three') },
  { value: 'two', label: t('cmp.mode.two') },
]);
const modeHelp = computed(() => t(mode.value === 'three' ? 'cmp.help.three' : 'cmp.help.two'));
const tabs = computed(() => [
  { id: 'commits', title: result.value ? t('cmp.tab.commitsN', { a: result.value.aheadCount, b: result.value.behindCount }) : t('cmp.tab.commits') },
  { id: 'files', title: result.value ? t('cmp.tab.filesN', { n: result.value.filesTotal }) : t('cmp.tab.files') },
  { id: 'diff', title: t('cmp.tab.diff') },
]);

async function run(): Promise<void> {
  const mine = ++gen;
  error.value = '';
  note.value = '';
  busy.value = true;
  try {
    const r = await api.compareRevisions(props.repo.path, base.value, target.value, mode.value);
    if (mine !== gen) return;
    if (!r.ok) {
      result.value = null;
      error.value = t(r.error.code === 'notFound' ? 'cmp.err.notFound' : 'cmp.err.bad', { v: r.error.value });
      return;
    }
    result.value = r;
    ran.value = { base: base.value.trim(), target: target.value.trim() };
    void forecast(mine);
    chosen.clear();
    pickNote.value = null;
    picked.value = null;
    file.value = '';
    diffText.value = '';
    if (tab.value === 'diff') tab.value = 'files';
  } catch (e) {
    if (mine === gen) error.value = errMsg(e);
  } finally {
    if (mine === gen) busy.value = false;
  }
}
watch(mode, () => result.value && void run());

function swap(): void {
  const s = swapped(base.value, target.value);
  base.value = s.base;
  target.value = s.target;
  if (base.value && target.value) void run();
}

async function openFile(path: string): Promise<void> {
  const r = result.value;
  if (!r) return;
  file.value = path;
  tab.value = 'diff';
  const f = r.files.find((x) => x.path === path);
  diffText.value = '';
  try {
    const text = await api.getCompareFileDiff(props.repo.path, r.baseHash, r.targetHash, r.mode, path, f?.oldPath);
    if (file.value === path) diffText.value = text;
  } catch (e) {
    error.value = errMsg(e);
  }
}
function navFile(dir: 1 | -1): void {
  const list = result.value?.files.map((f) => f.path) ?? [];
  const i = list.indexOf(file.value);
  const to = list[i < 0 ? (dir === 1 ? 0 : list.length - 1) : i + dir];
  if (to) void openFile(to);
}

async function copyList(): Promise<void> {
  const r = result.value;
  if (!r) return;
  await api.copyText(commitsMarkdown(r.ahead));
  note.value = t('cmp.copied');
  setTimeout(() => (note.value = ''), 2500);
}
// --- cherry-pick dos escolhidos (#344) ------------------------------------------------------------------------------------------------------------------------------------
const chosen = reactive(new Set<string>());
const toggleChosen = (h: string): void => void (chosen.has(h) ? chosen.delete(h) : chosen.add(h));
const allChosen = computed(() => !!result.value?.ahead.length && result.value.ahead.every((c) => chosen.has(c.hash)));
function chooseAll(): void {
  if (allChosen.value) chosen.clear();
  else for (const c of result.value?.ahead ?? []) chosen.add(c.hash);
}
const askPick = ref(false);
const pickList = computed(() => pickOrder(result.value?.ahead ?? [], chosen));
const PICK_SHOWN = 8;
const pickLines = computed(() => [
  ...pickList.value.slice(0, PICK_SHOWN).map((c) => `${c.shortHash} — ${c.subject}`),
  ...(pickList.value.length > PICK_SHOWN ? [t('cmp.pick.more', { n: pickList.value.length - PICK_SHOWN })] : []),
  t('cmp.pick.body', { cur: names.value.current ?? 'HEAD' }),
]);
const pickBusy = ref(false);
const pickNote = ref<{ ok: boolean; text: string } | null>(null);
async function runPick(): Promise<void> {
  askPick.value = false;
  const list = pickList.value;
  if (!list.length) return;
  pickBusy.value = true;
  pickNote.value = null;
  try {
    const r = await api.cherryPickCommits(props.repo.path, list.map((c) => c.hash));
    pickNote.value = { ok: r.ok, text: r.message };
    emit('changed');
    if (r.conflicted) emit('conflict');
    else if (r.ok) chosen.clear();
  } catch (e) {
    pickNote.value = { ok: false, text: errMsg(e) };
  } finally {
    pickBusy.value = false;
  }
}

// --- criar PR/MR do alvo para a base (#344) --------------------------------------------------------------------------------------------------------------------------------
/** As revisões da última comparação que deu certo (o que está nos campos pode já ter mudado). */
const ran = ref<{ base: string; target: string } | null>(null);
const crRefs = computed(() => (ran.value ? changeRequestRefs(ran.value.base, ran.value.target, names.value) : null));
const crOpen = ref(false);
const crLabel = computed(() => t('hp.createCr', { cr: host.value === 'gitlab' ? 'MR' : 'PR' }));

// --- conflito previsto ao trazer o alvo para a base (o `git merge-tree` do núcleo; nada muda no repositório) ------------------------------------------------------------
const preview = ref<ConflictPreview | 'loading' | null>(null);
async function forecast(mine: number): Promise<void> {
  const r = ran.value;
  if (!r || !result.value?.aheadCount || !result.value.mergeBase) return void (preview.value = null);
  preview.value = 'loading';
  try {
    const p = await api.predictConflicts(props.repo.path, { op: 'merge', target: r.target, ours: r.base });
    if (mine === gen) preview.value = p;
  } catch {
    if (mine === gen) preview.value = null;
  }
}
onBeforeUnmount(() => {
  if (preview.value === 'loading') void api.stopPredictConflicts(props.repo.path).catch(() => undefined);
});
const previewBadge = computed<{ tone: 'success' | 'warn' | 'neutral'; text: string } | null>(() => {
  const p = preview.value;
  if (!p) return null;
  if (p === 'loading') return { tone: 'neutral', text: t('cmp.fc.loading') };
  if (p.state === 'clean') return { tone: 'success', text: t('cmp.fc.clean') };
  if (p.state === 'conflict') return { tone: 'warn', text: t('cmp.fc.conflict', { n: p.files.length }) };
  return { tone: 'neutral', text: t('cmp.fc.unknown') };
});
const someChosen = computed(() => chosen.size > 0 && !allChosen.value);
const avatarStyle = (c: CommitInfo) => ({ background: `hsl(${avatarOf(c.author, c.authorEmail).hue} 52% 36%)` });

const same = computed(() => !!result.value && !result.value.aheadCount && !result.value.behindCount && !result.value.filesTotal);
</script>

<template>
  <section class="cmp" :aria-label="t('cmp.title')" data-testid="cmp">
    <!-- cabeçalho numa linha: base → alvo, inverter e, à direita, as ações da comparação -->
    <form class="cmp__head" @submit.prevent="run">
      <GnIcon name="compare" class="cmp__ic" />
      <strong class="cmp__title">{{ t('cmp.titleShort') }}</strong>
      <ComboBox v-model="base" class="cmp__rev" searchable :options="options" :placeholder="t('cmp.base')" :aria-label="t('cmp.base')" mono data-testid="cmp-base" @commit="run" />
      <GnIcon name="arrow-right" class="cmp__arrow" />
      <ComboBox v-model="target" class="cmp__rev" searchable :options="options" :placeholder="t('cmp.target')" :aria-label="t('cmp.target')" mono data-testid="cmp-target" @commit="run" />
      <GnIconButton icon="arrows-swap" :label="t('cmp.swap')" :title="t('cmp.swapTip')" data-testid="cmp-swap" @click="swap" />
      <GnButton type="submit" size="sm" variant="ghost" :disabled="busy || !base.trim() || !target.trim()" data-testid="cmp-go">{{ t('cmp.go') }}</GnButton>
      <span class="spacer" />
      <GnButton v-if="result?.ahead.length" size="sm" :disabled="!chosen.size || pickBusy" data-testid="cmp-pick-run" @click="askPick = true">
        <GnIcon name="cherry-pick" />{{ t('cmp.pick.run', { n: chosen.size }) }}<GnTooltip :text="t('cmp.pick.runTip')" />
      </GnButton>
      <GnButton v-if="host && result" size="sm" variant="primary" :disabled="!crRefs" data-testid="cmp-cr" @click="crOpen = true">
        <GnIcon name="pull-request" />{{ crLabel }}<GnTooltip :text="crRefs ? t('cmp.crTip', { head: crRefs.head, base: crRefs.base }) : t('cmp.crOff')" />
      </GnButton>
      <GnIconButton icon="x" :label="t('cmp.close')" data-testid="cmp-close" @click="emit('close')" />
    </form>
    <div class="cmp__mode">
      <GnSegmented v-model="mode" :options="modeOptions" :aria-label="t('cmp.mode')" data-testid="cmp-mode" />
      <span class="muted" data-testid="cmp-help">{{ modeHelp }}</span>
    </div>
    <GnAlert v-if="error" data-testid="cmp-error" :dismiss-label="t('err.closeNote')" @dismiss="error = ''">{{ error }}</GnAlert>
    <p v-if="busy" class="muted" role="status">{{ t('cd.loading') }}</p>

    <template v-if="result">
      <!-- o resumo em selos: a mais, a menos, arquivos e o conflito previsto -->
      <div class="cmp__sum" role="status" data-testid="cmp-summary">
        <GnBadge tone="success" icon="arrow-up" data-testid="cmp-ahead">{{ t('cmp.sum.ahead', { n: result.aheadCount }) }}</GnBadge>
        <GnBadge tone="warn" icon="arrow-down" data-testid="cmp-behind">{{ t('cmp.sum.behind', { n: result.behindCount }) }}</GnBadge>
        <GnBadge icon="file" data-testid="cmp-files">{{ t('cmp.sum.files', { n: result.filesTotal }) }}</GnBadge>
        <GnBadge v-if="previewBadge" :tone="previewBadge.tone" :icon="previewBadge.tone === 'success' ? 'success' : previewBadge.tone === 'warn' ? 'alert' : 'info'" data-testid="cmp-forecast">{{ previewBadge.text }}<GnTooltip :text="t('cmp.fc.tip', { target: ran?.target ?? '', base: ran?.base ?? '' })" /></GnBadge>
        <span class="muted cmp__base">{{ result.mergeBase ? t('cmp.mergeBase', { hash: result.mergeBase.slice(0, 7) }) : t('cmp.noBase') }}</span>
        <GnButton size="sm" variant="ghost" data-testid="cmp-copy" @click="copyList"><GnIcon name="copy" />{{ t('cmp.copy') }}</GnButton>
        <span v-if="note" class="ok">{{ note }}</span>
        <span v-if="pickNote" :class="pickNote.ok ? 'ok' : 'err'" data-testid="cmp-pick-note">{{ pickNote.text }}</span>
      </div>
      <p v-if="same" class="muted" data-testid="cmp-same">{{ t('cmp.same') }}</p>
      <GnTabs v-model="tab" :tabs="tabs" data-testid="cmp-tabs" />

      <div v-if="tab === 'commits'" class="cmp__commits" role="tabpanel">
        <div class="cmp__lists">
          <section v-for="g in [{ id: 'ahead', list: result.ahead, n: result.aheadCount }, { id: 'behind', list: result.behind, n: result.behindCount }]" :key="g.id" class="cmp__grp">
            <h4 class="cmp__gh" :data-testid="`cmp-${g.id}-title`">
              <input
                v-if="g.id === 'ahead' && g.list.length"
                type="checkbox"
                :checked="allChosen"
                :indeterminate="someChosen"
                :aria-label="allChosen ? t('cmp.pick.none') : t('cmp.pick.all')"
                data-testid="cmp-pick-all"
                @change="chooseAll"
              />
              <span>{{ t(g.id === 'ahead' ? 'cmp.aheadIn' : 'cmp.behindIn', { n: g.n, ref: ran?.target ?? target }) }}</span>
            </h4>
            <p v-if="g.n > g.list.length" class="muted cmp__gp">{{ t('cmp.commitsCut', { n: g.list.length, total: g.n }) }}</p>
            <p v-if="!g.list.length" class="muted cmp__gp">{{ t('cmp.noCommits') }}</p>
            <ul v-else class="cmp__ul" :aria-label="t(g.id === 'ahead' ? 'cmp.ahead' : 'cmp.behind', { n: g.n })">
              <li v-for="c in g.list" :key="c.hash" :class="{ on: picked?.hash === c.hash, pick: g.id === 'ahead' }" :data-testid="`cmp-${g.id}-row`" :data-hash="c.hash" tabindex="0" @click="picked = c" @keydown.enter="picked = c">
                <input v-if="g.id === 'ahead'" type="checkbox" :checked="chosen.has(c.hash)" :aria-label="t('cmp.pick.choose', { hash: c.shortHash })" data-testid="cmp-pick" @click.stop="toggleChosen(c.hash)" @keydown.enter.stop />
                <span class="cmp__sub">{{ c.subject }}<GnTooltip :text="`${c.shortHash} · ${c.author}`" /></span>
                <span class="avatar" :style="avatarStyle(c)" aria-hidden="true">{{ avatarOf(c.author, c.authorEmail).initials }}</span>
                <span class="muted cmp__who">{{ agoText(c.date * 1000) }}</span>
              </li>
            </ul>
          </section>
        </div>
        <CommitDetailPane
          v-if="picked"
          :repo="repo"
          :commit="picked"
          limited
          class="cmp__detail"
          @jump="(h: string) => (picked = [...result!.ahead, ...result!.behind].find((c) => c.hash === h) ?? picked)"
          @cherry-pick="emit('cherry-pick', picked!.hash, picked!.subject)"
          @revert="emit('revert', picked!.hash, picked!.subject)"
          @file-at="(p: string) => emit('file-at', picked!.hash, p)"
          @file-history="(p: string) => emit('file-history', p)"
          @blame="(p: string) => emit('blame', p)"
          @error="(m: string) => (error = m)"
          @copy-hash="api.copyText(picked!.hash)"
        />
      </div>

      <div v-else-if="tab === 'files'" class="cmp__files" role="tabpanel">
        <p v-if="result.filesTruncated" class="muted" role="status">{{ t('cmp.filesCut', { n: result.files.length, total: result.filesTotal }) }}</p>
        <CommitFiles :files="result.files" :selected="file" @select="openFile" />
      </div>

      <div v-else class="cmp__diff" role="tabpanel">
        <p v-if="!file" class="muted">{{ t('cmp.pickFile') }}</p>
        <template v-else>
          <div class="cmp__nav">
            <GnButton size="sm" data-testid="cmp-back" @click="tab = 'files'">{{ t('cmp.backFiles') }}</GnButton>
            <strong class="mono">{{ file }}</strong>
          </div>
          <DiffPre :text="diffText" :label="t('cd.diffOf', { file })" testid="cmp-diff" @nav-file="navFile" />
        </template>
      </div>
    </template>
    <ConfirmDialog v-if="askPick" :title="t('cmp.pick.title', { n: pickList.length })" :lines="pickLines" :confirm-label="t('gv.cherryPick')" @confirm="runPick" @cancel="askPick = false">
      <ConflictForecast :repo-path="repo.path" :request="{ op: 'cherry-pick', commits: pickList.map((c) => c.hash) }" />
    </ConfirmDialog>
    <ChangeRequestDialog v-if="crOpen && crRefs && host" :repo="repo" :base="crRefs.base" :head="crRefs.head" :kind="host" @close="crOpen = false" />
  </section>
</template>

<style scoped lang="scss">
.cmp {
  display: flex; flex-direction: column; gap: 10px; flex: 1; min-width: 0; min-height: 0; overflow: auto; padding: 10px 14px;
  &__head { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 8px; }
  &__ic { width: 16px; height: 16px; color: var(--gn-muted); }
  &__title { margin-right: 4px; }
  &__head &__rev { flex: 0 1 210px; min-width: 120px; width: 210px; } // mais específico que o `.cbx--field` (flex: 1) do ComboBox
  &__arrow { width: 14px; height: 14px; color: var(--gn-muted); }
  &__mode { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; font-size: 12px; }
  &__sum { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 8px; font-size: 12.5px; }
  &__base { font-size: 12px; }
  &__commits { display: flex; flex-wrap: wrap; gap: 14px; min-height: 0; }
  &__lists { flex: 1; min-width: 320px; display: grid; gap: 12px; align-content: start; }
  // cada grupo é um cartão discreto: o título em letra de rótulo, com "marcar todos" na caixa do título
  &__grp { border: 1px solid var(--gn-border); border-radius: var(--gn-radius); overflow: hidden; }
  &__gh { display: flex; align-items: center; gap: 8px; margin: 0; padding: 6px 10px; font-size: var(--gn-fs-detail); font-weight: var(--gn-fw-label); text-transform: uppercase; letter-spacing: 0.04em; color: var(--gn-muted); background: var(--gn-surface-2); }
  &__gp { margin: 0; padding: 8px 10px; font-size: 12px; }
  &__detail { flex: 1; min-width: 320px; border: 1px solid var(--gn-border); border-radius: var(--gn-radius); max-height: 70vh; }
  &__ul { list-style: none; margin: 0; padding: 0; li { display: grid; grid-template-columns: 1fr auto auto; gap: 8px; align-items: center; padding: 6px 10px; font-size: 12.5px; border-top: 1px solid var(--gn-border); cursor: pointer; outline: none; &:hover { background: var(--gn-surface-2); } &.on { background: color-mix(in srgb, var(--gn-accent) 14%, transparent); } &:focus-visible { box-shadow: inset 0 0 0 2px var(--gn-accent); } } }
  &__ul li.pick { grid-template-columns: auto 1fr auto auto; }
  &__sub { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  &__who { font-size: 11.5px; white-space: nowrap; }
  &__nav { display: flex; align-items: center; gap: 10px; }
}
.avatar { display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; width: 18px; height: 18px; border-radius: 50%; font-size: 9px; font-weight: 700; color: var(--gn-on-accent); }
.spacer { flex: 1; }
.muted { color: var(--gn-muted); }
.ok { color: var(--gn-success); font-size: 12px; }
.err { color: var(--gn-danger); margin: 0; font-size: 12.5px; }
.mono { font-family: var(--gn-mono); font-size: 12px; }
</style>
