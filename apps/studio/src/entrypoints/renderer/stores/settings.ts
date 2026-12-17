import { defineStore } from 'pinia';
import { computed, ref } from 'vue';
import type { SettingsSection } from '../settings-core';
import { HOME_TAB, SETTINGS_TAB, useWorkspaceStore } from './workspace';

/**
 * As configurações (#420): uma página numa aba fixa. A paleta, o atalho Ctrl+, e a engrenagem da barra a abrem; `open('git')` abre direto na seção
 * pedida, e `open('git', 'git-sign')` também leva ao campo: é como o resto do app aponta para cá. `close()` volta à tela de onde a pessoa veio.
 */
export const useSettingsStore = defineStore('settings', () => {
  const ws = useWorkspaceStore();
  /** A página está na frente. */
  const isOpen = computed(() => ws.activeId === SETTINGS_TAB);
  /** A seção pedida na abertura (a página a lê e a consome); `null` = a que ela mesma escolher. Sobe `n` a cada pedido. */
  const target = ref<{ section: SettingsSection; field?: string; n: number } | null>(null);
  /** De onde a pessoa veio (para onde `close()` volta). */
  const back = ref(HOME_TAB);
  /** O repositório da aba de onde a pessoa veio: as opções "só deste repositório" (Git) valem para ele. */
  const fromRepo = computed(() => ws.tabs.find((x) => x.id === back.value)?.repo ?? null);
  function open(section?: SettingsSection, field?: string): void {
    target.value = section ? { section, field, n: (target.value?.n ?? 0) + 1 } : null;
    if (ws.activeId !== SETTINGS_TAB) back.value = ws.activeId;
    ws.openSettings();
  }
  function close(): void {
    if (ws.activeId !== SETTINGS_TAB) return;
    ws.activeId = ws.tabs.some((x) => x.id === back.value) ? back.value : HOME_TAB;
  }
  return { isOpen, target, fromRepo, open, close };
});
