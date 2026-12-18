<script setup lang="ts">
// "Conectar conta" e "Renovar" (#420): o provedor, o servidor (github.com, gitlab.com ou uma instância da empresa) e o token. O app valida o token no
// servidor antes de guardar; o campo é de senha e o token nunca volta para a tela. Renovar já vem com o provedor e o servidor da conta, fixos.
import { computed, ref, watch } from 'vue';
import { GnButton, GnDialog, GnSegmented } from '@git-nexus/ui-kit';
import type { HostingAccount, ProviderKind } from '@git-nexus/git-core/pure';
import { api, errMsg } from '../../api';
import { t } from '../../i18n';
import { defaultServer, parseServer } from '../../../../shared/hosting-accounts';

/** `server` e `provider`: já preenchidos (o primeiro uso conecta a conta que o time espera, #422). */
const props = defineProps<{ renew?: HostingAccount | null; server?: string; provider?: ProviderKind }>();
const emit = defineEmits<{ (e: 'done', account: HostingAccount): void; (e: 'close'): void }>();

const kind = ref<ProviderKind>(props.renew?.kind ?? props.provider ?? 'github');
const server = ref(props.renew ? `${props.renew.scheme === 'http' ? 'http://' : ''}${props.renew.host}` : props.server || defaultServer(kind.value));
const token = ref('');
const busy = ref(false);
const error = ref('');
// trocar de provedor troca o servidor sugerido, se a pessoa ainda não digitou outro
watch(kind, (k, old) => {
  if (!props.renew && (server.value.trim() === '' || server.value.trim() === defaultServer(old))) server.value = defaultServer(k);
});
const serverOk = computed(() => parseServer(server.value) !== null);
const canSend = computed(() => serverOk.value && token.value.trim() !== '' && !/\s/.test(token.value.trim()) && !busy.value);
// ao renovar, o provedor é o da conta: a outra opção fica desligada
const kindOptions = computed(() => [
  { value: 'github' as const, label: 'GitHub', disabled: !!props.renew && kind.value !== 'github' },
  { value: 'gitlab' as const, label: 'GitLab', disabled: !!props.renew && kind.value !== 'gitlab' },
]);

async function send(): Promise<void> {
  if (!canSend.value) return;
  busy.value = true;
  error.value = '';
  try {
    const acc = await api.hostingConnect({ server: server.value, kind: kind.value, token: token.value });
    token.value = '';
    emit('done', acc);
  } catch (e) {
    error.value = errMsg(e);
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <GnDialog width="min(560px, 94vw)" labelledby="acd-title" initial-focus="[data-acd-first]" @close="emit('close')">
    <form class="dlg__body acd" data-testid="acc-dialog" @submit.prevent="send">
      <h3 id="acd-title">{{ renew ? t('acc.renewTitle', { host: renew.host }) : t('acc.connectTitle') }}</h3>
      <div class="acd__row">
        <span>{{ t('acc.provider') }}</span>
        <GnSegmented v-model="kind" :options="kindOptions" :aria-label="t('acc.provider')" data-testid="acc-kind" />
      </div>
      <label class="acd__row">
        <span>{{ t('acc.server') }}</span>
        <input v-model="server" class="sd__input" type="text" spellcheck="false" autocomplete="off" :readonly="!!renew" :aria-invalid="!serverOk" :data-acd-first="renew ? undefined : ''" data-testid="acc-server" />
      </label>
      <small class="sd__hint">{{ t('acc.serverHint') }}</small>
      <label class="acd__row">
        <span>{{ t('acc.token') }}</span>
        <input v-model="token" class="sd__input" type="password" spellcheck="false" autocomplete="off" :data-acd-first="renew ? '' : undefined" data-testid="acc-token" />
      </label>
      <small class="sd__hint">{{ kind === 'github' ? t('acc.tokenHintGithub') : t('acc.tokenHintGitlab') }}</small>
      <p class="sd__status sd__status--err" role="alert" data-testid="acc-error">{{ error }}</p>
      <div class="dlg__btns">
        <GnButton type="button" @click="emit('close')">{{ t('dlg.cancel') }}</GnButton>
        <GnButton type="submit" variant="primary" :disabled="!canSend" data-testid="acc-send">{{ busy ? t('acc.checking') : renew ? t('acc.renew') : t('acc.connect') }}</GnButton>
      </div>
    </form>
  </GnDialog>
</template>

<style scoped lang="scss">
.acd {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 18px 20px;
  h3 { margin: 0 0 4px; font-size: 15px; }
  .dlg__btns { display: flex; justify-content: flex-end; gap: 8px; margin-top: 8px; }
  .sd__status { margin: 4px 0 0; }
  &__row { display: grid; grid-template-columns: 110px minmax(0, 1fr); align-items: center; gap: 12px; margin-top: 8px; font-weight: 600; font-size: 12.5px; }
  &__row > .sd__input { max-width: none; }
  .sd__hint { margin: 0 0 0 122px; }
}
</style>
