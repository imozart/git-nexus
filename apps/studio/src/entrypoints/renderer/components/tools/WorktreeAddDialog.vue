<script setup lang="ts">
// "Novo worktree…" (issue #302): de uma branch existente (as que já estão abertas em outra pasta aparecem desabilitadas, com a pasta), de uma branch
// nova a partir de um ponto, de um commit destacado ou de um PR/MR (quando o provedor do origin é conhecido). A pasta é sugerida ao lado do repositório
// (ou na pasta-base das Configurações) e conferida enquanto se digita: fora do repositório, sem sobrescrever nada.
import { computed, onMounted, ref, useId, watch } from 'vue';
import { GnButton, GnDialog, GnSegmented } from '@git-nexus/ui-kit';
import { suggestWorktreePath, type BranchList, type WorktreeAddMode, type WorktreeOverview } from '@git-nexus/git-core/pure';
import { api, errMsg } from '../../api';
import { t } from '../../i18n';
import { worktreeBase } from '../../worktree-prefs';
import ComboBox from '../ComboBox.vue';

const props = defineProps<{ repoPath: string; overview: WorktreeOverview; initialBranch?: string }>();
const emit = defineEmits<{ (e: 'close'): void; (e: 'created', path: string, open: boolean): void }>();

const titleId = useId();
const mode = ref<WorktreeAddMode>('new');
const branches = ref<BranchList | null>(null);
const branch = ref('');
const newBranch = ref('');
const base = ref('HEAD');
const detachRef = ref('HEAD');
const pr = ref('');
const path = ref('');
/** A pessoa mexeu na pasta: a sugestão para de seguir o nome. */
const pathTouched = ref(false);
const openAfter = ref(true);
const busy = ref(false);
const error = ref('');
const pathError = ref<string | null>(null);
const checking = ref(false);

const modes = computed(() => [
  { value: 'new' as const, label: t('wt.add.modeNew') },
  { value: 'branch' as const, label: t('wt.add.modeBranch') },
  { value: 'detach' as const, label: t('wt.add.modeDetach') },
  ...(props.overview.prRefs ? [{ value: 'pr' as const, label: t(props.overview.prRefs === 'gitlab' ? 'wt.add.modeMr' : 'wt.add.modePr') }] : []),
]);
const locals = computed(() => branches.value?.locals ?? []);
const busyPath = (name: string): string | undefined => props.overview.items.find((w) => w.branch === name)?.path;
const branchOptions = computed(() =>
  locals.value.map((b) => {
    const p = busyPath(b.name);
    return { value: b.name, disabled: !!p, ...(p ? { hint: t('wt.add.branchBusy', { path: p }) } : {}) };
  }),
);
const refOptions = computed(() => [...locals.value.map((b) => b.name), ...(branches.value?.remotes.map((b) => b.name) ?? []), ...(branches.value?.tags ?? [])]);

/** O nome que dá nome à pasta sugerida. */
const nameForPath = computed(() => {
  if (mode.value === 'branch') return branch.value;
  if (mode.value === 'new') return newBranch.value;
  if (mode.value === 'pr') return newBranch.value || (pr.value ? `pr-${pr.value}` : '');
  return detachRef.value === 'HEAD' ? 'detached' : detachRef.value;
});
watch(
  nameForPath,
  (n) => {
    if (!pathTouched.value && n.trim()) path.value = suggestWorktreePath(props.overview.mainPath, n, worktreeBase.value);
  },
  { immediate: true },
);

let timer: ReturnType<typeof setTimeout> | undefined;
let seq = 0;
watch(path, (p) => {
  clearTimeout(timer);
  pathError.value = null;
  if (!p.trim()) return;
  checking.value = true;
  timer = setTimeout(async () => {
    const mine = ++seq;
    try {
      const r = await api.checkWorktreePath(props.repoPath, p);
      if (mine === seq) pathError.value = r;
    } catch (e) {
      if (mine === seq) pathError.value = errMsg(e);
    } finally {
      if (mine === seq) checking.value = false;
    }
  }, 250);
});

onMounted(async () => {
  try {
    branches.value = await api.listBranches(props.repoPath);
    const free = locals.value.filter((b) => !busyPath(b.name));
    if (props.initialBranch && locals.value.some((b) => b.name === props.initialBranch)) {
      branch.value = props.initialBranch;
      mode.value = busyPath(props.initialBranch) ? 'new' : 'branch';
    } else branch.value = free[0]?.name ?? '';
    base.value = branches.value.current || 'HEAD';
  } catch (e) {
    error.value = errMsg(e);
  }
});

async function pickFolder(): Promise<void> {
  const [dir] = await api.pickDirectories();
  if (!dir) return;
  pathTouched.value = true;
  path.value = suggestWorktreePath(props.overview.mainPath, nameForPath.value || 'worktree', dir);
}

const ready = computed(() => {
  if (busy.value || checking.value || pathError.value || !path.value.trim()) return false;
  if (mode.value === 'branch') return !!branch.value && !busyPath(branch.value);
  if (mode.value === 'new') return !!newBranch.value.trim() && !!base.value.trim();
  if (mode.value === 'pr') return /^\d+$/.test(pr.value.trim());
  return !!detachRef.value.trim();
});

async function create(): Promise<void> {
  if (!ready.value) return;
  busy.value = true;
  error.value = '';
  try {
    const ref = mode.value === 'branch' ? branch.value : mode.value === 'new' ? base.value.trim() : mode.value === 'detach' ? detachRef.value.trim() : '';
    const made = await api.addWorktree(props.repoPath, {
      path: path.value.trim(),
      mode: mode.value,
      ref,
      ...(mode.value === 'new' || mode.value === 'pr' ? { newBranch: newBranch.value.trim() } : {}),
      ...(mode.value === 'pr' ? { pr: Number(pr.value.trim()) } : {}),
    });
    emit('created', made, openAfter.value);
  } catch (e) {
    error.value = errMsg(e);
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <GnDialog width="min(600px, 94vw)" :labelledby="titleId" initial-focus="[data-first]" @close="emit('close')">
    <form class="wa" data-testid="wt-add" @submit.prevent="create">
      <h3 :id="titleId">{{ t('wt.add.title') }}</h3>
      <p class="wa__hint">{{ t('wt.add.intro') }}</p>
      <GnSegmented v-model="mode" :options="modes" :aria-label="t('wt.add.mode')" data-testid="wt-add-mode" />

      <div v-if="mode === 'branch'" class="wa__field">
        <span>{{ t('wt.add.branch') }}</span>
        <ComboBox v-model="branch" block filterable :options="branchOptions" :aria-label="t('wt.add.branch')" data-first data-testid="wt-add-branch" />
        <small class="wa__hint">{{ t('wt.add.branchHint') }}</small>
      </div>

      <template v-if="mode === 'new' || mode === 'pr'">
        <label v-if="mode === 'pr'" class="wa__field">
          <span>{{ t(overview.prRefs === 'gitlab' ? 'wt.add.mrNumber' : 'wt.add.prNumber') }}</span>
          <input v-model="pr" class="wa__input wa__input--short" type="text" inputmode="numeric" data-first data-testid="wt-add-pr" />
        </label>
        <label class="wa__field">
          <span>{{ t('wt.add.newBranch') }}</span>
          <input
            v-model="newBranch"
            class="wa__input"
            type="text"
            spellcheck="false"
            :placeholder="mode === 'pr' ? `pr-${pr || 'N'}` : 'feat/…'"
            :data-first="mode === 'new' ? '' : undefined"
            data-testid="wt-add-name"
          />
        </label>
        <div v-if="mode === 'new'" class="wa__field">
          <span>{{ t('wt.add.base') }}</span>
          <ComboBox v-model="base" block searchable mono :options="refOptions" :aria-label="t('wt.add.base')" data-testid="wt-add-base" />
        </div>
      </template>

      <div v-if="mode === 'detach'" class="wa__field">
        <span>{{ t('wt.add.detachRef') }}</span>
        <ComboBox v-model="detachRef" block searchable mono :options="refOptions" :aria-label="t('wt.add.detachRef')" data-first data-testid="wt-add-ref" />
        <small class="wa__hint">{{ t('wt.add.detachHint') }}</small>
      </div>

      <div class="wa__field">
        <label for="wt-add-path">{{ t('wt.add.path') }}</label>
        <div class="wa__row">
          <input id="wt-add-path" v-model="path" class="wa__input" type="text" spellcheck="false" :aria-invalid="!!pathError" aria-describedby="wt-add-path-msg" data-testid="wt-add-path" @input="pathTouched = true" />
          <GnButton size="sm" data-testid="wt-add-pick" @click="pickFolder">{{ t('wt.add.pick') }}</GnButton>
        </div>
        <small id="wt-add-path-msg" :class="pathError ? 'wa__err' : 'wa__hint'" :role="pathError ? 'alert' : undefined" data-testid="wt-add-path-msg">
          {{ pathError ?? (overview.wsl ? t('wt.add.pathHintWsl') : t('wt.add.pathHint')) }}
        </small>
      </div>

      <label class="wa__chk"><input v-model="openAfter" type="checkbox" data-testid="wt-add-open" /> {{ t('wt.add.openAfter') }}</label>
      <p v-if="error" class="wa__err" role="alert" data-testid="wt-add-error">{{ error }}</p>
      <div class="wa__btns">
        <GnButton @click="emit('close')">{{ t('wt.cancel') }}</GnButton>
        <GnButton type="submit" variant="primary" :disabled="!ready" data-testid="wt-add-go">{{ busy ? t('wt.add.creating') : t('wt.add.go') }}</GnButton>
      </div>
    </form>
  </GnDialog>
</template>

<style scoped lang="scss">
.wa {
  padding: 18px 20px; display: flex; flex-direction: column; gap: 10px;
  h3 { margin: 0; font-size: 15px; }
  &__hint { margin: 0; color: var(--gn-muted); font-size: 12px; }
  &__err { margin: 0; color: var(--gn-danger); font-size: 12px; }
  &__field { display: flex; flex-direction: column; gap: 4px; font-size: 13px; }
  &__row { display: flex; gap: 6px; align-items: center; }
  &__input {
    flex: 1; min-width: 0; padding: 5px 8px; border: 1px solid var(--gn-border); border-radius: 4px; background: var(--gn-surface); color: var(--gn-fg); font: 13px var(--gn-mono);
    &--short { max-width: 140px; }
    &[aria-invalid='true'] { border-color: var(--gn-danger); }
  }
  &__chk { display: inline-flex; align-items: center; gap: 6px; font-size: 13px; cursor: pointer; }
  &__btns { display: flex; justify-content: flex-end; gap: 8px; margin-top: 4px; }
}
</style>
