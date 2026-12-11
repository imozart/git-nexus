<script setup lang="ts">
import { computed, reactive, ref, useId, watch } from 'vue';
import { GnBadge, GnButton, GnChip, GnIcon, GnTooltip, type GnIconName } from '@git-nexus/ui-kit';
import type {
  AmendInfo,
  FixupKind,
  CommitPolicy,
  ConventionalCommitInput,
  ConventionalCommitType,
  RepoPolicyInfo,
  SecretFinding,
  SecretsMode,
  SigningInfo,
} from '@git-nexus/git-core/pure';
import {
  COMMIT_TYPES,
  DEFAULT_POLICY,
  compileTicketPattern,
  formatCommitMessage,
  mergePolicy,
  parseCommitMessage,
  ticketFromBranch,
  typeFromBranch,
} from '@git-nexus/governance-policy';
import { api, errMsg, isHookRejection, stripHookPrefix } from '../api';
import { locale, t } from '../i18n';
import { useTeamsStore } from '../stores/teams';
import ComboBox from './ComboBox.vue';
import FixupPicker from './FixupPicker.vue';
import AutosquashBar from './AutosquashBar.vue';

const props = defineProps<{ repoPath: string; branch: string; stagedCount: number }>();
/** `push`: o commit saiu de "Commit e push" (#412); a tela envia em seguida. */
const emit = defineEmits<{ (e: 'committed', hash: string, push?: boolean): void }>();

// --- Política -------------------------------------------------------------------------------
// Local (localStorage => fica no diretório portátil) + política do time (.gitnexus.json no repositório),
// que sempre prevalece sobre a local.
const POLICY_KEY = 'gitnexus.commitPolicy';
function loadPolicy(): CommitPolicy {
  try {
    return { ...DEFAULT_POLICY, ...JSON.parse(localStorage.getItem(POLICY_KEY) ?? '{}') };
  } catch {
    return { ...DEFAULT_POLICY };
  }
}
const localPolicy = reactive<CommitPolicy>(loadPolicy());
watch(localPolicy, (p) => localStorage.setItem(POLICY_KEY, JSON.stringify(p)), { deep: true });

const team = ref<RepoPolicyInfo | null>(null);
const policy = computed<CommitPolicy>(() => mergePolicy({ ...localPolicy }, team.value?.commit ?? {}));
const teamLocked = computed(() => !!team.value?.found);
const teams = useTeamsStore();
/** A política vem do arquivo do time (#409), não do .gitnexus.json do repositório. */
const fromTeam = computed(() => team.value?.source === 'team');
const showPolicy = ref(false);
const patternValid = computed(() => compileTicketPattern(localPolicy.ticketPattern) !== null);
const allowedTypes = computed(() => COMMIT_TYPES.filter((t) => !policy.value.types?.length || policy.value.types.includes(t)));
const policyNote = ref('');

async function loadTeamPolicy(): Promise<void> {
  const path = props.repoPath;
  const info = await api.getRepoPolicy(path).catch(() => null);
  if (path === props.repoPath) team.value = info;
}

// --- Formulário -------------------------------------------------------------------------
const typeHint = (ty: ConventionalCommitType) => t(`commit.type.${ty}` as const);

const form = reactive({
  type: 'feat' as ConventionalCommitType,
  scope: '',
  ticketNumber: '',
  subject: '',
  body: '',
  breakingChanges: '',
});
const touched = ref(false);
watch(form, () => (touched.value = true), { deep: true });

// Ticket e tipo sugeridos pelo nome da branch (feat/PROJ-123-login => feat + PROJ-123).
const autoTicket = ref(false);
const ticketHint = ref('');
function applyBranchHints(): void {
  if (!policy.value.ticketFromBranch) {
    ticketHint.value = '';
    return;
  }
  const found = ticketFromBranch(props.branch, policy.value.ticketPattern);
  if (found && (!form.ticketNumber || autoTicket.value)) {
    form.ticketNumber = found;
    autoTicket.value = true;
    ticketHint.value = t('commit.ticketFromBranchHint', { ticket: found, branch: props.branch });
  } else if (!found && autoTicket.value) {
    form.ticketNumber = '';
    autoTicket.value = false;
    ticketHint.value = '';
  }
  const bt = typeFromBranch(props.branch);
  if (bt && allowedTypes.value.includes(bt)) form.type = bt;
  touched.value = false;
}
// Se o usuário editar o ticket à mão, deixa de ser "automático" (não será sobrescrito nem apagado).
watch(
  () => form.ticketNumber,
  (v) => {
    if (autoTicket.value && v !== ticketFromBranch(props.branch, policy.value.ticketPattern)) autoTicket.value = false;
  },
);
// trocar de time ou o arquivo do time mudar (#409) pode trocar a política deste repositório
watch(
  () => teams.rev,
  () => void loadTeamPolicy().then(applyBranchHints),
);
watch(
  () => props.repoPath,
  async () => {
    team.value = null;
    await loadTeamPolicy();
    applyBranchHints();
  },
  { immediate: true },
);
watch(() => props.branch, applyBranchHints);

// Se a política do time restringe tipos, garante que o tipo selecionado seja permitido.
watch(allowedTypes, (types) => {
  if (!types.includes(form.type) && types[0]) form.type = types[0];
});

const input = computed<ConventionalCommitInput>(() => ({
  type: form.type,
  scope: form.scope || undefined,
  ticketNumber: form.ticketNumber || undefined,
  subject: form.subject,
  body: form.body || undefined,
  breakingChanges: form.breakingChanges || undefined,
}));

// Linter em tempo real: roda a cada tecla, sem I/O.
const validation = computed(() => api.validateCommitMessage(input.value, { ...policy.value }, locale.value));
const subjectLen = computed(() => form.subject.trim().length);
const preview = computed(() => formatCommitMessage(input.value));

const committing = ref(false);

// --- Emendar o último commit (git commit --amend) -----------------------------------------------
// Ligar carrega a mensagem do último commit no formulário (e guarda o rascunho, que volta ao desligar). Sem nada no stage, só troca a mensagem.
// Se o commit já foi enviado ao remoto, emendar reescreve o histórico publicado: pede a confirmação explícita.
const amend = ref(false);
/** Como os commits deste repositório são assinados, e a escolha desta vez (começa no que o git está configurado para fazer). */
const signing = ref<SigningInfo | null>(null);
const sign = ref(false);
const amendInfo = ref<AmendInfo | null>(null);
// a configuração de assinatura vale por repositório: lê de novo ao trocar de repositório
watch(
  () => props.repoPath,
  async (p) => {
    signing.value = await api.getSigningInfo(p).catch(() => null);
    sign.value = signing.value?.enabled ?? false;
  },
  { immediate: true },
);
const confirmRewrite = ref(false);
let draft: typeof form | null = null;
watch(amend, async (on) => {
  confirmRewrite.value = false;
  if (!on) {
    if (draft) Object.assign(form, draft);
    draft = null;
    amendInfo.value = null;
    return;
  }
  const info = await api.getAmendInfo(props.repoPath).catch(() => null);
  if (!info?.hasHead) {
    amend.value = false;
    output.value = { ok: false, text: t('commit.amendNoHead') };
    return;
  }
  amendInfo.value = info;
  draft = { ...form };
  const { input: cur } = parseCommitMessage(info.message);
  Object.assign(form, { type: cur.type, scope: cur.scope ?? '', ticketNumber: cur.ticketNumber ?? '', subject: cur.subject, body: cur.body ?? '', breakingChanges: cur.breakingChanges ?? '' });
  autoTicket.value = false;
});
watch(() => props.repoPath, () => (amend.value = false));

// --- Commit como fixup (#300) -------------------------------------------------------------------
// Liga um modo em que o stage vira `fixup!`/`squash!`/`amend!` de um commit anterior, juntado depois com "Juntar agora". O amend! usa os campos
// deste formulário para a nova mensagem (com as regras do time); fixup! não tem mensagem; squash! tem um texto livre no seletor.
const fixup = ref(false);
const fixupKind = ref<FixupKind>('fixup');
const picker = ref<InstanceType<typeof FixupPicker> | null>(null);
/** Muda a cada commit: a barra "Juntar agora" relê o plano. */
const commits = ref(0);
watch(fixup, (on) => {
  if (on) amend.value = false;
});
watch(amend, (on) => {
  if (on) fixup.value = false;
});
watch(() => props.repoPath, () => (fixup.value = false));
// amend!: começa pela mensagem do alvo (o assunto), se a pessoa ainda não escreveu outra coisa (o que este preenchimento pôs pode ser trocado)
let prefilled = '';
watch(
  () => [fixup.value, fixupKind.value, picker.value?.chosen?.hash] as const,
  ([on, kind]) => {
    const c = picker.value?.chosen;
    if (!on || kind !== 'amend' || !c || (form.subject.trim() && form.subject !== prefilled)) return;
    const { input: cur } = parseCommitMessage(c.subject);
    Object.assign(form, { type: cur.type, scope: cur.scope ?? '', subject: cur.subject, breakingChanges: cur.breakingChanges ?? '' });
    prefilled = cur.subject;
  },
);
const showFields = computed(() => !fixup.value || fixupKind.value === 'amend');
const needsConfirm = computed(() => amend.value && !!amendInfo.value?.pushed && !confirmRewrite.value);

const canCommit = computed(() =>
  fixup.value
    ? !!picker.value?.ready && (fixupKind.value !== 'amend' || validation.value.isValid) && !committing.value && !secretReport.value
    :
    validation.value.isValid &&
    (amend.value ? !!amendInfo.value && !needsConfirm.value : props.stagedCount > 0) &&
    !committing.value &&
    !secretReport.value,
);

// --- Segredos: o scanner roda antes do commit ------------------------------------------------
const secretReport = ref<{ mode: SecretsMode; findings: SecretFinding[] } | null>(null);
const KIND_ICON: Record<SecretFinding['kind'], GnIconName> = { secret: 'key', 'sensitive-file': 'file', 'large-file': 'package' };

// --- Resultado / saída dos hooks ----------------------------------------------------------
const output = ref<{ ok: boolean; text: string } | null>(null);

const uid = useId();
/** "Commit e push" (#412): o commit comum, sem emendar nem fixup (o push de um commit emendado reescreveria o remoto). */
const canPush = computed(() => canCommit.value && !amend.value && !fixup.value);
/** O commit em andamento veio do "Commit e push": vale até o fim do commit (inclusive depois do aviso de segredos). */
let pushAfter = false;

async function submit(push = false): Promise<void> {
  if (!canCommit.value || (push && !canPush.value)) return;
  pushAfter = push;
  committing.value = true;
  output.value = null;
  try {
    const scan = await api.scanStagedSecrets(props.repoPath).catch(() => null);
    if (scan && scan.findings.length) {
      secretReport.value = scan; // o usuário decide (ou é bloqueado, no modo "block")
      return;
    }
    await doCommit();
  } finally {
    committing.value = false;
  }
}

/** Confirma o commit mesmo com avisos do scanner (somente no modo "warn"). */
async function commitAnyway(): Promise<void> {
  secretReport.value = null;
  if (amend.value || fixup.value) pushAfter = false;
  committing.value = true;
  try {
    await doCommit();
  } finally {
    committing.value = false;
  }
}

async function doCommit(): Promise<void> {
  if (fixup.value) return doFixup();
  try {
    const wasAmend = amend.value;
    const r = wasAmend ? await api.executeAmend(props.repoPath, input.value, { ...policy.value }, sign.value) : await api.executeCommit(props.repoPath, input.value, { ...policy.value }, sign.value);
    output.value = { ok: true, text: `${t(wasAmend ? 'commit.amended' : 'commit.created', { hash: r.commitHash.slice(0, 7) })}\n\n${r.output}`.trim() };
    if (wasAmend) {
      draft = null; // o rascunho antigo não volta: o commit emendado é o resultado
      amend.value = false;
    }
    form.subject = '';
    form.body = '';
    form.breakingChanges = '';
    form.ticketNumber = '';
    autoTicket.value = false;
    touched.value = false;
    emit('committed', r.commitHash, !wasAmend && pushAfter);
    pushAfter = false;
    applyBranchHints();
    commits.value++;
  } catch (e) {
    const msg = errMsg(e);
    output.value = { ok: false, text: isHookRejection(msg) ? stripHookPrefix(msg) : msg };
  }
}

// --- Compartilhar a política com o time -------------------------------------------------------
async function doFixup(): Promise<void> {
  const req = picker.value?.request(preview.value, sign.value);
  if (!req) return;
  try {
    const r = await api.executeFixupCommit(props.repoPath, req, { ...policy.value });
    output.value = { ok: true, text: `${t('fixup.created', { hash: r.commitHash.slice(0, 7), kind: `${req.kind}!` })}\n\n${r.output}`.trim() };
    if (req.kind === 'amend') {
      form.subject = '';
      form.body = '';
      form.breakingChanges = '';
      touched.value = false;
    }
    picker.value?.reset();
    commits.value++;
    emit('committed', r.commitHash);
  } catch (e) {
    const msg = errMsg(e);
    output.value = { ok: false, text: isHookRejection(msg) ? stripHookPrefix(msg) : msg };
  }
}

function onSquashed(message: string): void {
  output.value = { ok: true, text: message };
  commits.value++;
  emit('committed', '');
}

/** Atalhos da paleta (#300): abrir o modo fixup ou a janela de juntar. */
const bar = ref<InstanceType<typeof AutosquashBar> | null>(null);
defineExpose({
  startFixup: () => (fixup.value = true),
  openAutosquash: () => bar.value?.show(),
});

async function saveTeamPolicy(): Promise<void> {
  const p = localPolicy;
  try {
    await api.saveRepoConfig(props.repoPath, {
      commit: {
        maxSubjectLength: p.maxSubjectLength,
        scopeRequired: p.scopeRequired,
        ticketRequired: p.ticketRequired,
        ticketPattern: p.ticketPattern,
        ticketFromBranch: p.ticketFromBranch,
      },
      secrets: { mode: 'warn' },
    });
    await loadTeamPolicy();
    policyNote.value = t('commit.policySaved');
  } catch (e) {
    policyNote.value = errMsg(e);
  }
}
</script>

<template>
  <!-- painel de commit (#412): título com o selo da política, campos, opções e, no pé, "Commit (N arquivos)" e "Commit e push" -->
  <form
    class="cf"
    data-tour="commit"
    @submit.prevent="submit()"
    @keydown.ctrl.enter.exact.prevent="submit()"
    @keydown.meta.enter.exact.prevent="submit()"
    @keydown.ctrl.shift.enter.prevent="submit(true)"
    @keydown.meta.shift.enter.prevent="submit(true)"
  >
    <div class="cf__title">
      <h3>{{ t('commit.title') }}</h3>
      <GnButton
        size="sm"
        variant="ghost"
        type="button"
        class="cf__policybtn"
        :aria-expanded="showPolicy"
        :aria-label="teamLocked ? (fromTeam ? t('commit.teamActiveTeam', { name: team?.team ?? '' }) : t('commit.teamActive')) : t('commit.policy')"
        data-testid="commit-policy"
        @click="showPolicy = !showPolicy"
      >
        <GnBadge :tone="teamLocked ? 'success' : 'neutral'" icon="shield">{{ teamLocked ? t('commit.teamBadge') : t('commit.policy') }}</GnBadge>
        <GnTooltip :text="teamLocked ? (fromTeam ? `${t('commit.teamActiveTeam', { name: team?.team ?? '' })}\n${t('commit.teamTitleTeam')}` : `${t('commit.teamActive')}\n${t('commit.teamTitle')}`) : t('commit.policyTip')" />
      </GnButton>
    </div>
    <ul v-if="team?.errors.length" class="cf__teamerr">
      <li v-for="er in team.errors" :key="er"><GnIcon name="alert" /> {{ er }}</li>
    </ul>

    <fieldset v-if="showPolicy" class="cf__policy" data-testid="commit-policy-panel">
      <template v-if="teamLocked">
        <small class="muted">{{ fromTeam ? t('commit.teamNoteTeam', { name: team?.team ?? '' }) : t('commit.teamNote') }}</small>
        <small v-if="policy.types?.length">{{ t('commit.teamTypes', { list: policy.types.join(', ') }) }}</small>
        <small v-if="policy.scopes?.length">{{ t('commit.teamScopes', { list: policy.scopes.join(', ') }) }}</small>
        <small>
          {{
            t('commit.teamSummary', {
              max: policy.maxSubjectLength,
              scope: policy.scopeRequired ? t('commit.required') : t('commit.optional'),
              ticket: policy.ticketRequired ? t('commit.required') : t('commit.optional'),
              pattern: policy.ticketPattern,
              secrets: team?.secrets.mode ?? '',
            })
          }}
        </small>
      </template>
      <template v-else>
        <label><input v-model="localPolicy.scopeRequired" type="checkbox" /> {{ t('commit.scopeRequired') }}</label>
        <label><input v-model="localPolicy.ticketRequired" type="checkbox" /> {{ t('commit.ticketRequired') }}</label>
        <label><input v-model="localPolicy.ticketFromBranch" type="checkbox" /> {{ t('commit.ticketFromBranch') }}</label>
        <label>
          {{ t('commit.ticketRegex') }}
          <input v-model="localPolicy.ticketPattern" :class="{ bad: !patternValid }" spellcheck="false" />
        </label>
        <small v-if="!patternValid" class="err">{{ t('commit.regexInvalid') }}</small>
        <GnButton size="sm" type="button" @click="saveTeamPolicy">{{ t('commit.savePolicy') }}</GnButton>
        <small class="muted">{{ t('commit.savePolicyHelp') }}</small>
      </template>
      <small v-if="policyNote" class="muted">{{ policyNote }}</small>
    </fieldset>

    <AutosquashBar ref="bar" :repo-path="repoPath" :version="commits + stagedCount" @done="onSquashed" />

    <FixupPicker v-if="fixup" ref="picker" v-model:kind="fixupKind" :repo-path="repoPath" :staged-count="stagedCount" />

    <template v-if="showFields">
    <div class="cf__field" role="group" :aria-label="t('commit.type')">
      <div class="cf__types">
        <GnChip v-for="ty in allowedTypes" :key="ty" :model-value="form.type === ty" :tip="typeHint(ty)" @update:model-value="form.type = ty">{{ ty }}</GnChip>
      </div>
    </div>

    <div class="cf__row">
      <label class="cf__field">
        <span class="cf__label">{{ t('commit.scope') }}{{ policy.scopeRequired ? ' *' : '' }}</span>
        <ComboBox v-model="form.scope" searchable :options="policy.scopes ?? []" :placeholder="policy.scopeRequired ? t('commit.scopePh') : t('commit.optional')" :aria-label="t('commit.scope')" />
      </label>
      <label class="cf__field">
        <span class="cf__label">{{ t('commit.ticket') }}{{ policy.ticketRequired ? ' *' : '' }}</span>
        <input v-model="form.ticketNumber" :placeholder="policy.ticketRequired ? t('commit.ticketPh') : t('commit.optional')" spellcheck="false" />
      </label>
    </div>
    <small v-if="ticketHint && autoTicket" class="muted">{{ ticketHint }}</small>

    <label class="cf__field">
      <span class="cf__label">{{ t('commit.subject') }}</span>
      <input v-model="form.subject" data-focus="commit-subject" :placeholder="t('commit.subjectPh')" :aria-describedby="`cf-count-${uid}`" />
      <small :id="`cf-count-${uid}`" class="counter" :class="{ 'counter--over': subjectLen > policy.maxSubjectLength }" data-testid="commit-counter">
        {{ t('commit.counter', { n: subjectLen, max: policy.maxSubjectLength }) }}
      </small>
    </label>

    <label class="cf__field">
      <span class="cf__label">{{ t('commit.body') }}</span>
      <textarea v-model="form.body" rows="3" :placeholder="t('commit.bodyPh')"></textarea>
    </label>

    <!-- o que se usa menos fica recolhido: quebra de compatibilidade e a mensagem pronta -->
    <details class="cf__more" :open="!!form.breakingChanges || undefined">
      <summary>{{ t('commit.more') }}</summary>
      <label class="cf__field">
        <span class="cf__label">{{ t('commit.breaking') }}</span>
        <textarea v-model="form.breakingChanges" rows="2" :placeholder="t('commit.breakingPh')"></textarea>
      </label>
      <div class="cf__preview">
        <span class="cf__label">{{ t('commit.preview') }}</span>
        <pre>{{ fixup ? `amend! …\n\n${preview}` : preview }}</pre>
      </div>
    </details>

    <div class="cf__lint" :class="{ ok: validation.isValid }" role="status">
      <template v-if="validation.isValid"><GnIcon name="check" /> {{ t('commit.ok') }}</template>
      <ul v-else-if="touched">
        <li v-for="er in validation.errors" :key="er"><GnIcon name="x" /> {{ er }}</li>
      </ul>
      <template v-else>{{ t('commit.fill') }}</template>
    </div>
    </template>

    <div v-if="secretReport" class="cf__secrets" role="alert">
      <strong>
        <GnIcon name="alert" /> {{ secretReport.mode === 'block' ? t('commit.secretsBlocked') : t('commit.secretsWarn') }}
      </strong>
      <ul>
        <li v-for="(f, i) in secretReport.findings" :key="i">
          <GnIcon :name="KIND_ICON[f.kind]" /> <b>{{ f.file }}</b><template v-if="f.line">:{{ f.line }}</template> — {{ f.rule }}
          <code v-if="f.kind === 'secret'">{{ f.preview }}</code>
        </li>
      </ul>
      <small class="muted">{{ t('commit.secretsHelp') }}</small>
      <div class="cf__secrets-actions">
        <GnButton size="sm" variant="primary" type="button" @click="secretReport = null">{{ t('commit.back') }}</GnButton>
        <GnButton v-if="secretReport.mode !== 'block'" size="sm" variant="danger" type="button" @click="commitAnyway">
          {{ t('commit.anyway') }}
        </GnButton>
      </div>
    </div>

    <!-- opções do commit: assinar, emendar o último, corrigir um anterior (fixup) -->
    <div class="cf__opts">
      <label v-if="signing" class="cf__amend">
        <input v-model="sign" type="checkbox" data-testid="sign-toggle" /> {{ t('commit.sign') }} ({{ t(`commit.signFormat.${signing.format}`) }})
        <small class="muted cf__note" data-testid="sign-note">{{ signing.enabled ? t('commit.signOn') : signing.key ? t('commit.signKey') : t('commit.signNoKey') }}</small>
        <GnTooltip :text="t('commit.signHint', { format: t(`commit.signFormat.${signing.format}`) })" />
      </label>
      <label v-if="!fixup" class="cf__amend">
        <input v-model="amend" type="checkbox" data-testid="amend-toggle" /> {{ t('commit.amend') }}
        <GnTooltip :text="t('commit.amendHint')" />
      </label>
      <label class="cf__amend">
        <input v-model="fixup" type="checkbox" data-testid="fixup-toggle" /> {{ t('fixup.toggle') }}
        <GnTooltip :text="t('fixup.toggleHint')" />
      </label>
    </div>
    <div v-if="amend && amendInfo?.pushed" class="cf__warn" role="alert" data-testid="amend-pushed">
      {{ t('commit.amendPushed') }}
      <label><input v-model="confirmRewrite" type="checkbox" data-testid="amend-confirm" /> {{ t('commit.amendConfirm') }}</label>
    </div>
    <div v-if="amend && amendInfo?.isMerge" class="cf__warn" data-testid="amend-merge">{{ t('commit.amendMerge') }}</div>

    <div class="cf__actions">
      <GnButton variant="primary" :tone="amend && amendInfo?.pushed ? 'warn' : undefined" type="submit" :disabled="!canCommit" data-testid="commit-submit">
        <GnIcon v-if="!committing" name="check" />
        {{ committing ? (amend ? t('commit.amending') : t('commit.submitting')) : fixup ? t('fixup.submit', { kind: `${fixupKind}!` }) : amend ? t('commit.amendSubmit') : t('commit.submit', { n: stagedCount }) }}
        <GnTooltip text="Ctrl+Enter" />
      </GnButton>
      <GnButton type="button" :disabled="!canPush" data-testid="commit-push" @click="submit(true)">
        <GnIcon name="push" /> {{ t('commit.submitPush') }}
        <GnTooltip :text="amend || fixup ? t('commit.submitPushOff') : `${t('commit.submitPushTip')} (Ctrl+Shift+Enter)`" />
      </GnButton>
      <small v-if="stagedCount === 0 && !amend && !(fixup && fixupKind === 'amend')" class="muted">{{ t('commit.needStage') }}</small>
      <small v-if="amend && stagedCount === 0" class="muted">{{ t('commit.amendOnlyMessage') }}</small>
    </div>

    <div v-if="output" class="cf__out" :class="output.ok ? 'cf__out--ok' : 'cf__out--err'">
      <strong>{{ output.ok ? t('commit.done') : t('commit.rejected') }}</strong>
      <pre>{{ output.text }}</pre>
    </div>
  </form>
</template>

<style scoped lang="scss">
.cf {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 14px;
  h3 { margin: 0; font-size: 14px; }
  min-height: 100%;
  &__title { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
  // selo da política (#412): um GnBadge dentro do botão, verde quando vale a do time; o botão não desenha caixa própria
  &__policybtn.gn-btn { padding: 0; height: auto; }
  &__opts { display: flex; flex-direction: column; gap: 6px; }
  &__amend:has(.cf__note) { flex-wrap: wrap; }
  .cf__note { flex-basis: 100%; padding-left: 22px; font-size: 11px; }
  &__more {
    display: flex; flex-direction: column; font-size: 12px;
    summary { cursor: pointer; color: var(--gn-muted); width: max-content; }
    &[open] { display: grid; gap: 8px; }
  }
  // os botões no pé do painel: o principal (commit) e o secundário (commit e push), na largura toda
  &__actions {
    display: flex; flex-direction: column; gap: 8px; margin-top: auto; padding: 8px 0 2px;
    // fica à vista no pé do painel mesmo quando o formulário rola
    position: sticky; bottom: 0; background: var(--gn-bg); z-index: 1;
    > :deep(.gn-btn) { justify-content: center; width: 100%; }
  }
  &__field { display: flex; flex-direction: column; gap: 4px; flex: 1; min-width: 0; }
  &__label { color: var(--gn-text-2); font-size: 12px; display: flex; justify-content: space-between; }
  &__row { display: flex; gap: 8px; }
  &__types { display: flex; flex-wrap: wrap; gap: 5px; }
  &__amend { display: flex; align-items: center; gap: 6px; font-size: 13px; cursor: pointer; }
  &__warn { display: flex; flex-direction: column; gap: 6px; padding: 8px 10px; font-size: 12px; color: var(--gn-text); background: color-mix(in srgb, var(--gn-warn) 14%, transparent); border: 1px solid var(--gn-warn); border-radius: var(--gn-radius); label { display: flex; align-items: center; gap: 6px; cursor: pointer; } }
  &__teamerr { margin: 0; padding: 0; list-style: none; font-size: 12px; color: var(--gn-warn); }
  &__policy {
    display: grid;
    gap: 6px;
    border: 1px dashed var(--gn-border);
    border-radius: var(--gn-radius);
    padding: 8px 10px;
    margin: 0;
    label { display: flex; align-items: center; gap: 6px; }
    input[type='text'], input:not([type]) { flex: 1; }
  }
  &__secrets {
    border: 1px solid var(--gn-warn);
    border-radius: var(--gn-radius);
    padding: 8px 10px;
    display: flex;
    flex-direction: column;
    gap: 6px;
    font-size: 12px;
    ul { margin: 0; padding: 0; list-style: none; display: grid; gap: 3px; max-height: 180px; overflow: auto; }
    code { font-family: var(--gn-mono); background: var(--gn-bg); padding: 0 4px; border-radius: 3px; }
  }
  &__secrets-actions { display: flex; gap: 8px; }
  &__lint {
    font-size: 12px;
    color: var(--gn-muted);
    ul { margin: 0; padding: 0; list-style: none; color: var(--gn-danger); }
    &.ok { color: var(--gn-success); }
  }
  &__preview { display: grid; gap: 4px; pre { margin: 0; padding: 6px 8px; background: var(--gn-bg); border: 1px solid var(--gn-border); border-radius: var(--gn-radius-sm); } }
  &__out {
    border-radius: var(--gn-radius);
    padding: 8px 10px;
    border: 1px solid var(--gn-border);
    pre { margin: 6px 0 0; max-height: 220px; overflow: auto; }
    &--ok { border-color: var(--gn-success); }
    &--err { border-color: var(--gn-danger); }
  }
}
pre { font-family: var(--gn-mono); font-size: 12px; white-space: pre-wrap; word-break: break-word; }
.counter { font-size: 11px; color: var(--gn-muted); font-variant-numeric: tabular-nums; &--over { color: var(--gn-danger); font-weight: 600; } }
.bad { border-color: var(--gn-danger); }
.err { color: var(--gn-danger); }
.muted { color: var(--gn-muted); }
</style>
