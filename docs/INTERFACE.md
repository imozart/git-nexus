# Componentes e regras da interface

Tudo o que é botão, seletor, ícone, etiqueta e aba vem do **ui-kit** (`apps/ui-kit`, pacote `@git-nexus/ui-kit`), com o prefixo `Gn`. As telas montam; não refazem. Quem precisa de algo que o kit não tem **cria o componente no kit** em vez de estilizar na tela.

## Catálogo

| Componente | Para quê | Detalhes |
|---|---|---|
| `GnButton` | Botão com texto | quatro tipos pelo `variant` (`primary` principal, sem `variant` secundário, `ghost` discreto, `danger` perigo), `tone` (cor: `neutral`, `accent`, `success`, `warn`, `danger`), `size` `sm` 24 / `md` 28 (padrão) / `lg` 32 px; o tipo sai em `data-kind` |
| `GnIconButton` | Botão só de ícone | `icon` e `label` **obrigatório** (vira `aria-label` e a dica do `GnTooltip`); leve por padrão; quadrado em cada tamanho |
| `GnSplitButton` | Ação com variações (▾) | a ação à esquerda e a seta colada; `menuLabel` **obrigatório** (nome da seta), `popup` (`menu` ou `dialog`), `expanded`; emite `click` e `menu` (com o elemento para ancorar o menu do app) |
| `GnButtonGroup` | Par ou conjunto de botões colados | anterior/próximo; serve para `GnButton` e `GnIconButton` |
| `GnSegmented` | Escolher **uma** opção entre poucas | `v-model`, `options`, teclado e `aria` prontos; a escolhida fica em relevo sobre o trilho |
| `GnChip` | Filtro e opção de liga/desliga | `v-model` (`aria-pressed`), `count` dentro do chip, `icon`, `tip`; com `remove-label` vira o "filtro aplicado" com × (`@remove`) |
| `GnField` | Campo com rótulo e motivo do erro | `label`, `error`, `hint`; o slot recebe `attrs` (`id`, `aria-invalid`, `aria-describedby`) para o `<input>` |
| `GnSwitch` | Interruptor de preferência | `v-model`; caixa nativa com `role="switch"` |
| `GnDialog` | Diálogo modal | overlay, caixa com elevação, foco preso, Esc, clique no fundo, foco devolvido e fundo inerte; `width`, `maxHeight`, `role`, `labelledby`/`label`, `describedby`, `dismissable`, `initialFocus`; emite `close` (`'escape'` ou `'backdrop'`) o Esc fecha antes uma lista aberta de dentro (combobox) e o pai segue dono do estado (`v-if`); `isDialogOpen()` diz se há algum aberto |
| `GnTooltip` | Dica de um elemento ao passar o mouse ou focar | `text` (obrigatório), `placement` (`top`/`bottom`), `delay` (500 ms), `disabled`; fica como **filho** do elemento descrito (não o envolve: o `GnButtonGroup` depende de `:first-child`/`:last-child`); o pai ganha `data-tooltip` e não deve ter `title` nativo |
| `GnSearchField` | Campo de pesquisa de texto | **um** campo com `✕ Aa ab .*` **dentro** dele (ver "Campo de pesquisa" abaixo); `v-model` do texto e de `case-sensitive`, `whole-word` e `regex`; `label` **obrigatório**, `labels`, `error`, `history`, `variant="replace"` |
| `GnIcon` | Ícone decorativo | `name` (ver `components/icons.ts`, gerado da Tabler); traço 1,75; 16 px (`--gn-icon`) ou `size`; herda a cor do texto; `aria-hidden` e `data-icon` com o nome; sem `v-html` |
| `GnBadge` | Selo de estado | fundo tingido, sem borda; `tone` com o vocabulário do botão e mais `merge` e `teal`; `icon` opcional |
| `GnStatusLetter` | Letra de estado de arquivo | `letter` (M, A, D, R, C, T, `?` vira +, `U` vira !) num quadrado tingido de 16 px |
| `GnTabs` | Abas | sublinhado azul de 2 px na escolhida, sem caixa; teclado pronto (setas, Home, End, Enter e espaço; só a aba ativa entra no Tab, ou a primeira quando nenhuma está ativa) |

Os ícones vêm de um conjunto só, a [Tabler Icons](https://tabler.io/icons) (MIT), detalhado em "Ícones (#407)" abaixo.

## Guia do kit: o que usar em cada caso (#424)

Este guia responde **qual peça usar**. A aparência e as propriedades de cada uma estão nas seções abaixo. Antes de criar algo novo numa tela, procure a situação aqui. Se nenhuma servir, o caminho é "Como criar um componente do kit", não um estilo próprio na tela.

![As peças do kit no app, tema escuro](media/interface/kit-escuro.gif)

### Botões

| Situação | Use | Exemplo |
|---|---|---|
| A ação que a pessoa veio fazer nesta área (só uma por área) | `GnButton variant="primary"` | Adicionar repositório…, Commit, Criar tag |
| Outra ação da mesma área | `GnButton` sem `variant` | Cancelar, Fechar, Recarregar |
| Ação repetida em cada linha de uma lista ou numa barra de apoio | `GnButton variant="ghost"`, com `tone` para um leve colorido | Abrir, Fetch, Pull de cada repositório |
| Ação que apaga ou não tem volta | `tone="danger"` na tela; na confirmação, o `ConfirmDialog` com `danger` (botão vermelho sólido) | Excluir branch, Abortar rebase |
| Ação que reescreve o histórico ou pede atenção | `tone="warn"` | Executar rebase…, Pular commit |
| Só ícone, sem texto | `GnIconButton` com `label` (vira o nome e a dica) | fechar, reordenar, remover da lista |
| Ação com variações | `GnSplitButton` (a ação e a seta ▾ coladas) | sincronizar (Pull, Pull com rebase…) |
| Par anterior/próximo | `GnButtonGroup` com dois `GnIconButton` | arquivo anterior/próximo |

Não fazer:

- dois botões sólidos na mesma área;
- botão sólido em linha de lista, porque 20 linhas dariam 20 botões azuis;
- colorir uma ação de rotina: Recarregar, Abrir, Cancelar e Fechar são sempre neutros;
- usar botão para escolher uma visão ou ligar um filtro. Para isso há o segmentado e o chip, descritos abaixo.

### Escolher, filtrar e ligar

| Situação | Use |
|---|---|
| Uma visão entre poucas (2 a 5), sempre uma escolhida | `GnSegmented` |
| Filtro que liga e desliga, com contagem | `GnChip` (`v-model`, `count`) |
| Filtro aplicado que a pessoa pode tirar | `GnChip` com `remove-label` (o ×) |
| Preferência que fica valendo (Configurações, Avisos) | `GnSwitch` |
| Marcar itens de uma lista para uma ação em lote | caixa de marcar nativa |
| Uma opção entre muitas, ou uma lista que pode crescer | `ComboBox` (nunca o `<select>` nativo) |
| Áreas da mesma tela | `GnTabs` |

### Selos (`GnBadge`)

O selo **informa** um estado e não é clicável. Se for clicável, é chip ou botão. O tom diz o que o estado significa, e o texto diz o resto: a cor nunca é a única pista.

| Tom | Quando | Exemplos no app |
|---|---|---|
| `neutral` | fato ou contagem, sem julgamento | número de itens, WSL, "+2 junto(s)" no rebase |
| `accent` | o escolhido ou em uso agora | Em uso (time) |
| `success` | está certo ou terminou bem | conectada, nesta máquina, em dia, clonado, Limpo |
| `warn` | pede atenção, mas nada quebrou | alterações, sem conta, Bloqueado, enviado (fixup) |
| `danger` | erro ou risco de perder trabalho | "3 commits só existem aqui" (Limpar branches) |
| `merge` | commit de merge e o lado que chega no resolvedor | merge, Que chega |

Exceção: nas referências do Histórico, o tom diz **que tipo** de referência é, não um estado. Branch local é `accent`, remota é `teal` e tag é `warn`.

A letra de estado de arquivo (M, A, D, R…) é o `GnStatusLetter`, não um selo.

### Estados de uma área

| Situação | Use | O que mostrar |
|---|---|---|
| Carregando uma lista | `GnSkeleton` no formato das linhas | o texto "Carregando…" só para o leitor de tela (`gn-sr`) |
| A lista está vazia | `GnEmptyState` (`neutral`) | o que é a área e o botão que cria o primeiro item |
| Vazia por causa de filtro ou busca | `GnEmptyState` (`neutral`) | "Limpar o filtro" ou "Limpar a busca" |
| Falta algo para a área funcionar (conta, Git, opção desligada) | `GnEmptyState` com `warn` | o botão que resolve (Conectar conta, Ligar) |
| Não deu para carregar | `LoadError` (`GnEmptyState` com `danger`) | o que continua funcionando, "Tentar de novo" e "Ver detalhes" |
| Uma ação falhou, e o conteúdo continua na tela | `GnAlert` com `danger` perto de onde se pediu | a mensagem e o X para fechar |
| Aviso fixo que vale para a área | `GnAlert` com `warn` ou `info` | uma frase, e a ação se houver |
| Resultado de uma ação que passa | `GnToast` (pela fila `toast()`) | uma frase e, quando dá, Desfazer |
| Resultado que faz parte da tela | texto no próprio painel | "Tag criada", até a próxima ação |
| Confirmar algo que apaga | `ConfirmDialog` com `danger` | o que acontece, com o foco começando em Cancelar |
| Controle que não vale agora | `disabled` | fica esmaecido; a regra de contraste não vale para ele |

### O que todo caso respeita

- **Contraste:** texto com pelo menos 4,5:1 sobre o fundo de verdade, nos dois temas (3:1 só para texto grande, de 24 px, ou de 18,66 px em negrito). O controle desligado fica de fora, como manda a WCAG.
- **Teclado:** tudo o que se clica também se alcança com o Tab. Cada parada tem nome para o leitor de tela e mostra o foco: o anel azul (`--gn-ring`), o contorno, ou o realce da caixa de fora no campo de pesquisa.
- **Teste:** `acessibilidade-telas.mjs` percorre Início, Alterações, Histórico, Ferramentas, PRs, Pesquisa, Avisos, Times e Configurações nos dois temas. Em cada tela ele mede o contraste de todo texto visível e anda 30 paradas de Tab, conferindo que o foco não prende, que cada parada está visível, tem nome e mostra o foco. No fim, ele planta um texto apagado e um botão sem foco visível e confere que os dois são pegos. Ele achou e corrigiu três casos no tema claro: a contagem do item escolhido na lateral do Início e na da Caixa de PRs, e o "em segundo plano" do Log do Git.

![Contraste e foco, antes e depois, tema claro](media/interface/acessibilidade-claro.gif)

Tema escuro: [antes e depois](media/interface/acessibilidade-escuro.gif).

## Ícones (#407)

- **Origem:** `scripts/sync-icons.mjs` copia da versão **fixa** do pacote `@tabler/icons` (só de desenvolvimento, no `package.json` da raiz) os desenhos que o app usa para `apps/ui-kit/src/components/icons.ts`. O arquivo é gerado: não se edita à mão. O CI roda `pnpm check:icons` e reprova se ele não for o que o script gera. A licença está no `THIRD_PARTY_NOTICES.md`, que vai junto com o app.
- **Acrescentar um ícone:** uma linha em `scripts/lib/icons.mjs` (nome do app → nome na Tabler) e `pnpm icons`. O app mantém os próprios nomes (`git-branch`, `history`, `up`…), então trocar o desenho não mexe nas telas. Um teste reprova nome usado sem desenho e desenho gerado que ninguém usa.
- **Traço e tamanho:** traço 1,75. **16 px** em barras, botões e listas (`--gn-icon`, o padrão); **20 px** em cartões e estados vazios (`--gn-icon-lg`, ou `size="20"`); 12 px dentro dos selos. Quem contém o ícone pode mudar o tamanho com a variável `--gn-icon-size`.
- **Única mudança nos desenhos:** os pontos da Tabler (um traço de comprimento quase zero, como o do sinal de alerta) viram um círculo pequeno no mesmo lugar, para não sumirem nos ícones de 12 e 16 px (#384).
- **Nenhum símbolo de texto faz papel de ícone:** ●, ⚠, ✔, ✖, ⎇, ⇅, ⋯, ▲, ▸ e afins viraram `GnIcon`. O significado fica no texto ao lado, no tooltip ou no `aria-label`, nunca só no desenho. Continuam como texto: seta no meio de frase ("A → B", "Enviar origin ↑1"), nome de tecla (↑ ↓, Alt+←) e os caracteres que mostram espaço e quebra de linha (·, →, ↵). `ui-conventions.test.ts` reprova símbolo de ícone em tela e em texto traduzido.
- **Onde mudou:** histórico de operações (cada tipo com o seu ícone: commit, merge, reset, checkout, rebase, cherry-pick, revert, stash apagado, limpeza de branches), indicador de sincronização (setas, alerta e nuvem cortada no lugar de ↓ ↑ ! ∅), selos da tela inicial (branch, alterações, conflitos), resumo da comparação, mensagens de sucesso e de aviso das ferramentas, menu de colunas do grafo (item de marcar com `menuitemcheckbox`), achados de segredos no commit e ordem da tabela.

![Ícones da Tabler no app, tema escuro](media/interface/icones-escuro.gif)

![Ícones da Tabler no app, tema claro](media/interface/icones-claro.gif)

## Moldura do app (#408)

- **Onde está:** `CoreInterface.vue` monta a faixa de cima (logo, `TeamPicker`, abas, tema, idioma e "Ir para…"), o corpo (`AppNav` + telas) e a `StatusBar`. `FrameMenus` desenha os menus de Avisos, Times e Ajuda (o `ContextMenu` de sempre). O estado é da `stores/frame.ts`; a parte pura (áreas da barra, iniciais, frases de sincronia) fica em `app-frame-core.ts`, com teste.
- **Barra da esquerda:** 56 px, fundo `--gn-chrome`. Botões de 36 px com ícone de 18 px. A área atual tem `aria-current="page"` e fundo azul claro. Cada item tem nome, dica com o atalho e um comando na paleta (`go.home`, `go.prs`, `go.search`, `go.alerts`, `go.teams`, Ctrl+1…5, na ordem da barra). Avisos e Times têm `aria-haspopup="menu"`: o foco entra no menu e volta ao botão ao fechar.
- **Área nova na barra:** uma linha em `NAV_ITEMS` (ícone, texto, comando e atalho), o comando em `App.vue` e o destino em `frame.go`.
- **Abas:** só de repositório. A tela inicial é a área **Repositórios**. Sem aba ativa (tela inicial na frente), a primeira aba entra no Tab, para a faixa nunca sair do teclado.
- **Barra de status:** `role="contentinfo"`. Texto sempre ao lado do ícone, nunca só a cor. Lê `getRepoSummary` e `getRepoPolicy` da aba ativa, de novo quando a tela do repositório publica uma versão nova (juntando as leituras seguidas) e quando a janela volta ao foco. Na tela inicial, usa os resumos que a lista já tem. O que vem no slot (a codificação do arquivo aberto) fica à direita.
- **Log do Git pela barra de status:** `ws.toggleLog(repo)` pede, e a `RepoView` daquele repositório alterna o painel (o mesmo de Ctrl+Shift+L).
- **Barra de título integrada:** o seletor de time e os demais botões da faixa ficam fora da região de arrasto. No macOS (`inset`), o logo sai e o semáforo ocupa o canto.
- **Espaço:** a barra da esquerda tira 56 px da largura. Para nada encolher a 1280 px, o limite compacto da barra do Histórico baixou para 1180 px, e os painéis de Alterações na faixa estreita ficaram em 165 e 225 px (ver "Largura de cada parte" abaixo).

![Tela inicial, Alterações e Histórico, antes e depois da #408](media/interface/moldura-escuro.gif)

Tema claro: [antes e depois](media/interface/moldura-claro.gif).

## Times e espaços de trabalho (#409)

- **Onde está:** o formato e a validação do arquivo do time ficam em `packages/governance-policy/src/team.ts` (`parseTeamFile`, `serializeTeamFile`, `matchTeamRepos`), com teste. O worker guarda os times em `teams.json` (`apps/studio/src/worker/teams.ts`): o texto do arquivo, de onde veio, os favoritos de cada time e o time em uso. A tela é `views/TeamsView.vue`, numa aba fixa (`TEAMS_TAB`) que não aparece na faixa; a store é `stores/teams.ts`; a parte pura (linhas da política, conta conectada, contagem) fica em `teams-core.ts`, com teste.
- **O arquivo vale, a cópia segue:** importar guarda o texto do arquivo. "Atualizar" e o foco da janela (no máximo uma vez por minuto) leem de novo. Arquivo sumido ou estragado não derruba o time: fica a última versão boa, com o motivo na tela (`stale`).
- **Grupos do time:** vêm do arquivo e casam com o catálogo pelo endereço do remoto (`host/caminho`, igual para ssh e https; primeiro o `origin`, depois qualquer remoto). Não se editam no app, só o favorito, que é guardado por time. Os grupos de Pessoal não são tocados: trocar de time e voltar não perde nada.
- **Tela inicial:** com um time em uso, `repos.teamScope` filtra a lista pelos repositórios do time, e um aviso diz quantos estão na máquina.
- **Política:** `readRepoPolicy` procura primeiro o `.gitnexus.json` do repositório, depois o time em uso e, por fim, os outros times que têm o repositório. `RepoPolicyInfo.source` diz de onde veio (`repo` ou `team`, com o nome do time). Commit, fixup, segredos, lockfiles e limpeza de branches usam a mesma leitura, no worker.
- **Contas:** o arquivo diz só o servidor (e a organização). `hostingHosts` (processo principal) devolve os servidores com token guardado, só os nomes, para mostrar "conectada" ou "sem conta". Conectar leva a PRs / MRs de um repositório do time naquele servidor.
- **Segurança:** campo com nome de credencial (token, password, senha, secret, api_key…), valor com cara de token (`ghp_`, `github_pat_`, `glpat-`, chave privada) ou endereço com usuário e senha recusam o arquivo inteiro, com o motivo em texto e sem repetir o valor. Exportar nunca grava por cima de um arquivo que já existe.
- **Acessibilidade:** a lista de times é de botões com `aria-current`. Cada regra da política diz em texto se está ativa, não só pelo ícone. Os avisos usam `role="status"`, e os erros, `role="alert"`.

![Tela Times, tela inicial do time e painel de commit, antes e depois da #409](media/interface/times-escuro.gif)

Tema claro: [antes e depois](media/interface/times-claro.gif).

## Tela inicial com lateral, cartões limpos, chips e tabela (#410)

- **Onde está:** `views/ConnectionInterface.vue` (lista, cabeçalho, busca, chips, faixa de dica, barra flutuante), `components/HomeSidebar.vue` (lateral) e `components/HomeHealth.vue` (saúde dos repositórios). As contas novas ficam em `home-core.ts`, com teste: `filterCounts` (a contagem de cada chip, com a busca valendo), `looksLikePath` (o texto da busca é um caminho), `safeToPull` (a mesma regra de "Atualizar seguros", usada pela faixa de dica e pelo botão Pull do cartão), `healthOverview` (indicadores e linhas da saúde) e as visões `recent` e `health` de `homeSections`, além do foco num grupo (`groupFocus` na store).
- **Lateral:** `nav` com nome; cada item é um `GnButton` ghost com `data-view` (`all`, `favorites`, `recent`, `groups`, `health`) ou `data-side-group` e `aria-current="page"` no atual. A contagem é texto do botão, não só um número solto. `data-group` fica só nas seções da lista (os testes usam as duas).
- **Cartão:** um botão no máximo à mostra sem o mouse (o de worktrees, quando há). As ações (`.repo__btns`) têm `opacity: 0` e aparecem com `:hover`, `:focus-within` ou o cartão marcado, então seguem no Tab e no leitor de tela. **Abrir** continua o primeiro botão de `.repo__btns` em qualquer densidade. O caminho e a última busca saem do cartão para a dica do nome.
- **Exibir e Adicionar:** menus (`ContextMenu`) com itens `checked` (`d:<densidade>`, `s:<ordem>`, `dir:asc|desc`) e `data-id` em cada item, para os testes. "Adicionar" é um `GnSplitButton`: o clique escolhe uma pasta; a seta abre Clonar, Novo, Varrer e Importar. "Novidades" foi para o menu Ajuda (`FrameMenus`).
- **Testes de interface:** `lib.mjs` ganhou `homeView`, `homeDisplay`, `homeDensity`, `homeAdd`, `homeMore` e `openChangelog`, para os testes não dependerem de onde cada controle mora. `inicio.mjs` cobre a lateral, o limite de um botão por cartão, os chips, o caminho na busca, a faixa de dica, a tabela pelo teclado, a barra flutuante, a saúde e os abertos recentemente.
- **Desempenho:** a contagem dos chips é uma passada pela lista (`filterCounts`), e a lateral só conta (nada de Git a mais). `home-200.mjs` continua medindo a abertura e a rolagem com 200 repositórios.

![Tela inicial, antes e depois da #410](media/interface/inicio-escuro.gif)

Tema claro: [antes e depois](media/interface/inicio-claro.gif).

## Histórico com grafo leve, barra "Exibir" e detalhe com ações discretas (#413)

- **Uma barra só:** a busca na história (`HistorySearch`) abre a barra e recebe o resto pelo slot `after`: o contador, os **Filtros** do grafo (`GraphFilters`, com os filtros ativos como chips antes do botão), **Comparar** e **Exibir ▾**. No estado normal são cinco controles: o campo (com ✕ Aa ab .* dentro), **Opções da busca** (`hs-filters`, ícone com a contagem: o modo, o escopo, o autor, o período e o arquivo da busca moram nesse popover), Filtros, Comparar e Exibir. **Buscar** só aparece quando há o que buscar (Enter também busca); Parar, Limpar e o contador da busca aparecem enquanto há uma busca. *Voltar ao staging* saiu (as abas do cabeçalho fazem isso). `GRAPH_LIMITS` passou a 1000/760: abaixo de 1000 px Comparar e Exibir ficam só com o ícone (com o nome no `aria-label`); abaixo de 760, o contador sai.
- **Exibir ▾** (`GraphDisplay.vue`): popover não modal (`role="dialog"`, Esc fecha e devolve o foco, Tab preso, clique fora fecha) com o detalhe do commit (*Mostrar o detalhe*, *Ao lado | Embaixo*: escolher a posição também mostra o detalhe, #476, pelo `withOrient`), a densidade, as colunas (caixas de marcar; o ⋯ do cabeçalho das colunas continua) e *Atualizar*.
- **Grafo:** `LANE_COLORS` tem 8 cores suaves e fixas por tema (saturação HSL até 0,7 e 3:1 sobre os fundos, conferidos em `graph-core.test.ts`); `GRAPH_STROKE` dá traço de 1,5 px (2 no escolhido) e nós de raio 3,5 (anel 4 no merge). O nó comum não tem mais o contorno.
- **Seleção:** a linha escolhida só tem o fundo tingido (14% do azul). A lista não ganha mais o anel azul em volta: com o foco nela, a linha escolhida mostra a barra azul à esquerda; sem linha escolhida, o anel volta (o foco nunca fica invisível).
- **Selos de referência:** `GnBadge` (tingido, sem borda): HEAD e branch local em azul com o ícone de branch (o HEAD com a palavra "HEAD" antes do nome), remota em verde-azulado com a nuvem, tag em âmbar com a etiqueta. A exceção `.chip` do `ui-conventions.test.ts` saiu.
- **Detalhe do commit:** selos no topo (merge e as referências do commit), assunto, autor com "há 2 h" (a data inteira no tooltip), e uma lista com **Hash** (com reticências e o botão de copiar), **Pais**, **Assinatura** e **CI**. As ações são botões discretos (`variant="ghost"`) com ícone numa `role="toolbar"`: Cherry-pick, Criar tag, **Nova branch** (abre o mesmo diálogo de *Criar branch aqui…*) e Reverter; o **···** (`cd-more`) tem o rebase interativo, *Onde está este commit?* e copiar o hash. Na comparação o detalhe vem `limited` (só Cherry-pick e Reverter: criar tag, branch e rebase são do grafo).
- **Comparar:** o cabeçalho numa linha (base → alvo, inverter, Comparar e, à direita, *Cherry-pick dos escolhidos (N)*, **Criar PR** como botão principal e fechar). O resumo são selos: *N commits a mais*, *N commits a menos*, *N arquivos* e o **conflito previsto** ao trazer o alvo para a base (`predictConflicts` com `op: 'merge'`, o mesmo `git merge-tree` da #298; nada muda no repositório). Os commits ficam em cartões por grupo, com a caixa do título marcando todos (com o estado indeterminado quando só alguns estão marcados), avatar e "há 2 h"; o hash vai para o tooltip.
- **Testes:** `graph-core.test.ts` (as 8 cores suaves, o traço), `grafo-lista.mjs` (no máximo 5 controles na barra, Exibir, traço e cores no DOM, seleção sem anel, selos sem borda, barra de ações do detalhe), `detalhe-comparar.mjs` e `comparar-acoes.mjs` (o resumo em selos e a previsão), `search-historia.mjs`. Cena de mídia `historico`.

![Histórico, antes e depois da #413](media/interface/historico-escuro.gif)

Tema claro: [antes e depois](media/interface/historico-claro.gif).

## Os nomes na tela (#423)

- **Um sentido por palavra:** a tabela está em `docs/USO.md` ("Os nomes na tela").
  - As áreas do repositório são **Alterações** e **Histórico** (as chaves continuam `tab.staging` e `tab.graph`).
  - **Buscar** é só pesquisa; o fetch é **Fetch** e o pull é **Pull**.
  - **Recarregar** é reler a tela. **Atualizar** é só instalar uma versão nova.
  - Os submódulos têm **Alinhar**. "Histórico" é só o dos commits: a janela de pesquisa tem **Pesquisas recentes**, e as operações desfeitas, **Operações recentes**.
- **O teste `vocabulario.test.ts` segura isso:** uma chave nova que use "Staging", "Grafo" fora da coluna, "busca" num texto de fetch, "Atualizar" fora do app e do Git, ou "Refresh" em inglês, falha.
- **Nomes antigos:** a paleta acha os comandos por eles (palavras-chave `staging`, `grafo`, `buscar`, `atualizar`).
- **Rebase interativo:** a dica e o nome acessível de cada ação usam `rb.gitHint` ("Mantém o commit como está (no Git: pick)").

## Estados vazios (#421, parte 1)

- **Componente:** `GnEmptyState` no ui-kit.
  - Mostra o ícone de 20 px num quadrado, o título (`heading`; um `title` viraria a dica nativa), a frase (`text` ou o slot `text`), as ações (slot padrão) e, se houver, o atalho da ação principal (`shortcut`).
  - `tone`: `neutral` para vazio, `danger` para erro (anunciado como `alert`) e `warn` para quando falta algo. Os outros tons são anunciados como `status`.
  - `compact` serve para barras laterais e painéis estreitos.
- **Onde entrou:** toda lista que ficava vazia com um texto solto.
  - Tela inicial: Favoritos, Abertos recentemente e a busca sem resultado.
  - Ferramentas: Stash, Tags, Operações, Submódulos, Worktrees, Resoluções gravadas, PRs e CI e Arquivo.
  - Log do Git, Central de avisos, Caixa de PRs, Pesquisa, Histórico (sem commits e busca sem resultado), Conflitos, Configurações › Contas e o diff lado a lado sem diferença.
- **A ação:**
  - Cada estado diz o que fazer e tem o botão que faz: "Guardar alterações", "Criar tag", "Conectar conta", "Ligar", "Ir para as alterações", "Voltar às alterações" ou "Atualizar".
  - Uma lista vazia por causa de filtro ou busca oferece "Limpar o filtro", "Limpar a busca" ou "Mostrar tudo".
  - O Log do Git sem comando nenhum, a Pesquisa antes de digitar e a busca do Histórico sem resultado só explicam: não há ação útil ali.
- **Ficaram como estão:** as linhas "Nenhum." dentro das seções da barra lateral do repositório, os grupos vazios da árvore de alterações e a nota do lado de dentro de um conflito. São subitens de uma lista que tem conteúdo, e um bloco inteiro ali empurraria o resto.
- **Carregando:** a Caixa de PRs troca "Lendo os pull requests…" pelo `GnSkeleton` no formato das linhas, com o texto só para o leitor de tela (`gn-sr`).
- **Testes:**
  - `empty-state.test.ts` (ui-kit): o quadrado do ícone, o papel `alert`/`status` e nenhuma tela voltando ao `muted empty`.
  - `estados-vazios.mjs`: Favoritos, busca, Stash, Tags e Contas, cada ação levando aonde promete, inglês e contraste no tema claro.

![Estados vazios, antes e depois](media/interface/vazios-escuro.gif)

Tema claro: [antes e depois](media/interface/vazios-claro.gif).

## Confirmação de ação que apaga (#421, parte 4)

O `ConfirmDialog` é a única confirmação do app ("confirmar ou cancelar").

- **Com `danger`** (o que apaga ou não tem volta):
  - o ícone de perigo num quadrado tingido de vermelho, escondido do leitor de tela;
  - a explicação do que acontece, ligada ao diálogo por `aria-describedby`;
  - a opção extra, quando cabe;
  - o botão vermelho sólido (`variant="primary" tone="danger"`).
- **O ícone:**
  - o padrão é o alerta;
  - quem apaga passa `icon="trash"`, e a lixeira aparece também no botão;
  - forçar o envio, abortar e reescrever ficam com o alerta.
  - Levam a lixeira: apagar branch, tag, stash, worktree, grupo, índices de busca, resoluções gravadas, e descartar em Alterações.
- **Sem `danger`** (merge, cherry-pick): sem o quadrado, com o botão azul.
- **A opção extra:** `option-label` com `v-model:option`, uma caixa de marcar que começa desmarcada a cada vez.
  - **Tags:** a tag local que também está no remoto ganha "Apagar também no remoto". O app apaga primeiro no remoto: se falhar (sem acesso, tag protegida), a local continua e nada fica pela metade.
  - **Descartar** (Alterações) e **cherry-pick ou revert** (Histórico): "Não perguntar de novo". Desliga a mesma opção de **Configurações > Geral > Perguntar antes de**, e um aviso diz onde religar.
- **O foco começa em Cancelar**, então Enter não apaga sem querer. Esc e clique no fundo cancelam.
- **Ficam com diálogo próprio:**
  - o `GitGate`, que bloqueia o app sem o Git;
  - a `SearchWindow`: "salvar, descartar ou ficar" tem três respostas, e a substituição mostra a prévia.
- **Testes:**
  - `confirm-dialog.test.ts`: o desenho, quem leva a lixeira e onde aparece cada opção extra.
  - `confirmacao.mjs`, com Git de verdade e um remoto local:
    - o quadrado, a explicação ligada, o foco em Cancelar e Enter que não apaga;
    - o botão vermelho, com contraste nos dois temas;
    - "Apagar também no remoto" marcado e desmarcado;
    - "Não perguntar de novo" e o descarte seguinte, que vai direto;
    - o cherry-pick sem o quadrado;
    - inglês.

![Confirmação de apagar, antes e depois](media/interface/confirmacao-escuro.gif)

Tema claro: [antes e depois](media/interface/confirmacao-claro.gif).

## Avisos que somem sozinhos (#421, parte 3)

Uma fila só para o app inteiro, sempre no mesmo canto: embaixo à direita, acima da barra de status.

- **Componente:** `GnToast` no ui-kit, só a aparência.
  - Tem o ícone do tom, a frase, uma linha menor embaixo (`text`), uma ação (Desfazer, Fazer pull) e o X "Fechar o aviso".
  - O tom `danger` é anunciado como alerta; os outros, como status.
- **A fila:** `stores/toasts.ts`, com a regra pura em `toasts-core.ts`.
  - Qualquer tela chama `toast({ tone, text, detail, action, group, ms })`.
  - Cabem até 3. Um texto repetido toma o lugar do antigo.
  - No mesmo `group`, só o mais novo mantém a ação.
  - O tempo vem do tom: 6 s para sucesso e informação, 10 s para aviso, 12 s para erro. Com Desfazer, 20 s.
  - O tempo para enquanto o mouse ou o foco estão no aviso e volta ao sair, com pelo menos 1,5 s para ler o fim.
  - `ms: null` deixa o aviso até alguém armar o relógio: o Desfazer do grupo novo só conta depois que o nome é digitado.
- **A camada:** `ToastHost` fica no `CoreInterface`, com `--gn-z-toast`, acima dos diálogos. O mais novo vem primeiro na página e fica embaixo na tela (`column-reverse`).
- **O que passou para a fila:**
  - os avisos da tela do repositório, com o Desfazer de Alterações;
  - o desfecho da faixa de operação ("Merge concluído");
  - "Hash copiado", "Mensagem copiada" e o commit marcado para comparar, no Histórico;
  - o "copiado" do Log do Git e da comparação;
  - "Caminho copiado", agora com o caminho embaixo;
  - o Desfazer dos grupos na tela inicial;
  - as mensagens curtas da atualização e dos atalhos (notificações, barra de tarefas), que antes eram uma faixa no alto. Os erros dessas mensagens saem em vermelho.
- **O que ficou onde estava:**
  - O resultado de uma ação num painel ("Tag criada", "3 arquivos descartados") continua no painel até a próxima ação, porque faz parte do que a tela mostra.
  - A faixa fixa da tela inicial com o resultado de clonar ou criar continua lá.
  - O aviso "chegou ao fim" da busca no arquivo fica na própria barra de busca.
- **Testes:**
  - `toasts-core.test.ts`: a pilha, a ação só no mais novo do grupo e o tempo por tom.
  - `avisos.mjs`: dois empilhados no canto, o ícone, o anúncio e o X, o tempo parado com o mouse, o Desfazer de um descarte, a camada acima dos diálogos, inglês e contraste no tema claro.

![Avisos, antes e depois](media/interface/avisos-escuro.gif)

Tema claro: [antes e depois](media/interface/avisos-claro.gif).

## Estados de erro (#421, parte 2)

Dois casos, cada um com um jeito só:

- **Não deu para carregar uma área** (`LoadError`):
  - A área vira o estado de erro: o `GnEmptyState` no tom `danger`, anunciado como alerta.
  - O título diz o que não carregou ("Não consegui ler os stashes"), e a frase diz o que continua funcionando.
  - "Tentar de novo" carrega de novo. "Ver detalhes" (`aria-expanded`) abre a mensagem do Git ou do servidor como veio, em fonte de código.
  - O estado vazio não aparece por baixo: uma lista que não foi lida não é uma lista vazia.
  - Se a lista já estava na tela e só a atualização falhou (`stale`), nada some: entra uma nota acima dela, "… O que está na tela é da leitura anterior.", com os mesmos dois botões.
  - Na ferramenta de PRs e em Contas, o ícone é a nuvem e a frase manda conferir a rede e a conta.
  - Onde entrou: Operações, Stash, Tags, Submódulos, Worktrees, Resoluções gravadas, Git LFS, Versão, PRs e CI, Saúde, Arquivo, Histórico, Conflitos e Configurações › Contas.
- **Uma ação falhou** (`GnAlert` no ui-kit):
  - É uma nota na linha, perto de onde se pediu, e o conteúdo continua na tela.
  - Tem o ícone do tom, a mensagem e o X "Fechar o aviso".
  - O tom `danger` é anunciado como alerta; `warn` e `info`, como status.
  - O slot `actions` leva botões. A Caixa de PRs usa isso no erro de cada servidor, com "Tentar de novo".
  - Substituiu os parágrafos vermelhos soltos, cada um com uma cor e um espaço, nos painéis, diálogos e páginas de Configurações.
  - Exceção: a barra do índice da pesquisa é uma linha de status e mantém o erro como texto na própria linha.
- **Testes:**
  - `error-state.test.ts` (ui-kit): os papéis, o X com nome, o "Ver detalhes" ligado ao detalhe, as 14 áreas com `LoadError` e nenhum `{{ error }}` solto.
  - `estados-erro.mjs`: a falha é simulada trocando o método do `window.gitNexus`. Cobre o estado de erro do Stash (detalhes, tentar de novo), a nota das Operações com a lista ainda na tela, o erro de uma ação nas Tags (X fecha), inglês e contraste no tema claro.

![Estados de erro, antes e depois](media/interface/erros-escuro.gif)

Tema claro: [antes e depois](media/interface/erros-claro.gif).

## Configurações em página (#420)

- **Uma página, não mais um diálogo:** `views/SettingsView.vue` (antes `components/SettingsDialog.vue`) abre numa aba fixa (`SETTINGS_TAB`, como Pesquisa e Avisos), por `ws.openSettings()`. Quem abre continua sendo o store `settings`: `settings.open('git', 'git-sign')` leva à seção e ao campo; `settings.close()` volta à aba de onde a pessoa veio. `settings.isOpen` agora quer dizer "a página está na frente".
- **Repositório de onde veio:** com a página na frente não há repositório ativo, por isso o store guarda a aba anterior e expõe `settings.fromRepo`. A seção Git usa esse repositório no escopo "Só este repositório", e o `App.vue` continua registrando os comandos dele (a seção Atalhos lista e remapeia todos).
- **Esc:** um ouvinte na `window`, só com a página na frente, volta à tela anterior. Quem usa o Esc antes fica com ele: a paleta e os diálogos por cima (`preventDefault` ou `aria-modal`), um combobox aberto (`aria-expanded="true"`), o campo de atalho gravando e a busca com texto (`data-dialog-esc="own"`).
- **Barra da esquerda:** a engrenagem leva `aria-current="page"` com a página na frente, e nenhum outro item fica marcado.
- **Layout:**
  - À esquerda, a busca (com lupa) e o menu das seções, um `tablist` vertical com um ícone por seção (`SECTION_ICON`).
  - À direita, um `h2` com o nome da seção, a frase "As mudanças valem na hora…" e um cartão. O `h1` "Configurações" fica só para o leitor de tela.
  - As seções (`components/settings/*`) não mudaram de marcação. O CSS da página faz de cada `.sd__field` uma linha em grade (título e explicação à esquerda, controle à direita) e de cada `.sd__chk` uma linha com a caixa à direita, desenhada como chave (continua `checkbox` para o leitor de tela).
  - Os títulos `.sd__h` viram separadores do cartão, em maiúsculas pequenas.
- **Testes:** `settings.mjs` (a página: título, foco, engrenagem marcada, Esc, a paleta por cima, a seção lembrada, 960×600) e `configuracoes.mjs` (a busca, a abertura direta e as seções). Os testes que usavam o diálogo procuram a página visível (`.core__pane` sem `display: none`).
- **Contas e integrações (parte 2):**
  - **A regra pura** fica em `shared/hosting-accounts.ts` (teste em `hosting-accounts.test.ts`):
    - `parseServer` entende o servidor digitado.
    - `accountStatus` dá a situação, na ordem de quem precisa de ação: token inválido no último teste, venceu, vence em até 7 dias (`EXPIRING_DAYS`), sem resposta, conectado.
    - `primaryAction` escolhe entre Testar e Renovar; `accountDetail` monta a linha de baixo; `sortAccounts` ordena a lista.
    - `githubExpiry`, `githubScopes` e `gitlabExpiry` leem o que o provedor manda.
  - **O serviço** (`HostingService`): `accounts`, `connectAccount` (sem repositório), `testAccount` (a falha volta como resultado e fica anotada) e `disconnectAccount`. O `probe` pergunta `/user` e, de quebra, a validade e os escopos: no GitHub pelos cabeçalhos `github-authentication-token-expiration` e `x-oauth-scopes`, no GitLab por `/personal_access_tokens/self`. Também pergunta a versão de uma instância própria (`/meta`, `/version`). Só o `/user` precisa dar certo.
  - **O que se guarda:** o `TokenStore` ganhou `hosts`, `getMeta` e `setMeta`. O `hosting.json` guarda, ao lado do token cifrado, um `meta` sem nada secreto: a conta, o esquema (`http` só se a pessoa digitou), a validade, os escopos, a versão e o último teste. O token nunca volta para a tela.
  - **IPC:** `hostingAccounts`, `hostingConnect`, `hostingTestAccount` e `hostingDisconnect` (`ipc.ts`). Os tipos (`HostingAccount`, `AccountMeta`, `AccountCheck`) também estão lá.
  - **Tela:** `components/settings/SettingsAccounts.vue` (a lista, com `GnBadge` da situação, Testar ou Renovar e o menu "…" no `ContextMenu`) e `AccountConnectDialog.vue` (provedor, servidor e token num campo de senha; ao renovar, o provedor e o servidor ficam fixos). Desconectar pede confirmação (`ConfirmDialog`). O painel de Ferramentas › PRs e CI ganhou o botão "Todas as contas, nas Configurações" (`hp-accounts`).
  - **Teste de interface:** `contas.mjs`, contra um GitHub Enterprise e um GitLab simulados.
- **Rede da empresa (parte 3):**
  - **A regra pura** fica em `shared/network.ts` (teste em `network.test.ts`): `parseProxyUrl` (recusa usuário e senha no endereço), `parseBypass`, `normalizeNetwork`, `chromiumProxy`, `pacToProxyUrl`, `gitConfigPairs` e `networkEnv`.
  - **Onde fica:** `network.json` na pasta de dados, lido e aplicado pelo `NetworkManager` (`entrypoints/network.ts`), no processo principal. O padrão (proxy do sistema, sem os certificados do sistema) não muda nada do que o app fazia.
  - **Chamadas aos provedores:** o `HostingService` passa a usar o `net.fetch` do Electron, na sessão padrão. O proxy vai por `session.setProxy` (`system`, `fixed_servers` com as exceções, ou `direct`). Sem os certificados do sistema, o `setCertificateVerifyProc` só aceita certificado de autoridade pública (`isIssuedByKnownRoot`).
  - **Git:** as escolhas viram `GIT_CONFIG_COUNT`/`KEY`/`VALUE` (e `NO_PROXY` no manual) no ambiente do worker, depois das que já existiam. Manual: `http.proxy`. Sem proxy: `http.proxy` vazio, sem as variáveis `*_PROXY`. Do sistema: o PAC é perguntado (`session.resolveProxy`) para o GitHub e para cada servidor com conta; quem difere ganha `http.<url>.proxy`. Certificados no Windows: `http.sslBackend=schannel`. O `.gitconfig` da pessoa nunca é tocado.
  - **Worker:** quando as variáveis mudam, ele é reiniciado assim que não houver chamada em andamento (`restartWorkerWhenIdle`). O primeiro só abre com a rede aplicada.
  - **IPC:** `networkSettings` e `setNetworkSettings` (`ipc.ts`, tipos `NetworkSettings` e `NetworkState`). Endereço inválido volta como erro, com a mensagem por chave (`net.*` no núcleo).
  - **Tela:** `components/settings/SettingsNetwork.vue`. O proxy é um `GnSegmented` (Do sistema, Manual, Sem proxy); o manual mostra o endereço, as exceções e Aplicar (Enter também). Os certificados são uma chave, com o texto do sistema em uso. O limite de pedidos é um selo "automático", só informativo. Ícone novo `world` no menu.
  - **Teste de interface:** `rede.mjs`. Um proxy simulado confirma que o `git fetch` do app passa por ele no modo manual, e que as exceções e o "Sem proxy" vão direto.

  ![Rede da empresa, antes e depois](media/interface/rede-escuro.gif)

  Tema claro: [antes e depois](media/interface/rede-claro.gif).
- **Config global do Git nos testes:** o runner (`scripts/ui-tests/run.mjs`) sempre aponta `GIT_CONFIG_GLOBAL` para uma cópia de exemplo. Um teste que grave no escopo global nunca toca a configuração de quem roda os testes.

## Pesquisa em vários repositórios (#419)

- **Tela nova:** `SearchView.vue`, numa aba fixa (`SEARCH_TAB`, como Times, PRs e Avisos). A barra da esquerda, Ctrl+3 e a paleta abrem (`ws.openSearch()`). Antes, a área abria a janela de pesquisa do repositório aberto, ou a paleta quando não havia repositório. A janela continua no Ctrl+F.
- **Busca:**
  - **Código:** `startMultiSearch` nos repositórios do escopo, até 300 linhas por repositório. Os lotes chegam por `onSearchBatch` com o `repoId`.
  - **Histórico:** `startHistorySearch` (pickaxe), um repositório de cada vez, até 20 repositórios e 30 commits por repositório, com 15 s de limite.
  - **Arquivos:** `listTrackedFiles`, guardado durante a sessão.
  - A busca roda 400 ms depois da última mudança, e a anterior é cancelada.
- **Regras puras** em `search-view-core.ts` (teste em `search-view-core.test.ts`):
  - `readViewPrefs`, guardado em `gitnexus.searchView`.
  - `reposInScope` (os grupos marcados, ou todos) e `groupCounts`.
  - `maskOf`: Arquivos e Ignorar viram uma máscara só, e as de Ignorar ganham `!`.
  - `codeQuery` e `historyQuery`.
  - `groupByFile` e `codeTotals`.
  - `textMatcher` e `matchFiles`, com o mesmo Aa / ab / .\* do campo.
  - `mergeHistory` e `indexSummary`.
- **Abrir na janela:** o `SearchPreset` ganhou `revision`, as opções do campo, `repoIds` (com mais de um, a janela procura em todos) e `line`. Com a linha, a janela abre naquela ocorrência pelo mesmo caminho que reabre a última (`lastOpen`).
- **Visual:**
  - Cabeçalho e `GnSearchField` com `GnButton` "Substituir…".
  - As abas são um `GnSegmented`, com o resumo à direita.
  - Cartões por arquivo: cabeçalho com ícone, caminho, `GnBadge` do repositório e contagem. As linhas são `GnButton` ghost, com o número da linha e `mark` tingido por `--gn-warn`.
  - Painel lateral de 320 px, que vai para baixo dos resultados abaixo de 860 px (container query).
- **Testes:**
  - `pesquisa-tela.mjs` (27 verificações): abrir pela barra e pelo Ctrl+3, agrupamento, destaque, contagens, abas, índice, teclado, grupos, filtros guardados, Aa, abrir na linha, Substituir, tela estreita e tema claro.
  - `moldura.mjs`: o Ctrl+3 agora espera a tela.

![A tela de pesquisa](media/interface/pesquisa-escuro.gif)

Tema claro: [GIF](media/interface/pesquisa-claro.gif).

## Paleta de comandos (#419)

- **Componente:** `CommandPalette.vue`, com as classes de antes (`.cp__list`, `.cp__item`, `.cp__title`, `.cp__item--on`) para os testes que já a usam. Topo com lupa, campo (`role="combobox"`, `aria-activedescendant` apontando a linha ativa) e `Esc`. Cada seção é um `role="group"` com rótulo. O rodapé tem as teclas e um `GnButton` "atalhos" que abre a folha (o atalho mostrado é o que vale, mesmo remapeado).
- **Regras puras** em `palette-core.ts` (teste em `palette-core.test.ts`):
  - `commandIcon`: o `icon` do comando, senão uma regra pelo id, senão uma seta. O teste confere que todo ícone existe no ui-kit.
  - `paletteSections` e `paletteOrder`: Ações e Repositórios. Numa busca, vem primeiro a seção do melhor resultado. As setas andam na ordem da tela.
  - `repoHint`: os grupos do repositório, no máximo 2 e "+N".
- **`Command` ganhou** `icon`, `kind: 'repo'`, `label` (o nome curto na linha; a busca, a folha e as Configurações usam o `title`) e `hint` (texto à direita quando não há atalho).
- **Visual:** linhas com raio, título em peso 600, ícone apagado que ganha a cor de destaque na linha ativa, e atalho em `kbd`. A linha ativa continua com o destaque azul a 22%, a caixa com 640 px, `--gn-shadow-lg` e `--gn-radius-lg`.
- **Testes:** `palette.mjs` (20 verificações: os tokens de antes, seções, ícones, grupos, combobox, setas entre as seções, Enter, rodapé, folha de atalhos, vazio e tema claro). `atalhos-folha.mjs` passou a comparar pelo `data-title` de cada linha.

![A paleta de comandos](media/interface/paleta-escuro.gif)

Tema claro: [GIF](media/interface/paleta-claro.gif).

## Central de avisos (#418)

- **Tela nova:** `AlertsView.vue`, numa aba fixa (`ALERTS_TAB`, como a de Times e a de PRs). A barra da esquerda, Ctrl+4 e a paleta abrem (`ws.openAlerts()`). O menu de Avisos da moldura (#408) saiu: o que ele listava está na central.
- **Histórico:** o store `ci-alerts.ts` guarda a central em `gitnexus.ciAlertsLog` (`AlertEntry`: o aviso, a hora e se foi visto). `unseen` (o ponto da aba e o número no ícone) agora sai dela (`unseenByRepo`), então os não vistos continuam depois de reabrir o app, e o número do ícone acende já na abertura. Os avisos de quando a pessoa via o repositório entram como vistos.
- **Regras puras** em `ci-alerts-core.ts` (teste em `central-avisos.test.ts`): `parseAlertLog` (só o formato certo, 30 dias, 200 entradas, sem repetir), `logAlert`, `unseenByRepo`, `alertDays` (Hoje, Ontem, datas), `alertDetail` (só branch e PR, nunca texto do provedor) e `ALERT_ICON`.
- **Visual:** lista por dia em cartões; o aviso é um `GnButton` com um ícone em quadrado tingido pelo tom (`ALERT_TONE`), título, detalhe, hora (a data inteira no tooltip) e ponto azul quando não visto, com fundo levemente tingido. O nome acessível junta título, detalhe, hora e "não visto". Ao lado, um painel de 340 px com `GnSwitch` (ligar, cada tipo, "só quando tinha falhado antes", cada grupo), Silenciar em três botões e o estado do silêncio. Abaixo de 860 px (container query), o painel vai para baixo da lista.
- **Testes:** `central-avisos.mjs` (30 verificações, central guardada), `notificacoes.mjs` (os avisos de verdade da #313 chegam à central, e o ponto no ícone de Avisos), `moldura.mjs` (Avisos abre a central; o foco nos menus passou a ser conferido na Ajuda).

![A central de avisos](media/interface/central-avisos-escuro.gif)

Tema claro: [GIF](media/interface/central-avisos-claro.gif).

## Caixa de pull requests (#417)

- **Tela nova:** `PrInboxView.vue`, numa aba fixa (`PRS_TAB`, como a de Times; fora da faixa de abas). A barra da esquerda, Ctrl+2 e o comando da paleta abrem (`ws.openPrs()`); antes, essa área abria a ferramenta de PRs do repositório aberto.
- **Consulta:** `prInbox(repoPath)` no serviço de hospedagem devolve os abertos com CI, revisões e conflito (`InboxRepoResult`: `off` sem pedido nenhum, `error` com `retryAt`, ou `ok`). Tudo passa pelo `get` com ETag e pelo bloqueio por host do #312; até 30 PRs por repositório, 3 detalhados por vez. O store `pr-inbox.ts` chama os repositórios do time 3 por vez e usa o mesmo `BranchPoller` do selo (3 a 15 min, parado fora da tela, `retryAt` do provedor).
- **Regras puras** em `pr-inbox-core.ts` (teste em `pr-inbox-core.test.ts`): `groupOf` (Para eu revisar, Meus, Do time), `mergeInbox` (sem repetir PR de dois clones do mesmo projeto), `applyFilter`, `inboxCounts`, `reviewBadge`, `inboxSetup` (o que falta ligar).
- **Visual:** lateral de 244 px com filtros `GnButton` ghost e `aria-pressed`, números à direita; linhas em cartão (borda, raio grande), ícone de PR verde (cinza no rascunho), título como botão, linha de baixo com projeto, número, avatar, autor e "há 5 min"; selos `GnBadge` e o `GnIconButton` externo. "Exibir" é um popover não modal (Esc e clique fora fecham, o foco volta ao botão). Abaixo de 760 px de largura (container query), os filtros vão para cima.
- **Ícones novos:** `brand-github` e `brand-gitlab` (Tabler), nos filtros por provedor.
- **A ferramenta de PRs** aceita `openTools(repo, 'hosting', undefined, 'pr:42')` e abre com o PR 42 escolhido.
- **Testes:** `caixa-prs.mjs` (31 verificações, GitHub e GitLab simulados), `hosting.test.ts` (`prInbox` nos dois provedores, sem conta e sem remoto) e `moldura.mjs` (Ctrl+2 abre a caixa).

![A caixa de pull requests](media/interface/caixa-prs-escuro.gif)

Tema claro: [GIF](media/interface/caixa-prs-claro.gif).

## Submódulos, Git LFS e Versão no estilo novo (#416, parte 1)

- **Submódulos** (`SubmodulesPanel.vue`): título e resumo (`sub-summary`: quantos, em outro commit, não inicializados, com alterações locais), recarregar em ícone (`sub-reload`), **Inicializar todos** e **Atualizar todos** (o primário). A lista virou uma tabela em grade (`sm__cols` + `sm__row`) com Submódulo (ícone de pacote e a marca de alterações locais), Endereço, Commit (7 caracteres; a dica traz o `describe` e a branch) e Situação, e a ação da linha no fim. A tabela é um *container*: abaixo de 640 px a coluna do endereço sai (`c-url`) e o endereço fica na dica.
- **Git LFS** (`LfsPanel.vue`): título com o selo **instalado** (a dica traz a versão), o resumo de sempre (`lfs-summary`), recarregar em ícone e **Baixar os N** (o primário). Um cartão (`lfs-card`) com os números em destaque (arquivos, baixados, ainda como ponteiro, em amarelo quando há, e o tamanho total) e as regras do `.gitattributes`; a lista dos arquivos virou uma tabela com o filtro no topo.
- **Versão e changelog** (`VersionPanel.vue`): duas colunas (`vp__grid`; uma só abaixo de 680 px, por *container query*). À esquerda, **Próxima versão** (`ver-next`): a tag grande (`ver-tag`), o selo do incremento, o motivo (`ver-reason`, contado das seções: feat, fix, outros e quebras), o seletor com a versão de cada incremento (`bumped()`, a partir da última tag), o campo da tag e os botões **Criar tag** (primário) e **Salvar no CHANGELOG.md**. À direita, o **CHANGELOG.md** (`ver-changelog-box`) com **Prévia | Markdown** (`ver-view`); o Markdown (`ver-md`) é o mesmo bloco que `writeChangelog` grava (seções um nível abaixo do título da versão). Copiar as notas virou um ícone no topo do cartão.
- **Fica para depois, de propósito:** o protótipo da Versão mostra "Assinar a tag", "Criar a release no GitHub" e "pré-lançamento", e o de Submódulos tem "Adicionar submódulo"; esses fluxos ainda não existem no app e não entram num PR de visual. LFS e Submódulos continuam como duas ferramentas, porque cada uma só aparece de cara no repositório que a usa.
- **Testes:** `ferramentas-integracao-publicar.mjs` (16 verificações): a versão, o motivo, as versões no seletor, a prévia e o Markdown, Major, salvar o changelog, criar a tag e o estado sem nada novo; a tabela dos submódulos, o resumo, as colunas alinhadas e a coluna que sai quando estreita; o tema claro. `submodules.mjs` recarrega pelo `sub-reload`.

![Submódulos, Git LFS e Versão, antes e depois](media/interface/integracao-estilo-escuro.gif)

Tema claro: [antes e depois](media/interface/integracao-estilo-claro.gif).

## Rebase, Tags e Limpar branches no estilo novo (#415, parte 3)

- **Rebase** (`RebasePanel.vue`): o plano em duas colunas (`rb__plan`; uma só abaixo de 1150 px). À esquerda, "Arraste para reordenar · o de cima é o mais antigo" e a legenda (`rb-legend`: um `GnBadge` por ação, com a dica); a linha perdeu a borda de cartão e ganhou separadores, o seletor de ação (`row__act`) tem a cor da ação (`TONE`: manter azul, editar verde, squash e fixup amarelo, descartar vermelho), o hash foi para o fim e "publicado" virou um selo com seta (a dica explica). À direita, o **Resultado** (`rb-result`, `resultList`: descartado sai, squash e fixup somam no de cima como "+N junto(s)", reword mostra a mensagem nova), o aviso de `--force-with-lease` (`rb-published-warn`), **Executar rebase…** (amarelo quando há commits enviados) e "Dá para desfazer depois pelo histórico de operações".
- **Tags** (`TagsPanel.vue`): o topo com o resumo (`tags-summary`), recarregar em ícone, **Enviar as que faltam (N)** e **Criar tag** (`tag-create-open`), que mostra o formulário (aberto sozinho sem tags). A lista virou uma tabela em grade (`tg__cols` + `li.tag`) com Tag, Commit, Tipo, Autor (avatar), Quando e Remoto (selo com ícone de nuvem) e as ações em `GnIconButton` (ir para, comparar, enviar, apagar, apagar no remoto). A tabela é um *container*: abaixo de 860 px esconde Commit e Autor, abaixo de 600 px também Quando; o detalhe (`ToolDetail`, agora com `meta`) mostra commit · quem criou · data. A coluna de ações tem largura fixa (`--tg-acts`) para o cabeçalho e as linhas não se desalinharem. Filtro **Todas / Só locais / No remoto** (`tag-where`), só depois de consultar o servidor.
- **Limpar branches** (`BranchCleanupPanel.vue`): título no painel; a tabela com cabeçalho em versalete; ícone de branch (local) ou nuvem (remota); o motivo num `GnBadge` (`cleanup-why`, `whyTone`: mergeada verde, equivalente azul, remota apagada amarela, bloqueada neutra com escudo); nas protegidas e na atual, um escudo (`cleanup-lock`) no lugar da caixa, que continua lá, desligada, para o leitor de tela (`gn-sr`); o rodapé do plano (`bc__btns--foot`) com "Marcadas: …", o aviso do relatório e **Apagar N…**.
- **Testes:** `ferramentas-rebase-tags-limpar.mjs` (22 verificações): a legenda, o resultado sem e com mudança, o aviso de `--force-with-lease`, a cor do seletor por ação, o botão amarelo; as Tags com o formulário fechado, o resumo, as colunas, a tabela compacta com o detalhe, nenhum botão cortado, as colunas alinhadas, os tipos e o remoto, o filtro Só locais; o título, os selos e o cadeado do Limpar e o rodapé; o tema claro.

![Rebase, Tags e Limpar branches, antes e depois](media/interface/reescrever-estilo-escuro.gif)

Tema claro: [antes e depois](media/interface/reescrever-estilo-claro.gif).

## PRs e CI no estilo novo (#416, parte 2)

- **Topo** (`HostingPanel.vue`): "Pull requests e CI" (ou "Merge requests e CI"), o endereço do projeto e "conectado como <login>" (`hp-where`), **Desconectar** (fantasma, vermelho), recarregar em ícone e **Criar PR** (o primário; no formulário vira **Voltar à lista**, `hp-create`). A troca Lista/Criar por segmentado saiu.
- **Lista e detalhe** (`hp__split`, duas colunas; uma só abaixo de 720 px por *container query*). A lista (`hp__list`, também *container*) tem **Abertos N / Mergeados / Fechados** (`hp-state`) e **Todos / Meus / Para eu revisar** (`hp-who`, só com o login da conta); cada linha (`hp-item`, `role="option"`, foco itinerante com setas, Home e End) mostra o ícone pela situação, o título, `#n · branch ·` avatar do autor, e os selos: CI (`hp-ci`, os textos do selo do cabeçalho), revisão (`hp-review`, `reviewBadge`) e os avatares de quem revisa (`hp-avatars`). Abaixo de 600 px de lista, os selos descem para baixo do título.
- **Detalhe** (`hp-detail`): "PR #n", **Abrir no GitHub** e copiar o link (ícone), o título, branches · autor · atualizado · conflito com a base; **Revisões** (`hp-reviewers`, cada um com o selo de `REVIEW_KEY`) e **Checks · todos passaram / N falharam / rodando** (`hp-checks`, com a duração de `shortDuration` e **Log**).
- **Dados novos** (worker): `ChangeRequest.requested` (quem foi chamado, da própria listagem), `HostingInfo.login` (`GET /user`, com ETag) e `getChangeRequestReview(repo, n)`: revisores (`githubReviewers`/`gitlabReviewers`), o resumo e o conflito, para cada aberto, em segundo plano (3 por vez, como o CI).
- **Testes:** `ferramentas-prs-ci.mjs` (22 verificações, contra um GitHub simulado): os selos de CI e de revisão e os avatares, o detalhe com revisões, conflito e checks com duração, o teclado, Meus e Para eu revisar, Mergeados, copiar o link, criar e voltar, a coluna única quando estreito e o tema claro. `hosting.test.ts`: `requested`, `login` e as revisões no GitHub e no GitLab.

![PRs e CI, antes e depois](media/interface/prs-estilo-escuro.gif)

Tema claro: [antes e depois](media/interface/prs-estilo-claro.gif).

## Stash e Arquivo no estilo novo (#415, parte 2)

- **Stash** (`StashPanel.vue`): o topo tem o título, a explicação, *Recuperar apagado…* e **Guardar alterações**, que abre o formulário de guardar (aberto sozinho quando não há stash e há alterações). Embaixo, os cartões (`stash-item`: ícone, nome, `stash@{n}` · branch · idade, e o aviso `stash-old` de mais de 30 dias numa faixa amarela) e o detalhe numa caixa (`stash-detail`). No detalhe, o nome e as ações: **Aplicar** (a única sólida; some do azul enquanto o formulário de guardar está aberto), **Aplicar e remover**, **Nova branch** (campo no próprio detalhe; antes só existia na prévia) e os ícones **Renomear** e **Excluir**. A frase "Criado em *branch* *há…*" e "N arquivo(s) · escolha o que trazer" com todos marcados: com parte marcada, Aplicar restaura só esses (`restoreStashFiles`) e *Aplicar e remover* desliga. O diff do primeiro arquivo já vem aberto; cada pedido de diff tem um número e só o último escreve, para duas recargas seguidas não deixarem o diff vazio.
- **Arquivo** (`FilePanel.vue`): o título é o caminho do arquivo (ou "Arquivo"), com a explicação e o seletor à direita. A lista dos commits que mudaram o arquivo (`fp-commits`, com "Versão atual" no topo, avatar, assunto e idade; setas, Home e End) e, ao lado, **Blame | Diff**. O blame é o da versão escolhida (`getBlame` com `rev`, "Como estava em *hash*"); cada trecho começa com avatar, hash e idade, separado por uma linha, e a barra de idade (`fp-age`) vai de forte (o mais novo) a fraca (o mais velho), com a legenda. O código nunca é cortado: a linha cresce e o blame rola para o lado. *Histórico do arquivo* abre direto no Diff do commit mais recente; *Anotar (blame)*, no Blame.
- **Testes:** `ferramentas-stash-arquivo.mjs` (21 verificações): o topo e o formulário fechado; o cartão com ref, branch e idade, e o aviso de antigo; guardar pela tela; o detalhe com a frase, os arquivos marcados e o diff; uma só ação sólida; aplicar só um arquivo; Nova branch; a lista de commits do Arquivo, os trechos do blame e a barra de idade em ordem; o blame numa versão antiga; as setas; o diff pelo hash do trecho; o tema claro.

![Stash e Arquivo, antes e depois](media/interface/stash-arquivo-escuro.gif)

Tema claro: [antes e depois](media/interface/stash-arquivo-claro.gif).

## Ferramentas no estilo novo (#415, parte 1: menu e Operações, com a correção da #402)

- **Menu** (`ToolsView.vue`): cada ferramenta ganhou `icon` em `TOOLS` (histórico, stash, arquivo, saúde, busca, rebase, resoluções, tag, tesoura, pasta, PR, pacote, LFS, versão), com o da escolhida em azul. Os grupos não mudaram.
- **Operações** (`OperationsPanel.vue`): o tipo virou um `GnBadge` com ícone e largura fixa; *mais recente* é um selo (`op-latest`) no lugar da borda azul de `.op--first`, que parecia seleção. A escolha marca o **cartão inteiro** (`.op--on`: borda azul e fundo tingido; `data-selected`), e clicar em qualquer parte do cartão escolhe (os botões continuam com a ação deles). O meta de cada cartão é `data · antes → depois` (`metaOf`), e o mesmo texto vai para o detalhe (`ToolDetail` ganhou `meta` e o slot `badge`).
- **#402, o detalhe no lugar certo:** no lado a lado o detalhe saiu do `position: sticky` (que o prendia no alto, ao lado dos primeiros itens) e começa na altura do item escolhido: `placeDetail` mede o `offsetTop` do cartão (`data-op`) e põe no `margin-top` do detalhe, a cada troca de item, de largura ou de lista. A grade passou a 1,3 fr : 1 fr, e o detalhe tem coluna própria, então nunca cobre um cartão. Estreito, o detalhe continua abrindo dentro do cartão. O `title` nativo do *Desfazer* ficou (o botão desligado não recebe o mouse, e a razão precisa aparecer).
- **Testes:** `ferramentas-operacoes.mjs` (15 verificações): ícones e grupos do menu; o 8º item escolhido com o detalhe dele (mesma data e hashes) na mesma altura e em coluna própria; todo botão dentro do cartão e recebendo o clique (`elementFromPoint`); cartões da mesma largura; *mais recente* com a borda dos outros; ↓ troca o item e o detalhe desce junto; estreito com o detalhe dentro do cartão; tema claro.

![Operações, antes e depois](media/interface/operacoes-escuro.gif)

Tema claro: [antes e depois](media/interface/operacoes-claro.gif).

### O detalhe das Operações abre e fecha (#475)

- **`useListDetail(..., { closable: true })`:** nada fica escolhido de início, nem no lado a lado, e a lista ocupa a largura toda. Um novo `toggle` no mesmo item e `close()` fecham também no lado a lado. Sem a opção (Tags), continua como antes: no lado a lado sempre há um detalhe.
- **Jeitos de fechar:**
  - o **X** do `ToolDetail` (`closable`, `tool-detail-close`, "Fechar o detalhe");
  - o **Esc** no painel, que não age com um diálogo aberto;
  - um novo clique no cartão (`pickCard` alterna);
  - um clique fora do cartão e do detalhe, dentro do painel. Botão, link, campo, menu e diálogo ficam de fora e fazem a ação deles.

  O X e o Esc devolvem o foco ao botão do cartão. O botão leva `aria-expanded` nas duas larguras.
- **Visual:** o detalhe ao lado perdeu a borda azul e a sombra média, que davam cara de popup solto. Agora tem a borda comum e `--gn-shadow-sm`, e quem marca a qual item ele pertence é o cartão escolhido.
- **Testes:**
  - `ferramentas-operacoes.mjs` (24 verificações): nada aberto de início; o X com o foco de volta; o clique real do mouse no espaço vazio do cartão abre e o segundo fecha; Esc; clique fora; clique dentro do detalhe não fecha; o X no estreito e no tema claro.
  - `use-list-detail.test.ts`: os dois modos nas duas larguras.

![Operações: antes (o detalhe preso) e depois (abre e fecha)](media/interface/operacoes-fechar-escuro.gif)

Tema claro: [antes e depois](media/interface/operacoes-fechar-claro.gif).

## Conflitos em três colunas com o resultado no meio (#414)

- **Faixa da operação** (`OperationBanner.vue`, a mesma em todas as visões): "Merge em andamento:" com **origem → destino** em destaque (`op-refs`; o "→" tem o texto "para" para o leitor de tela), a contagem de arquivos (`op-count`, "1 de 3 arquivo(s) resolvido(s)") e os botões por tipo: **Abortar o merge** (`variant="danger"`, com o ícone ×) e **Concluir o merge** (principal, com ✓; desligado enquanto houver conflito, com o motivo na dica). No rebase: *Continuar o rebase*, *Pular* e *Abortar o rebase*. A `RepoView` publica em `ws.ops` o `from` (o rótulo "theirs" dos marcadores do primeiro conflito, por `sideLabels`; guarda o último nome conhecido quando os marcadores somem), o `into` (o branch atual) e `resolved` (`getResolvedConflictFiles`, pedido só durante uma operação).
- **Lista de arquivos** (`MergeView.vue`): título curto "Com conflito" com a contagem num `GnBadge`, **Próximo arquivo** e **Recarregar** viraram `GnIconButton` (`mv-next-file`, `mv-refresh`), cada arquivo com o ícone (aviso ou ✓; o estado "pendente" fica para o leitor de tela) e o resumo numa linha. Embaixo, o quadro **Atalhos** (`mv-shortcuts`, um `dl`): Alt+↑ / Alt+↓, Alt+1, Alt+2, Alt+3, Alt+E e Alt+Enter. O `shortcutLabel` passou a mostrar as setas como símbolo.
- **Três colunas por padrão:** `mergeSideBySide` agora nasce ligado (só `'0'` guardado o desliga); `MIN_SIDE_BY_SIDE` caiu de 980 para 900 px (cabe numa janela de 1320 px com a lista aberta). Em cima, `mr-cols` (grupo nomeado "Colunas: nosso, resultado e deles") com o nome de cada coluna (**Nosso**, **Resultado**, **Deles**), um ponto na cor dela e de onde vem; a grade segue a do `.sp` (três colunas com 26 px entre elas). As cores são `--mr-mine` (azul, `--gn-accent`), `--mr-result` (verde, `--gn-success`) e `--mr-theirs` (roxo, `--gn-merge`); o trecho em conflito leva uma faixa de 3 px na lateral de cada coluna (`box-shadow: inset`), e o resultado de um trecho decidido fica tingido de verde. Dentro do trecho, o rótulo das colunas laterais repete só o nome.
- **Ações embaixo das colunas** (`mr-col-foot`, `role="toolbar"`): **Usar este lado** e **Usar os dois** em Nosso (`mr-foot-mine`, `mr-foot-both-mine`) e em Deles (`mr-foot-theirs`, `mr-foot-both-theirs`, os dois com o deles primeiro), e no resultado a contagem dos trechos e **Editar à mão** (`mr-foot-edit`). Agem sobre o trecho atual e seguem para o próximo pendente, como os atalhos (`chooseCurrent`, `editCurrent`). O cabeçalho de cada trecho ficou com o estado, a sugestão, as linhas em branco e o **Mais** (`mr-sp-more`, `ContextMenu` com `focus-first`) com o resto das escolhas e o atalho de cada uma. A visão em cartões não mudou.
- **Barra do arquivo** em duas linhas: o caminho (`mr-file`), "Conflito k de n", as setas, *Lado a lado / Ignorar espaços / Mostrar invisíveis* e **Abrir no mesclador externo** (o `MergeToolBar` entra pelo slot `tools`, com `inline`); depois *Próximo pendente*, desfazer, refazer, *Em massa*, *Reiniciar arquivo* e **Marcar como resolvido**. Na visão de três colunas a linha "Minha · HEAD / Que chega · …" sai (as colunas já dizem).
- **Atalhos novos:** **Alt+↑** (pendente anterior), **Alt+E** (editar à mão o trecho atual) e **Alt+Enter** (marcar o arquivo como resolvido; só com nada pendente). Os outros (F7, Shift+F7, Alt+↓, Alt+0 a Alt+3, Ctrl+Z/Y) não mudaram.
- **Testes:** `conflitos-tres-colunas.mjs` (45 verificações, git de verdade): merge, rebase e cherry-pick parados por conflito; a faixa (nomes, contagem, Concluir desligado), os nomes e as cores das colunas, a faixa lateral, o rodapé, o quadro de atalhos, e cada conflito resolvido **só pelo teclado** até Concluir (o arquivo gravado e o commit conferidos). Os testes da visão em cartões (`merge-*.mjs`) guardam `sideBySide = '0'`; o `merge-compare.mjs` decide pelo rodapé na visão de três colunas. Cena de mídia `conflitos`.

![Conflitos em três colunas](media/interface/conflitos-escuro.gif)

Tema claro: [GIF](media/interface/conflitos-claro.gif).

## Alterações e painel de commit no estilo novo (#412)

- **Grupos:** `groupEntries` (em `changes.ts`, com teste em `changes-groups.test.ts`) devolve `staged`, `unstaged` e `untracked`, na ordem de `CHANGE_GROUPS`: **No commit** (algo no stage, inclusive o parcial, que leva a marca), **Fora do commit** (acompanhado pelo Git, nada no stage) e **Novos**. A navegação do diff (`ordered` no `RepoView`) segue a mesma ordem. Arrastar para *No commit* inclui; para os outros dois, tira do commit (o Git decide em qual cai). O título do grupo é um botão que recolhe (`aria-expanded`); o botão do meio ou o direito abrem o menu do grupo, que tem *Incluir todos* e *Tirar do commit*, no lugar da caixa que o cabeçalho tinha. Cada linha tem a caixa (com nome para o leitor de tela: "Incluir src/a.ts no commit") e a letra tingida (`GnStatusLetter`); o nome fica na cor do texto.
- **Rodapé da lista:** **Incluir tudo** (o que está fora do commit, inteiro ou em parte) e **Descartar** (a seleção ou, sem seleção, o arquivo aberto), que emite `discard` e passa pela mesma confirmação do menu (`askDiscard`). A lista rola sozinha (`.tree__list`); o rodapé fica fixo.
- **Barra do diff:** uma linha só, com a letra, o caminho (reticências; a dica traz o estado), **+/−** (no lado a lado vêm do `SideBySideDiff`; no unificado, `diffStats` conta as linhas do patch), a marca *parcial* e, quando não é *Tudo*, o que está sendo comparado. **Lado a lado | Unificado** é um `GnSegmented` com ícones: a opção ganhou `icon` (o `label` vira o `aria-label` e a dica). O **···** (`diff-more`) abre um `ContextMenu` com `focus-first`: onde se está ("arquivo 2 de 4 · diferença 1 de 2"), os quatro comandos de navegação com o atalho, *O que comparar* (três itens de marcar) e *Recolher inalteradas*. Os atalhos (F7, Shift+F7, Alt+←/→) e a paleta não mudaram. Abaixo de 520 px saem o +/− e a origem.
- **Tom do diff:** linhas adicionadas e removidas com 14% da cor (o mesmo fundo que o `button-tones.test.ts` confere para o texto `--gn-diff-add-text`/`--gn-diff-del-text` a 4,5:1). No lado a lado, a linha alterada fica vermelha no lado antigo e verde no novo (antes era azul), e o destaque da diferença atual caiu para 18%, para não cobrir o tom.
- **Painel de commit:** "Novo commit" com o selo da política (`commit-policy`): verde quando vale a do time, neutro senão; o clique abre as regras (o que era a caixa *Política do time ativa* foi para dentro dele, e o texto completo, "Política do time Pagamentos ativa", é o `aria-label` do selo). Escopo e ticket lado a lado (o "opcional" virou o placeholder), o contador "30 de 50" embaixo do título (ligado ao campo por `aria-describedby`), *Breaking changes* e a pré-visualização num `details` (abre sozinho se houver breaking change). Assinar (com o formato: GPG, SSH, X.509), emendar e fixup ficam juntos antes dos botões. **Commit (N arquivos)** é o principal (azul sólido); **Commit e push** (`commit-push`, Ctrl+Shift+Enter) faz o commit e chama o `doPush` do `SyncButton` (o `committed` leva `push`); emendando ou em fixup ele fica desligado. Os botões ficam presos ao pé do painel (`position: sticky`).
- **Testes de interface:** `button-tones.mjs` (o botão principal azul, o secundário, o seletor só com ícone e o ···), `repo-cabecalho.mjs` (a barra do diff compacta e larga), `skeleton.mjs` (três grupos e o rodapé). Cena de mídia `alteracoes`.

![Alterações e painel de commit, antes e depois da #412](media/interface/alteracoes-escuro.gif)

Tema claro: [antes e depois](media/interface/alteracoes-claro.gif).

## Barra lateral do repositório e cabeçalho refeito (#411)

- **Onde está:** `components/RepoSidebar.vue` (a barra), montada em `CoreInterface.vue` ao lado de `.core__views`, abaixo das abas de visão. As contas ficam em `repo-sidebar-core.ts`, com teste: `sidebarRows` (as linhas de cada seção: a atual primeiro, ↑↓ nas locais, tags das mais novas, worktree pelo nome da pasta), `sidebarSections` (filtro em todas as seções, contagem do total, limite de 30 com "Mostrar mais"), `parseSidebarPrefs` (o que fica no `localStorage`, campo a campo) e `RAIL_BELOW`.
- **Ações de branch num lugar só:** a barra não repete as regras do seletor. Ela pede pela store (`ws.requestBranch(repo, ação, nome, kind)`, que vira `ws.branchRequest`), e o `BranchPicker` daquele repositório executa com as mesmas confirmações, diálogos, avisos e caminho até os conflitos. Só a confirmação "há alterações, trocar mesmo?" é da barra (ela lê `getRepoSummary` antes). Renomear é novo: `renameBranch` no `git-core` (`git branch -m`, com nome validado e recusa de nome repetido), canal `renameBranch` e o modo `rename` do `BranchDialog`.
- **Acessibilidade:** `nav` com nome; cada seção é um `section` com o título num `h3` (o botão do título tem `aria-expanded`); a contagem tem `aria-label` ("4 itens"). As linhas são `GnButton` com `aria-current` na atual e foco itinerante (um ponto no Tab, setas, Home, End; Shift+F10 ou a tecla de menu abrem o menu). A borda é um `role="separator"` com `aria-valuenow`, que muda com as setas. Dobrada, cada ícone tem o nome e a contagem no `aria-label`.
- **Largura:** a barra mede o pai (`.core__body`, cuja largura não depende dela) e, abaixo de `RAIL_BELOW`, fica só com os ícones sem mexer na preferência; abaixo de `HIDE_BELOW` some (`.rsb--gone`). Na visão de conflitos ela não aparece (`v-show` em `CoreInterface.vue`): a de três colunas precisa da largura toda. Com ela, dois limites de `width-core.ts` mudaram: `GRAPH_LIMITS.compact` foi para 1260 (o escopo "· todas as branches" só aparece quando a barra do Histórico cabe numa linha; senão a lista pularia quando o contador muda) e `DETAIL_LIMITS.compact` para 860 (Tags e Operações continuam lado a lado a 1500 px). Por isso a barra do Histórico perdeu o nome do repositório (está no cabeçalho comum) e o "· todas as branches" saiu da faixa compacta (`.gv__scope`): a 1280 px, com a barra aberta, ela continua numa linha.
- **Cabeçalho:** o `RepoView` desenha o cabeçalho e o leva por `Teleport` até `.core__rhead` (em `CoreInterface.vue`), acima das abas, e por isso o `RepoView` agora monta sempre. Pull, Push e Fetch chamam os métodos que o `SyncButton` expõe (`doUpdate('ff')`, `doPush`, `doFetch`); Stash chama `createStash` com os arquivos novos. Copiar o caminho e Abrir a pasta foram para o **⋯ Mais ações**, que fica sempre à mostra; abaixo de 800 px recebe também Pull, Push, Fetch e Stash.
- **Seletor de branch:** a linha continua sendo o botão `.bp__row` só com o nome (os testes leem `innerText`); a data, o "atual" e as ações (`.bp__acts`: **Trocar** e **⋯**, fora do Tab, porque o teclado já tem Enter e o menu) são irmãos dentro de `.bp__line`. "Nova branch" e "Limpar mergeadas" estão no rodapé fixo (`.bp__foot`).
- **Testes de interface:** `repo-lateral.mjs` (seções, filtro, trocar com e sem alterações, renomear pelo menu, tag e stash, teclado, largura e dobra lembradas, janela estreita, cabeçalho e Histórico a 1280 px, seletor, tema claro em inglês). `repo-cabecalho.mjs` foi refeito para o cabeçalho novo. `lib.mjs` ganhou `reloadRepo` (Recarregar pelo menu) e `repoPathOf` (o caminho, pela dica do nome), para os testes não dependerem de onde cada controle mora.

![Barra lateral e cabeçalho, antes e depois da #411](media/interface/repo-lateral-escuro.gif)

Tema claro: [antes e depois](media/interface/repo-lateral-claro.gif).

## Cores, espaços e escala de texto (#405)

A base do redesenho (marco 16). Tudo em `apps/ui-kit/src/styles/tokens.scss`, nos dois temas. **Nenhuma tela escreve cor literal:** hex, `rgb()`/`rgba()` de cor e a reserva de `var(--gn-x, #hex)` reprovam no `ui-conventions.test.ts`. Tom mais fraco de uma cor é `color-mix(in srgb, var(--gn-<tom>) N%, transparent)`.

![Tela inicial e do repositório, antes e depois da #405](media/interface/fundamentos-escuro.gif)

Tema claro: [antes e depois](media/interface/fundamentos-claro.gif).

**Camadas, da mais funda à mais alta**

| Token | Escuro | Claro | Onde |
|---|---|---|---|
| `--gn-chrome` | `#111215` | `#e9ecf0` | moldura: faixa de abas, barras laterais de ícones |
| `--gn-bg` | `#16171b` | `#f4f5f7` | fundo da área de trabalho |
| `--gn-surface` | `#1a1c21` | `#ffffff` | painel |
| `--gn-surface-2` | `#22252b` | `#f3f4f7` | elevado: botão, cartão, campo |
| `--gn-hover` / `--gn-press` | `#2a2e35` / `#30343c` | `#e9ecf1` / `#dfe3e9` | mouse em cima / pressionado |
| `--gn-border` / `--gn-divider` | `#363b44` / `#262a31` | `#d1d6de` / `#e3e6eb` | contorno de controle / linha que só separa |

**Texto e tons**

- **Texto em três níveis:** `--gn-text` (principal), `--gn-text-2` (secundário) e `--gn-muted` (rótulo de grupo, detalhe). Os três passam de 4,5:1 em **todas** as camadas acima.
- **Tons:** `--gn-accent` (azul), `--gn-success`, `--gn-warn`, `--gn-danger`, `--gn-merge` (roxo: merge, renomeado) e `--gn-teal`. Fundo sólido de azul é `--gn-accent-solid` com texto `--gn-on-accent`; nos outros tons, `--gn-on-success|warn|danger`.
- **Texto sobre fundo tingido** (selo, letra de status, aviso): `--gn-t-accent`, `--gn-t-green`, `--gn-t-amber`, `--gn-t-red`, `--gn-t-purple` e `--gn-t-teal`, sobre `color-mix(in srgb, var(--gn-<tom>) 16%, <camada>)`. No claro eles são o tom escurecido: o tom puro não passa de 4,5:1 no fundo tingido dele.

**Espaços, linhas e texto**

| Tipo | Tokens |
|---|---|
| Espaço | `--gn-space-1` a `--gn-space-5`: 4, 8, 12, 16 e 24 px |
| Altura de linha | `--gn-row` 28 px (listas), `--gn-row-lg` 32 px (cartões e menus) |
| Título da tela | `--gn-fs-title` 22 px / 700, classe `.gn-type-title` |
| Seção e diálogo | `--gn-fs-section` 14 px / 600, `.gn-type-section` |
| Texto | `--gn-fs-body` 12,5 px / 400, `.gn-type-body` (o corpo do app) |
| Rótulo | `--gn-fs-label` 12 px / 500, `.gn-type-label` |
| Grupo | `--gn-fs-group` 10,5 px / 600, maiúsculas, `.gn-type-group` |
| Detalhe | `--gn-fs-detail` 11 px / 400, `.gn-type-detail` |

- **Contraste conferido por teste:** `apps/ui-kit/test/palette.test.ts` mede cada par texto/fundo (WCAG 2.x) nos dois temas, a ordem das camadas e os valores de espaço, linha e escala. Mudar um token sem conferir reprova.
- **O que ainda não usa os tokens novos:** os espaços e alturas das telas existentes continuam com os valores de antes. Eles passam para `--gn-space-*` e `--gn-row*` à medida que cada componente e tela é redesenhado nas próximas issues do marco 16.
- **Fora da regra de cor, de propósito:** as cores das linhas do grafo (`graph-core.ts`, uma paleta por tema) e as do confete são dados, não estilo de tela; e a cor da janela antes de a interface carregar (`main.ts`, `shared/title-bar.ts`) é o `--gn-bg` escrito em hex, porque o Electron não lê CSS.

## Cor dos botões

A cor tem significado, não é enfeite. Sólido = a ação que a pessoa veio fazer **nesta tela** (uma por área); o contorno colorido diz o que a ação é.

| Contexto | Como | Exemplos |
|---|---|---|
| Ação principal | `variant="primary"` (azul) | Adicionar repositório…, Conectar, Carregar commits, Criar tag |
| Navegar, consultar | `tone="accent"` | Histórico, Ferramentas, Abrir (linha da lista), Pesquisar |
| Confirmar, concluir | `tone="success"` (sólido ou contorno) | Commit, Marcar como resolvido, Criar PR, Continuar (rebase) |
| Atenção, em andamento, reescreve histórico | `tone="warn"` | Conflitos, Executar rebase…, Pular commit, Desfazer |
| Destrutivo | `tone="danger"` | Excluir, Abortar rebase, Desconectar, Remover |
| O resto | sem `variant` nem `tone` | **Recarregar**, Cancelar, Fechar, Ours/Theirs |

- **Lista com N linhas:** nunca sólido (20 repositórios não podem ter 20 botões azuis chamando atenção). Use contorno, ou `variant="ghost"` com `tone` para o leve colorido (texto na cor do tom, sem fundo nem borda até o hover). O "Remover" de cada linha é `GnIconButton` leve vermelho.
- **"Recarregar" é neutro** em todas as telas: a mesma ação tem a mesma aparência.
- **"Fetch" é o fetch** e **"Pesquisar"** é a pesquisa de texto. "Buscar" não quer mais dizer fetch (ver "Os nomes na tela").
- **Contraste:** o azul sólido usa `--gn-accent-solid` (texto branco com 4,5:1) e **escurece** no hover. O azul de bordas, links e foco continua `--gn-accent`. O teste do ui-kit confere o contraste de todos os tons.

## Botões, selos, campos e abas (#406)

![Antes e depois do kit, tema escuro](media/interface/kit-escuro.gif)

**Quatro tipos.** Todo botão é um destes; o tipo sai em `data-kind` (os testes leem dali):

| Tipo | Como | Quando |
|---|---|---|
| Principal | `variant="primary"` | a ação que a pessoa veio fazer nesta tela (uma por área) |
| Secundário | sem `variant` | o resto das ações: sem fundo, borda clara |
| Discreto | `variant="ghost"` | apoio, repetido em listas e barras: sem fundo nem borda até o mouse chegar |
| Perigo | `variant="danger"` | o que apaga ou desfaz sem volta: vermelho tingido |

**Cinco estados**, iguais em todos os tipos: **normal**; **mouse em cima**, que clareia o fundo (`--gn-hover`) e **nunca** troca a borda por azul; **pressionado**, um degrau a mais (`--gn-press`; no principal, uma sombra interna); **foco do teclado**, anel azul de 2 px só no `:focus-visible`; **desligado**, esmaecido e sem cursor de clique. O azul fica para o foco, a seleção e a ação principal.

- **Tamanhos:** 24, 28 (padrão) e 32 px. O botão só de ícone é quadrado. Ação com variações é o `GnSplitButton` (o botão de sincronizar usa).
- **Selos:** fundo tingido a 16% e sem borda; o texto vem do token de texto do tom (`--gn-t-*`), que passa de 4,5:1 sobre o tingido. Letra de estado de arquivo é o `GnStatusLetter`.
- **Filtros são chips, não botões:** liga/desliga é o `GnChip` (azul tingido quando ligado, nunca o sólido), com a contagem dentro. Filtro aplicado com × também é o `GnChip` (`remove-label`). Vale para as opções de liga/desliga (Na seleção, Manter maiúsculas, Lado a lado, Linha em branco).
- **Campos:** borda clara em repouso, azul no foco (com o anel `--gn-ring`) e vermelha com `aria-invalid="true"`, com o motivo embaixo ligado por `aria-describedby`. O `GnField` faz as ligações. A caixa de marcar é a nativa, no azul dos botões principais.
- **Abas e segmentado:** a aba escolhida tem só o sublinhado azul de 2 px; o segmentado põe a opção escolhida em relevo sobre o trilho.
- **Menus e dicas:** o item do menu clareia com o mouse (nada de azul sólido); o destrutivo é vermelho tingido. Raio e sombra pelos tokens de elevação.

![Antes e depois do kit, tema claro](media/interface/kit-claro.gif)

## Ícones nos botões

Ícone em todos os botões pesa; em poucos, melhora. Regra:

- **Só ícone** (navegação, fechar, reordenar, histórico/blame): sempre `GnIconButton`, com `label`.
- **Confirma ou destrói** (verde e vermelho): ícone à esquerda do texto (`check`, `x`, `trash`), para a cor não ser a única pista. No máximo um de cada lado por barra.
- **Reescreve histórico, irreversível:** o ícone `alert` só no botão sólido âmbar.
- **Texto de rotina** (Atualizar, Abrir, Cancelar): sem ícone.
- **Lista repetida:** texto nas ações comuns; só ícone na destrutiva.

## Navegação e seletores

- Pares de navegação (arquivo anterior/próximo, diferença anterior/próxima) são `GnButtonGroup` com dois `GnIconButton`, **cada contador junto do seu par**, em neutro.
- Seletor de visão (uma entre poucas) é `GnSegmented`, nunca botões com CSS próprio. A escolhida fica em relevo, nunca no azul sólido, para não parecer a ação principal.
- Filtro de liga/desliga é `GnChip`, nunca `GnButton` com `aria-pressed`.

## Tipografia

A fonte do app é a **JetBrains Mono** (v2.304, licença OFL 1.1), embutida: funciona sem internet e fica igual em todos os sistemas. Ninguém escreve nome de fonte nas telas: tudo vem de token, em `apps/ui-kit/src/styles/tokens.scss`.

| Token | O que é |
|---|---|
| `--gn-font-jetbrains` | A JetBrains Mono (com reserva monoespaçada) |
| `--gn-font-sans` | "Sistema" na interface: `Segoe UI`, `system-ui`... (a fonte de antes) |
| `--gn-font-mono-system` | "Sistema" no código: `ui-monospace`, `Cascadia Code`, `Consolas`... |
| `--gn-font-ui` | A fonte que vale agora na interface (do corpo do texto) |
| `--gn-font-code` | A fonte que vale agora no código (`pre`, `code`, `kbd`, `samp`, editor, diff) |
| `--gn-mono` | **Apelido** de `--gn-font-code`; os usos antigos continuam valendo |
| `--gn-font-size`, `--gn-line` | Tamanho e altura de linha do corpo (12,5px, o texto da escala, e 1,5; em "Sistema" voltam a 13px e 1,45) |
| `--gn-ligatures` | `none` (padrão) ou `normal`: as ligaduras (`!==`, `=>`) vêm **desligadas**, para o diff mostrar exatamente o que foi digitado |

- **Pesos disponíveis: 400, 500, 600 e 700, sem itálico.** `font-synthesis: none` impede o navegador de inventar negrito ou itálico: não use `font-weight` fora desses quatro nem `font-style: italic` esperando uma face.
- **Preferências:** a pessoa escolhe a fonte da interface, a do código e as ligaduras na página de configurações (Ctrl+, ) ou pela paleta. A escolha vira os atributos `data-font-ui`, `data-font-code` (`jetbrains` ou `system`) e `data-ligatures` (`off` ou `on`) no `<html>`, que os tokens usam, e fica guardada em `gitnexus.fontUi`, `gitnexus.fontCode` e `gitnexus.ligatures` (o padrão não guarda chave). O código está em `renderer/font.ts` (reativo) e `renderer/font-core.ts` (puro).
- **Central de Configurações (nova preferência):** a página (`views/SettingsView.vue`, ver #420 acima) tem um menu lateral (`tablist` vertical) com uma seção por arquivo em `components/settings/`. Para acrescentar uma opção: (1) ponha o campo na seção certa dentro de um elemento com `data-setting="id"` (a busca e a abertura direta levam o foco até ele); (2) registre-a em `SETTINGS_INDEX` (`settings-core.ts`) com o texto e os **sinônimos em pt-BR e en**; (3) se for do Git, use `getGitConfig`/`setGitConfig` (lista fechada de chaves em `git-config-pure.ts`, validada na interface e no processo que grava) e nunca um arquivo paralelo; se for do app, uma chave nova em `PREF_KEYS` para entrar na exportação; (4) textos em `pt-BR.ts` **e** `en.ts`. Outras telas apontam para cá com `settings.open('git', 'git-sign')`. Os atalhos de comando são remapeáveis (`commands.shortcutOf`): um comando novo ganha a linha na seção Atalhos sozinho.
- **Texto de código num componente:** `font-family: var(--gn-mono);` (ou `var(--gn-font-code)`). Texto comum herda do corpo: não declare nada. No editor (CodeMirror), `fontFamily: 'var(--gn-mono)'`; ele re-mede os caracteres quando a fonte muda (`fontRevision`).
- **O que não fazer:** família literal (`'Segoe UI'`, `Consolas`, `monospace`), fonte de CDN (Google Fonts etc.: o app funciona offline), `@font-face` fora de `apps/ui-kit/src/styles/fonts.scss`, `font-weight` que não exista, ligaduras ou `font-feature-settings` literais (só pelo `--gn-ligatures`).
- **Regra do marco da fonte:** a fonte **não muda cor nem estrutura**; a revisão de layout com a fonte larga está no detector `ui-tests/tests/layout-font.mjs`.

## Movimento

Toda duração de `transition`/`animation` vem de um token de `apps/ui-kit/src/styles/tokens.scss`, nunca de um valor fixo (`0.2s`, `120ms`):

| Token | Uso |
|---|---|
| `--gn-motion-fast` (120 ms) | hover, borda, seta que gira |
| `--gn-motion-base` (140 ms) | entrada de overlays, barras de progresso (`--gn-enter` é apelido dele) |
| `--gn-motion-slow` (200 ms) | barras largas |
| `--gn-motion-loop` (1,1 s) | uma volta de indicador de progresso sem fim |

- **Movimento reduzido** vale quando o sistema pede (`prefers-reduced-motion: reduce`) ou quando a opção *Movimento* das Configurações (Aparência) está em *Reduzido* (`data-reduced-motion="true"` no `<html>`). *Normal* mantém o movimento mesmo com o sistema pedindo menos. *Sistema* (padrão) acompanha o sistema. As durações caem para 0,01 ms (não 0: o evento de fim da animação ainda dispara) e os indicadores sem fim leem `--gn-ind-width` e `--gn-ind-opacity` para ficarem cheios e esmaecidos, ainda legíveis.
- **Em componente:** `transition: opacity var(--gn-motion-fast) ease;`. Não escreva `@media (prefers-reduced-motion)` nem `scroll-behavior: smooth` no componente: só o `tokens.scss` fala com a media query.
- **Em TypeScript** (o que não é CSS, como a chuva de confete): `isReducedMotion(motionPref.value, systemReduces)` de `renderer/motion-core`.
- `apps/studio/test/ui-conventions.test.ts` (bloco `movimento`) reprova duração fixa, `prefers-reduced-motion` fora do `tokens.scss` e `backdrop-filter`.

### Transições do Vue (#328)

As classes ficam no `tokens.scss`. Todas usam os mesmos keyframes (`gn-move-in` e `gn-move-out`), duram `--gn-motion-base` e só mexem em `opacity` e `transform`.

| Nome | Onde | O que faz | O pai precisa de |
|---|---|---|---|
| `gn-view` | troca de visão (`CoreInterface.vue`) | uma visão some enquanto a outra aparece, com 4 px de deslize | `position: relative` e `overflow: hidden` |
| `gn-slide` | faixa de operação (`RepoOperationBar.vue`) | desce de cima e sobe ao sair | `overflow: clip` |
| `gn-list` | avisos (`RepoView.vue`, com `<TransitionGroup>`) e avisos curtos | entra e sai; os outros deslizam até o lugar novo | classe `gn-list`, só na pilha |

- **As visões continuam com `v-show`**: rolagem e estado ficam. O `v-if` da primeira visita fica no `<Transition>`, e o `v-show` fica na `<div>` de dentro. Os dois juntos na mesma `<div>` fariam a animação rodar duas vezes.
- **Sem `mode="out-in"`**: o Histórico não espera a outra visão sair.
- **A altura da faixa não anima**: mudar a altura obriga o navegador a recalcular a tela a cada quadro. O conteúdo abaixo muda de lugar de uma vez.
- **Avisos** (`toasts-core.ts`, a fila única da #421): até 3 na pilha, o mais novo embaixo. No mesmo grupo (um repositório), só o mais novo tem "Desfazer", porque desfazer uma ação antiga apagaria o que veio depois.
- **Testes:** o `run.mjs` abre o navegador com movimento reduzido, então os outros testes não pegam uma animação no meio. O `transicoes.mjs` liga o movimento para testá-lo.
- **Medido com 100 mil commits** (navegador sem janela e sem placa de vídeo; quadro mais lento da troca, mediana de duas execuções):

| Troca | Antes | Com as transições |
|---|---|---|
| abrir o Histórico | 33 e 50 ms | 33 e 50 ms |
| voltar a Alterações | 17 e 17 ms | 33 e 50 ms |

A volta a Alterações ficou mais pesada porque, por 140 ms, o navegador desenha as duas visões.

## Padrão do índice e executável do Git

- **Índice:** um repositório sem escolha própria segue `SearchIndexes.defaults`. A preferência fica no `localStorage` (para exportar), e o worker guarda uma cópia em `search-index/defaults.json`. Leia sempre `r.mode` e `r.limitMB`, nunca `meta.mode` direto.
- **Executável do Git:** só entra por uma janela do sistema e fica em `git-path.json`. De propósito, não é uma preferência: um arquivo importado não pode trocar o programa que o app executa.
- **`core.editor`:** tem lista fechada, porque o Git executa esse valor pelo shell.
- **Commit de prova** (`testSigning`): roda numa pasta temporária e não chama hooks.

## Progresso no ícone do app

- **Na interface:** `startTaskbarTask(nome)` devolve `update(porcentagem)` e `end(falhou)`. Chame `end` num `finally`.
- **No processo principal:** `Taskbar` junta essas tarefas com as do índice e chama `setProgressBar`. Recarregar a tela ou perder o worker limpa as tarefas deles, para a barra nunca ficar presa.
- **O que aparece:** `taskbarProgress` (`shared/taskbar.ts`) decide. É pura e tem teste.
- **Índice:** só a construção conta. A atualização depois de cada mudança é curta e fica em silêncio.

## Densidade e confirmações

- **Densidade:** o `data-density` do `<html>` muda o `--gn-density`. Numa linha nova, use `--gn-gap-row` (menus e listas) ou `--gn-gap-file` (arquivos) no espaço de cima e de baixo. A tela inicial e o Histórico têm a própria densidade.
- **Confirmações:** só entra em `OPTIONAL_CONFIRMS` (`prefs-core.ts`) uma ação que tem volta. Apagar, forçar envio, abortar e reescrever a história perguntam sempre.
- **Zoom:** quem manda é o processo principal. O `zoom.ts` guarda uma cópia, para mostrar e exportar.
- **Inspecionar (#483):** `devtools.ts` guarda a opção (`gitnexus.devTools`, desligada por padrão, entra nas exportadas) e a manda ao processo principal (`setDevTools`) na abertura e a cada troca. O processo principal só atende `openDevTools` e o atalho (`isDevToolsKey`, em `shared/devtools.ts`: Ctrl+Shift+I ou F12; ⌥⌘I no macOS) com ela ligada, e abre o DevTools desanexado. O comando `app.devtools` da paleta tem `when` pela opção. O teste `tests-electron/inspecionar.mjs` confere, na janela real, que o atalho não abre nada desligado e abre ligado (um alvo `devtools://` na porta de depuração).
- **Edição (estável ou beta, #479):** sai da versão (`editionOf`, em `shared/update.ts`) e vale para o canal de atualização: a beta procura só betas, e a estável, só estáveis. O renderer não escolhe canal. O processo principal passa a edição ao preload (`--gn-edition=`, exposto como `api.edition`). A beta é empacotada por `electron-builder.beta.yml`, com outro `appId` e outro nome. Isso separa a pasta de instalação e a de dados, e a primeira abertura copia os dados da estável (`importedFromStable` diz o que fica de fora).

## Ferramentas externas (editor, terminal e mesclador)

- **Regras do comando** (`shared/tool-command.ts`): a interface e o processo principal usam as mesmas. Nada passa pelo shell. Arquivos `.cmd` e `.bat` são recusados, e só `{file}` e `{line}` são aceitos. O mesclador aceita só `{base}`, `{local}`, `{remote}` e `{merged}`.
- **Permissão** (`tool-approvals.ts`): um comando próprio só roda depois que a pessoa aceita numa janela do sistema. A resposta fica em `external-tools.json`, na pasta de dados. Se o texto mudar, o app pergunta de novo.
- **Exportação:** a escolha vai no arquivo exportado, mas a permissão não vai.
- **Programa novo na lista:** acrescente-o em `editorLaunches`, `terminalLaunches` ou `mergeLaunches`, com um `id` só dele.
- **Mesclador** (`merge-tool.ts` do git-core): o programa recebe uma **cópia** das quatro versões, numa pasta temporária. O app não espera o programa fechar, porque vários avisam que fecharam assim que abrem. Quem decide é a pessoa, em **Usar o resultado**.
- **Quando o resultado não vale:** nada foi salvo, ainda há marcadores ou o conflito mudou (por exemplo, o merge foi abortado). Nos três casos o arquivo do repositório não muda.
- **Caminhos:** saem do worker para o processo principal. A interface só diz o repositório e o arquivo.
- **Cópia esquecida:** é apagada 7 dias depois, quando outro conflito é aberto no mesclador.

## Largura de cada parte, não da janela

Uma parte da tela se ajusta pelo espaço que **ela** tem. A janela pode ser larga e o espaço ser pequeno, por causa dos painéis abertos ou do zoom.

- **Como usar:** `useBand(elemento, limites)` (`use-element-width.ts`) devolve `wide`, `compact` ou `narrow`. Ponha o valor em `data-band` e decida o resto no CSS.
- **Limites:** ficam todos em `width-core.ts`. Não use `@media (max-width)` em cabeçalho ou painel.
- **Sem laço:** meça um elemento cuja largura não mude por causa da faixa. O cabeçalho e o corpo servem; um botão que some, não.
- **Barato:** arrastar um divisor muda a largura a cada quadro, mas a tela só se refaz quando a faixa muda.
- **Elemento escondido** (largura 0): guarda a última largura.

| Parte | Compacta abaixo de | Estreita abaixo de | O que muda |
|---|---|---|---|
| Cabeçalho do repositório | 1100 px | 800 px | só ícones; depois, o menu "mais" |
| Painéis de Alterações | 1200 px | 860 px | encolhem antes de esmagar o diff |
| Barra do diff | 760 px | 520 px | some o texto da opção; depois, os contadores |
| Barra do Histórico | 1180 px | 900 px | ícones e nome cortado; depois, menos espaço |

## Listas que carregam (GnSkeleton)

Enquanto uma lista carrega, ela mostra o formato do que vem, no lugar de "Carregando…". O espaço já fica reservado, então nada pula quando os dados chegam.

| `variant` | Para quê | Altura |
|---|---|---|
| `line` | uma linha de texto | a da linha de quem o contém |
| `row` | linhas de lista, com as mesmas colunas (`columns`, `cells`) | `rowHeight` |
| `block` | um retângulo | `rowHeight` |

Quanto espaço cada lista reserva:

| Lista | De onde vem a quantidade |
|---|---|
| Tela inicial | quantos repositórios havia da última vez (`gitnexus.homeCount`) |
| Arquivos de Alterações | o estado que a tela inicial já leu; sem ele, uma linha por grupo |
| Histórico e pesquisa | quantas linhas cabem na área à vista (`rowsThatFit`) |

- **Limite:** se os números de Alterações mudarem entre uma leitura e outra, a lista se ajusta e pode mudar de lugar.
- **Leitor de tela:** o desenho é `aria-hidden`. Quem o usa põe `aria-busy` na lista e um texto com a classe `gn-sr`.
- **Movimento:** um reflexo só, feito com `transform` e `--gn-motion-loop`. Com movimento reduzido ele some e as barras ficam esmaecidas.
- **Carga rápida:** as barras só aparecem depois de 120 ms, para não piscar.
- **Teste:** `skeleton.mjs` segura as respostas e compara a posição de tudo antes e depois. O GIF sai da cena `carregando` do `media.mjs` (`GN_MEDIA_THEME=light` grava o tema claro).

## Barra de título

A janela não usa a barra de título do sistema: os botões de minimizar, maximizar e fechar ficam na mesma faixa das abas (`core__top`), uma só faixa no topo. O processo principal escolhe a moldura (`apps/studio/src/shared/title-bar.ts`, `titleBarMode`) e a passa ao preload; a interface a lê em `api.titleBar` e marca o `<html>` com `data-titlebar`:

| Moldura | Onde | O que acontece |
|---|---|---|
| `overlay` | Windows e Linux | `titleBarStyle: 'hidden'` + `titleBarOverlay`: os botões nativos são desenhados sobre a faixa, à direita, com as cores do tema; a faixa deixa o espaço deles com `env(titlebar-area-*)` |
| `inset` | macOS | `hiddenInset`: o semáforo fica à esquerda e a faixa deixa 78 px para ele |
| `native` | outras plataformas, ou `GITNEXUS_NATIVE_FRAME=1` | moldura padrão do sistema, nada muda |

- **Arrasto:** com `overlay` ou `inset`, `.core__top` é `-webkit-app-region: drag`; abas, botões, campos e seletores são `no-drag` (regra em `CoreInterface.vue`). **Controle novo na faixa** (botão, campo, aba): entra na lista `:is(...)` dessa regra, senão ele não recebe clique. Duplo clique na faixa maximiza (comportamento nativo do sistema).
- **Altura:** a faixa tem `min-height: 43px` (`TITLE_BAR_HEIGHT`) e o overlay usa a mesma altura; com zoom da interface o processo principal ajusta a altura do overlay (`overlayHeight`). Mudou a altura da faixa? Mude a constante junto (o teste confere).
- **Cores:** a interface informa `--gn-bg` e `--gn-text` ao processo principal (`setTitleBar`) a cada troca de tema, e o overlay acompanha na hora. As cores iniciais (`TITLE_BAR_COLORS`) são as dos tokens; o teste confere que continuam iguais.
- **Linux sem suporte a overlay** (alguns gerenciadores de janela): se o ajuste falhar, o erro vai para o `gitnexus-app.log`; para voltar à moldura do sistema, abra o app com `GITNEXUS_NATIVE_FRAME=1`.
- **Testes:** `apps/studio/test/title-bar.test.ts` (regras puras) e `ui-tests/tests/title-bar.mjs` (a interface com a moldura simulada por `?titlebar=overlay|inset` no harness: arrasto, margens, cores do tema). O visual dos botões nativos e o Snap Layouts do Windows 11 só se conferem num Electron real.

## Material da janela

- **Quem decide:** `windowMaterial` (`shared/window-material.ts`), que é pura e tem teste. O processo principal liga o efeito, e a interface põe `data-material="on"` no `<html>`.
- **O que muda:** só a faixa de abas (`.core__top`). O fundo do `body` fica transparente, então tudo abaixo da faixa precisa de fundo próprio.
- **Contraste:** 55 % da cor do tema (`MATERIAL_TINT`) fica por cima do material. O teste faz a conta de 4,5:1 no pior papel de parede do Mica. A vibrancy do macOS não tem essa conta.
- **Botões da janela:** com o efeito, o fundo deles é transparente e deixa ver a faixa.
- **Conferir à mão:** o efeito não aparece no navegador de teste nem na CI. O `material-janela.mjs` confere as cores e a opção com a resposta simulada (`?material=mica`).

## Elevação, camadas e foco

Três níveis de sombra, uma escala de camadas e uma regra de foco, todos em tokens (`apps/ui-kit/src/styles/tokens.scss`), com valor nos dois temas. Sombra é só preto com transparência.

| Nível | Token | Escuro / claro | Onde usar |
|---|---|---|---|
| Grande | `--gn-shadow-lg` | `0 16px 48px`, 55% / 18% | diálogos (`GnDialog`) e paleta de comandos |
| Médio | `--gn-shadow-md` | `0 8px 28px`, 45% / 12% | menu de contexto, menu de codificação, lista do `ComboBox`, painel do `BranchPicker`, popover do `SyncButton` |
| Pequeno | `--gn-shadow-sm` | `0 4px 12px`, 35% / 8% | tooltip e item arrastado no rebase |
| Nenhum | | | linhas de lista, painéis fixos, campos, chips, badges, diff, barra superior e abas: planos, separados só por borda |

- **Fundo de overlay:** `--gn-backdrop` (50% escuro / 32% claro) atrás de diálogos e da paleta. Raios de overlay: `--gn-radius-lg` (10 px) e `--gn-radius-sm` (4 px); `--gn-radius` continua sendo o dos controles.
- **Camadas:** `--gn-z-popover` 1000, `--gn-z-dialog` 1100, `--gn-z-palette` 2000, `--gn-z-tooltip` 2100, `--gn-z-confetti` 3000. A lista do `ComboBox` usa `calc(var(--gn-z-dialog) + 1)` para abrir também de dentro de diálogos; um popover que precisa ficar acima do painel usa `calc(var(--gn-z-popover) + 1)`. Valor de 3 dígitos literal não entra.
- **Foco:** campo de texto ganha borda `--gn-accent` e o anel `--gn-ring` (`box-shadow`); botões e itens usam `outline: 2px solid var(--gn-accent)` no `:focus-visible`.
- **Entrada animada:** `gn-pop-in` para modais (diálogo e paleta) e `gn-fade-in` para o que é ancorado (menus, popovers, tooltip), sempre com a duração `--gn-enter`. Movimento reduzido já está no token (ver "Movimento").
- **Como criar:** diálogo é o `GnDialog` (nunca overlay e caixa refeitos); menu ou popover usa `--gn-shadow-md`, `--gn-radius-lg` e `animation: gn-fade-in var(--gn-enter) ease-out`; dica é o `GnTooltip` (ver "Dicas").
- **O que não fazer:** sombra em linha de lista, painel fixo, campo, chip ou diff; `box-shadow` com desfoque literal; `z-index` de 3 dígitos literal; `rgba(0, 0, 0, …)` como fundo de overlay; `z-index: var(--gn-z-dialog)` fora do `GnDialog`. Livres: `inset …` (indicador interno, como o da aba ativa e o da linha atual), `0 0 0 Npx …` (anel ou contorno) e deslocamento sem desfoque (`0 -2px 0 …`, destino do arraste no rebase).

## Dicas (GnTooltip)

A dica de um elemento é o componente `GnTooltip`, **filho** do elemento descrito (nunca em volta dele) e **sem `title` nativo** no mesmo elemento (a dica apareceria duas vezes):

```vue
<GnIconButton icon="arrow-up" label="Anterior" title="Próxima diferença (F7)" />  <!-- usa o GnTooltip por dentro -->
<button class="tab">... <GnTooltip :text="i.title ?? i.label" /></button>            <!-- uso direto -->
```

- **Comportamento:** abre com o mouse após 500 ms (sem atraso por 300 ms depois de fechar outra) e na hora com o teclado (`:focus-visible`); fecha ao sair, clicar, rolar, girar a roda, com Esc ou ao perder o foco; só uma por vez. Troca de lado perto das bordas da janela.
- **Leitura nos testes:** o pai mantém `data-tooltip` com o texto (mesmo com a dica fechada). Teste de interface lê `el.dataset.tooltip`, não `el.title`.
- **Acessibilidade:** o nome do botão continua sendo o `aria-label`; a dica só entra em `aria-describedby` quando o texto difere dele (por exemplo, quando traz o atalho). Botão só de ícone precisa de `aria-label`.
- **Controle desabilitado:** o pai com `disabled` ou `aria-disabled="true"` não mostra dica (o botão desabilitado nem recebe o mouse). Onde a dica explica **por que** está desabilitado ("Continuar" do merge, "Desfazer" do histórico de operações), o `title` nativo continua, como exceção registrada no teste de convenção.
- **Elemento sem filhos** (`<input>`, `<select>`, `<textarea>`, `<img>`): o `GnTooltip` não cabe dentro; o `title` nativo continua, como exceção registrada. Ponha o `<input>` dentro de um `<label>` com a dica quando o rótulo existir.
- **Texto:** quebras de linha (`\n`) são respeitadas e texto longo sem espaços (caminho, endereço) quebra em vez de estourar a largura máxima (280 px).
- **Onde NÃO vai um `title`:** `<ConfirmDialog :title>` é o título do diálogo, não uma dica; `GnIconButton`, `GnSegmented` (`title` do grupo e de cada opção) e `ComboBox` (`title`) já mostram o `GnTooltip` por dentro.
- **Visual:** `--gn-text` sobre `--gn-surface-2`, `--gn-shadow-sm`, `--gn-radius-sm`, `--gn-z-tooltip`, entrada em fade (`--gn-enter`).

## Campo de pesquisa (GnSearchField) e busca no arquivo

Campo de pesquisa de **texto** (procurar em arquivo, em repositório, na história) é o `GnSearchField`, não um `<input>` solto com três botões ao lado. Filtro de lista curta (branches, codificações) continua sendo um campo simples.

```vue
<GnSearchField v-model="texto" v-model:case-sensitive="aa" v-model:whole-word="ab" v-model:regex="re"
               label="Pesquisar no arquivo" :labels="{ clear, caseSensitive, wholeWord, regex }"
               :error="erroDaRegex" :history="historico" @enter="(voltar) => ir(voltar)" @escape="fechar" />
```

- **Controles dentro do campo:** ✕ (só com texto), `Aa` (diferenciar maiúsculas), `ab` (palavra inteira) e `.*` (expressão regular), botões de 24 px sem borda em repouso. O texto ocupa o que sobra ao lado deles: texto longo **não** passa por baixo dos botões.
- **Ligado não é só cor:** fundo translúcido, borda e **sublinhado**. Cada opção é `aria-pressed`, com `aria-keyshortcuts` e dica (`GnTooltip`) com o **nome e o atalho** ("Palavra inteira (Alt+O)").
- **✕** apaga o texto como uma **edição** do campo (`Ctrl+Z` traz de volta), devolve o foco ao campo e **não** mexe nas opções.
- **Atalhos das opções:** `Alt+C` (caixa), `Alt+O` (palavra inteira), `Alt+X` (regex); no macOS, `⌘+Alt`. Valem pela **tecla física**, e o **AltGr** dos teclados ABNT2/ISO (Ctrl+Alt no Windows, `AltGraph` no Linux) **nunca** é atalho, porque digita caracteres (AltGr+C é "¢" no ABNT2). Regra e testes em `search-field-core.ts`.
- **Erro de regex:** borda de erro, mensagem em `role="alert"` ligada ao campo por `aria-describedby` e `aria-invalid`; a tela passa o texto em `error` (o kit não traduz).
- **Várias linhas:** o campo é um `textarea` de uma linha que **cresce até 4** quando o texto tem quebra de linha (colar um trecho); `Enter` busca, `Shift+Enter` volta, `Esc` fecha, `↑`/`↓` percorrem o histórico (`history`, a mais nova por último).
- **`variant="replace"`:** o campo "Substituir por": só o ✕ (a substituição sempre mantém a caixa do que foi escrito).

A **barra de busca no arquivo** (`FindBar.vue`, dentro do `CodeEditor`) usa o `GnSearchField`: `Ctrl+F` com o foco no editor abre a barra **daquele** arquivo (só leitura também), preenchida pela seleção de uma linha ou pela palavra sob o cursor. Destaca **todas** as ocorrências da parte visível (a atual com contorno mais grosso), mostra "3 de 12" (`10000+` acima do limite), `Enter`/`Shift+Enter` e `F3`/`Ctrl+G` navegam dando a volta (com aviso), "Na seleção" restringe ao trecho selecionado ao abrir, e marcas na lateral mostram onde há ocorrências. O motor é o `@codemirror/search` (`SearchQuery`, em `find-core.ts`); a interface, os textos e a acessibilidade são nossos.

**Substituir** (`Ctrl+H`, `⌘⌥F` no macOS, ou o botão de alternar ao lado do campo): a segunda linha da barra tem o campo "Substituir por" (`GnSearchField variant="replace"`), **Substituir** (troca a ocorrência atual e vai para a próxima; `Enter` no campo faz o mesmo), **Todas** (uma única transação: **um** `Ctrl+Z` desfaz tudo; a contagem é anunciada na região `role="status"`), **Manter caixa**, **Selecionar todas** (`Alt+Enter`; vários cursores, e digitar troca todas) e a **prévia** da ocorrência atual. `Ctrl+Alt+Enter` substitui todas; `Ctrl+D` no editor adiciona a próxima ocorrência, um passo de cada vez. Em editor somente leitura só há busca. A regra de procurar, destacar e substituir é uma só (a `SearchQuery` do editor) e está em `replace-core.ts`:

- **modo texto:** o texto novo é literal; **modo regex:** `$1`..`$99`, `$<nome>`, `$&`, `$$` ou `\$` (cifrão literal), `\n`, `\r`, `\t` e `\\` (grupo que não existe fica literal, como no JavaScript);
- **manter a caixa:** TUDO MAIÚSCULO, minúsculo e Primeira maiúscula do trecho achado passam para o texto novo (foo→bar, Foo→Bar, FOO→BAR); outra mistura fica como digitada;
- **fim de linha do arquivo preservado:** num arquivo CRLF o editor mantém CRLF (antes a primeira edição o trocava por LF) e toda quebra do texto novo entra como CRLF; num arquivo LF, LF.

## A janela de pesquisa (renderer)

Peças do renderer (não do kit: falam com a store e o `api`) que montam o `GnSearchField` e o `GnDialog`:

| Componente | Para quê | Detalhes |
|---|---|---|
| `FindBar.vue` | Barra de pesquisa e substituição **do arquivo** aberto | dentro do `CodeEditor`; `role="search"`, contador `role="status"` ("3 de 12") |
| `SearchWindow.vue` | Janela **Pesquisar no repositório** (`Ctrl+F`, `Ctrl+Shift+F`; `Ctrl+Shift+H` com "Substituir por") | um `GnDialog` com o campo, filtros, a lista de resultados e o arquivo editável embaixo; guarda as preferências em `gitnexus.searchWindow` |
| `SearchFilters.vue` | Painel de filtros da janela (onde, pasta, novos, ignorados, contexto, agrupar) | só o formulário: quem refaz a busca é a janela |
| `SearchRepos.vue` | Painel **Repositórios** da janela: onde pesquisar (os do catálogo do app), atalhos Todos / Abertos nas abas / Só este, os favoritos e os grupos da tela inicial | `v-model` dos ids; os grupos vêm da store `repositories`; `aria-pressed` no atalho que bate com a seleção; contador `role="status"` ("3 de 7 escolhidos") |
| `HistorySearch.vue` | Barra compacta **Buscar na história** do Histórico (#292, uma linha; na #413 ela abre a barra única do histórico e recebe o resto pelo slot `after`): o `GnSearchField` (Aa, ab, .*) e **Buscar** (só quando há o que buscar); os três modos (quando entrou ou saiu, linhas alteradas, mensagem), escopo, autor, período, arquivo ou máscara e seguir renomeações ficam no popover **Opções da busca** (botão de ícone com a contagem; chips removíveis); **Ctrl+F** e **/** focam o campo no Histórico; resumo dispensável; última busca lembrada por repositório; o chip do trecho (`-L`) | só o formulário (`v-model:hits`, `v-model:active`, `v-model:running`); região `role="search"`; contador `role="status"` educado; erro `role="alert"`; o resumo "primeira vez que entrou / última que saiu" são botões; **o selo (entrou +2, saiu −3, mudou −1 +2) é sempre texto**, a cor só reforça |
| `SearchIndexBar.vue` | A linha do **índice de busca** da janela de pesquisa (situação, andamento, proposta "Acelerar as buscas neste repositório?", selo "Busca acelerada") e o diálogo (modo Automático, Sempre ou Nunca, limite de disco, criar, pausar, continuar, reconstruir, apagar) | `role="group"` nomeado; só a **mudança de situação** vai a um `role="status"` (o andamento muda a todo instante e não é anunciado); barra de progresso `role="progressbar"` com `aria-valuenow`; o selo é texto ("Busca acelerada · 2 arquivos conferidos"), não só cor; diálogo modal com o foco em "Fechar" e `Esc` fecha só ele |
| `RepoViewSwitch.vue` | O **seletor de visão** de um repositório (uma aba por repositório): Alterações, Histórico, Ferramentas e Conflitos | `role="tablist"` nomeado, `role="tab"` com `aria-selected`/`aria-controls`, setas, Home e End; só a visão ativa entra na ordem do Tab; a contagem de conflitos é texto ("Conflitos (2)"); cada visão é um `role="tabpanel"` (`aria-labelledby`) montado na primeira visita e mantido com `v-show` |

Regras de acessibilidade que valem para essa tela (e para qualquer lista de resultados parecida), todas cobertas por `search-teclado.mjs` e pelo teste de convenções:

- **Diálogo modal nomeado** (`GnDialog` com `label`), foco inicial no campo (`initial-focus`), foco preso e devolvido a quem abriu. Não use `<dialog>` nativo, `<select>` nem `<datalist>`: listas curtas são o `ComboBox`.
- **Lista virtualizada como `listbox`:** o contêiner tem `role="listbox"`, nome e `tabindex="0"`; **o foco fica no campo** e a opção ativa é `aria-activedescendant` (o `id` de uma linha que **existe no DOM**; linhas de 24 px, só as visíveis montadas). Cada `role="option"` tem `aria-label` com tudo o que a linha diz ("arquivo, linha 12: texto"), porque o trecho destacado quebra o texto em pedaços.
- **`aria-expanded` só onde há lista aberta de verdade** (histórico, filtros): o `GnDialog` entrega o `Esc` ao controle que está expandido. Linha recolhida de arquivo **não** usa `aria-expanded`: o estado vai no nome.
- **Total e contador em região viva educada** (`role="status"` + `aria-live="polite"`): "128 ocorrências em 14 arquivos · 0,2 s" e "3 de 12". Aviso que impede algo (não coube na codificação, arquivo mudou) é `role="alert"`.
- **Nada só por cor:** o trecho achado tem fundo (e na prévia do "substituir" o velho é riscado e o novo é `<ins>`), a linha selecionada tem fundo **e** barra lateral, as opções ligadas do `GnSearchField` têm fundo, borda e sublinhado.
- **Vários repositórios:** cada repositório tem um **cabeçalho** na lista (`role="option"` como as outras linhas, com o nome acessível "Repositório api, 12 ocorrências, concluído"), e o **estado vai em texto** no selo (buscando, concluído, erro, indisponível, sem Git, sem a revisão X), nunca só na cor. O **Parar** de cada repositório é um botão da linha (`tabindex="-1"`, com nome "Parar a busca em api"); o **Parar** geral da janela continua sendo o caminho do teclado. A lista de repositórios vem do catálogo, nunca de um campo de texto.
- **Medir antes de declarar pronto:** `search-window-perf.mjs` (5 mil resultados, rolagem, tarefas longas, 30 mil linhas) e `packages/git-core/test/search-run.test.ts` (20 mil arquivos); a tabela com os tempos está em `docs/USO.md`, seção "Pesquisar no repositório".

## Tela inicial: cartões, ordem e densidade

A lista de repositórios (`views/ConnectionInterface.vue`) tem **um só HTML** para as três densidades (`comfortable`, que a tela chama de **Cartões**, `compact` e `table`); o CSS de `.conn__list--<densidade>` muda o desenho. Quem escreve teste de interface conta com `li.repo`, `strong` (nome) e `.repo__btns button` (o primeiro é **Abrir**) em qualquer densidade.

- **As contas ficam em `home-core.ts`** (sem Vue, com `home-core.test.ts`): `sortRepos`, `filterRepos`, `nextSort`, `parseHomePrefs`. A ordem é estável (empate pelo nome) e o que ainda não tem resumo vai para o fim em qualquer direção. A escolha (ordem, direção, densidade, filtros) fica em `localStorage` (`gitnexus.home`), lida campo a campo: valor desconhecido volta ao padrão.
- **Estado em texto, nunca só cor ou ícone:** selos com texto ("1 alteração", "⚠ 1 conflito", "2 stash", "sem upstream", "em dia"), o indicador de sincronização é um `img` com o texto por extenso, e a lista tem nome acessível. Os filtros são botões com `aria-pressed`; o contador é `role="status"`.
- **Tabela:** o cabeçalho de cada coluna ordenável é um `GnButton` ghost (`aria-description` = ascending/descending). A ordem das colunas no CSS (`order`) difere da ordem do HTML, que lê melhor no cartão.
- **Desempenho com centenas de repositórios:** `content-visibility: auto` em cada cartão (o navegador só desenha o que está na tela), resumo em lotes de 6 (`SUMMARY_CONCURRENCY`) e nenhum processo do Git além do `status` e do `log -1` por repositório (`getRepoSummary` lê `FETCH_HEAD` e o registro do stash direto dos arquivos). `home-200.mjs` mede e grava `medidas-home-200.json`.
- **Menu "mais":** `ContextMenu` com `focus-first` (o foco vai ao primeiro item, as setas, Home e End percorrem, Esc fecha e o foco volta ao botão). `GnSegmented` move o foco junto com a seleção quando se usa as setas. A densidade e a ordem ficam no menu **Exibir** (#410).

## Tela inicial: favoritos e grupos

- **Modelo:** `repo-groups.ts` (git-core), puro e com teste. Cada mudança é uma ação (`favorite`, `create`, `rename`, `delete`, `move`, `assign`, `replace`, `transfer`, `importSets`, `merge`, `restore`).
- **Onde fica:** `repo-groups.json`, na pasta de dados, separado do catálogo. Um arquivo estragado vira `.bad`; um de versão mais nova é lido, mas nunca regravado.
- **Na tela:** `homeSections` divide a lista já filtrada e ordenada. Sem favoritos e na visão **Todos**, há uma seção só e nenhum título: a lista fica como era.
- **Contagem:** um repositório em dois grupos aparece duas vezes, mas conta uma vez no contador.
- **Arrastar:** só a alça **⠿** (`data-testid="home-grip"`) tem `draggable`; o cartão não. `dropAction` (`repo-drag-core.ts`) diz o que muda ao soltar numa seção. Mover usa a ação `transfer`, que tira e põe numa gravação só. Pelo teclado, o caminho é **Grupos…**.
- **Criar um grupo arrastando:** `cardMakesGroup` diz onde soltar sobre um cartão cria um grupo (só em **Todos** e **Sem grupo**). `newGroupAction` monta a ação `create` com os repositórios e, se saíram de um grupo, `from`: tirar de lá e criar é uma gravação só. `freeGroupName` acha o nome livre ("Novo grupo", "Novo grupo 2"…).
- **Durante o arraste:** o que acontece ao soltar aparece no destino e num `role="status"`. A tela só muda depois do `dragstart` (num `setTimeout`), porque mexer nela durante esse evento pode cancelar o arraste no Chromium. A cópia que segue o mouse é um elemento fora da tela, passado ao `setDragImage`.
- **O destino fica fora do Vue:** a moldura, a linha entre grupos e o aviso são desenhados por `paint`, que troca o texto de uma folha de estilo. Se o destino fosse estado do Vue, cada movimento do mouse refaria a lista inteira: com 200 cartões, 80 ms por passo. Assim, fica em um quadro. O destino atual também vai para `data-over`, `data-over-text` e `data-over-side` da tela (os testes leem por aí). `home-200.mjs` mede os passos (`arrastarVinteGrupos`).
- **Pelo teclado:** a alça é um `GnIconButton` com nome ("Mover api. Espaço para pegar"). `dropTargets` (`repo-drag-core.ts`) monta a lista de destinos na ordem da tela; as setas andam nela, Espaço ou Enter solta, Esc e Tab cancelam. Depois de soltar numa seção, o foco volta à alça do repositório no lugar novo.
- **Ordem dos grupos:** a alça do título arrasta o grupo; a metade de cima da seção de baixo põe antes, a de baixo põe depois (`groupMoveIndex`). A ação `moveTo` grava a posição. Pelo teclado, ↑ e ↓ na alça sobem e descem uma posição.
- **Dica de primeira vez:** `gitnexus.groupsTip` no `localStorage`. A semente dos testes de interface a esconde; só `grupos-alca.mjs` a mostra (`gitnexus.testGroupsTip`).
- **Nome com emoji:** `nameLength` e `cutName` (`repo-groups.ts`) contam e cortam por caracteres visíveis com `Intl.Segmenter`: um emoji composto vale 1 e nunca é partido ao meio. Valem ao criar, renomear, ler o arquivo gravado e importar. Nenhum campo de nome usa `maxlength`, que conta em unidades UTF-16: quem confere o limite é o worker, e o motivo volta para a tela. O nome é guardado em NFC: "é" composto e "é" pronto são o mesmo nome.
- **Nome ali mesmo:** o título do grupo vira um campo (`home-group-name`), aberto pelo clique duplo, pelo lápis ou por **Renomear** no menu. Enter e clicar fora salvam (`focusout` do formulário, que ignora o botão de emoji e a lista aberta); Esc cancela. A lista de emojis é um `ContextMenu` com `grid`: as setas andam nas duas direções.
- **Desfazer:** a ação `restore` volta ao estado de antes, mas só se o que está gravado ainda é o de depois do arraste. Se algo mudou nesse meio tempo, nada muda e o app explica. O nome dado ao grupo novo entra no "depois", então Desfazer volta o grupo e o nome juntos. Testes: `repo-groups.test.ts`, `repo-drag-core.test.ts` e `grupos-alca.mjs`.
- **Selecionar:** só conta o que está visível. O que a busca ou um filtro escondeu não é alterado.
- **Exportar e importar:** `repo-groups-file.ts` (git-core) monta, lê e casa; o worker só lê os remotos e grava. O arquivo é tratado como não confiável: os caminhos dele só são **comparados** com repositórios achados aqui, nunca abertos. `remoteKey` tira usuário, senha, porta e parâmetros. `planRepoGroupsImport` não grava; `importRepoGroups` confere o limite de grupos antes de mexer no catálogo. Tela: `RepoGroupsTransfer.vue`; testes: `repo-groups-file.test.ts`, `repo-groups-import.test.ts` (git de verdade) e `grupos-arquivo.mjs`.
- **Worktrees num cartão só:** `worktree-family.ts` (git-core) compara a pasta comum do Git de cada repositório lendo só `.git` e `commondir`, sem processo; cada leitura tem limite de 1,5 s (rede e WSL). A lista espera até 500 ms por isso. `homeRows` (`home-core.ts`) monta os cartões e `rowTargets` diz em quem a ação vale. Testes: `worktree-family.test.ts` (git de verdade) e `worktrees-cartao.mjs`.
- **Ações em lote:** `batch.ts` (git-core) faz o plano de um repositório (só lê) e o executa; a prévia e a execução usam os mesmos argumentos, e o plano é refeito na hora de rodar. `batch-runner.ts` (worker) é puro: concorrência, fila, parar, e um `batchItem` por mudança. Ação que publica traz `publishes` no plano (a tela pede confirmação com a lista) e, ao rodar, um `ls-remote` antes de criar qualquer coisa: o nome não pode existir no servidor. Repetir um envio que falhou só envia, e só se a branch ou a tag está no mesmo commit (`lote-publicar.mjs`). A consulta é uma lista fechada (`QUERY_ARGS`): nenhum texto da pessoa chega ao Git. Credenciais: cada lote abre uma sessão na ponte (`AskpassSession`, em `askpass.ts`), com um token por comando; a resposta a uma pergunta idêntica só vale para os outros depois que o comando que perguntou termina sem recusa do servidor (`askpass-session.test.ts`, `lote-consultas.mjs`). Worktrees do mesmo repositório rodam um depois do outro. `batch-pure.ts` monta os relatórios (o CSV não deixa a planilha executar fórmulas). Tela: `BatchDialog.vue`. Testes: `lote.test.ts`, `lote-git.test.ts` (git de verdade) e `lote.mjs`.
- **Conjuntos antigos da pesquisa:** `loadGroups` (store) os transforma em grupos com `importSets` e só então limpa `gitnexus.searchRepoSets`. Repetir não duplica. O que não coube no limite fica guardado para a próxima abertura (`saved-sets.test.ts`).
- **Desempenho:** `home-200.mjs` mede a rolagem e a busca com 200 repositórios e 20 grupos.

## Saúde do repositório

- **Medir:** `health.ts` (git-core) lê `count-objects`, `rev-list --count --all`, `ls-tree` e o tamanho da pasta `.git`. Só lê, e para por `AbortSignal` (a pessoa ou 60 s).
- **Otimizar:** `git gc --no-prune`, com todos os prazos de validade em `never`: compacta e não apaga nada. Com `killTree`, parar encerra também os filhos do `gc`. O Git não informa a porcentagem, por isso a tela mostra o tempo.
- **Dicas:** `health-tips.ts` olha (só lê) e muda as opções. Desligar a manutenção usa `unregister`, porque `maintenance stop` pararia a de todos os repositórios. Um `core.fsmonitor` que aponta para um programa da pessoa não é trocado. Nos testes, a configuração global e o agendador são de mentira (`GIT_CONFIG_GLOBAL` e `GIT_TEST_MAINT_SCHEDULER`); o teste de interface sempre cancela a manutenção. Testes: `saude-dicas.test.ts` e `saude-dicas.mjs`.
- **Arquivos grandes:** `health-big.ts` lê `cat-file --batch-all-objects` em fluxo, guarda só os maiores e descarta o que nenhuma branch ou tag alcança. Quem trouxe cada um sai de uma passada de `git log` só nos caminhos deles. `filterRepoCommand` (só para copiar) recusa nomes que um terminal possa interpretar. Testes: `saude-grandes.test.ts` e `saude-grandes.mjs`.
- **Guardar:** `health-store.ts` (worker) grava a última medida em `health.json` e só deixa uma coisa por vez em cada repositório. Ler a medida não chama o Git.
- **Tela inicial:** `getHealthOverview` devolve um resumo (`HealthBrief`) só de quem já foi medido, sem chamar o Git. `familyHealth` (`home-core.ts`) usa a medida mais nova entre worktrees do mesmo repositório. As ordens `size` e `gain` e o filtro `optimize` deixam quem não foi analisado no fim ou de fora. O tamanho só aparece no cartão com essas ordens; o selo "vale otimizar" é um botão que abre a ferramenta.
- **Em lote:** as ações `analyze` e `optimize` usam o mesmo plano de `batch.ts` (otimizar fica de fora se já está compacto ou com uma operação em andamento), mas rodam pelo `health-store` (`runHealthBatch` em `handlers.ts`). Otimizar roda um por vez e analisar, dois. O segundo worktree do mesmo `.git` fica de fora já na prévia. Ao contrário das outras ações, **Parar** interrompe também quem está rodando (`HealthStopped` vira `stopped`; o tempo-limite vira falha). Testes: `saude-lote.test.ts` (git de verdade) e `saude-inicio.mjs`.
- **Testes:** `saude.test.ts` (git de verdade, inclusive objetos com cara de um ano atrás) e `saude.mjs`.

## Ferramentas: menu lateral com grupos

`views/ToolsView.vue` tem o mesmo desenho do menu das Configurações: um `tablist` **vertical** (`aria-orientation="vertical"`) com `role="group"` por grupo, `role="tab"` por ferramenta e só a ativa no Tab (as setas, Home e End percorrem e trocam a ferramenta; o botão "Mais ferramentas" entra na ordem das setas). O painel é o `role="tabpanel"` `#tools-panel`, com o nome da ferramenta.

- **Dados do repositório:** `getToolsUsage(repoPath)` (git-core, `tools-usage.ts`) responde `{ lfs, submodules, submodulesPending, stash }` sem rede: lê o `.gitattributes` da raiz (e, se ela não decide, pergunta ao Git pelos de subpastas), o `.gitmodules` e o registro do stash; só consulta `git submodule status` quando há submódulos. A visão recarrega quando `ws.versions[repo]` muda, como os painéis.
- **Ferramenta opcional** (`optional: 'lfs' | 'submodules'` em `TOOLS`): sem uso, vai para o grupo recolhido "Mais ferramentas" (`gitnexus.toolsMore`); se for a ferramenta atual ou chegar por `ws.openTools`, o grupo abre. Sem a resposta do `getToolsUsage`, ficam recolhidas (e ao alcance).
- **Lembrança:** `gitnexus.toolsSection.<repoId>` (cai na chave global antiga se não houver).
- **Nomes longos quebram em duas linhas** no menu; nada de reticências. O painel tem largura de leitura (`.tools__panel`, 1280 px).
- Teste de interface: `ferramentas-grupos.mjs` (os painéis individuais seguem nos seus testes, que abrem pela paleta).

## Lista com detalhe (Ferramentas)

- **Como usar:** `useListDetail(itens, chave, raiz)` cuida da escolha, do teclado e de quando cabem os dois lado a lado (`DETAIL_LIMITS`). O botão de cada linha leva `data-pick`.
- **Detalhe:** `ToolDetail.vue`. Com `before`, mostra o que mudou entre dois estados; sem ele, mostra um commit. A região `role="status"` anuncia o item novo.
- **Tags fora do servidor:** `tag-remote.ts` guarda o número por repositório. Só o painel Tags consulta o servidor. O menu nunca consulta.

## Log do Git: origem dos comandos

- **Origem:** cada `GitCommandEvent` leva `origin: 'user' | 'background'`. O runner (`git-core/runner.ts`) a lê de um `AsyncLocalStorage` (`withGitOrigin`), então vale para tudo o que uma chamada inicia, inclusive depois de `await` e em chamadas paralelas; sem contexto, o comando é de segundo plano. Quem decide é o worker: `worker/origin.ts` (`BACKGROUND_METHODS`, mais `fetchRepo`/`pullRepo` com `silent`) e `createHandlers` envolve cada método com `withOrigins`. O índice de busca marca os seus comandos como segundo plano por conta própria, mesmo posto para andar por uma busca sua.
- **Método novo no worker:** se o app o chama sozinho (atualiza o que se vê, responde enquanto se digita), ponha-o em `BACKGROUND_METHODS`; o teste `worker-origin.test.ts` falha se um nome da lista não existir.
- **"Minhas ações" e "erro" são contas puras** (`gitlog-core.ts`, `gitlog.test.ts`): `isMine` = origem `user` ou comando que altera; `isError` = falhou e é meu (código -1 sem saída é cancelamento, não erro). A store (`stores/gitlog.ts`) conta ações, segundo plano e erros novos por repositório.
- **Painel** (`components/GitLogPanel.vue`): filtro `GnSegmented` (lembrado em `gitnexus.gitLogFilter`), busca por texto, ações por linha com `GnIconButton` (o botão que abre a saída tem `aria-expanded`; o status ✓/✗ é `role="img"` com texto), exportar por `<a download>` (o mesmo caminho da exportação das Configurações) e o limite em `gitnexus.gitLogMax` (Configurações > Avançado).
- **Segredos:** a máscara está no núcleo (`redactSecrets` no comando e na saída de cada evento); `git-origin.test.ts` roda comandos de verdade com token na URL e em cabeçalho e confere que nada chega ao evento.
- **Teste de interface:** `gitlog-origem.mjs`. O harness só entrega os comandos para a página numa sondagem por vez (duas sondagens com o mesmo `since` duplicavam eventos sob carga).

## Primeiro uso: passeio, folha de atalhos, dicas e "Novidades"

- **A janela de primeiro uso** (#422: `FirstRunDialog.vue`, `stores/first-run.ts`, `first-run-core.ts`):
  - Substitui a antiga escolha de idioma (`LocaleWelcome`). A primeira etapa é o idioma e o tema.
  - **As etapas** ficam em `FIRST_RUN_STEPS`: `look` (idioma e tema), `git` (Git encontrado), `team` (seu time), `accounts` (contas) e `repos` (repositórios).
    - A coluna da esquerda marca cada uma como feita, atual ou por vir (`stepMark`), com `aria-current="step"` na atual.
    - Só as feitas abrem com um clique.
    - A cada etapa, o foco vai para o título dela.
  - **Quando abre sozinha** (`shouldOpenFirstRun`): sem nada guardado, como a escolha de idioma de antes, e só com o Git certo. Sem Git, o `GitGate` vem antes, e a janela abre quando ele sai.
    - Terminar, pular tudo, Esc ou o X gravam a mesma marca de antes (`gitnexus.localeAsked`). Por isso o harness dos testes continua valendo, e quem já viu a escolha de idioma não vê a janela.
    - O passeio só começa depois que ela fecha.
  - **Seu time:** usa `teams.join`.
    - Um endereço de repositório (`isRepoAddress`: `https://`, `ssh://`, `git://`, `file://` e o formato do scp) pede a pasta onde clonar. O app clona com `cloneRepository` e entra pela pasta clonada.
    - Um caminho do Windows (`C:\times`) não conta como endereço.
  - **Contas:** as `accounts` do time ativo, com `accountConnected` (o mesmo da tela Times). **Conectar** abre o `AccountConnectDialog` com as props `server` e `provider` (`providerFor`: o do arquivo, ou `gitlab.*` é GitLab, o resto GitHub); ao conectar, a lista de servidores com conta é lida de novo.
  - **Repositórios:** `teamRepos` separa os do time que já estão nesta máquina (`repoId`) dos que faltam, sem repetir a chave. Os que faltam são clonados um por vez com `cloneRepository`; um erro fica na linha (`data-state="error"`) e não para os outros. Depois o catálogo e o time são lidos de novo. **Varrer uma pasta** usa `scanPaths`.
  - **Reabrir:** `settings-first-run` (Configurações > Geral) e o comando `app.firstRun` da paleta.
  - **Testes:**
    - `first-run-core.test.ts`: quando abre, as marcas e o que é endereço.
    - `first-run-time.mjs`: o caminho completo de quem chega num time, com um GitLab simulado e um servidor HTTP com repositórios de verdade: conectar a conta que o time espera, clonar os que faltam (com um que falha), varrer uma pasta, e as duas etapas sem time, em inglês.
    - `first-run.mjs`: as três primeiras etapas, inclusive entrar pelo arquivo e pelo endereço de um repositório (clonado de verdade), o erro, pular, Esc, o X, reabrir, quem atualiza, inglês e tema claro.


- **Passeio** (`TourOverlay.vue`, `stores/tour.ts`, `tour-core.ts`): os cinco passos têm um alvo `data-tour="…"` no HTML (`repos`, `views`, `commit`, `palette`, `settings`); um controle novo só entra no passeio ganhando o atributo e um passo em `TOUR_STEPS`. O cartão é um `role="dialog"` com `aria-modal="false"` (não bloqueia): o fundo é `pointer-events: none`, só o cartão recebe o mouse; o Tab circula entre os botões dele; Esc pula; o foco volta a quem o tinha. O estado é `gitnexus.tour` (`{ done, step }`). Começa sozinho só com `shouldAutoStart` (catálogo lido e vazio, idioma escolhido, não terminado). **No harness** (`lib.mjs`) o passeio vem marcado como visto, senão apareceria em todo teste; `primeiro-uso.mjs` liga `gitnexus.testTour` para vê-lo de verdade.
- **Folha de atalhos** (`ShortcutsSheet.vue`, `shortcuts-sheet-core.ts`): lê `useCommandsStore().listed()`, o mesmo registro da paleta e de Configurações > Atalhos. A paleta e a folha são comandos (`app.palette`, `app.shortcuts`) para aparecerem na própria folha e entrarem na checagem de conflito ao remapear. `?` abre fora de `input`, `textarea`, editores de código e conteúdo editável (`questionMarkOpensSheet`). Comando novo aparece na folha sozinho.
- **Dicas** (`stores/tips.ts`, `tips-core.ts`, `TipNote.vue`): `offer()` só mostra se a dica não foi dispensada (`gitnexus.tipsDismissed`) e se ainda não houve uma na sessão. Dica nova = uma avaliação em `evaluate` (barata: sem Git quando não há o que mostrar) e um id.
- **Novidades** (`changelog-new-core.ts`): `gitnexus.changelogSeen` guarda a última versão cujas notas foram vistas; `newVersions` compara versões (pré-lançamento antes da estável).
- Testes: `primeiro-uso-core.test.ts` (unidade), `primeiro-uso.mjs`, `atalhos-folha.mjs`, `dicas-contextuais.mjs`.

## Histórico: a lista de commits

- **Contas puras** em `graph-core.ts` (com `graph-core.test.ts`): colunas gravadas (`parseColumnPrefs`), `fitColumns` (quais colunas cabem), `laneMetrics`, `parseRefs`/`abbreviateChips` (a classe do chip depende da lista de remotos: `feat/x` é local e `origin/x` é remota), `avatarOf`, `commitState`, `visibleRange` e `scrollToRow` (lista virtual). `LANE_COLORS` tem uma paleta por tema, com o contraste medido no teste contra os fundos de `tokens.scss`.
- **Dados** (git-core): `getHistory(repo, limit, skip)` devolve uma página `--topo-order` com `authorEmail` e, se há remotos, `local` (o commit que nenhum remoto alcança). `createGraphBuilder()` calcula as lanes **aos poucos** (`append` por página) e dá o mesmo desenho que `buildGraph` de uma vez; um teste monta 100 mil commits em páginas de 2000 e confere que cada página é rápida.
- **A lista** (`views/GraphView.vue`) é um `listbox` com `aria-activedescendant`, uma grade CSS compartilhada pelo cabeçalho e pelas linhas, e janela virtual (`transform: translateY`). A rolagem atualiza a janela **no próprio evento** (sem `requestAnimationFrame`, que o navegador pausa com a página em segundo plano). Nos testes de interface, a lista é virtual: só as linhas da janela existem no DOM (`search-historia.mjs` percorre a rolagem para juntar todas).
- **Filtros do Histórico** (#294): o núcleo `git-core/history-filter.ts` (`HistoryFilter`, `buildLogArgs`) traduz os filtros para o `git log` (`--author` com `--regexp-ignore-case`, `--since`/`--until` grudados na opção, `--no-merges`, `--branches`/`--remotes`/`--tags`, `--not --remotes`, `--parents`, `--topo-order`/`--date-order`, `--simplify-by-decoration`, caminho depois do `--` como `:(literal)`), com `isSafeRevision`/`cleanFolder` da pesquisa; valor inválido volta como erro antes de chegar ao Git. `getHistory(repo, limit, skip, filter)` (sem filtro, todas as referências, como antes), `getHistoryCount` (o "N de M") e `getAuthors` (autocompletar) são métodos de segundo plano do worker. `graph-filter-core.ts` guarda o estado (por repositório, lido com tolerância), os chips, o período e os favoritos; `GraphFilters.vue` é o botão com selo, os chips (`role="list"`) e o painel não modal (`role="dialog"`, Esc fecha e devolve o foco, Tab preso). Testes: `grafo-filtros.test.ts` (Git de verdade, oráculos independentes), `graph-filter-core.test.ts` e `grafo-filtros.mjs`. **Não medido nesta entrega:** a primeira página com "Branch atual" em 100 mil commits (meta de 500 ms da #294).
- **Detalhe fixo e comparação** (#293, #295): `commit-detail-core.ts` (divisão lista|detalhe e sua memória, filtro e agrupamento por pasta, barra de +/−, `Lru` dos últimos 20 commits, `Visited` do Alt+←, trechos do diff) com `commit-detail-core.test.ts`; `CommitDetailPane.vue` (cabeçalho, pais, assinatura, "onde está", arquivos, diff; `aria-live="polite"` anuncia a troca de commit; só o último pedido chega ao Git, com pausa de 120 ms), `CommitFiles.vue` (`listbox`: ↑ ↓ trocam o arquivo; estado e contagem em TEXTO, a barra é `aria-hidden`), `DiffPre.vue` (região com `]` `[` `n` `p`; corte em 300 mil caracteres) e `ComparePanel.vue` (abas, erro em `role="alert"`). No git-core: `getCommitDetail` (renomeação com `oldPath`, `added`/`removed`/`binary` por arquivo, assinatura `%G?`), `getCommitRefs`, `compareRevisions` e `getCompareFileDiff` (`compare.ts`; revisão por `isSafeRevision` e `rev-parse --verify`, hashes na hora do diff; limites de 1000 commits e 5000 arquivos com aviso). Testes: `comparar-revisoes.test.ts` (Git de verdade: `git log a..b`, `git diff a...b` e `a b`, `--numstat`, renomeação, binário, merge, arquivo de 20 mil linhas) e `detalhe-comparar.mjs`. **Não incluído:** prévia de merge (depende da #298).
- **Ações da comparação** (#344): `cherryPickCommits` (git-core, `commit-ops.ts`) aplica vários commits com **um** `git cherry-pick --empty=drop a b c` (o sequenciador do Git: continuar aplica o resto, abortar desfaz tudo), recusa merge, repetidos e operação em andamento, e diz em qual commit (i/n) parou; testes em `commit-ops.test.ts` (Git de verdade: ordem, commit já aplicado, conflito no meio e continuar, abortar). Na tela, `changeRequestRefs` e `pickOrder` (`commit-detail-core.ts`) decidem quando a comparação vira PR/MR (alvo = branch local, base = branch local ou remota) e a ordem do cherry-pick; `ChangeRequestDialog.vue` reaproveita `suggestChangeRequest` (agora com a branch de origem opcional) e `createChangeRequest`. As entradas usam `ws.openCompare(repo, base, alvo)` (`stores/workspace.ts`), que o Histórico consome. Teste de interface: `comparar-acoes.mjs`.
- **Diff lado a lado, palavra por palavra e todos os arquivos** (#344): `diff-display-core.ts` (puro, com `diff-display-core.test.ts`) lê o diff unificado (`parseUnified`, com o número das linhas), realinha em duas colunas (`splitRows`: contexto dos dois lados, removidas × adicionadas par a par), marca o que mudou dentro de cada par (`wordMarks`, sobre o `wordDiff` do git-core, desligado acima de 2000 pares) e corta cada linha nas marcas da busca e da palavra (`segsOf`); a fila `makeQueue` limita a três os diffs pedidos ao mesmo tempo. O lado a lado **não pede ao Git as duas versões do arquivo**: sai do mesmo texto do `git show`. A preferência fica em `diff-view-prefs.ts` (`gitnexus.diffMode`, a mesma de Alterações, e `gitnexus.diffWords`, ambas em `PREF_KEYS`). `DiffPre.vue` desenha os dois modos (abaixo de 640 px de largura o lado a lado vira unificado, com aviso em `role="status"`), `DiffModeTools.vue` é o par de controles e `CommitDiffList.vue` é a lista de todos os arquivos (cabeçalho com `aria-expanded`, 10 abertos de início, "Expandir todos" até 100). Teste de interface: a parte 4b de `detalhe-comparar.mjs`.
- Teste de interface: `grafo-lista.mjs`.
- **100 mil commits** (#290): `grafo-100-mil.mjs` gera o repositório com `git fast-import` (sem commit-graph, como um clone novo; `GN_GRAPH_COMMITS` muda o tamanho) e mede o primeiro commit (sem e com o commit-graph), a carga de tudo e a rolagem. As medidas saem em `grafo-100-mil-metrics.json` e os números estão em `docs/USO.md`. Duas descobertas:
  - **commit-graph:** sem ele, `git log --topo-order` percorre todos os commits antes do primeiro (~700 ms em 100 mil; com ele, ~115 ms). `ensureCommitGraph` (git-core, `commit-graph.ts`, com `commit-graph.test.ts`) o escreve uma vez por sessão, quando o Histórico vê `wantsCommitGraph(total)` (5 mil commits ou mais, `commit-graph-rule.ts`). Respeita `core.commitGraph`/`gc.writeCommitGraph` desligados e clone raso, e vale numa worktree vinculada (escreve onde ficam os objetos).
  - **Formatadores do `Intl`:** a rolagem ficava em ~20 quadros por segundo porque cada linha criava formatadores novos a cada quadro: `toLocaleString` com opções na data e `new Intl.PluralRules` em toda tradução com plural ("há 3 h"). O Histórico guarda os dois `Intl.DateTimeFormat` por idioma, e `translate` (`i18n/core.ts`) guarda as regras de plural, o que vale para o app todo. Com isso, 59 quadros por segundo. Um `v-memo` nas linhas foi medido e não mudou nada, por isso não entrou.

## Como criar um componente do kit

1. Nome `Gn` + substantivo, em `apps/ui-kit/src/components/`, exportado em `src/index.ts`.
2. Sem acesso a i18n, stores ou `api`: textos entram por prop ou slot.
3. Só tokens (`--gn-*`); nenhuma cor fixa, exceto o texto sobre preenchimento sólido, que já tem teste de contraste.
4. Props tipadas, `aria` e teclado no que for interativo.
5. Teste em `apps/ui-kit/test/` (regras estáticas e contraste) e, para comportamento, o teste de interface em `apps/studio/scripts/ui-tests/`.

## O que impede regressão

`apps/studio/test/ui-conventions.test.ts` reprova `<button>` cru novo nas telas, `<input type="search">`/`role="searchbox"` cru novo (campo de busca é o `GnSearchField`), o CSS de seletor copiado, emoji como ícone e "Atualizar" colorido. Desde a #406 reprova também o selo desenhado no CSS de uma tela (canto de pílula com letra miúda: use `GnBadge`, `GnStatusLetter` ou `GnChip`), o liga/desliga feito com `GnButton` que troca de cor pelo estado (use `GnChip`) e a borda azul no `:hover`. A lista de exceções ali tem o motivo de cada uma e só deve encolher.

Também trava a **elevação, as camadas e o foco** (bloco `elevação, camadas e foco`): `box-shadow` com desfoque só por `var(--gn-shadow-*)`, nenhum `z-index` literal de 3 dígitos ou mais, nenhum `background: rgba(0, 0, 0, …)` literal (use `var(--gn-backdrop)`), `z-index: var(--gn-z-dialog)` só no `GnDialog` e os tokens de sombra e de fundo definidos nos dois temas. E as **dicas** (bloco `dicas vêm do GnTooltip`): nenhum `title=` nativo em elemento ou componente das telas, fora das exceções registradas com o motivo. As mensagens apontam o arquivo e o token certo; o `apps/ui-kit/test/tokens.test.ts` segue congelando os valores de cor.

O mesmo arquivo trava a **tipografia** (bloco `tipografia`): `font-family` e `font:` só com token (`var(--gn-font-ui)`, `var(--gn-font-code)`, `var(--gn-mono)` ou `inherit`), `fontFamily` em JavaScript só com `var(--gn-*)`, nenhuma fonte de fora, `@font-face` só em `fonts.scss` e ligaduras só pelo token. A mensagem de erro aponta o arquivo e o token certo. Os dois arquivos que podem nomear famílias (`tokens.scss` e `fonts.scss`) estão listados ali com o motivo. O `apps/ui-kit/test/fonts.test.ts` confere os arquivos da fonte (assinatura e SHA-256) e o `typography.test.ts`, os tokens e os atributos.

## Limpar branches (#297)

- **Onde fica:** é um painel de Ferramentas (`BranchCleanupPanel.vue`), no grupo *Reescrever a história*. A paleta e o seletor de branch só abrem esse painel (`ws.openTools(repo, 'cleanup')`). O seletor já tem todos os botões crus que pode ter, então a entrada nova é um `GnButton` com a classe `bp__item`.
- **Os quatro passos** usam a mesma tabela: escolher, prévia, confirmar e resultado. Só o estado de cada linha muda.
- **A regra vem do núcleo:** `listCleanableBranches`, `deleteBranches` e `restoreBranches` (`branch-cleanup.ts`, git-core). O worker soma as branches protegidas do `.gitnexus.json` (`branches.protected`) às que a pessoa marcou com *Sempre proteger* (guardadas no `localStorage`, por repositório, junto com a base escolhida).
- **O andamento** chega por um evento, `branchCleanup`: um por branch, com quantas já foram e o total. A região de status é `aria-live="polite"`.
- **O relatório** fica em `<pasta de dados>/branch-cleanup/<repositório>-<hash>/<data>.md`. O worker devolve também o texto, para o botão *Salvar uma cópia* não precisar ler o disco pela tela.
- **Confirmar remotas** pede o número digitado. O botão de apagar fica desligado até o número bater.
- **Desfazer:** o Git não registra a exclusão de uma branch no reflog do HEAD, então o histórico de operações não a veria. Ao lado de cada relatório, o worker grava `<data>.json` (`CleanupRecord`) só com as branches apagadas de fato. `listBranchCleanups` lê esses arquivos e `undoBranchCleanup` chama `restoreBranches`. As locais e as remotas são duas partes, cada uma desfeita uma vez só. As remotas são sempre uma pergunta à parte (`OperationsPanel.vue`).
- **A dica depois de merge ou pull:** `RepoView.onBranchChanged` chama `tips.offerMerged`, que conta as branches locais mergeadas e seguras (`listCleanableBranches`, sem squash) e no máximo uma vez por minuto em cada repositório. A regra de "uma dica por sessão" é a mesma das outras (`tips-core.ts`).
- **Testes:** `branch-cleanup-pure.test.ts` e `branches-limpeza.test.ts` (git-core, Git de verdade com remoto bare), `branches-limpeza-worker.test.ts` (o worker, o evento e a pasta do relatório) e `branches-limpeza.mjs` (a tela).

### Limpeza em grupo (#309)

- **Reaproveita a de um repositório:** `planGroupCleanup` chama `listCleanableBranches` em cada repositório, com a base e o `.gitnexus.json` de cada um. Um repositório com problema (pasta apagada, sem remoto) vira um erro só dele.
- **Ordem:** `cleanGroupBranches` grava primeiro o relatório único do grupo (`<pasta de dados>/branch-cleanup/grupo-<nome>/<data>.md`, `groupCleanupReport`). Depois roda até dois repositórios ao mesmo tempo, mas nunca dois que apagam no mesmo servidor (`remoteHost` do endereço de busca do remoto).
- **Limite de pedidos:** se o servidor recusa com "rate limit" ou 429 (`isRateLimited`, que também lê as linhas `remote:` da resposta), o app avisa, espera e tenta de novo uma vez.
- **Histórico:** cada repositório ganha o seu registro, como na limpeza de um repositório só, com o seu Desfazer. O grupo guarda um registro que aponta para eles (`GroupCleanupRecord`). `undoGroupCleanup` desfaz as locais (ou as remotas) de todos; a parte que um repositório já desfez sozinho não conta como erro.
- **Evento:** `groupCleanup`, com o repositório e o estado (`running`, `waiting`, `done`, `failed`, `stopped`) ou o resultado de uma branch.
- **A tela:** `GroupCleanupDialog.vue`, aberta pelo menu do grupo, pelas Ações em lote e pela paleta (`store.cleanupGroup` guarda os repositórios e o nome que vai no relatório). Uma seção por repositório, o resumo no topo e nada marcado de início. Os textos de contagem usam rótulos ("locais 5 · remotas 5"), para não errar o plural.
- **Testes:** `limpeza-lote.test.ts` (Git de verdade: quatro repositórios, cada um com o seu remoto bare, e um que sumiu) e `limpeza-lote.mjs` (a tela).

## Selo de PR e CI no cabeçalho (#312)

- **Onde fica:** `PrBadge.vue`, dentro da identidade do cabeçalho (`RepoView.vue`), depois do botão de sincronizar.
- **De onde vem o estado:** `branchStatus` no `HostingService` (processo principal, com o token guardado). A resposta é sempre um resultado, nunca uma exceção: `off` (sem integração, e nenhum pedido sai), `ok` ou `error` com o motivo (`offline`, `auth`, `forbidden`, `notFound`, `rateLimited`, `other`) e, no limite, `retryAt`.
- **Do estado para o texto:** `pr-badge-core.ts` (puro). Ele devolve o nível (`none`, `open`, `problem`, `closed`, `error`), o tom, o ícone e as partes do texto. O selo junta as partes com " · "; o nome acessível junta com ", " e começa com "Pull request 42" (ou "Merge request 12"). A cor e o ícone só reforçam: o estado sempre está escrito.
- **Quando consulta:** `BranchPoller` (`shared/branch-poller.ts`). Começa com 3 min e dobra até 15 min quando nada muda; volta para 3 min quando algo muda, quando a CI está rodando ou quando a pessoa pede "Atualizar". Fica parado com a janela escondida ou sem foco, ou com outra aba na frente (`ws.isViewActive`). `RepoView.onBranchChanged` pede uma consulta depois de trocar de branch, de um push ou de um pull.
- **Economia:** as respostas ficam guardadas com o `ETag`, e a próxima consulta manda `If-None-Match`. No GitHub, uma resposta 304 não conta no limite. As conversas não resolvidas (GraphQL no GitHub, `discussions` no GitLab) só são consultadas de novo quando o PR muda. Depois de um 429, ou de um 403 com `x-ratelimit-remaining: 0`, nenhum pedido sai para aquele host antes da hora.
- **Detalhes:** um `GnDialog` (prende o foco e o devolve ao selo). Ele é aberto pelo clique ou pelo Enter no selo.
- **Região viva:** `aria-live="polite"` fora do botão. Ela anuncia o estado só quando ele muda, não na primeira leitura.
- **Contas:** desde a #420, as contas de todos os servidores ficam em Configurações › Contas e integrações. A conta de um repositório também pode ser conectada em Ferramentas › PRs / MRs e CI.
- **Testes:** `hosting-branch-status.test.ts` (o serviço contra um GitHub e um GitLab simulados, contando os pedidos, e o agendador com relógio falso), `hosting-selo.test.ts` (o texto de cada estado) e `hosting-selo.mjs` (a tela, com um GitHub simulado dentro do teste).

## Previsão de conflito (#298)

- **O núcleo:** `git-core/conflict-preview.ts`, com `predictConflicts(repo, pedido, { signal, timeoutMs })`. A função nunca lança: o que der errado volta como `unavailable`, com o motivo.
  - **Merge:** um `git merge-tree --write-tree -z <nosso> <alvo>` (Git 2.38+). Antes, `merge-base --is-ancestor` diz se não há nada a integrar.
  - **Rebase e cherry-pick:** um `merge-tree --merge-base=<pai> <atual> <commit>` por commit (Git 2.40+), passando a árvore de um passo para o seguinte. Para no primeiro conflito e diz em qual commit foi. O rebase usa a mesma lista que o `git rebase` reaplica (`log --right-only --cherry-pick --no-merges`).
  - **A saída:** `conflict-preview-pure.ts` lê a saída do `merge-tree` (árvore, estágios e mensagens). O tipo de cada conflito vem da mensagem; sem a versão da base, o arquivo é "criado dos dois lados".
  - **Cache:** fica guardado por par de commits (até 64 resultados). Se um dos lados muda, o SHA muda e a conta é refeita.
  - **Limites:** 30 segundos e cancelável. No worker, uma previsão por vez por repositório: a nova cancela a anterior.
  - **O pedido da tela é conferido** (`parsePreviewRequest`): uma revisão nunca começa com "-".
- **No Log do Git:** o `merge-tree --write-tree` conta como consulta. O código 1 do `merge-tree` ("vai conflitar") e do `merge-base --is-ancestor` ("não está contido") é resposta, não erro.
- **A tela:**
  - `ConflictForecast.vue` vai dentro do `ConfirmDialog`, que ganhou um espaço extra.
  - O selo fica numa região `role="status"`, e o foco continua em Cancelar.
  - `conflict-forecast-core.ts` diz a cor, o ícone e o texto.
  - A previsão está no merge e no rebase do `BranchPicker` (o merge ganhou confirmação) e no cherry-pick do `GraphView` e do `ComparePanel`.
- **Fora desta entrega:**
  - abrir o diff de um arquivo previsto;
  - o indicador "conflita com a base" no cabeçalho e no grafo;
  - a previsão no "Pull com rebase".
- **Testes:**
  - `merge-previsao.test.ts`, com Git de verdade: o próprio Git faz o merge, o rebase e o cherry-pick depois, e o teste compara os arquivos em conflito. Também confere que nada mudou no status nem nas referências, e mede 20 mil arquivos.
  - `previsao-selo.test.ts`, para o texto do selo.
  - `merge-previsao.mjs`, para a tela.

## Resolvedor novo como padrão (#299)

- **A preferência:** `conflict-resolver-pref.ts` guarda `gitnexus.newConflictResolver`. Sem valor gravado, vale a tela nova; só um `'0'` gravado (a escolha explícita da tela antiga) mantém a antiga. A regra é `useNewResolver` em `conflict-resolver-core.ts`, que é puro.
- **Configurações › Conflitos:** a caixa ficou invertida: "Usar a tela antiga de conflitos (será removida na versão 1.37)". A versão está em `OLD_RESOLVER_REMOVED_IN`.
- **Por arquivo:** `MergeView.vue` guarda os arquivos abertos na tela antiga só enquanto a tela está aberta (`legacyFiles`). O botão "Resolver com a tela antiga" troca só aquele arquivo.
- **O registro:** cada volta para a tela antiga grava a data em `gitnexus.oldResolverLog` (os últimos 50), fora da exportação de preferências. Na primeira volta, `LegacyResolverDialog.vue` (no `App.vue`) pergunta o motivo. O campo é opcional e nada sai do computador; "Copiar para uma issue" monta o texto com `legacyReport` (motivo, versão e vezes, sem caminho de arquivo).
- **Linhas em branco "de botão":** `MergeBlankToggles.vue` (um `role="group"` nomeado, com três botões `aria-pressed`) liga a linha em branco **antes** do trecho, **entre** as duas versões e **depois**. No núcleo (`merge-resolver-core.ts`), elas são linhas `typed` vazias em lugares fixos: `blanksOf` as reconhece, `withBlanks` as põe e tira, e `hasTyped` não as conta como digitação. `togglePick` e `swapSides` as mantêm. O cartão fechado mostra o grupo no cabeçalho; aberto, nas ações.
- **Fica para depois:** remover a tela antiga (`MergeConflictResolver.vue` e o que só ela usa), a preferência e as chaves de texto na 1.37.
- **Testes:** `conflict-resolver-promotion.test.ts` (migração, registro e linhas em branco), `merge-efficacy.test.ts` (as linhas em branco contam como seleção) e `merge-promocao.mjs` (a tela). `find-bar.mjs` e `find-replace.mjs` gravam a escolha da tela antiga, que é onde testam a busca.

## Lockfile em conflito (#304)

- **Núcleo:** `lockfiles-pure.ts` (sem Node) reconhece o lockfile pelo nome (`detectLockfile`: gerenciador, manifesto e pasta), lê o `packageManager` (`declaredManager`), monta os argumentos (`regenerateArgs`, que nunca roda scripts de instalação) e limpa o ambiente (`cleanEnv`: tira as variáveis com token, senha, segredo, chave ou credencial e o `CI`, que congela o lockfile; liga `npm_config_ignore_scripts` e desliga os scripts do Yarn). `lockfiles.ts` acha o executável no PATH (no Windows, só as extensões do `PATHEXT`), roda com 5 min de limite (no Windows, `taskkill /t` mata a árvore) e faz `getLockfilePlan`, `regenerateLockfile` (põe o lado de partida com `checkout --ours|--theirs`, roda na pasta do lockfile, compara com o estágio pelo `diff --no-index`) e `acceptLockfile` (`git add` só sem marcador). Caminho fora do repositório é recusado (`resolveInsideRepo`).
- **Política:** `lockfiles.regenerate` no `.gitnexus.json` (governance-policy). O handler lê a política e passa `allowed` ao núcleo, que não depende da governance-policy.
- **Tela:** `LockfilePanel.vue` fica acima do arquivo em conflito em `MergeView.vue` (resolvedor novo ou antigo). O lado de partida "a minha" × "a que chega" vira `ours`/`theirs` conforme merge ou rebase. A confirmação da primeira vez fica em `gitnexus.lockfileTrust` (`lockfile-core.ts`: repositório + gerenciador; os últimos 200). Fora da exportação de preferências. Resolver um lockfile pelo resolvedor (ou pelo mesclador externo) passa por um `ConfirmDialog`. A lista de conflitos marca o arquivo com `mv-file-lockfile`.
- **Respostas atrasadas:** o painel só aplica a resposta da leitura mais recente (contador `seq`), porque a lista de conflitos muda enquanto uma leitura anterior ainda corre.
- **Testes:** `lockfiles.test.ts` (a parte pura e, com Git e o gerenciador de verdade, npm, pnpm e Yarn quando instalados; os ausentes são pulados com aviso; fora do repositório, manifesto pendente, política e gerenciador ausente) e `merge-lockfile.mjs` (a tela, com npm e um `Cargo.lock` sem o cargo).

## Resoluções gravadas (#305)

- **Núcleo (`rerere.ts`):** `getRerereOverview` lê o `rr-cache` (estado, variantes, tamanho, data do último uso e a prévia: `diff --no-index` de `preimage` para `postimage`, até 6.000 caracteres) e conta quantas o `git rerere gc` apagaria, com os mesmos prazos (`gc.rerereResolved`/`gc.rerereUnresolved`, 60 e 15 dias). O nome do arquivo só existe no `MERGE_RR` (conflitos que o Git acompanha agora, com o sufixo `.N` da variante); o Git tira dali o que ele mesmo resolveu. `forgetRerereEntries` aceita só nomes de pasta válidos (40 ou 64 hexadecimais) ou `null` para todas. `reapplyRerere` roda `git rerere`. `pruneRerere` roda `git rerere gc` e conta antes e depois. `setRerereAutoupdate` grava no repositório.
- **Tela:** `tools/RererePanel.vue`, em Ferramentas › Reescrever a história (`rerere`). Esquecer todas e podar usam `ConfirmDialog` com a contagem; cada "Esquecer" tem `aria-label` com o arquivo; a prévia abre com `aria-expanded`/`aria-controls`. Como o painel de lockfile, só aplica a leitura mais recente. Em *Configurações › Conflitos*, `rerere.autoupdate` global entra na lista fechada de `git-config-pure.ts`. No resolvedor, o botão de esquecer passou a dizer "Esta resolução está errada: esquecer".
- **Fica de fora:** desfazer o esquecimento e a poda (o Git apaga as pastas) e o nome do arquivo de resoluções sem conflito aberto (o Git não guarda).
- **Testes:** `rerere-gestao.test.ts` (núcleo) e `rerere-gestao.mjs` (a tela).

## Commits fixup e autosquash guiado (#300)

- **Núcleo:** `fixup-pure.ts` (sem Node) reconhece os prefixos (`parseFixupSubject`, que tira prefixos repetidos como o Git), monta a mensagem (`buildFixupMessage`) e reproduz o todo do `rebase -i --autosquash` (`planAutosquash`: alvo pelo assunto exato, depois pelo hash, depois pelo começo do assunto; fixup de fixup vai para o alvo original; a nova mensagem é a do último amend!). `fixup.ts` faz `getFixupCandidates` (commits sem merge não enviados, ou todos; a sugestão vem do `git blame --line-porcelain` das linhas do `diff --cached -U0`, e só sai com 60% das linhas ou mais e de um commit da lista), `commitFixup` (valida alvo e ancestralidade, usa o `commit()` comum, com hooks e assinatura), `getAutosquashPlan` e `runAutosquash` (backup em `refs/gitnexus/rebase-backup/…`, depois o próprio `git rebase -i --autosquash` com o editor de sequência `true`).
- **Política:** `validateFixupMessage` (governance-policy): `fixup!` sem texto, `squash!` com texto livre, `amend!` com a nova mensagem validada pelas regras do time. O handler do worker valida antes de chamar o núcleo, como no commit comum.
- **Tela:** `FixupPicker.vue` (tipo, lista com busca, sugestão, aviso de commit enviado e de arquivos que o alvo nunca mexeu) e `AutosquashBar.vue` (faixa e janela da prévia) ficam no `CommitForm.vue`; o amend! reaproveita os campos do formulário. O grafo calcula o selo em `GraphView.vue` (`fixupTargets`). Comandos da paleta: `rv.fixup` e `rv.autosquash` (`RepoView.vue`).
- **Testes:** `fixup.test.ts` (a prévia é igual ao todo que o Git monta e o resultado igual ao autosquash feito à mão num clone; cinco cenários de sugestão e três sem sugestão; commit enviado pede confirmação; hook, árvore suja e conflito) e `fixup.mjs` (a tela).

## Stash com recuperação e prévia (#301)

- **Desfazer o excluir:** `dropStash` guarda o stash em `refs/gitnexus/stash-drop/<data>-<hash>` (com o reflog guardando a mensagem) antes do `git stash drop`, e mantém os últimos 30. `getOperations` lista esses stashes como operações `stash-drop`, independentes das operações do HEAD; `undoOperation` devolve com `git stash store`.
- **Recuperar apagado:** `findDroppedStashes` junta os guardados pelo app e os soltos que o `git fsck --unreachable --no-reflogs` acha, e fica só com o que tem forma de stash (dois ou três pais, assunto "WIP on"/"On", segundo pai "index on"). `recoverStash` confere a forma antes do `git stash store`.
- **Prévia de aplicar:** `previewStashApply` dá os mesmos bloqueios do `git stash apply` (arquivo do stash com alteração local; não rastreado que já existe) e, quando a base do stash não é o HEAD, os conflitos pelo `git merge-tree --write-tree --merge-base=<stash>^1 HEAD <stash>`. `stashToBranch` valida o nome com `check-ref-format --branch`.
- **Tela:** `StashPanel.vue` (resumo ao excluir via `getStashSummary`, prévia, selo de idade, filtro, nome sugerido) e `StashRecoverDialog.vue`. Em `OperationsPanel.vue`, a operação de stash tem o próprio botão e não leva as operações do HEAD junto.
- **Testes:** `stash-recuperar.test.ts` (excluir e desfazer devolvem o mesmo stash; achar só stashes de verdade depois de um `git stash drop` real; a prévia conferida contra o `git stash apply` real em cada cenário) e `stash-recuperar.mjs` (a tela).

## Worktrees com interface (#302)

- **Núcleo:** `worktrees-pure.ts` (sem Node) lê o `git worktree list --porcelain`, sugere a pasta (`suggestWorktreePath`, com `worktreeFolderName`) e monta o refspec de PR/MR (`prRefKind` pela URL do `origin`, lida com `git config --get` para não passar pelo `insteadOf`; `pull/N/head` no GitHub, `merge-requests/N/head` no GitLab). `worktrees.ts`: `listWorktrees` (estado e alterações de cada pasta), `checkWorktreePath` (vazio, relativo, caracteres inválidos, dentro do repositório ou de outro worktree, pasta com arquivos; no Windows compara pelo nome longo com `realpathSync.native`, porque o TEMP pode vir em 8.3), `addWorktree` (branch, `-b`, `--detach` e PR/MR com `git fetch origin <refspec>`; recusa a branch já aberta, dizendo onde), `previewWorktreeRemoval` (`status --porcelain --ignored`, até 300 linhas), `removeWorktree`, `setWorktreeLock`, `moveWorktree`, `previewWorktreePrune`/`pruneWorktrees`. Num repositório no WSL os caminhos do Git (`/home/…`) viram `\\wsl$\<distro>\…` (`worktreeAppPath`).
- **Seletor de branch:** `listBranches` lê `%(worktreepath)` do `for-each-ref`; a branch aberta em outra pasta ganha `worktree` e, no `BranchPicker.vue`, troca o checkout por "Abrir a pasta onde ela está" (`worktree-open.ts` cataloga e abre a aba).
- **Tela:** `tools/WorktreesPanel.vue`, `tools/WorktreeAddDialog.vue` e `tools/WorktreeFieldDialog.vue` (mover e bloquear), em Ferramentas › Integração (`worktrees`). A pasta-base fica em `worktree-prefs.ts` (`gitnexus.worktreeBase`), com o campo em *Configurações › Git*. Comandos da paleta: `tools.worktrees` e `tools.newWorktree`.
- **Testes:** `worktrees.test.ts` (núcleo, com Git de verdade e pastas com espaço e acento) e `worktrees.mjs` (a tela, inclusive o seletor de branch e a tela em inglês).

## Bissecção guiada (#303)

- **Núcleo (`bisect.ts`):** `getBisectState` lê `BISECT_START`, `BISECT_TERMS`, `BISECT_NAMES`, `BISECT_FIRST_PARENT` e `BISECT_LOG` (os caminhos num só `rev-parse --git-path`, porque a bissecção é por worktree), as refs `refs/bisect/*` e calcula os candidatos com `rev-list <ruim> --not <bons>`, menos os pulados; com um só, o culpado (um `git show`), e com só pulados, a lista ambígua. `startBisect` recusa outra operação em andamento e alterações não commitadas, a menos que peçam o stash (o hash fica em `gitnexus-bisect.json`, na pasta do Git, e `resetBisect` devolve esse stash pelo hash). `before:N` vira o último commit de antes de N dias. `undoBisect` refaz o log sem a última marca com `git bisect replay`, trocando as revisões do começo pelos hashes dos comentários `# bad:/# good:` (o replay resolveria `HEAD` de novo) e devolvendo o `BISECT_START` original.
- **Automática:** `startBisectRun` roda o comando num shell, um passo por vez (0 bom, 125 pular, 1 a 127 ruim, 128 ou mais para, como o `git bisect run`), com limite por passo (mata a árvore de processos), Parar, saída limitada a 200 kB e sem segredos. O estado fica num `Map` por repositório, com a chave no caminho canônico (curto ou longo, a mesma pasta).
- **Tela:** `tools/BisectPanel.vue` (Ferramentas › Inspecionar, `bisect`) e `BisectBar.vue` (a faixa, dentro do `RepoOperationBar.vue`), com as ações em `bisect-actions.ts` e o relatório em `bisect-report.ts`. O painel relê o estado durante a automática uma leitura por vez (num intervalo fixo, uma leitura mais lenta que o intervalo seria sempre descartada pela seguinte) e usa na hora o estado que cada marca devolve. O grafo ganhou "Achar o commit que quebrou (este está ruim)…" e `ws.openCommit` (abre o grafo no commit, carregando mais páginas se preciso). `RepoView.vue` publica `ws.bisect` para a faixa.
- **Testes:** `bisect.test.ts` (100 commits com o defeito no 63: manual, automática e `git bisect run` chegam ao mesmo commit, inclusive com pulados; o resultado ambíguo; desfazer, encerrar, stash, bissecção começada no terminal, limite de tempo, código 200 e Parar) e `bisect.mjs` (a tela: stash, marcas, desfazer, automática, encerrar e reverter, inglês).

## Avisos de PR e CI (#313)

- **A regra:** `ci-alerts-core.ts` (puro, sem Vue nem Electron).
  - `detectAlerts` compara duas leituras do mesmo branch. A primeira leitura e a troca de branch só servem de ponto de partida.
  - `alertAllowed` aplica as preferências: o repositório decide antes do grupo.
  - `suppressedBy` cuida do modo silencioso e de "a pessoa já está vendo".
  - `AlertThrottle` manda no máximo um aviso por minuto, e cada mudança (a `key`) uma vez só.
  - `alertNotice` monta o texto, sem nada que veio do provedor.
  - `worstAlert` e `ALERT_TONE` dão o ponto da aba.
- **Quem liga tudo:** o store `stores/ci-alerts.ts`.
  - Guarda as preferências em `gitnexus.ciAlerts` (entra na exportação das Configurações) e o modo silencioso em `gitnexus.ciAlertsQuiet`.
  - Recebe cada leitura do `PrBadge` (`report`) e guarda os avisos não vistos por repositório.
  - Pede `api.notify` (com `action` para o clique) e `api.setAttention` (o número no ícone).
  - É criado no `App.vue`: é lá que `onNotificationClick` é recebido. O clique abre o repositório e pede ao selo para abrir os detalhes (`badgeRequest`).
- **Segundo plano:** com avisos para o repositório (`watching`), o `PrBadge` não pausa as consultas quando a janela perde o foco. O agendador e a economia de pedidos são os mesmos do selo.
- **Ponto na aba:** `GnTab` ganhou `dot` (`danger`, `success`, `accent`) e `dotLabel`. O ponto é `aria-hidden`; o texto ("Aviso não visto: CI falhou") entra no nome da aba, escondido da tela. Cada aviso novo vai para uma região viva educada no `CoreInterface`.
- **Configurações:** a seção **Avisos de PR e CI** (`SettingsAlerts.vue`): ligar, tipos, modo silencioso, grupos e a lista de exceções por repositório. A exceção é criada nos detalhes do selo. Ligar manda um aviso de exemplo: é aí que o sistema pede permissão, nunca antes.
- **Paleta:** "silenciar por 30 min / 2 h / até amanhã" (só com os avisos ligados) e "voltar a avisar" (só em silêncio).
- **Fora desta entrega:** a issue pedia também o escopo "meus PRs" e "todos os branches do repositório". Hoje o app acompanha só o branch atual de cada repositório aberto.
- **Testes:** `notificacoes-regra.test.ts` (a regra, com relógio falso) e `notificacoes.mjs` (a tela, com um GitHub simulado: desligado por padrão, ligar, um aviso por mudança, o minuto de espera, o ponto, o modo silencioso e o clique).
