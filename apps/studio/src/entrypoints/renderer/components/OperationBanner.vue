<script setup lang="ts">
// Faixa "operação em andamento" (merge, cherry-pick, revert ou rebase parados): Continuar (só depois de resolver os conflitos), Abortar (confirma e volta ao
// estado de antes) e, no rebase, Pular. Quem a usa recarrega a tela quando ela avisa `done`.
import { computed, ref } from 'vue';
import { GnButton, GnIcon, type GnIconName } from '@git-nexus/ui-kit';
import type { InProgressKind } from '@git-nexus/git-core/pure';
import type { RebaseResult } from '@git-nexus/git-core/pure';
import { api, errMsg } from '../api';
import { t, type MessageKey } from '../i18n';
import ConfirmDialog from './ConfirmDialog.vue';

type Kind = InProgressKind | 'rebase';
const props = defineProps<{
  repoPath: string;
  kind: Kind;
  conflicts: number;
  step?: number;
  total?: number;
  /** Mostra "Abrir conflitos" (a faixa persistente das visões que não são a de conflitos). */
  openConflicts?: boolean;
  /** "feat/frete → main" (#414), quando se sabe; e quantos arquivos já foram resolvidos. */
  from?: string;
  into?: string;
  resolved?: number;
}>();
const emit = defineEmits<{ (e: 'done', message: string): void; (e: 'failed', message: string): void; (e: 'open'): void }>();

const busy = ref(false);
const asking = ref<'abort' | 'skip' | null>(null);

const TEXT: Record<InProgressKind, MessageKey> = { merge: 'rv.opMerge', 'cherry-pick': 'rv.opCherryPick', revert: 'rv.opRevert' };
const ABORT_TITLE: Record<Kind, MessageKey> = { merge: 'rv.opAbortTitleMerge', 'cherry-pick': 'rv.opAbortTitleCherry', revert: 'rv.opAbortTitleRevert', rebase: 'ops.abortRebaseTitle' };
const ICON: Record<Kind, GnIconName> = { merge: 'git-merge', 'cherry-pick': 'cherry-pick', revert: 'revert', rebase: 'rebase' };
/** "Merge em andamento:" quando dá para dizer o que entra onde (o resto da frase são os nomes, em destaque). */
const NAMED: Record<InProgressKind, MessageKey> = { merge: 'ops.namedMerge', 'cherry-pick': 'ops.namedCherryPick', revert: 'ops.namedRevert' };
const CONTINUE: Record<Kind, MessageKey> = { merge: 'ops.finishMerge', 'cherry-pick': 'ops.finishCherryPick', revert: 'ops.finishRevert', rebase: 'ops.continueRebase' };
const ABORT: Record<Kind, MessageKey> = { merge: 'ops.abortMerge', 'cherry-pick': 'ops.abortCherryPick', revert: 'ops.abortRevert', rebase: 'ops.abortRebase' };
const named = computed(() => props.kind !== 'rebase' && !!props.from && !!props.into);
/** "Merge em andamento.", "Rebase 3 de 7" … */
const title = computed(() =>
  props.kind === 'rebase' ? t('ops.rebaseStep', { step: props.step ?? 0, total: props.total ?? 0 }) : named.value ? t(NAMED[props.kind]) : t(TEXT[props.kind]),
);
/** "1 de 3 arquivos resolvidos" (todos os arquivos que entraram em conflito nesta operação). */
const files = computed(() => props.conflicts + (props.resolved ?? 0));
const blocked = computed(() => props.conflicts > 0);

async function run(action: 'continue' | 'abort' | 'skip'): Promise<void> {
  busy.value = true;
  asking.value = null;
  try {
    if (props.kind === 'rebase') {
      const r: RebaseResult = await (action === 'continue' ? api.continueRebase : action === 'skip' ? api.skipRebase : api.abortRebase)(props.repoPath);
      emit('done', r.message); // parou de novo (conflitos no passo seguinte) também é um desfecho: a tela recarrega e mostra o que falta
      return;
    }
    const r = await (action === 'continue' ? api.continueOperation : api.abortOperation)(props.repoPath);
    if (r.ok) emit('done', r.message);
    else emit('failed', r.message);
  } catch (e) {
    emit('failed', errMsg(e));
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <div class="opb" role="status" data-testid="op-banner" :data-kind="kind">
    <span class="opb__msg">
      <GnIcon :name="ICON[kind]" class="opb__icon" />
      <strong data-testid="op-title">{{ title }}</strong>
      <span v-if="named" class="opb__refs" data-testid="op-refs"><b>{{ from }}</b> <span aria-hidden="true">→</span><span class="opb__sr">{{ t('ops.into') }}</span> <b>{{ into }}</b></span>
      <span v-if="files" class="opb__count" data-testid="op-count">{{ conflicts ? t('ops.filesResolved', { done: resolved ?? 0, n: files }) : t('ops.allFilesResolved') }}</span>
    </span>
    <GnButton v-if="openConflicts && conflicts" size="sm" tone="warn" data-testid="op-open" @click="emit('open')">{{ t('ops.openConflicts') }}</GnButton>
    <GnButton v-if="kind === 'rebase'" size="sm" variant="ghost" :disabled="busy" data-testid="op-skip" @click="asking = 'skip'">{{ t('ops.skip') }}</GnButton>
    <GnButton size="sm" variant="danger" :disabled="busy" data-testid="op-abort" @click="asking = 'abort'"><GnIcon name="x" />{{ t(ABORT[kind]) }}</GnButton>
    <GnButton size="sm" variant="primary" :disabled="blocked || busy" :title="blocked ? t('rv.opContinueNeedsResolve') : ''" :aria-description="blocked ? t('rv.opContinueNeedsResolve') : undefined" data-testid="op-continue" @click="run('continue')">
      <GnIcon name="check" />{{ t(CONTINUE[kind]) }}
    </GnButton>
    <ConfirmDialog v-if="asking === 'abort'" :title="t(ABORT_TITLE[kind])" :lines="[t('rv.opAbortBody')]" :confirm-label="t('rv.opAbort')" danger @confirm="run('abort')" @cancel="asking = null" />
    <ConfirmDialog v-if="asking === 'skip'" :title="t('ops.skipTitle')" :lines="[t('ops.skipBody')]" :confirm-label="t('ops.skip')" danger @confirm="run('skip')" @cancel="asking = null" />
  </div>
</template>

<style scoped lang="scss">
.opb {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 10px;
  padding: 6px 14px;
  background: color-mix(in srgb, var(--gn-warn) 9%, var(--gn-surface));
  border-bottom: 1px solid color-mix(in srgb, var(--gn-warn) 40%, var(--gn-border));
  color: var(--gn-text);
  &__msg { flex: 1 1 220px; display: inline-flex; align-items: center; flex-wrap: wrap; gap: 4px 8px; min-width: 0; }
  &__icon { color: var(--gn-warn); }
  &__refs b { font-weight: 600; font-family: var(--gn-mono); }
  &__count { color: var(--gn-muted); font-size: 12px; }
  &__sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
}
</style>
