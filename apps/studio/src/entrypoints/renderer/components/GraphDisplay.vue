<script setup lang="ts">
// "Exibir ▾" do histórico (#413): o que antes eram cinco controles na barra do grafo mora aqui, num popover (não modal) — o detalhe do commit (mostrar,
// ao lado ou embaixo), a densidade das linhas, as colunas da lista e "Atualizar". Cada mudança vale na hora; quem usa guarda as preferências.
import { computed, nextTick, onBeforeUnmount, ref } from 'vue';
import { GnButton, GnIcon, GnSegmented, GnTooltip } from '@git-nexus/ui-kit';
import { t, type MessageKey } from '../i18n';
import { COLUMN_IDS, type ColumnId, type Density } from '../graph-core';

const props = defineProps<{
  orient: 'side' | 'bottom';
  detail: boolean;
  density: Density;
  hidden: readonly ColumnId[];
  loading?: boolean;
  /** Só o ícone no botão (barra estreita): o nome vai para o tooltip e para o leitor de tela. */
  compact?: boolean;
}>();
const emit = defineEmits<{
  'update:orient': [v: 'side' | 'bottom'];
  'update:detail': [v: boolean];
  'update:density': [v: Density];
  column: [id: ColumnId];
  'reset-columns': [];
  refresh: [];
}>();

const COL_LABEL: Record<ColumnId, MessageKey> = { author: 'gv.col.author', date: 'gv.col.date', hash: 'gv.col.hash' };
const splitOptions = computed(() => [
  { value: 'side', label: t('gv.split.side') },
  { value: 'bottom', label: t('gv.split.bottom') },
]);
const densityOptions = computed(() => [
  { value: 'compact', label: t('gv.density.compact') },
  { value: 'comfortable', label: t('gv.density.comfortable') },
]);

// --- popover: Esc fecha, Tab preso, clique fora fecha, o foco volta ao botão ---------------------------------------------------------------------------------------------
const open = ref(false);
const btn = ref<InstanceType<typeof GnButton>>();
const pop = ref<HTMLElement>();
const btnEl = (): HTMLElement | undefined => btn.value?.$el as HTMLElement | undefined;
const focusables = () => [...(pop.value?.querySelectorAll<HTMLElement>('input:not([disabled]), button:not([disabled]), [tabindex="0"]') ?? [])].filter((el) => el.getClientRects().length > 0);
async function openPop(): Promise<void> {
  open.value = true;
  await nextTick();
  focusables()[0]?.focus();
  document.addEventListener('mousedown', onOutside, true);
}
function closePop(back = true): void {
  open.value = false;
  document.removeEventListener('mousedown', onOutside, true);
  if (back) btnEl()?.focus();
}
function onOutside(e: MouseEvent): void {
  const el = e.target as HTMLElement;
  if (pop.value?.contains(el) || btnEl()?.contains(el)) return;
  closePop(false);
}
function onKey(e: KeyboardEvent): void {
  if (e.key === 'Escape') {
    e.preventDefault();
    e.stopPropagation();
    closePop();
  } else if (e.key === 'Tab') {
    const list = focusables();
    if (!list.length) return;
    const i = list.indexOf(document.activeElement as HTMLElement);
    const to = e.shiftKey ? (i <= 0 ? list.length - 1 : i - 1) : i === list.length - 1 ? 0 : i + 1;
    e.preventDefault();
    list[to]!.focus();
  }
}
onBeforeUnmount(() => document.removeEventListener('mousedown', onOutside, true));
function refresh(): void {
  emit('refresh');
  closePop();
}
</script>

<template>
  <div class="gd">
    <GnButton ref="btn" size="sm" aria-haspopup="dialog" :aria-expanded="open" aria-controls="gd-pop" :aria-label="compact ? t('gv.display') : undefined" data-testid="gv-display" @click="open ? closePop() : openPop()">
      <GnIcon name="eye" /><span v-if="!compact">{{ t('gv.display') }}</span><GnIcon name="chevron-down" class="gd__caret" />
      <GnTooltip :text="t('gv.displayTip')" />
    </GnButton>
    <div v-show="open" id="gd-pop" ref="pop" class="gd__pop" role="dialog" aria-modal="false" :aria-label="t('gv.display')" data-testid="gv-display-pop" @keydown="onKey">
      <section class="gd__sec">
        <h4 class="gd__lbl">{{ t('gv.displayDetail') }}</h4>
        <label class="gd__chk"><input type="checkbox" :checked="detail" data-testid="gv-detail-toggle" @change="emit('update:detail', ($event.target as HTMLInputElement).checked)" /> {{ t('gv.detailShowOpt') }}</label>
        <GnSegmented :model-value="orient" :options="splitOptions" :aria-label="t('gv.split')" data-testid="gv-split" @update:model-value="emit('update:orient', $event as 'side' | 'bottom')" />
      </section>
      <section class="gd__sec">
        <h4 class="gd__lbl">{{ t('gv.density') }}</h4>
        <GnSegmented :model-value="density" :options="densityOptions" :aria-label="t('gv.density')" data-testid="gv-density" @update:model-value="emit('update:density', $event as Density)" />
      </section>
      <section class="gd__sec">
        <h4 class="gd__lbl">{{ t('gv.displayCols') }}</h4>
        <div class="gd__cols">
          <label v-for="id in COLUMN_IDS" :key="id" class="gd__chk"><input type="checkbox" :checked="!hidden.includes(id)" :data-testid="`gv-col-${id}`" @change="emit('column', id)" /> {{ t(COL_LABEL[id]) }}</label>
        </div>
        <GnButton size="sm" variant="ghost" data-testid="gv-col-reset" @click="emit('reset-columns')">{{ t('gv.col.reset') }}</GnButton>
      </section>
      <div class="gd__foot">
        <GnButton size="sm" variant="ghost" :disabled="loading" data-testid="gv-refresh" @click="refresh"><GnIcon name="refresh" />{{ t('rv.refresh') }}</GnButton>
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
.gd {
  position: relative; display: inline-flex;
  &__caret { width: 12px; height: 12px; opacity: 0.7; }
  &__pop {
    position: absolute; right: 0; top: 100%; z-index: var(--gn-z-popover); width: 280px; margin-top: 4px; padding: 10px 12px; display: grid; gap: 12px;
    background: var(--gn-surface); border: 1px solid var(--gn-border); border-radius: var(--gn-radius-lg); box-shadow: var(--gn-shadow-md); white-space: normal;
  }
  &__sec { display: grid; gap: 6px; justify-items: start; }
  &__lbl { margin: 0; font-size: var(--gn-fs-detail); font-weight: var(--gn-fw-label); color: var(--gn-muted); }
  &__chk { display: inline-flex; align-items: center; gap: 6px; font-size: 12.5px; }
  &__cols { display: flex; flex-wrap: wrap; gap: 4px 14px; }
  &__foot { display: flex; justify-content: flex-end; border-top: 1px solid var(--gn-border); padding-top: 8px; }
}
</style>
