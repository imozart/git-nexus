<script setup lang="ts">
import { computed, useId } from 'vue';
import { GnButton, GnDialog, GnIcon, type GnIconName } from '@git-nexus/ui-kit';
import { t } from '../i18n';

// A confirmação (#421, parte 4). Numa ação que apaga ou não tem volta (`danger`): o ícone de perigo num quadrado, a explicação do que
// acontece, uma opção extra quando cabe (`option-label` + `v-model:option`: "Apagar também no remoto", "Não perguntar de novo") e o
// botão vermelho. Sem `danger`, fica como antes: título, explicação e o botão azul.
const props = defineProps<{
  title: string;
  lines: string[];
  confirmLabel: string;
  danger?: boolean;
  /** O ícone do quadrado (e do botão vermelho). Padrão, com `danger`: `alert`; quem apaga passa `trash`. */
  icon?: GnIconName;
  /** O texto da opção extra; sem ele, não há caixa de marcar. */
  optionLabel?: string;
}>();
const option = defineModel<boolean>('option', { default: false });
const emit = defineEmits<{ (e: 'confirm'): void; (e: 'cancel'): void }>();
const titleId = useId();
const textId = useId();
const mark = computed<GnIconName | null>(() => props.icon ?? (props.danger ? 'alert' : null));
</script>

<template>
  <!-- foco inicial em Cancelar: Enter nunca confirma uma ação destrutiva sem querer; Esc e clique no fundo cancelam -->
  <GnDialog role="alertdialog" width="min(520px, 92vw)" :labelledby="titleId" :describedby="textId" initial-focus="[data-cancel]" @close="emit('cancel')">
    <div class="dlg__body" :class="{ 'dlg__body--danger': danger }" :data-danger="danger ? 'true' : undefined">
      <span v-if="mark" class="dlg__mark" aria-hidden="true" data-testid="confirm-mark"><GnIcon :name="mark" :size="18" /></span>
      <div class="dlg__main">
        <h3 :id="titleId">{{ title }}</h3>
        <div :id="textId" class="dlg__text">
          <p v-for="l in lines" :key="l">{{ l }}</p>
        </div>
        <!-- conteúdo extra (a previsão de conflito, #298) -->
        <slot />
        <label v-if="optionLabel" class="dlg__opt"><input v-model="option" type="checkbox" data-testid="confirm-option" /> {{ optionLabel }}</label>
      </div>
    </div>
    <div class="dlg__btns">
      <GnButton data-cancel @click="emit('cancel')">{{ t('dlg.cancel') }}</GnButton>
      <GnButton v-if="danger" variant="primary" tone="danger" data-testid="confirm-go" @click="emit('confirm')">
        <GnIcon v-if="icon" :name="icon" />{{ confirmLabel }}
      </GnButton>
      <GnButton v-else variant="primary" data-testid="confirm-go" @click="emit('confirm')">{{ confirmLabel }}</GnButton>
    </div>
  </GnDialog>
</template>

<style scoped lang="scss">
.dlg {
  &__body {
    display: flex;
    gap: 14px;
    padding: 18px 20px 16px;
    h3 { margin: 0 0 8px; font-size: 15px; }
  }
  &__main { flex: 1; min-width: 0; }
  &__text p { margin: 0 0 8px; color: var(--gn-muted); word-break: break-word; }
  // o quadrado do ícone, como no estado vazio: tingido com a cor do perigo
  &__mark {
    display: grid;
    place-items: center;
    flex: none;
    width: 34px;
    height: 34px;
    border-radius: var(--gn-radius);
    color: var(--gn-danger);
    background: color-mix(in srgb, var(--gn-danger) 14%, transparent);
  }
  &__opt {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-top: 10px;
    cursor: pointer;
    input { margin: 0; accent-color: var(--gn-danger); }
  }
  &__btns {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
    padding: 12px 20px;
    border-top: 1px solid var(--gn-border);
  }
}
</style>
