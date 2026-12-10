<script setup lang="ts">
// Um campo só, para duas ações do painel Worktrees (#302): "Mover…" (a pasta nova, conferida enquanto se digita) e "Bloquear…" (o motivo, opcional).
import { computed, ref, useId, watch } from 'vue';
import { GnButton, GnDialog } from '@git-nexus/ui-kit';
import { suggestWorktreePath, type WorktreeInfo } from '@git-nexus/git-core/pure';
import { api, errMsg } from '../../api';
import { t } from '../../i18n';

const props = defineProps<{ repoPath: string; kind: 'move' | 'lock'; worktree: WorktreeInfo; mainPath: string }>();
const emit = defineEmits<{ (e: 'close'): void; (e: 'submit', value: string): void }>();

const titleId = useId();
const inputId = useId();
const value = ref(props.kind === 'move' ? suggestWorktreePath(props.mainPath, `${props.worktree.branch ?? 'detached'}-2`) : '');
const problem = ref<string | null>(null);
const checking = ref(false);

let timer: ReturnType<typeof setTimeout> | undefined;
let seq = 0;
watch(
  value,
  (v) => {
    if (props.kind !== 'move') return;
    clearTimeout(timer);
    problem.value = null;
    checking.value = true;
    timer = setTimeout(async () => {
      const mine = ++seq;
      try {
        const r = await api.checkWorktreePath(props.repoPath, v);
        if (mine === seq) problem.value = r;
      } catch (e) {
        if (mine === seq) problem.value = errMsg(e);
      } finally {
        if (mine === seq) checking.value = false;
      }
    }, 250);
  },
  { immediate: true },
);

const ok = computed(() => (props.kind === 'lock' ? true : !!value.value.trim() && !problem.value && !checking.value));
function submit(): void {
  if (ok.value) emit('submit', value.value.trim());
}
</script>

<template>
  <GnDialog width="min(560px, 94vw)" :labelledby="titleId" initial-focus="input" @close="emit('close')">
    <form class="wf" :data-testid="`wt-${kind}-dialog`" @submit.prevent="submit">
      <h3 :id="titleId">{{ kind === 'move' ? t('wt.moveTitle', { path: worktree.path }) : t('wt.lockTitle', { path: worktree.path }) }}</h3>
      <p class="wf__hint">{{ kind === 'move' ? t('wt.moveIntro') : t('wt.lockIntro') }}</p>
      <label :for="inputId" class="wf__label">{{ kind === 'move' ? t('wt.moveTo') : t('wt.lockReason') }}</label>
      <input :id="inputId" v-model="value" class="wf__input" type="text" spellcheck="false" maxlength="400" :aria-invalid="!!problem" :aria-describedby="`${inputId}-msg`" data-testid="wt-field-input" />
      <small :id="`${inputId}-msg`" :class="problem ? 'wf__err' : 'wf__hint'" :role="problem ? 'alert' : undefined" data-testid="wt-field-msg">{{ problem ?? '' }}</small>
      <div class="wf__btns">
        <GnButton @click="emit('close')">{{ t('wt.cancel') }}</GnButton>
        <GnButton type="submit" variant="primary" :disabled="!ok" data-testid="wt-field-go">{{ kind === 'move' ? t('wt.move') : t('wt.lock') }}</GnButton>
      </div>
    </form>
  </GnDialog>
</template>

<style scoped lang="scss">
.wf {
  padding: 18px 20px; display: flex; flex-direction: column; gap: 8px;
  h3 { margin: 0; font-size: 15px; word-break: break-all; }
  &__hint { margin: 0; color: var(--gn-muted); font-size: 12px; &:empty { display: none; } }
  &__err { margin: 0; color: var(--gn-danger); font-size: 12px; }
  &__label { font-size: 13px; }
  &__input {
    padding: 5px 8px; border: 1px solid var(--gn-border); border-radius: 4px; background: var(--gn-surface); color: var(--gn-fg); font: 13px var(--gn-mono);
    &[aria-invalid='true'] { border-color: var(--gn-danger); }
  }
  &__btns { display: flex; justify-content: flex-end; gap: 8px; margin-top: 4px; }
}
</style>
