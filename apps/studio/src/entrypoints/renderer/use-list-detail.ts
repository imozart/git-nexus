// Lista com detalhe (Ferramentas > Operações e Tags): lado a lado com espaço; com pouco espaço, o detalhe abre dentro da lista, abaixo do item. Teclado: só o item
// escolhido entra na ordem do Tab, e as setas, Home e End trocam de item.
import { computed, nextTick, ref, type ComputedRef, type Ref } from 'vue';
import { DETAIL_LIMITS } from './width-core';
import { useBand } from './use-element-width';

export interface ListDetail<T> {
  /** Cabem os dois lado a lado. */
  split: ComputedRef<boolean>;
  selected: ComputedRef<T | null>;
  /** Este item entra na ordem do Tab. */
  tabStop: (item: T) => boolean;
  toggle: (item: T) => void;
  onKey: (e: KeyboardEvent, item: T) => void;
}

/** `root` contém as linhas; o botão de cada linha leva `data-pick`. */
export function useListDetail<T>(items: ComputedRef<T[]> | Ref<T[]>, keyOf: (x: T) => string, root: Ref<HTMLElement | null>): ListDetail<T> {
  const band = useBand(root, DETAIL_LIMITS);
  const split = computed(() => band.value === 'wide');
  const key = ref<string | null>(null);
  const find = (k: string | null): T | null => (k === null ? null : (items.value.find((x) => keyOf(x) === k) ?? null));
  // com os dois lado a lado há sempre um detalhe na tela; com pouco espaço, só quando a pessoa abre
  const selected = computed(() => find(key.value) ?? (split.value ? (items.value[0] ?? null) : null));
  const current = (): T | null => selected.value ?? items.value[0] ?? null;

  return {
    split,
    selected,
    tabStop: (item) => {
      const c = current();
      return !!c && keyOf(c) === keyOf(item);
    },
    toggle: (item) => {
      const same = selected.value && keyOf(selected.value) === keyOf(item);
      key.value = same && !split.value ? null : keyOf(item);
    },
    onKey: (e, item) => {
      if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
      e.preventDefault();
      const list = items.value;
      const i = list.findIndex((x) => keyOf(x) === keyOf(item));
      const to = e.key === 'Home' ? 0 : e.key === 'End' ? list.length - 1 : Math.min(list.length - 1, Math.max(0, i + (e.key === 'ArrowDown' ? 1 : -1)));
      const next = list[to];
      if (!next) return;
      key.value = keyOf(next);
      void nextTick(() => root.value?.querySelectorAll<HTMLElement>('[data-pick]')[to]?.focus());
    },
  };
}
