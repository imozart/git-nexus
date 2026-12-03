// Largura de um elemento, acompanhada por ResizeObserver. Sem laço: quem usa observa um contêiner cuja largura não depende do que muda (só classes e conteúdo de
// dentro), e o valor só muda quando a largura inteira, em pixels, muda.
import { computed, onBeforeUnmount, ref, watch, type ComputedRef, type Ref } from 'vue';
import { bandOf, type Band, type Limits } from './width-core';

export function useElementWidth(el: Ref<HTMLElement | null | undefined>): Ref<number> {
  const width = ref(0);
  let ro: ResizeObserver | undefined;
  const set = (w: number): void => {
    const n = Math.round(w);
    if (n > 0 && n !== width.value) width.value = n; // 0 = escondido: guarda a última largura
  };
  watch(
    el,
    (e) => {
      ro?.disconnect();
      if (!e || typeof ResizeObserver === 'undefined') return;
      set(e.clientWidth);
      ro = new ResizeObserver(([entry]) => set(entry?.contentRect.width ?? 0));
      ro.observe(e);
    },
    { immediate: true, flush: 'post' },
  );
  onBeforeUnmount(() => ro?.disconnect());
  return width;
}

/** A faixa do elemento. Arrastar um divisor muda a largura a cada quadro, mas a tela só se refaz quando a FAIXA muda. */
export function useBand(el: Ref<HTMLElement | null | undefined>, limits: Limits): ComputedRef<Band> {
  const width = useElementWidth(el);
  return computed(() => bandOf(width.value, limits));
}
