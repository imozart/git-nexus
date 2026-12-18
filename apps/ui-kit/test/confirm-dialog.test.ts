import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// A confirmação de ação que apaga (#421, parte 4): o ícone de perigo num quadrado, a explicação, a opção extra quando cabe e o botão
// vermelho. O teste lê o ConfirmDialog e as telas do app que o usam.
const renderer = join(__dirname, '..', '..', 'studio', 'src', 'entrypoints', 'renderer');
const dialog = readFileSync(join(renderer, 'components', 'ConfirmDialog.vue'), 'utf8').replace(/\r\n/g, '\n');
function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : e.name.endsWith('.vue') ? [join(dir, e.name)] : []));
}
const screens = walk(renderer).map((f) => ({ f: f.slice(renderer.length + 1).replace(/\\/g, '/'), text: readFileSync(f, 'utf8').replace(/\r\n/g, '\n') }));
/** Cada `<ConfirmDialog ...>` de uma tela, só a abertura (com as props). */
const uses = (text: string): string[] => [...text.matchAll(/<ConfirmDialog\b[\s\S]*?\n?\s*\/?>/g)].map((m) => m[0]);

describe('ConfirmDialog', () => {
  it('é um alertdialog com título e explicação ligados (aria-labelledby e aria-describedby), e o foco começa em Cancelar', () => {
    expect(dialog).toMatch(/<GnDialog role="alertdialog"[^>]*:labelledby="titleId" :describedby="textId" initial-focus="\[data-cancel\]"/);
    expect(dialog).toMatch(/<div :id="textId" class="dlg__text">\s*<p v-for="l in lines"/);
  });
  it('com `danger`: o quadrado com o ícone (alerta, ou o que a tela passar) e o botão vermelho sólido', () => {
    expect(dialog).toContain(`props.icon ?? (props.danger ? 'alert' : null)`);
    expect(dialog).toMatch(/<span v-if="mark" class="dlg__mark" aria-hidden="true"/);
    expect(dialog).toMatch(/<GnButton v-if="danger" variant="primary" tone="danger" data-testid="confirm-go"/);
  });
  it('a opção extra é uma caixa de marcar com rótulo, ligada por v-model:option, e só aparece quando a tela dá o texto', () => {
    expect(dialog).toContain(`defineModel<boolean>('option', { default: false })`);
    expect(dialog).toMatch(/<label v-if="optionLabel" class="dlg__opt"><input v-model="option" type="checkbox"/);
  });
  it('Cancelar vem antes de confirmar (o botão de confirmar é o último)', () => {
    const btns = dialog.slice(dialog.indexOf('class="dlg__btns"'));
    expect(btns.indexOf('data-cancel')).toBeLessThan(btns.indexOf('data-testid="confirm-go"'));
  });
});

describe('as telas', () => {
  // o que apaga leva a lixeira; o que força, aborta ou reescreve fica com o alerta
  const trash: Record<string, number> = {
    'views/ConnectionInterface.vue': 1,
    'views/RepoView.vue': 1,
    'components/settings/SettingsSearch.vue': 1,
    'components/tools/WorktreesPanel.vue': 1,
    'components/tools/RererePanel.vue': 2,
  };
  it.each(Object.entries(trash))('%s: a confirmação de apagar mostra a lixeira', (f, n) => {
    const s = screens.find((x) => x.f === f)!;
    expect(uses(s.text).filter((u) => /\bdanger\b/.test(u) && /icon="trash"/.test(u))).toHaveLength(n);
  });
  it('Branch, Stash e Tags: a lixeira vem do que está sendo confirmado (apagar), não de toda confirmação', () => {
    const text = (f: string) => screens.find((x) => x.f === f)!.text;
    expect(text('components/BranchPicker.vue')).toMatch(/label: t\('bp\.delete'\), danger: true, icon: 'trash' as const/);
    expect(text('components/tools/StashPanel.vue')).toMatch(/label: t\('stash\.drop'\),\s*danger: true,\s*icon: 'trash',/);
    expect(text('components/tools/TagsPanel.vue')).toContain(`:icon="confirm.kind === 'go' ? undefined : 'trash'"`);
  });
  it('a opção extra: "Apagar também no remoto" na tag local que está no remoto; "Não perguntar de novo" só onde Configurações deixa desligar', () => {
    expect(screens.find((x) => x.f === 'components/tools/TagsPanel.vue')!.text).toContain(`confirm.kind === 'delete-local' && onRemote(confirm.tag.name) ? t('tags.alsoRemote') : undefined`);
    const dontAsk = screens.filter((x) => x.text.includes(`:option-label="t('confirm.dontAsk')"`)).map((x) => x.f).sort();
    expect(dontAsk).toEqual(['views/GraphView.vue', 'views/RepoView.vue']);
    for (const f of dontAsk) expect(screens.find((x) => x.f === f)!.text).toMatch(/setAsksBefore\('(discard|commitOps)', false\)/);
  });
  it('as confirmações passam pelo ConfirmDialog; só montam a sua o que não é "confirmar ou cancelar"', () => {
    // GitGate: a tela que bloqueia o app sem o Git (não tem Cancelar). SearchWindow: "salvar, descartar ou ficar" (três respostas) e
    // a substituição em vários arquivos, que mostra a prévia do que muda.
    const allowed = ['components/GitGate.vue', 'components/SearchWindow.vue'];
    const own = screens.filter((x) => x.f !== 'components/ConfirmDialog.vue' && /<GnDialog[^>]*role="alertdialog"/.test(x.text)).map((x) => x.f);
    expect(own.sort()).toEqual(allowed);
  });
});
