<script setup lang="ts">
// A bissecção na faixa de operação (#303, sobre a faixa de #284): enquanto há `git bisect` em andamento (começado no app ou no terminal), toda visão
// do repositório mostra o commit em teste, quanto falta e Bom / Ruim / Pular / Desfazer / Encerrar; achado o culpado, mostra o resultado e leva ao
// painel. Encerrar devolve o branch de onde se começou.
import { computed } from 'vue';
import { GnButton, GnTooltip } from '@git-nexus/ui-kit';
import type { RepositoryMeta } from '@git-nexus/git-core/pure';
import { useBisectActions } from '../bisect-actions';
import { t } from '../i18n';
import { useWorkspaceStore } from '../stores/workspace';

const props = defineProps<{ repo: RepositoryMeta }>();
const ws = useWorkspaceStore();
const st = computed(() => ws.bisect[props.repo.id]);
const actions = useBisectActions(() => props.repo);
const running = computed(() => !!st.value?.run?.running);

const line = computed(() => {
  const s = st.value;
  if (!s) return '';
  if (s.culprit) return t('bs.bar.found', { hash: s.culprit.short, subject: s.culprit.subject });
  if (s.ambiguous.length) return t('bs.bar.ambiguous', { n: s.ambiguous.length });
  if (running.value) return t('bs.bar.running', { hash: s.current?.short ?? '' });
  if (!s.bad || !s.good.length) return t('bs.bar.needMarks');
  return t('bs.bar.testing', { hash: s.current?.short ?? '', subject: s.current?.subject ?? '', steps: s.steps, n: s.remaining });
});
const done = computed(() => !!st.value?.culprit || !!st.value?.ambiguous.length);
</script>

<template>
  <section v-if="st?.active" class="bb" :aria-label="t('bs.bar.label')" data-testid="bisect-bar">
    <span class="bb__kind">{{ t('bs.bar.kind') }}</span>
    <span class="bb__text" data-testid="bisect-bar-text">{{ line }}</span>
    <span class="bb__spacer" />
    <template v-if="!done && !running">
      <GnButton size="sm" tone="success" :disabled="actions.busy.value" data-testid="bb-good" @click="actions.mark('good')">{{ t('bs.markGood') }}</GnButton>
      <GnButton size="sm" tone="danger" :disabled="actions.busy.value" data-testid="bb-bad" @click="actions.mark('bad')">{{ t('bs.markBad') }}</GnButton>
      <GnButton size="sm" :disabled="actions.busy.value" data-testid="bb-skip" @click="actions.mark('skip')">{{ t('bs.markSkip') }}<GnTooltip :text="t('bs.skipTip')" /></GnButton>
      <GnButton size="sm" variant="ghost" :disabled="actions.busy.value || !st.undoable" data-testid="bb-undo" @click="actions.undo()">{{ t('bs.undo') }}</GnButton>
    </template>
    <GnButton size="sm" variant="ghost" data-testid="bb-open" @click="ws.openTools(repo, 'bisect')">{{ done ? t('bs.bar.result') : t('bs.bar.open') }}</GnButton>
    <GnButton size="sm" variant="ghost" tone="danger" :disabled="actions.busy.value" data-testid="bb-end" @click="actions.reset()">{{ t('bs.end') }}<GnTooltip :text="t('bs.endTip', { to: st.original })" /></GnButton>
  </section>
  <p v-if="actions.error.value" class="bb__err" role="alert">{{ actions.error.value }}</p>
  <p class="bb__note" role="status" data-testid="bisect-bar-note">{{ actions.note.value }}</p>
</template>

<style scoped lang="scss">
.bb {
  display: flex; flex-wrap: wrap; align-items: center; gap: 6px 8px; padding: 6px 14px; border-bottom: 1px solid var(--gn-warn); background: color-mix(in srgb, var(--gn-warn) 10%, transparent);
  &__kind { font-weight: 600; font-size: 12px; }
  &__text { font-size: 12px; min-width: 0; overflow-wrap: anywhere; }
  &__spacer { flex: 1; }
  &__err { margin: 0; padding: 6px 14px; color: var(--gn-danger); }
  &__note { margin: 0; padding: 0 14px; font-size: 12px; color: var(--gn-muted); &:empty { display: none; } }
}
</style>
