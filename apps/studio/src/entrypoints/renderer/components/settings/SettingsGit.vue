<script setup lang="ts">
// Configurações > Git: identidade, assinatura de commits e comportamento (pull, ramo inicial, quebra de linha). Tudo é lido e gravado com `git config`, no escopo
// escolhido (global ou só o repositório da aba ativa), e vale na hora: o campo grava ao confirmar (Enter ou sair do campo). Texto vazio remove o valor do escopo.
// Nunca há arquivo de configuração paralelo: o que se vê aqui é o que o `git config` mostra no terminal.
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { GnAlert, GnButton, GnSegmented, GnTooltip } from '@git-nexus/ui-kit';
import { GitConfigError, validateGitConfigValue, type GitConfigEntry, type GitConfigKey, type GitConfigScope } from '@git-nexus/git-core/pure';
import { api, errMsg } from '../../api';
import { t } from '../../i18n';
import { useGitInstallStore } from '../../stores/git-install';
import { useWorkspaceStore } from '../../stores/workspace';
import { useSettingsStore } from '../../stores/settings';
import ComboBox from '../ComboBox.vue';
import { worktreeBase } from '../../worktree-prefs';

const ws = useWorkspaceStore();
const settings = useSettingsStore();
// a página de configurações é uma aba (#420): vale o repositório de onde a pessoa veio
const repo = computed(() => ws.active?.repo ?? settings.fromRepo);
const scope = ref<GitConfigScope>('global');
const entries = ref<Partial<Record<GitConfigKey, GitConfigEntry>>>({});
const error = ref('');
const saved = ref(false);
let timer: ReturnType<typeof setTimeout> | undefined;

const scopeOptions = computed(() => [
  { value: 'global' as GitConfigScope, label: t('settings.git.scopeGlobal') },
  { value: 'local' as GitConfigScope, label: t('settings.git.scopeLocal', { name: repo.value?.name ?? '—' }), disabled: !repo.value },
]);
const repoPath = computed(() => (scope.value === 'local' ? (repo.value?.path ?? null) : null));

async function load(): Promise<void> {
  try {
    const list = await api.getGitConfig(repo.value?.path ?? null);
    entries.value = Object.fromEntries(list.map((e) => [e.key, e]));
  } catch (e) {
    error.value = errMsg(e);
  }
}
onMounted(load);
watch(() => repo.value?.path, () => {
  if (!repo.value) scope.value = 'global';
  void load();
});
onBeforeUnmount(() => clearTimeout(timer));

/** O valor DESTE escopo (o que o campo mostra e edita). */
const own = (k: GitConfigKey): string | null => (scope.value === 'global' ? entries.value[k]?.global : entries.value[k]?.local) ?? null;
/** O que vale se este escopo não definir (só faz sentido no escopo do repositório: vem do global). */
const inherited = (k: GitConfigKey): string | null => (scope.value === 'local' ? (entries.value[k]?.global ?? null) : null);
/** O que o campo mostra: o do escopo, senão o herdado. */
const shown = (k: GitConfigKey): string | null => own(k) ?? inherited(k);

function problem(e: unknown): string {
  if (e instanceof GitConfigError) {
    if (e.code === 'email') return t('settings.git.errEmail');
    if (e.code === 'branch') return t('settings.git.errBranch');
  }
  return t('settings.git.errGeneric', { msg: errMsg(e) });
}

async function save(k: GitConfigKey, v: string | null): Promise<void> {
  error.value = '';
  try {
    if (v !== null) validateGitConfigValue(k, v);
    await api.setGitConfig(repoPath.value, scope.value, k, v);
    await load();
    saved.value = true;
    clearTimeout(timer);
    timer = setTimeout(() => (saved.value = false), 2000);
  } catch (e) {
    error.value = problem(e);
  }
}

const onText = (k: GitConfigKey, ev: Event): void => {
  const v = (ev.target as HTMLInputElement).value.trim();
  if (v === (own(k) ?? '')) return;
  void save(k, v === '' ? null : v);
};
/** Lista: o valor `''` é "padrão do Git" (remove a chave deste escopo). */
const onPick = (k: GitConfigKey, v: string): void => void save(k, v === '' ? null : v);

// --- executável do Git e commit de prova
const git = useGitInstallStore();
const gitBusy = ref(false);
const gitError = ref('');
onMounted(() => void git.refresh?.());
async function changeGit(pick: boolean): Promise<void> {
  gitBusy.value = true;
  gitError.value = '';
  try {
    const r = pick ? await api.pickGitExecutable() : await api.clearGitExecutable();
    if (r) git.info = r;
  } catch (e) {
    gitError.value = errMsg(e);
  } finally {
    gitBusy.value = false;
  }
}
const signing = ref(false);
const signResult = ref<{ ok: boolean; message: string } | null>(null);
async function testSign(): Promise<void> {
  signing.value = true;
  signResult.value = null;
  try {
    signResult.value = await api.testSigning(repoPath.value);
  } catch (e) {
    signResult.value = { ok: false, message: errMsg(e) };
  } finally {
    signing.value = false;
  }
}
const EDITORS = ['code --wait', 'codium --wait', 'subl --wait', 'notepad', 'vim', 'nano', 'emacs'];
const editorOptions = computed(() => {
  const now = shown('core.editor');
  return [
    { value: '', label: t('settings.git.default') },
    ...EDITORS.map((e) => ({ value: e, label: e })),
    // definido fora do app (git config): aparece, mas só os da lista podem ser gravados por aqui
    ...(now && !EDITORS.includes(now) ? [{ value: now, label: now }] : []),
  ];
});
const pickEditor = (v: string): void => {
  if (v === '' || EDITORS.includes(v)) onPick('core.editor', v);
};

const identityFields = [
  { id: 'git-name', key: 'user.name', label: 'settings.git.name' },
  { id: 'git-email', key: 'user.email', label: 'settings.git.email' },
] as const;

const formatOptions = computed(() => [
  { value: '', label: t('settings.git.default') },
  { value: 'openpgp', label: 'OpenPGP (GPG)' },
  { value: 'ssh', label: 'SSH' },
  { value: 'x509', label: 'X.509' },
]);
const pullOptions = computed(() => [
  { value: '', label: t('settings.git.default') },
  { value: 'false', label: t('settings.git.pullMerge') },
  { value: 'true', label: t('settings.git.pullRebase') },
  { value: 'merges', label: t('settings.git.pullMerges') },
]);
const crlfOptions = computed(() => [
  { value: '', label: t('settings.git.default') },
  { value: 'true', label: t('settings.git.crlfTrue') },
  { value: 'input', label: t('settings.git.crlfInput') },
  { value: 'false', label: t('settings.git.crlfFalse') },
]);

/** Pasta-base dos worktrees novos (#302): escolhida no seletor do sistema. */
async function pickWorktreeBase(): Promise<void> {
  const [dir] = await api.pickDirectories();
  if (dir) worktreeBase.value = dir;
}
</script>

<template>
  <div class="sg">
    <div class="sd__field" data-setting="git-exe">
      <span>{{ t('settings.git.exe') }}</span>
      <p class="sg__exe" data-testid="settings-git-exe">{{ git.info?.version ? `Git ${git.info.version}` : '—' }} · {{ t(git.info?.custom ? 'settings.git.exeCustom' : 'settings.git.exeDetected') }}<br /><code>{{ git.info?.path ?? '' }}</code></p>
      <div class="sg__row">
        <GnButton size="sm" :disabled="gitBusy" data-testid="settings-git-pick" @click="changeGit(true)">{{ t('settings.git.exePick') }}</GnButton>
        <GnButton v-if="git.info?.custom" size="sm" variant="ghost" :disabled="gitBusy" data-testid="settings-git-clear" @click="changeGit(false)">{{ t('settings.git.exeClear') }}</GnButton>
      </div>
      <small class="sd__hint sd__hint--field">{{ t('settings.git.exeHint') }}</small>
      <p v-if="gitError" class="sd__status sd__status--err" role="alert" data-testid="settings-git-exe-error">{{ gitError }}</p>
    </div>
    <div class="sd__field" data-setting="git-scope">
      <span>{{ t('settings.git.scope') }}</span>
      <GnSegmented v-model="scope" class="sd__seg" :options="scopeOptions" :aria-label="t('settings.git.scope')" />
      <small v-if="!repo" class="sd__hint sd__hint--field">{{ t('settings.git.scopeNoRepo') }}</small>
    </div>

    <h4 class="sd__h">{{ t('settings.git.identity') }}</h4>
    <div v-for="f in identityFields" :key="f.id" class="sd__field" :data-setting="f.id">
      <label :for="`sg-${f.id}`">{{ t(f.label) }}</label>
      <div class="sg__row">
        <input :id="`sg-${f.id}`" class="sd__input" type="text" :value="own(f.key) ?? ''" :placeholder="inherited(f.key) ?? t('settings.git.unset')" :data-testid="`settings-${f.id}`" @change="onText(f.key, $event)" />
        <GnButton v-if="own(f.key) !== null" size="sm" variant="ghost" @click="save(f.key, null)">{{ t('settings.git.remove') }}<GnTooltip :text="t('settings.git.removeTitle')" /></GnButton>
      </div>
      <small v-if="own(f.key) === null && inherited(f.key)" class="sd__hint sd__hint--field">{{ t('settings.git.inherited', { value: inherited(f.key) ?? '' }) }}</small>
    </div>

    <h4 class="sd__h">{{ t('settings.git.signing') }}</h4>
    <label class="sd__chk" data-setting="git-sign">
      <input type="checkbox" data-testid="settings-git-sign" :checked="shown('commit.gpgsign') === 'true'" @change="save('commit.gpgsign', ($event.target as HTMLInputElement).checked ? 'true' : 'false')" />
      {{ t('settings.git.sign') }}
    </label>
    <div class="sd__field sd__field--gap" data-setting="git-format">
      <span>{{ t('settings.git.format') }}</span>
      <ComboBox class="sd__combo" block :options="formatOptions" :model-value="shown('gpg.format') ?? ''" :aria-label="t('settings.git.format')" @update:model-value="onPick('gpg.format', $event as string)" />
    </div>
    <div class="sd__field" data-setting="git-key">
      <label for="sg-git-key">{{ t('settings.git.key') }}</label>
      <input id="sg-git-key" class="sd__input" type="text" :value="own('user.signingkey') ?? ''" :placeholder="inherited('user.signingkey') ?? t('settings.git.unset')" data-testid="settings-git-key" @change="onText('user.signingkey', $event)" />
      <small class="sd__hint sd__hint--field">{{ t('settings.git.keyHint') }}</small>
    </div>

    <div class="sd__field" data-setting="git-sign-test">
      <div><GnButton size="sm" :disabled="signing" data-testid="settings-git-sign-test" @click="testSign">{{ t(signing ? 'settings.git.signTesting' : 'settings.git.signTest') }}</GnButton></div>
      <small class="sd__hint sd__hint--field">{{ t('settings.git.signTestHint') }}</small>
      <p class="sd__status sd__status--ok" role="status" data-testid="settings-git-sign-ok">{{ signResult?.ok ? signResult.message : '' }}</p>
      <p v-if="signResult && !signResult.ok" class="sd__status sd__status--err sg__msg" role="alert" data-testid="settings-git-sign-error">{{ signResult.message }}</p>
    </div>

    <h4 class="sd__h">{{ t('settings.git.behavior') }}</h4>
    <div class="sd__field" data-setting="git-editor">
      <span>{{ t('settings.git.editor') }}</span>
      <ComboBox class="sd__combo" block :options="editorOptions" :model-value="shown('core.editor') ?? ''" :aria-label="t('settings.git.editor')" @update:model-value="pickEditor($event as string)" />
      <small class="sd__hint sd__hint--field">{{ t('settings.git.editorHint') }}</small>
    </div>
    <div class="sd__field" data-setting="git-pull">
      <span>{{ t('settings.git.pull') }}</span>
      <ComboBox class="sd__combo" block :options="pullOptions" :model-value="shown('pull.rebase') ?? ''" :aria-label="t('settings.git.pull')" @update:model-value="onPick('pull.rebase', $event as string)" />
    </div>
    <div class="sd__field" data-setting="git-branch">
      <label for="sg-git-branch">{{ t('settings.git.defaultBranch') }}</label>
      <input id="sg-git-branch" class="sd__input" type="text" :value="own('init.defaultBranch') ?? ''" :placeholder="inherited('init.defaultBranch') ?? 'master'" data-testid="settings-git-branch" @change="onText('init.defaultBranch', $event)" />
      <small class="sd__hint sd__hint--field">{{ t('settings.git.defaultBranchHint') }}</small>
    </div>
    <div class="sd__field" data-setting="git-crlf">
      <span>{{ t('settings.git.crlf') }}</span>
      <ComboBox class="sd__combo sd__combo--wide" block :options="crlfOptions" :model-value="shown('core.autocrlf') ?? ''" :aria-label="t('settings.git.crlf')" @update:model-value="onPick('core.autocrlf', $event as string)" />
      <small class="sd__hint sd__hint--field">{{ t('settings.git.crlfHint') }}</small>
    </div>

    <div class="sd__field" data-setting="worktree-base">
      <label for="sg-wt-base">{{ t('settings.git.worktreeBase') }}</label>
      <div class="sg__row">
        <input id="sg-wt-base" v-model.lazy="worktreeBase" class="sd__input" type="text" :placeholder="t('settings.git.worktreeBaseEmpty')" spellcheck="false" data-testid="settings-worktree-base" />
        <GnButton size="sm" data-testid="settings-worktree-base-pick" @click="pickWorktreeBase">{{ t('settings.git.worktreeBasePick') }}</GnButton>
      </div>
      <small class="sd__hint sd__hint--field">{{ t('settings.git.worktreeBaseHint') }}</small>
    </div>

    <p class="sd__status sd__status--ok" role="status" data-testid="settings-git-status">{{ saved ? t('settings.git.saved') : '' }}</p>
    <GnAlert v-if="error" data-testid="settings-git-error" :dismiss-label="t('err.closeNote')" @dismiss="error = ''">{{ error }}</GnAlert>
  </div>
</template>

<style scoped lang="scss">
.sg__row { display: flex; align-items: center; gap: 8px; }
.sg__exe { margin: 0; font-size: 12px; color: var(--gn-muted); code { word-break: break-all; } }
.sg__msg { white-space: pre-wrap; }
</style>
