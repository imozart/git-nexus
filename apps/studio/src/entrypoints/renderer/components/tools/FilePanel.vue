<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { GnAlert, GnBadge, GnEmptyState, GnIcon, GnIconButton, GnSegmented, GnTooltip } from '@git-nexus/ui-kit';
import LoadError from '../LoadError.vue';
import type { BlameLine, CommitInfo, RepositoryMeta } from '@git-nexus/git-core/pure';
import { api, errMsg } from '../../api';
import { useWorkspaceStore } from '../../stores/workspace';
import ComboBox from '../ComboBox.vue';
import { avatarOf } from '../../graph-core';
import { agoText } from '../../sync';
import { dateLocale, t } from '../../i18n';

const props = defineProps<{ repo: RepositoryMeta }>();
const ws = useWorkspaceStore();

const tracked = ref<string[]>([]);
const file = ref('');
/** Blame: quem mudou cada linha (na versão escolhida à esquerda). Diff: o que o commit escolhido mudou neste arquivo. */
const mode = ref<'blame' | 'diff'>('blame');
const modeOptions = computed(() => [
  { value: 'blame' as const, label: t('gv.blame') },
  { value: 'diff' as const, label: t('fp.diff') },
]);
const history = ref<CommitInfo[]>([]);
const blame = ref<BlameLine[]>([]);
/** O commit escolhido na lista; '' é a versão atual do arquivo. */
const selectedHash = ref('');
const diffText = ref('');
const error = ref('');
const loadError = ref('');
const loading = ref(false);

const fmtDateTime = (s: number) => new Date(s * 1000).toLocaleString(dateLocale.value);
const ago = (s: number) => agoText(s * 1000);
const UNCOMMITTED = /^0+$/;
const avatar = (name: string, email?: string) => {
  const a = avatarOf(name, email);
  return { initials: a.initials, style: { background: `hsl(${a.hue} 52% 36%)` } };
};

/** O commit do diff: o escolhido, ou o mais recente que mudou o arquivo. */
const diffHash = computed(() => selectedHash.value || history.value[0]?.hash || '');
const selectedInfo = computed(() => history.value.find((c) => c.hash === selectedHash.value) ?? null);
const diffInfo = computed(() => history.value.find((c) => c.hash === diffHash.value) ?? null);

async function loadBlame(): Promise<void> {
  const f = file.value.trim();
  if (!f) return;
  blame.value = await api.getBlame(props.repo.path, f, selectedHash.value || undefined);
}
async function loadDiff(): Promise<void> {
  const f = file.value.trim();
  diffText.value = f && diffHash.value ? await api.getCommitFileDiff(props.repo.path, diffHash.value, f).catch((e) => errMsg(e)) : '';
}

async function load(): Promise<void> {
  const f = file.value.trim();
  error.value = loadError.value = '';
  selectedHash.value = '';
  diffText.value = '';
  if (!f) {
    history.value = [];
    blame.value = [];
    return;
  }
  loading.value = true;
  try {
    history.value = await api.getFileHistory(props.repo.path, f, 300);
    await (mode.value === 'blame' ? loadBlame() : loadDiff());
  } catch (e) {
    loadError.value = errMsg(e);
    blame.value = [];
  } finally {
    loading.value = false;
  }
}

/** Escolher na lista: o blame passa a ser o do arquivo naquele commit, e o diff, o que ele mudou. */
async function pickCommit(hash: string): Promise<void> {
  if (UNCOMMITTED.test(hash)) return;
  selectedHash.value = hash;
  error.value = '';
  try {
    await (mode.value === 'blame' ? loadBlame() : loadDiff());
  } catch (e) {
    error.value = errMsg(e);
  }
}
/** O hash de um trecho do blame abre o que aquele commit mudou. */
async function showCommit(hash: string): Promise<void> {
  if (UNCOMMITTED.test(hash)) return;
  selectedHash.value = hash;
  mode.value = 'diff';
}

/** Blame: os dados do commit só na primeira linha de cada trecho contínuo, e o tom pela idade (mais escuro = mudou há mais tempo). */
const rows = computed(() => {
  const dates = blame.value.filter((b) => !UNCOMMITTED.test(b.hash)).map((b) => b.date);
  const newest = Math.max(...dates, 0);
  const oldest = Math.min(...dates, newest);
  const span = Math.max(1, newest - oldest);
  return blame.value.map((b, i) => {
    const wip = UNCOMMITTED.test(b.hash);
    return { b, wip, first: i === 0 || blame.value[i - 1]!.hash !== b.hash, tone: wip ? 1 : 1 - (0.78 * (newest - b.date)) / span };
  });
});

function onKey(e: KeyboardEvent): void {
  const items = [...(e.currentTarget as HTMLElement).querySelectorAll<HTMLElement>('[data-rev]')];
  const i = items.indexOf(document.activeElement as HTMLElement);
  const next = e.key === 'ArrowDown' ? i + 1 : e.key === 'ArrowUp' ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1 : -2;
  if (next === -2 || !items[next]) return;
  e.preventDefault();
  items[next]!.focus();
  items[next]!.click();
}

function applyTarget(): void {
  const tg = ws.toolsTarget;
  if (tg && tg.repoId === props.repo.id && tg.section === 'file') {
    if (tg.file) file.value = tg.file;
    // "Histórico do arquivo" abre o diff do commit mais recente; a lista de commits fica sempre à esquerda
    if (tg.mode === 'blame') mode.value = 'blame';
    else if (tg.mode === 'history') mode.value = 'diff';
  }
}

watch(() => ws.toolsTarget, () => { applyTarget(); void load(); });
watch(mode, async () => {
  error.value = '';
  try {
    await (mode.value === 'blame' ? loadBlame() : loadDiff());
  } catch (e) {
    error.value = errMsg(e);
  }
});
watch(() => ws.versions[props.repo.id], load);
onMounted(async () => {
  applyTarget();
  tracked.value = await api.listTrackedFiles(props.repo.path).catch(() => []);
  await load();
});
</script>

<template>
  <div class="fp">
    <header class="fp__head">
      <div class="fp__title">
        <h2 data-testid="fp-title">{{ file.trim() || t('fp.title') }}<GnTooltip v-if="file.trim()" :text="file.trim()" /></h2>
        <p class="muted">{{ t('fp.sub') }}</p>
      </div>
      <!-- Combobox com busca: mostra só os primeiros resultados (o <datalist> nativo criava um item por arquivo e travava o app em repositórios grandes) -->
      <ComboBox v-model="file" class="fp__file" searchable mono :options="tracked" :placeholder="t('fp.filePh')" :aria-label="t('fp.filePh')" @commit="load" />
      <GnIconButton icon="refresh" :label="t('rv.refresh')" :disabled="loading || !file.trim()" data-testid="fp-refresh" @click="load" />
    </header>

    <GnAlert v-if="error" :dismiss-label="t('err.closeNote')" @dismiss="error = ''">{{ error }}</GnAlert>
    <LoadError v-if="loadError" :heading="t('fp.loadError')" :error="loadError" :busy="loading" @retry="load" />
    <GnEmptyState v-else-if="!file.trim()" icon="file" :heading="t('fp.introTitle')" :text="t('fp.intro')" data-testid="fp-intro" />

    <div v-if="file.trim() && !loadError" class="fp__body">
      <!-- os commits que mudaram o arquivo -->
      <section class="box fp__commits" data-testid="fp-commits">
        <h3 class="fp__cap">{{ t('fp.commitsTitle') }} <GnBadge tone="neutral" data-testid="fp-count">{{ history.length }}</GnBadge></h3>
        <div class="clist" role="listbox" :aria-label="t('fp.commitsTitle')" @keydown="onKey">
          <div class="crow" :class="{ on: !selectedHash }" role="option" :tabindex="!selectedHash ? 0 : -1" :aria-selected="!selectedHash" data-rev="" data-testid="fp-rev" @click="pickCommit('')">
            <GnIcon name="file" class="crow__cur" />
            <span class="crow__sub">{{ t('fp.current') }}</span>
          </div>
          <div
            v-for="c in history"
            :key="c.hash"
            class="crow"
            :class="{ on: selectedHash === c.hash }"
            role="option"
            :aria-selected="selectedHash === c.hash"
            :tabindex="selectedHash === c.hash ? 0 : -1"
            :data-rev="c.hash"
            data-testid="fp-rev"
            @click="pickCommit(c.hash)"
          >
            <span class="avatar" :style="avatar(c.author, c.authorEmail).style" aria-hidden="true">{{ avatar(c.author, c.authorEmail).initials }}</span>
            <span class="crow__sub">{{ c.subject }}</span>
            <span class="muted crow__age">{{ ago(c.date) }}</span>
            <GnTooltip :text="`${c.subject}\n${c.author} · ${fmtDateTime(c.date)} · ${c.shortHash}`" />
          </div>
        </div>
        <p v-if="!history.length && !loading" class="muted">{{ t('fp.noCommits') }}</p>
      </section>

      <section class="box fp__view">
        <div class="fp__viewbar">
          <GnSegmented v-model="mode" :options="modeOptions" :aria-label="t('fp.modeAria')" />
          <span v-if="mode === 'blame' && selectedInfo" class="muted fp__at" data-testid="fp-at">{{ t('fp.at', { hash: selectedInfo.shortHash, when: ago(selectedInfo.date) }) }}</span>
          <span v-if="mode === 'diff' && diffInfo" class="muted fp__at" data-testid="fp-at">{{ diffInfo.shortHash }} · {{ diffInfo.subject }}</span>
          <span v-if="mode === 'blame'" class="muted fp__legend">{{ t('fp.legend') }}</span>
        </div>

        <div v-if="mode === 'blame'" class="blame" data-testid="fp-blame">
          <div v-for="r in rows" :key="r.b.line" class="brow" :class="{ first: r.first, wip: r.wip }" :data-hash="r.b.shortHash">
            <span class="brow__who">
              <span v-if="r.first && !r.wip" class="brow__commit" role="button" tabindex="0" data-testid="fp-blame-commit" @click="showCommit(r.b.hash)" @keydown.enter.prevent="showCommit(r.b.hash)">
                <span class="avatar" :style="avatar(r.b.author).style" aria-hidden="true">{{ avatar(r.b.author).initials }}</span>
                <span class="mono">{{ r.b.shortHash }}</span>
                <span class="muted">{{ ago(r.b.date) }}</span>
                <GnTooltip :text="`${r.b.summary}\n${r.b.author} · ${fmtDateTime(r.b.date)}`" />
              </span>
              <span v-else-if="r.first" class="brow__local">{{ t('fp.local') }} · {{ t('fp.uncommitted') }}</span>
            </span>
            <span class="brow__age" :style="{ opacity: r.tone }" data-testid="fp-age" />
            <span class="brow__no">{{ r.b.line }}</span>
            <span class="brow__text">{{ r.b.text }}</span>
          </div>
        </div>

        <template v-else>
          <GnEmptyState v-if="!diffHash" compact icon="commit" :heading="t('fp.noCommits')" />
          <pre v-else class="diff" data-testid="fp-diff"><template v-for="(l, i) in diffText.split('\n')" :key="i"><span :class="l.startsWith('+') && !l.startsWith('+++') ? 'a' : l.startsWith('-') && !l.startsWith('---') ? 'd' : l.startsWith('@@') ? 'h' : ''">{{ l }}
</span></template></pre>
        </template>
      </section>
    </div>
  </div>
</template>

<style scoped lang="scss">
.fp {
  display: flex;
  flex-direction: column;
  gap: 14px;
  height: 100%;
  padding: 16px 20px;
  overflow: auto;
  &__head { display: flex; align-items: flex-start; gap: 10px; }
  &__title {
    flex: 1; min-width: 0;
    h2 { margin: 0; font-family: var(--gn-mono); font-size: 16px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    p { margin: 2px 0 0; }
  }
  &__file { width: min(380px, 40%); font-family: var(--gn-mono); }
  &__body { display: grid; grid-template-columns: minmax(200px, 270px) minmax(0, 1fr);
    @media (max-width: 1100px) { grid-template-columns: minmax(0, 1fr); } gap: 14px; align-items: start; min-height: 0; }
  &__cap { display: flex; align-items: center; justify-content: space-between; margin: 0 0 8px; font-size: 11px; font-weight: 600; letter-spacing: 0.06em; text-transform: uppercase; color: var(--gn-muted); }
  &__commits { padding: 10px; }
  &__view { min-width: 0; overflow: hidden; }
  &__viewbar { display: flex; align-items: center; gap: 10px; padding: 8px 10px; border-bottom: 1px solid var(--gn-border); }
  &__at { font-family: var(--gn-mono); font-size: 11.5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }
  &__legend { margin-left: auto; font-size: 11.5px; white-space: nowrap; }
}
.box { border: 1px solid var(--gn-border); border-radius: var(--gn-radius); background: var(--gn-surface); }
.clist { display: flex; flex-direction: column; gap: 2px; max-height: 60vh; overflow: auto; }
.crow {
  display: flex; align-items: center; gap: 8px; padding: 6px 8px; border-radius: var(--gn-radius); font-size: 12.5px; cursor: pointer;
  &:focus-visible { outline: 2px solid var(--gn-accent); outline-offset: -2px; }
  &:hover { background: var(--gn-surface-2); }
  &.on { background: color-mix(in srgb, var(--gn-accent) 16%, transparent); }
  &__cur { color: var(--gn-muted); width: 18px; }
  &__sub { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  &__age { font-size: 11px; white-space: nowrap; }
}
.avatar { display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; width: 18px; height: 18px; border-radius: 50%; font-size: 8.5px; font-weight: 700; color: var(--gn-on-accent); }
.blame { font-family: var(--gn-mono); font-size: 12px; overflow: auto; max-height: 70vh; padding: 4px 0; }
/* o código nunca é cortado: a linha cresce e o blame rola para o lado */
.brow {
  display: grid; grid-template-columns: 196px 3px 44px auto; align-items: stretch; line-height: 1.7; min-width: 100%; width: max-content;
  &.first:not(:first-child) { border-top: 1px solid var(--gn-border); }
  &:hover { background: var(--gn-surface-2); }
  &__who { display: flex; align-items: center; padding: 0 10px; overflow: hidden; white-space: nowrap; }
  &__commit {
    display: flex; align-items: center; gap: 7px; min-width: 0; cursor: pointer;
    &:focus-visible { outline: 2px solid var(--gn-accent); }
    &:hover .mono { text-decoration: underline; }
  }
  &__local { color: var(--gn-warn); }
  &__age { background: var(--gn-accent); }
  &.wip &__age { background: var(--gn-warn); }
  &__no { text-align: right; padding: 0 8px; color: var(--gn-muted); opacity: 0.8; user-select: none; }
  &__text { padding: 0 10px; white-space: pre; }
}
.diff { margin: 0; padding: 10px 12px; font-family: var(--gn-mono); font-size: 11.5px; overflow: auto; max-height: 70vh; .a { color: var(--gn-success); } .d { color: var(--gn-danger); } .h { color: var(--gn-accent); } }
.mono { font-family: var(--gn-mono); }
.muted { color: var(--gn-muted); }
.err { color: var(--gn-danger); margin: 0; }
.empty { padding: 30px; text-align: center; max-width: 620px; margin: 0 auto; }
</style>
