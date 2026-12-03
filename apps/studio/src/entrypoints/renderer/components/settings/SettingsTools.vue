<script setup lang="ts">
// Configurações > Ferramentas externas: qual editor e qual terminal abrem o repositório, e qual mesclador abre um conflito. Vale na hora. O comando próprio é conferido aqui (para avisar enquanto se
// digita) e de novo no processo principal, que pede a permissão da pessoa antes da primeira execução.
import { computed, onMounted, ref } from 'vue';
import { GnButton } from '@git-nexus/ui-kit';
import { api, errMsg } from '../../api';
import { chosen, toolChoice } from '../../external-tools';
import { t, type MessageKey } from '../../i18n';
import { commandProblem, type CommandProblem, type ToolInfo, type ToolKind } from '../../../../shared/tool-command';
import ComboBox from '../ComboBox.vue';

const KINDS: readonly ToolKind[] = ['editor', 'terminal', 'merge'];
const found = ref<Record<ToolKind, ToolInfo[]>>({ editor: [], terminal: [], merge: [] });
const listed = ref(false);
const busy = ref<ToolKind | null>(null);
const status = ref<{ kind: ToolKind; ok: boolean; text: string } | null>(null);

onMounted(async () => {
  try {
    const r = await api.listExternalTools();
    found.value = { editor: r.editors, terminal: r.terminals, merge: r.mergers };
    listed.value = true;
  } catch (e) {
    status.value = { kind: 'editor', ok: false, text: errMsg(e) };
  }
});

const LABEL: Record<ToolKind, MessageKey> = { editor: 'settings.tools.editor', terminal: 'settings.tools.terminal', merge: 'settings.tools.merge' };
const label = (k: ToolKind): string => t(LABEL[k]);
const options = computed(() =>
  Object.fromEntries(
    KINDS.map((k) => {
      const id = toolChoice[k].value.id;
      const known = id === 'auto' || id === 'custom' || found.value[k].some((x) => x.id === id);
      return [
        k,
        [
          { value: 'auto', label: t('settings.tools.auto') },
          ...found.value[k].map((x) => ({ value: x.id, label: x.name })),
          // o escolhido não está neste computador (desinstalado, ou veio de um arquivo importado): continua à vista
          ...(known || !listed.value ? [] : [{ value: id, label: t('settings.tools.missing', { id }) }]),
          { value: 'custom', label: t('settings.tools.custom') },
        ],
      ];
    }),
  ) as Record<ToolKind, { value: string; label: string }[]>,
);
const PROBLEM: Record<CommandProblem, MessageKey> = {
  empty: 'settings.tools.err.empty',
  long: 'settings.tools.err.long',
  newline: 'settings.tools.err.newline',
  quotes: 'settings.tools.err.quotes',
  placeholder: 'settings.tools.err.placeholder',
  script: 'settings.tools.err.script',
  mergePlaceholder: 'settings.tools.err.mergePlaceholder',
  mergeMissing: 'settings.tools.err.mergeMissing',
};
/** Os nomes entre chaves entram como parâmetro: a chave é a marca de parâmetro dos textos. */
const MERGE_NAMES = { file: '{file}', line: '{line}', base: '{base}', local: '{local}', remote: '{remote}', merged: '{merged}' };
const hint = (k: ToolKind): string => (k === 'merge' ? t('settings.tools.mergeCommandHint', MERGE_NAMES) : t('settings.tools.commandHint', MERGE_NAMES));
const problem = (k: ToolKind): string => {
  const c = toolChoice[k].value;
  const p = c.id === 'custom' ? commandProblem(c.command ?? '', k) : null;
  return p ? t(PROBLEM[p], MERGE_NAMES) : '';
};

function pick(k: ToolKind, id: string): void {
  status.value = null;
  toolChoice[k].value = id === 'custom' ? { id, command: toolChoice[k].value.command ?? '' } : { id };
}
function type(k: ToolKind, command: string): void {
  status.value = null;
  toolChoice[k].value = { id: 'custom', command };
}
async function test(k: ToolKind): Promise<void> {
  busy.value = k;
  status.value = null;
  try {
    const r = await api.testExternalTool(k, chosen(k));
    status.value = { kind: k, ok: true, text: t('settings.tools.testOk', { app: r.app }) };
  } catch (e) {
    status.value = { kind: k, ok: false, text: errMsg(e) };
  } finally {
    busy.value = null;
  }
}
</script>

<template>
  <div>
    <p class="sd__hint">{{ t('settings.tools.scope') }}</p>
    <div v-for="k in KINDS" :key="k" class="sd__field" :data-setting="`tool-${k}`">
      <span>{{ label(k) }}</span>
      <div class="st__row">
        <ComboBox class="sd__combo sd__combo--wide" block :options="options[k]" :model-value="toolChoice[k].value.id" :aria-label="label(k)" :data-testid="`settings-tool-${k}`" @update:model-value="pick(k, $event as string)" />
        <GnButton size="sm" :disabled="busy !== null || !!problem(k)" :aria-label="`${t('settings.tools.test')}: ${label(k)}`" :data-testid="`settings-tool-${k}-test`" @click="test(k)">{{ t('settings.tools.test') }}</GnButton>
      </div>
      <template v-if="toolChoice[k].value.id === 'custom'">
        <input
          class="sd__input"
          type="text"
          spellcheck="false"
          autocomplete="off"
          :value="toolChoice[k].value.command"
          :aria-label="`${t('settings.tools.command')}: ${label(k)}`"
          :aria-invalid="!!problem(k)"
          :aria-describedby="`st-hint-${k}`"
          :data-testid="`settings-tool-${k}-command`"
          @input="type(k, ($event.target as HTMLInputElement).value)"
        />
        <small :id="`st-hint-${k}`" class="sd__hint sd__hint--field">{{ hint(k) }}</small>
      </template>
      <p v-if="problem(k)" class="sd__status sd__status--err" role="alert" :data-testid="`settings-tool-${k}-error`">{{ problem(k) }}</p>
      <p v-else-if="status?.kind === k && !status.ok" class="sd__status sd__status--err" role="alert" :data-testid="`settings-tool-${k}-error`">{{ status.text }}</p>
      <p class="sd__status sd__status--ok" role="status" :data-testid="`settings-tool-${k}-status`">{{ status?.kind === k && status.ok ? status.text : '' }}</p>
    </div>
  </div>
</template>

<style scoped lang="scss">
.st__row { display: flex; align-items: center; gap: 8px; }
</style>
