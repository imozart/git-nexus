<script setup lang="ts">
// Paleta de comandos (Ctrl+K), no estilo novo (#419): a busca no topo, as seções Ações e Repositórios com o ícone de cada comando, o atalho
// (ou os grupos do repositório) à direita e o rodapé com as teclas. É um combobox: o foco fica no campo e as setas movem a linha ativa.
import { GnButton, GnIcon, GnTooltip } from '@git-nexus/ui-kit';
import { computed, nextTick, ref, watch } from 'vue';
import { t } from '../i18n';
import { commandIcon, paletteOrder, paletteSections } from '../palette-core';
import { shortcutLabel, useCommandsStore, type Command } from '../stores/commands';

const store = useCommandsStore();
const query = ref('');
const index = ref(0);
const input = ref<HTMLInputElement>();
const listEl = ref<HTMLElement>();

const found = computed<Command[]>(() => (store.isOpen ? store.search(query.value) : []));
const sections = computed(() => paletteSections(found.value, !!query.value.trim()));
/** A ordem da tela (as seções na ordem em que aparecem): é por ela que as setas andam. */
const results = computed(() => paletteOrder(found.value, !!query.value.trim()));
const active = computed(() => results.value[index.value]);

watch(
  () => store.isOpen,
  async (open) => {
    if (!open) return;
    query.value = '';
    index.value = 0;
    await nextTick();
    input.value?.focus();
  },
);
watch(query, () => (index.value = 0));

function go(i: number): void {
  if (!results.value.length) return;
  index.value = (i + results.value.length) % results.value.length;
  void nextTick(() => listEl.value?.querySelector('.cp__item--on')?.scrollIntoView({ block: 'nearest' }));
}

function onKey(ev: KeyboardEvent): void {
  const k = ev.key;
  if (k === 'ArrowDown') (ev.preventDefault(), go(index.value + 1));
  else if (k === 'ArrowUp') (ev.preventDefault(), go(index.value - 1));
  else if (k === 'PageDown') (ev.preventDefault(), go(Math.min(index.value + 8, results.value.length - 1)));
  else if (k === 'PageUp') (ev.preventDefault(), go(Math.max(index.value - 8, 0)));
  else if (k === 'Enter') {
    ev.preventDefault();
    if (active.value) void store.run(active.value);
  } else if (k === 'Escape') (ev.preventDefault(), store.close());
}

const optId = (i: number) => `cp-opt-${i}`;
const sectionLabel = (id: 'actions' | 'repos') => t(id === 'actions' ? 'palette.actions' : 'palette.repos');
/** O nome acessível: o título inteiro, o atalho e os grupos (o que a linha mostra, em palavras). */
const optLabel = (c: Command) => [c.title, store.shortcutOf(c) ? shortcutLabel(store.shortcutOf(c)!) : c.hint].filter(Boolean).join(', ');

/** O atalho da folha de atalhos (pode ter sido remapeado). */
const sheetKey = computed(() => {
  const c = store.isOpen ? store.listed().find((x) => x.id === 'app.shortcuts') : undefined;
  const sc = c && store.shortcutOf(c);
  return sc ? shortcutLabel(sc) : '';
});

function openSheet(): void {
  store.close();
  store.sheetOpen = true;
}
</script>

<template>
  <Teleport to="body">
    <div v-if="store.isOpen" class="cp" @mousedown.self="store.close()">
      <div class="cp__box" role="dialog" :aria-label="t('palette.label')" data-testid="palette">
        <div class="cp__top">
          <GnIcon name="search" class="cp__lens" />
          <input
            ref="input"
            v-model="query"
            class="cp__input"
            role="combobox"
            aria-autocomplete="list"
            aria-expanded="true"
            aria-controls="cp-list"
            :aria-activedescendant="active ? optId(index) : undefined"
            :aria-label="t('palette.label')"
            :placeholder="t('palette.placeholder')"
            spellcheck="false"
            autocomplete="off"
            data-testid="palette-input"
            @keydown="onKey"
          />
          <kbd class="cp__kbd cp__esc">Esc</kbd>
        </div>
        <div id="cp-list" ref="listEl" class="cp__list" role="listbox" :aria-label="t('palette.label')">
          <div v-for="s in sections" :key="s.id" class="cp__sec" role="group" :aria-labelledby="'cp-sec-' + s.id" :data-section="s.id" data-testid="palette-section">
            <div :id="'cp-sec-' + s.id" class="cp__group" role="presentation">{{ sectionLabel(s.id) }}</div>
            <div
              v-for="(c, j) in s.items"
              :id="optId(s.start + j)"
              :key="c.id"
              class="cp__item"
              :class="{ 'cp__item--on': s.start + j === index }"
              role="option"
              :aria-selected="s.start + j === index"
              :aria-label="optLabel(c)"
              :data-id="c.id"
              :data-title="c.title"
              @mousemove="index = s.start + j"
              @mousedown.prevent
              @click="store.run(c)"
            >
              <GnIcon :name="commandIcon(c)" class="cp__icon" />
              <span class="cp__title">{{ c.label ?? c.title }}</span>
              <kbd v-if="store.shortcutOf(c)" class="cp__kbd">{{ shortcutLabel(store.shortcutOf(c)!) }}</kbd>
              <span v-else-if="c.hint" class="cp__hint">{{ c.hint }}</span>
            </div>
          </div>
          <p v-if="!results.length" class="cp__empty" role="status">{{ t('palette.empty') }}</p>
        </div>
        <div class="cp__foot" data-testid="palette-foot">
          <span><kbd class="cp__k">↑↓</kbd> {{ t('palette.keyMove') }}</span>
          <span><kbd class="cp__k">Enter</kbd> {{ t('palette.keyRun') }}</span>
          <span><kbd class="cp__k">Esc</kbd> {{ t('palette.keyClose') }}</span>
          <GnButton variant="ghost" size="sm" class="cp__sheet" data-testid="palette-sheet" @mousedown.prevent @click="openSheet">
            <kbd v-if="sheetKey" class="cp__k">{{ sheetKey }}</kbd>{{ t('palette.sheet') }}<GnTooltip :text="t('palette.sheetTip')" />
          </GnButton>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped lang="scss">
.cp {
  position: fixed;
  inset: 0;
  z-index: var(--gn-z-palette);
  display: flex;
  justify-content: center;
  align-items: flex-start;
  padding-top: 12vh;
  background: var(--gn-backdrop);
  animation: gn-fade-in var(--gn-enter) ease-out;
  &__box {
    width: min(640px, 92vw);
    background: var(--gn-surface);
    border: 1px solid var(--gn-border);
    border-radius: var(--gn-radius-lg);
    box-shadow: var(--gn-shadow-lg);
    animation: gn-pop-in var(--gn-enter) ease-out;
    overflow: hidden;
    display: flex;
    flex-direction: column;
  }
  &__top { display: flex; align-items: center; gap: 10px; padding: 0 14px; border-bottom: 1px solid var(--gn-border); }
  &__lens { color: var(--gn-muted); flex: none; }
  &__input { flex: 1; min-width: 0; border: none; border-radius: 0; padding: 13px 0; font-size: 15px; font-weight: 600; background: transparent; &::placeholder { font-weight: 400; } &:focus { outline: none; } &:focus-visible { box-shadow: none; } }
  &__list { max-height: min(52vh, 420px); overflow: auto; padding: 4px 6px 6px; }
  &__group { padding: 10px 10px 4px; font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.08em; color: var(--gn-muted); }
  &__item {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 7px 10px;
    border-radius: var(--gn-radius);
    cursor: pointer;
    &--on { background: color-mix(in srgb, var(--gn-accent) 22%, transparent); }
  }
  &__icon { flex: none; color: var(--gn-muted); }
  &__item--on &__icon { color: var(--gn-t-accent); }
  &__title { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 600; }
  &__hint { font-size: 11px; color: var(--gn-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 40%; }
  &__kbd, &__k { font-family: var(--gn-mono); font-size: 11px; color: var(--gn-muted); border: 1px solid var(--gn-border); border-radius: 4px; padding: 1px 6px; background: var(--gn-bg); white-space: nowrap; }
  &__esc { flex: none; }
  &__empty { margin: 0; padding: 18px; text-align: center; color: var(--gn-muted); }
  &__foot {
    display: flex;
    align-items: center;
    gap: 14px;
    padding: 7px 14px;
    font-size: 11px;
    color: var(--gn-muted);
    border-top: 1px solid var(--gn-border);
    background: var(--gn-bg);
  }
  &__k { padding: 0 4px; margin-right: 2px; }
  &__sheet { margin-left: auto; font-size: 11px; color: var(--gn-muted); }
}
</style>
