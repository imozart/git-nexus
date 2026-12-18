<script setup lang="ts">
// Configurações › Contas e integrações (#420): as contas de GitHub e GitLab conectadas no app, inclusive instâncias da empresa. Cada linha mostra o
// servidor, a conta, onde o token fica, quando vence e a situação (conectado, vence logo, venceu, token inválido, sem resposta), com Testar ou
// Renovar e um menu com o resto. O token nunca volta para a tela: o processo principal só conta o que se sabe dele (`hosting-accounts.ts`).
import { computed, onMounted, ref } from 'vue';
import { GnBadge, GnButton, GnEmptyState, GnIcon, GnIconButton } from '@git-nexus/ui-kit';
import LoadError from '../LoadError.vue';
import type { HostingAccount } from '@git-nexus/git-core/pure';
import { api, errMsg } from '../../api';
import { t, type MessageKey } from '../../i18n';
import { STATUS_TONE, accountDetail, accountStatus, primaryAction, sortAccounts, type AccountStatus } from '../../../../shared/hosting-accounts';
import ConfirmDialog from '../ConfirmDialog.vue';
import ContextMenu, { type MenuItem } from '../ContextMenu.vue';
import AccountConnectDialog from './AccountConnectDialog.vue';

const accounts = ref<HostingAccount[]>([]);
const loaded = ref(false);
const loadError = ref('');
const now = ref(Date.now());
/** O que cada linha anuncia depois de Testar ou Renovar (por servidor). */
const notes = ref<Record<string, { ok: boolean; text: string }>>({});
const busy = ref<string | null>(null);
const dialog = ref<{ renew: HostingAccount | null } | null>(null);
const menu = ref<{ x: number; y: number; acc: HostingAccount } | null>(null);
const askRemove = ref<HostingAccount | null>(null);

// as chaves por extenso: a regra pura (shared/hosting-accounts.ts) devolve só o nome, e o teste de i18n procura cada chave escrita aqui
const STATUS_LABEL: Record<AccountStatus, MessageKey> = {
  connected: 'acc.status.connected',
  expiring: 'acc.status.expiring',
  expired: 'acc.status.expired',
  invalid: 'acc.status.invalid',
  unreachable: 'acc.status.unreachable',
};
const DETAIL_TEXT: Record<string, MessageKey> = {
  'acc.detail.login': 'acc.detail.login',
  'acc.detail.secure': 'acc.detail.secure',
  'acc.detail.memory': 'acc.detail.memory',
  'acc.detail.expired': 'acc.detail.expired',
  'acc.detail.expiresTomorrow': 'acc.detail.expiresTomorrow',
  'acc.detail.expiresIn': 'acc.detail.expiresIn',
  'acc.detail.noExpiry': 'acc.detail.noExpiry',
  'acc.kind.ghe': 'acc.kind.ghe',
  'acc.kind.gheVersion': 'acc.kind.gheVersion',
  'acc.kind.gitlabOwn': 'acc.kind.gitlabOwn',
  'acc.kind.gitlabOwnVersion': 'acc.kind.gitlabOwnVersion',
};
const detailText = (a: HostingAccount): string =>
  accountDetail(a, now.value)
    .flatMap((p) => (DETAIL_TEXT[p.key] ? [t(DETAIL_TEXT[p.key]!, p.params)] : []))
    .join(' · ');
const rows = computed(() => sortAccounts(accounts.value, now.value).map((a) => ({ a, status: accountStatus(a, now.value), detail: detailText(a) })));

async function load(): Promise<void> {
  try {
    accounts.value = await api.hostingAccounts();
    now.value = Date.now();
    loadError.value = '';
  } catch (e) {
    loadError.value = errMsg(e);
  } finally {
    loaded.value = true;
  }
}
onMounted(load);

function replace(acc: HostingAccount): void {
  const i = accounts.value.findIndex((x) => x.host === acc.host);
  if (i < 0) accounts.value = [...accounts.value, acc];
  else accounts.value = accounts.value.map((x, k) => (k === i ? acc : x));
  now.value = Date.now();
}

async function test(acc: HostingAccount): Promise<void> {
  busy.value = acc.host;
  try {
    const r = await api.hostingTestAccount(acc.host);
    replace(r.account);
    notes.value = { ...notes.value, [acc.host]: r.ok ? { ok: true, text: t('acc.testOk', { login: r.account.login ?? '?' }) } : { ok: false, text: r.message ?? t('acc.testFail') } };
  } catch (e) {
    notes.value = { ...notes.value, [acc.host]: { ok: false, text: errMsg(e) } };
  } finally {
    busy.value = null;
  }
}

function onDone(acc: HostingAccount): void {
  const renewing = !!dialog.value?.renew;
  dialog.value = null;
  replace(acc);
  notes.value = { ...notes.value, [acc.host]: { ok: true, text: t(renewing ? 'acc.renewed' : 'acc.connected', { login: acc.login ?? '?' }) } };
}

function run(acc: HostingAccount, status: ReturnType<typeof accountStatus>): void {
  if (primaryAction(status) === 'renew') dialog.value = { renew: acc };
  else void test(acc);
}

const menuItems = computed<MenuItem[]>(() => {
  if (!menu.value) return [];
  const renew = primaryAction(accountStatus(menu.value.acc, now.value)) === 'renew';
  return [renew ? { id: 'test', label: t('acc.test') } : { id: 'renew', label: t('acc.renew') }, { id: 'sep', separator: true }, { id: 'remove', label: t('acc.disconnect'), danger: true }];
});
function openMenu(ev: MouseEvent, acc: HostingAccount): void {
  const r = (ev.currentTarget as HTMLElement).getBoundingClientRect();
  menu.value = { x: r.right - 200, y: r.bottom + 4, acc };
}
function onMenu(id: string): void {
  const acc = menu.value?.acc;
  menu.value = null;
  if (!acc) return;
  if (id === 'test') void test(acc);
  else if (id === 'renew') dialog.value = { renew: acc };
  else if (id === 'remove') askRemove.value = acc;
}
async function remove(): Promise<void> {
  const acc = askRemove.value;
  askRemove.value = null;
  if (!acc) return;
  try {
    await api.hostingDisconnect(acc.host);
    accounts.value = accounts.value.filter((x) => x.host !== acc.host);
    const { [acc.host]: _gone, ...rest } = notes.value;
    void _gone;
    notes.value = rest;
  } catch (e) {
    notes.value = { ...notes.value, [acc.host]: { ok: false, text: errMsg(e) } };
  }
}
</script>

<template>
  <div class="acc" data-testid="settings-accounts">
    <div class="sd__field" data-setting="accounts-connect">
      <span>{{ t('acc.title') }}</span>
      <div><GnButton size="sm" variant="primary" data-testid="acc-connect" @click="dialog = { renew: null }"><GnIcon name="plus" />{{ t('acc.connectBtn') }}</GnButton></div>
      <small class="sd__hint sd__hint--field">{{ t('acc.hint') }}</small>
    </div>
    <LoadError v-if="loadError" compact icon="cloud" :heading="t('acc.loadError')" :error="loadError" @retry="load" />
    <ul v-else-if="rows.length" class="acc__list" data-setting="accounts-list" :aria-label="t('acc.listLabel')">
      <li v-for="r in rows" :key="r.a.host" class="acc__row" data-testid="acc-row" :data-host="r.a.host" :data-status="r.status">
        <GnIcon :name="r.a.kind === 'gitlab' ? 'brand-gitlab' : 'brand-github'" class="acc__icon" />
        <div class="acc__main">
          <strong class="acc__host">{{ r.a.host }}</strong>
          <span class="acc__detail" data-testid="acc-detail">{{ r.detail }}</span>
          <span v-if="notes[r.a.host]" class="acc__note" :class="notes[r.a.host]!.ok ? 'sd__status--ok' : 'sd__status--err'" role="status" data-testid="acc-note">{{ notes[r.a.host]!.text }}</span>
        </div>
        <GnBadge :tone="STATUS_TONE[r.status]" data-testid="acc-status">{{ t(STATUS_LABEL[r.status]) }}</GnBadge>
        <GnButton size="sm" :disabled="busy === r.a.host" :aria-label="`${t(primaryAction(r.status) === 'renew' ? 'acc.renew' : 'acc.test')}: ${r.a.host}`" data-testid="acc-primary" @click="run(r.a, r.status)">
          {{ busy === r.a.host ? t('acc.checking') : t(primaryAction(r.status) === 'renew' ? 'acc.renew' : 'acc.test') }}
        </GnButton>
        <GnIconButton icon="more" size="sm" :label="t('acc.more', { host: r.a.host })" aria-haspopup="menu" :aria-expanded="menu?.acc.host === r.a.host" data-testid="acc-more" @click="openMenu($event, r.a)" />
      </li>
    </ul>
    <GnEmptyState v-else-if="loaded" icon="cloud" :heading="t('acc.emptyTitle')" :text="t('acc.empty')" data-setting="accounts-list" data-testid="acc-empty">
      <GnButton size="sm" data-testid="acc-empty-connect" @click="dialog = { renew: null }"><GnIcon name="plus" />{{ t('acc.connectBtn') }}</GnButton>
    </GnEmptyState>
    <ContextMenu v-if="menu" focus-first :x="menu.x" :y="menu.y" :items="menuItems" @select="onMenu" @close="menu = null" />
    <AccountConnectDialog v-if="dialog" :renew="dialog.renew" @done="onDone" @close="dialog = null" />
    <ConfirmDialog
      v-if="askRemove"
      :title="t('acc.removeTitle', { host: askRemove.host })"
      :lines="[t('acc.removeLine')]"
      :confirm-label="t('acc.disconnect')"
      danger
      @confirm="remove"
      @cancel="askRemove = null"
    />
  </div>
</template>

<style scoped lang="scss">
.acc {
  &__list { list-style: none; margin: 0; padding: 0; }
  &__row {
    display: grid; grid-template-columns: auto minmax(0, 1fr) auto auto auto; align-items: center; gap: 12px;
    padding: 12px 0; border-bottom: 1px solid var(--gn-border);
    &:last-child { border-bottom: none; }
  }
  &__icon { color: var(--gn-muted); width: 20px; height: 20px; }
  &__main { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
  &__host { font-size: 12.5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  &__detail { font-size: 12px; color: var(--gn-muted); }
  &__note { font-size: 12px; }
  &__empty { padding: 12px 0; margin: 0; font-size: 12px; }
}
</style>
