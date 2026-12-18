<script setup lang="ts">
// "Você tem N commits fixup! pendentes · Juntar agora" (issue #300). A janela mostra, antes de reescrever, como fica cada commit (o que entra nele e a
// mensagem nova), os fixups sem alvo, o aviso de história publicada e por que não dá para juntar agora. Quem junta é o próprio Git
// (`rebase -i --autosquash`), com backup antes; se parar em conflito, o fluxo de rebase do app assume.
import { computed, ref, useId, watch } from 'vue';
import { GnAlert, GnBadge, GnButton, GnDialog } from '@git-nexus/ui-kit';
import type { AutosquashPlan } from '@git-nexus/git-core/pure';
import { api, errMsg } from '../api';
import { t } from '../i18n';

const props = defineProps<{ repoPath: string; version: number }>();
const emit = defineEmits<{ (e: 'done', message: string): void }>();

const plan = ref<AutosquashPlan | null>(null);
const open = ref(false);
const confirm = ref(false);
const running = ref(false);
const error = ref('');
const titleId = useId();
let seq = 0;

async function load(): Promise<void> {
  const mine = ++seq;
  try {
    const p = await api.getAutosquashPlan(props.repoPath);
    if (mine === seq) plan.value = p;
  } catch {
    if (mine === seq) plan.value = null;
  }
}
watch(() => [props.repoPath, props.version], load, { immediate: true });

function show(): void {
  confirm.value = false;
  error.value = '';
  open.value = true;
  void load();
}
defineExpose({ show, plan });

const BLOCKED = { dirty: 'fixup.why.dirty', busy: 'fixup.why.busy', merges: 'fixup.why.merges', detached: 'fixup.why.detached' } as const;
const canRun = computed(() => !!plan.value && !plan.value.blocked && plan.value.items.some((i) => i.folded.length) && (!plan.value.published || confirm.value) && !running.value);
const KIND_LABEL = { fixup: 'fixup!', squash: 'squash!', amend: 'amend!' } as const;

async function run(): Promise<void> {
  if (!canRun.value) return;
  running.value = true;
  error.value = '';
  try {
    const r = await api.runAutosquash(props.repoPath, plan.value!.published);
    open.value = false;
    emit('done', r.status === 'stopped' ? `${r.message}\n${t('fixup.stoppedHint')}` : r.message);
  } catch (e) {
    error.value = errMsg(e);
  } finally {
    running.value = false;
    void load();
  }
}
</script>

<template>
  <div v-if="plan && plan.pending > 0" class="asq" role="status" data-testid="autosquash-bar">
    <span>{{ t('fixup.pending', { n: plan.pending }) }}</span>
    <GnButton size="sm" type="button" tone="accent" data-testid="autosquash-open" @click="show">{{ t('fixup.squashNow') }}</GnButton>
  </div>
  <GnDialog v-if="open && plan" width="min(620px, 94vw)" :labelledby="titleId" initial-focus="[data-cancel]" @close="open = false">
    <div class="asd" data-testid="autosquash-dialog">
      <h3 :id="titleId">{{ t('fixup.dlgTitle') }}</h3>
      <p class="asd__hint">{{ t('fixup.dlgIntro') }}</p>
      <p v-if="plan.blocked" class="asd__bad" role="alert" data-testid="autosquash-blocked">{{ t(BLOCKED[plan.blocked]) }}</p>
      <ol class="asd__list">
        <li v-for="it in plan.items" :key="it.hash" :class="{ 'asd__item--fold': it.folded.length }" data-testid="autosquash-item">
          <div class="asd__row"><code>{{ it.hash.slice(0, 7) }}</code> <span>{{ it.subject }}</span></div>
          <ul v-if="it.folded.length" class="asd__folded">
            <li v-for="f in it.folded" :key="f.hash"><GnBadge :tone="f.kind === 'fixup' ? 'neutral' : 'accent'">{{ KIND_LABEL[f.kind] }}</GnBadge> <code>{{ f.hash.slice(0, 7) }}</code></li>
          </ul>
          <p v-if="it.newMessage" class="asd__new">{{ t('fixup.newMessage') }} <strong>{{ it.newMessage.split('\n')[0] }}</strong></p>
        </li>
      </ol>
      <p v-if="plan.orphans.length" class="asd__warn" data-testid="autosquash-orphans">{{ t('fixup.orphans', { list: plan.orphans.map((o) => o.subject).join(' · ') }) }}</p>
      <div v-if="plan.published" class="asd__warn" role="alert" data-testid="autosquash-published">
        {{ t('fixup.publishedRange') }}
        <label><input v-model="confirm" type="checkbox" data-testid="autosquash-confirm" /> {{ t('fixup.publishedOk') }}</label>
      </div>
      <p class="asd__hint">{{ t('fixup.backupHint') }}</p>
      <GnAlert v-if="error" :dismiss-label="t('err.closeNote')" @dismiss="error = ''">{{ error }}</GnAlert>
      <div class="asd__btns">
        <GnButton data-cancel @click="open = false">{{ t('dlg.cancel') }}</GnButton>
        <GnButton variant="primary" :tone="plan.published ? 'warn' : 'accent'" :disabled="!canRun" data-testid="autosquash-run" @click="run">
          {{ running ? t('fixup.running') : t('fixup.run') }}
        </GnButton>
      </div>
    </div>
  </GnDialog>
</template>

<style scoped lang="scss">
.asq { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 12px; border: 1px solid var(--gn-accent); border-radius: var(--gn-radius); padding: 6px 8px; }
.asd {
  padding: 18px 20px; display: flex; flex-direction: column; gap: 8px;
  h3 { margin: 0; font-size: 15px; }
  p { margin: 0; }
  &__hint { color: var(--gn-muted); font-size: 12px; }
  &__bad { color: var(--gn-danger); font-size: 13px; }
  &__warn { font-size: 12px; border: 1px solid var(--gn-warn); border-radius: var(--gn-radius); padding: 6px 8px; label { display: flex; gap: 6px; margin-top: 4px; } }
  &__list { margin: 0; padding-left: 22px; max-height: 50vh; overflow: auto; display: flex; flex-direction: column; gap: 6px; font-size: 13px; code { font-family: var(--gn-mono); color: var(--gn-muted); } }
  &__item--fold > .asd__row { font-weight: 600; }
  &__folded { list-style: none; margin: 2px 0 0; padding-left: 12px; display: flex; flex-direction: column; gap: 2px; font-size: 12px; }
  &__new { font-size: 12px; }
  &__btns { display: flex; justify-content: flex-end; gap: 8px; margin-top: 6px; }
}
</style>
