<script setup lang="ts">
// Ferramentas > Achar o commit que quebrou (issue #303): o assistente do `git bisect`.
//  1. ponto ruim (o atual, ou o commit escolhido no grafo) e ponto bom (commit, tag ou "há N dias"; sugere a última tag);
//  2. como testar: à mão (o app faz o checkout de cada candidato e pergunta Bom / Ruim / Pular) ou com um comando (0 bom, 125 pular, 1–127 ruim,
//     ≥ 128 para; limite de tempo por passo; saída ao vivo; Parar);
//  3. o resultado: o culpado com autor, mensagem e arquivos, Abrir no grafo, Encerrar e reverter, Copiar relatório.
// O estado mora no Git: uma bissecção começada no terminal aparece aqui, e reabrir o app retoma. Começar com alterações é recusado (ou elas vão
// para um stash que volta ao encerrar).
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { GnAlert, GnBadge, GnButton, GnSegmented, GnTooltip } from '@git-nexus/ui-kit';
import type { BisectState, BranchList, RepositoryMeta } from '@git-nexus/git-core/pure';
import { api, errMsg } from '../../api';
import { useBisectActions } from '../../bisect-actions';
import { buildBisectReport, VERDICT_KEY } from '../../bisect-report';
import { dateLocale, t } from '../../i18n';
import { useWorkspaceStore } from '../../stores/workspace';
import ComboBox from '../ComboBox.vue';
import ConfirmDialog from '../ConfirmDialog.vue';

const props = defineProps<{ repo: RepositoryMeta }>();
const ws = useWorkspaceStore();
const st = ref<BisectState | null>(null);
/** Só a leitura mais recente vale (ver `load`). */
let seq = 0;
// a marca já devolve o estado novo: usa na hora (senão Desfazer fica desabilitado até a releitura)
const actions = useBisectActions(
  () => props.repo,
  (s) => {
    seq++; // uma releitura que já estava a caminho traria o estado de antes da marca
    st.value = s;
  },
);
const refs = ref<BranchList | null>(null);
const error = ref('');
/** Um aviso só, o mais recente: o do painel (começou, copiou) e o das marcas (feitas aqui ou na faixa) se substituem. */
const note = actions.note;
const starting = ref(false);
/** O começo foi recusado por alterações não commitadas: oferece guardar num stash. */
const dirty = ref(false);
const asking = ref<'revert' | null>(null);

// --- o formulário de começo ---------------------------------------------------------------------------------------------------------------------------------------
const bad = ref('HEAD');
const goodKind = ref<'ref' | 'days'>('ref');
const good = ref('');
const days = ref('30');
const how = ref<'manual' | 'auto'>('manual');
const CMD_KEY = `gitnexus.bisectCmd.${props.repo.id}`;
const command = ref(localStorage.getItem(CMD_KEY) ?? '');
const timeoutSec = ref('300');
watch(command, (c) => (c.trim() ? localStorage.setItem(CMD_KEY, c.trim()) : localStorage.removeItem(CMD_KEY)));

const refOptions = computed(() => [
  'HEAD',
  ...(refs.value?.tags.map((x) => ({ value: x, group: t('bs.grpTags') })) ?? []),
  ...(refs.value?.locals.map((b) => ({ value: b.name, group: t('bs.grpBranches') })) ?? []),
]);
const goodKinds = computed(() => [
  { value: 'ref' as const, label: t('bs.goodRef') },
  { value: 'days' as const, label: t('bs.goodDays') },
]);
const hows = computed(() => [
  { value: 'manual' as const, label: t('bs.manual') },
  { value: 'auto' as const, label: t('bs.auto') },
]);
const canStart = computed(
  () =>
    !starting.value &&
    !!bad.value.trim() &&
    (goodKind.value === 'ref' ? !!good.value.trim() : /^\d{1,5}$/.test(days.value.trim()) && Number(days.value) > 0) &&
    (how.value === 'manual' || !!command.value.trim()),
);

// --- leitura do estado -------------------------------------------------------------------------------------------------------------------------------------------
async function load(): Promise<void> {
  const mine = ++seq;
  try {
    const s = await api.getBisectState(props.repo.path);
    if (mine !== seq) return;
    st.value = s;
    ws.bisect[props.repo.id] = s.active ? s : undefined;
  } catch (e) {
    if (mine === seq) error.value = errMsg(e);
  }
}
const running = computed(() => !!st.value?.run?.running);
const finished = computed(() => !!st.value?.culprit || !!st.value?.ambiguous.length);
/** Enquanto a automática roda, relê o andamento (a saída vem passo a passo). */
// Uma releitura por vez, a próxima só depois de a anterior voltar: num intervalo fixo, num repositório em que ler o estado leva mais que o
// intervalo, cada leitura descartaria a anterior (ver `seq`) e o painel nunca mudaria, além de empilhar trabalho no Git durante os passos.
let polling = false;
let alive = true;
async function pollRun(): Promise<void> {
  if (polling) return;
  polling = true;
  try {
    while (alive && running.value) {
      await new Promise((r) => setTimeout(r, 600));
      if (alive) await load();
    }
  } finally {
    polling = false;
  }
}
watch(
  running,
  (on) => {
    if (on) void pollRun();
    else if (st.value?.run) ws.bump(props.repo.id); // terminou: a faixa e as telas do repositório acompanham
  },
  { immediate: true },
);
onBeforeUnmount(() => (alive = false));

/** O grafo pediu "Achar o commit que quebrou" a partir de um commit: ele é o ruim. */
function applyTarget(): void {
  const tg = ws.toolsTarget;
  if (tg && tg.repoId === props.repo.id && tg.section === 'bisect' && tg.file) bad.value = tg.file;
}
onMounted(async () => {
  applyTarget();
  await load();
  try {
    refs.value = await api.listBranches(props.repo.path);
    if (!good.value && refs.value.tags[0]) good.value = refs.value.tags[0]; // a última tag é o "bom" mais provável
  } catch {
    /* sem a lista, os campos continuam livres */
  }
});
watch(() => ws.toolsTarget, applyTarget);

watch(() => props.repo.id, load);
watch(() => ws.versions[props.repo.id], () => void load());

async function start(stash = false): Promise<void> {
  if (!canStart.value) return;
  starting.value = true;
  error.value = '';
  note.value = '';
  try {
    const goodRef = goodKind.value === 'ref' ? good.value.trim() : `before:${Number(days.value)}`;
    st.value = await api.startBisect(props.repo.path, { bad: bad.value.trim(), good: [goodRef], stash });
    dirty.value = false;
    if (how.value === 'auto') await api.startBisectRun(props.repo.path, command.value.trim(), Number(timeoutSec.value) || 300);
    note.value = t('bs.started', { n: st.value.remaining, steps: st.value.steps });
  } catch (e) {
    const msg = errMsg(e);
    dirty.value = !stash && /alterações não commitadas|uncommitted changes/i.test(msg);
    error.value = msg;
  } finally {
    starting.value = false;
    ws.bump(props.repo.id);
    await load();
  }
}

async function runAuto(): Promise<void> {
  error.value = '';
  try {
    await api.startBisectRun(props.repo.path, command.value.trim(), Number(timeoutSec.value) || 300);
  } catch (e) {
    error.value = errMsg(e);
  }
  await load();
}
async function stopAuto(): Promise<void> {
  await api.stopBisectRun(props.repo.path).catch(() => undefined);
  await load();
}

const day = (iso: string) => new Date(iso).toLocaleString(dateLocale.value, { dateStyle: 'medium', timeStyle: 'short' });

async function copyReport(): Promise<void> {
  if (!st.value) return;
  await api.copyText(buildBisectReport(st.value, t)).catch(() => undefined);
  note.value = t('bs.copied');
}
function openGraph(): void {
  if (st.value?.culprit) ws.openCommit(props.repo, st.value.culprit.hash);
}
/** Reverter só faz sentido de volta no branch: encerra a bissecção e então reverte (o revert de sempre, com conflito levando à tela de conflitos). */
async function endAndRevert(): Promise<void> {
  asking.value = null;
  const c = st.value?.culprit;
  if (!c) return;
  if (!(await actions.reset())) return;
  try {
    const r = await api.revertCommit(props.repo.path, c.hash);
    note.value = r.message;
    if (r.conflicted) ws.open('merge', props.repo);
  } catch (e) {
    error.value = errMsg(e);
  }
  ws.bump(props.repo.id);
}

const runOutput = ref<HTMLElement | null>(null);
watch(
  () => st.value?.run?.output,
  () => {
    const el = runOutput.value;
    if (el) requestAnimationFrame(() => (el.scrollTop = el.scrollHeight));
  },
);
const stoppedText = computed(() => {
  const r = st.value?.run;
  if (!r?.stopped) return '';
  if (r.stopped === 'timeout') return t('bs.stopTimeout', { s: r.timeout });
  if (r.stopped === 'code') return t('bs.stopCode', { code: r.steps.at(-1)?.code ?? -1 });
  if (r.stopped === 'user') return t('bs.stopUser');
  return t('bs.stopError', { detail: r.error ?? '' });
});
</script>

<template>
  <section class="bs" data-testid="bisect-panel">
    <p class="bs__intro">{{ t('bs.intro') }}</p>
    <GnAlert v-if="error" data-testid="bs-error" :dismiss-label="t('err.closeNote')" @dismiss="error = ''">{{ error }}</GnAlert>
    <p v-if="actions.error.value" class="bs__err" role="alert">{{ actions.error.value }}</p>
    <p class="bs__ok" role="status" data-testid="bs-note">{{ note }}</p>

    <!-- 1. começar -->
    <form v-if="st && !st.active" class="bs__form" data-testid="bs-form" @submit.prevent="start()">
      <div class="bs__field">
        <span>{{ t('bs.bad') }}</span>
        <ComboBox v-model="bad" block searchable mono :options="refOptions" :aria-label="t('bs.bad')" data-testid="bs-bad" />
        <small class="bs__muted">{{ t('bs.badHint') }}</small>
      </div>
      <div class="bs__field">
        <span>{{ t('bs.good') }}</span>
        <GnSegmented v-model="goodKind" :options="goodKinds" :aria-label="t('bs.good')" />
        <ComboBox v-if="goodKind === 'ref'" v-model="good" block searchable mono :options="refOptions" :aria-label="t('bs.goodRef')" data-testid="bs-good" />
        <label v-else class="bs__inline">
          <input v-model="days" class="bs__input bs__input--short" type="text" inputmode="numeric" :aria-label="t('bs.daysLabel')" data-testid="bs-days" />
          {{ t('bs.daysAgo') }}
        </label>
        <small class="bs__muted">{{ t('bs.goodHint') }}</small>
      </div>
      <div class="bs__field">
        <span>{{ t('bs.how') }}</span>
        <GnSegmented v-model="how" :options="hows" :aria-label="t('bs.how')" data-testid="bs-how" />
        <template v-if="how === 'auto'">
          <label class="bs__field">
            <span>{{ t('bs.command') }}</span>
            <input v-model="command" class="bs__input" type="text" spellcheck="false" :placeholder="t('bs.commandPh')" data-testid="bs-command" />
          </label>
          <small class="bs__muted">{{ t('bs.commandHint') }}</small>
          <label class="bs__inline">
            {{ t('bs.timeout') }}
            <input v-model="timeoutSec" class="bs__input bs__input--short" type="text" inputmode="numeric" data-testid="bs-timeout" />
            {{ t('bs.seconds') }}
          </label>
        </template>
        <small v-else class="bs__muted">{{ t('bs.manualHint') }}</small>
      </div>
      <div class="bs__btns">
        <GnButton v-if="dirty" tone="warn" :disabled="starting" data-testid="bs-start-stash" @click="start(true)">{{ t('bs.startStash') }}<GnTooltip :text="t('bs.startStashTip')" /></GnButton>
        <GnButton type="submit" variant="primary" :disabled="!canStart" data-testid="bs-start">{{ starting ? t('bs.starting') : t('bs.start') }}</GnButton>
      </div>
    </form>

    <!-- 2. em andamento -->
    <section v-if="st?.active && !finished" class="bs__card" data-testid="bs-active" :aria-label="t('bs.activeLabel')">
      <p class="bs__now">
        <strong>{{ t('bs.testing') }}</strong>
        <code>{{ st.current?.short }}</code> {{ st.current?.subject }}
      </p>
      <p class="bs__muted" data-testid="bs-progress">{{ t('bs.progress', { steps: st.steps, n: st.remaining }) }}</p>
      <p class="bs__muted">{{ t('bs.counts', { good: st.good.length, skip: st.skipped.length }) }}<template v-if="st.stashed"> · {{ t('bs.stashed') }}</template></p>
      <div v-if="!running" class="bs__btns bs__btns--left">
        <GnButton tone="success" :disabled="actions.busy.value" data-testid="bs-good-btn" @click="actions.mark('good')">{{ t('bs.markGood') }}</GnButton>
        <GnButton tone="danger" :disabled="actions.busy.value" data-testid="bs-bad-btn" @click="actions.mark('bad')">{{ t('bs.markBad') }}</GnButton>
        <GnButton :disabled="actions.busy.value" data-testid="bs-skip-btn" @click="actions.mark('skip')">{{ t('bs.markSkip') }}<GnTooltip :text="t('bs.skipTip')" /></GnButton>
        <span class="bs__spacer" />
        <GnButton variant="ghost" :disabled="actions.busy.value || !st.undoable" data-testid="bs-undo" @click="actions.undo()">{{ t('bs.undo') }}</GnButton>
        <GnButton variant="ghost" :disabled="actions.busy.value || !command.trim()" data-testid="bs-run" @click="runAuto">{{ t('bs.runAuto') }}</GnButton>
        <GnButton variant="ghost" tone="danger" :disabled="actions.busy.value" data-testid="bs-reset" @click="actions.reset()">{{ t('bs.end') }}<GnTooltip :text="t('bs.endTip', { to: st.original })" /></GnButton>
      </div>
      <div v-else class="bs__btns bs__btns--left">
        <span class="bs__muted" role="status" data-testid="bs-running">{{ t('bs.running', { n: (st.run?.steps.length ?? 0) + 1, cmd: st.run?.command ?? '' }) }}</span>
        <span class="bs__spacer" />
        <GnButton tone="danger" data-testid="bs-stop" @click="stopAuto">{{ t('bs.stop') }}</GnButton>
      </div>
      <label v-if="!running && !st.run" class="bs__field">
        <span>{{ t('bs.command') }}</span>
        <input v-model="command" class="bs__input" type="text" spellcheck="false" :placeholder="t('bs.commandPh')" data-testid="bs-command-live" />
      </label>
    </section>

    <!-- 3. resultado -->
    <section v-if="st?.culprit" class="bs__card bs__card--found" data-testid="bs-result" :aria-label="t('bs.resultLabel')">
      <h3 class="bs__title">{{ t('bs.foundTitle') }}</h3>
      <p class="bs__now"><code data-testid="bs-culprit">{{ st.culprit.short }}</code> <strong>{{ st.culprit.subject }}</strong></p>
      <p class="bs__muted">{{ t('bs.by', { author: st.culprit.author, date: day(st.culprit.date) }) }}</p>
      <pre v-if="st.culprit.message !== st.culprit.subject" class="bs__msg">{{ st.culprit.message }}</pre>
      <p class="bs__muted">{{ t('bs.files', { n: st.culprit.files.length }) }}</p>
      <ul class="bs__files" data-testid="bs-files">
        <li v-for="f in st.culprit.files" :key="f"><code>{{ f }}</code></li>
      </ul>
      <div class="bs__btns bs__btns--left">
        <GnButton tone="accent" data-testid="bs-open-graph" @click="openGraph">{{ t('bs.openGraph') }}</GnButton>
        <GnButton data-testid="bs-copy" @click="copyReport">{{ t('bs.copyReport') }}</GnButton>
        <GnButton tone="warn" :disabled="actions.busy.value" data-testid="bs-revert" @click="asking = 'revert'">{{ t('bs.endRevert') }}</GnButton>
        <span class="bs__spacer" />
        <GnButton variant="ghost" :disabled="actions.busy.value || !st.undoable" @click="actions.undo()">{{ t('bs.undo') }}</GnButton>
        <GnButton variant="primary" :disabled="actions.busy.value" data-testid="bs-reset-done" @click="actions.reset()">{{ t('bs.end') }}</GnButton>
      </div>
    </section>
    <section v-else-if="st?.ambiguous.length" class="bs__card" data-testid="bs-ambiguous" :aria-label="t('bs.resultLabel')">
      <h3 class="bs__title">{{ t('bs.ambiguousTitle', { n: st.ambiguous.length }) }}</h3>
      <p class="bs__muted">{{ t('bs.ambiguousText') }}</p>
      <ul class="bs__files">
        <li v-for="c in st.ambiguous" :key="c.hash"><code>{{ c.short }}</code> {{ c.subject }}</li>
      </ul>
      <div class="bs__btns bs__btns--left">
        <GnButton data-testid="bs-copy" @click="copyReport">{{ t('bs.copyReport') }}</GnButton>
        <span class="bs__spacer" />
        <GnButton variant="ghost" :disabled="actions.busy.value || !st.undoable" @click="actions.undo()">{{ t('bs.undo') }}</GnButton>
        <GnButton variant="primary" :disabled="actions.busy.value" data-testid="bs-reset-done" @click="actions.reset()">{{ t('bs.end') }}</GnButton>
      </div>
    </section>

    <!-- a execução automática: passos e saída -->
    <section v-if="st?.run" class="bs__card" :aria-label="t('bs.runLabel')">
      <p class="bs__muted"><code>{{ st.run.command }}</code> · {{ t('bs.timeoutIs', { s: st.run.timeout }) }}</p>
      <p v-if="stoppedText" class="bs__err" role="alert" data-testid="bs-stopped">{{ stoppedText }}</p>
      <ol v-if="st.run.steps.length" class="bs__steps" data-testid="bs-steps">
        <li v-for="(s, i) in st.run.steps" :key="i">
          <code>{{ s.hash.slice(0, 7) }}</code>
          <GnBadge :tone="s.verdict === 'good' ? 'success' : s.verdict === 'bad' ? 'danger' : 'warn'">{{ t(VERDICT_KEY[s.verdict]) }}</GnBadge>
          <span class="bs__muted">{{ t('bs.stepMeta', { code: s.code, s: (s.ms / 1000).toFixed(1) }) }}</span>
        </li>
      </ol>
      <pre ref="runOutput" class="bs__out" role="log" tabindex="0" :aria-label="t('bs.outputLabel')" data-testid="bs-output">{{ st.run.output || t('bs.noOutput') }}</pre>
    </section>

    <ConfirmDialog
      v-if="asking === 'revert' && st?.culprit"
      :title="t('bs.revertTitle', { hash: st.culprit.short })"
      :lines="[t('bs.revertLine1', { to: st.original }), t('bs.revertLine2')]"
      :confirm-label="t('bs.endRevert')"
      @confirm="endAndRevert"
      @cancel="asking = null"
    />
  </section>
</template>

<style scoped lang="scss">
.bs {
  display: flex; flex-direction: column; gap: 10px; padding: 12px 16px; min-height: 0; overflow: auto;
  &__intro { margin: 0; max-width: 720px; color: var(--gn-muted); font-size: 12px; }
  &__err { margin: 0; color: var(--gn-danger); white-space: pre-wrap; }
  &__ok { margin: 0; color: var(--gn-success); &:empty { display: none; } }
  &__muted { margin: 0; color: var(--gn-muted); font-size: 12px; }
  &__form { display: flex; flex-direction: column; gap: 12px; max-width: 640px; }
  &__field { display: flex; flex-direction: column; gap: 4px; font-size: 13px; }
  &__inline { display: inline-flex; align-items: center; gap: 6px; font-size: 13px; }
  &__input {
    padding: 5px 8px; border: 1px solid var(--gn-border); border-radius: 4px; background: var(--gn-surface); color: var(--gn-fg); font: 13px var(--gn-mono);
    &--short { width: 80px; }
  }
  &__btns { display: flex; flex-wrap: wrap; gap: 6px; justify-content: flex-end; align-items: center; &--left { justify-content: flex-start; } }
  &__spacer { flex: 1; }
  &__card { border: 1px solid var(--gn-border); border-radius: 6px; padding: 10px 12px; display: flex; flex-direction: column; gap: 6px; &--found { border-color: var(--gn-danger); } }
  &__title { margin: 0; font-size: 14px; }
  &__now { margin: 0; font-size: 13px; code { font-family: var(--gn-mono); } }
  &__msg { margin: 0; padding: 6px 8px; background: var(--gn-surface-2); border-radius: 4px; font: 12px/1.45 var(--gn-mono); white-space: pre-wrap; }
  &__files { margin: 0; padding: 0 0 0 4px; list-style: none; font-size: 12px; max-height: 180px; overflow: auto; }
  &__steps { margin: 0; padding-left: 20px; font-size: 12px; display: flex; flex-direction: column; gap: 2px; li { display: flex; gap: 8px; align-items: center; } }
  &__out { margin: 0; padding: 6px 8px; max-height: 260px; overflow: auto; background: var(--gn-surface-2); border-radius: 4px; font: 12px/1.45 var(--gn-mono); white-space: pre-wrap; }
}
</style>
