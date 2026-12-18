import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Estados de erro (#421, parte 2). O erro de CARREGAR uma área usa o LoadError (o GnEmptyState em vermelho, com "Tentar de novo" e "Ver detalhes",
// ou uma nota quando já há dados na tela); o erro de uma AÇÃO usa o GnAlert (a nota na linha, com X). O teste lê os componentes e as telas do app.
const src = join(__dirname, '..', 'src');
const alert = readFileSync(join(src, 'components', 'GnAlert.vue'), 'utf8').replace(/\r\n/g, '\n');
const renderer = join(__dirname, '..', '..', 'studio', 'src', 'entrypoints', 'renderer');
const loadError = readFileSync(join(renderer, 'components', 'LoadError.vue'), 'utf8').replace(/\r\n/g, '\n');
function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : e.name.endsWith('.vue') ? [join(dir, e.name)] : []));
}
const screens = walk(renderer).map((f) => ({ f: f.slice(renderer.length + 1).replace(/\\/g, '/'), text: readFileSync(f, 'utf8').replace(/\r\n/g, '\n') }));

describe('GnAlert', () => {
  it('erro é alerta; aviso e informação, status', () => {
    expect(alert).toContain(`:role="props.tone === 'danger' ? 'alert' : 'status'"`);
  });
  it('o ícone do tom fica escondido do leitor de tela e o X só aparece com nome acessível', () => {
    expect(alert).toMatch(/class="gn-alert__icon" aria-hidden="true"/);
    expect(alert).toMatch(/<GnIconButton v-if="props\.dismissLabel"[^>]*:label="props\.dismissLabel"/);
  });
});

describe('LoadError', () => {
  it('é o estado vazio em vermelho, com "Tentar de novo" e "Ver detalhes" ligado ao detalhe (aria-expanded/aria-controls)', () => {
    expect(loadError).toMatch(/<GnEmptyState v-else[^>]*tone="danger"/);
    expect(loadError).toContain(`t('err.retry')`);
    expect(loadError).toMatch(/:aria-expanded="open" :aria-controls="id"/);
    expect(loadError).toMatch(/<pre v-show="open" :id="id"/);
  });
  it('com dados na tela (stale) vira uma nota, sem apagar a lista', () => {
    expect(loadError).toMatch(/<GnAlert v-if="props\.stale"/);
  });
});

describe('as telas', () => {
  // as áreas que carregam uma lista ou um estado e mostram o erro de carregar do jeito novo
  const LOADERS = [
    'components/tools/OperationsPanel.vue', 'components/tools/StashPanel.vue', 'components/tools/TagsPanel.vue', 'components/tools/SubmodulesPanel.vue',
    'components/tools/WorktreesPanel.vue', 'components/tools/RererePanel.vue', 'components/tools/LfsPanel.vue', 'components/tools/VersionPanel.vue',
    'components/tools/HostingPanel.vue', 'components/tools/HealthPanel.vue', 'components/tools/FilePanel.vue', 'components/settings/SettingsAccounts.vue',
    'views/GraphView.vue', 'views/MergeView.vue',
  ];
  it.each(LOADERS)('%s usa o LoadError com "Tentar de novo"', (f) => {
    const s = screens.find((x) => x.f === f)!.text;
    expect(s).toMatch(/<LoadError v-if="loadError"[^\n]*@retry="/);
  });
  it('nenhuma tela mostra o erro como parágrafo solto `{{ error }}` (é GnAlert ou LoadError)', () => {
    // a barra do índice de busca é uma linha de status, sem espaço para uma nota: o erro fica como texto na própria linha
    const INLINE = new Set(['components/SearchIndexBar.vue']);
    const loose = screens.filter((s) => !INLINE.has(s.f)).filter((s) => /<(p|span|div) v-if="(error|loadError|searchError)"[^>]*>\{\{ (error|loadError|searchError) \}\}<\/\1>/.test(s.text)).map((s) => s.f);
    expect(loose).toEqual([]);
  });
});
