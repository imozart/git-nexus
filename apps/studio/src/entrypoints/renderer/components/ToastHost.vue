<script setup lang="ts">
// O canto dos avisos (#421, parte 3): embaixo à direita, acima da barra de status, o mais novo embaixo (perto de onde o olho já está).
// A região fica sempre na página (o leitor de tela anuncia o aviso que entra: cada um é status, ou alerta se for erro).
import { GnToast } from '@git-nexus/ui-kit';
import { t } from '../i18n';
import { useToastsStore } from '../stores/toasts';

const toasts = useToastsStore();
</script>

<template>
  <section class="toasts" :aria-label="t('toast.region')" data-testid="toasts">
    <TransitionGroup name="gn-list" tag="div" class="toasts__list gn-list">
      <GnToast
        v-for="x in toasts.list"
        :key="x.id"
        :tone="x.tone"
        :heading="x.text"
        :text="x.detail"
        :action-label="x.action?.label"
        :close-label="t('err.closeNote')"
        :data-tone="x.tone"
        :data-toast-id="x.id"
        data-testid="toast"
        @mouseenter="toasts.pause(x.id)"
        @mouseleave="toasts.resume(x.id)"
        @focusin="toasts.pause(x.id)"
        @focusout="toasts.resume(x.id)"
        @action="toasts.run(x)"
        @close="toasts.dismiss(x.id)"
      />
    </TransitionGroup>
  </section>
</template>

<style scoped lang="scss">
.toasts {
  position: fixed;
  right: 16px;
  bottom: 36px; // acima da barra de status
  z-index: var(--gn-z-toast);
  pointer-events: none; // a área vazia em volta não bloqueia cliques; cada aviso liga de volta
  // o mais novo vem primeiro na página (é o primeiro que o leitor de tela e os testes acham) e fica embaixo na tela, perto da barra de status
  &__list { display: flex; flex-direction: column-reverse; align-items: flex-end; gap: 8px; }
}
</style>
