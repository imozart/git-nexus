<script setup lang="ts">
// Barra "mesclador externo" do arquivo em conflito: abre o programa escolhido numa CÓPIA e, depois que a pessoa salva lá, usa o resultado. Nada é marcado como resolvido
// sem o clique, e a cópia aberta sobrevive à troca de tela (`merge-tool.ts`).
import { computed, ref } from 'vue';
import { GnButton, GnIcon, GnTooltip } from '@git-nexus/ui-kit';
import { api, errMsg } from '../api';
import { chosen } from '../external-tools';
import { mergeToolKey, mergeToolSessions } from '../merge-tool';
import { t } from '../i18n';

const props = defineProps<{ repoId: string; repoPath: string; filePath: string; busy?: boolean; /** Dentro da barra do resolvedor (#414): sem borda nem faixa própria. */ inline?: boolean }>();
const emit = defineEmits<{ (e: 'use', text: string, done: () => Promise<void>): void }>();

const key = computed(() => mergeToolKey(props.repoId, props.filePath));
const session = computed(() => mergeToolSessions.get(key.value));
const working = ref(false);
const error = ref('');

async function guard(fn: () => Promise<void>): Promise<void> {
  working.value = true;
  error.value = '';
  try {
    await fn();
  } catch (e) {
    error.value = errMsg(e);
  } finally {
    working.value = false;
  }
}
const open = () =>
  guard(async () => {
    const k = key.value;
    const s = await api.openMergeTool(props.repoPath, props.filePath, chosen('merge'));
    mergeToolSessions.set(k, s);
  });
async function close(k: string, id: string): Promise<void> {
  mergeToolSessions.delete(k);
  await api.closeMergeTool(id).catch(() => undefined);
}
const discard = () => guard(() => close(key.value, session.value!.id));
const use = () =>
  guard(async () => {
    const k = key.value;
    const { id } = session.value!;
    const r = await api.readMergeTool(id);
    if (!r) {
      mergeToolSessions.delete(k); // a cópia fica na pasta temporária: pode ter trabalho da pessoa
      error.value = t('mtool.gone');
    } else if (!r.changed) error.value = t('mtool.unchanged');
    else if (r.unresolved) error.value = t('mtool.unresolved');
    else emit('use', r.text, () => close(k, id));
  });
</script>

<template>
  <div class="mtb" :class="{ 'mtb--inline': inline }" role="group" :aria-label="t('mtool.group')" data-testid="merge-tool">
    <template v-if="session">
      <span class="mtb__msg" role="status" data-testid="merge-tool-status">{{ t('mtool.opened', { app: session.app }) }}</span>
      <GnButton size="sm" variant="primary" :disabled="busy || working" data-testid="merge-tool-use" @click="use">{{ t('mtool.use') }}</GnButton>
      <GnButton size="sm" variant="ghost" :disabled="busy || working" data-testid="merge-tool-discard" @click="discard">{{ t('mtool.discard') }}<GnTooltip :text="t('mtool.discardTip')" /></GnButton>
    </template>
    <GnButton v-else size="sm" :disabled="busy || working" data-testid="merge-tool-open" @click="open"><GnIcon name="external" />{{ t('mtool.open') }}<GnTooltip :text="t('mtool.openTip')" /></GnButton>
    <p v-if="error" class="mtb__err" role="alert" data-testid="merge-tool-error">{{ error }}</p>
  </div>
</template>

<style scoped lang="scss">
.mtb {
  display: flex; flex: none; flex-wrap: wrap; align-items: center; gap: 8px; padding: 6px 12px; border-bottom: 1px solid var(--gn-border);
  &--inline { padding: 0; border-bottom: 0; }
  &__msg { color: var(--gn-muted); font-size: 12px; }
  &__err { flex-basis: 100%; margin: 0; color: var(--gn-danger); font-size: 12px; }
}
</style>
