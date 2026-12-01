<script setup lang="ts">
// Criar PR/MR a partir de uma comparação (#344): a origem é o alvo da comparação e o destino é a base. Usa o mesmo fluxo da aba "PRs / MRs e CI" das Ferramentas
// (título e descrição sugeridos pelos Conventional Commits, rascunho, enviar a branch antes), só que com as duas branches já escolhidas.
import { computed, onMounted, reactive, ref, useId } from 'vue';
import { GnButton, GnDialog } from '@git-nexus/ui-kit';
import type { ChangeRequestSuggestion, RepositoryMeta } from '@git-nexus/git-core/pure';
import { api, errMsg } from '../api';
import { t } from '../i18n';

const props = defineProps<{ repo: RepositoryMeta; base: string; head: string; kind: 'github' | 'gitlab' }>();
const emit = defineEmits<{ close: []; created: [] }>();

const titleId = useId();
const cr = computed(() => (props.kind === 'gitlab' ? 'MR' : 'PR'));
const form = reactive({ title: '', body: '', draft: false, push: false });
const suggestion = ref<ChangeRequestSuggestion | null>(null);
const error = ref('');
const loading = ref(true);
const creating = ref(false);
const created = ref<{ url: string; number: number; pushed: boolean } | null>(null);

onMounted(async () => {
  try {
    const s = await api.suggestChangeRequest(props.repo.path, props.base, props.head);
    suggestion.value = s;
    form.title = s.title;
    form.body = s.body;
    form.push = !s.headPublished;
  } catch (e) {
    error.value = errMsg(e);
  } finally {
    loading.value = false;
  }
});

async function create(): Promise<void> {
  if (!suggestion.value || creating.value) return;
  creating.value = true;
  error.value = '';
  try {
    const r = await api.createChangeRequest(props.repo.path, { title: form.title, body: form.body, base: props.base, head: props.head, draft: form.draft, push: form.push });
    created.value = r;
    emit('created');
  } catch (e) {
    error.value = errMsg(e);
  } finally {
    creating.value = false;
  }
}
</script>

<template>
  <GnDialog width="min(720px, 94vw)" max-height="88vh" :labelledby="titleId" initial-focus="[data-first]" @close="emit('close')">
    <div class="crd" data-testid="crd">
      <h3 :id="titleId">{{ t('crd.title', { cr, head, base }) }}</h3>
      <p v-if="error" class="err" role="alert" data-testid="crd-error">{{ error }}</p>
      <template v-if="created">
        <p class="ok" role="status" data-testid="crd-created">{{ t(created.pushed ? 'hp.createdPushed' : 'hp.created', { cr, n: created.number }) }}</p>
        <div class="crd__btns">
          <GnButton data-first @click="emit('close')">{{ t('hs.close') }}</GnButton>
          <GnButton variant="primary" data-testid="crd-open" @click="api.hostingOpen(repo.path, created.url)">{{ t('hp.openBrowser') }}</GnButton>
        </div>
      </template>
      <p v-else-if="loading" class="muted" role="status">{{ t('cd.loading') }}</p>
      <form v-else class="crd__form" @submit.prevent="create">
        <p v-if="suggestion" class="muted small" data-testid="crd-commits">
          {{ t('hp.commitsOver', { n: suggestion.commits.length, base }) }}
          {{ suggestion.commits.slice(0, 4).map((c) => c.subject).join(' · ') }}{{ suggestion.commits.length > 4 ? ' …' : '' }}
        </p>
        <label>
          {{ t('hp.titleLabel') }}
          <input v-model="form.title" data-first spellcheck="false" data-testid="crd-title-input" />
        </label>
        <label>
          {{ t('hp.descLabel') }} <span class="muted small">{{ t('hp.descNote') }}</span>
          <textarea v-model="form.body" rows="10" spellcheck="false" data-testid="crd-body" />
        </label>
        <div class="crd__opts">
          <label class="chk"><input v-model="form.draft" type="checkbox" /> {{ t('hp.asDraft') }}</label>
          <label class="chk">
            <input v-model="form.push" type="checkbox" data-testid="crd-push" /> {{ t('hp.pushFirst') }}
            <span v-if="suggestion?.headPublished" class="muted small">{{ t('hp.alreadyRemote') }}</span>
          </label>
        </div>
        <div class="crd__btns">
          <GnButton type="button" @click="emit('close')">{{ t('dlg.cancel') }}</GnButton>
          <GnButton type="submit" variant="primary" tone="success" :disabled="creating || !form.title.trim() || !suggestion" data-testid="crd-create">
            {{ creating ? t('hp.creating') : t('hp.createCr', { cr }) }}
          </GnButton>
        </div>
      </form>
    </div>
  </GnDialog>
</template>

<style scoped lang="scss">
.crd {
  padding: 18px 20px; display: grid; gap: 10px;
  h3 { margin: 0; font-size: 15px; word-break: break-word; }
  &__form { display: grid; gap: 10px; label { display: grid; gap: 4px; font-size: 12.5px; } }
  &__opts { display: flex; flex-wrap: wrap; gap: 14px; align-items: center; .chk { display: inline-flex; flex-direction: row; align-items: center; gap: 6px; } }
  &__btns { display: flex; justify-content: flex-end; gap: 8px; }
  textarea { font-family: var(--gn-mono); font-size: 12px; resize: vertical; }
}
.muted { color: var(--gn-muted); }
.small { font-size: 12px; }
.ok { color: var(--gn-success); margin: 0; }
.err { color: var(--gn-danger); margin: 0; font-size: 12.5px; }
</style>
