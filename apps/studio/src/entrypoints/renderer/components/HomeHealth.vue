<script setup lang="ts">
// Saúde dos repositórios (#410), na lateral da tela inicial: os números do topo (espaço, objetos soltos, quantos valem otimizar e quantos estão
// saudáveis) e uma tabela com a sugestão de cada um. Só lê a última medida guardada (barato); analisar e otimizar continuam na saúde de cada
// repositório (Ferramentas > Saúde), aberta pelo botão da linha.
import { computed } from 'vue';
import { GnBadge, GnButton, GnIcon, GnTooltip, type GnIconName } from '@git-nexus/ui-kit';
import { formatBytes, type RepositoryMeta } from '@git-nexus/git-core/pure';
import { healthOverview, type HealthRow } from '../home-core';
import { dateLocale, t } from '../i18n';
import { useRepositoriesStore } from '../stores/repositories';
import { useWorkspaceStore } from '../stores/workspace';

const props = defineProps<{ repos: RepositoryMeta[] }>();
const store = useRepositoriesStore();
const ws = useWorkspaceStore();

const o = computed(() => healthOverview(props.repos, store.health));
const size = (n: number): string => formatBytes(n, dateLocale.value);
const tiles = computed<{ id: string; icon: GnIconName; label: string; value: string; sub: string }[]>(() => [
  { id: 'total', icon: 'package', label: t('home.hl.total'), value: size(o.value.total), sub: t('home.hl.measured', { n: o.value.measured, total: props.repos.length }) },
  { id: 'loose', icon: 'file', label: t('home.hl.loose'), value: size(o.value.loose), sub: t('home.hl.looseSub') },
  { id: 'optimize', icon: 'alert', label: t('home.hl.optimize'), value: String(o.value.optimize), sub: t('home.hl.optimizeSub') },
  { id: 'healthy', icon: 'success', label: t('home.hl.healthy'), value: t('home.hl.ofN', { n: o.value.healthy, total: o.value.measured }), sub: t('home.hl.healthySub') },
]);
function note(row: HealthRow): string {
  const b = row.brief;
  if (!b) return '—';
  const parts = b.reasons.map((r) => (r === 'loose' ? t('home.hl.why.loose', { size: size(b.looseBytes) }) : t('home.hl.why.packs')));
  return parts.length ? parts.join(' · ') : t('home.hl.why.ok');
}
const when = (row: HealthRow): string => (row.brief ? new Date(row.brief.at).toLocaleString(dateLocale.value) : '');
async function openHealth(r: RepositoryMeta): Promise<void> {
  ws.openTools(r, 'health');
  await store.touch(r.id);
}
</script>

<template>
  <section class="hh" :aria-label="t('home.side.health')" data-testid="home-health-view">
    <ul class="hh__tiles">
      <li v-for="x in tiles" :key="x.id" class="hh__tile" :data-tile="x.id">
        <span class="hh__lbl"><GnIcon :name="x.icon" /> {{ x.label }}</span>
        <strong class="hh__val">{{ x.value }}</strong>
        <small>{{ x.sub }}</small>
      </li>
    </ul>
    <table class="hh__table" data-testid="home-health-table">
      <caption class="gn-sr">{{ t('home.side.health') }}</caption>
      <thead>
        <tr>
          <th scope="col">{{ t('home.col.name') }}</th>
          <th scope="col" class="hh__num">{{ t('home.hl.col.size') }}</th>
          <th scope="col">{{ t('home.hl.col.note') }}</th>
          <th scope="col">{{ t('home.hl.col.suggestion') }}</th>
          <th scope="col"><span class="gn-sr">{{ t('home.hl.col.action') }}</span></th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="row in o.rows" :key="row.repo.id" :data-repo="row.repo.name" :data-suggestion="row.suggestion">
          <th scope="row">{{ row.repo.name }}</th>
          <td class="hh__num">{{ row.brief ? size(row.brief.gitBytes) : '—' }}</td>
          <td class="hh__note">{{ note(row) }}<GnTooltip v-if="row.brief" :text="t('home.hl.when', { when: when(row) })" /></td>
          <td>
            <GnBadge v-if="row.suggestion === 'optimize'" tone="warn">{{ t('home.hl.sug.optimize') }}</GnBadge>
            <GnBadge v-else-if="row.suggestion === 'ok'" tone="success">{{ t('home.hl.sug.ok') }}</GnBadge>
            <GnBadge v-else>{{ t('home.hl.sug.none') }}</GnBadge>
          </td>
          <td class="hh__act">
            <GnButton size="sm" :aria-label="t('home.health.open', { name: row.repo.name })" data-testid="home-health-open" @click="openHealth(row.repo)">
              {{ row.suggestion === 'optimize' ? t('home.hl.act.optimize') : row.suggestion === 'none' ? t('home.hl.act.analyze') : t('home.hl.act.see') }}
            </GnButton>
          </td>
        </tr>
      </tbody>
    </table>
  </section>
</template>

<style scoped lang="scss">
.hh {
  display: flex;
  flex-direction: column;
  gap: var(--gn-space-4);
  &__tiles { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: var(--gn-space-3); }
  &__tile { display: flex; flex-direction: column; gap: var(--gn-space-1); padding: var(--gn-space-3) var(--gn-space-4); border: 1px solid var(--gn-border); border-radius: var(--gn-radius-lg); background: var(--gn-surface); small { color: var(--gn-muted); font-size: var(--gn-fs-detail); } }
  &__lbl { display: flex; align-items: center; gap: var(--gn-space-1); color: var(--gn-text-2); font-size: var(--gn-fs-detail); }
  &__val { font-size: var(--gn-fs-title); font-variant-numeric: tabular-nums; }
  &__table {
    width: 100%;
    border-collapse: collapse;
    border: 1px solid var(--gn-border);
    border-radius: var(--gn-radius-lg);
    background: var(--gn-surface);
    font-size: var(--gn-fs-body);
    th, td { padding: var(--gn-space-2) var(--gn-space-3); text-align: left; border-top: 1px solid var(--gn-divider); }
    thead th { border-top: 0; color: var(--gn-muted); font-size: var(--gn-fs-label); font-weight: var(--gn-fw-label); text-transform: uppercase; letter-spacing: 0.04em; }
    tbody th { font-weight: var(--gn-fw-section); }
  }
  &__num { text-align: right !important; font-variant-numeric: tabular-nums; white-space: nowrap; }
  &__note { color: var(--gn-text-2); font-size: var(--gn-fs-detail); }
  &__act { text-align: right !important; }
}
</style>
