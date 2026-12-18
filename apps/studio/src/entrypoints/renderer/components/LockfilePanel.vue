<script setup lang="ts">
// Lockfile em conflito (issue #304): em vez de juntar linha a linha um arquivo gerado, resolver o manifesto e REGENERAR o lockfile com o próprio
// gerenciador, partindo de um dos lados. Mostra o comando antes, pede confirmação na primeira vez em cada repositório, e mostra a saída e o diff antes
// de marcar como resolvido. Sem o gerenciador, orienta (com o comando para copiar) e não marca nada.
import { computed, onMounted, ref, useId, watch } from 'vue';
import { GnAlert, GnBadge, GnButton } from '@git-nexus/ui-kit';
import type { LockfilePlan, LockfileRegenResult } from '@git-nexus/git-core/pure';
import { api, errMsg } from '../api';
import { t } from '../i18n';
import ConfirmDialog from './ConfirmDialog.vue';
import { isTrusted, trust } from '../lockfile-core';

const props = defineProps<{ repoId: string; repoPath: string; filePath: string; rebase: boolean; conflicts: string[] }>();
const emit = defineEmits<{ (e: 'resolved'): void; (e: 'open', file: string): void }>();

const plan = ref<LockfilePlan | null>(null);
const loading = ref(false);
const running = ref(false);
const error = ref('');
const result = ref<LockfileRegenResult | null>(null);
const asking = ref(false);
const copied = ref(false);
/** Por qual lado começar. "A minha" é a `ours` no merge e a `theirs` no rebase (o Git inverte os lados). */
const start = ref<'mine' | 'theirs'>('theirs');
const gitSide = computed<'ours' | 'theirs'>(() => ((start.value === 'mine') !== props.rebase ? 'ours' : 'theirs'));
const groupName = useId();

/** Só vale a resposta da leitura mais recente (a lista de conflitos muda enquanto a anterior ainda corre). */
let seq = 0;
async function load(): Promise<void> {
  const mine = ++seq;
  loading.value = true;
  error.value = '';
  result.value = null;
  try {
    const p = await api.getLockfilePlan(props.repoPath, props.filePath);
    if (mine === seq) plan.value = p;
  } catch (e) {
    if (mine === seq) error.value = errMsg(e);
  } finally {
    if (mine === seq) loading.value = false;
  }
}
onMounted(load);
watch(() => [props.filePath, props.conflicts.length], load);

const canRun = computed(() => !!plan.value && plan.value.available && !plan.value.manifestPending && !plan.value.blockedByPolicy && !running.value);
const manifestInList = computed(() => !!plan.value && props.conflicts.includes(plan.value.manifestPath));

function ask(): void {
  if (!plan.value) return;
  if (isTrusted(props.repoId, plan.value.bin)) void run();
  else asking.value = true;
}

async function run(): Promise<void> {
  if (!plan.value) return;
  if (asking.value) {
    trust(props.repoId, plan.value.bin);
    asking.value = false;
  }
  running.value = true;
  error.value = '';
  result.value = null;
  try {
    result.value = await api.regenerateLockfile(props.repoPath, props.filePath, gitSide.value);
  } catch (e) {
    error.value = errMsg(e);
  } finally {
    running.value = false;
  }
}

async function accept(): Promise<void> {
  error.value = '';
  try {
    if (await api.acceptLockfile(props.repoPath, props.filePath)) emit('resolved');
    else error.value = t('lock.acceptRefused');
  } catch (e) {
    error.value = errMsg(e);
  }
}

async function copy(): Promise<void> {
  if (!plan.value) return;
  await api.copyText(plan.value.dir ? `cd ${plan.value.dir} && ${plan.value.command}` : plan.value.command).catch(() => undefined);
  copied.value = true;
  setTimeout(() => (copied.value = false), 2000);
}

const REASON: Record<NonNullable<LockfileRegenResult['reason']>, Parameters<typeof t>[0]> = {
  missing: 'lock.reason.missing',
  policy: 'lock.reason.policy',
  manifest: 'lock.reason.manifest',
  timeout: 'lock.reason.timeout',
  failed: 'lock.reason.failed',
};
</script>

<template>
  <section v-if="plan" class="lk" data-testid="lockfile-panel" :aria-labelledby="`${groupName}-t`">
    <header class="lk__head">
      <GnBadge tone="warn">{{ t('lock.badge') }}</GnBadge>
      <strong :id="`${groupName}-t`">{{ t('lock.title', { manager: plan.bin }) }}</strong>
    </header>
    <p class="lk__text">{{ t('lock.why', { manifest: plan.manifestPath }) }}</p>

    <p v-if="plan.blockedByPolicy" class="lk__warn" data-testid="lock-policy">{{ t('lock.reason.policy') }}</p>
    <div v-else-if="plan.manifestPending" class="lk__warn" data-testid="lock-manifest">
      {{ t('lock.manifestFirst', { manifest: plan.manifestPath }) }}
      <GnButton v-if="manifestInList" size="sm" data-testid="lock-open-manifest" @click="emit('open', plan.manifestPath)">{{ t('lock.openManifest') }}</GnButton>
    </div>
    <p v-if="!plan.available" class="lk__warn" data-testid="lock-missing">{{ t('lock.missing', { bin: plan.required ?? plan.bin }) }}</p>
    <p v-else-if="plan.required" class="lk__muted" data-testid="lock-version">{{ t('lock.versionMismatch', { required: plan.required, version: plan.version ?? '?' }) }}</p>

    <div class="lk__cmd">
      <span class="lk__muted">{{ plan.dir ? t('lock.commandIn', { dir: plan.dir }) : t('lock.command') }}</span>
      <code data-testid="lock-command">{{ plan.command }}</code>
      <GnButton size="sm" variant="ghost" data-testid="lock-copy" @click="copy">{{ copied ? t('lock.copied') : t('lock.copy') }}</GnButton>
    </div>

    <fieldset class="lk__start" :disabled="!canRun">
      <legend>{{ t('lock.start') }}</legend>
      <label><input v-model="start" type="radio" :name="groupName" value="theirs" data-testid="lock-start-theirs" /> {{ t('lock.startTheirs') }}</label>
      <label><input v-model="start" type="radio" :name="groupName" value="mine" data-testid="lock-start-mine" /> {{ t('lock.startMine') }}</label>
    </fieldset>

    <div class="lk__btns">
      <GnButton variant="primary" :disabled="!canRun" data-testid="lock-run" @click="ask">{{ running ? t('lock.running') : t('lock.run') }}</GnButton>
      <GnButton v-if="result?.ok" variant="primary" tone="success" data-testid="lock-accept" @click="accept">{{ t('lock.accept') }}</GnButton>
    </div>

    <GnAlert v-if="error" :dismiss-label="t('err.closeNote')" @dismiss="error = ''">{{ error }}</GnAlert>
    <div v-if="result" class="lk__result" role="status" data-testid="lock-result" :data-ok="result.ok">
      <p v-if="result.ok" class="lk__ok">{{ t('lock.done', { added: result.added, removed: result.removed }) }}</p>
      <p v-else class="lk__err">{{ t(REASON[result.reason ?? 'failed']) }}</p>
      <details v-if="result.output" class="lk__details">
        <summary>{{ t('lock.output') }}</summary>
        <pre data-testid="lock-output">{{ result.output }}</pre>
      </details>
      <details v-if="result.diff" class="lk__details" open>
        <summary>{{ t('lock.diff') }}</summary>
        <pre data-testid="lock-diff" tabindex="0"><template v-for="(l, i) in result.diff.split('\n')" :key="i"><span :class="l.startsWith('+') ? 'lk__add' : l.startsWith('-') ? 'lk__del' : ''">{{ l }}</span>{{ '\n' }}</template></pre>
      </details>
    </div>

    <ConfirmDialog
      v-if="asking"
      :title="t('lock.askTitle')"
      :lines="[t('lock.askRun', { command: plan.command, dir: plan.dir || '.' }), t('lock.askSafe'), t('lock.askOnce')]"
      :confirm-label="t('lock.run')"
      @confirm="run"
      @cancel="asking = false"
    />
  </section>
  <p v-else-if="loading" class="lk__muted lk__loading">{{ t('lock.loading') }}</p>
</template>

<style scoped lang="scss">
.lk {
  display: flex; flex-direction: column; gap: 8px; margin: 8px 12px; padding: 10px 12px; border: 1px solid var(--gn-warn); border-radius: 6px; flex: none;
  &__head { display: flex; align-items: center; gap: 8px; }
  &__text { margin: 0; font-size: 12px; }
  &__warn { margin: 0; color: var(--gn-warn); font-size: 12px; display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
  &__muted { color: var(--gn-muted); font-size: 12px; }
  &__loading { margin: 8px 12px; }
  &__cmd { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 8px; code { font: 12px var(--gn-mono); padding: 2px 6px; background: var(--gn-surface-2); border-radius: 4px; } }
  &__start { display: flex; flex-wrap: wrap; gap: 6px 16px; border: 0; padding: 0; margin: 0; font-size: 12px; legend { float: left; margin-right: 10px; color: var(--gn-muted); } label { display: inline-flex; align-items: center; gap: 4px; cursor: pointer; } }
  &__btns { display: flex; gap: 8px; }
  &__err { margin: 0; color: var(--gn-danger); }
  &__ok { margin: 0; color: var(--gn-success); }
  &__result { display: flex; flex-direction: column; gap: 6px; }
  &__details pre { margin: 4px 0 0; padding: 6px 8px; max-height: 240px; overflow: auto; background: var(--gn-surface-2); border-radius: 4px; font: 12px/1.45 var(--gn-mono); white-space: pre; }
  &__add { color: var(--gn-success); }
  &__del { color: var(--gn-danger); }
}
</style>
