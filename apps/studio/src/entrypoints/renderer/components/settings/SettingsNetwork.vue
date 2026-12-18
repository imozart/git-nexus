<script setup lang="ts">
// Configurações > Rede da empresa (#420): o proxy (do sistema, manual ou nenhum), os certificados do sistema e o limite de pedidos (automático, só
// informativo). A escolha fica no processo principal, que a aplica ao Git (variáveis do worker) e às chamadas aos provedores (rede do Chromium).
import { computed, nextTick, onMounted, ref } from 'vue';
import { GnAlert, GnBadge, GnButton, GnSegmented } from '@git-nexus/ui-kit';
import type { NetworkSettings, NetworkState, ProxyMode } from '@git-nexus/git-core/pure';
import { api, errMsg } from '../../api';
import { t, type MessageKey } from '../../i18n';

const state = ref<NetworkState | null>(null);
const mode = ref<ProxyMode>('system');
const url = ref('');
const bypass = ref('');
const busy = ref(false);
const info = ref('');
const error = ref('');
const urlEl = ref<HTMLInputElement>();

const modeOptions = computed(() => [
  { value: 'system' as const, label: t('net.mode.system') },
  { value: 'manual' as const, label: t('net.mode.manual') },
  { value: 'none' as const, label: t('net.mode.none') },
]);

/** O que o sistema indica agora (só no modo "do sistema"). */
const systemLine = computed(() => {
  if (mode.value !== 'system' || !state.value) return '';
  return state.value.systemProxy ? t('net.systemNow', { proxy: state.value.systemProxy }) : t('net.systemDirect');
});

// o texto dos certificados diz onde eles ficam em cada sistema
const CERTS_HINT: Record<string, MessageKey> = { win32: 'net.certsHintWin', darwin: 'net.certsHintMac' };
const certsHint = computed(() => t(CERTS_HINT[state.value?.platform ?? ''] ?? 'net.certsHintLinux'));

function take(s: NetworkState): void {
  state.value = s;
  mode.value = s.settings.proxy;
  url.value = s.settings.proxyUrl;
  bypass.value = s.settings.bypass;
}

onMounted(async () => {
  try {
    take(await api.networkSettings());
  } catch (e) {
    error.value = errMsg(e);
  }
});

async function save(next: NetworkSettings): Promise<void> {
  busy.value = true;
  info.value = error.value = '';
  try {
    take(await api.setNetworkSettings({ ...next }));
    info.value = t('net.saved');
  } catch (e) {
    error.value = errMsg(e);
  } finally {
    busy.value = false;
  }
}

const current = (): NetworkSettings => ({ ...(state.value?.settings ?? { proxy: 'system', proxyUrl: '', bypass: '', systemCerts: false }) });

async function setMode(m: ProxyMode): Promise<void> {
  mode.value = m;
  info.value = error.value = '';
  // manual sem endereço ainda: espera a pessoa digitar e aplicar
  if (m === 'manual' && !state.value?.settings.proxyUrl) {
    await nextTick();
    urlEl.value?.focus();
    return;
  }
  await save({ ...current(), proxy: m });
}

const applyManual = () => save({ ...current(), proxy: 'manual', proxyUrl: url.value, bypass: bypass.value });
const setCerts = (on: boolean) => save({ ...current(), proxy: state.value?.settings.proxy ?? 'system', systemCerts: on });
</script>

<template>
  <div class="sn" data-testid="settings-network">
    <div class="sd__field" data-setting="net-proxy">
      <span>{{ t('net.proxy') }}</span>
      <GnSegmented class="sd__seg" :model-value="mode" :options="modeOptions" :aria-label="t('net.proxy')" data-testid="net-proxy" @update:model-value="setMode($event as ProxyMode)" />
      <small class="sd__hint sd__hint--field">{{ systemLine ? `${t('net.proxyHint')} ${systemLine}` : t('net.proxyHint') }}</small>
    </div>
    <template v-if="mode === 'manual'">
      <div class="sd__field" data-setting="net-proxy-url">
        <label for="sn-url">{{ t('net.address') }}</label>
        <input id="sn-url" ref="urlEl" v-model="url" class="sd__input sn__input" type="text" spellcheck="false" autocomplete="off" placeholder="proxy.empresa.com.br:8080" data-testid="net-proxy-url" @keydown.enter="applyManual" />
      </div>
      <div class="sd__field" data-setting="net-bypass">
        <label for="sn-bypass">{{ t('net.bypass') }}</label>
        <input id="sn-bypass" v-model="bypass" class="sd__input sn__input" type="text" spellcheck="false" autocomplete="off" placeholder="localhost, *.empresa.com.br" data-testid="net-bypass" @keydown.enter="applyManual" />
        <small class="sd__hint sd__hint--field">{{ t('net.bypassHint') }}</small>
      </div>
      <div class="sn__actions">
        <GnButton size="sm" variant="primary" :disabled="busy" data-testid="net-apply" @click="applyManual">{{ t('net.apply') }}</GnButton>
      </div>
    </template>
    <label class="sd__chk sd__chk--gap" data-setting="net-certs">
      <input type="checkbox" data-testid="net-certs" :checked="state?.settings.systemCerts ?? false" :disabled="busy" @change="setCerts(($event.target as HTMLInputElement).checked)" />
      {{ t('net.certs') }}
    </label>
    <p class="sd__hint">{{ certsHint }}</p>
    <div class="sd__field" data-setting="net-rate">
      <span>{{ t('net.rate') }}</span>
      <div><GnBadge tone="neutral" data-testid="net-rate">{{ t('net.rateAuto') }}</GnBadge></div>
      <small class="sd__hint sd__hint--field">{{ t('net.rateHint') }}</small>
    </div>

    <p class="sd__status sd__status--ok" role="status" data-testid="net-status">{{ info }}</p>
    <GnAlert v-if="error" data-testid="net-error" :dismiss-label="t('err.closeNote')" @dismiss="error = ''">{{ error }}</GnAlert>
  </div>
</template>

<style scoped lang="scss">
.sn__input {
  width: 360px;
  max-width: 100%;
}
.sn__actions {
  display: flex;
  justify-content: flex-end;
  margin: 4px 0 8px;
}
</style>
