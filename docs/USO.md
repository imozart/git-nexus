# Guia de uso

O que o GitNexus faz e como usar cada parte. Para instalar, veja o [README](../README.md); para mexer no código, o [guia de desenvolvimento](DESENVOLVIMENTO.md).

## Paleta de comandos e atalhos

**Ctrl+K** (ou **Ctrl+Shift+P**; ⌘ no macOS) abre a paleta: digite parte do nome de qualquer ação (sem acento, letras salteadas funcionam: `hst` encontra "Histórico"), ↑↓ navega, Enter executa, Esc fecha. Os comandos usados por último aparecem primeiro. Há um comando por repositório catalogado e os do repositório aberto.

- **Duas seções:** **Ações** e **Repositórios**. Na busca, vem primeiro a seção do melhor resultado: "api" mostra os repositórios api-… antes das ações. Sem busca, as Ações vêm antes.
- **Cada linha** tem o ícone do comando e, à direita, o atalho. Um repositório aparece pelo nome, com os grupos em que está à direita ("Checkout").
- **O rodapé** lembra as teclas. **atalhos** abre a folha com todos os atalhos (Ctrl+/).
- **Leitor de tela:** o campo de busca é uma caixa de combinação. O foco fica nele, e as setas anunciam a linha escolhida com o comando inteiro, o atalho ou os grupos.

![A paleta de comandos](media/interface/paleta-escuro.gif)

Tema claro: [a mesma sequência](media/interface/paleta-claro.gif).

| Atalho | Ação |
|---|---|
| Ctrl+K / Ctrl+Shift+P | Paleta de comandos |
| Ctrl+/ ou a tecla ? | Folha de atalhos: todos os comandos, por área, com a tecla de cada um (veja [Primeiro uso, atalhos e dicas](#primeiro-uso-atalhos-e-dicas)) |
| Ctrl+1 | Ir para Repositórios |
| Ctrl+PageDown / Ctrl+PageUp | Próxima / anterior aba |
| Ctrl+Alt+1 a Ctrl+Alt+4 | Trocar a visão do repositório: Alterações, Histórico, Ferramentas e Conflitos |
| Alt+W | Fechar aba (fecha o repositório inteiro) |
| F5 | Recarregar o status do repositório (só relê o local; quem fala com o remoto é o botão de sincronização) |
| Ctrl+Shift+A / Ctrl+Shift+U | Incluir tudo / remover tudo do commit |
| Ctrl+Shift+C | Ir para o título do commit |
| Ctrl+Enter (no formulário) | Fazer o commit |
| Ctrl+Shift+Enter (no formulário) | Fazer o commit e o push |
| Ctrl+Shift+B | Mostrar/ocultar o painel de commit |
| Ctrl+F / Ctrl+Shift+F | Pesquisar no repositório (a janela de pesquisa); com o foco num editor, o Ctrl+F é a barra de pesquisa daquele arquivo |
| Ctrl+Shift+H | Substituir em vários arquivos (a janela de pesquisa com a linha "Substituir por") |
| Ctrl+Shift+L | Mostrar/ocultar o log do Git |
| Ctrl+Shift+E | Mostrar/ocultar a lista de arquivos |
| F7 / Shift+F7 | Próxima / diferença anterior |
| Alt+→ / Alt+← | Próximo / arquivo anterior |

Os atalhos só usam Ctrl/⌘/Alt (ou teclas F), então nunca atrapalham a digitação. No app empacotado (Windows/Linux) o menu padrão do Electron é removido, porque reservaria Ctrl+W, Ctrl+R e o DevTools.

## Uma aba por repositório

Cada repositório aberto ocupa **uma aba** (o nome do repositório e, ao lado, a visão atual). Dentro dela, o **seletor de visão** logo abaixo da barra de abas troca entre **Alterações**, **Histórico**, **Ferramentas** e **Conflitos** (com a contagem quando há conflito): pelo clique, pelas setas (`←` `→`, `Home` e `End` levam o foco), por **`Ctrl+Alt+1` a `Ctrl+Alt+4`** (`⌘⌥` no macOS; o `Alt+1..3` continua sendo o das escolhas do resolvedor de conflitos) ou pela paleta (**Abrir Alterações**, **Abrir Histórico**, **Abrir Ferramentas**, **Abrir Conflitos**). Trocar de visão **não** abre outra aba e **não descarta** o estado das outras (o arquivo aberto em Alterações, o commit aberto no Histórico, a seção das Ferramentas ficam como estavam). O app lembra a última visão de cada repositório e reabre nela. Fechar a aba (`Alt+W`) fecha o repositório inteiro.

![Três repositórios abertos, uma aba cada, e o seletor de visão](media/interface/repo-abas.png)

### Movimento na troca de telas

Trocar de visão, a faixa de operação e os avisos têm uma animação curta (140 ms).

- **Avisos:** aparecem sempre no canto de baixo à direita, acima da barra de status. Até três ficam empilhados, com o mais novo embaixo. Cada um some sozinho depois de alguns segundos, mas espera enquanto o mouse ou o foco estiver nele. Os de **Desfazer** ficam 20 segundos, e **Desfazer** só aparece no mais novo. O **X** fecha.
- **Sem movimento:** escolha *Reduzido* em **Configurações > Aparência > Movimento**. O app também obedece ao pedido do sistema.

![Dois avisos empilhados](media/interface/transicoes-avisos-escuro.png)

![A troca de Alterações para Histórico, no meio do caminho](media/interface/transicoes-visao-escuro.png)

Tema claro: [avisos](media/interface/transicoes-avisos-claro.png) e [troca de visão](media/interface/transicoes-visao-claro.png).

### Enquanto as listas carregam

A tela inicial, os arquivos de Alterações, o Histórico e a pesquisa mostram o formato do que está vindo. Quando os dados chegam, nada muda de lugar.

![As quatro listas carregando e prontas](media/interface/carregando-escuro.gif)

Tema claro: [animação](media/interface/carregando-claro.gif), [início](media/interface/carregando-inicio-claro.png), [Alterações](media/interface/carregando-staging-claro.png), [Histórico](media/interface/carregando-grafo-claro.png) e [pesquisa](media/interface/carregando-pesquisa-claro.png).

### Quando não há nada

Uma lista vazia diz o que aconteceu e o que fazer, sempre do mesmo jeito: um ícone, uma frase curta e o botão da próxima ação. Por exemplo:
- "Nenhum stash" oferece **Guardar alterações**;
- "Nenhuma tag" oferece **Criar tag**;
- "Nenhuma conta conectada" oferece **Conectar conta**.

Quando a lista está vazia por causa de um filtro ou de uma busca, o botão é **Limpar o filtro**, **Limpar a busca** ou **Mostrar tudo**.

![Favoritos, Stash e Tags vazios](media/interface/vazios-escuro.gif)

Tema claro: [a mesma sequência](media/interface/vazios-claro.gif).

### Confirmação antes de apagar

Antes de apagar ou fazer algo sem volta, o app pergunta.
- **O que mostra:** o ícone de perigo, o que vai acontecer e o botão vermelho.
- **O foco começa em Cancelar:** Enter não apaga sem querer; Esc cancela.
- **A opção extra, quando cabe:**
  - **Apagar uma tag que também está no remoto:** marque **Apagar também no remoto** para tirar das duas de uma vez.
  - **Descartar e cherry-pick/revert:** **Não perguntar de novo** para de perguntar. Para voltar a perguntar: **Configurações > Geral > Perguntar antes de**.

![Confirmação antes de apagar uma tag](media/interface/confirmacao-escuro.gif)

Tema claro: [a mesma confirmação](media/interface/confirmacao-claro.gif).

### Avisos

O que acabou de acontecer aparece num aviso no canto de baixo à direita: "Terminal aberto", "Hash copiado", "Merge concluído", "Grupo criado".
- Quando dá para voltar atrás, o aviso traz **Desfazer**.
- O aviso some sozinho, mas espera enquanto o mouse ou o foco estiver nele.
- O **X** fecha na hora.

![Avisos no canto da tela](media/interface/avisos-escuro.gif)

Tema claro: [a mesma sequência](media/interface/avisos-claro.gif).

### Quando algo dá errado

Se uma lista não carrega, por exemplo porque o Git falhou ou o servidor não respondeu, a área diz o que não deu certo e que o resto do app continua funcionando:
- **Tentar de novo** carrega de novo;
- **Ver detalhes** mostra a mensagem como veio, para copiar ou pesquisar.

Se a lista já estava na tela, ela fica, e um aviso acima diz que a atualização falhou.

Quando uma ação falha, como criar uma tag com nome inválido, o aviso aparece perto de onde você pediu e se fecha no **X**.

![O estado de erro do Stash e o aviso de uma ação](media/interface/erros-escuro.gif)

Tema claro: [a mesma sequência](media/interface/erros-claro.gif).

### Janela estreita

Com pouco espaço, os botões viram ícones e os painéis de Alterações encolhem, para sobrar lugar para o diff. O nome de cada botão aparece na dica. Para ganhar mais espaço, feche o painel de commit com **Ctrl+Shift+B**.

![Alterações e o Histórico em três larguras](media/interface/larguras-escuro.gif)

Tema claro: [a mesma sequência](media/interface/larguras-claro.gif).

### Conflitos só quando existem

A visão **Conflitos** só aparece no seletor (e na paleta) **enquanto há um merge, rebase, cherry-pick ou revert parado**, ou arquivo em conflito, e leva a contagem ("Conflitos (2)"; o título da aba também ganha "Conflitos 2"). Sem pendência ela não existe, e o atalho `Ctrl+Alt+4` não faz nada. Enquanto a operação durar, uma **faixa** no topo da aba, em **todas as visões**, mostra o tipo ("Merge em andamento", "Rebase em andamento: passo 1 de 3"), quantos arquivos faltam e as ações: **Abrir conflitos**, **Continuar** (só sem pendência), **Abortar** (pede confirmação) e, no rebase, **Pular**. Quando a operação termina, a visão some e o app volta para a visão em que você estava.

Um conflito criado **fora** do app (no terminal) é detectado ao **recarregar** ou quando a janela volta a ter o foco.

![A faixa de operação no Histórico, com o seletor mostrando Conflitos (1)](media/interface/conflitos-faixa-no-grafo.png)

### O cabeçalho do repositório

Em cima da aba do repositório, comum a Alterações, ao Histórico e às Ferramentas, fica uma linha só. À esquerda: o **nome** do repositório (o caminho completo está na dica, e **clicar no nome copia o caminho**; "Caminho copiado" é anunciado ao leitor de tela), o **seletor de branch**, o botão de **sincronização** (↑↓ em relação ao remoto), o **selo do PR** e a marca WSL2. À direita, as ações com ícone e texto: **Pull** (traz os commits do remoto, só avançando), **Push**, **Fetch** (busca o que há de novo, sem mexer nos seus arquivos) e **Stash** (guarda todas as alterações, inclusive os arquivos novos). Depois vêm **Terminal**, **Editor** e o **⋯ Mais ações**, que tem **Recarregar** (`F5`), **Copiar caminho** e **Abrir a pasta** (no gerenciador de arquivos do sistema). As ações também estão na paleta (**Copiar o caminho do repositório**, **Abrir a pasta do repositório**).

Em janela estreita o cabeçalho se adapta sem quebrar: abaixo de **1100 px** os botões ficam só com o ícone (o nome continua no tooltip e no leitor de tela) e abaixo de **800 px** Pull, Push, Fetch e Stash vão para o **⋯ Mais ações**. Um nome de repositório comprido é cortado com reticências e aparece inteiro na dica.

![O cabeçalho do repositório numa linha: nome, branch, sincronização e as ações](media/interface/cabecalho-1500.png)

![Em janela estreita, o menu "Mais ações"](media/interface/cabecalho-760.png)

### A barra lateral do repositório

À esquerda das telas do repositório fica uma barra com **Locais**, **Remotas**, **Pull requests** (com uma conta do GitHub ou do GitLab conectada), **Tags**, **Stashes** e **Worktrees**, cada uma com a contagem. O **Filtrar** do topo vale em todas as seções ao mesmo tempo. Clicar no título de uma seção a recolhe.

| Para… | faça |
|---|---|
| trocar de branch | clique nela. Se houver alterações na pasta, o app pergunta antes (elas vão junto; se der conflito, o Git não troca e nada se perde). Numa **remota**, cria a local que a acompanha |
| comparar, fazer merge, rebase, renomear ou apagar | botão direito na branch (ou **Shift+F10** com o foco nela): *Comparar com a atual*, *Merge na branch atual…*, *Rebase da atual sobre esta…*, *Renomear…* e *Apagar…*, com as mesmas confirmações do seletor de branch |
| ver uma tag | clique nela: abre o commit no **Histórico** |
| ver um stash | clique nele: abre **Ferramentas › Stash** |
| abrir um worktree | clique nele: a pasta abre numa aba |
| dobrar a barra | o botão ao lado do filtro. Dobrada, ficam só os ícones de cada seção com a contagem; um ícone abre a barra naquela seção |
| mudar a largura | arraste a borda direita (ou, com o foco nela, as **setas**; **Shift** anda mais; duplo clique volta ao padrão) |

A barra lembra se está dobrada e a largura. Abaixo de uns **1240 px de janela** ela fica só com os ícones, para sobrar espaço ao diff, sem mudar o que você escolheu: o botão de abrir mostra a barra inteira enquanto precisar. Abaixo de uns **960 px** ela sai da tela (as branches continuam no seletor do cabeçalho), e na tela de **conflitos** também, porque resolver pede a largura toda.

**Teclado:** a lista é um ponto só no **Tab** (volta à última linha usada); **↑ ↓**, **Home** e **End** andam pelas linhas de todas as seções e **Enter** faz a ação da linha.

![A barra lateral do repositório](media/interface/repo-lateral.png)

### PR e CI do branch atual

Com uma conta do GitHub ou do GitLab conectada (Ferramentas › PRs / MRs e CI), o cabeçalho mostra um **selo** ao lado do branch. Ele diz em palavras como está o PR (ou MR) do branch em que você trabalha.

- **Sem PR:** "Sem PR", e o resultado da CI do último commit publicado, se houver.
- **PR aberto:** o número e o estado. Por exemplo, "PR #42 · CI passou · aprovado".
- **PR com problema:** fica vermelho quando a CI falhou, quando alguém pediu mudanças ou quando há conflito com a base.
- **Erro:** diz o motivo em texto. Por exemplo, "token expirado, conecte de novo" ou "Limite do provedor: tenta de novo às 14:32".

**Clique no selo** para ver os detalhes:
- o autor, o branch de destino, se há conflito e quantas conversas de revisão estão abertas;
- cada revisor e o que ele disse;
- cada check da CI, com o estado, quanto tempo levou e o botão **Ver log**.

Nos detalhes também ficam as ações: **Abrir no navegador**, **Recarregar**, **Copiar link**, **Criar PR** (quando ainda não há um) e **Ver no painel** (abre Ferramentas › PRs / MRs e CI).

**Quando o app consulta:**
- ao abrir o repositório, ao trocar de branch e depois de um push ou pull;
- a cada 3 minutos; se nada mudou, espera mais, até 15 minutos;
- nunca com a janela minimizada, sem foco ou em outra aba.

O app guarda as respostas e pergunta ao provedor só "mudou?", para não gastar o limite de pedidos. Se o provedor pede para esperar, o app espera até a hora que ele deu. Sem conta conectada, o selo não aparece e nada é enviado. O app não pede nenhuma permissão nova: usa o mesmo token, só para leitura.

![O selo de PR e CI: CI rodando, os detalhes, CI falhou e CI passou com aprovação](media/interface/selo-pr-escuro.gif)

Tema claro: [a mesma sequência](media/interface/selo-pr-claro.gif).

### Caixa de pull requests

A área **Pull requests** da barra da esquerda (**Ctrl+2**) junta num lugar só os PRs e MRs **abertos** de todos os repositórios do time em uso (em **Pessoal**, de todos os seus repositórios), do GitHub e do GitLab, sem abrir repositório por repositório.

- **Três grupos:** **Para eu revisar** (a sua revisão foi pedida e você ainda não revisou), **Meus** (os que você abriu) e **Do time** (o resto). Quem é "você" vem da conta conectada em cada servidor.
- **Cada linha:** título, projeto, número, autor, quando mudou, o selo do CI (*CI passou*, *CI falhou*, *CI rodando*, *sem CI*), o selo da revisão (*sua revisão*, *aprovado*, *mudanças pedidas*, *1 de 2 revisões*, *rascunho*), o aviso de **conflito com a base** e o botão **Abrir no GitHub/GitLab**.
- **O título leva ao repositório**, na ferramenta **PRs / MRs e CI**, com aquele PR escolhido e o detalhe ao lado.
- **Filtros à esquerda**, com os números da caixa inteira: Todos, Para eu revisar, Meus e Do time; **por provedor** (cada servidor); e **por situação**: *CI falhou* e *Com conflito*.
- **Exibir:** esconder os rascunhos e juntar tudo numa lista só, do mais recente ao mais antigo. As escolhas ficam guardadas.
- **Sem conta conectada,** a tela diz o que ligar: cada servidor, quantos repositórios ele tem e o botão **Conectar**, que abre um repositório dele na ferramenta de PRs (uma conta por servidor vale para todos os repositórios dele). Um servidor que o app não reconhece pede para você dizer se é GitHub ou GitLab.
- **Sem gastar o limite do provedor:** as consultas usam o mesmo cuidado do selo de PR. Só rodam com a tela à vista, a cada 3 minutos, dobrando até 15 quando nada muda; as respostas ficam guardadas (ETag), e se o provedor pede para esperar, a caixa espera. **Recarregar** consulta na hora. Cada repositório mostra até os 30 PRs abertos mais recentes.
- **Teclado:** as setas andam entre os PRs, Home e End vão às pontas, Enter abre.

![A caixa de pull requests](media/interface/caixa-prs-escuro.gif)

Tema claro: [a mesma sequência](media/interface/caixa-prs-claro.gif).

### Avisos de PR e CI

O app pode **avisar quando o PR ou a CI do branch mudar**, para você não ficar olhando a CI até ela terminar. Os avisos começam **desligados**. Para ligar, vá em **Configurações › Avisos de PR e CI**. Ao ligar, chega um aviso de exemplo; é nessa hora que o sistema pode pedir permissão para mostrar notificações.

**O que avisa** (cada tipo pode ser desligado):
- a CI falhou;
- a CI passou (por padrão, só depois de uma falha);
- o PR foi aprovado, ou pediram mudanças;
- o PR foi mesclado ou fechado;
- apareceu uma conversa nova no PR.

**Onde o aviso aparece:**
- **Notificação do sistema**, com o repositório, o branch e o número do PR, por exemplo "CI falhou: api" e "Branch feat/x · PR #42". Clicar nela abre o repositório e os detalhes do selo.
- **Ponto na aba** do repositório: vermelho quando pede ação (CI falhou, mudanças pedidas), verde para boa notícia, azul para o resto. O leitor de tela ouve o aviso uma vez.
- **Número no ícone do app** (no Windows, um ponto vermelho sobre o ícone da barra de tarefas).

O ponto e o número somem quando você abre o repositório com a janela à frente, ou ao marcar como visto na [central de avisos](#central-de-avisos).

**Quando o app fica quieto:**
- Cada mudança avisa **uma vez só**. Uma consulta que não mudou nada não avisa.
- Se você já está vendo o repositório (janela à frente, na aba dele), não chega notificação: o selo já mostra.
- No máximo **um aviso por minuto**. O que chega nesse minuto sai junto, num aviso só.
- **Modo silencioso:** 30 min, 2 h ou até as 8 h do dia seguinte, nas Configurações ou na paleta (Ctrl+K, "silenciar"). Ele pausa as notificações; o ponto na aba continua aparecendo.
- O "Não perturbar" do sistema também vale.

**De quais repositórios:** só dos que estão abertos em abas, e só com o app aberto. Com os avisos ligados, o selo continua consultando o provedor mesmo com a janela em segundo plano (com a mesma economia de sempre). Nas Configurações, dá para desmarcar um **grupo** inteiro. Para um repositório só, abra os detalhes do selo e escolha **sempre avisar** ou **nunca avisar**; o repositório vale mais que o grupo.

O aviso nunca leva o título do PR nem o texto de um comentário. Nada é enviado a lugar nenhum além do provedor que você já conectou.

![Avisos de PR e CI: ligar nas Configurações, o ponto na aba e o clique na notificação](media/interface/avisos-pr-escuro.gif)

Tema claro: [a mesma sequência](media/interface/avisos-pr-claro.gif).

### Central de avisos

A área **Avisos** da barra da esquerda (**Ctrl+4**) abre a central: os avisos que chegaram, para rever depois, e ao lado o que avisar.

- **Por dia:** Hoje, Ontem e as datas de antes, o mais novo primeiro. Cada aviso diz o que mudou e em qual repositório ("CI falhou: api-pagamentos"), o branch e o PR, e quando ("há 12 min"; nos outros dias, a hora).
- **Não vistos destacados,** com um ponto azul. O ícone de **Avisos** na barra da esquerda ganha um ponto vermelho enquanto houver algum, e o nome do botão diz quantos ("Avisos: 2 novos").
- **Clicar num aviso** abre o repositório no selo do PR, e os avisos daquele repositório ficam vistos. **Marcar tudo como visto** apaga todos os pontos: na central, na barra da esquerda, nas abas e no ícone do app.
- **Ao lado, as preferências,** que valem na hora e ficam guardadas: ligar os avisos, o que avisar (cada tipo), **Silenciar** (30 min, 2 h ou até amanhã), e ligar ou desligar **por grupo**. As exceções por repositório continuam nas Configurações.
- A central guarda os avisos dos **últimos 30 dias** (até 200), também entre aberturas do app. Os avisos de quando você estava vendo o repositório entram já como vistos.
- **Teclado:** as setas andam entre os avisos, Home e End vão às pontas, Enter abre.

![A central de avisos](media/interface/central-avisos-escuro.gif)

Tema claro: [a mesma sequência](media/interface/central-avisos-claro.gif).

## Painel de repositórios

![A tela inicial: um cartão por repositório, com o último commit, as setas de sincronização, o stash e o conflito](media/interface/inicio-confortavel-escuro.png)

![A tela inicial, antes e depois da #410: lateral, cartões limpos, chips, faixa de dica, tabela e saúde](media/interface/inicio-escuro.gif)

Tema claro: [antes e depois](media/interface/inicio-claro.gif).

**A lateral** escolhe o que a lista mostra, cada item com a contagem: **Todos os repositórios**, **Favoritos**, **Abertos recentemente** (os 10 últimos que você abriu, do mais recente para trás), os grupos (**Meus grupos**, ou **Grupos do time** com um time em uso: veja [Times e espaços de trabalho](#times-e-espaços-de-trabalho)) e a **Saúde dos repositórios**. **Todos os grupos** mostra todos, em seções; clicar num grupo mostra só ele. O **＋** ao lado de "Meus grupos" cria um grupo. Com um time em uso, um quadro no fim da lateral diz a política do time e leva à tela Times.

Cada repositório é um **cartão** limpo: o nome (o caminho inteiro e a última busca no remoto ficam na dica do nome), a branch e os selos (alterações, **stash**, **conflito**, "sem upstream", "vale otimizar"); no rodapé, a situação em texto (**↓ 2 atrás do remoto**, **↑ 1 para enviar**, **Em dia**, **Local**) e quem fez o último commit, com há quanto tempo. **Clicar no cartão abre o repositório.** As ações aparecem só com o mouse em cima ou com o foco do teclado no cartão: **Abrir**, **Pull** (só quando o repositório está atrás), **Fetch**, **Terminal**, a saúde (quando vale otimizar), a estrela e **⋯**. Os dados são os do Git, lidos em lotes de seis repositórios por vez: os cartões aparecem logo e os selos chegam em seguida, sem travar a rolagem.

**Exibir.** O botão **Exibir**, ao lado da busca, reúne a densidade, a ordem e a direção. A densidade é **Cartões** (a grade acima), **Compacto** (uma linha por repositório) ou **Tabela** (colunas alinhadas, cujo cabeçalho ordena: clique no nome da coluna; clicar de novo inverte). A escolha fica lembrada, como a ordem e os filtros.

![Modo compacto](media/interface/inicio-compacto-escuro.png)

![Modo tabela](media/interface/inicio-tabela-escuro.png)

**Ordem.** Última abertura (padrão), nome, branch, mais alterações, **mais atrasado** (mais commits a receber), última atividade (data do último commit), **tamanho do .git** e **mais a compactar** (veja [Saúde do repositório](#saúde-do-repositório)). **Ordem crescente** e **Ordem decrescente**, no mesmo menu, invertem a direção. Quem ainda não tem dados (carregando ou com erro) fica no fim, em qualquer ordem, para a lista não pular enquanto os resumos chegam.

**Filtros** são chips, cada um com quantos repositórios mostraria (valem juntos, e o contador "Mostrando N de M" diz o resultado): **Só com pendências** (alterações, commits para enviar ou receber, remota apagada), **Atrás do remoto**, **Sem upstream**, **Com conflito** e **Vale otimizar**.

**Um campo só** busca por nome, branch ou caminho. Se o texto é um caminho (`C:\projetos\app`, `/home/ana/app`, `~/app` ou `\\wsl$\…`), aparece **Adicionar caminho**, e **Enter** adiciona o repositório.

**Adicionar.** O botão azul **Adicionar** escolhe uma pasta; a seta ao lado abre **Clonar…**, **Novo repositório…**, **Varrer pasta…** e **Importar grupos…**. O **⋯** do cabeçalho tem **Fetch de todos**, **Pull nos seguros**, **Selecionar vários**, **Novo grupo…** e exportar e importar grupos.

**Faixa de dica.** Quando há repositórios atrás do remoto que podem ser atualizados sem risco, uma faixa no topo diz quantos ("2 repositórios estão atrás do remoto e podem ser atualizados sem risco") com **Pull nos 2**. O **×** esconde a faixa; ela volta quando muda quem está atrás.

**Selecionar vários.** Na tabela, cada linha tem a caixa de marcar (e o cabeçalho marca todos). Nos cartões, use **Selecionar**. Com algum marcado, uma barra flutuante no pé da lista diz quantos e quais e oferece **Fetch**, **Pull nos seguros**, **Ações em lote…**, **Limpar branches** e **Grupos…**. Pelo teclado: **Tab** até a caixa e **Espaço** para marcar; **Concluir** desmarca e fecha a barra.

**Saúde dos repositórios.** Na lateral, mostra quatro indicadores (espaço total, objetos soltos, quantos vale otimizar e quantos estão saudáveis, somando só os que já foram analisados) e uma tabela, maiores primeiro, com o tamanho, a observação e a sugestão de cada um. **Analisar** ou **Ver** abre a [Saúde do repositório](#saúde-do-repositório) daquele.

**Catálogo vazio.** Sem nenhum repositório, a tela explica as quatro formas de começar, cada uma com o botão: adicionar uma pasta que já é repositório, clonar de um endereço, varrer uma pasta raiz e importar grupos.

![Catálogo vazio: as quatro formas de começar](media/interface/inicio-vazio-claro.png)

**Tema claro:** [confortável](media/interface/inicio-confortavel-claro.png), [compacto](media/interface/inicio-compacto-claro.png), [tabela](media/interface/inicio-tabela-claro.png) e [o menu "mais"](media/interface/inicio-menu-mais-claro.png).

**Desempenho.** Medido com 200 repositórios (`home-200.mjs`): o primeiro cartão aparece em cerca de meio segundo depois do app abrir, os resumos dos 200 chegam em poucas dezenas de segundos sem quadro travado e a rolagem fica a 60 quadros por segundo nos modos Confortável e Tabela (o navegador só desenha os cartões que estão na tela). O resumo de cada repositório roda dois processos curtos do Git; o stash e a última busca vêm de arquivos, sem processo.

A tela inicial mostra, para cada repositório catalogado: **branch**, o **indicador de sincronização** (veja [Sincronização com o remoto](#sincronização-com-o-remoto): ↓ commits para receber, ↑ commits para enviar, divergida, remota apagada), **alterações locais**, **conflitos** ou "em dia" (só quando está mesmo em dia: uma branch cuja remota foi apagada não diz "em dia"). O status carrega em segundo plano (4 por vez).

- **Fetch de todos** (no **⋯** do cabeçalho): `git fetch --all --prune` em todos, com relatório de sucessos e falhas (remoto inacessível, credencial necessária…). Em lote nunca abre diálogo de credencial (seriam vários de uma vez): o repositório que pede senha falha com a explicação "o servidor recusou o acesso"; faça o fetch nele pelo botão **Fetch** da linha (ou dentro do repositório) para digitar as credenciais.
- **Pull nos seguros** (no mesmo menu e na faixa de dica): pull **somente por fast-forward**, e só onde é seguro: há upstream, o repositório está atrás, não divergiu e a árvore está limpa. Nada de merge automático nem reescrita de histórico; o relatório diz quantos foram atualizados.
- **Fetch / Pull** individuais em cada cartão, com o mouse em cima ou o foco (o pull recusa quando a branch divergiu e explica o motivo).
- **Mais ações** (o botão **⋯** de cada cartão, também pelo teclado: Enter abre, setas percorrem, Esc fecha e devolve o foco): **Mostrar a pasta**, **Abrir no terminal**, **Copiar o caminho** e **Remover do catálogo** (só tira da lista; os arquivos não são tocados).
- **Clonar…** (na seta de **Adicionar**, `git clone`): informe o endereço (`https://…` ou `git@servidor:grupo/projeto.git`), a pasta onde o repositório será criado e, se quiser, o nome da pasta (o padrão é o nome do projeto no endereço) e uma branch. O diálogo mostra o caminho final antes de você confirmar, mostra o andamento do `git` (porcentagem) e, ao terminar, abre o repositório numa aba. Se o clone falhar, a mensagem diz a causa (não encontrado, sem acesso, sem conexão, pasta já existe) e a pasta que ele tinha começado a criar é apagada; uma pasta que já tinha arquivos nunca é tocada. Para endereços privados o app **pergunta usuário e senha** (veja [Credenciais](#credenciais-usuário-senha-token-e-chaves-ssh)). Endereços do tipo `ext::` (que executam comandos) são recusados.
- **Novo repositório…** (na seta de **Adicionar**, `git init`): escolha a pasta, um nome de subpasta (opcional; vazio usa a própria pasta), a **branch inicial** (padrão `main`) e um modelo de `.gitignore` (Node.js, Java, Python, .NET, Go, Rust ou só IDEs e sistema). Um `.gitignore` que já exista na pasta é mantido. Os dois também estão na paleta (Ctrl+K, "clonar" e "novo repositório").

### Favoritos e grupos

| Para fazer isto | Faça assim |
|---|---|
| marcar um favorito | clique na **estrela** do repositório |
| criar um grupo arrastando | pegue um cartão pela alça **⠿** (à esquerda) e solte sobre outro: os dois viram um grupo |
| criar um grupo com um só | arraste pela alça e solte em **＋ Novo grupo**, que aparece no fim da lista enquanto você arrasta |
| criar um grupo pelo menu | clique no **＋** ao lado de **Meus grupos**, na lateral (ou em **Novo grupo…**, no **⋯** do cabeçalho) |
| pôr um repositório em grupos | no menu **Mais ações** do repositório, clique em **Grupos…** e marque |
| mover um repositório para um grupo | arraste-o pela alça até o grupo; com **Ctrl** (⌥ no macOS) ele fica nos dois |
| tirar de um grupo | arraste até **Sem grupo** ou desmarque em **Grupos…** |
| desfazer o que arrastou | clique em **Desfazer** no aviso, logo depois de soltar |
| arrastar pelo teclado | vá até a alça com **Tab** e aperte **Espaço**; as setas escolhem o destino, **Espaço** solta, **Esc** cancela |
| mudar a ordem dos grupos | arraste a alça ao lado do nome do grupo; pelo teclado, **↑** e **↓** nessa alça |
| mexer em vários de uma vez | clique em **Selecionar** (na tabela, as caixas já estão lá), marque e use **Grupos…** na barra flutuante, ou arraste um deles |
| renomear um grupo | clique duas vezes no nome, ou no lápis ao lado dele; o campo abre ali mesmo |
| pôr um emoji no nome | com o campo aberto, clique no botão de emoji ao lado (ou use o do sistema: **Win + .** no Windows) |
| excluir um grupo | use o menu ao lado do nome do grupo |
| levar os grupos para outro computador | abra o **⋯** do cabeçalho e clique em **Exportar grupos…** |
| trazer grupos de um arquivo | no mesmo menu, **Importar grupos…** (com o catálogo vazio, o botão fica na tela inicial) |
| esconder uma parte da lista | clique no nome dela |

- **Favoritos:** ficam no topo da tela e sobem na paleta (Ctrl+K).
- **Grupos:** um repositório pode estar em vários. Excluir um grupo não tira os repositórios do catálogo nem do disco.
- **Visões:** escolhidas na lateral: **Todos os repositórios**, **Favoritos**, **Abertos recentemente**, **Todos os grupos**, um grupo ou a **Saúde**. O app lembra a visão e o que está escondido.
- **Busca e filtros:** valem dentro dos grupos. Um grupo sem resultado some.
- **Pesquisa:** os mesmos grupos aparecem em [Pesquisar em vários repositórios](#pesquisar-em-vários-repositórios).

#### Worktrees num cartão só

Pastas do mesmo repositório (worktrees) que estão no catálogo aparecem num cartão só, com o nome da pasta principal.

| Para fazer isto | Faça assim |
|---|---|
| abrir uma das pastas | clique em **N worktrees** e escolha |
| ver um cartão por pasta | no mesmo menu, **Mostrar os cartões** (o app lembra) |
| voltar a um cartão só | no mesmo menu, **Juntar num cartão só** |

- **Aviso:** o botão fica amarelo quando uma pasta que o cartão não mostra tem alterações.
- **Com o cartão fechado:** a estrela, **Grupos…**, **Selecionar** e arrastar valem para todas as pastas. **Fetch**, **Pull**, abrir a pasta e remover valem só para a pasta do cartão.
- **Contagens:** continuam contando cada pasta.
- **Busca:** acha uma pasta pelo nome mesmo com o cartão fechado.

![Worktrees num cartão só](media/interface/worktrees-cartao-escuro.gif)

Tema claro: [a mesma sequência](media/interface/worktrees-cartao-claro.gif).

#### Exportar e importar grupos

- **O que vai no arquivo:** os grupos, os favoritos, o caminho de cada repositório dentro da **pasta raiz** e os endereços dos remotos. Não vão senhas nem o caminho completo.
- **Como o app acha cada repositório:** primeiro pelo **remoto** (https e ssh contam como iguais), depois pelo **caminho** dentro da pasta que você indicar. Com dois candidatos iguais, ele não adivinha: você escolhe na lista.
- **O que muda ao importar:** os grupos que você já tem continuam. Um grupo com o mesmo nome ganha os repositórios do arquivo. Quem foi achado na pasta entra no catálogo.
- **Antes de gravar:** nada muda até você clicar em **Importar**.

![Exportar e importar grupos](media/interface/grupos-arquivo-escuro.gif)

Tema claro: [a mesma sequência](media/interface/grupos-arquivo-claro.gif).

#### Ações em lote

Faça a mesma coisa em vários repositórios de uma vez. Clique em **Ações em lote…** na tela inicial, no menu de um grupo ou na paleta (Ctrl+K).

| Ação | O que faz | Quem fica de fora |
|---|---|---|
| **Fetch** | fetch de todos os remotos | quem não tem remoto |
| **Pull nos seguros** | traz os commits do remoto, sem criar merge | quem tem alterações, conflitos ou uma operação em andamento; quem divergiu ou não acompanha uma branch do remoto |
| **Trocar de branch** | vai para a branch que você digitar | quem tem alterações, conflitos ou uma operação em andamento; quem não tem essa branch |
| **Criar branch** | cria a partir da base (ou da branch atual) e vai para ela | os mesmos casos; quem já tem a branch ou não tem a base |
| **Criar tag** | cria uma tag com mensagem no commit atual | quem já tem a tag, não tem commits ou está no meio de uma operação |
| **Publicar uma tag** | envia uma tag que já existe aqui | quem não tem a tag ou não tem remoto |
| **Analisar a saúde** | mede quanto cada um ocupa; só lê | — |
| **Otimizar** | roda o `git gc`, um por vez; nada é apagado | quem já está compacto ou está no meio de uma operação; o segundo worktree do mesmo repositório |
| **Consultar** | mostra a situação, os últimos commits, as branches ou a versão; só lê | em commits e versão, quem não tem commits |

Uma pasta que não está disponível sempre fica de fora.

1. **Em quem vale:** nos repositórios selecionados. Sem seleção, em todos os que a lista mostra (a busca e os filtros valem).
2. **Prévia:** mostra o que cada um vai fazer e por que alguém fica de fora. Nada muda.
3. **Execução:** até 4 por vez. A falha de um não para os outros.
4. **Parar:** **Parar os da fila** tira quem ainda não começou. Quem já começou termina, para não ficar pela metade. Em **Analisar** e **Otimizar**, **Parar** interrompe também quem está rodando, sem estragar o repositório.
5. **Relatório:** salve em **Markdown** ou **CSV**, ou use **Repetir** para tentar só os que falharam. Confira antes de enviar a alguém: ele traz o caminho das pastas.

**Publicar.** **Criar branch** e **Criar tag** têm a opção **Publicar também**.
- **Confirmação:** antes de mudar o servidor, o app mostra a lista exata de repositórios.
- **Nada é trocado no servidor:** o app pergunta a ele primeiro. Se o nome já existe lá, o repositório fica de fora. Se o servidor não responde, nada é criado.
- **Se o envio falhar:** a branch ou a tag fica no seu computador, e o relatório diz. **Repetir** só envia.
- **Para onde:** o remoto `origin`, ou o único que houver. Com vários e sem `origin`, o repositório fica de fora.

![Criar e publicar em vários repositórios](media/interface/lote-publicar-escuro.gif)

Tema claro: [a mesma sequência](media/interface/lote-publicar-claro.gif).

O app confere cada repositório de novo antes de mexer nele.

**Senha.** Se o servidor pedir usuário e senha, o app pergunta **uma vez** para os repositórios do mesmo servidor.
- **Primeiro só um usa:** os outros esperam o servidor aceitar. Uma senha errada não é tentada em todos.
- **Se não servir:** o app pergunta de novo.
- **Se você cancelar:** os que dependem dela falham, e o lote não pergunta mais.
- **No fim:** o app esquece o que você digitou.

**Sem rodar nada:** **Abrir todos** abre os repositórios em abas, e **Copiar caminhos** copia um caminho por linha.

![Consultar vários repositórios](media/interface/lote-consultar-escuro.gif)

Tema claro: [a mesma sequência](media/interface/lote-consultar-claro.gif).

![Ações em lote](media/interface/acoes-em-lote-escuro.gif)

Tema claro: [a mesma sequência](media/interface/acoes-em-lote-claro.gif).

#### Limpar branches de vários repositórios

Apaga as branches que já entraram na base em todos os repositórios de um grupo, com uma prévia só.

- **Onde abrir:** no menu **…** de um grupo, em **Limpar branches mergeadas…**. Também nas **Ações em lote** (vale para os repositórios do lote) e na paleta (Ctrl+K, "limpar branches mergeadas dos").
- **Cada repositório usa as suas regras:** a sua base, as branches protegidas de sempre e as do `.gitnexus.json` dele.
- **A prévia** tem uma seção por repositório e um resumo no topo: quantos repositórios, quantas branches locais e remotas dá para apagar, e quantas têm alerta.
- **Nada vem marcado.** Use **Selecionar tudo seguro** (em todos) ou **Selecionar as seguras** (em um repositório só). Os filtros valem para todos: começo do nome, sem commit há N dias e só remotas.
- **Para apagar no servidor,** digite o total de branches remotas.
- **Um repositório com problema** (por exemplo, a pasta foi apagada) mostra o erro só nele. Os outros seguem.
- **No mesmo servidor,** o app apaga num repositório por vez, para não estourar o limite de pedidos. Se o servidor pedir para esperar, o app avisa, espera e tenta de novo.
- **Antes de apagar a primeira branch,** o app grava um relatório único do grupo. Para cada repositório, ele traz a pasta e o comando que traz cada branch de volta.
- **Desfazer:** **Desfazer a limpeza inteira** recria as branches locais de todos os repositórios. Depois o app pergunta, à parte, se deve republicar as remotas. Cada repositório também ganha a sua linha em *Ferramentas → Operações*, com o seu próprio Desfazer.

![Limpar branches de um grupo: o menu, a prévia, confirmar e o resultado](media/interface/limpeza-lote-escuro.gif)

Tema claro: [a mesma sequência](media/interface/limpeza-lote-claro.gif).

#### Como fica na tela

![Favoritos e grupos na tela inicial](media/interface/grupos-escuro.gif)

Tema claro: [a mesma sequência](media/interface/grupos-claro.gif).

Ao arrastar:

- **Só a alça arrasta.** Clicar no resto do cartão continua abrindo o repositório.
- **Antes de soltar, o destino diz o que vai acontecer:** "Soltar para criar um grupo com api", "Mover para Backend", "Tirar do grupo".
- **Soltar sobre outro cartão** cria um grupo só onde os repositórios estão soltos (na visão **Todos** e em **Sem grupo**). Dentro de um grupo, soltar sobre um cartão põe no grupo.
- **O grupo novo se chama "Novo grupo"** ("Novo grupo 2", se esse já existe). O campo do nome já abre no título do grupo, com o nome selecionado: digite e aperte **Enter**. **Esc** mantém o nome.
- **Na visão Todos ou Favoritos**, criar um grupo leva para a visão **Grupos**, para você ver o resultado.
- **Grupo recolhido:** pare em cima dele por 1 segundo, e ele abre.
- **Esc** durante o arraste cancela.
- **Grupo vazio** mostra uma moldura tracejada: é só soltar ali.
- **Primeira vez:** com 3 repositórios ou mais e nenhum grupo, uma dica no topo da lista explica como criar um grupo arrastando. Depois de **Entendi** (ou do primeiro grupo), ela não volta.

Pelo teclado:

1. Vá até a alça do repositório com **Tab**.
2. Aperte **Espaço** para pegar.
3. Use as setas para escolher o destino. O leitor de tela diz cada um, por exemplo: "api: Mover para Backend (2 de 4)".
4. Aperte **Espaço** ou **Enter** para soltar, ou **Esc** para cancelar.

Ao trocar o nome:

- **Enter** salva, **Esc** cancela, e clicar fora salva.
- **Emoji e acentos valem:** "💰 Sistema financeiro", "🛒 Comercial". O emoji entra onde está o cursor.
- **O limite é de 60 caracteres visíveis.** Um emoji conta como 1, mesmo os feitos de várias partes (👨‍👩‍👧, 👍🏽). O contador ao lado do campo mostra quantos já foram.
- **Nome vazio, repetido ou longo demais não é salvo.** O motivo aparece embaixo do campo.

![A dica de primeira vez, arrastar pelo teclado e mudar a ordem dos grupos](media/interface/grupos-ordem-escuro.gif)

Tema claro: [a mesma sequência](media/interface/grupos-ordem-claro.gif).

![Arrastar pela alça e criar grupos](media/interface/grupos-alca-escuro.gif)

Tema claro: [a mesma sequência](media/interface/grupos-alca-claro.gif).

![Arrastar para um grupo e selecionar vários](media/interface/grupos-arrastar-escuro.gif)

Tema claro: [a mesma sequência](media/interface/grupos-arrastar-claro.gif).

## Aba Alterações (referência: IntelliJ)

- **Lista de arquivos** em três grupos: **No commit** (o que vai no próximo commit), **Fora do commit** (arquivos que o Git já acompanha, ainda sem nada no stage) e **Novos** (que o Git ainda não acompanha). Cada grupo mostra quantos arquivos tem; clique no título para recolher. Cada linha tem a caixa (marcada = no commit, parcial = parte no stage, com a marca *parcial*; vazia = fora) e a letra do estado colorida (M, A, D, R, novo).
- **Rodapé da lista:** **Incluir tudo** põe no commit tudo o que está fora; **Descartar** descarta os arquivos selecionados (ou o arquivo aberto), com confirmação e *Desfazer*.
- **Seleção múltipla:** clique, Ctrl+clique, Shift+clique, Ctrl+A e retângulo (arrastar no espaço vazio). **Arraste** a seleção para *No commit* para incluí-la e para *Fora do commit* ou *Novos* para tirá-la do commit. Espaço marca/desmarca; ↑/↓ navegam.
- **Menu de contexto** (botão do meio ou direito, em arquivo ou grupo): descartar alterações, incluir/remover do commit, adicionar ao `.gitignore`, copiar caminho/nome, mostrar na pasta, abrir. Descartes pedem confirmação, guardam cópia em `GitNexusData/discarded` e oferecem **Desfazer**.
- **Diff lado a lado** (HEAD x working tree) com numeração, trechos inalterados recolhíveis e botões por linha (`›`) e por bloco (`»`) para descartar. As linhas adicionadas e removidas têm um fundo suave (verde e vermelho); numa linha alterada, o lado antigo fica vermelho e o novo, verde. **Barra do diff:** o arquivo aberto, quantas linhas entraram e saíram (**+6 −2**), **Lado a lado | Unificado** em dois ícones e o menu **···**, que diz onde você está ("arquivo 2 de 4 · diferença 1 de 2") e traz a navegação — diferença anterior (Shift+F7), próxima (F7), arquivo anterior (Alt+←), próximo (Alt+→) —, *O que comparar* e *Recolher inalteradas*. Os atalhos funcionam sem abrir o menu. A diferença atual fica destacada; na primeira/última diferença, F7/Shift+F7 pulam para o arquivo anterior/próximo da lista (inclusive os novos) e funcionam sem clicar antes em nenhum arquivo.
- **Painel de commit:** **Novo commit**, com o selo da política ao lado (verde, *Política do time*, quando vale a do time; clique para ver as regras). Escolha o **tipo** nos chips, preencha **escopo** e **ticket** (lado a lado) e o **título**, com o contador embaixo ("30 de 50"; fica vermelho acima do limite). *Breaking changes* e a pré-visualização da mensagem ficam recolhidas em **Breaking changes e pré-visualização**. No pé do painel: **Commit (N arquivos)** e **Commit e push**, que faz o commit e envia em seguida (sem upstream, pergunta para onde publicar; desligado ao emendar ou no modo fixup). Hooks, assinatura, política e o scanner de segredos valem para os dois.

  ![Alterações e painel de commit, antes e depois](media/interface/alteracoes-escuro.gif)

  Tema claro: [antes e depois](media/interface/alteracoes-claro.gif).
- **Assinar o commit** (caixa no formulário de commit): assina com a sua chave **GPG, SSH ou X.509**, do jeito que o git está configurado (`user.signingkey`, `gpg.format`). A caixa **começa marcada se `commit.gpgsign` está ligado** (o git assina todo commit sozinho) e a nota ao lado diz se há chave configurada; marcar assina este commit (`-S`) e **desmarcar não assina mesmo com `commit.gpgsign` ligado** (`--no-gpg-sign`). Vale também ao **emendar**. Se a assinatura falhar (chave que não existe, gpg ou ssh-agent fora do ar, frase-senha errada) o app explica a causa em vez de mostrar "commit rejeitado", e nenhum commit é criado. A **frase-senha de uma chave SSH** é pedida pelo diálogo de credenciais; a do GPG, pelo pinentry do próprio gpg.
- **Emendar o último commit** (caixa no formulário de commit): carrega a mensagem do último commit nos campos (tipo, escopo, título, corpo, ticket, breaking change), inclui o que está no stage no mesmo commit e roda `git commit --amend`, com os mesmos hooks e a mesma validação (política do time incluída). Sem nada no stage, só troca a mensagem. Desmarcar devolve o rascunho que estava no formulário. Se o commit **já foi enviado** ao remoto, o app avisa que emendar reescreve o histórico publicado e só habilita o botão depois de você confirmar; o envio seguinte precisará ser forçado com segurança (veja *Enviar com segurança*, em *Sincronização com o remoto*).
- **Corrigir um commit anterior (fixup)** (caixa no formulário de commit): o que está no stage vira um commit `fixup!`, `squash!` ou `amend!` de um commit anterior da branch, para entrar no lugar certo depois.
  - **Qual commit:** a lista traz os commits da branch ainda não enviados, com busca por assunto ou hash. O app **sugere** o commit que escreveu a maior parte das linhas que você mudou (pelo `git blame` dessas linhas) e diz quanto: "este commit escreveu 80% das linhas". Sem um commit claro (linhas de vários commits, só arquivos novos, linhas da base já enviada), não sugere. "Mostrar também os enviados" inclui os commits que já estão no remoto; escolher um deles avisa que juntar reescreve a história publicada (vai precisar de push --force) e só libera o botão depois da confirmação. Se o stage tem arquivos que o commit escolhido nunca mexeu, o app avisa: talvez sejam de outro commit.
  - **Os tipos:** **fixup!** junta as mudanças e mantém a mensagem do commit; **squash!** junta e acrescenta um texto à mensagem; **amend!** (Git 2.32 ou mais novo) junta, se houver stage, e troca a mensagem pela que você escrever nos campos do formulário, que seguem as regras do time. Sem nada no stage, o amend! só troca a mensagem. Os hooks do repositório rodam como num commit comum, e o linter aceita os prefixos `fixup!`, `squash!` e `amend!` por regra própria.
  - **Juntar agora:** com commits `fixup!` pendentes, uma faixa no formulário avisa quantos são. **Juntar agora** abre a prévia: como fica cada commit, o que entra nele e a mensagem nova do amend!, os fixups sem alvo (ficam como estão) e, se algum commit do trecho já foi enviado, o aviso com confirmação. Quem junta é o próprio Git (`git rebase -i --autosquash`), na mesma ordem que ele usaria no terminal, com **backup** antes (dá para voltar em Ferramentas › Operações). Com alterações não commitadas, merge ou rebase em andamento, HEAD solto ou commits de merge no trecho, o app explica por que não dá e não mexe em nada. Se juntar der conflito, o rebase para como um rebase interativo, e você resolve e continua, ou cancela para voltar como estava.
  - No **grafo**, cada commit de correção tem o selo "fixup de abc1234". Na **paleta** (Ctrl+K): *Commit como fixup…* e *Juntar commits fixup*.

  ![Escolher o commit a corrigir, ver o selo no grafo e juntar](media/interface/fixup-escuro.gif)

  Tema claro: [a mesma sequência](media/interface/fixup-claro.gif).
- **Codificação do arquivo** (barra de status, embaixo): mostra o caminho do arquivo aberto no diff e, à direita, a codificação em que ele foi lido (`UTF-8`, `Windows-1252`…). O app detecta sozinho (BOM, UTF-8 válido; senão Windows-1252, o legado mais comum no Windows). **Clicar na codificação** abre a lista, com pesquisa e por grupo (Unicode, Europa Ocidental/Central, Cirílico, Grego, Turco, Hebraico, Árabe, Tailandês, Japonês, Chinês, Coreano…), com as opções de editores como o Notepad++ e o IntelliJ: UTF-8 (com e sem BOM), UTF-16 e UTF-32 (LE/BE, com e sem BOM), UTF-7, Windows-125x, ISO-8859-x, IBM437/850/852/866…, KOI8, Mac, Shift_JIS, EUC-JP/KR, GBK, GB18030, Big5 e outras. Escolher **recarrega o diff** nessa codificação; a escolha fica lembrada **por arquivo** e *Automática* volta à detectada. O arquivo em disco **não é convertido**.
  **Integridade:** abrir o diff só lê. Quando o app grava (descartar linha/bloco, incluir linha/bloco no stage, resolver conflito), regrava **na mesma codificação em que leu**, com o mesmo BOM, de modo que os bytes que você não editou não mudam (antes tudo era regravado como UTF-8 e trocava "ç", "ã" por "�" em arquivos Windows-1252). Se o arquivo tem bytes que não existem na codificação em uso (por exemplo, um arquivo Windows-1252 lido como UTF-8, que mostra "�"), o rodapé avisa e as ações que gravam ficam **desligadas** até você escolher a codificação certa. E se o texto tiver um caractere que a codificação não representa, a gravação é **recusada** com a explicação, em vez de trocá-lo por "?". O fim de linha (CRLF/LF) é tratado à parte e não depende da codificação.
- **Abrir no terminal e no editor:** os botões **Terminal** e **Editor** do cabeçalho (e os comandos *Abrir o repositório no terminal / no editor* da paleta) abrem a pasta do repositório fora do app. Terminal: Windows Terminal, depois PowerShell e Prompt de Comando (Windows; num repositório do **WSL2**, o terminal abre **dentro** da distribuição, na pasta Linux); Terminal (macOS); o emulador padrão, GNOME Terminal, Konsole, xfce4-terminal ou xterm (Linux). Editor: VS Code ou VSCodium, se instalados (no Windows o app procura o `Code.exe`; instalações só pelo `code.cmd` do PATH não são usadas; num repositório do WSL2 eles abrem pela extensão WSL, `--remote wsl+<distro>`). Nada passa pelo shell: o caminho vai como argumento, então pastas com `&` ou aspas no nome são seguras. Só abre pastas que são repositórios (têm `.git`). Se não achar o programa, o app avisa.
- **Painéis laterais recolhíveis, com nome:** as faixas finas nas bordas (*Alterações* à esquerda, *Commit* à direita; *Conflitos* na tela de merge) mostram o nome de cada painel, com um contador (arquivos pendentes / arquivos no commit). Clique na faixa para recolher ou reabrir o painel e dar mais espaço ao diff; o estado é lembrado.
- **Log do Git** (parte de baixo da tela, recolhível como no IntelliJ): cada comando `git` que o app executa naquele repositório, com horário, resultado (✓/✗) e duração. Veja [Log do Git: o que você fez e o que o app faz sozinho](#log-do-git-o-que-você-fez-e-o-que-o-app-faz-sozinho).
- **Stage por linha e por bloco:** *O que comparar* (no menu **···** da barra do diff: *Tudo*, *Pendente* ou *No commit*) escolhe o que comparar; fora de *Tudo*, a barra mostra a escolha ao lado do arquivo. Em **Pendente** (índice x disco) cada linha tem **+** e cada bloco **⊕** para incluir no commit só aquele trecho; em **No commit** (HEAD x índice) **−** e **⊖** tiram o trecho do commit. Só o índice é alterado (o disco não muda), há *Desfazer* no aviso, e o commit parcial deixa o resto pendente. Funciona também em arquivos novos.

## Log do Git: o que você fez e o que o app faz sozinho

![O log com "Minhas ações": o stage, o commit e a busca do remoto](media/interface/log-minhas-escuro.png)

O log (parte de baixo da tela, **Ctrl+Shift+L**) guarda cada comando `git` do repositório, e cada um sabe **quem o pediu**: você (um botão, comando da paleta ou atalho) ou o app por conta própria (atualizar o status, as listas dos painéis, o resumo da tela inicial, as buscas e o índice de busca). Sem essa separação, um repositório aberto por alguns minutos passava de cem comandos e o que você fez se perdia no meio.

- **Minhas ações** (padrão): o que você pediu **e todo comando que altera o repositório**, mesmo vindo do app (a busca automática, por exemplo, tem a marca *segundo plano*). Aberto o repositório e deixado em paz, a lista continua vazia.
- **Tudo:** inclui as consultas do app, com a marca *segundo plano*. **Só leitura:** as consultas (`status`, `log`, `diff`…), de quem for. **Erros:** o que falhou e importa (veja abaixo).
- O rodapé mostra **quantas ações são suas** e, discreto, quantos comandos o app fez em segundo plano. Um **ponto vermelho** acende no rodapé recolhido quando chega um erro novo e some ao abrir o log. Um comando de consulta do app que "falha" como parte do funcionamento (uma sonda, uma chave de configuração que não existe) não conta como erro; um erro seu, ou de um comando que altera o repositório, conta, e já aparece com o motivo aberto.
- **Buscar no log** pelo texto do comando ou da saída. Em cada linha, **copiar o comando** e **copiar a saída** (aparecem ao passar o mouse ou com o foco na linha; a saída também abre e fecha por um botão, por teclado). **Copiar** leva o que está na tela; **Limpar** esvazia.
- **Exportar** baixa o log da sessão inteira num `.txt` (hora, origem, resultado, duração, comando e a saída recuada) para anexar a um relato de problema. **Mascarar caminhos** troca a pasta do repositório por `<repo>` e a sua pasta pessoal por `~`.
- **Privacidade:** senhas e tokens em endereços (`https://usuario:token@…`) e cabeçalhos de autorização são mascarados **antes** de o comando entrar no log (testado), e nada é gravado em disco: o log vive só na memória. O limite (padrão **500 comandos por repositório**; 200, 1000, 2000 ou 5000) se muda em **Configurações > Avançado**.

![Tudo: as consultas do app com a marca "segundo plano" e as ações em destaque](media/interface/log-tudo-escuro.png)

![Um erro novo: ponto vermelho no rodapé recolhido](media/interface/log-ponto-escuro.png)

![Erros com a saída aberta](media/interface/log-erro-escuro.png)

Tema claro: [Minhas ações](media/interface/log-minhas-claro.png), [Tudo](media/interface/log-tudo-claro.png), [o ponto de erro](media/interface/log-ponto-claro.png) e [Erros](media/interface/log-erro-claro.png).

## Histórico: a lista de commits

![A lista do Histórico, com o detalhe do commit ao lado](media/interface/grafo-lista-1500-escuro.png)

**A barra** (uma linha só): a **busca na história** (o campo, com **Opções da busca** ao lado), os filtros ligados como chips, **Filtros**, **Comparar** e **Exibir ▾**. *Exibir* reúne o que não precisa ficar à vista: mostrar ou esconder o **detalhe do commit** e pô-lo **ao lado** ou **embaixo**, a **densidade**, as **colunas** e **Recarregar**.

![O histórico: barra única, grafo leve, o Exibir e a comparação](media/interface/historico-escuro.gif)

Cada commit é uma linha com **traçado**, **mensagem** (com os chips), **autor** (avatar com iniciais; a cor é estável por e-mail), **data** (relativa até uma semana, depois `dd/mm/aa`; o tooltip traz a data inteira com o fuso) e **hash** (7 caracteres; clicar nele, ou **Ctrl+C** com a linha selecionada, copia).

- **Selos de referência** (tingidos, e a diferença não é só de cor): **HEAD** com a palavra "HEAD" antes do nome do branch, branches **locais** com o ícone de branch, **remotas** com a nuvem (`origin/main`) e **tags** com o ícone de etiqueta. Mais de três viram "+N" (a lista completa no tooltip). Na linha do HEAD aparece o **↑ ↓** em relação ao remoto.
- **Estado do commit:** uma seta ↑ marca o que **ainda não foi publicado** (nenhum remoto o alcança), um ✓ o que já foi; o **merge** (dois pais) leva a marca *merge* e o nó em anel, com os pais no tooltip. Sem remotos o estado não aparece (não há com o que comparar).
- **Traçado:** linhas finas (1,5 px) com curvas nos cruzamentos, nós pequenos e **8 cores suaves e fixas** (cada lane sempre com a mesma cor, com contraste de pelo menos 3:1 nos dois temas); as lanes se estreitam quando são muitas, e o commit selecionado ganha traço um pouco mais grosso e nó maior. A linha escolhida fica com o fundo tingido; com o foco na lista, ela ganha uma barra azul à esquerda.
- **Colunas:** arraste a divisória à esquerda de *Autor*, *Data* ou *Hash* (ou use as **setas** com o foco nela, **Shift** de 32 em 32, **Enter** ou duplo clique para voltar ao padrão); o botão **⋯** do cabeçalho (ou o botão direito nele), ou **Exibir ▾**, liga e desliga colunas e restaura o padrão. Larguras e colunas ocultas ficam **lembradas por repositório**. Em janela estreita, ou com o detalhe aberto, as colunas que não cabem saem da direita para a esquerda (hash, data, autor): a mensagem nunca fica menor que 220 px, e nada se sobrepõe nem ganha rolagem lateral.
- **Densidade** (em **Exibir ▾**): *Compacta* (linhas de 24 px, padrão) ou *Confortável* (32 px).
- **Listas grandes:** a lista é **virtual** (só as linhas à vista existem) e o histórico vem em **páginas**: 200 commits primeiro, o resto ao rolar (sem botão). O traçado é calculado página a página.
- **Repositório grande (5 mil commits ou mais):** na primeira abertura do Histórico, o app escreve o **commit-graph** do Git (`git commit-graph write --reachable`, em segundo plano, uma vez). É o mesmo arquivo que o `git gc` e o `git maintenance` escrevem; um clone novo ainda não o tem. Sem ele, o Git precisa percorrer todos os commits antes de mostrar o primeiro. O comando aparece no **Log do Git**. O app não o escreve se você desligou o commit-graph (`core.commitGraph=false` ou `gc.writeCommitGraph=false`), nem em clone raso.
- **Desempenho medido** (1º/12/2026, Windows 11, Edge sem janela; `grafo-100-mil.mjs`, com 100 mil commits e 2499 merges):

  | O que se mede | Meta | Medido |
  |---|---|---|
  | Primeiro commit na tela, com o commit-graph | até 300 ms | **220 a 260 ms** |
  | Primeiro commit na tela, na primeira abertura (sem o commit-graph) | — | **0,8 a 1,5 s** |
  | Rolar com a roda, no meio dos 100 mil | 60 quadros por segundo | **59 quadros por segundo** (95% dos quadros em 17 ms) |
  | Pular 400 linhas por quadro (arrastar a barra) | — | **24 a 30 quadros por segundo** (todas as linhas da janela são trocadas a cada quadro) |
  | Carregar os 100 mil, rolando até o fim | — | **17 a 18 s** (50 páginas de 2000) |
- **Teclado e leitor de tela:** a lista é um `listbox` (uma tabulação) com opções; **↑ ↓ Home End PgUp PgDn** movem a seleção, **Enter** leva o foco ao detalhe, **Ctrl+C** copia o hash, **Menu** ou **Shift+F10** abre o menu da linha. O nome de cada linha diz tudo em texto: assunto, autor, quando, referências e estado ("só local, ainda não enviado", "merge de a1b2c3d, e4f5a6b").
- **Menu da linha** (botão direito, Menu ou Shift+F10): copiar hash, copiar a mensagem, **criar branch aqui…** (nasce no commit, sem trocar a atual), criar tag aqui, rebase interativo a partir daqui, cherry-pick e reverter.

- **Filtros:** o botão **Filtros** abre um painel com **Branches** (*Atual*, o padrão; *Todos*; *Locais*; *Escolher…*, com a lista de branches ou tags), **Mostrar remotos**, **Mostrar tags**, **Ocultar merges**, **Só não publicados**, **Autor** (com sugestões do repositório e **Só eu**, que usa o `user.email`), **Período** (*Hoje*, *7 dias*, *30 dias* ou *Intervalo* com as datas que o Git entende, como `2026-11-01` e `7 days ago`) e **Pasta ou arquivo** (com **Resumir**, que mostra só as pontas de branch e tag). Tudo é feito pelo Git (`git log`), não na tela, então vale em históricos grandes; os filtros se **combinam**, aparecem como **chips** (cada um se remove com o ✕; **Limpar tudo** volta ao padrão) e o contador diz **"N de M commits"**. A escolha fica **lembrada por repositório**, e **Favoritos** guarda combinações com nome ("Meus commits da semana"). Com *autor* ou *sem merges* a lista segue sem o traçado de lanes (o resultado deixa de ser contínuo).

![Os filtros do grafo: branches, autor, período e pasta](media/interface/grafo-filtros-popover.png)

- **Detalhe fixo:** o detalhe do commit fica **sempre ao lado da lista** (ou **embaixo**: *Exibir ▾ › Ao lado | Embaixo*; lá também se esconde o detalhe, e escolher a posição o mostra de novo se estiver escondido), com a **divisória arrastável** (ou pelas setas, **Shift** de 32 em 32, **Enter** ou duplo clique para o padrão); a posição e o tamanho ficam lembrados por repositório. Sem commit escolhido ele mostra "Selecione um commit" e a dica de teclado; **Esc** o fecha (a lista fica inteira) e escolher outro commit o reabre. O cabeçalho traz os selos (merge, branches e tags do commit), o assunto e o corpo (recolhido, com "Mostrar a mensagem inteira"), o autor e "há 2 h" (a data inteira no tooltip), o hash (com o botão de copiar), os **pais clicáveis** e a assinatura (verificada, inválida ou não verificada, quando o commit é assinado). Logo abaixo, a barra de **ações discretas**: **Cherry-pick**, **Criar tag**, **Nova branch** (nasce no commit, sem trocar a atual), **Reverter** e **···**, com o rebase interativo a partir daqui, **Onde está este commit?** (os branches e as tags que o contêm, sob demanda) e copiar o hash. Os arquivos mostram o estado (**Renomeado** com o nome antigo), a contagem **+3 −1 em texto** e uma barra proporcional só como reforço, com filtro por nome e **Agrupar por pasta**; escolher um arquivo abre o diff (**]** e **[** saltam entre trechos, **n** e **p** entre arquivos; diff muito grande vem cortado, com "Mostrar tudo"). Deixe o foco na lista: **↑ ↓** ou **J K** trocam de commit e o detalhe acompanha (com pausa de 120 ms, sem pedir ao Git a cada tecla; os últimos 20 commits ficam em cache), **Tab** vai aos arquivos e **Alt+←** volta ao commit visitado antes.
- **Como ver o diff** (detalhe e comparação): **Lado a lado** (antes à esquerda, depois à direita, com o número da linha dos dois lados) ou **Unificado**. É a mesma escolha de Alterações: trocar num lugar vale nos outros. Com o painel estreito (menos de 640 px) o lado a lado vira unificado e a tela avisa; alargue o detalhe pela divisória (ou ponha-o **Embaixo**) para ver as duas colunas. **Palavra por palavra** (ligado por padrão) marca o que mudou **dentro** de cada linha alterada, comparando a linha removida com a que entrou no lugar dela. No detalhe, **Um arquivo | Todos os arquivos** escolhe entre o diff do arquivo escolhido e o de **todos, um abaixo do outro**: o topo diz quantos arquivos, quantos estão abertos e o total de **+/−**, com **Expandir todos** e **Recolher todos**; cada arquivo abre e fecha pelo cabeçalho (os 10 primeiros já vêm abertos, e cada diff só é pedido ao Git quando o arquivo abre). Escolher um arquivo na lista leva à seção dele, e **n**/**p** dentro de um diff vão ao arquivo seguinte e ao anterior.
- **Comparar revisões:** **Comparar…** (cabeçalho), **Comparar com o HEAD** e **Comparar com…** (menu da linha), **Ctrl+clique em dois commits** ou **Comparar duas revisões…** na paleta (`Ctrl+K`) abrem a comparação entre uma **base** e um **alvo** (branch, tag, hash ou `HEAD~3`; o que não existe vira "A revisão "x" não existe."). O cabeçalho mostra as duas revisões lado a lado (base → alvo) com o botão de **inverter**; o resumo vem em selos: **N commits a mais** e **N commits a menos** (como `git log base..alvo` e `alvo..base`), **N arquivos** e a **previsão de conflito** ao trazer o alvo para a base ("sem conflito previsto" ou quantos arquivos devem conflitar; nada muda no repositório), além do ancestral comum; as abas são **Commits** (cada um abre o detalhe ao lado), **Arquivos** (estado, renomeação e contagem) e **Diff** (o do arquivo escolhido). Em *Desde o ancestral comum* (`a...b`) vê-se o que o alvo introduziu; em *Entre os dois estados* (`a b`), a diferença de como os dois estão agora. **Trocar** inverte os lados e **Copiar a lista** leva hash e assunto dos commits a mais em Markdown (descrição de PR, changelog).
- **Ações da comparação:** também se chega a ela pelo **seletor de branch** (no menu de uma branch, *Comparar 'x' com 'atual'*) e pela **lista de tags** (*Comparar*: o que mudou da tag até o commit atual). Entre os commits **a mais**, marque os que quer (a caixa do título do grupo marca todos) e use **Cherry-pick dos escolhidos (N)**, no alto à direita: eles são aplicados na branch atual **do mais antigo ao mais novo, numa sequência só** do Git. O que já está na branch é pulado; se parar por conflito, *Continuar* aplica os que faltam e *Abortar* desfaz todos. Commit de merge se aplica sozinho, pelo detalhe. Com uma conta do GitHub ou do GitLab conectada (Ferramentas › PRs / MRs e CI), **Criar PR** (ou **Criar MR**) abre o pedido **do alvo para a base**, com título e descrição sugeridos pelos Conventional Commits, rascunho e "enviar a branch antes". Vale quando o alvo é uma branch local e a base é uma branch, local ou remota.

![O detalhe fixo ao lado da lista: cabeçalho, arquivos com contagem e a renomeação](media/interface/grafo-detalhe-fixo.png)

![Comparar duas revisões: commits a mais e a menos](media/interface/grafo-comparar-commits.png)

![O diff lado a lado no detalhe, com a palavra que mudou marcada](media/interface/grafo-detalhe-lado-a-lado.png)

![Todos os arquivos do commit, cada um recolhível, com a estatística no topo](media/interface/grafo-detalhe-todos-arquivos.png)

![Cherry-pick de vários commits escolhidos na comparação, com a confirmação na ordem em que serão aplicados](media/interface/grafo-comparar-cherry-pick-varios.png)

![Em 800 px, com o detalhe aberto: as colunas que não cabem saem](media/interface/grafo-lista-800-claro.png)

![O menu da linha, no tema claro](media/interface/grafo-lista-menu-claro.png)

<details>
<summary>As mesmas telas no tema claro: filtros, detalhe e comparação</summary>

![Os filtros do grafo, no tema claro](media/interface/grafo-filtros-popover-claro.png)

![O chip do filtro "7 dias", no tema claro](media/interface/grafo-filtros-chips-claro.png)

![O detalhe fixo ao lado da lista, no tema claro](media/interface/grafo-detalhe-fixo-claro.png)

![O diff lado a lado no detalhe, no tema claro](media/interface/grafo-detalhe-lado-a-lado-claro.png)

![Todos os arquivos do commit, no tema claro](media/interface/grafo-detalhe-todos-arquivos-claro.png)

![Comparar duas revisões, no tema claro](media/interface/grafo-comparar-commits-claro.png)

![O diff entre os dois estados na comparação, no tema claro](media/interface/grafo-comparar-diff-claro.png)

![Cherry-pick de vários commits, no tema claro](media/interface/grafo-comparar-cherry-pick-varios-claro.png)

</details>

Tema claro: [lista](media/interface/grafo-lista-1500-claro.png). Escuro: [800 px](media/interface/grafo-lista-800-escuro.png) e [o menu](media/interface/grafo-lista-menu-escuro.png).

## Seletor de branch

No cabeçalho do repositório, a branch atual é um botão (ícone de branch, nome e seta). Clicar abre o painel:

- **Busca** no topo, nas branches **locais e remotas**: digite parte do nome (o trecho encontrado fica realçado) e as seções se abrem sozinhas. Esc ou clique fora fecham.
- **Ações:** *Pull na branch atual* (busca do remoto e atualiza só por fast-forward, guardando e devolvendo as suas alterações locais) e *Ir para tag ou commit…* (deixa o HEAD desanexado). No **rodapé**: *Nova branch…* e *Limpar mergeadas…*. Duas caixas: *Só desatualizadas* (mostra só as branches locais atrás do remoto, divergidas ou com a remota apagada; funciona junto da pesquisa) e *Fetch automático* (veja abaixo).
- **Listas:** *Recentes* (as últimas branches em que você esteve, pelo reflog), *Locais* e *Remotas* (agrupadas por remoto). Cada linha local mostra o mesmo indicador de sincronização do cabeçalho e, à direita, há quanto tempo foi o último commit; a atual vem marcada como **atual**. Com o mouse por cima de uma linha aparecem **Trocar** e **⋯** (o menu da branch); pelo teclado, Enter troca e → abre o menu.
- **Menu de cada branch** (clique na linha, ou → no teclado; duplo clique ou Enter faz o checkout): *Trocar para esta branch* (numa remota, cria a branch local que a acompanha), *Nova branch a partir dela…*, *Merge dela na atual*, *Rebase da atual sobre ela* (pede confirmação, porque reescreve o histórico), *Pull na atual com rebase ou com merge* (branches remotas) e *Excluir* (só branch local; se ela tiver commits que não estão em nenhuma outra, pede uma segunda confirmação). Numa branch local há também *Renomear…*.
- **Nova branch a partir da mais recente:** por padrão o diálogo cria a partir de **origin/main (ou a branch principal do remoto) depois de buscá-la**, isto é, da versão mais recente do remoto, e não da cópia local que pode estar velha. Se não houver rede, usa a última cópia local e avisa. Também dá criar a partir da branch atual ou de qualquer outra, e escolher se quer trocar para a nova. A nova branch **não passa a acompanhar a `main`** (um pull nela não traria a main).
- **Conflitos:** se um merge, rebase ou pull parar por conflitos, o app não mostra erro: a operação fica em andamento e leva você à tela de conflitos (o rebase tem a faixa própria no topo).
- Se houver alterações locais que seriam sobrescritas, a troca é recusada com a explicação (faça commit ou guarde com stash antes).

![O seletor de branch: busca no topo, as ações na linha e o rodapé](media/interface/seletor-de-branch.png)

### Previsão de conflito

Antes de um merge, de um rebase ou de um cherry-pick, a confirmação **diz se vai dar conflito**. Assim você decide antes de começar, e não depois de ver 14 arquivos em conflito.

- **Onde aparece:**
  - na confirmação de **Merge** e de **Rebase** do seletor de branch (o merge agora também pede confirmação);
  - na confirmação de **Cherry-pick** do grafo e da comparação.
- **O que diz:** primeiro "Prevendo conflitos…", depois um destes:
  - **Merge limpo: nenhum conflito** (verde);
  - **N arquivo(s) em conflito** (âmbar), com a lista e o tipo de cada um: conteúdo, criado dos dois lados, mudado de um lado e apagado do outro, renomeado, binário ou submódulo;
  - no rebase e no cherry-pick, **em que commit** o primeiro conflito aparece, por exemplo "no commit 2 de 3";
  - **Não dá para prever**, com o motivo (Git antigo demais, histórias sem nada em comum, mais de 30 segundos).
- **Não bloqueia nada:** é só informação. O botão de confirmar continua lá.
- **Não muda nada:** o Git calcula o resultado em memória (`git merge-tree`). O índice, os arquivos e as branches ficam como estão; cancelar deixa tudo igual. O cálculo cria objetos soltos no repositório, que o `git gc` apaga depois.
- **Precisa do Git 2.38** para o merge e do **2.40** para rebase e cherry-pick. Com um Git mais antigo, a confirmação diz isso e oferece **Atualizar o Git**.
- **É rápido:** num repositório com 20 mil arquivos, a previsão levou menos de 1 segundo. Fechar a confirmação antes do fim cancela a conta.

![Previsão de conflito: o rebase que vai conflitar no 2º commit, o merge com conflito e o merge limpo](media/interface/previsao-conflito-escuro.gif)

Tema claro: [a mesma sequência](media/interface/previsao-conflito-claro.gif).

## Sincronização com o remoto

O GitNexus mostra, sem você pedir, se a branch está desatualizada e deixa resolver ali mesmo. O mesmo indicador aparece no cabeçalho do repositório, nas linhas do seletor de branch e na lista de repositórios, sempre com número, texto no tooltip e nome acessível (a informação nunca depende só da cor):

| Indicador | Significado |
|---|---|
| *(nada)* | em dia com o upstream |
| **↓N** (âmbar) | o remoto tem N commits que a branch ainda não tem |
| **↑N** (verde) | a branch tem N commits que ainda não foram enviados |
| **↓N ↑M !** | divergida: os dois ao mesmo tempo |
| **∅** (cinza) | a branch não tem upstream (não acompanha nenhuma branch remota) |
| **!** (vermelho) | o upstream está configurado, mas a branch remota foi apagada |
| **↓N main** | na tela do repositório: a branch está N commits atrás da branch principal do remoto (`origin/main`), que o upstream não mostra (as branches criadas pelo app não acompanham a main) |

- **Botão de sincronização** (ao lado do seletor de branch, como o *Fetch/Pull/Push origin* do GitHub Desktop): o rótulo e a ação mudam com o estado. *Fetch origin* (em dia), *Pull origin ↓N* (atrás: traz os commits por fast-forward), *Enviar origin ↑N* (à frente), *Publicar branch* (sem upstream, ou com a remota apagada: envia e cria o upstream) e *Sincronizar ↑N ↓M* (divergida: abre o painel para escolher). O botão **Recarregar** só relê o status local (F5); quem fala com o remoto é o botão de sincronização.
- **Painel de sincronização** (a seta ao lado do botão): lista os commits que **chegam** e os que **saem** (hash, assunto, autor, há quanto tempo; os 20 mais recentes e "e mais N"). Sem upstream, lista o que ainda não foi publicado. Divergida: *Pull com merge* ou *Pull com rebase* (o rebase pede confirmação, porque reescreve o histórico da branch).
- **Pull com alterações locais**, como o *Update* do IntelliJ: o app guarda as alterações ainda não commitadas (stash), atualiza e as devolve no fim. Se a devolução conflitar, as alterações **continuam no stash**, nada se perde, e o app avisa e leva aos conflitos. Se a atualização falha antes de mudar algo (rede, divergência), as alterações voltam na hora.
- **Enviar nunca força.** Se o remoto tem commits que a branch não tem, o envio é recusado com a orientação de atualizar antes. A única exceção é o **envio seguro**, abaixo.
- **Enviar com segurança (depois de um rebase ou de um amend):** reescrever o histórico de uma branch já publicada a deixa *divergida* do remoto. No painel de sincronização aparece **Enviar com segurança**, que usa `git push --force-with-lease`: antes de confirmar o app diz quantos commits do remoto serão substituídos, e o git **recusa** se o remoto recebeu commits que você ainda não viu desde a última busca (então ninguém tem o trabalho apagado sem saber). Nunca é oferecido na branch principal (`main`, `master`, `develop`…) nem em `release/*`, nem em branch ainda não publicada, e o núcleo também recusa nesses casos.
- **Andamento visível:** enquanto busca, atualiza ou envia, o botão fica ocupado (*Atualizando… 45%*) e uma barra mostra o progresso: a porcentagem que o git informa (receber objetos, resolver diferenças…) ou uma barra indeterminada quando ele não informa número. Não dá para clicar duas vezes. A busca automática mostra só uma barra discreta.
- **Busca automática:** o app busca do remoto sozinho (`git fetch --all --prune`) ao abrir o repositório, ao voltar o foco para a janela e a cada 5 minutos (dá para mudar nas Configurações), com o mesmo intervalo mínimo por repositório, para o adiante/atrás não ficar velho. É silenciosa: nunca abre diálogo de credencial e não mostra erro quando falha (sem rede, sem credencial). O tooltip do botão do seletor mostra *Última busca no remoto: há 4 min*. Desligue em *Fetch automático*, no painel do seletor de branch.
- **Em relação à branch principal:** numa feature branch, o painel do seletor mostra *Em relação a origin/main: ↑A ↓B* com *Merge de origin/main* e *Rebase sobre origin/main* (o rebase pede confirmação). Não aparece na própria main, com HEAD desanexado nem sem remoto.

## Política do time (`.gitnexus.json`)

Um arquivo `.gitnexus.json` na raiz do repositório define as regras de commit do time. Versionado junto com o código, vale para todos que abrirem o repositório no GitNexus e **sobrepõe** a configuração local de cada pessoa (também no momento de gravar o commit, não só na tela). O botão *Política → Salvar como política do time* cria o arquivo a partir da configuração atual.

```json
{
  "commit": {
    "types": ["feat", "fix", "docs", "refactor", "chore"],
    "scopes": ["auth", "ui", "api"],
    "maxSubjectLength": 72,
    "scopeRequired": true,
    "ticketRequired": true,
    "ticketPattern": "PROJ-\\d+",
    "ticketFromBranch": true
  },
  "secrets": { "mode": "block", "ignorePaths": ["test/fixtures/**"], "maxFileSizeMb": 5 },
  "branches": { "protected": ["producao", "cliente/*"] },
  "lockfiles": { "regenerate": true }
}
```

- **Todos os campos são opcionais.** Campo inválido é ignorado e o problema aparece no formulário de commit.
- **Ticket e tipo pela branch:** em `feature/PROJ-123-login` o ticket `PROJ-123` e o tipo `feat` já vêm preenchidos (o `Refs:` sai na mensagem). Editar o ticket à mão desliga o automático.
- **Branches protegidas:** `branches.protected` lista as branches que a limpeza de branches nunca apaga. O `*` vale qualquer trecho (`cliente/*` protege `cliente/acme` e `cliente/acme/2026`). Elas se somam às que são sempre protegidas: `main`, `master`, `develop`, `development`, `release/*` e `hotfix/*`.
- **Lockfiles:** `lockfiles.regenerate` (padrão `true`) deixa o GitNexus regenerar lockfiles em conflito com o gerenciador de pacotes (veja "Lockfile em conflito" em *Resolver conflitos*). Com `false`, o quadro mostra o comando e não roda nada.
- **Scanner de segredos:** antes de cada commit examina só as linhas *adicionadas* em stage e acusa chaves (AWS, GitHub, GitLab, Slack, Google, Stripe, npm), chaves privadas, JWT, senhas em URL ou atribuídas no código, arquivos sensíveis (`.env`, `*.pem`, `id_rsa`…) e arquivos grandes. O segredo nunca é exibido por inteiro. `mode`: `warn` (avisa e permite "Commitar mesmo assim", padrão), `block` (impede o commit) ou `off`. Falso positivo: comentário `gitnexus:allow-secret` na linha ou o caminho em `ignorePaths`.

## Times e espaços de trabalho

Um **time** junta, num arquivo só, o que um grupo de pessoas usa: os **grupos de repositórios** (com o endereço para clonar), a **política de commit**, as **contas esperadas** (só o servidor, nunca o token) e as **pessoas**. O arquivo se chama `.gitnexus-time.json` e vai para um repositório do time, versionado como qualquer outro. Assim, quem entra no time recebe a mesma organização.

**Pessoal** é o espaço de sempre: os seus grupos e repositórios, sem time.

### Entrar num time

1. Abra a tela **Times** (barra da esquerda, **Ctrl+5**, ou o seletor de time no alto > **Entrar num time…**).
2. Em **Entrar num time**, informe o arquivo `.gitnexus-time.json` ou a pasta que o tem na raiz (por exemplo, um repositório do time já clonado). **Escolher pasta…** abre o seletor.
3. **Entrar.** O time passa a valer na hora.

Se o arquivo tiver um problema, o app diz em texto o que está errado e onde (o grupo, o repositório, a conta). Arquivo com token, senha ou endereço com usuário e senha é **recusado inteiro**, e o valor nunca aparece na tela. Parte que não se entende (um campo desconhecido, um endereço inválido) é ignorada e listada em "partes ignoradas".

### Trocar de time

Pelo **seletor de time**, no alto à esquerda, ou por **Usar este time** na tela Times. Com um time em uso:

- a **tela inicial** mostra só os repositórios do time que estão na máquina, com um aviso de quantos são ("2 de 3");
- a visão **Grupos** mostra os grupos do time. Eles vêm do arquivo: dá para marcar favoritos, mas para mudar um grupo é preciso editar o arquivo;
- a **política do time** vale nos commits dos repositórios dele.

Voltar a **Pessoal** devolve os seus grupos como estavam. Nada se perde na troca, nem os favoritos de cada time.

### A tela Times

À esquerda, Pessoal e os times. À direita, o escolhido:

| Parte | O que mostra |
|---|---|
| **Política do time** | cada regra, ativa ou não: tipos, escopo, ticket, tamanho do título, branches protegidas, segredos e lockfiles |
| **Contas do time** | os servidores que o time usa, **conectada** ou **sem conta** nesta máquina. **Conectar** abre PRs / MRs de um repositório do time naquele servidor, onde você informa o seu token |
| **Pessoas** | nome e papel |
| **Grupos de repositórios** | cada repositório, **nesta máquina** (com **Abrir**) ou **não clonado** (com **Clonar**, que abre o diálogo de clonar já com o endereço) |

**Recarregar** lê de novo o arquivo de cada time e diz o que mudou. O app também relê quando a janela volta ao foco (no máximo uma vez por minuto). Se o arquivo sumir ou estragar, fica a última versão boa, com o motivo na tela. **Exportar configuração** grava uma cópia do arquivo numa pasta. **Sair do time** tira o time da lista, sem apagar o arquivo nem os repositórios.

### Criar um time

Em **Pessoal > Novo time a partir dos seus grupos**, dê um nome e escolha a pasta. O app grava `.gitnexus-time.json` com os seus grupos e o endereço do remoto de cada repositório (repositório sem remoto fica de fora; o arquivo nunca leva credenciais) e não grava por cima de um arquivo que já existe. Depois, acrescente a política, as contas e as pessoas, faça o commit do arquivo num repositório do time, e as outras pessoas entram por ele.

### O arquivo do time

```json
{
  "app": "gitnexus",
  "kind": "team",
  "version": 1,
  "name": "Pagamentos",
  "description": "Pedidos, checkout e Pix.",
  "groups": [
    { "name": "Backend", "repos": [
      { "name": "api-pedidos", "url": "https://github.com/pagamentos-org/api-pedidos.git" },
      "git@gitlab.empresa.com.br:pagamentos/gateway-pix.git"
    ] }
  ],
  "policy": { "commit": { "types": ["feat", "fix"], "ticketRequired": true, "ticketPattern": "PAG-\\d+" }, "secrets": { "mode": "block" } },
  "accounts": [{ "host": "github.com", "org": "pagamentos-org" }, "gitlab.empresa.com.br"],
  "people": [{ "name": "Ana Nunes", "role": "Mantenedora" }]
}
```

- `app`, `kind`, `version` e `name` são obrigatórios. O resto é opcional.
- Um repositório pode ser só o endereço (`https://` ou `ssh`), e uma conta, só o servidor.
- `policy` tem o mesmo formato do [`.gitnexus.json`](#política-do-time-gitnexusjson).
- Limites: arquivo até 1 MB, nome até 60 caracteres, até 50 grupos, 500 repositórios por grupo (2.000 no total), 20 contas e 200 pessoas.

**A política do repositório vence:** um repositório que tem `.gitnexus.json` usa o dele. A política do time é o padrão para os repositórios do time que não têm um. O painel de commit e a barra de status dizem de onde vem a política ("Política do time Pagamentos ativa" e "Política: Pagamentos", ou a do repositório).

![Tela Times, tela inicial do time e painel de commit, antes e depois](media/interface/times-escuro.gif)

Tema claro: [antes e depois](media/interface/times-claro.gif).

## Ferramentas (aba por repositório)

![Ferramentas agrupadas, com o contador do stash e "Mais ferramentas" recolhido](media/interface/ferramentas-simples-escuro.png)

As ferramentas ficam num **menu lateral com grupos**, sempre na mesma ordem: **Desfazer e recuperar** (Operações, Stash), **Inspecionar** (Arquivo: histórico e blame), **Reescrever a história** (Rebase interativo, Resoluções gravadas, Tags, Limpar branches), **Integração** (PRs / MRs e CI, Submódulos, Git LFS) e **Publicar** (Versão e changelog). Setas, Home e End percorrem o menu e a ferramenta muda junto com o foco; a paleta (**Ctrl+K**, "Ferramentas: …") e os atalhos do grafo e do arquivo continuam levando direto a cada uma.

- **Só aparece de cara o que o repositório usa.** **Git LFS** e **Submódulos** só ficam em *Integração* quando o repositório tem `filter=lfs` em algum `.gitattributes` ou um `.gitmodules`; fora disso ficam em **Mais ferramentas** (recolhido, lembrado), para não sumir de quem quer começar a usar. Se você abrir uma delas (pelo menu, pela paleta ou por um atalho), o grupo abre sozinho.
- **Contadores discretos:** **Stash** mostra quantos stashes há e **Submódulos** quantos estão pendentes (não inicializados, desatualizados ou em conflito). Os dois se atualizam quando algo muda no repositório. (Tags sem envio ao remoto exigem consultar o servidor; ficou de fora para a aba não depender de rede.)
- **A ferramenta escolhida é lembrada por repositório.**
- **Largura de leitura:** o painel não se estica por toda a tela larga (até 1280 px).

![Em 1100 px de largura](media/interface/ferramentas-1100-escuro.png)

![Num repositório com LFS e submódulos, ambos em Integração, com o submódulo pendente contado](media/interface/ferramentas-integrado-escuro.png)

Tema claro: [simples](media/interface/ferramentas-simples-claro.png), [1100 px](media/interface/ferramentas-1100-claro.png), [com "Mais ferramentas" aberto](media/interface/ferramentas-mais-aberto-claro.png) e [integrado](media/interface/ferramentas-integrado-claro.png).

- **Operações (desfazer de verdade):** lista tudo o que mudou o HEAD (commits, amends, merges, pulls, rebases, resets, trocas de branch) a partir do reflog. *Desfazer* volta ao estado anterior à operação (e às mais novas), pedindo confirmação com a lista do que será revertido. Commit e amend voltam as alterações ao stage; as demais usam `reset --keep` (preserva o que você tem local e cancela se houver conflito). O próprio desfazer aparece na lista e pode ser desfeito (refazer). Trocas de branch só são desfeitas quando são a operação mais recente, porque o reflog do HEAD não registra de qual branch é cada entrada.
  - **Detalhe de uma operação:** clique em qualquer parte do cartão (fora dos botões) para ver o que entrou e saiu. Nada abre sozinho, e a lista ocupa a largura toda até você escolher. Para fechar, use o **X**, o **Esc**, um novo clique no mesmo cartão ou um clique fora dele.

    ![Operações: o detalhe abre pelo cartão e fecha pelo X](media/interface/operacoes-fechar-escuro.gif)

    Tema claro: [o mesmo](media/interface/operacoes-fechar-claro.gif).
- **Stash (shelf) com nome:** guarde as alterações com um nome (tudo, ou só alguns arquivos; opcionalmente os arquivos novos e mantendo o que já está no stage). Cada stash lista seus arquivos com o diff; dá para **restaurar só alguns arquivos** (recusa se já tiverem alterações locais, a menos que você confirme sobrescrever), aplicar tudo (mantendo ou removendo), **renomear** e excluir. Conflitos ao aplicar são avisados e o stash é mantido.
- **Busca no histórico (aba Histórico):** quando um texto **entrou ou saiu** (com o selo em cada commit), linhas alteradas que casam, mensagem do commit e o **histórico de um trecho**, por branch, intervalo, autor, período e arquivo; veja [Buscar na história](#buscar-na-história). Clicar num commit mostra a mensagem completa, os arquivos alterados e o diff de cada um.
- **Resoluções gravadas (rerere):** o que o Git gravou em `.git/rr-cache`, da mais recente para a mais antiga: **Resolvida** ou **Conflito sem resolução**, a data do último uso, o tamanho, as variantes e, em **Ver**, a prévia (o conflito com `-` e a resolução com `+`). O Git não guarda o nome do arquivo de uma resolução; o nome aparece quando há um conflito aberto que ele está acompanhando, senão a entrada diz "Arquivo não registrado". Ações: **Esquecer** uma (o mesmo conflito volta pendente da próxima vez), **Esquecer todas** (confirma com a contagem), **Reaplicar agora** (`git rerere` nos conflitos abertos) e **Podar antigas** (`git rerere gc`, que apaga as resoluções sem uso há mais de 60 dias e os conflitos sem resolução há mais de 15, ou os prazos de `gc.rerereResolved` e `gc.rerereUnresolved`; confirma com a contagem). No topo, **Lembrar resoluções neste repositório** (`rerere.enabled`) e **Pôr no índice o que o Git resolveu sozinho** (`rerere.autoupdate`). Em *Configurações › Conflitos* ficam os dois valores globais. Esquecer e podar não têm desfazer.

  ![Resoluções gravadas](media/interface/rerere-gestao-escuro.gif)
- **Pesquisar no repositório** (**Ctrl+F** ou **Ctrl+Shift+F**): veja a seção [Pesquisar no repositório](#pesquisar-no-repositório) abaixo; a antiga aba *Buscar no código* de Ferramentas saiu.
- **Submódulos** (seção *Submódulos* em Ferramentas, ou a paleta): mostra uma tabela com **Submódulo**, **Endereço** (com pouco espaço a coluna sai e o endereço fica na dica), **Commit** e **Situação**, e o topo resume o que pede atenção ("3 submódulo(s) · 1 em outro commit"). A situação de cada um: *No commit registrado*, *Não inicializado* (clone feito sem eles), *Em outro commit* (típico depois de um pull que mudou o commit registrado) e *Conflito*, mais a marca **Alterações locais** quando há arquivos modificados dentro dele. **Inicializar** baixa os que faltam (`git submodule update --init --recursive`); **Alinhar** leva cada um ao commit que o repositório registra. Nada é descartado: o submódulo com alterações locais, com conflito ou com **commits próprios que o repositório não registrou** é pulado, e a mensagem diz o motivo. As ações perguntam usuário e senha se o servidor pedir (veja Credenciais).
- **Git LFS** (seção *Git LFS* em Ferramentas, ou a paleta): o LFS guarda arquivos grandes fora do repositório e deixa um **ponteiro** no lugar. O painel detecta o uso (`filter=lfs` em algum `.gitattributes`, inclusive de subpastas) e mostra um cartão com os números (arquivos no LFS, baixados, ainda como ponteiro e o tamanho total que os ponteiros informam) e as regras do `.gitattributes`; o selo **instalado** diz que o `git-lfs` está no computador. Abaixo, a lista dos arquivos, cada um como **Só o ponteiro** (conteúdo ainda não baixado), **Baixado** ou **Fora da pasta**, com o tamanho real, os padrões (`*.psd`…) e um filtro por nome. **Baixar** (um arquivo) e **Baixar os N** (todos os ponteiros) rodam `git lfs pull`, com o diálogo de credenciais se o servidor pedir. Ver o estado não exige o `git-lfs` instalado; baixar exige, e o painel avisa quando ele não está.
- **Tags** (seção *Tags* em Ferramentas): **criar** uma tag no commit atual, ou em outro commit, branch ou tag; sem mensagem ela é *leve* (só um nome), com mensagem é *anotada* (guarda quem criou, quando e o texto: a indicada para releases). O topo diz quantas tags há e quantas ainda não foram enviadas; o formulário de criar fica atrás de **Criar tag** (ele já vem aberto quando o repositório não tem tags). A lista é uma tabela com **Tag** (o nome e a mensagem), **Commit**, **Tipo** (leve ou anotada), **Autor**, **Quando** e **Remoto** (**no remoto** ou **só local**: consulta o remoto; se não der, a coluna fica com "—"), e as ações em ícones no fim da linha. Com pouco espaço (ou com o detalhe aberto ao lado), a tabela esconde Commit e Autor, depois Quando, e o detalhe mostra os três. **Todas / Só locais / No remoto** filtra pela coluna Remoto. **Ir para** deixa o HEAD desanexado na tag; **Enviar** (uma) e **Enviar as que faltam** (todas) levam ao remoto **sem forçar**: se o remoto já tem uma tag com esse nome em outro commit, o envio é recusado. **Apagar** tira só a local; **Apagar no remoto** tira do remoto (os commits continuam), os dois com confirmação. No detalhe de um commit do grafo, **Criar tag aqui** abre as Tags com esse commit como destino.
- **Cherry-pick e revert (aba Histórico):** no detalhe de um commit, **Cherry-pick** aplica as mudanças dele na branch atual (um novo commit, com a mesma mensagem) e **Reverter** cria um commit que desfaz as mudanças dele, sem reescrever o histórico. Os dois pedem confirmação. Em commit de merge usam o primeiro pai. Se parar por **conflitos**, o app abre a tela de conflitos e, na tela do repositório, uma faixa *Cherry-pick (ou Revert) em andamento* com **Continuar** (só habilita depois de resolver e marcar como resolvido) e **Abortar** (volta ao estado de antes). Se as mudanças do commit já estão na branch, o app avisa e não deixa a operação aberta.
- **Merge em andamento (abortar ou concluir):** quando um merge para por conflitos, a mesma faixa aparece na tela do repositório **e** na tela de conflitos: *Merge em andamento. N arquivo(s) em conflito…*. **Abortar** (com confirmação) roda `git merge --abort` e devolve o repositório ao estado de antes do merge; **Continuar** só liga depois que todos os conflitos foram resolvidos e marcados como resolvidos, e conclui o merge com a mensagem padrão (também dá para concluir pelo formulário de commit).
- **Arquivo (histórico e blame):** escolha um arquivo (ou use *Histórico do arquivo* / *Anotar (blame)* no menu do botão do meio, ou os atalhos ⏱ 👤 no detalhe do commit). À esquerda fica a lista dos **commits que mudaram o arquivo** (segue renomeações), com avatar, assunto e idade; à direita, **Blame** ou **Diff**. O **blame** mostra, no começo de cada trecho, o avatar, o commit e a idade, e uma barra que fica mais fraca quanto mais tempo faz que a linha mudou; inclui as linhas ainda não commitadas. Escolher um commit na lista (com o mouse ou as setas) mostra o blame do arquivo **como estava naquele commit**; **Versão atual** volta para hoje. **Diff** mostra o que o commit escolhido (ou o mais recente) mudou no arquivo, e clicar no commit de um trecho do blame abre esse diff.
- **Limpar branches:** apaga as branches que já entraram na base, locais e no remoto. Na prévia, o motivo vem num selo colorido (mergeada em verde, equivalente por squash em azul, remota apagada em amarelo), as protegidas e a atual têm um cadeado no lugar da caixa, e o rodapé diz quantas estão marcadas, lembra do relatório e traz **Apagar N…**. Abra por *Ferramentas → Limpar branches*, pela paleta (Ctrl+K, "limpar branches") ou pelo seletor de branch (*Limpar branches mergeadas…*).
  1. **Escolha** a base (a automática é a principal do remoto), quais branches (locais, remotas ou as duas) e se quer incluir as que entraram por squash ou rebase. *Fetch com prune antes* roda `git fetch --prune` e acha as locais cuja branch no remoto já foi apagada.
  2. **Veja a prévia.** Nada é apagado ainda. Cada branch diz por que pode ser apagada (mergeada, equivalente, remoto apagado) ou por que não pode (protegida, atual, base, aberta em outro worktree). Uma branch com commits que só existem no seu computador vem com um alerta vermelho. **Selecionar tudo seguro** marca só as que não têm alerta. Dá para filtrar pelo nome, pelo autor e pela idade.
  3. **Confirme.** Para apagar no servidor, digite o número de branches remotas: isso afeta todo mundo.
  4. **Leia o resultado.** Antes de apagar a primeira, o app grava um **relatório de restauração** com o comando que traz cada branch de volta (`git branch <nome> <sha>`, ou `git push origin <sha>:refs/heads/<nome>` para as remotas). Use *Salvar uma cópia do relatório…* para guardá-lo onde quiser.
  - **Nunca aparecem para apagar:** a branch atual, a base, a principal do remoto, a que está aberta em outro worktree, `main`, `master`, `develop`, `development`, `release/*`, `hotfix/*`, as do campo `branches.protected` do `.gitnexus.json` e as que você marcou com **Sempre proteger** (lembradas por repositório).
  - **O Git também protege:** uma branch local que não está mergeada é recusada (`git branch -d`). Se alguém mudou uma branch no servidor depois da prévia, ela não é apagada.
  - **Desfazer:** cada limpeza aparece em *Ferramentas → Operações*, em **Limpezas de branches**. **Desfazer** recria as branches locais no mesmo commit. Se a limpeza apagou branches no servidor, o app pergunta à parte se deve republicá-las, porque elas voltam para todo mundo.
  - **Dica:** depois de um merge ou de um pull, se o repositório ficou com branches já mergeadas, uma faixa discreta oferece limpar. Ela segue a regra das outras dicas: no máximo uma por vez que o app abre, e **Não mostrar mais** vale para sempre.

  ![Limpar branches: prévia, confirmar e o resultado](media/interface/limpar-branches-escuro.gif)

  Tema claro: [a mesma sequência](media/interface/limpar-branches-claro.gif).
- **Rebase interativo visual:** escolha os últimos N commits (ou use *Rebase interativo a partir daqui* no detalhe de um commit do grafo). Cada commit vira uma linha que você **arrasta** (ou sobe/desce pelos botões) e para a qual escolhe a ação: **manter**, **editar mensagem** (carrega a mensagem completa), **juntar (squash)** ao de cima combinando as mensagens, **juntar (fixup)** descartando a mensagem, ou **descartar**. Cada ação tem uma cor, a mesma na legenda e no seletor da linha. Ao lado, o **Resultado** mostra como a história vai ficar (os descartados saem; squash e fixup aparecem como "+1 junto" no commit de cima), e um aviso diz quantos commits já foram enviados: depois do rebase, o push precisa de `--force-with-lease`. O selo com seta marca, na linha, os commits já enviados. Proteções: exige árvore limpa (peça um stash antes), recusa histórico com merges, valida a lista (o primeiro mantido não pode ser "juntar", nenhum commit pode faltar) e **guarda um backup** em `refs/gitnexus/rebase-backup/<branch>/<data>`. O rebase aparece em *Operações* e pode ser desfeito. Se parar por **conflito**, a tela mostra o passo (2/4) e os arquivos; resolva na aba Conflitos e use *Continuar*, *Pular este commit* ou *Abortar* (volta tudo ao estado anterior), e Alterações avisa que há um rebase em andamento. Ainda não funciona em repositórios WSL2.
- **Versão e changelog:** calcula a próxima versão (SemVer) e o changelog a partir dos Conventional Commits desde a última tag `vX.Y.Z`, com **as mesmas regras e o mesmo código do pipeline de release** (`scripts/lib/release-core.mjs`): breaking → major, `feat` → minor, o resto → patch (ou force o incremento). À esquerda, o cartão **Próxima versão** mostra a tag em destaque, o incremento e de onde ele veio ("Calculada pelos commits desde v2.1.0: 2 feat, 2 fix, nenhuma quebra"); o seletor mostra a versão de cada incremento (Patch 2.1.1, Minor 2.2.0, Major 3.0.0) e, abaixo, **Criar tag vX.Y.Z** (anotada, com o changelog na mensagem; local, o push é seu) e **Salvar no CHANGELOG.md** (insere no topo, sem duplicar versão, preservando CRLF). À direita, o **CHANGELOG.md** em **Prévia** (as seções Novidades, Correções…, com escopo, PR e ticket) ou em **Markdown** (o bloco exatamente como entra no arquivo), com o botão de copiar as notas. Sem tags, a primeira versão vem do `package.json`. Funciona em qualquer repositório que use Conventional Commits.
- **GitHub e GitLab (PRs/MRs e CI):** a aba *PRs / MRs e CI* reconhece o remoto (`https://`, `git@host:`, `ssh://`) e funciona com **github.com, GitHub Enterprise, gitlab.com e GitLab próprio (on-premise)**; para um host que o app não reconhece, você escolhe se é GitHub ou GitLab. Conecte uma conta com um token de acesso (o link e os escopos necessários aparecem na tela): ele é **validado no provedor** e guardado **criptografado pelo sistema** (DPAPI no Windows, Keychain no macOS, libsecret no Linux; sem isso o token só vive na memória); as chamadas à API acontecem no processo principal e o token **nunca volta para a tela**. Aí dá para: **listar** pull requests / merge requests (**Abertos**, **Mergeados**, **Fechados**) com o **selo do CI** de cada um (GitHub: check-runs e statuses; GitLab: pipeline), o **selo da revisão** (*aprovado*, *mudanças pedidas*, *1 de 2 revisões*, *rascunho*) e os avatares de quem revisa; filtrar por **Todos**, **Meus** (os que você abriu) e **Para eu revisar** (os que esperam a sua revisão; usa a conta do token); escolher um (clique ou setas) e ver **ao lado** o detalhe: as branches, o autor, se há **conflito com a base**, cada **revisor** com o que disse e cada **check** com a duração e o **Log** (abre a execução no provedor), além de **Abrir no GitHub/GitLab** e **Copiar link**. As revisões são consultadas só para os abertos, em segundo plano, três por vez, e guardadas com ETag; **criar** (botão **Criar PR** no topo; *Voltar à lista* volta) um PR/MR com título e **descrição montados dos Conventional Commits** da branch (seções por tipo, escopo e `Refs:` com os tickets), escolhendo o destino, como rascunho e **enviando a branch antes** (push) se ainda não existir no remoto. No **detalhe de um commit do Histórico** aparece o status de CI dele. Só abre no navegador páginas do mesmo host do remoto.

### Saúde do repositório

Em **Ferramentas → Saúde do repositório**, veja quanto o repositório ocupa e se vale a pena compactar.

1. **Analisar:** mede a pasta `.git`, o que está compactado e o que está solto, os arquivos e os commits. Nada roda sozinho, e a última medida fica guardada.
2. **Otimizar…:** roda o `git gc`, que junta e compacta o que está guardado, e mostra quanto economizou.
3. **Parar:** interrompe a qualquer momento, sem estragar o repositório. No Windows, o Git é encerrado à força e às vezes não chega a apagar o próprio `.lock` (o do `packed-refs` ou os de `objects/`). O app espera até 5 s e então apaga só os que apareceram durante esta otimização, nunca o `index.lock` de um commit que esteja aberto. Assim, o próximo comando no repositório não recusa com "Another git process seems to be running".

- **Nada é apagado:** nem commits perdidos, nem stashes jogados fora, nem o histórico de desfazer. A história não muda.
- **Limite de tempo:** a análise para depois de 1 minuto.

**Dicas.** A análise também mostra o que dá para melhorar.

| Dica | O que fazer |
|---|---|
| arquivos gerados estão versionados, ou falta um `.gitignore` | ajuste o `.gitignore` |
| cópia rasa ou parcial (veio sem tudo) | copie o comando e rode no terminal |
| **Vigia de arquivos** (Windows e macOS) e **Lembrar dos arquivos novos** | ligue para o Git ficar mais rápido em projetos grandes; vale só para este repositório |
| **Manutenção automática** | o Git compacta sozinho, em segundo plano |

A manutenção automática cria uma tarefa agendada no computador, por isso o app pergunta antes. **Desligar** vale só para aquele repositório.

![Dicas](media/interface/saude-dicas-escuro.gif)

Tema claro: [a mesma sequência](media/interface/saude-dicas-claro.gif).

**Arquivos grandes.** Depois de analisar, clique em **Procurar** para ver os 20 maiores arquivos de toda a história.

| A tabela mostra | Para que serve |
|---|---|
| tamanho | achar o que pesa; acima de 10 MB ganha destaque |
| onde está | um arquivo apagado continua no histórico e ocupa espaço |
| bom para LFS | tipos de arquivo que ficam melhor no Git LFS |
| entrou em | o commit que trouxe o arquivo |

- **Tirar do histórico:** o app explica e mostra o comando para copiar, mas **não executa**, porque muda o código de todos os commits.
- **Repositórios com mais de 1 milhão de objetos:** o app avisa antes de procurar, porque pode levar minutos. A procura para depois de 10 minutos.

![Arquivos grandes](media/interface/saude-grandes-escuro.gif)

Tema claro: [a mesma sequência](media/interface/saude-grandes-claro.gif).

**Todos os repositórios de uma vez.** Na tela inicial:

| Onde | O que mostra |
|---|---|
| ordem **Tamanho do .git** ou **Mais a compactar** | o tamanho de cada um, ou **não analisado** |
| filtro **Vale otimizar** | só quem o app recomenda compactar |
| selo **vale otimizar** no cartão | abre a saúde daquele repositório |

- **Nada é medido sozinho:** a tela usa a última medida. Quem nunca foi analisado aparece como **não analisado** e fica no fim da lista.
- **Para medir ou otimizar vários:** use **Ações em lote → Analisar a saúde** ou **Otimizar**.
- **Worktrees do mesmo repositório** dividem a pasta `.git`: o lote compacta uma vez só.
- **Arquivos muito pequenos:** juntos num pacote, às vezes ocupam um pouco mais. O Git fica mais rápido mesmo assim, e o relatório diz isso.

![Saúde na tela inicial](media/interface/saude-inicio-escuro.gif)

Tema claro: [a mesma sequência](media/interface/saude-inicio-claro.gif).

![Saúde do repositório](media/interface/saude-escuro.gif)

Tema claro: [a mesma sequência](media/interface/saude-claro.gif).

### Stash: apagar com desfazer, recuperar e aplicar com prévia

- **Excluir** mostra antes o que se perde: quantos arquivos e linhas, de quantos dias e de qual branch. O stash excluído fica guardado (os últimos 30): aparece em **Operações** com o botão **Recuperar stash**, que o devolve à lista com o mesmo nome.
- **Recuperar apagado…** procura os stashes apagados que ainda dá para trazer de volta, inclusive os apagados pelo terminal ou por outro programa (`git stash drop`, `git stash clear`), com os arquivos de cada um. Só aparecem stashes de verdade, nunca outros commits soltos. Os apagados por fora valem só enquanto o Git não os coletar (`git gc`): a janela diz isso e não promete o que não tem.
- **Aplicar com prévia:** antes de aplicar, o app confere o que vai acontecer. Se tudo aplica limpo, aplica direto. Se não, mostra a prévia: arquivos com alterações locais no caminho (o Git recusa e nada muda), arquivos novos do stash que já existem na pasta (o Git recusa) ou arquivos que vão entrar em conflito porque o código mudou desde o stash. Na prévia: **Aplicar e remover**, **Aplicar (manter)**, **Aplicar só alguns arquivos** (a restauração por arquivo) ou **Aplicar em nova branch** (`git stash branch`: a branch sai do commit em que o stash foi criado, então aplica sem conflito).
- **O painel:** a lista de stashes fica à esquerda, em cartões com o nome, a referência (`stash@{0}`), a branch e a idade ("há 20 min"); o escolhido mostra à direita de onde veio e os arquivos, **todos marcados** ("escolha o que trazer"), com o diff do primeiro à vista. **Aplicar** traz o stash e o mantém; desmarcando arquivos, vira **Aplicar N arquivo(s)** e traz só esses. **Aplicar e remover** leva o stash inteiro (só com todos marcados). **Nova branch** cria uma branch com o stash aplicado (`git stash branch`). Renomear e Excluir são os ícones ao lado.
- **Ao guardar:** o botão **Guardar alterações**, no topo, abre o formulário (ele já vem aberto quando não há stash e há o que guardar). O app sugere um nome (a branch e o primeiro arquivo alterado), e as caixas "Incluir arquivos novos" (`-u`) e "Manter o que já está no stage" (`-k`) explicam o que fazem. "Guardar só alguns arquivos" guarda só os marcados.
- **Na lista:** um aviso no cartão marca os stashes com mais de 30 dias, "antigo (N dias): veja se ainda faz falta" (o código pode ter mudado bastante embaixo deles) e, com mais de três stashes, um filtro por nome ou branch.

![Excluir com resumo, desfazer em Operações, recuperar o apagado e a prévia de conflito](media/interface/stash-recuperar-escuro.gif)

Tema claro: [a mesma sequência](media/interface/stash-recuperar-claro.gif).

### Worktrees: várias branches abertas ao mesmo tempo

Um worktree é outra pasta com outra branch do **mesmo** repositório: sem clonar de novo, com os mesmos commits e remotos. Serve para revisar um PR ou corrigir a produção sem largar o que está fazendo. Fica em **Ferramentas › Integração › Worktrees** (ou na paleta: "Ferramentas: worktrees" e "Novo worktree…").

- **A lista** mostra cada pasta com a branch (ou o commit, se destacado), o último commit e o estado: **Principal**, **Aberto aqui**, **Limpo** ou quantas alterações, **Bloqueado** (com o motivo) e **Pasta ausente**. Cada uma abre no GitNexus, no editor, no terminal ou na pasta.
- **Novo worktree…** cria a partir de uma branch existente, de uma branch nova, de um commit destacado ou do número de um PR (GitHub) ou MR (GitLab). A pasta sugerida fica ao lado do repositório (`../loja-feat-checkout`), ou na pasta-base escolhida em *Configurações › Git*. O app recusa uma pasta dentro do repositório ou de outro worktree e uma pasta que já tem arquivos; uma branch já aberta em outra pasta aparece desabilitada, com o caminho.
- **Remover** mostra antes o que se perde: arquivos alterados, novos e ignorados (como saídas de build). A branch e os commits ficam. A pasta principal, um worktree bloqueado e o aberto na aba atual não são removidos.
- **Bloquear…** (com motivo) impede remover e podar, útil num disco externo ou de rede. **Mover…** leva a pasta inteira para outro lugar. **Limpar entradas órfãs** tira o registro dos worktrees cuja pasta foi apagada fora do Git, mostrando antes a lista; nenhum arquivo é apagado.
- **No seletor de branch,** a branch aberta em outra pasta aparece com o ícone de pasta e "em outra pasta". Em vez do checkout (que o Git recusaria), o menu dela oferece **Abrir a pasta onde ela está (worktree)**, e excluir fica desabilitado.
- **WSL:** num repositório dentro do WSL, os worktrees ficam na mesma distro (`\\wsl$\…`).

![A lista de worktrees, o novo worktree, a prévia da remoção e a branch aberta em outra pasta no seletor](media/interface/worktrees-escuro.gif)

Tema claro: [a mesma sequência](media/interface/worktrees-claro.gif).

### Achar o commit que quebrou (bisect)

Diga um ponto em que o defeito já existe e outro em que ainda não, e o Git divide o caminho ao meio a cada passo: 100 commits pedem uns 7 testes. Fica em **Ferramentas › Inspecionar › Achar o commit que quebrou**, ou no menu de um commit do grafo (**Achar o commit que quebrou (este está ruim)…**).

- **Para começar:** o commit ruim (o atual, uma branch, uma tag ou um hash) e o bom: um commit ou tag (a sugestão é a última tag) ou **Há N dias** (o último commit antes dessa data). Com alterações não commitadas, o app explica e oferece **Guardar as alterações e começar**: elas vão para um stash e voltam ao encerrar.
- **À mão:** o app faz o checkout de cada candidato e você responde **Bom**, **Ruim** ou **Pular** (o commit não dá para testar). A faixa no topo da aba mostra o commit em teste e quantos passos faltam, com os mesmos botões, em qualquer visão. **Desfazer a última marca** volta um passo.
- **Com um comando:** o app roda o comando de teste em cada commit, como o `git bisect run`: saída 0 é bom, 125 é pular, de 1 a 127 é ruim, e 128 ou mais para a busca. Cada passo tem um limite de tempo (300 s por padrão), aparece na lista com a saída e o tempo, e **Parar** encerra o comando na hora. Se o teste precisa de dependências instaladas, ponha no comando (por exemplo: `npm ci && npm test`).
- **O resultado** mostra o commit que introduziu o defeito, com autor, data, mensagem e arquivos: **Abrir no grafo**, **Copiar relatório** (texto para colar numa issue) e **Encerrar e reverter este commit** (volta à branch e faz o `git revert`). Se só sobraram commits pulados, o app lista os candidatos em vez de apontar um.
- **Encerrar** volta sempre para a branch de onde a bissecção começou e devolve as alterações guardadas. Uma bissecção começada no terminal também aparece e pode ser controlada daqui.

![Começar com um comando, a faixa com o passo, a execução automática e o resultado](media/interface/bisect-escuro.gif)

Tema claro: [a mesma sequência](media/interface/bisect-claro.gif).

### Operações e Tags com detalhe

Escolha uma operação ou uma tag para ver o que mudou. Com espaço, o detalhe fica ao lado da lista; numa tela estreita, abre abaixo do item. As **setas**, **Home** e **End** trocam de item.

Em **Operações**, cada cartão traz o tipo (commit, pull, troca de branch…) num selo com ícone, o resumo, a data e de onde para onde o HEAD foi ("a007877 → 2e44014"). A operação mais nova tem o selo **mais recente** e o botão **Desfazer**; as outras, **Voltar para antes**. Clicar em qualquer parte do cartão escolhe o item: o cartão inteiro fica destacado, e o detalhe começa **na altura dele**, com a mesma data e os mesmos hashes, para não haver dúvida de qual operação ele mostra. O detalhe fica numa coluna só dele e nunca cobre os botões da lista.

O menu das ferramentas tem um ícone para cada uma, nos grupos **Desfazer e recuperar**, **Inspecionar**, **Reescrever a história**, **Integração** e **Publicar**.

O número ao lado de **Tags** mostra quantas ainda não estão no servidor. O app só pergunta ao servidor quando você abre as Tags, recarrega ou clica em **Verificar no servidor**. Sem rede, o número não aparece.

![O detalhe de Operações e de Tags](media/interface/ferramentas-detalhe-escuro.gif)

Tema claro: [a mesma sequência](media/interface/ferramentas-detalhe-claro.gif).

## Resolver conflitos

Quando um merge, rebase, pull, cherry-pick ou revert para por conflitos, a aba **Conflitos** lista os arquivos. A tela mostra **o arquivo como vai ficar**, com a origem de cada linha, e decide **linha a linha**.

![Conflitos em três colunas](media/interface/conflitos-escuro.gif)

- **A faixa no topo** diz o que está acontecendo: "**Merge em andamento:** feat/frete-gratis → main" (no cherry-pick, o commit que entra; no rebase, o passo), quantos arquivos já foram resolvidos ("1 de 3 arquivo(s) resolvido(s)"), **Abortar o merge** (pede confirmação) e **Concluir o merge**, que só liga quando todos os arquivos estiverem resolvidos (no rebase, **Continuar o rebase** e **Pular**).
- **A lista à esquerda** tem os arquivos **com conflito**: o ícone de aviso, quantos conflitos e quantos já decididos; os arquivos resolvidos nesta operação ficam embaixo, com **Reabrir**. Embaixo da lista fica o quadro de **Atalhos**.
- **Três colunas** (a visão padrão): **Nosso** (azul), **Resultado** (verde, o que vai para o commit) e **Deles** (roxo). Cada coluna tem o nome escrito em cima, com de onde vem (HEAD, o branch ou o commit): a cor nunca é a única pista. O trecho em conflito é marcado por uma faixa na lateral das três colunas. No **rebase**, *Nosso* é a sua mudança (o commit que está sendo reaplicado) e *Deles* é o branch de destino.
- **Embaixo das colunas** ficam as ações do trecho atual: **Usar este lado** e **Usar os dois** em Nosso e em Deles (em Deles, "os dois" põe o deles primeiro), e **Editar à mão** no resultado, ao lado da contagem "1 de 2 resolvido(s)". O **Mais** de cada trecho tem o resto: os dois em qualquer ordem, trocar a ordem, nenhuma linha, editar à mão e voltar a pendente. A barra do arquivo tem o caminho, a posição ("Conflito 1 de 2"), as setas entre os trechos e **Abrir no mesclador externo**. Em janela estreita (menos de 900 px para o resolvedor) a tela passa para a visão em cartões e avisa; o botão **Lado a lado** troca entre as duas.

A tela antiga (versões lado a lado e editor com marcadores) continua disponível por duas versões e **será removida na 1.37**:

- **Num arquivo só:** o botão **Resolver com a tela antiga**, acima do arquivo. **Voltar para a tela nova** desfaz.
- **Em todos:** **Configurações › Conflitos › Usar a tela antiga de conflitos**. Quem já tinha escolhido a tela antiga antes da 1.34 continua nela.
- **Na primeira vez que você volta,** o app pergunta o motivo. A resposta é opcional e **nada é enviado**: o texto pode ser copiado para uma issue. O app guarda, só neste computador, quantas vezes você voltou, e mostra a conta em Configurações.

![Resolvedor: conflitos pendentes](media/resolvedor/pendente.png)

- **O resultado em foco:** o arquivo aparece inteiro, como será gravado, e cada conflito é um cartão com a **sua versão** e a **que chega**. A margem de cada linha mostra a origem: **M** (minha), **O** (da origin), **M+O** (das duas), **✎** (digitada à mão) e a cor de quem ainda está **pendente**. A **régua** à direita marca onde estão os conflitos (vermelho: pendente, verde: resolvido) e leva até eles ao clicar; o contador diz "Conflito 2 de 7".
- **Decidir:** marque as **linhas** que quer (uma caixa por linha) ou use os botões do cartão: **Usar a minha**, **Usar a que chega**, **Usar as duas** (com **Trocar a ordem**), **Nenhuma** e **Editar à mão**. Depois de escolher, **Linha em branco: antes · entre as duas · depois** põe ou tira uma linha em branco em volta do trecho, sem editar à mão (o conflito continua "resolvido", não "editado"). A **prévia do trecho resolvido** mostra exatamente o que será gravado. **Quem mexeu?** mostra o último commit que alterou aquelas linhas, de cada lado. **Marcar como resolvido** só liga quando não resta nenhum conflito pendente e grava o arquivo na mesma codificação e com o mesmo fim de linha em que foi lido (a escolha de LF/CRLF aparece quando as versões divergem, e um fim de linha misto pede confirmação).

![Decidindo linha a linha](media/resolvedor/linha-a-linha.png)

- **Desfazer e refazer** (Ctrl+Z / Ctrl+Y) valem para cada escolha e para as ações em massa; **Reiniciar arquivo** volta ao conflito original. O que você decidiu fica num **rascunho**: se o app fechar, o arquivo reabre com as escolhas e avisa que as restaurou. Depois de **Marcar como resolvido** dá para **Voltar a pendente** um conflito já decidido, sem perder o restante.
- **Em massa** (menu *Em massa*, ou a paleta Ctrl+K): **Aceitar tudo meu / da origin** (com confirmação dizendo quantos conflitos serão decididos), **Aplicar as mudanças sem conflito** (todas, só as minhas ou só as da origin) e **Resolver os simples…**, que lista cada conflito com o **motivo** (só espaço, só reformatação de um lado, remoção, linhas vizinhas, inserções no mesmo ponto, pontas opostas da mesma linha) e o que será aplicado, e **só decide depois da sua confirmação**. O que não cabe numa dessas classes nunca é decidido sozinho. Tudo se desfaz de uma vez.

![Em massa](media/resolvedor/em-massa.png)

- **Lado a lado** (botão no topo): liga e desliga as três colunas (**nosso | resultado | deles**, com conectores e rolagem sincronizada). Desligado, a tela mostra os cartões descritos acima, com as mesmas escolhas. Em janela estreita as colunas se desligam sozinhas. **Ignorar espaços** reclassifica os conflitos que só diferem em espaço e permite resolvê-los de uma vez; **Mostrar invisíveis** desenha espaço, tab e fim de linha; a diferença **dentro da linha** é realçada por palavra.

![Lado a lado](media/resolvedor/comparar-lado-a-lado.png)

- **Outros tipos de conflito:** apagado de um lado e alterado no outro, adicionado nos dois lados, renomeado nos dois lados para nomes diferentes, binário, ponteiro do Git LFS, mudança de modo e submódulo não têm "linha contra linha": a tela mostra o que cada lado guarda (modo, tamanho, data, imagem quando dá) e pede uma escolha, que o Git grava do jeito certo para cada tipo.
- **`rerere`:** se o Git já aplicou uma **resolução gravada** ao arquivo, a tela avisa "Resolvido por uma resolução gravada (de DD/MM)", mostra a diferença para ficar com a sua versão e oferece **Aceitar**, **Revisar / editar** e **Esta resolução está errada: esquecer**. A preferência **Lembrar minhas resoluções** (por repositório, desligada por padrão) liga `rerere.enabled` só naquele repositório: se o mesmo conflito aparecer de novo (num rebase repetido, por exemplo), o Git aplica a decisão de antes e você só confere; ao marcar um arquivo como resolvido com a opção ligada, a decisão é gravada na hora e a tela avisa.

![Resolução gravada pelo rerere](media/resolvedor/rerere-aviso.png)

- **Teclado e leitor de tela:** o fluxo inteiro se faz sem o mouse. **F7** / **Shift+F7** vão ao próximo / anterior, **Alt+↓** / **Alt+↑** ao próximo / anterior pendente, **Alt+1** usa o nosso (a minha), **Alt+2** o deles (a que chega), **Alt+3** os dois e **Alt+0** nenhuma, **Alt+E** edita à mão o trecho atual, **Alt+Enter** marca o arquivo como resolvido e **Ctrl+Z / Ctrl+Y** desfazem e refazem. Com todos os arquivos resolvidos, o Tab chega a **Concluir**. Os atalhos estão no quadro **Atalhos** da lista, na **ajuda da tela** e na **paleta** (Ctrl+K). Cada conflito é uma **região nomeada** ("Conflito 3 de 7, linhas 42 a 58"), a escolha é **anunciada** por uma região viva ("Conflito 3 resolvido: 2 de mim + 1 da origin"), o foco é sempre visível e a ordem de Tab segue a da tela até **Marcar como resolvido**.
- **Arquivos grandes:** a tela só **desenha o que está perto da área visível** (os trechos iguais e longos ficam dobrados em "N linhas iguais", com 3 linhas de contexto, e os conflitos distantes viram um espaço reservado que continua nomeado para o leitor de tela). Medido num arquivo de **20 mil linhas com 200 conflitos**: a tela abre em cerca de 2 a 3 s (por volta de 1 s é a leitura do Git) e cada escolha atualiza em 50 a 100 ms. O motor de fusão calcula 100 mil linhas em menos de 200 ms, por isso roda na própria tela, sem processo à parte.

### Lockfile em conflito

Um lockfile (`pnpm-lock.yaml`, `package-lock.json`, `npm-shrinkwrap.json`, `yarn.lock`, `composer.lock`, `Cargo.lock`, `poetry.lock`, `Gemfile.lock`) é gerado pelo gerenciador de pacotes: juntado linha a linha, ele parece certo e não bate com o manifesto. Na lista de conflitos ele aparece com a marca **lockfile: regenerar**, e acima do arquivo vem o quadro **Arquivo gerado pelo …**:

1. **Manifesto primeiro.** Se o `package.json` (ou `composer.json`, `Cargo.toml`, `pyproject.toml`, `Gemfile`) da mesma pasta ainda está em conflito, o quadro pede para resolvê-lo antes e oferece abri-lo.
2. **O comando aparece antes de rodar**, com a pasta, e dá para copiá-lo. Os comandos só regeneram o lockfile, sem instalar nem rodar scripts: `pnpm install --lockfile-only --ignore-scripts`, `npm install --package-lock-only --ignore-scripts`, `yarn install --mode update-lockfile` (Yarn 2+) ou `--ignore-scripts` (Yarn 1), `composer update --lock --no-install --no-scripts --no-plugins`, `cargo update --workspace`, `poetry lock`, `bundle lock`. Variáveis de ambiente com token, senha ou chave não chegam ao gerenciador.
3. **Por qual lado começar:** pela versão que chega (padrão) ou pela sua. O app põe esse lado no disco e roda o gerenciador na pasta do lockfile, sempre dentro do repositório. A versão pedida no `packageManager` do `package.json` aparece quando é diferente da instalada.
4. **Na primeira vez em cada repositório**, o app pergunta antes de rodar e mostra o comando exato.
5. **Resultado:** a saída do gerenciador e a diferença para o lado de partida (linhas a mais e a menos). O arquivo continua em conflito até você clicar em **Marcar como resolvido**.

Sem o gerenciador instalado, o quadro diz qual instalar e mantém o comando para copiar. Nada é marcado como resolvido. Resolver o lockfile à mão no resolvedor também funciona, mas pede confirmação ("Revisei: marcar como resolvido"). A política do time pode desligar a regeneração com `lockfiles.regenerate: false` no `.gitnexus.json`.

![Lockfile regenerado](media/interface/lockfile-escuro.gif)

### Usar um mesclador externo

Prefere o KDiff3, o Meld ou o VS Code para juntar as versões?

1. Escolha o programa em **Configurações > Ferramentas externas**.
2. No arquivo em conflito, clique em **Abrir no mesclador externo**.
3. Junte as versões, salve no programa e volte ao GitNexus.
4. Clique em **Usar o resultado e marcar como resolvido**.

O programa trabalha numa cópia. O seu repositório só muda no passo 4. **Descartar** apaga a cópia e deixa o conflito como está.

![Abrir um conflito no mesclador externo e usar o resultado](media/interface/mesclador-escuro.gif)

Tema claro: [a mesma sequência](media/interface/mesclador-claro.gif).

## Pesquisa em vários repositórios (tela)

A área **Pesquisa** da barra da esquerda (**Ctrl+3**) é uma tela para procurar em vários repositórios ao mesmo tempo, sem abrir nenhum antes.

- **O campo** tem **Aa** (maiúsculas), **ab** (palavra inteira) e **.\*** (expressão regular), como a janela de pesquisa. A busca roda sozinha quando você para de digitar, ou com Enter.
- **Três abas, cada uma com a contagem:**
  - **Código:** as ocorrências agrupadas por arquivo, com o repositório num selo, o número da linha e o texto achado destacado.
  - **Histórico:** os commits em que o texto entrou ou saiu, com o repositório. A busca vai até 30 commits por repositório, em até 20 repositórios.
  - **Arquivos:** os arquivos cujo nome tem o texto.
- **Ao lado:**
  - **Onde procurar:** os grupos, com quantos repositórios cada um tem. Sem grupo marcado, a busca roda em todos os repositórios.
  - **Filtros:** **Arquivos** (`*.ts, *.vue`), **Ignorar** (`dist/, node_modules/`) e **Revisão** (um branch, uma tag ou um commit; vazio é a cópia de trabalho).
  - **O estado do índice** nos repositórios da busca e quanto tempo ela levou, com um atalho para configurar o índice.
- **Clicar numa linha** abre o repositório e a [janela de pesquisa](#pesquisar-no-repositório) naquele arquivo, na linha clicada. Lá dá para editar e salvar.
- **Clicar num commit** abre o commit no Histórico. **Clicar num arquivo** abre o histórico e o blame dele.
- **Substituir…** abre a janela de pesquisa com a linha "Substituir por", nos mesmos repositórios e com as mesmas opções. A prévia e o desfazer são os de sempre.
- **Teclado:** Tab chega às abas e à lista. Nas abas, as setas trocam de aba. Na lista, as setas andam entre as linhas, Home e End vão às pontas e Enter abre.
- A tela lembra a última busca, os grupos marcados e os filtros.

![A tela de pesquisa](media/interface/pesquisa-escuro.gif)

Tema claro: [a mesma sequência](media/interface/pesquisa-claro.gif).

## Pesquisar no repositório

**Pesquisar no repositório** (**Ctrl+F** ou **Ctrl+Shift+F** de qualquer tela do repositório, ou a paleta; a antiga aba *Buscar no código* de Ferramentas saiu): uma janela grande que procura um texto ou uma **expressão regular** (`.*`) no **conteúdo dos arquivos** com `git grep`, com **Aa** (diferenciar maiúsculas), **ab** (palavra inteira) e uma máscara de arquivos (`*.ts, !dist/`). Vale o que está na pasta agora, inclusive alterações ainda não commitadas e arquivos novos; ficam de fora os ignorados pelo `.gitignore`, e os binários que casam aparecem como ignorados. A pesquisa roda sozinha ao parar de digitar, os resultados chegam **em lotes** (dá para **Parar**) e vêm agrupados por arquivo, com o trecho achado destacado; o contador diz "128 ocorrências em 14 arquivos · 0,2 s". A lista é **virtualizada** (5 mil resultados rolam sem travar) e a divisória entre a lista e o arquivo é arrastável e lembrada.

![A janela de pesquisa: resultados em cima, o arquivo editável embaixo](media/pesquisa/pesquisa-arquivo.png)

- **O arquivo abre embaixo, editável:** selecione uma ocorrência (clique, ↓/↑ no campo, `F3`/`Shift+F3`, `Ctrl+Alt+↓`/`↑` entre arquivos, `Enter` leva o foco ao editor) e o arquivo aparece com **todas** as ocorrências destacadas e a barra de pesquisa e substituição do arquivo (`Ctrl+F` / `Ctrl+H` dentro dele). Mostra a codificação, o fim de linha e **alterado** quando há mudança. **Salvar** (`Ctrl+S`) grava de forma **atômica**, na codificação do arquivo e **sem trocar o fim de linha**; **Desfazer alterações** volta ao que está no disco; Histórico, Blame, copiar `caminho:linha` e abrir fora do app estão ao lado.
- **Filtros** (botão **Filtros**, recolhidos por padrão; fora do padrão eles aparecem resumidos ao lado, como "Onde: Alterados · Contexto: 2"): **Onde procurar** (o repositório todo, só os **versionados**, só os **alterados**, o que está no **stage** ou o conteúdo de um **branch, tag ou commit**), **Pasta** (só dentro dela; a máscara de arquivos vale dentro da pasta), arquivos **novos** (ligado), **ignorados** pelo `.gitignore`, **submódulos**, **linhas de contexto** (0 a 5 antes e depois de cada ocorrência) e **Agrupar por** arquivo, pasta ou plano. A máscara aceita `*.ts, *.vue, !*.test.ts, !dist/` (vírgula ou espaço; `!` exclui). Dá para **ocultar da lista** uma ocorrência (`Delete`), o arquivo (`Shift+Delete`) ou a pasta (`Ctrl+Shift+Delete`) sem refazer a pesquisa; "Mostrar tudo" traz de volta. Mais de 5.000 ocorrências: **Carregar mais**.
- **Histórico de pesquisas** (por repositório, as últimas 30, com as opções, a máscara e o "onde"): `Alt+↓` (ou `↓` com o campo vazio) abre a lista; `↑`/`↓` escolhem, `Enter` aplica, `Shift+Delete` remove a entrada e `Esc` fecha. Fica guardado ao fechar o app.
- **Mensagens que ajudam:** "nada encontrado" diz o que tentar (desligar Aa ou palavra inteira, tirar a máscara, incluir os ignorados...) com um botão para cada sugestão; expressão regular inválida diz a **posição** do problema; o que ficou de fora vem dito ("Ignorados: 3 binários e 1 acima de 5 MB"; quando a página enche, os binários contados são os que vêm antes do fim dela, com ou sem índice); revisão que não existe diz qual.
- **Pesquisar aqui:** no menu de contexto de um arquivo ou pasta da lista de alterações, **Pesquisar neste arquivo** / **Pesquisar nesta pasta** abre a janela já limitada a ele.
- **Substituir em vários arquivos** (**Ctrl+Shift+H**, ou o botão **Substituir** da janela; só quando você pede): digite o texto novo em "Substituir por" (com **Manter caixa**; no modo regex valem `$1`, `$&`, `\n`) e a **prévia** aparece na própria lista, com a linha como vai ficar logo abaixo de cada ocorrência (trecho velho riscado, trecho novo destacado). O resumo diz "142 substituições em 17 arquivos · 2 ignorados (motivo)".
  - **Escolha o que troca:** tire da substituição uma ocorrência (`Delete`), um arquivo (`Shift+Delete`) ou uma pasta (`Ctrl+Shift+Delete`); "Mostrar tudo" traz de volta. O que está oculto não é trocado.
  - **Aplicar** pergunta antes. O texto novo é **recalculado do que está no disco** na hora (não do que a lista mostrava) e um arquivo que **mudou depois da busca é recusado** e dito. Cada arquivo é gravado de forma atômica, **na codificação e com o fim de linha dele**, depois de uma **cópia de segurança** na pasta de dados do app. **Nunca cria commit**: os arquivos aparecem nas alterações para você revisar.
  - **Desfazer substituição** (enquanto o app está aberto) devolve cada arquivo à cópia, mas só os que não foram mexidos depois da substituição (os outros ficam como estão, e a mensagem diz quais).
  - **Não substitui:** binário, arquivo acima de 2 MB, arquivo com fim de linha misto (CRLF e LF juntos), arquivo com bytes que a codificação não entende, e nada nos escopos **Stage** e **Branch, tag ou commit** (não são o arquivo do disco); o motivo aparece na tela. Uma linha da lista que não confere mais com o disco recusa o arquivo.
- **Editar com segurança:** se um caractere digitado **não existe na codificação** do arquivo (um emoji num arquivo Windows-1252, por exemplo), **nada é gravado** e a janela diz qual caractere; se o arquivo **mudou por fora**, ele recarrega sozinho quando está limpo e, com alterações suas, pergunta **Recarregar / Sobrescrever / Ficar**; ao trocar de arquivo ou fechar com alterações não salvas, pergunta **Salvar / Descartar / Ficar**. Depois de salvar a lista se reajusta e a tela do repositório recarrega. **Só leitura:** binário, arquivo acima de 2 MB, fim de linha **misto** (CRLF e LF no mesmo arquivo: gravar mudaria linhas que você não tocou) e arquivo com bytes que a codificação não entende. Um arquivo só ASCII abre como UTF-8. Diferente da busca do Histórico, que procura no **histórico** (mensagens e commits).

### Pesquisar em vários repositórios

Para saber "onde isso aparece no meu conjunto de projetos?", o botão **Repositórios** (ao lado de Filtros) abre o painel de **onde pesquisar**, com os repositórios que o app já conhece (nome, caminho e a marca **WSL**; o da aba ativa vem marcado). A lista é **sempre a do catálogo do app**: nunca um caminho digitado.

![O painel Repositórios e os resultados por repositório](media/pesquisa/multi-resultados.png)

- **Escolher:** marque os repositórios, filtre por nome ou caminho, ou use os atalhos **Todos**, **Abertos nas abas** e **Só este** (volta à pesquisa de sempre). O botão ganha o número escolhido e, com o painel fechado, o chip "3 repositórios" lembra onde a pesquisa está; **a última escolha é lembrada** ao reabrir a janela.
- **Grupos:** são os [da tela inicial](#favoritos-e-grupos), com os favoritos na frente. Clique em um para pesquisar só nele.
  - **Criar:** marque os repositórios, digite um nome e clique em **Salvar como grupo**.
  - **Trocar o conteúdo:** digite o nome de um grupo que já existe e clique em **Salvar no grupo**.
  - **Renomear ou excluir:** na tela inicial.
  - **Conjuntos antigos:** viram grupos sozinhos na primeira abertura. Se já há um grupo com esse nome e outro conteúdo, o conjunto vira "Nome (2)".

![Escolher um grupo na pesquisa](media/interface/grupos-pesquisa-escuro.gif)

Tema claro: [a mesma sequência](media/interface/grupos-pesquisa-claro.gif).

- **Resultados:** agrupados por **repositório** e, dentro dele, por arquivo (o mesmo caminho em dois repositórios aparece uma vez em cada, sem se misturar). O repositório da aba ativa vem primeiro. O cabeçalho de cada um mostra a contagem e o **estado**, sempre em texto: *buscando…*, *concluído*, *erro*, *indisponível* (a pasta sumiu ou o disco não está ligado), *sem Git* ou *sem a revisão v9* (quando o escopo é um branch/tag e aquele repositório não o tem: não é erro). Clicar no cabeçalho recolhe o repositório; **Parar** no cabeçalho para só aquele, e o **Parar** da janela, todos. O contador diz "320 ocorrências em 41 arquivos de 3 repositórios".
- **Como roda:** até 4 repositórios ao mesmo tempo (nunca mais que a metade dos núcleos do computador), no máximo **1.000 ocorrências por repositório** e **5.000 no total**: o que passa disso é cortado e o cabeçalho diz ("cortado no limite do repositório", "não coube no limite geral"), então um repositório enorme não esconde os outros. Um repositório com problema **nunca derruba** os demais. Não há "Carregar mais" nessa pesquisa.
- **O arquivo de baixo** abre e **grava no repositório dono** da ocorrência (o selo mostra qual), com tudo o que a pesquisa de um repositório faz: codificação e fim de linha preservados, aviso de mudança por fora e a tela daquele repositório recarregando ao salvar. Histórico, Blame, copiar `caminho:linha` e abrir fora do app valem para ele. Os escopos *Alterados* e *Stage* valem para cada repositório; *Branch, tag ou commit* aceita um nome e quem não o tem aparece como "sem a revisão".
- **Substituir em vários repositórios** nasce **desligado**: com a substituição aberta, o resumo diz que está desligada até você marcar **Permitir substituir nestes N repositórios** (a cada pesquisa; nada é lido do disco antes disso). Ligada, vale tudo o que a substituição de um repositório já faz (prévia, exclusão, recusa do arquivo que mudou, cópia de segurança, nunca cria commit) e a **confirmação lista cada repositório** com o resumo dele e uma caixa: desmarque os que ficam de fora. A cópia de segurança e o **Desfazer substituição** são **por repositório** (um botão para cada, "Desfazer substituição · api").

![Confirmação por repositório](media/pesquisa/multi-confirmar.png)

![Tema claro, em inglês](media/pesquisa/multi-claro-en.png)

### Buscar na história

Para saber "quando isso entrou? quando saiu? quem mexeu?", a aba **Histórico** começa a barra com o campo **Buscar na história** (Enter, ou **Buscar**, que aparece quando há o que buscar); o modo e os demais filtros (branch ou intervalo, autor, período, arquivo, seguir renomeações) ficam atrás do botão **Opções da busca**, ao lado do campo, que mostra quantos estão ligados e os exibe como chips removíveis. **Ctrl+F** ou **/**, com o Histórico na tela, levam o foco ao campo (a pesquisa do repositório abre do Ctrl+F nas outras visões); o resumo "primeira vez que entrou / última que saiu" pode ser dispensado, e a última busca fica lembrada por repositório. Ele usa o mesmo campo da pesquisa (✕, **Aa**, **ab**, **.***) e entrega commits com o **selo do que aconteceu com o texto**.

![Quando o texto entrou ou saiu: cada commit com o selo e o resumo](media/pesquisa/historia-resultados.png)

- **De onde se chega:** o botão **Buscar na história** da janela de pesquisa (leva o texto, as opções, as máscaras, a pasta e o branch ou tag escolhido); na barra do arquivo aberto, **Quando isto entrou ou saiu?** (o texto selecionado) e **Histórico destas linhas** (as linhas selecionadas), também no **botão direito** do editor; e, na paleta (`Ctrl+K`), **Buscar na história**, **Quando isto entrou ou saiu?** e **Histórico destas linhas**.

  ![O botão direito no editor da pesquisa](media/pesquisa/historia-menu.png)

- **O que procurar** (em **Opções da busca**, em palavras de gente):
  - **Quando entrou ou saiu** (`git log -S`): commits em que o **número de ocorrências** do texto mudou. É o modo para "quando apareceu esta função?" e "quem a tirou?". Aceita texto de várias linhas.
  - **Linhas alteradas que casam** (`-G`): commits que mexeram numa linha com o texto, mesmo sem mudar quantas vezes ele aparece (trocar `alvo` por `alvos` entra aqui, mas não no modo anterior).
  - **Mensagem do commit** (`--grep`).
- **Aa, ab e .\*:** o campo funciona como o da pesquisa. `Aa` desligado (o padrão) não diferencia maiúsculas: o Git faz isso nos três modos (`--regexp-ignore-case`). `ab` (palavra inteira) **o Git não tem** nos modos `-S` e `-G`: o app pede ao Git as linhas mexidas que têm o texto e **confere no próprio diff** se ele entrou ou saiu como palavra inteira. `.*` é expressão regular POSIX estendida do Git; o destaque e a contagem usam a mesma expressão no JavaScript e, se ela só o Git entende, o commit aparece com o selo "achado" e sem destaque.
- **O selo de cada commit** (sempre em texto; a cor só reforça): **entrou +2** (só entrou), **saiu −3** (só saiu), **mudou −1 +2** (entrou e saiu no mesmo commit), **mensagem**, ou **achado** (o Git achou, mas o diff não deu para contar: arquivo binário, por exemplo). Os números são ocorrências do texto nos arquivos que a busca tocou.
- **Um commit aberto** mostra os arquivos que a busca tocou **com a contagem** (−3, +2), e ao escolher um arquivo o diff vem com **cada ocorrência marcada** (fundo e sublinhado, não só cor). Em cada arquivo, **Arquivo nesta versão** abre o conteúdo como estava naquele commit (com o texto marcado), e **Histórico** e **Blame** levam ao arquivo. **Copiar hash**, **Cherry-pick**, **Reverter**, **Rebase** e **Criar tag** seguem no mesmo lugar.
- **Resumo:** na busca "quando entrou ou saiu", o painel diz a **primeira vez que o texto entrou** e a **última vez que saiu** (um clique seleciona o commit); se há mais páginas, avisa que vale "dentro do que já foi carregado".
- **Onde procurar:** o **branch atual**, **todos os branches** (locais, remotos e tags, sem o stash), **um branch, tag ou commit**, um **intervalo `A..B`** (`v1.0..main`) ou **só as tags**; além de **autor** (sem diferenciar maiúsculas), **desde / até** (`2026-01-31`, `2 weeks ago`) e **arquivo ou máscara** (`*.ts, !*.test.ts`, as mesmas da pesquisa). Com **um arquivo só** aparece **Seguir renomeações** (`--follow`: o histórico atravessa as renomeações).
- **Histórico de um trecho** (`git log -L`): os commits que mexeram nas linhas escolhidas, **acompanhando o trecho** mesmo quando o arquivo foi renomeado, com o **diff só do trecho** no detalhe. O chip "Trecho src/main.ts, linhas 2 a 2" mostra o que está valendo e o ✕ volta à busca por texto.

![O histórico de um trecho: os commits e o diff só das linhas](media/pesquisa/historia-trecho.png)

- **Como roda:** no worker, em fluxo: os commits chegam **em lotes** (o mais recente primeiro), o contador diz "**14 commits achados · 6.200 de 20.000 commits examinados**", dá para **Parar** (o `git log` termina de verdade) e a página tem **200 commits**: **Carregar mais** continua de onde parou, sem repetir nenhum. Passou de 60 s, a busca é interrompida e o botão continua dali. Os erros vêm em texto: "A revisão "x" não existe neste repositório.", expressão regular inválida, "Este repositório ainda não tem commits." (que não é erro).
- **O que a busca não faz:** commits de **merge** não são comparados com os pais (como no `git log -S` puro), então só aparecem se a mensagem casar; com **Seguir renomeações** e no **histórico de um trecho** não há contagem de commits examinados (o Git não dá a ordem do escopo).
- **Teclado e leitor de tela:** o painel é uma região `search`, os campos têm nome, o contador é uma região `status` educada, o erro é um `alert` e cada commit da lista é um botão (`Tab` chega, `Enter` ou `Espaço` abre) com o nome "entrou +1: assunto". Mensagens em pt-BR e en, tema claro e escuro.

![Tema claro, em inglês](media/pesquisa/historia-claro-en.png)

### Acelerar as buscas (índice de busca)

Em repositórios com dezenas de milhares de arquivos o `git grep` lê tudo a cada busca. O **índice de busca** guarda, para cada arquivo, os trechos de 3 letras que ele tem; assim a busca vai direto aos arquivos que **podem** ter o texto e o Git só confere esses. **O resultado é sempre o mesmo da busca sem índice** (mesmos acertos, mesma ordem, mesmas colunas, mesma lista de ignorados): o índice só muda o tempo.

![A linha do índice na janela de pesquisa, com o selo "Busca acelerada"](media/pesquisa/indice-busca-acelerada.png)

- **Quando o app propõe:** com mais de **50 mil arquivos**, mais de **2 GB de texto**, ou quando a **mediana das últimas buscas passa de 1,5 s** (pelo menos 3 medidas). A linha logo abaixo do campo diz o motivo e pergunta "**Acelerar as buscas neste repositório?**" com **Acelerar** e **Agora não** (a proposta volta em 7 dias). Sem índice tudo funciona igual, só mais devagar.

  ![A proposta de acelerar, com o motivo](media/pesquisa/indice-proposta.png)

- **A linha do índice** mostra a situação em texto: "Índice de busca desligado", "Construindo o índice: 42 % (2.100 de 5.000 arquivos)" com **Pausar** e **Continuar**, "Índice pausado em 42 %", "Índice pronto · atualizado há 3 minutos · 12.345 arquivos · 85 MB". Depois de uma busca que usou o índice aparece o selo **Busca acelerada · 2 arquivos conferidos** (quantos arquivos o Git precisou ler).
- **O diálogo "Índice…"** (também na paleta, `Ctrl+K`, **Índice de busca…**) escolhe o modo por repositório e mostra o que há no disco:
  - **Automático** (padrão): propõe quando a regra pede e usa o índice se ele existir. **Sempre**: constrói e mantém o índice atualizado. **Nunca**: não usa nem atualiza (os arquivos ficam até você apagar).
  - **Criar o índice**, **Pausar**, **Continuar**, **Cancelar**, **Reconstruir** e **Apagar o índice**; o **limite de disco** (padrão 2.048 MB): se a construção passa dele, ela para com uma mensagem e as buscas seguem sem o índice.
  - O que há nele: arquivos no índice, **sempre conferidos** (binários, arquivos maiores que 2 MB, atalhos e arquivos que o Git foi mandado ignorar com `assume-unchanged` ou `skip-worktree`: o índice não os guarda e a busca sempre os lê), tamanho no disco, idade e o que foi medido (arquivos, texto, mediana das buscas).

  ![O diálogo do índice, pronto](media/pesquisa/indice-dialogo-pronto.png)

- **Em segundo plano e à prova de fechar o app:** a construção roda no worker (a janela segue usável), mostra o andamento, pode ser **pausada**, e se o app fechar no meio ela **continua sozinha** na próxima vez que você abrir a pesquisa. Depois de pronto, o índice se atualiza sozinho por arquivo (só o que mudou volta a ser lido).
- **O que você altera continua valendo na hora:** o que está **modificado, novo ou apagado no disco** é sempre conferido direto, junto com os candidatos do índice, então uma edição que você acabou de salvar aparece na busca antes de o índice se atualizar. Um índice atrasado nunca omite um resultado.
- **Se algo estiver errado:** um índice corrompido (arquivo cortado, lista com defeito, soma de verificação que não bate) é detectado, a busca daquela vez roda sem ele e ele é **apagado e reconstruído** em segundo plano. Uma conferência por amostragem (alguns arquivos relidos a cada minuto) faz o mesmo se o índice deixar de refletir o disco.
- **Onde fica:** na pasta de dados do app (`search-index/`), **nunca dentro do repositório**, uma pasta por repositório; **sai junto** quando você tira o repositório do app. **Não vale** para buscas em uma revisão, no stage, "só os alterados", com "ignorados" ligado, com submódulos, em repositórios dentro do WSL, nem com máscaras que usam colchete, chave ou barra invertida; nesses casos a busca roda como sempre. Textos com menos de 3 caracteres e expressões regulares sem um trecho fixo também rodam sem o índice.

![Tema claro, em inglês](media/pesquisa/indice-claro-en.png)

### Só com o teclado e com leitor de tela

O fluxo inteiro (abrir, digitar, andar pelos resultados, trocar de arquivo, editar, salvar e fechar) se faz sem tocar no mouse, e o teste `search-teclado.mjs` o percorre com teclas de verdade.

- A janela é um **diálogo modal** nomeado ("Pesquisar no repositório"): o foco já entra no campo, **Tab e Shift+Tab não saem dela** (a tela de trás fica inerte) e, ao fechar com `Esc`, o foco **volta ao controle** que a abriu. `Esc` fecha primeiro o histórico, depois os filtros e só então a janela.
- O campo é um `searchbox` e cada opção (`Aa`, `ab`, `.*`) tem nome, `aria-pressed` e atalho (`Alt+C`, `Alt+O`, `Alt+X`; `⌘+Alt` no macOS). **Ligado não é só cor**: ganha fundo, borda e sublinhado.
- A lista de resultados é um `listbox`: o foco fica no campo e `↓`/`↑` movem a opção ativa (`aria-activedescendant`); cada opção tem o nome "arquivo, linha N: texto". O trecho achado tem fundo, e a linha selecionada tem fundo e uma barra na lateral, não só tom.
- O total ("128 ocorrências em 14 arquivos · 0,2 s") fica numa **região viva educada**, então o leitor de tela o anuncia quando a pesquisa termina; na barra do arquivo, o contador "3 de 12" também é anunciado a cada `Enter`/`F3`. Avisos importantes (salvou, não coube na codificação, arquivo mudou por fora) são `status` ou `alert`.
- Todo botão, campo e lista tem nome acessível e dica (`GnTooltip`) com o atalho; as mensagens vêm em pt-BR e en e o tema claro e o escuro foram conferidos.

![Pesquisa no tema claro, em inglês](media/pesquisa/pesquisa-teclado-claro-en.png)

### Desempenho (medido)

Medido em 24 e 25/11/2026 numa máquina de desenvolvimento (Windows 11, Git instalado, Edge sem janela como motor da interface), com o cache do sistema quente. A meta é a da issue #233; "interface" inclui os 250 ms de espera depois da última tecla.

| O que se mede | Meta | Medido |
|---|---|---|
| Núcleo, 20 mil arquivos: primeiro lote de resultados | até 300 ms | **264 ms** |
| Núcleo, 20 mil arquivos: busca completa (5 mil ocorrências / varredura sem limite) | até 2 s | **1,16 s** / **1,09 s** |
| Núcleo: cancelar uma busca em andamento | até 50 ms | **52 ms** desde o início do teste, dos quais 20 ms são a espera antes do pedido de cancelar (cerca de 30 ms para parar) |
| Interface, 20 mil arquivos: primeiro resultado na lista / busca completa | — | **552 ms** / **1,21 s** |
| Interface, 20 mil arquivos: maior tarefa longa (> 50 ms) | até 50 ms | **nenhuma** (a interface não ficou parada) |
| Interface, 5 mil ocorrências em 600 arquivos: primeiro resultado / fim | — | **588 a 786 ms** / **816 a 865 ms** |
| Rolar 5 mil resultados (lista virtualizada: 20 linhas no DOM de 5.418) | 60 quadros por segundo | **60 quadros por segundo** (95% dos quadros em 17 ms) |
| Abrir um arquivo de 30 mil linhas no editor de baixo, com a ocorrência destacada | até 500 ms | **212 a 300 ms** (3 execuções) |
| Vários repositórios, 10 x 5 mil arquivos: primeiro lote de resultados | até 500 ms | **331 ms** |
| Vários repositórios, 10 x 5 mil arquivos: busca completa até o limite geral (5 mil ocorrências) | — | **2,0 s** |
| Vários repositórios: Parar com tudo em andamento e na fila | até 100 ms | **17 ms** (10 de 10 repositórios parados) |
| História, 20 mil commits: primeiro lote de commits | — | **400 a 500 ms** (o Git precisa abrir o repositório e achar o segundo commit) |
| História, 20 mil commits: varredura completa atrás de um texto que só existe no commit mais antigo | — | **2,0 a 3,0 s** |
| História, 20 mil commits: Parar uma busca em andamento | até 100 ms | **3 a 9 ms** |
| História, 20 mil commits: uma página de 200 commits e a seguinte ("Carregar mais") | — | **0,6 a 0,9 s** / **0,6 s** |
| Índice, 100 mil arquivos (234 MB de texto): tamanho do índice | até ~1× o texto | **162 a 193 MB** (**0,69 a 0,82×**) |
| Índice, 100 mil arquivos: pico de memória da construção (acima do que o processo já usava) | até 300 MB | **+253 a +266 MB** (333 a 345 MB no processo inteiro, que já tinha 80 MB). Antes da #322 eram +155 MB, numa construção de minutos |
| Índice, 100 mil arquivos: construção em segundo plano | até 5 min | **22 a 23 s** nesta máquina (Windows, `core.autocrlf` desligado no repositório). Antes da #322: **7,6 min** (máquina quieta) a **19,7 min** (máquina muito carregada), e **11,9 min** medidos agora com o mesmo repositório. Com `core.autocrlf` ligado e o disco em CRLF: **22 s** (mediana de 3, intercaladas com a versão anterior, que deu 24 s; 30 s antes de juntar os segmentos só no fim) |
| Índice, 100 mil arquivos: consulta de um literal de 3 caracteres ou mais, com índice (p50 / p95) | p95 até 150 ms | **215 a 255 ms** em regime (máquina quieta); **550 a 700 ms / 690 a 970 ms** com a máquina carregada. **Meta não alcançada**: ver abaixo |
| Índice, 100 mil arquivos: a mesma consulta sem índice (p50) | — | **5,6 a 8,9 s** (o índice fica **9 a 13 vezes** mais rápido) |
| Índice, 100 mil arquivos: atualizar 100 arquivos editados e commitados | até 2 s | **1,95 s** no melhor caso; **3,1 a 5,7 s** com a máquina carregada (a conta inclui a busca que dispara a atualização). Desde a #322, a atualização não regrava o manifesto inteiro nem roda o segundo `git status` quando o conteúdo lido é exatamente o do commit: com 20 mil arquivos, de ~1,8 s para ~0,7 s nesta máquina; com 100 mil, **1,37 a 1,57 s** |

**Sobre o índice de busca:** o resultado de cada consulta foi conferido contra a busca sem índice (nenhuma diferença). A meta de 150 ms (p95) **não foi alcançada nesta máquina**. Com o índice, a consulta usa dois processos do Git: o `git status`, para saber o que está sujo ou novo, e o `git grep` só nos candidatos. Cada processo custa de 70 a 140 ms aqui (um `git rev-parse` sozinho leva ~150 ms com a máquina carregada). Desde a #321, os dois **correm juntos**: o `git grep` começa nos candidatos que o índice já conhece enquanto o `status` termina. Só os arquivos que o `status` acrescenta (sujos que o índice não apontou e os novos) passam por um segundo `git grep`, pequeno, e as ocorrências são mescladas na mesma ordem e com as mesmas páginas de uma busca só. Medido nesta máquina (2 mil arquivos, 40 consultas, duas rodadas de cada): p50 de ~230 para ~160–180 ms e p95 de ~285–350 para ~190–205 ms. No Windows, o app também **guarda o `git status`** entre uma busca e outra enquanto observa a pasta do repositório (`fs.watch`): se nada mudou nela (nenhum evento, o mesmo `index` do Git e no máximo 10 s), a busca seguinte roda só o `git grep`, um processo em vez de dois. Qualquer evento na pasta, inclusive dentro do `.git` (menos os objetos), apaga o que está guardado, e um `status` que correu enquanto chegava um evento não é guardado. Sem observação confiável o `status` roda sempre: no macOS, onde o sistema avisa das mudanças com dezenas de milissegundos de atraso (uma busca logo depois de criar um arquivo poderia não vê-lo); no Linux, onde o Node observa pasta por pasta e esbarra no limite do sistema; em pastas de rede e do WSL; e depois de um erro do observador. Da metade da validade em diante, uma conferência em segundo plano compara o guardado com um `status` novo; se diferirem sem nenhum evento no meio, a observação perdeu algo e o cache fica desligado para aquele repositório até ele ser reaberto. Medido nesta máquina (2 mil arquivos, 40 consultas): 1,1 processo do Git por consulta, p50 de ~96 ms e p95 de ~136 ms. **Ao abrir a janela de pesquisa**, o índice se adianta em segundo plano: liga a observação da pasta, lê os dicionários e as listas de arquivos e roda um `git status`, que fica guardado onde há observação (no Linux, ele só deixa o Git e os arquivos no cache do sistema). Assim a primeira busca não paga o custo frio: medido aqui, ~240 ms sem aquecer e ~91 ms aquecida, contra ~92 ms das seguintes. O índice em si responde em poucos milissegundos (as chaves ficam na memória; as listas são lidas por posição). O ganho é o que se vê: de 5 a 9 s para 0,2 a 0,7 s. **A construção** (#322) lê o conteúdo dos arquivos limpos direto do Git (`git cat-file`), um processo por lote, em vez de abrir arquivo por arquivo: no Windows, cada arquivo aberto passa pelo antivírus, e com o disco frio a leitura ficava em ~150 arquivos por segundo, qualquer que fosse o número de leituras em paralelo. Isso vale também com o `core.autocrlf` ligado, que o instalador do Git para Windows deixa como padrão, e com os atributos `text` e `eol`. Nesses casos, o app confere pelo tamanho do arquivo, que o Git já anotou, se o disco está com o fim de linha do commit ou todo em CRLF, sem abrir o arquivo. Um arquivo com fim de linha misturado vem do disco, assim como os que têm filtro (como o do LFS), `ident` ou outra codificação (`working-tree-encoding`). Medido nesta máquina, com disco frio (arquivos recém-escritos): 10 mil arquivos, de 56 s para 4,9 s; 20 mil arquivos em CRLF com `core.autocrlf` ligado, de 133,9 s para 5,5 s. A mesma medição roda no Linux, no Windows e no macOS da CI pelo workflow **Carga do índice de busca** (#320). As medidas variam muito com a carga da máquina (a construção levou de 7,6 a 19,7 min com a mesma entrada), então os números acima são o intervalo observado, não uma promessa.

Como repetir: `search-window-perf.mjs` (5 mil resultados, rolagem e 30 mil linhas; roda sempre) e, para os 20 mil arquivos, `GN_SEARCH_FILES=20000 GN_SEARCH_KEEP=1 npx vitest run packages/git-core/test/search-run.test.ts -t "arquivos numerosos"` (o núcleo; gera o repositório em `<TEMP>/gitnexus-search-big-20000`, o que leva minutos) e depois `GN_SEARCH_BIG=<essa pasta>` no `search-window-perf.mjs` (a interface). As medidas da interface saem em `search-window-perf-metrics.json`. Para os vários repositórios: `GN_MULTI_FILES=5000 npx vitest run apps/studio/test/multi-search-perf.test.ts` (gera 10 repositórios de 5 mil arquivos e imprime `MULTI primeiro-lote`, `cancelar-todos` e `limite-global`). Para a história: `GN_HIST_COMMITS=20000 npx vitest run packages/git-core/test/history-search-perf.test.ts --silent=false` (gera o repositório com `git fast-import` e imprime as linhas `HIST ...`). Para o índice: `GN_INDEX_FILES=100000 GN_INDEX_KEEP=1 npx vitest run packages/git-core/test/search-index-perf.test.ts --silent=false` (imprime as linhas `INDEX ...`; guarda o repositório e o índice em `<TEMP>/gitnexus-index-100000*`, que você apaga depois).

## Pesquisar dentro de um arquivo

`Ctrl+F` (⌘F no macOS) com o foco num editor do app (o resultado do merge, por exemplo, e também os painéis somente leitura) abre a barra de pesquisa **daquele** arquivo:

- digite e **todas** as ocorrências ficam destacadas; a atual tem contorno mais grosso e o editor rola até ela. O contador diz "3 de 12" (`10000+` em arquivo enorme) e marcas na lateral mostram onde estão as outras;
- `Enter` vai para a próxima, `Shift+Enter` para a anterior (também `F3` e `Ctrl+G`); ao passar do fim a pesquisa **dá a volta** e avisa;
- dentro do campo: `Aa` diferencia maiúsculas, `ab` casa palavra inteira, `.*` usa expressão regular (`Alt+C`, `Alt+O`, `Alt+X`; `⌘+Alt` no macOS; o AltGr dos teclados ABNT2 continua digitando). Uma expressão inválida mostra o motivo em vermelho. O ✕ limpa o campo (e `Ctrl+Z` desfaz);
- `↑` e `↓` repetem pesquisas anteriores; **Na seleção** restringe a pesquisa ao trecho que estava selecionado quando a barra abriu; `Esc` fecha e devolve o foco ao editor.

### Substituir

`Ctrl+H` (⌘⌥F no macOS) abre a mesma barra com o campo **Substituir por** (só nos editores editáveis; nos somente leitura há busca, sem substituir):

- **Substituir** (ou `Enter` no campo novo) troca a ocorrência atual e vai para a próxima; `Enter` no campo de pesquisar só anda (é o "pular"). **Todas** (`Ctrl+Alt+Enter`) troca tudo de uma vez e diz quantas; **um** `Ctrl+Z` desfaz a substituição inteira.
- A **prévia** mostra a ocorrência atual e como ela ficará. **Manter caixa** faz `foo`→`bar`, `Foo`→`Bar`, `FOO`→`BAR`.
- Com `.*` ligado, o texto novo aceita `$1`, `$2`, `$<nome>` (grupos), `$&` (o trecho achado), `$$` (cifrão), `\n` e `\t`. Sem `.*`, o texto novo é literal.
- **Selecionar todas** (`Alt+Enter`) põe um cursor em cada ocorrência: digitar troca todas. `Ctrl+D` adiciona a próxima ocorrência, uma por vez.
- O arquivo mantém o fim de linha (CRLF ou LF).

## Repositórios grandes

Medido em um repositório sintético de **20.000 arquivos e 5.000 commits** (`GN_PERF=1 pnpm exec vitest run packages/git-core/test/perf.test.ts`; a ferramenta gera o repositório com `git fast-import` e imprime os tempos):

| Operação | Tempo |
|---|---|
| status (limpo / com 8.000 alterações) | ~0,2 s / ~0,3 s |
| histórico de 300 commits | ~0,1 s |
| busca por mensagem / por autor | ~0,1 s |
| busca por conteúdo (pickaxe) em 5.000 commits | ~0,45 s |
| histórico de arquivo (segue renomeações) | ~0,27 s |
| blame de um arquivo de 5.000 linhas | ~0,15 s |
| conflitos com 8.000 alterações | 0,12 s (era 0,73 s) |

O que isso mudou no app:

- **Lista de arquivos com janela:** o staging desenha 500 linhas por grupo e oferece **Mostrar mais / Mostrar todos**; com 9.000 alterações o DOM caiu de ~45 mil para ~5 mil nós. Os checkboxes de grupo, a seleção (Ctrl+A) e o "incluir tudo" continuam valendo para **todos** os arquivos, não só os desenhados.
- **Filtro de arquivos** (aparece com mais de 30 alterações): filtra por parte do caminho; o checkbox do grupo passa a valer para o que está filtrado.
- **Incluir/remover do commit em lotes:** antes, "incluir tudo" com milhares de arquivos estourava o limite de ~32 mil caracteres da linha de comando do Windows e simplesmente não funcionava; agora vai em lotes e com `--literal-pathspecs` (um arquivo chamado `a[1].txt` ou `*.md` não vira curinga).
- **Detecção de conflitos pelo índice** (`git ls-files --unmerged`), em vez de `git diff`, que comparava o conteúdo de todos os arquivos alterados a cada atualização da tela.

### Repositórios no WSL2

Num repositório aberto pelo caminho `\\wsl$\<distro>\...`, o app roda o Git **dentro** da distribuição, e não o do Windows pelo compartilhamento. O `git status` limpo de 20.000 arquivos (mediana de 5 execuções):

| Distribuição | Git dentro da distribuição | Git do Windows pelo `\\wsl$` |
|---|---|---|
| Ubuntu 26.04 | 284 ms | 48,1 s |
| Debian 13 | 354 ms | 55,3 s |

O que funciona e o que ainda falta (o pedido de senha no push, o índice de busca): [roteiro do WSL2](ROTEIRO-WSL.md).

## Primeiro uso, atalhos e dicas

### A janela de primeiro uso

Na primeira abertura, uma janela leva pelas etapas, listadas à esquerda:

1. **Idioma e tema:** escolher troca a interface na hora e fica guardado.
2. **Git encontrado:** a versão e o caminho do Git que o app vai usar. Sem Git, a tela de instalação do Git vem antes.
3. **Seu time:**
   - **Entrar num time da empresa:** informe o arquivo do time (`.gitnexus-time.json`), a pasta que o tem na raiz ou o endereço de um repositório que tenha esse arquivo. Com um endereço, o app pede a pasta onde clonar, clona e entra no time.
   - **Usar sozinho:** começa com a lista vazia; dá para entrar num time depois, em **Times**.
4. **Contas:** as contas que o time espera (GitHub, GitLab ou o servidor da empresa), cada uma "conectada" ou "sem conta". **Conectar** abre o diálogo de sempre, já com o servidor e o provedor do time; o token fica só neste computador. Sem time, dá para conectar uma conta qualquer.
5. **Repositórios:**
   - Os do time aparecem uma vez só, mesmo os que estão em dois grupos. Os que já estão nesta máquina vêm marcados como tal.
   - Os que faltam vêm todos marcados: escolha a pasta e **Clonar**. O app clona um de cada vez; o que falhar mostra o motivo e não para os outros. Os clonados entram na lista.
   - **Varrer uma pasta** traz os repositórios que já estão nela.

Tudo pode ser pulado:
- **Pular** passa a etapa sem mudar nada.
- **Esc** ou o **X** fecham a janela.
- Uma etapa já feita, na coluna da esquerda, reabre com um clique.
- Para ver a janela de novo: **Configurações > Geral > Primeiro uso**, ou **Abrir o primeiro uso** na paleta.

Quem atualiza de uma versão anterior não vê a janela.

![O primeiro uso, antes e depois](media/interface/primeiro-uso-escuro.gif)

Tema claro: [a mesma sequência](media/interface/primeiro-uso-claro.gif).

![As etapas Contas e Repositórios, antes e depois](media/interface/primeiro-uso-contas-escuro.gif)

Tema claro: [Contas e Repositórios](media/interface/primeiro-uso-contas-claro.gif).

### O passeio de boas-vindas

Quem está chegando (nenhum repositório catalogado e o passeio ainda não terminado) vê, depois da janela de primeiro uso, um **passeio de cinco passos** sobre a tela de verdade, não um tutorial à parte: (1) onde começar (adicionar, clonar, varrer uma pasta raiz), (2) uma aba por repositório e as visões, (3) o commit com o linter, (4) a paleta (**Ctrl+K**) e (5) as Configurações. Cada passo **destaca o controle real** e leva um cartão com **Voltar, Próximo e Pular**; o fundo só escurece (não captura cliques, o controle destacado segue utilizável) e **Esc pula**. Passo cujo controle não está na tela naquele momento (as visões, sem repositório aberto) só explica e avisa.

![Passo 1: os botões para começar, destacados](media/interface/uso-passeio-1-escuro.png)

- **Retomável:** o passo fica gravado; se o app for fechado no meio, continua dali. **Pular** ou **Concluir** marca como visto e ele não volta sozinho.
- **Só para quem chega:** com repositórios catalogados o passeio não começa sozinho (uma atualização não interrompe quem já usa o app).
- **Rever o passeio:** em **Configurações > Geral** ou na paleta (*Rever o passeio de boas-vindas*); começa do passo 1, e dentro de um repositório os passos 2 e 3 destacam as telas de verdade.

![Passo 2 num repositório: o seletor de visões, destacado](media/interface/uso-passeio-2-visoes-escuro.png)

![Passo 3: o formulário de commit](media/interface/uso-passeio-3-commit-claro.png)

### A folha de atalhos

**Ctrl+/** (⌘/ no macOS) ou a tecla **?** (fora de campos de texto e do editor, onde é um caractere comum) abre uma folha com **todos os comandos do app**, por área, cada um com a tecla que vale agora: a que você remapeou, se houver, e **⌘ no macOS**. Vem da mesma fonte da paleta e de Configurações > Atalhos, então nunca divergem (um teste compara a folha com a lista da paleta). Busque por nome, área ou tecla; **Esc** limpa a busca e, de novo, fecha; o foco volta para onde estava. **Mudar atalhos…** abre Configurações > Atalhos.

![A folha de atalhos](media/interface/uso-folha-atalhos-escuro.png)

![Busca na folha, no tema claro](media/interface/uso-folha-atalhos-busca-claro.png)

### Dicas contextuais

Poucas, discretas e dispensáveis: uma faixa (`role="note"`) sob a barra do repositório, na primeira vez em que a situação aparece. Hoje: **um stash guardado há 30 dias ou mais** ("Há um stash guardado há 45 dias neste repositório: veja se ainda faz falta", com *Ver o stash*). Cada dica tem **Não mostrar mais** (nunca mais), e fechar (só desta vez); e há no máximo **uma dica por sessão**, para não virar ruído.

![A dica do stash esquecido](media/interface/uso-dica-stash-escuro.png)

### Novidades

**Ajuda › Novidades**, na barra da esquerda, abre as notas das versões e marca com **novo** (e abre) as que vieram **depois da última versão cujas notas você viu**. A primeira abertura só marca o ponto de partida; ao fechar, a versão em uso fica como vista.

![Novidades com o selo "novo"](media/interface/uso-novidades-novo-escuro.png)

Tema claro: [passo 1](media/interface/uso-passeio-1-claro.png), [passo 5](media/interface/uso-passeio-5-claro.png), [a folha](media/interface/uso-folha-atalhos-claro.png), [a dica](media/interface/uso-dica-stash-claro.png) e [Novidades](media/interface/uso-novidades-novo-claro.png).

## Janela e aparência

- **A janela lembra onde estava:** tamanho, posição e se estava maximizada voltam como você deixou (arquivo `window-state.json` nos dados do app: no portátil, `GitNexusData/`). Se o monitor onde ela estava não existe mais (notebook sem o monitor externo, resolução trocada), a posição é descartada e a janela abre centralizada, com o tamanho limitado à tela e ao mínimo do app. Apague o arquivo para voltar ao tamanho padrão (1360×860).
- **Zoom da interface:** **Ctrl+=** (ou **Ctrl++**) aumenta, **Ctrl+-** diminui e **Ctrl+0** volta a 100 % (⌘ no macOS; o teclado numérico também vale). Os mesmos comandos estão na paleta (Ctrl+K, "zoom"). O zoom anda pelos degraus do navegador (50 %, 67 %, 75 %, 80 %, 90 %, 100 %, 110 %, 125 %, 150 %, 175 %, 200 %, 250 %, 300 %) e fica lembrado junto com a janela (`window-state.json`).
- **Notificações do sistema:** com o app em **segundo plano** (minimizado ou atrás de outra janela), o GitNexus avisa quando a **busca automática** traz commits novos para a branch atual ("3 commits novos em main", com o nome do repositório; só conta o que chegou agora, sem repetir) e quando a **atualização do app termina de baixar** (pronta para reiniciar e instalar). Clicar na notificação traz a janela para a frente. Com o app à frente nada é avisado: a própria tela já mostra. Ligadas por padrão; na paleta (Ctrl+K, "notificações") dá para **desligar** e para **enviar uma notificação de teste** (útil para conferir o modo "Não perturbar" / "Assistente de foco" do sistema). A busca automática continua em segundo plano enquanto as notificações estão ligadas.
- **Andamento no ícone do app:** ao **clonar**, **buscar em todos os repositórios**, **atualizar os seguros** e **criar o índice de busca**, o ícone mostra o andamento, mesmo com a janela minimizada. Com várias tarefas, mostra a média. Ao terminar ou cancelar, a barra some. Para desligar: **Configurações > Geral > Mostrar o andamento no ícone do app**, ou na paleta (Ctrl+K, "andamento").

  | Sistema | Onde | Se algo falhar |
  |---|---|---|
  | Windows | barra de tarefas | fica vermelho até você usar a janela ou começar outra tarefa |
  | macOS | Dock | a barra some (o Dock não tem a cor de erro) |
  | Linux | não há | não há |

  ![A opção e o comando do andamento no ícone](media/interface/progresso-icone-escuro.gif)

  Tema claro: [a mesma sequência](media/interface/progresso-icone-claro.gif).
- **Tema escuro, claro ou do sistema:** o seletor **Tema da interface**, ao lado do de idioma, escolhe **Sistema**, **Escuro** ou **Claro**; os mesmos comandos estão na paleta (Ctrl+K, "tema"). Também dá para ajustar tudo na **página de configurações** (seções **Geral**: idioma, verificação automática de atualizações e busca automática; e **Aparência**: tema, fontes e ligaduras), que abre por **Ctrl+,**, pela engrenagem da barra da esquerda ou pelo comando "Abrir as configurações" na paleta, e mostra uma pré-visualização do código e do texto. A troca vale na hora, sem reiniciar, e a escolha fica guardada; "Restaurar padrões" volta ao início. **Sistema** acompanha o tema do Windows, do macOS ou do Linux e muda sozinho quando ele muda. Sem escolha guardada, o app abre no escuro, como sempre foi. As cores do tema claro foram conferidas para o contraste mínimo de 4,5:1 (padrão WCAG AA) em botões, textos, links e linhas do diff; o editor de código também troca de tema.
- **Cores e texto:** as telas ganharam camadas de cor mais nítidas (moldura, fundo, painel e elevado), tons mais suaves e texto em três níveis de destaque, nos dois temas. Todo texto tem contraste de pelo menos 4,5:1. O texto do app passou de 12 px para 12,5 px; com a fonte "Sistema" continua em 13 px.
- **Contraste e teclado em todas as telas:** Início, Alterações, Histórico, Ferramentas, PRs, Pesquisa, Avisos, Times e Configurações passam, nos dois temas, por um teste que mede o contraste de todo texto visível (pelo menos 4,5:1) e anda pela tela com o Tab. Cada parada do Tab mostra onde está o foco e tem nome para o leitor de tela. No tema claro, a contagem do item escolhido na lateral do Início e na da Caixa de PRs e o "em segundo plano" do Log do Git ficaram mais escuros para passar de 4,5:1.

  ![Contraste e foco, antes e depois](media/interface/acessibilidade-claro.gif)

  Tema escuro: [antes e depois](media/interface/acessibilidade-escuro.gif). O guia de qual peça usar em cada caso (botão, selo, chip e estado) está em [INTERFACE.md](INTERFACE.md#guia-do-kit-o-que-usar-em-cada-caso-424).
- **Botões, selos e filtros:** os botões têm quatro tipos (principal, secundário, discreto e perigo). Com o mouse em cima o fundo clareia; a borda não fica azul. O azul aparece no foco do teclado, na seleção e na ação principal da tela. Os selos (CI, PR, merge, letras M, A, D e R dos arquivos) têm fundo colorido suave e sem borda. Os filtros (tela inicial, pesquisa, grafo) e as opções de ligar e desligar (Na seleção, Manter maiúsculas, Lado a lado) são chips: ligado fica azul claro e, quando o filtro conta itens, a contagem fica dentro do chip. Campo com erro fica com a borda vermelha e o motivo embaixo. A aba escolhida tem um traço azul embaixo.
- **Ícones:** todos os ícones do app vêm de um conjunto só, a Tabler, com traço mais fino e do mesmo tamanho em barras e listas. Os símbolos de texto viraram ícones: o histórico de operações mostra um ícone para cada tipo (commit, merge, reset, troca de branch…), o indicador de sincronização usa setas e alerta desenhados (o número continua ao lado, e o significado aparece na dica e no leitor de tela), e o menu de colunas do grafo marca as colunas visíveis com um ícone.

  ![Tela inicial e do repositório, antes e depois](media/interface/fundamentos-escuro.gif)

  Tema claro: [antes e depois](media/interface/fundamentos-claro.gif).
- **Moldura do app:** à esquerda, uma barra fina com as áreas do app, e embaixo, uma barra de status. As duas ficam em todas as telas.

  | Na barra da esquerda | O que faz | Atalho |
  |---|---|---|
  | **Repositórios** | volta à lista de repositórios (era a primeira aba) | Ctrl+1 |
  | **Pull requests** | abre a [caixa de pull requests](#caixa-de-pull-requests): os PRs e MRs abertos de todos os repositórios do time | Ctrl+2 |
  | **Pesquisa** | abre a [tela de pesquisa](#pesquisa-em-vários-repositórios-tela) em vários repositórios, no código e no histórico | Ctrl+3 |
  | **Avisos** | abre a [central de avisos](#central-de-avisos): o que chegou de CI e PR, por dia, e as preferências (um ponto acende quando há novidade) | Ctrl+4 |
  | **Times** | abre a tela **Times** (veja [Times e espaços de trabalho](#times-e-espaços-de-trabalho)) | Ctrl+5 |
  | **Ajuda** (embaixo) | paleta de comandos, atalhos de teclado e passeio pelo app | |
  | **Configurações** (embaixo) | abre a página de configurações | Ctrl+, |
  | **Conta** (embaixo) | as iniciais do seu `user.name` do Git; abre as configurações do Git | |

  No alto, à esquerda das abas, o **seletor de time** mostra o time em uso e troca de time. As abas agora são só de repositórios. À direita, **Ir para… Ctrl K** abre a paleta, que procura repositórios, telas e comandos. A **barra de status** mostra, num repositório: a branch atual, os commits para enviar, o **Log do Git** (clique para mostrar ou esconder), a **política do time** (quando o repositório tem `.gitnexus.json` ou é de um time que tem política; no segundo caso, com o nome do time) e a sincronia com o remoto. Na tela inicial, ela diz se está tudo em dia ou quantos repositórios estão atrás do remoto. Com um arquivo aberto no diff, mostra também o caminho e a codificação.

  ![Tela inicial, Alterações e Histórico, antes e depois da moldura nova](media/interface/moldura-escuro.gif)

  Tema claro: [antes e depois](media/interface/moldura-claro.gif).
- **Efeito translúcido na faixa de abas:** a faixa de cima mostra um pouco do papel de parede; o resto da tela continua opaco. Vem desligado. Para ligar: **Configurações > Aparência > Efeito translúcido na faixa de abas > Automático**. Vale na hora.

  | Sistema | O que acontece |
  |---|---|
  | Windows 11 22H2 ou mais novo | usa o Mica |
  | macOS | usa a vibrancy |
  | Windows mais antigo e Linux | a opção fica desativada e diz o motivo |
  | sistema com menos transparência ou alto contraste | a opção fica desativada e diz o motivo |

  ![A faixa de abas com o efeito desligado e ligado](media/interface/material-janela-escuro.gif)

  Tema claro: [a mesma sequência](media/interface/material-janela-claro.gif).

- **Fonte JetBrains Mono (e ligaduras):** o app usa a **JetBrains Mono** (v2.304, embutida: funciona sem internet e fica igual em Windows, macOS e Linux) na interface e no código. As **ligaduras** (por exemplo `!==` ou `=>` viram um símbolo só) vêm **desligadas**, para o diff mostrar exatamente o que foi digitado. Na paleta (Ctrl+K, "fonte" ou "ligaduras") dá para trocar a **fonte da interface** e a **fonte do código** entre **JetBrains Mono** e **Sistema** (a fonte de antes: Segoe UI e Cascadia Code/Consolas) e **ligar ou desligar as ligaduras**. A troca vale na hora, sem reiniciar, e a escolha fica guardada.

## Configurações

A página de **Configurações** reúne as preferências do app em um lugar só. Abra com **Ctrl+,** (⌘+, no macOS), pela **engrenagem** embaixo, na barra da esquerda, ou pela paleta (Ctrl+K, "configurações"). Ela ocupa a área principal, como a Pesquisa e os Avisos. **Esc** ou outro item da barra da esquerda voltam à tela de onde você veio. Ao reabrir, a página mostra a última seção vista.

À esquerda ficam o campo **Buscar nas configurações** e o menu das seções, cada uma com seu ícone. As setas para cima e para baixo, Home e End trocam de seção. Na busca, digite "assinar", "e-mail" ou "tema escuro" (em português ou inglês) e clique no resultado, ou tecle **Enter** para ir ao primeiro; o foco vai direto ao campo. **Esc** limpa a busca e um segundo **Esc** sai da página.

À direita, cada opção ocupa uma linha: o nome e uma explicação curta à esquerda, o controle à direita. As opções de ligar e desligar são chaves. As mudanças valem na hora e ficam guardadas: não há botão "Salvar".

As opções "só deste repositório" (na seção **Git**) valem para o repositório da aba de onde você abriu a página.

![A página de Configurações: Geral, Aparência, Git e a busca](media/interface/configuracoes-pagina-escuro.gif)

Tema claro: [a mesma sequência](media/interface/configuracoes-pagina-claro.gif).

![A busca nas configurações: "assinar" leva às opções de assinatura](media/interface/config-busca.png)

- **Geral:** **Idioma** (lista com a bandeira), **Verificar atualizações automaticamente** e **Fetch automático** (a busca em segundo plano, sem alterar seus arquivos).
  - **Versão em uso:** *Estável* ou *Beta*. A beta é **outro app, instalado ao lado da estável**: "GitNexus Beta", com pasta de instalação, atalhos e dados próprios, e as duas podem ficar abertas ao mesmo tempo. Cada uma procura atualização só no próprio canal: a beta é avisada da próxima beta (da `1.0.53-beta.3` para a `1.0.54-beta.1`, por exemplo) e se atualiza do mesmo jeito que a estável (aviso, download conferido pelo SHA-256, reiniciar). Na estável, **Ver as versões beta** abre a página das releases.
  - **Primeira abertura da beta:** ela começa com os repositórios, grupos e configurações da estável, copiados uma vez. Depois cada uma segue com os seus dados. No macOS, os tokens guardados pelo cofre do sistema podem pedir um novo login na beta. No ZIP portátil, cada pasta extraída já tem o seu `GitNexusData`.

    | Estável | Beta |
    |---|---|
    | ![Versão em uso: Estável, com o link para as betas](media/interface/versao-em-uso-estavel.png) | ![Versão em uso: Beta, instalada à parte](media/interface/versao-em-uso-beta.png) |
  - **Intervalo da busca automática:** 1, 5 (padrão), 15, 30 ou 60 minutos.
  - **Iniciar em:** na *Tela inicial* ou nos *Últimos repositórios*, que reabre as abas da última vez (até 8).
  - **Perguntar antes de:** desligue a pergunta ao descartar arquivos ou ao fazer cherry-pick e revert no Histórico. O que não tem volta sempre pergunta.
  - Na seção **Aparência** ficam também a **Densidade** (compacta ou confortável) e o **Zoom**.

  ![As opções novas de Geral e Aparência](media/interface/geral-aparencia-escuro.gif)

  Tema claro: [a mesma sequência](media/interface/geral-aparencia-claro.gif).
- **Busca:** o padrão do índice de busca, para os repositórios sem escolha própria.
  - **Modo:** *Automático*, *Sempre* ou *Nunca*, com um limite de disco por repositório.
  - **Propor o índice quando:** por número de arquivos, tamanho do texto ou demora da busca.
  - **Espaço ocupado:** quanto cada índice usa. **Apagar todos os índices** pede confirmação e não toca nos repositórios.
- **Git**, além da identidade e da assinatura:
  - **Executável:** qual Git o app usa. *Escolher…* abre uma janela do sistema. Vale só neste computador.
  - **Assinar um commit de prova:** confere a chave numa pasta temporária, sem mudar seus repositórios.
  - **Editor de mensagem:** o editor que o Git abre no terminal.

  ![O padrão do índice, apagar com confirmação e o commit de prova](media/interface/busca-git-escuro.gif)

  Tema claro: [a mesma sequência](media/interface/busca-git-claro.gif).
- **Ferramentas externas:** escolha o **editor** e o **terminal** que abrem o repositório, e o **mesclador** que abre um conflito.
  - *Automático* usa o primeiro programa encontrado.
  - *Outro comando…* aceita um comando seu, como `meu-editor -g {file}:{line}`. O `{file}` vira o caminho do repositório, e o `{line}` vira 1.
  - **Testar** abre a ferramenta na hora e mostra o erro, se houver. No mesclador, abre um conflito de exemplo.
  - O comando do mesclador usa `{base}`, `{local}`, `{remote}` e `{merged}` (onde salvar). Só `{base}` é opcional.
  - Antes da primeira execução de um comando seu, o sistema pede permissão. Isso vale também para um comando que veio de um arquivo importado.

  ![Escolher o editor, corrigir um comando errado e testar](media/interface/ferramentas-externas-escuro.gif)

  Tema claro: [a mesma sequência](media/interface/ferramentas-externas-claro.gif).
- **Aparência:** **Tema** (lista: Sistema, Escuro ou Claro), **Movimento**, **Fonte da interface** e **Fonte do código** (JetBrains Mono ou Sistema) e **Ligaduras de código** (por exemplo `!==` ou `=>` viram um símbolo só). Uma **pré-visualização** mostra um trecho de código e uma linha de texto com a escolha feita.
- **Git:** **identidade** (nome e e-mail), **assinatura de commits** (assinar todos, formato OpenPGP, SSH ou X.509, chave), **ao puxar** (merge ou rebase), **nome do ramo inicial** e **quebras de linha** (`core.autocrlf`, com a explicação). Tudo é gravado com o próprio `git config`, no escopo que você escolhe em **Onde gravar**: **Global** ou **Só este repositório** (o da aba ativa); o que o Git mostra no terminal é o que está aqui, e o valor herdado do global aparece como dica. Texto vazio ou **Remover** tira o valor daquele escopo. O e-mail inválido e os demais erros aparecem em um aviso, sem gravar.
- **Contas e integrações:** as contas do GitHub e do GitLab conectadas no app, inclusive as instâncias da empresa (GitHub Enterprise, GitLab próprio).
  - **Conectar conta** pede o provedor, o servidor (`github.com`, `gitlab.com` ou o endereço da empresa) e o token. O app confere o token no servidor antes de guardar e nunca o mostra de volta.
  - Cada linha mostra o servidor, a conta, a versão de uma instância própria, onde o token fica (com a criptografia do sistema, ou só na memória até fechar o app) e quando ele vence.
  - O selo diz a situação: **conectado**, **vence logo** (até 7 dias), **venceu**, **token inválido** (o último teste foi recusado) ou **sem resposta** (o servidor não respondeu; o token pode estar bom).
  - **Testar** confere o token agora. **Renovar** aparece quando o token venceu, vai vencer ou foi recusado: troca o token mantendo o servidor. O menu **…** tem a outra ação e **Desconectar**, que apaga o token deste computador.
  - Em Ferramentas › PRs e CI, o botão de engrenagem leva a esta lista.

  ![Contas e integrações: GitHub Enterprise vencendo e GitLab próprio conectado](media/interface/contas-escuro.gif)

  Tema claro: [a mesma sequência](media/interface/contas-claro.gif).
- **Rede da empresa:** o proxy e os certificados da empresa. Valem para o Git do app e para as chamadas ao GitHub e ao GitLab, sem mexer no seu `.gitconfig`.
  - **Proxy da empresa:** **Do sistema (PAC)** usa o que o sistema indica (o app mostra o proxy de agora); **Manual** pede o endereço (`proxy.empresa.com.br:8080`, `socks5://proxy:1080`) e as exceções (`localhost, *.empresa.com.br`), aplicados com **Aplicar** ou Enter; **Sem proxy** conecta sempre direto. O endereço não aceita usuário e senha: o app não guarda senha de proxy.
  - **Certificados da empresa:** confia nas autoridades instaladas no sistema (no Windows, no repositório de certificados; no macOS, nas Chaves) para servidores HTTPS internos. Desligado, só valem as autoridades públicas.
  - **Limite de pedidos:** automático. Quando o provedor pede para esperar, o app espera e mostra até quando.
  - Vale na hora: as próximas chamadas e os próximos comandos do Git já usam a rede nova.

  ![Rede da empresa: proxy manual e certificados](media/interface/rede-escuro.gif)

  Tema claro: [a mesma sequência](media/interface/rede-claro.gif).
- **Conflitos:** **usar a tela antiga** de conflitos (até a 1.37), **lembrar resoluções** (`rerere`) e o **estilo dos marcadores** (`merge`, `diff3` ou `zdiff3`).
- **Atalhos:** a lista de **todos os comandos** com o atalho de cada um, filtrável. **Alterar** captura a nova combinação (Esc cancela), avisa se outro comando já a usa (ou se é da paleta, `Ctrl+K`) e guarda; vale **na hora**. **Sem atalho** e **Restaurar** (por comando) e **Restaurar todos os atalhos** desfazem. Só valem combinações com Ctrl (Cmd no macOS), Alt ou uma tecla de função, para não atrapalhar a digitação.
- **Avançado:** abrir a **pasta de dados** e a dos **logs**; **Exportar** e **Importar** as preferências do app (um JSON versionado: idioma, tema, fontes, atalhos…, sem repositórios, credenciais nem a configuração do Git; importar substitui as preferências e recarrega); **Redefinir tudo** (pede confirmação; não mexe em repositórios nem no `git config`).
  - **Ferramentas de desenvolvedor (Inspecionar):** desligada por padrão. Ligada, o **Inspecionar** (o DevTools do Chromium, com o console e o que passa pela interface) abre pelo botão **Abrir o Inspecionar**, pela paleta (**Ctrl+K**, "Abrir o Inspecionar") e com **Ctrl+Shift+I** ou **F12** (no macOS, ⌥⌘I). Serve para diagnosticar um problema na hora, por exemplo na homologação de uma beta. Com ele aberto, quem estiver na máquina vê as respostas do Git e das integrações; os tokens ficam no processo principal e não passam por ali. Desligada, nenhum desses caminhos funciona.

    | Escuro | Claro |
    |---|---|
    | ![Avançado: Ferramentas de desenvolvedor ligada, com o botão Abrir o Inspecionar](media/interface/inspecionar-escuro.png) | ![O mesmo no tema claro](media/interface/inspecionar-claro.png) |

![A seção Git: onde gravar, identidade e assinatura, uma opção por linha](media/interface/config-git.png)

![Atalhos: a lista dos comandos, cada um com o atalho e o botão Alterar](media/interface/config-atalhos.png)

- **Abertura direta:** a paleta tem **Configurações: identidade e assinatura do Git** e **Configurações: atalhos de teclado**, que abrem já na seção.
- **A mudança vale na hora** e fica guardada: não há "Salvar" nem "Cancelar". Os campos são os **mesmos** controles de antes (seletor de idioma da barra, caixa do seletor de branch, comandos da paleta): mudar em um lugar muda nos outros.
- **Restaurar padrões** (na seção Aparência) volta as fontes e as ligaduras ao início: **JetBrains Mono** na interface e no código, com as ligaduras **desligadas** (para o diff mostrar exatamente o que foi digitado).

## Credenciais: usuário, senha, token e chaves SSH

Quando o servidor pede credenciais, o app mostra um **diálogo próprio** (no visual do GitNexus, não a janela do sistema) em vez de falhar: **usuário**, depois **senha ou token** (campo escondido, com "Mostrar o que digito"), a **frase-senha** de uma chave SSH protegida e a **confirmação de servidor SSH novo** (com a impressão digital; só aceite se ela bater com a que o administrador informou). Vale para **Fetch**, **Pull**, **Enviar**, **Tags** (enviar/apagar no remoto) e **Clonar**; **Esc** ou **Cancelar** desiste, e a mensagem explica que o servidor recusou o acesso.

- **O que digitar vai direto ao Git:** o GitNexus não guarda, não escreve em log e não mostra no histórico de comandos. Para não digitar sempre, use o **Git Credential Manager** (HTTPS; já vem com o Git for Windows) ou o **ssh-agent** (SSH). Se um deles estiver configurado, ele responde primeiro e o diálogo do GitNexus nem aparece (no Windows, o próprio Git Credential Manager pode mostrar a janela dele).
- **Nunca nas buscas em segundo plano:** a busca automática e o **Fetch de todos / Pull nos seguros** não abrem diálogo; falham com a explicação.
- **Como funciona (para quem audita):** o app indica ao `git` e ao `ssh` um pequeno script (`askpass`, na pasta de dados do app) que conversa com o app por um canal local acessível só por quem tem o token da sessão (named pipe no Windows, socket Unix com permissão 0600 nos outros). Sem resposta em 5 minutos o pedido é cancelado.
- **SSH:** a frase-senha e a confirmação de servidor passam pelo diálogo quando o `ssh` usado é o do Git (o do Git for Windows, por padrão). Com `core.sshCommand`/`GIT_SSH` apontando para outro `ssh`, valem as regras dele.

## Os nomes na tela

Cada palavra tem um sentido só:

| Na tela | Quer dizer |
|---|---|
| **Alterações** | a área do repositório onde você escolhe o que entra no commit (o *staging* do Git) |
| **Histórico** | a área dos commits, com o grafo; "Grafo" é só o nome da coluna do desenho |
| **Buscar** | pesquisar um texto (no código, na história, nas listas) |
| **Fetch** | trazer as novidades do remoto, sem mexer nos seus arquivos |
| **Pull** | trazer e aplicar na sua branch (*Pull nos seguros*: só onde dá por fast-forward) |
| **Recarregar** | ler de novo o que está na tela (status, PRs, arquivo do time) |
| **Atualizar** | instalar uma versão nova do GitNexus ou do Git |
| **Alinhar** (submódulos) | levar o submódulo ao commit que o repositório registra |

A paleta ainda acha os comandos pelos nomes antigos (*staging*, *grafo*, *buscar*, *atualizar*). No rebase interativo, a dica de cada ação diz também o nome dela no Git (*pick*, *reword*, *squash*, *fixup*, *drop*).

![Os nomes novos, antes e depois](media/interface/termos-escuro.gif)

Tema claro: [a mesma sequência](media/interface/termos-claro.gif).

## Idiomas

**Português (Brasil)** e **English**, com troca **na hora** (seletor ao lado de *Comandos* ou pela paleta). Na **primeira abertura**, a primeira etapa da [janela de primeiro uso](#a-janela-de-primeiro-uso) é o idioma (nomes nativos, com o do sistema já marcado): escolher troca a interface na hora e guarda a escolha. Pular a etapa (ou fechar a janela) deixa valendo o idioma do sistema. Quem atualiza de uma versão anterior, com o idioma já guardado, não vê a janela. Nas **Configurações** (Ctrl+,) o idioma tem também a opção **Sistema**, que acompanha o idioma do sistema a cada abertura (qualquer português vira pt-BR; o resto, inglês). **Todas as telas** estão traduzidas, e também as mensagens de erro e aviso do núcleo, do worker e da validação de commit. Só o texto gerado a partir dos commits (notas de release e CHANGELOG) fica em português, porque usa o mesmo núcleo do pipeline de release. Como contribuir com outro idioma: [`I18N.md`](I18N.md).

## Git: instalação automática

O GitNexus usa o Git do computador para todas as operações e exige a versão **2.56.1 ou mais nova**. Ao abrir, ele procura o Git (no `PATH` e nos lugares de instalação conhecidos de cada sistema). Se não achar, ou se achar um mais antigo, o app **fica bloqueado** (interface e chamadas internas) e mostra um aviso com **Instalar agora**, **Já instalei, verificar de novo** e **Instalar manualmente** (abre `git-scm.com/downloads`). Só o idioma continua escolhível. **Nada é baixado nem executado antes do clique em "Instalar agora"**; depois dele tudo é automático, com uma barra de progresso e uma mensagem para cada etapa (procurando, baixando, conferindo a integridade, instalando, verificando). Ao terminar o app é liberado, sem reiniciar.

| Sistema | O que o app faz | Onde fica | Administrador |
|---|---|---|---|
| **Windows** (x64 e ARM64) | Baixa o instalador mais recente do Git for Windows (o de `git-scm.com`) e o executa em modo silencioso. | `%LOCALAPPDATA%\Programs\Git` | não (instalação por usuário) |
| **macOS** | Homebrew (`brew install git`), se já estiver instalado; senão as Command Line Tools (janela do próprio macOS). O app nunca instala o Homebrew. | do Homebrew / do sistema | só nas Command Line Tools |
| **Linux** | Baixa o código-fonte oficial mais recente (`kernel.org`), confere o SHA-256, compila e instala. | `<dados do app>/git` (no modo portátil, `GitNexusData/git`) | só se faltarem compilador, `make` e cabeçalhos do curl e do zlib (o sistema pede a senha, via `pkexec`) |

**Integridade:** o arquivo só é executado depois de o SHA-256 bater com o publicado pela origem oficial e, no Windows, de a assinatura digital (quando existe) ser válida; qualquer divergência apaga o arquivo e mostra o erro. Os downloads só aceitam endereços fixos (GitHub do Git for Windows e `kernel.org`) por HTTPS. O app **não altera a configuração global do Git** (nome, e-mail, credenciais).

**Se falhar:** a mensagem diz o motivo e há **Tentar de novo**, **Instalar manualmente** e **Copiar detalhes**; o detalhe completo fica em `<dados>/logs/gitnexus-app.log`. Cancelar só é possível até a instalação propriamente dita começar. O Flatpak e sistemas não suportados pedem a instalação manual.

**Repositórios no WSL** usam o Git de dentro da distribuição e não dependem desta verificação do Git do Windows. Para ver o aviso sem desinstalar nada (testes), defina `GITNEXUS_FORCE_GIT_MISSING=1`; `GITNEXUS_MIN_GIT_VERSION=<versão>` troca a versão mínima (`0` desliga a verificação de versão, usado nos testes de ponta a ponta, cujas máquinas de CI têm um Git mais antigo).

## Atualizações

O app avisa quando existe uma versão nova: **8 segundos depois de abrir** (para não atrasar a abertura) e depois **a cada 12 horas**, ele consulta a última release pública do GitHub e, se for maior que a versão em uso, mostra uma faixa no topo: *Nova versão X disponível (você usa Y)*, com **Atualizar agora**, **Ver novidades**, **Depois** (volta a avisar na próxima abertura) e **Ignorar esta versão**.

- **Atualizar agora** (Windows instalado, Windows em ZIP portátil e Linux em AppImage): tudo acontece dentro do app. Ele baixa o pacote **na mesma pasta do executável** (se ela não for gravável, na pasta de dados), mostra a barra de progresso e **confere o SHA-256** contra o `SHA256SUMS.txt` da mesma release; se o hash não bater, o arquivo é descartado. Só depois mostra *Versão X baixada e conferida* e pede a sua confirmação em **Reiniciar agora** — nada é fechado sozinho (**Depois** adia). Ao confirmar: no Windows instalado roda o instalador em modo silencioso (por usuário, sem administrador); no ZIP portátil extrai o pacote, troca os arquivos (a pasta `GitNexusData` e seus outros arquivos são preservados; se algo falhar, a versão anterior é restaurada) e reabre; no Linux troca o arquivo do AppImage e reabre. O pacote baixado é **apagado** ao terminar (e, por garantia, os restos são limpos a cada abertura). Na primeira abertura depois de atualizar, o app avisa *GitNexus atualizado para a versão X* e faz cair uma chuva de confete do topo ao rodapé da janela (uma vez só; não anima se o sistema estiver com "reduzir movimento").
- Se a atualização dentro do app falhar, aparecem **Tentar de novo** e **Baixar manualmente** (abre a página da release no navegador). Esse é também o único caminho nos formatos que não se atualizam sozinhos (macOS, .deb/.rpm, pasta sem permissão de escrita) e em releases antigas sem `SHA256SUMS.txt`; nesses casos o botão do aviso é **Baixar**.
- **Log da atualização** (todas as instalações): o app grava todo o andamento da atualização no arquivo **`gitnexus-update.log`**, na pasta `logs` dos dados do app: no ZIP portátil e no AppImage é `GitNexusData/logs/` ao lado do programa; no Windows instalado, a pasta `logs` dentro dos dados do aplicativo do usuário (em `%APPDATA%`). Ele registra o contexto (versão, sistema, tipo de instalação, pastas), a consulta à release, o download (tamanho, andamento, SHA-256), a extração (qual ferramenta e o erro completo), o preparo, a partida do atualizador e cada passo da troca dos arquivos, inclusive o que fica no mesmo arquivo depois que o app fecha. Cada abertura registra a versão em que o app subiu, para comparar com o fim do atualizador. Quando algo falha, a mensagem de erro diz onde está o log. Guarda só a atualização atual e a anterior (`.old`, até cerca de 512 KB cada) e não contém senhas nem tokens; tem os caminhos das suas pastas, então confira antes de compartilhar.
- **Log de erros do app:** exceções inesperadas (da interface, do processo principal e do worker do git) e processos que caíram são registrados em **`gitnexus-app.log`**, na mesma pasta `logs` do log da atualização. Quando a interface tem um erro, aparece um aviso discreto com o caminho do arquivo (o app continua aberto). O mesmo erro repetido é registrado uma vez a cada 5 segundos. Confira o arquivo antes de compartilhar: ele tem caminhos das suas pastas.
- **Segurança:** a interface não informa endereço nenhum: o processo principal consulta a release, escolhe o pacote e só baixa de `https://github.com/imozart/git-nexus/…`. O nome do arquivo é validado e há um limite de tamanho.
- **Privacidade:** a verificação é uma única requisição GET à API pública do GitHub, sem enviar nenhum dado seu nem identificador (só o `User-Agent` genérico `GitNexus-update-check`). O download só acontece quando você clica em *Atualizar agora* ou *Baixar*.
- **Novidades** (menu **Ajuda**, na barra da esquerda): abre dentro do app o `CHANGELOG.md` que acompanha esta versão, com a lista de versões (a mais recente aberta, as outras recolhíveis, a que você usa marcada como *em uso*) e links dos commits. O botão **Ver no GitHub** (com a marca do GitHub) abre o `CHANGELOG.md` no repositório. Funciona sem internet; só os links e o botão abrem o navegador.
- Pela paleta (Ctrl+K): *Verificar atualizações do GitNexus* (consulta na hora, mesmo para uma versão ignorada) e *Desligar/Ligar a verificação automática*.
- Precisa que o repositório seja **público**; com repositório privado a consulta retorna "não encontrado" e o app segue normalmente, sem avisos. Em desenvolvimento a verificação fica desativada.

## Verificar o que você baixou

Toda release traz, além dos pacotes:

- `SHA256SUMS.txt`: o SHA-256 de cada arquivo (`sha256sum --check SHA256SUMS.txt`; no Windows, `Get-FileHash <arquivo>`).
- `GitNexus-<versão>-sbom.cdx.json`: a **lista de componentes** (SBOM, CycloneDX) do app, gerada do lockfile. Cobre tudo o que o lockfile resolve, inclusive ferramentas de build; o pacote final embute só o que o vite junta mais o Electron.
- **Proveniência assinada** (releases publicadas com o repositório público): prova de qual commit e workflow geraram cada arquivo. Confira com
  `gh attestation verify <arquivo> --repo imozart/git-nexus`. Se o arquivo foi trocado ou não veio deste repositório, o comando falha.

## Assinatura de código (Windows)

Hoje os executáveis do Windows **não são assinados**, então o SmartScreen avisa na primeira abertura ("Mais informações" → "Executar assim mesmo"). O pipeline já está pronto para assinar pelo **SignPath Foundation** (gratuito para código aberto): o passo a passo está em [`CODE_SIGNING.md`](CODE_SIGNING.md) e a política pública em [`CODE_SIGNING_POLICY.md`](CODE_SIGNING_POLICY.md). Sem a configuração, o build segue normalmente sem assinatura.
