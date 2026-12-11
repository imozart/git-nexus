import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ICONS } from '../src/components/icons';

// Regras do ui-kit que o compilador não vê: tudo o que o app usa sai do index, ícone é dado (não HTML), botão só de ícone tem rótulo.
const src = join(__dirname, '..', 'src');
const read = (rel: string) => readFileSync(join(src, rel), 'utf8').replace(/\r\n/g, '\n');
const index = read('index.ts');
const components = readdirSync(join(src, 'components')).filter((f) => f.endsWith('.vue'));

describe('ui-kit: componentes exportados', () => {
  it('todo componente .vue da pasta sai pelo index (o app importa só de @git-nexus/ui-kit)', () => {
    expect(components.length).toBeGreaterThanOrEqual(7);
    for (const c of components) expect(index, c).toContain(`./components/${c}`);
  });

  it('todo componente começa com Gn (o prefixo é o que separa o kit dos componentes do app)', () => {
    for (const c of components) expect(c, c).toMatch(/^Gn[A-Z]/);
  });
});

describe('GnIcon', () => {
  it('cada ícone é uma lista não vazia de caminhos SVG (só comandos de path, sem HTML)', () => {
    const names = Object.keys(ICONS);
    expect(names.length).toBeGreaterThanOrEqual(15);
    for (const [name, paths] of Object.entries(ICONS)) {
      expect(paths.length, name).toBeGreaterThan(0);
      for (const d of paths) expect(d, name).toMatch(/^[MmLlHhVvCcSsQqTtAaZz0-9 ,.\-]+$/);
    }
  });

  it('o componente não usa v-html (o ícone é desenhado a partir dos dados)', () => {
    expect(read('components/GnIcon.vue')).not.toContain('v-html');
  });
});

describe('GnIconButton', () => {
  const comp = read('components/GnIconButton.vue');
  it('o rótulo é obrigatório (sem texto visível, o aria-label é o nome do botão) e vira o tooltip por padrão', () => {
    expect(comp).toMatch(/\blabel: string;/); // sem "?": obrigatório
    expect(comp).toContain(':aria-label="label"');
    // a dica é o GnTooltip, filho do botão (não envolvendo-o: o GnButtonGroup depende de :first-child/:last-child); sem `title` nativo
    expect(comp).toContain('<GnTooltip :text="title ?? label"');
    expect(comp).not.toMatch(/:title=/);
  });
  it('é leve por padrão e reaproveita o GnButton (não repete as cores)', () => {
    expect(comp).toContain("variant: 'ghost'");
    expect(comp).toContain("import GnButton");
  });
});

describe('GnTooltip', () => {
  const comp = read('components/GnTooltip.vue');
  const css = comp.slice(comp.indexOf('<style'));
  const markup = comp.slice(comp.indexOf('<template>'), comp.indexOf('</template>'));
  it('o texto é obrigatório (sem "?") e a dica tem role="tooltip", projetada no <body> (Teleport)', () => {
    expect(comp).toMatch(/\btext: string;/);
    expect(markup).toContain('role="tooltip"');
    expect(markup).toContain('<Teleport to="body">');
  });
  it('sem v-html, e sem importar i18n, stores nem api (o texto entra por prop)', () => {
    expect(comp).not.toContain('v-html');
    expect(comp).not.toMatch(/from '(\.\.\/)+(i18n|api|stores)|from '\.\/(i18n|api)|useI18n|pinia/);
  });
  it('só tokens: sem cor literal; sombra, raio, camada e entrada pelos tokens do marco', () => {
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(/);
    for (const t of ['--gn-shadow-sm', '--gn-radius-sm', '--gn-z-tooltip', '--gn-enter']) expect(css, t).toContain(t);
    expect(css).toContain('pointer-events: none');
  });
  it('a cor do texto e o fundo são o par --gn-text sobre --gn-surface-2, que button-tones.test.ts já exige com contraste AA (4,5:1) nos dois temas', () => {
    expect(css).toContain('color: var(--gn-text);');
    expect(css).toContain('background: var(--gn-surface-2);');
  });
  it('props: text, placement (padrão "top"), delay (padrão 500) e disabled; sem slot e sem eventos', () => {
    expect(comp).toMatch(/placement\?: TipSide/);
    expect(comp).toContain("placement: 'top'");
    expect(comp).toContain('delay: TIP_DELAY_MS');
    expect(comp).toContain('disabled: false');
    expect(markup).not.toContain('<slot');
    expect(comp).not.toContain('defineEmits');
  });
  it('o Esc fecha sem stopPropagation (a tecla continua valendo para o app); rolagem e roda também fecham', () => {
    expect(comp).toContain("e.key === 'Escape'");
    expect(comp).not.toMatch(/\.stopPropagation\(/);
    expect(comp).toContain("window.addEventListener('scroll', close, true)");
    expect(comp).toContain("window.addEventListener('wheel', close, true)");
  });
  it('só abre o foco por teclado (:focus-visible), fecha no mousedown e mantém data-tooltip no pai', () => {
    expect(comp).toContain(":focus-visible");
    expect(comp).toContain("addEventListener('mousedown', close)");
    expect(comp).toContain("setAttribute('data-tooltip'");
    expect(comp).toContain("removeAttribute('data-tooltip')");
  });
  it('aria-describedby só quando o texto difere do aria-label, e a limpeza restaura o que o pai já tinha', () => {
    expect(comp).toContain("getAttribute('aria-label')");
    expect(comp).toContain("setAttribute('aria-describedby', id)");
    expect(comp).toContain('restoreDescribedBy');
  });
});

describe('GnSegmented', () => {
  const comp = read('components/GnSegmented.vue');
  it('é um grupo de rádio acessível: papéis, aria-checked e só a opção ativa entra na ordem do Tab', () => {
    expect(comp).toContain('role="radiogroup"');
    expect(comp).toContain('role="radio"');
    expect(comp).toContain(':aria-checked="o.value === modelValue"');
    expect(comp).toContain(':tabindex="o.value === modelValue ? 0 : -1"');
  });
  it('opção só com ícone (#412): o rótulo vira o nome acessível e a dica, sem texto visível', () => {
    expect(comp).toContain('icon?: GnIconName;');
    expect(comp).toContain(':aria-label="o.icon ? o.label : undefined"');
    expect(comp).toContain('<GnIcon v-if="o.icon" :name="o.icon" />');
    expect(comp).toContain('<template v-else>{{ o.label }}</template>');
    expect(comp).toContain(":text=\"o.title ?? (o.icon ? o.label : (title ?? ''))\"");
  });
  it('a opção escolhida fica em relevo (camada elevada e sombra), nunca no azul sólido do botão principal', () => {
    const on = /&--on \{([^}]*)\}/.exec(comp)![1]!;
    expect(on).toContain('background: var(--gn-surface-2);');
    expect(on).toContain('box-shadow:');
    expect(comp).toContain('background: var(--gn-chrome);');
    expect(comp).not.toContain('--gn-accent-solid');
  });
});

describe('GnTabs: teclado', () => {
  const tabs = read('components/GnTabs.vue');
  it('só a aba ativa entra na ordem do Tab e as setas, Home, End, Enter e espaço trocam de aba', () => {
    expect(tabs).toContain(':tabindex="t.id === modelValue || (i === 0 && !tabs.some((x) => x.id === modelValue)) ? 0 : -1"'); // sem aba ativa (tela inicial na frente), a primeira entra no Tab
    for (const k of ['ArrowRight', 'ArrowLeft', 'Home', 'End', 'Enter']) expect(tabs, k).toContain(k);
    expect(tabs).toContain('focus-visible');
  });
});

// --- #406: quatro tipos e cinco estados, selos, chips, campos e abas ------------------------------------------------------------------
const cssOf = (rel: string) => { const c = read(rel); return c.slice(c.indexOf('<style')); };

describe('GnButton: quatro tipos e cinco estados', () => {
  const comp = read('components/GnButton.vue');
  const css = cssOf('components/GnButton.vue');
  it('o tipo sai como dado (data-kind): principal, secundário, discreto e perigo', () => {
    expect(comp).toContain(':data-kind="kind"');
    for (const k of ["'primary'", "'subtle'", "'danger'", "'secondary'"]) expect(comp, k).toContain(k);
  });
  it('o mouse em cima nunca troca a borda: nenhuma regra de hover mexe na borda, fora do principal (que é sólido, borda = fundo)', () => {
    // as regras do principal (sólido) ficam no fim do CSS, depois do comentário "// Principal:"
    const notSolid = css.slice(0, css.indexOf('// Principal:'));
    const hovers = [...notSolid.matchAll(/:hover[^{]*\{([^}]*)\}/g)].map((m) => m[1]!);
    expect(hovers.length).toBeGreaterThanOrEqual(3);
    for (const body of hovers) expect(body).not.toContain('border-color');
    expect(css).not.toMatch(/:hover[^{]*\{[^}]*border-color: var\(--gn-accent\)/);
  });
  it('cinco estados no CSS: repouso, :hover, :active, :focus-visible (anel de 2 px no azul) e :disabled', () => {
    expect(css).toContain('&:hover:not(:disabled) { background: var(--gn-hover); }');
    expect(css).toContain('&:active:not(:disabled) { background: var(--gn-press); }');
    expect(css).toContain('&:focus-visible { outline: 2px solid var(--gn-accent); outline-offset: 2px; }');
    expect(css).toContain('&:disabled { opacity: 0.45; cursor: not-allowed; }');
  });
  it('tamanhos 24, 28 (padrão) e 32 px pelos tokens de linha', () => {
    expect(comp).toContain("size: 'md'");
    expect(css).toContain('&--sm { min-height: 24px;');
    expect(css).toContain('&--md { min-height: var(--gn-row);');
    expect(css).toContain('&--lg { min-height: var(--gn-row-lg);');
  });
  it('discreto não tem borda em repouso', () => {
    expect(css).toContain('&--ghost { border-color: transparent; }');
  });
});

describe('GnIconButton e GnSplitButton', () => {
  it('o botão só de ícone é quadrado em cada tamanho', () => {
    const css = cssOf('components/GnIconButton.vue');
    expect(css).toContain('padding: 0');
    expect(css).toContain('.gn-icon-btn.gn-btn--md { min-width: var(--gn-row); }');
    expect(css).toContain('.gn-icon-btn.gn-btn--lg { min-width: var(--gn-row-lg); }');
  });
  it('o dividido tem nome na seta (obrigatório), aria-haspopup e aria-expanded, e reaproveita o GnButton', () => {
    const comp = read('components/GnSplitButton.vue');
    expect(comp).toMatch(/\bmenuLabel: string;/);
    expect(comp).toContain(':aria-label="menuLabel"');
    expect(comp).toContain(':aria-haspopup="popup"');
    expect(comp).toContain(':aria-expanded="expanded"');
    expect(comp).toContain('import GnButton');
    expect(comp).toContain('<GnButtonGroup');
  });
});

describe('GnBadge e GnStatusLetter: fundo tingido, sem borda', () => {
  for (const rel of ['components/GnBadge.vue', 'components/GnStatusLetter.vue']) {
    const css = cssOf(rel);
    it(`${rel}: sem borda, fundo do tom a 16% e texto no tom de texto (--gn-t-*)`, () => {
      expect(css).not.toMatch(/\bborder:/);
      expect(css).toContain('background: color-mix(in srgb, var(--bt) 16%, transparent);');
      for (const tk of ['--gn-t-accent', '--gn-t-green', '--gn-t-amber', '--gn-t-red', '--gn-t-purple']) expect(css, tk).toContain(tk);
    });
  }
  it('GnBadge tem ícone opcional e os tons merge e teal', () => {
    const comp = read('components/GnBadge.vue');
    expect(comp).toMatch(/icon\?: GnIconName/);
    expect(comp).toContain("'merge' | 'teal'");
  });
  it('GnStatusLetter: M azul, A e + verdes, D vermelho, R e C roxos, ! âmbar; o ? do Git vira + e o U vira !', () => {
    const comp = read('components/GnStatusLetter.vue');
    expect(comp).toContain("M: 'accent', A: 'success', '+': 'success', D: 'danger', R: 'merge', C: 'merge', T: 'warn', '!': 'warn'");
    expect(comp).toContain("props.letter === '?' ? '+' : props.letter === 'U' ? '!'");
  });
});

describe('GnChip: filtro, não botão de ação', () => {
  const comp = read('components/GnChip.vue');
  const css = cssOf('components/GnChip.vue');
  it('liga/desliga é um <button> com aria-pressed; ligado é azul tingido, nunca o sólido', () => {
    expect(comp).toContain(':aria-pressed="modelValue"');
    expect(css).toContain("&[aria-pressed='true']");
    expect(css).not.toContain('--gn-accent-solid');
  });
  it('a contagem fica dentro do chip e entra no nome com um espaço', () => {
    expect(comp).toContain("{{ ' ' }}<span class=\"gn-chip__count\">{{ count }}</span>");
  });
  it('filtro aplicado: o × é um GnIconButton com nome (nada de botão dentro de botão)', () => {
    expect(comp).toContain('<span v-if="removeLabel" class="gn-chip gn-chip--tag">');
    expect(comp).toContain(':label="removeLabel"');
  });
});

describe('GnField, GnSwitch e campos', () => {
  it('GnField liga rótulo, aria-invalid e aria-describedby ao controle, e o erro é anunciado', () => {
    const comp = read('components/GnField.vue');
    expect(comp).toContain(':for="inputId"');
    expect(comp).toContain("'aria-invalid': props.error ? ('true' as const) : undefined");
    expect(comp).toContain("'aria-describedby': message.value ? msgId.value : undefined");
    expect(comp).toContain(':role="error ? \'alert\' : undefined"');
  });
  it('GnSwitch é uma caixa nativa com role="switch" (teclado e leitor de tela do navegador) e anel de foco', () => {
    const comp = read('components/GnSwitch.vue');
    expect(comp).toContain('type="checkbox"');
    expect(comp).toContain('role="switch"');
    expect(comp).toContain('&__input:focus-visible + &__track { outline: 2px solid var(--gn-accent)');
  });
  it('todo campo de texto: borda clara em repouso, azul no foco e vermelha com aria-invalid; caixa de marcar no azul do kit', () => {
    const tokens = read('styles/tokens.scss');
    expect(tokens).toContain("&:focus { outline: none; border-color: var(--gn-accent); }");
    expect(tokens).toContain("&[aria-invalid='true'] { border-color: var(--gn-danger); }");
    expect(tokens).toContain("input[type='checkbox'], input[type='radio'] { accent-color: var(--gn-accent-solid);");
  });
});

describe('GnTabs: sublinhado de 2 px', () => {
  it('a aba escolhida tem sublinhado azul e nenhuma caixa (o fundo é o da barra, sem borda lateral)', () => {
    const css = cssOf('components/GnTabs.vue');
    expect(css).toContain('border-bottom: 2px solid transparent;');
    expect(css).toContain('border-bottom-color: var(--gn-accent);');
    const active = /&--active \{([^}]*)\}/.exec(css)![1]!;
    // o fundo é o da própria barra (opaco por causa do material da janela, mas sem caixa visível)
    expect(active).toContain('background: var(--gn-bg);');
    expect(css).toContain('background: var(--gn-bg);\n  border-bottom: 1px solid var(--gn-border);');
    expect(active).not.toContain('box-shadow');
  });
});
