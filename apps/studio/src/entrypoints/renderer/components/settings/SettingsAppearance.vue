<script setup lang="ts">
// Configurações > Aparência: tema, movimento, densidade, zoom, fonte da interface, fonte do código e ligaduras, com pré-visualização. Vale na hora e fica guardado.
import { computed, ref } from 'vue';
import { GnSegmented } from '@git-nexus/ui-kit';
import { FONT_PREFS, fontCode, fontUi, ligatures, setFontCode, setFontUi, setLigatures } from '../../font';
import { errMsg } from '../../api';
import { t, type MessageKey } from '../../i18n';
import { uiDensity } from '../../prefs';
import { UI_DENSITIES, type UiDensity } from '../../prefs-core';
import { setZoom, zoom } from '../../zoom';
import { ZOOM_STEPS } from '../../../zoom';
import { MOTION_PREFS, motionPref, setMotionPref } from '../../motion';
import { THEME_PREFS, setThemePref, themePref, type ThemePref } from '../../theme';
import { MATERIAL_PREFS, type MaterialBlock, type MaterialPref } from '../../../../shared/window-material';
import { applyMaterial, materialPref, materialState } from '../../window-material';
import ComboBox from '../ComboBox.vue';

const themeOptions = computed(() => THEME_PREFS.map((p) => ({ value: p, label: t(`theme.${p}`) })));
const motionOptions = computed(() => MOTION_PREFS.map((p) => ({ value: p, label: t(`motion.${p}`) })));
const fontOptions = computed(() => FONT_PREFS.map((p) => ({ value: p, label: t(`font.${p}`) })));
const DENSITY_LABEL: Record<UiDensity, MessageKey> = { compact: 'settings.density.compact', comfortable: 'settings.density.comfortable' };
const densityOptions = computed(() => UI_DENSITIES.map((d) => ({ value: d, label: t(DENSITY_LABEL[d]) })));
const zoomOptions = computed(() => ZOOM_STEPS.map((z) => ({ value: String(z), label: `${Math.round(z * 100)}%` })));
const MATERIAL_LABEL: Record<MaterialPref, MessageKey> = { auto: 'settings.material.auto', off: 'settings.material.off' };
const BLOCK_LABEL: Record<MaterialBlock, MessageKey> = { platform: 'settings.material.platform', old: 'settings.material.old', frame: 'settings.material.frame', transparency: 'settings.material.transparency' };
const materialBlocked = computed(() => materialState.value?.blocked ?? null);
const materialOptions = computed(() => MATERIAL_PREFS.map((p) => ({ value: p, label: t(MATERIAL_LABEL[p]), disabled: materialBlocked.value !== null })));
void applyMaterial(); // a pessoa pode ter mudado a transparência do sistema desde a abertura do app
const zoomError = ref('');
async function pickZoom(v: string): Promise<void> {
  zoomError.value = '';
  try {
    await setZoom(Number(v));
  } catch (e) {
    zoomError.value = errMsg(e);
  }
}
/** Texto da pré-visualização do código: as sequências que as ligaduras transformam em um símbolo. */
const SAMPLE = 'const ok = a !== b && c >= d;  // -> => != <=';
</script>

<template>
  <div>
    <div class="sd__field" data-setting="theme">
      <span>{{ t('settings.theme') }}</span>
      <ComboBox class="sd__combo" block :options="themeOptions" :model-value="themePref" :aria-label="t('settings.theme')" @update:model-value="setThemePref($event as ThemePref)" />
    </div>
    <div class="sd__field" data-setting="window-material">
      <span>{{ t('settings.material') }}</span>
      <GnSegmented class="sd__seg" :model-value="materialBlocked ? 'off' : materialPref" :options="materialOptions" :aria-label="t('settings.material')" data-testid="settings-material" @update:model-value="materialPref = $event as MaterialPref" />
      <small class="sd__hint sd__hint--field" data-testid="settings-material-hint">{{ t(materialBlocked ? BLOCK_LABEL[materialBlocked] : 'settings.materialHint') }}</small>
    </div>
    <div class="sd__field" data-setting="motion">
      <span>{{ t('settings.motion') }}</span>
      <GnSegmented class="sd__seg" :model-value="motionPref" :options="motionOptions" :aria-label="t('settings.motion')" @update:model-value="setMotionPref" />
      <small class="sd__hint sd__hint--field">{{ t('settings.motionHint') }}</small>
    </div>
    <div class="sd__field" data-setting="density">
      <span>{{ t('settings.density') }}</span>
      <GnSegmented class="sd__seg" :model-value="uiDensity" :options="densityOptions" :aria-label="t('settings.density')" data-testid="settings-density" @update:model-value="uiDensity = $event as UiDensity" />
      <small class="sd__hint sd__hint--field">{{ t('settings.densityHint') }}</small>
    </div>
    <div class="sd__field" data-setting="zoom">
      <span>{{ t('settings.zoom') }}</span>
      <ComboBox class="sd__combo" block :options="zoomOptions" :model-value="String(zoom)" :aria-label="t('settings.zoom')" @update:model-value="pickZoom($event as string)" />
      <p v-if="zoomError" class="sd__status sd__status--err" role="alert">{{ zoomError }}</p>
    </div>
    <div class="sd__field" data-setting="font-ui">
      <span>{{ t('settings.fontUi') }}</span>
      <GnSegmented class="sd__seg" :model-value="fontUi" :options="fontOptions" :aria-label="t('settings.fontUi')" @update:model-value="setFontUi" />
    </div>
    <div class="sd__field" data-setting="font-code">
      <span>{{ t('settings.fontCode') }}</span>
      <GnSegmented class="sd__seg" :model-value="fontCode" :options="fontOptions" :aria-label="t('settings.fontCode')" @update:model-value="setFontCode" />
    </div>
    <label class="sd__chk" data-setting="ligatures">
      <input type="checkbox" data-testid="settings-ligatures" :checked="ligatures === 'on'" @change="setLigatures(($event.target as HTMLInputElement).checked ? 'on' : 'off')" />
      {{ t('settings.ligatures') }}
    </label>
    <p class="sd__hint">{{ t('settings.ligaturesHint') }}</p>

    <div class="sd__field">
      <span>{{ t('settings.preview') }}</span>
      <div class="sd__preview" data-testid="settings-preview">
        <pre class="sd__code">{{ SAMPLE }}</pre>
        <p class="sd__ui">{{ t('settings.previewText') }}</p>
      </div>
    </div>
  </div>
</template>
