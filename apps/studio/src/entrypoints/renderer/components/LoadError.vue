<script setup lang="ts">
// Erro ao CARREGAR uma área (#421, parte 2): a área inteira vira o estado de erro, sempre igual. O título diz o que não carregou; a frase,
// o que continua funcionando; "Tentar de novo" carrega de novo e "Ver detalhes" mostra a mensagem do Git (ou do servidor) como veio.
// Com `stale` (a lista já tinha dados e só a atualização falhou), não apaga a tela: vira uma nota com "Tentar de novo" acima dos dados antigos.
// O erro de uma AÇÃO não é este: fica numa nota (GnAlert) perto de onde se pediu, e o conteúdo continua na tela.
import { ref, useId } from 'vue';
import { GnAlert, GnButton, GnEmptyState, GnIcon, type GnIconName } from '@git-nexus/ui-kit';
import { t } from '../i18n';

const props = withDefaults(
  defineProps<{
    /** O que não carregou ("Não consegui ler os stashes"). */
    heading: string;
    /** A mensagem como veio (vai em "Ver detalhes"). */
    error: string;
    /** O que continua funcionando; o padrão é "O resto do app continua funcionando." */
    text?: string;
    icon?: GnIconName;
    compact?: boolean;
    /** Enquanto carrega de novo, o botão fica desligado. */
    busy?: boolean;
    /** Já há dados na tela (de antes): mostra a nota, não o estado de erro. */
    stale?: boolean;
  }>(),
  { text: undefined, icon: 'alert', compact: false, busy: false, stale: false },
);
const emit = defineEmits<{ retry: [] }>();

const open = ref(false);
const id = useId();
</script>

<template>
  <GnAlert v-if="props.stale" class="le__note" data-testid="load-error">
    {{ t('err.staleNote', { what: props.heading }) }}
    <template #actions>
      <GnButton size="sm" :disabled="props.busy" data-testid="load-error-retry" @click="emit('retry')"><GnIcon name="refresh" /> {{ t('err.retry') }}</GnButton>
      <GnButton size="sm" variant="ghost" :aria-expanded="open" :aria-controls="id" data-testid="load-error-details" @click="open = !open">{{ t(open ? 'err.hideDetails' : 'err.details') }}</GnButton>
    </template>
  </GnAlert>
  <GnEmptyState v-else :icon="props.icon" tone="danger" :heading="props.heading" :text="props.text ?? t('err.stillWorks')" :compact="props.compact" class="le" data-testid="load-error">
    <GnButton size="sm" :disabled="props.busy" data-testid="load-error-retry" @click="emit('retry')"><GnIcon name="refresh" /> {{ t('err.retry') }}</GnButton>
    <GnButton size="sm" variant="ghost" :aria-expanded="open" :aria-controls="id" data-testid="load-error-details" @click="open = !open">{{ t(open ? 'err.hideDetails' : 'err.details') }}</GnButton>
  </GnEmptyState>
  <pre v-show="open" :id="id" class="le__detail mono" data-testid="load-error-detail">{{ props.error }}</pre>
</template>

<style scoped lang="scss">
.le__detail {
  max-width: 560px;
  max-height: 220px;
  margin: 0 auto var(--gn-space-4);
  padding: 8px 10px;
  overflow: auto;
  font-size: var(--gn-fs-detail);
  line-height: 1.5;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  color: var(--gn-text-2);
  background: var(--gn-surface-2);
  border: 1px solid var(--gn-border);
  border-radius: var(--gn-radius);
}
</style>
