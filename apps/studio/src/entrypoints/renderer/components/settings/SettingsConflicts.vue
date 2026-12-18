<script setup lang="ts">
import { GnAlert } from '@git-nexus/ui-kit';
// Configurações > Conflitos: o resolvedor (o novo é o padrão desde a #299; a tela antiga fica por duas versões estáveis), lembrar resoluções (`rerere`) e o estilo dos marcadores (`merge.conflictStyle`).
// As duas últimas são do `git config` (global); o resolvedor é uma preferência do app.
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { legacyUses, newConflictResolver } from '../../conflict-resolver-pref';
import { OLD_RESOLVER_REMOVED_IN } from '../../conflict-resolver-core';
import { api, errMsg } from '../../api';
import { t } from '../../i18n';
import ComboBox from '../ComboBox.vue';

const rerere = ref(false);
const autoupdate = ref(false);
const style = ref('');
const error = ref('');
const saved = ref(false);
let timer: ReturnType<typeof setTimeout> | undefined;

async function load(): Promise<void> {
  try {
    const list = await api.getGitConfig(null);
    rerere.value = list.find((e) => e.key === 'rerere.enabled')?.global === 'true';
    autoupdate.value = list.find((e) => e.key === 'rerere.autoupdate')?.global === 'true';
    style.value = list.find((e) => e.key === 'merge.conflictStyle')?.global ?? '';
  } catch (e) {
    error.value = errMsg(e);
  }
}
onMounted(load);
onBeforeUnmount(() => clearTimeout(timer));

async function set(key: 'rerere.enabled' | 'rerere.autoupdate' | 'merge.conflictStyle', value: string | null): Promise<void> {
  error.value = '';
  try {
    await api.setGitConfig(null, 'global', key, value);
    await load();
    saved.value = true;
    clearTimeout(timer);
    timer = setTimeout(() => (saved.value = false), 2000);
  } catch (e) {
    error.value = t('settings.git.errGeneric', { msg: errMsg(e) });
  }
}

const styleOptions = computed(() => [
  { value: '', label: t('settings.git.default') + ' — ' + t('settings.conflicts.styleMerge') },
  { value: 'diff3', label: t('settings.conflicts.styleDiff3') },
  { value: 'zdiff3', label: t('settings.conflicts.styleZdiff3') },
]);
</script>

<template>
  <div>
    <label class="sd__chk" data-setting="new-resolver">
      <input type="checkbox" data-testid="settings-old-resolver" :checked="!newConflictResolver" @change="newConflictResolver = !($event.target as HTMLInputElement).checked" />
      {{ t('settings.oldResolver') }} <span class="sd__muted">({{ t('settings.oldResolverRemoved', { version: OLD_RESOLVER_REMOVED_IN }) }})</span>
    </label>
    <p class="sd__hint">{{ t('settings.oldResolverHint') }}</p>
    <p v-if="legacyUses" class="sd__hint" data-testid="settings-legacy-uses">{{ t('settings.oldResolverUses', { n: legacyUses }) }}</p>

    <label class="sd__chk sd__chk--gap" data-setting="rerere">
      <input type="checkbox" data-testid="settings-rerere" :checked="rerere" @change="set('rerere.enabled', ($event.target as HTMLInputElement).checked ? 'true' : null)" />
      {{ t('settings.conflicts.rerere') }}
    </label>
    <p class="sd__hint">{{ t('settings.conflicts.rerereHint') }}</p>

    <label class="sd__chk" data-setting="rerere-autoupdate">
      <input type="checkbox" data-testid="settings-rerere-autoupdate" :checked="autoupdate" :disabled="!rerere" @change="set('rerere.autoupdate', ($event.target as HTMLInputElement).checked ? 'true' : null)" />
      {{ t('settings.conflicts.autoupdate') }}
    </label>
    <p class="sd__hint">{{ t('settings.conflicts.autoupdateHint') }}</p>

    <div class="sd__field" data-setting="conflict-style">
      <span>{{ t('settings.conflicts.style') }}</span>
      <ComboBox class="sd__combo sd__combo--wide" block :options="styleOptions" :model-value="style" :aria-label="t('settings.conflicts.style')" @update:model-value="set('merge.conflictStyle', ($event as string) || null)" />
      <small class="sd__hint sd__hint--field">{{ t('settings.conflicts.styleHint') }}</small>
    </div>

    <p class="sd__status sd__status--ok" role="status">{{ saved ? t('settings.git.saved') : '' }}</p>
    <GnAlert v-if="error" :dismiss-label="t('err.closeNote')" @dismiss="error = ''">{{ error }}</GnAlert>
  </div>
</template>
