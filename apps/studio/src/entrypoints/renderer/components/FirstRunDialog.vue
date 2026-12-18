<script setup lang="ts">
// Primeiro uso em etapas (#422). A coluna da esquerda lista as etapas (feita, atual, por vir; as feitas dá para reabrir); a da direita mostra a
// etapa. Tudo pode ser pulado: "Pular" passa a etapa, Esc e o X fecham tudo (conta como visto), e Configurações > Geral > Primeiro uso reabre.
// Substitui a escolha de idioma da primeira abertura: a primeira etapa é o idioma (e o tema).
import { computed, nextTick, ref, useId, watch } from 'vue';
import { GnAlert, GnButton, GnDialog, GnIcon, GnIconButton, GnSegmented, type GnIconName } from '@git-nexus/ui-kit';
import { api, errMsg } from '../api';
import { LOCALES, locale, setLocalePref, t, type MessageKey } from '../i18n';
import { setThemePref, themePref, type ThemePref } from '../theme';
import { FIRST_RUN_STEPS, isRepoAddress, stepMark, type FirstRunStep } from '../first-run-core';
import { useFirstRunStore } from '../stores/first-run';
import { useGitInstallStore } from '../stores/git-install';
import { useTeamsStore } from '../stores/teams';
import { useRepositoriesStore } from '../stores/repositories';
import { repoNameFromUrl } from '@git-nexus/git-core/pure';

const fr = useFirstRunStore();
const git = useGitInstallStore();
const teams = useTeamsStore();
const repos = useRepositoriesStore();
const titleId = useId();
const textId = useId();
const main = ref<HTMLElement>();

const STEP_LABEL: Record<FirstRunStep, MessageKey> = { look: 'fr.step.look', git: 'fr.step.git', team: 'fr.step.team' };
const STEP_TITLE: Record<FirstRunStep, MessageKey> = { look: 'fr.look.title', git: 'fr.git.title', team: 'fr.team.title' };
const STEP_TEXT: Record<FirstRunStep, MessageKey> = { look: 'fr.look.text', git: 'fr.git.text', team: 'fr.team.text' };
const current = computed<FirstRunStep>(() => FIRST_RUN_STEPS[fr.step]!);
const isLast = computed(() => fr.step === fr.total - 1);

// a cada etapa nova, o foco vai para o título dela (o leitor de tela anuncia onde está)
watch(
  () => fr.step,
  () => void nextTick(() => main.value?.querySelector<HTMLElement>('h2')?.focus()),
);

// --- Idioma e tema
const themeOptions = computed(() => [
  { value: 'system' as ThemePref, label: t('fr.theme.system') },
  { value: 'dark' as ThemePref, label: t('fr.theme.dark') },
  { value: 'light' as ThemePref, label: t('fr.theme.light') },
]);
const theme = computed({ get: () => themePref.value, set: (v: ThemePref) => void setThemePref(v) });

// --- Git encontrado
const gitInfo = computed(() => git.info);

// --- Seu time
const mode = ref<'join' | 'solo'>('join');
const where = ref(teams.active?.source.path ?? '');
const cloneTo = ref('');
const busy = ref(false);
const error = ref('');
const joined = ref(teams.active?.name ?? '');
const address = computed(() => isRepoAddress(where.value));
async function pickTeam(): Promise<void> {
  const [dir] = await api.pickDirectories().catch(() => [] as string[]);
  if (dir) where.value = dir;
}
async function pickCloneTo(): Promise<void> {
  const [dir] = await api.pickDirectories().catch(() => [] as string[]);
  if (dir) cloneTo.value = dir;
}
/** Entra no time do arquivo ou da pasta; com um endereço, clona antes o repositório que tem o arquivo. */
async function joinTeam(): Promise<boolean> {
  busy.value = true;
  error.value = '';
  try {
    let path = where.value.trim();
    if (address.value) {
      const repo = await api.cloneRepository({ url: path, parentDir: cloneTo.value.trim(), name: repoNameFromUrl(path) });
      path = repo.path;
      await repos.load().catch(() => undefined);
    }
    if (!(await teams.join(path))) {
      error.value = teams.message?.kind === 'error' ? teams.message.text : t('fr.team.failed');
      return false;
    }
    joined.value = teams.active?.name ?? '';
    return true;
  } catch (e) {
    error.value = errMsg(e);
    return false;
  } finally {
    busy.value = false;
  }
}
const canJoin = computed(() => !!where.value.trim() && (!address.value || !!cloneTo.value.trim()));

// --- botões
const canContinue = computed(() => !busy.value && (current.value !== 'team' || mode.value === 'solo' || !!joined.value || canJoin.value));
async function goOn(): Promise<void> {
  if (current.value === 'team' && mode.value === 'join' && !joined.value) {
    if (!(await joinTeam())) return;
  }
  fr.next();
}
const markIcon = (i: number): GnIconName | null => (stepMark(i, fr.step) === 'done' ? 'check' : null);
</script>

<template>
  <GnDialog width="min(880px, 94vw)" :labelledby="titleId" :describedby="textId" initial-focus="[data-fr-title]" @close="fr.finish()">
    <div class="fr" data-testid="first-run" :data-step="current">
      <aside class="fr__side">
        <div class="fr__brand">
          <span class="fr__logo" aria-hidden="true"><GnIcon name="git-branch" :size="18" /></span>
          <div>
            <strong>GitNexus</strong>
            <small data-testid="first-run-count">{{ t('fr.count', { i: fr.step + 1, n: fr.total }) }}</small>
          </div>
        </div>
        <nav :aria-label="t('fr.stepsLabel')">
          <ol class="fr__steps">
            <li v-for="(s, i) in FIRST_RUN_STEPS" :key="s" :data-mark="stepMark(i, fr.step)" data-testid="first-run-step">
              <GnButton
                variant="ghost"
                class="fr__step"
                :class="`fr__step--${stepMark(i, fr.step)}`"
                :disabled="i > fr.step"
                :aria-current="i === fr.step ? 'step' : undefined"
                @click="fr.go(i)"
              >
                <span class="fr__num" aria-hidden="true">
                  <GnIcon v-if="markIcon(i)" :name="markIcon(i)!" :size="12" />
                  <template v-else>{{ i + 1 }}</template>
                </span>
                {{ t(STEP_LABEL[s]) }}
                <span v-if="stepMark(i, fr.step) === 'done'" class="fr__sr">{{ t('fr.doneSr') }}</span>
              </GnButton>
            </li>
          </ol>
        </nav>
      </aside>

      <section ref="main" class="fr__main">
        <GnIconButton class="fr__close" icon="x" :label="t('fr.close')" data-testid="first-run-close" @click="fr.finish()" />
        <h2 :id="titleId" tabindex="-1" data-fr-title>{{ t(STEP_TITLE[current]) }}</h2>
        <p :id="textId" class="fr__lead">{{ t(STEP_TEXT[current]) }}</p>

        <!-- Idioma e tema -->
        <div v-if="current === 'look'" class="fr__body">
          <fieldset class="fr__langs">
            <legend class="fr__label">{{ t('settings.language') }}</legend>
            <label v-for="l in LOCALES" :key="l.id" class="fr__card fr__card--row" :class="{ 'fr__card--on': l.id === locale }">
              <input type="radio" name="fr-locale" :value="l.id" :checked="l.id === locale" data-testid="first-run-locale" @click="setLocalePref(l.id)" />
              {{ l.label }}
            </label>
          </fieldset>
          <div class="fr__field">
            <span class="fr__label" aria-hidden="true">{{ t('fr.theme') }}</span>
            <GnSegmented v-model="theme" :options="themeOptions" :aria-label="t('fr.theme')" data-testid="first-run-theme" />
          </div>
        </div>

        <!-- Git encontrado -->
        <div v-else-if="current === 'git'" class="fr__body" data-testid="first-run-git">
          <div v-if="gitInfo?.status === 'ok'" class="fr__found">
            <span class="fr__ok" aria-hidden="true"><GnIcon name="success" :size="18" /></span>
            <div>
              <strong>{{ t('fr.git.found', { version: gitInfo.version ?? '' }) }}</strong>
              <code>{{ !gitInfo.path || gitInfo.path === 'git' ? t('fr.git.fromPath') : gitInfo.path }}</code>
            </div>
          </div>
          <GnAlert v-else tone="warn">{{ t('fr.git.missing') }}</GnAlert>
          <p class="fr__hint">{{ t('fr.git.change') }}</p>
        </div>

        <!-- Seu time -->
        <div v-else class="fr__body">
          <fieldset class="fr__choices">
            <legend class="fr__sr">{{ t('fr.team.title') }}</legend>
            <label class="fr__card" :class="{ 'fr__card--on': mode === 'join' }">
              <input v-model="mode" type="radio" name="fr-team" value="join" data-testid="first-run-join" />
              <GnIcon name="users" :size="18" aria-hidden="true" />
              <span><strong>{{ t('fr.team.join') }}</strong><small>{{ t('fr.team.joinText') }}</small></span>
            </label>
            <label class="fr__card" :class="{ 'fr__card--on': mode === 'solo' }">
              <input v-model="mode" type="radio" name="fr-team" value="solo" data-testid="first-run-solo" />
              <GnIcon name="person" :size="18" aria-hidden="true" />
              <span><strong>{{ t('fr.team.solo') }}</strong><small>{{ t('fr.team.soloText') }}</small></span>
            </label>
          </fieldset>
          <template v-if="mode === 'join'">
            <p v-if="joined" class="fr__joined" role="status" data-testid="first-run-joined">
              <GnIcon name="success" :size="16" aria-hidden="true" /> {{ t('fr.team.joined', { name: joined }) }}
            </p>
            <template v-else>
              <label class="fr__field">
                <span class="fr__label">{{ t('fr.team.where') }}</span>
                <span class="fr__inline">
                  <input v-model="where" class="fr__input" data-testid="first-run-where" :placeholder="t('fr.team.wherePh')" spellcheck="false" autocomplete="off" :disabled="busy" />
                  <GnButton :disabled="busy" @click="pickTeam">{{ t('teams.pickFolder') }}</GnButton>
                </span>
                <small class="fr__hint">{{ t('fr.team.whereHint') }}</small>
              </label>
              <label v-if="address" class="fr__field">
                <span class="fr__label">{{ t('fr.team.cloneTo') }}</span>
                <span class="fr__inline">
                  <input v-model="cloneTo" class="fr__input" data-testid="first-run-clone-to" :placeholder="t('clone.parentPh')" spellcheck="false" autocomplete="off" :disabled="busy" />
                  <GnButton :disabled="busy" @click="pickCloneTo">{{ t('teams.pickFolder') }}</GnButton>
                </span>
                <small class="fr__hint">{{ t('fr.team.cloneToHint') }}</small>
              </label>
            </template>
          </template>
          <GnAlert v-if="error" data-testid="first-run-error" :dismiss-label="t('err.closeNote')" @dismiss="error = ''">{{ error }}</GnAlert>
        </div>

        <footer class="fr__foot">
          <GnButton v-if="fr.step > 0" variant="ghost" data-testid="first-run-back" :disabled="busy" @click="fr.back()">{{ t('fr.back') }}</GnButton>
          <span class="fr__gap" />
          <GnButton variant="ghost" data-testid="first-run-skip" :disabled="busy" @click="fr.next()">{{ isLast ? t('fr.skipLast') : t('fr.skip') }}</GnButton>
          <GnButton variant="primary" data-testid="first-run-next" :disabled="!canContinue" @click="goOn">
            <GnIcon :name="isLast ? 'check' : 'right'" />{{ busy ? t('fr.joining') : isLast ? t('fr.finish') : t('fr.next') }}
          </GnButton>
        </footer>
      </section>
    </div>
  </GnDialog>
</template>

<style scoped lang="scss">
.fr {
  display: grid;
  grid-template-columns: 260px 1fr;
  min-height: 420px;
  @media (max-width: 640px) { grid-template-columns: 1fr; }

  &__side {
    padding: 20px 16px;
    border-right: 1px solid var(--gn-border);
    background: var(--gn-surface-2);
    @media (max-width: 640px) { border-right: 0; border-bottom: 1px solid var(--gn-border); }
  }
  &__brand {
    display: flex;
    align-items: center;
    gap: 10px;
    margin-bottom: 18px;
    strong { display: block; }
    small { color: var(--gn-muted); font-size: var(--gn-fs-detail); }
  }
  &__logo {
    display: grid;
    place-items: center;
    width: 32px;
    height: 32px;
    border-radius: var(--gn-radius);
    background: var(--gn-accent-solid);
    color: var(--gn-on-accent);
  }
  &__steps { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
  &__step {
    width: 100%;
    justify-content: flex-start;
    gap: 10px;
    min-height: 36px;
    &--current { background: var(--gn-hover); color: var(--gn-text); font-weight: 600; }
    &--todo:disabled { opacity: 1; color: var(--gn-muted); }
  }
  &__num {
    display: grid;
    place-items: center;
    width: 20px;
    height: 20px;
    border-radius: 50%;
    border: 1px solid var(--gn-border);
    font-size: 11px;
    flex: none;
    .fr__step--current & { background: var(--gn-accent-solid); border-color: var(--gn-accent-solid); color: var(--gn-on-accent); }
    .fr__step--done & { background: var(--gn-success); border-color: var(--gn-success); color: var(--gn-on-success, var(--gn-bg)); }
  }

  &__main { position: relative; display: flex; flex-direction: column; padding: 24px 28px 20px; min-width: 0; }
  &__close { position: absolute; top: 12px; right: 12px; }
  h2 { margin: 0 32px 6px 0; font-size: 16px; outline: none; }
  &__lead { margin: 0 0 16px; color: var(--gn-muted); }
  &__body { display: grid; gap: 14px; align-content: start; flex: 1; }
  &__label { display: block; margin-bottom: 6px; font-size: var(--gn-fs-label); font-weight: var(--gn-fw-label); }
  &__langs, &__choices { display: grid; gap: 8px; margin: 0; padding: 0; border: 0; }
  &__card {
    display: flex;
    align-items: flex-start;
    gap: 12px;
    padding: 12px 14px;
    border: 1px solid var(--gn-border);
    border-radius: var(--gn-radius);
    background: var(--gn-surface-2);
    cursor: pointer;
    &:hover { background: var(--gn-hover); }
    &--on { border-color: var(--gn-accent); }
    &--row { align-items: center; padding: 8px 12px; }
    input { margin: 3px 0 0; accent-color: var(--gn-accent); }
    strong { display: block; }
    small { color: var(--gn-muted); font-size: var(--gn-fs-detail); }
  }
  &__field { display: block; }
  &__inline { display: flex; gap: 8px; }
  &__input {
    flex: 1;
    min-width: 0;
    min-height: var(--gn-row);
    padding: 0 10px;
    border: 1px solid var(--gn-border);
    border-radius: var(--gn-radius);
    background: var(--gn-bg);
    color: var(--gn-text);
    font: inherit;
    &:focus-visible { outline: 2px solid var(--gn-accent); outline-offset: 1px; }
  }
  &__hint { display: block; margin: 6px 0 0; color: var(--gn-muted); font-size: var(--gn-fs-detail); }
  &__found {
    display: flex;
    gap: 12px;
    align-items: flex-start;
    padding: 12px 14px;
    border: 1px solid var(--gn-border);
    border-radius: var(--gn-radius);
    strong { display: block; margin-bottom: 4px; }
    code { font-size: var(--gn-fs-detail); color: var(--gn-muted); word-break: break-all; }
  }
  &__ok, &__joined :deep(svg) { color: var(--gn-success); }
  &__joined { display: flex; align-items: center; gap: 8px; margin: 0; }
  &__foot { display: flex; align-items: center; gap: 8px; margin-top: 20px; }
  &__gap { flex: 1; }
  &__sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
}
</style>
