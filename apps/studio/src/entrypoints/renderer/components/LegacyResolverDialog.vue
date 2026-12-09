<script setup lang="ts">
// Pergunta, uma vez só, por que a pessoa voltou para a tela antiga de conflitos (issue #299). Nada é enviado: o motivo é opcional, fica só no campo e a
// pessoa pode copiá-lo (com a versão e quantas vezes voltou) para abrir uma issue.
import { ref } from 'vue';
import { GnButton, GnDialog } from '@git-nexus/ui-kit';
import { api } from '../api';
import { legacyReport, OLD_RESOLVER_REMOVED_IN } from '../conflict-resolver-core';
import { askLegacyReason, legacyUses } from '../conflict-resolver-pref';
import { t } from '../i18n';

const reason = ref('');
const copied = ref(false);

async function copy(): Promise<void> {
  const text = legacyReport(
    { reason: reason.value, version: localStorage.getItem('gitnexus.lastVersion') ?? '-', uses: legacyUses.value },
    { title: t('legacy.reportTitle'), reason: t('legacy.reportReason'), version: t('legacy.reportVersion'), uses: t('legacy.reportUses') },
  );
  await api.copyText(text).catch(() => undefined);
  copied.value = true;
}

function close(): void {
  askLegacyReason.value = false;
  reason.value = '';
  copied.value = false;
}
</script>

<template>
  <GnDialog v-if="askLegacyReason" width="min(500px, 92vw)" labelledby="legacy-title" describedby="legacy-desc" initial-focus="textarea" @close="close">
    <div class="lr" data-testid="legacy-dialog">
      <h3 id="legacy-title">{{ t('legacy.title') }}</h3>
      <p id="legacy-desc" class="lr__hint">{{ t('legacy.desc', { version: OLD_RESOLVER_REMOVED_IN }) }}</p>
      <label class="lr__label" for="legacy-reason">{{ t('legacy.reason') }}</label>
      <textarea id="legacy-reason" v-model="reason" class="lr__text" rows="4" data-testid="legacy-reason" :placeholder="t('legacy.placeholder')" />
      <p class="lr__hint">{{ t('legacy.privacy') }}</p>
      <p v-if="copied" class="lr__ok" role="status" data-testid="legacy-copied">{{ t('legacy.copied') }}</p>
      <div class="lr__btns">
        <GnButton data-testid="legacy-copy" @click="copy">{{ t('legacy.copy') }}</GnButton>
        <GnButton variant="primary" data-testid="legacy-close" @click="close">{{ t('legacy.close') }}</GnButton>
      </div>
    </div>
  </GnDialog>
</template>

<style scoped lang="scss">
.lr {
  padding: 18px 20px;
  h3 { margin: 0 0 8px; font-size: 15px; }
  &__hint { margin: 6px 0 0; font-size: 12px; color: var(--gn-muted); }
  &__label { display: block; margin-top: 12px; font-size: 12px; font-weight: 600; }
  &__text { width: 100%; margin-top: 4px; resize: vertical; font: inherit; }
  &__ok { margin: 8px 0 0; font-size: 12px; color: var(--gn-success); }
  &__btns { display: flex; justify-content: flex-end; gap: 8px; margin-top: 14px; }
}
</style>
