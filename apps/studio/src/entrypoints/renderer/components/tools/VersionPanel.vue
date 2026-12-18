<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { GnAlert, GnBadge, GnButton, GnIcon, GnIconButton, GnSegmented, GnTooltip } from '@git-nexus/ui-kit';
import LoadError from '../LoadError.vue';
import type { BumpChoice, ReleaseInfo, RepositoryMeta } from '@git-nexus/git-core/pure';
import { api, errMsg } from '../../api';
import { useWorkspaceStore } from '../../stores/workspace';
import { t, type MessageKey } from '../../i18n';
import ConfirmDialog from '../ConfirmDialog.vue';

const props = defineProps<{ repo: RepositoryMeta }>();
const ws = useWorkspaceStore();

const bump = ref<BumpChoice>('auto');
const info = ref<ReleaseInfo | null>(null);
const loading = ref(false);
const error = ref('');
const loadError = ref('');
const done = ref('');
const confirm = ref<{ title: string; lines: string[]; label: string; run: () => Promise<void> } | null>(null);

const BUMPS: Array<{ id: BumpChoice; label: MessageKey; hint: MessageKey }> = [
  { id: 'auto', label: 'ver.auto', hint: 'ver.autoHint' },
  { id: 'patch', label: 'ver.patch', hint: 'ver.patchHint' },
  { id: 'minor', label: 'ver.minor', hint: 'ver.minorHint' },
  { id: 'major', label: 'ver.major', hint: 'ver.majorHint' },
];
const BUMP_TONE = { initial: 'accent', major: 'danger', minor: 'success', patch: 'neutral' } as const;
/** A versão que cada incremento daria, a partir da última tag ("patch 2.1.1"): sem tag anterior, só o nome. */
function bumped(kind: BumpChoice): string {
  const m = /^v?(\d+)\.(\d+)\.(\d+)/.exec(info.value?.previous ?? '');
  if (!m || kind === 'auto') return '';
  const [ma, mi, pa] = [Number(m[1]), Number(m[2]), Number(m[3])];
  return kind === 'major' ? `${ma + 1}.0.0` : kind === 'minor' ? `${ma}.${mi + 1}.0` : `${ma}.${mi}.${pa + 1}`;
}
const bumpOptions = computed(() => BUMPS.map((b) => ({ value: b.id, label: [t(b.label), bumped(b.id)].filter(Boolean).join(' '), title: t(b.hint) })));
/** "3 feat, 2 fix, nenhuma quebra": de onde veio o incremento. */
const reason = computed(() => {
  const items = (info.value?.sections ?? []).flatMap((s) => s.items);
  const feat = items.filter((c) => c.type === 'feat').length;
  const fix = items.filter((c) => c.type === 'fix').length;
  const other = items.length - feat - fix;
  const breaking = items.filter((c) => c.breaking).length;
  const parts = [feat && `${feat} feat`, fix && `${fix} fix`, other && t('ver.nOther', { n: other })].filter(Boolean) as string[];
  parts.push(breaking ? t('ver.nBreaking', { n: breaking }) : t('ver.noBreaking'));
  return parts.join(', ');
});
const view = ref<'preview' | 'md'>('preview');
const viewOptions = computed(() => [
  { value: 'preview', label: t('ver.preview') },
  { value: 'md', label: 'Markdown' },
]);
const today = new Date();
const todayText = today.toLocaleDateString();
/** O bloco como entra no CHANGELOG.md (o mesmo formato de writeChangelog: seções um nível abaixo do título da versão). */
const changelogMd = computed(() => (info.value ? `## [${tag.value}] - ${today.toISOString().slice(0, 10)}\n\n${info.value.markdown.replace(/^## /gm, '### ').trim()}\n` : ''));
const BUMP_LABEL: Record<ReleaseInfo['bump'], MessageKey> = { initial: 'ver.initial', major: 'ver.major', minor: 'ver.minor', patch: 'ver.patch' };

async function load(): Promise<void> {
  loading.value = true;
  error.value = loadError.value = '';
  try {
    info.value = await api.getReleaseInfo(props.repo.path, bump.value);
  } catch (e) {
    loadError.value = errMsg(e);
  } finally {
    loading.value = false;
  }
}

const tag = computed(() => (info.value ? `v${info.value.version}` : ''));
const canAct = computed(() => !!info.value && info.value.commitCount > 0 && !info.value.tagExists);

async function copy(): Promise<void> {
  if (!info.value) return;
  await api.copyText(`## ${tag.value}\n\n${info.value.markdown}`);
  done.value = t('ver.copied');
}

function askTag(): void {
  if (!info.value) return;
  const i = info.value;
  confirm.value = {
    title: t('ver.tagTitle', { tag: tag.value }),
    lines: [t('ver.tagBody', { tag: tag.value, branch: i.branch || t('ver.detached') }), t('ver.tagCiNote')],
    label: t('ver.tagCreate'),
    run: async () => {
      try {
        const r = await api.createReleaseTag(props.repo.path, i.version, i.markdown);
        done.value = t('ver.tagDone', { tag: r.tag });
        ws.bump(props.repo.id);
      } catch (e) {
        error.value = errMsg(e);
      }
      await load();
    },
  };
}

async function saveChangelog(): Promise<void> {
  if (!info.value) return;
  error.value = '';
  try {
    const r = await api.writeChangelog(props.repo.path, info.value.version, info.value.markdown);
    done.value = t('ver.changelogDone', { path: r.path, tag: tag.value });
    ws.bump(props.repo.id);
  } catch (e) {
    error.value = errMsg(e);
  }
}

async function runConfirm(): Promise<void> {
  const c = confirm.value;
  confirm.value = null;
  await c?.run();
}

watch(bump, load);
watch(() => ws.versions[props.repo.id], load);
onMounted(load);
</script>

<template>
  <div class="vp" data-testid="version-panel">
    <header class="vp__head">
      <div class="vp__intro">
        <h2>{{ t('ver.title') }}</h2>
        <p class="muted">{{ t('ver.intro') }}</p>
      </div>
      <GnIconButton icon="refresh" :label="t('rv.refresh')" :disabled="loading" data-testid="ver-refresh" @click="load" />
    </header>

    <GnAlert v-if="error" :dismiss-label="t('err.closeNote')" @dismiss="error = ''">{{ error }}</GnAlert>
    <LoadError v-if="loadError" :heading="t('ver.loadError')" :error="loadError" :busy="loading" :stale="!!info" @retry="load" />
    <p v-if="done" class="ok" role="status" data-testid="ver-done"><GnIcon name="check" /> {{ done }}</p>

    <div v-if="info" class="vp__grid">
      <section class="box vp__next" data-testid="ver-next">
        <h3>{{ t('ver.nextTitle') }}</h3>
        <div class="vp__ver">
          <strong class="vp__tag" data-testid="ver-tag">{{ tag }}</strong>
          <GnBadge :tone="BUMP_TONE[info.bump]" data-testid="ver-bump">{{ t(BUMP_LABEL[info.bump]) }}</GnBadge>
        </div>
        <p v-if="info.commitCount" class="muted" data-testid="ver-reason">{{ t('ver.computed', { since: info.previous ?? t('ver.theStart'), parts: reason }) }}</p>
        <p v-else-if="!info.hasTags" class="muted">{{ t('ver.sinceN', { n: 0, since: t('ver.theStart') }) }}</p>
        <p v-if="info.initialFromPackage" class="muted">{{ t('ver.firstFromPackage') }}</p>
        <p v-else-if="!info.hasTags" class="muted">{{ t('ver.firstSuggested', { tag }) }}</p>
        <p v-if="info.tagExists" class="warn" data-testid="ver-exists"><GnIcon name="alert" /> {{ t('ver.tagExists', { tag }) }}</p>
        <p v-if="info.hasTags && !info.commitCount" class="muted" data-testid="ver-nothing">{{ t('ver.nothingNew', { since: info.previous ?? '' }) }}</p>

        <span class="vp__label">{{ t('ver.increment') }}</span>
        <GnSegmented v-model="bump" :options="bumpOptions" :aria-label="t('ver.increment')" data-testid="ver-bumps" />

        <span class="vp__label">{{ t('ver.tagLabel') }}</span>
        <code class="vp__field" data-testid="ver-tag-field">{{ tag }}</code>

        <div class="vp__btns">
          <GnButton variant="primary" :disabled="!canAct" data-testid="ver-create" @click="askTag"><GnIcon name="tag" />{{ t('ver.createTag', { tag }) }}</GnButton>
          <GnButton :disabled="!info.commitCount" data-testid="ver-changelog" @click="saveChangelog">{{ t('ver.saveChangelog') }}<GnTooltip :text="t('ver.saveChangelogTip')" /></GnButton>
        </div>
        <p class="muted vp__note">{{ t('ver.localNote') }}</p>
      </section>

      <section class="box vp__log" data-testid="ver-changelog-box">
        <header class="vp__loghead">
          <h3>CHANGELOG.md <span class="muted">{{ t('ver.previewNote') }}</span></h3>
          <GnSegmented v-model="view" :options="viewOptions" :aria-label="t('ver.viewAria')" data-testid="ver-view" />
          <GnIconButton icon="copy" :label="t('ver.copyNotes')" :disabled="!info.commitCount" data-testid="ver-copy" @click="copy" />
        </header>
        <p v-if="!info.commitCount" class="muted">{{ t('ver.emptyLog') }}</p>
        <template v-else-if="view === 'preview'">
          <h4 class="vp__logtitle">{{ tag }} — {{ todayText }}</h4>
          <section v-for="s in info.sections" :key="s.id" class="sec" data-testid="ver-section">
            <h5>{{ s.title }}</h5>
            <ul>
              <li v-for="c in s.items" :key="c.hash">
                <b v-if="c.scope">{{ c.scope }}:</b> {{ c.title }}
                <span v-if="c.pr" class="muted"> (#{{ c.pr }})</span>
                <code v-if="c.ticket" class="tk">{{ c.ticket }}</code>
                <span class="meta"><code>{{ c.short }}</code> · {{ c.author }}</span>
                <div v-if="c.breaking && c.breakingNote" class="bn"><GnIcon name="alert" /> {{ c.breakingNote }}</div>
              </li>
            </ul>
          </section>
        </template>
        <pre v-else class="vp__md" data-testid="ver-md">{{ changelogMd }}</pre>
      </section>
    </div>

    <ConfirmDialog
      v-if="confirm"
      :title="confirm.title"
      :lines="confirm.lines"
      :confirm-label="confirm.label"
      @confirm="runConfirm"
      @cancel="confirm = null"
    />
  </div>
</template>

<style scoped lang="scss">
.vp {
  padding: 16px 22px;
  display: grid;
  gap: 12px;
  container-type: inline-size;
  &__head { display: flex; align-items: flex-start; gap: 8px; }
  &__intro { flex: 1; min-width: 0; h2 { margin: 0 0 2px; font-size: 16px; } p { margin: 0; max-width: 760px; } }
  &__grid { display: grid; grid-template-columns: minmax(270px, 360px) minmax(0, 1fr); gap: 14px; align-items: start; }
  &__next { display: flex; flex-direction: column; gap: 8px; h3 { margin: 0; font-size: 13px; } p { margin: 0; } }
  &__ver { display: flex; align-items: center; gap: 10px; }
  &__tag { font-family: var(--gn-mono); font-size: 28px; line-height: 1.2; }
  &__label { margin-top: 6px; font-size: 12px; color: var(--gn-muted); }
  &__field { display: block; padding: 6px 10px; font: 13px var(--gn-mono); background: var(--gn-surface-2); border: 1px solid var(--gn-border); border-radius: var(--gn-radius); }
  &__btns { display: grid; gap: 8px; margin-top: 8px; :deep(.gn-btn) { justify-content: center; } }
  &__note { font-size: 11.5px; text-align: center; }
  &__log { min-width: 0; }
  &__loghead { display: flex; align-items: center; gap: 8px; margin-bottom: 10px; h3 { flex: 1; margin: 0; font-size: 13px; font-family: var(--gn-mono); } }
  &__logtitle { margin: 0 0 8px; font-size: 15px; font-family: var(--gn-mono); }
  &__md { margin: 0; padding: 10px 12px; max-height: 60vh; overflow: auto; font: 12px/1.6 var(--gn-mono); white-space: pre-wrap; background: var(--gn-surface-2); border: 1px solid var(--gn-border); border-radius: var(--gn-radius); }
}
.box { padding: 14px 16px; border: 1px solid var(--gn-border); border-radius: var(--gn-radius); background: var(--gn-surface); }
.sec { h5 { margin: 10px 0 4px; font-size: 13px; } ul { margin: 0; padding-left: 18px; display: grid; gap: 4px; } li::marker { color: var(--gn-muted); } }
code { font-family: var(--gn-mono); font-size: 12px; }
.tk { margin-left: 6px; padding: 0 5px; border: 1px solid var(--gn-border); border-radius: 4px; }
.meta { margin-left: 6px; font-size: 11.5px; color: var(--gn-muted); }
.bn { color: var(--gn-warn); font-size: 12px; margin-top: 2px; }
.muted { color: var(--gn-muted); font-size: 12px; font-weight: 400; }
.err { color: var(--gn-danger); margin: 0; }
.ok { color: var(--gn-success); margin: 0; word-break: break-all; }
.warn { color: var(--gn-warn); }
@container (max-width: 680px) {
  .vp__grid { grid-template-columns: minmax(0, 1fr); }
}
</style>
