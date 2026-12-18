<script setup lang="ts">
// "Recuperar apagado…" do painel Stash (issue #301): os stashes apagados que ainda dá para trazer de volta. Os apagados pelo app estão guardados
// (não dependem do `git gc`); os apagados por fora (terminal, outro programa) só valem enquanto o Git não coletar os objetos, e a janela diz isso.
import { onMounted, ref, useId } from 'vue';
import { GnAlert, GnBadge, GnButton, GnDialog, GnIcon } from '@git-nexus/ui-kit';
import type { DroppedStash, DroppedStashes } from '@git-nexus/git-core/pure';
import { api, errMsg } from '../../api';
import { dateLocale, t } from '../../i18n';

const props = defineProps<{ repoPath: string }>();
const emit = defineEmits<{ (e: 'close'): void; (e: 'recovered', message: string): void }>();

const found = ref<DroppedStashes | null>(null);
const error = ref('');
const busy = ref('');
const open = ref(new Set<string>());
const titleId = useId();

const when = (s: number) => new Date(s * 1000).toLocaleString(dateLocale.value);

onMounted(async () => {
  try {
    found.value = await api.findDroppedStashes(props.repoPath);
  } catch (e) {
    error.value = errMsg(e);
  }
});

async function recover(d: DroppedStash): Promise<void> {
  busy.value = d.hash;
  error.value = '';
  try {
    const back = await api.recoverStash(props.repoPath, d.hash);
    emit('recovered', back.message);
  } catch (e) {
    error.value = errMsg(e);
  } finally {
    busy.value = '';
  }
}

function toggle(h: string): void {
  const next = new Set(open.value);
  if (next.has(h)) next.delete(h);
  else next.add(h);
  open.value = next;
}
</script>

<template>
  <GnDialog width="min(640px, 94vw)" :labelledby="titleId" initial-focus="[data-close]" @close="emit('close')">
    <div class="sr" data-testid="stash-recover">
      <h3 :id="titleId">{{ t('stash.rec.title') }}</h3>
      <p class="sr__hint">{{ t('stash.rec.intro') }}</p>
      <p v-if="!found && !error" class="sr__hint" role="status">{{ t('stash.rec.searching') }}</p>
      <GnAlert v-if="error" :dismiss-label="t('err.closeNote')" @dismiss="error = ''">{{ error }}</GnAlert>
      <template v-if="found">
        <p class="sr__hint" role="status" data-testid="stash-rec-count">
          {{ found.entries.length ? t('stash.rec.found', { n: found.entries.length }) : t('stash.rec.none') }}
        </p>
        <ul v-if="found.entries.length" class="sr__list" :aria-label="t('stash.rec.title')">
          <li v-for="d in found.entries" :key="d.hash" class="sr__item" data-testid="stash-rec-entry">
            <div class="sr__row">
              <strong class="sr__name">{{ d.message || d.hash.slice(0, 8) }}</strong>
              <GnBadge v-if="d.kept" tone="success">{{ t('stash.rec.kept') }}</GnBadge>
              <span class="sr__meta"><GnIcon name="git-branch" /> {{ d.branch }} · {{ when(d.date) }} · {{ t('stash.nFiles', { n: d.files.length }) }}</span>
              <span class="sr__spacer" />
              <GnButton size="sm" variant="ghost" :aria-expanded="open.has(d.hash)" @click="toggle(d.hash)">{{ open.has(d.hash) ? t('stash.rec.hide') : t('stash.rec.show') }}</GnButton>
              <GnButton size="sm" variant="primary" :disabled="!!busy" data-testid="stash-rec-go" @click="recover(d)">{{ busy === d.hash ? t('stash.rec.going') : t('stash.rec.go') }}</GnButton>
            </div>
            <ul v-if="open.has(d.hash)" class="sr__files">
              <li v-for="f in d.files" :key="f.path">{{ f.status }} {{ f.path }}<template v-if="f.untracked"> ({{ t('status.untracked') }})</template></li>
            </ul>
          </li>
        </ul>
        <p class="sr__hint">{{ t('stash.rec.honest') }}</p>
      </template>
      <div class="sr__btns">
        <GnButton data-close @click="emit('close')">{{ t('stash.rec.close') }}</GnButton>
      </div>
    </div>
  </GnDialog>
</template>

<style scoped lang="scss">
.sr {
  padding: 18px 20px; display: flex; flex-direction: column; gap: 8px;
  h3 { margin: 0; font-size: 15px; }
  &__hint { margin: 0; color: var(--gn-muted); font-size: 12px; }
  &__list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; max-height: 50vh; overflow: auto; }
  &__item { border: 1px solid var(--gn-border); border-radius: 6px; padding: 6px 8px; }
  &__row { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; }
  &__name { font-size: 13px; }
  &__meta { color: var(--gn-muted); font-size: 12px; }
  &__spacer { flex: 1; }
  &__files { margin: 6px 0 0; padding: 0 0 0 4px; list-style: none; font: 12px/1.5 var(--gn-mono); }
  &__btns { display: flex; justify-content: flex-end; margin-top: 6px; }
}
</style>
