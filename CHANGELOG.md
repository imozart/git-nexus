# Changelog

Tudo o que mudou no GitNexus, por versão. As versões seguem o [SemVer](https://semver.org/lang/pt-BR/) e o formato é inspirado no [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/).

Este arquivo é **gerado a partir dos commits (Conventional Commits)** a cada release estável, no mesmo commit `chore(release)` que grava a versão: não é preciso editá-lo à mão. Cada versão lista **todos** os commits entre a estável anterior e ela, agrupados por tipo (novidades, correções, testes, CI…); só o commit de registro da própria release fica de fora. Os pacotes para baixar estão em cada [release](https://github.com/imozart/git-nexus/releases).

## [1.34.0] - 2026-12-10

### ✨ Novidades

- testes de tela, GIFs e documentação de worktrees e bissecção ([`a75319e`](https://github.com/imozart/git-nexus/commit/a75319e1073bd6f7f7893d6f202899bfb73e04d3))
- worktrees com interface e bissecção guiada (git bisect) ([`566c267`](https://github.com/imozart/git-nexus/commit/566c2678116022de94160f5704d6dd5de7c12ca0))
- commits fixup com autosquash guiado e stash com recuperação e prévia ([`a21c82a`](https://github.com/imozart/git-nexus/commit/a21c82adc7b1ea7739926bf89688f3ec7f737bbc))
- regenerar lockfiles em conflito e gerenciar as resoluções gravadas (rerere) ([`422c620`](https://github.com/imozart/git-nexus/commit/422c620a26061f0a41c49d6fa9c1ef1af21ea0b0))
- **studio:** resolvedor de conflitos novo como padrão, com a tela antiga como rede de segurança ([`20141bd`](https://github.com/imozart/git-nexus/commit/20141bd3b408d6e1600eae4c988c7d7b7b67d6f6))
- **studio:** previsão de conflito antes de merge, rebase e cherry-pick (merge-tree) ([`f39ee3a`](https://github.com/imozart/git-nexus/commit/f39ee3a84e568644bce0c3ab90d211fc2139355a))

### 🐛 Correções

- ordem no setup do grafo, regex lenta nos caminhos e menu do grafo no teste ([`e1e24ee`](https://github.com/imozart/git-nexus/commit/e1e24ee2390178da36fad8fd3d47e103ed28ae0a))
- ordem estável no teste do stash e alerta do CodeQL no teste do fixup ([`6a0038c`](https://github.com/imozart/git-nexus/commit/6a0038cd0f4b27386ae5c9048e5a86eabb719387))
- alertas do CodeQL e texto sem chave nos lockfiles ([`ab30c40`](https://github.com/imozart/git-nexus/commit/ab30c40ce5c98d755b6f3c0c143f2e0bb87a6c1d))

### 🧪 Testes

- o teste de worktrees apaga a pasta temporária inteira ([`5d72fba`](https://github.com/imozart/git-nexus/commit/5d72fba32fda717e9169ea0dac8607ec21007a36))
- testes de interface sem espera longa na máquina local ([`bdcc37f`](https://github.com/imozart/git-nexus/commit/bdcc37fd23723ba9ffbce3cc34b87d43ec6b7ea5))

### 🧹 Manutenção

- **deps-dev:** Bump electron ([`7e522b8`](https://github.com/imozart/git-nexus/commit/7e522b84aa47b1932d3f98d5ff1002b92fa66599))
- **deps-dev:** Bump the ferramentas group with 4 updates ([`c568b8e`](https://github.com/imozart/git-nexus/commit/c568b8eaa2dfd00fa9f3413149ac2e78498cfd91))

## [1.33.0] - 2026-12-05

### ✨ Novidades

- **studio:** avisos de PR e CI na tela: configurações, ponto na aba, modo silencioso e clique ([`aa09021`](https://github.com/imozart/git-nexus/commit/aa0902186b4ddc0826c5d16a60ce1eaaca60dbed))
- **studio:** regra dos avisos de PR e CI, clique que abre o repositório e contador no ícone (núcleo) ([`a05b15a`](https://github.com/imozart/git-nexus/commit/a05b15a0c928ce010bc2243682b609afcbc37b79))
- **studio:** selo de PR/MR e CI do branch atual no cabeçalho do repositório ([`15c0a37`](https://github.com/imozart/git-nexus/commit/15c0a37b13d96449c94d6f247b2f35ca6a29fe0a))
- **studio:** PR/MR e CI do branch atual, sem gastar o limite do provedor (núcleo) ([`6a1e43a`](https://github.com/imozart/git-nexus/commit/6a1e43a7e7e27a161645f810b17796055096ac96))

### 📦 Build e dependências

- **deps:** Bump minimatch from 11.0.8 to 11.0.10 ([`19ab5a1`](https://github.com/imozart/git-nexus/commit/19ab5a1e271b1b6a33eea361da1963af7bb8bfd2))

## [1.32.0] - 2026-12-04

### ✨ Novidades

- **studio:** janela para limpar branches de vários repositórios ([`a6dd1de`](https://github.com/imozart/git-nexus/commit/a6dd1de5220ea3cfea1c64ea7da10a83a33c296e))
- **studio:** limpar branches de um grupo de repositórios (núcleo) ([`e832e3e`](https://github.com/imozart/git-nexus/commit/e832e3ec9407cc848718c78ddd00ac800e8b1ebe))
- **studio:** desfazer a limpeza de branches e dica depois de merge ou pull ([`967f78f`](https://github.com/imozart/git-nexus/commit/967f78f7d9c07ba6a82780f28449423a9a596ebe))
- **studio:** painel "Limpar branches" com prévia, confirmação e relatório ([`9717d7c`](https://github.com/imozart/git-nexus/commit/9717d7c3499672e6404c343f588a56d247e70e89))
- **git-core:** achar, apagar e restaurar branches mergeadas ([`2902936`](https://github.com/imozart/git-nexus/commit/2902936965f1bb9926b85102fb9ee753262356bb))
- **studio:** arrastar pelo teclado, mudar a ordem dos grupos e dica de primeira vez ([`a38095e`](https://github.com/imozart/git-nexus/commit/a38095e90cb890b6b27e1a81f1ef017441274e35))
- **studio:** trocar o nome do grupo ali mesmo, com emoji ([`2a2d9b6`](https://github.com/imozart/git-nexus/commit/2a2d9b636b056e17aa094655557ace549f5940e1))
- **studio:** arrastar cartões pela alça e criar grupos arrastando ([`2447d57`](https://github.com/imozart/git-nexus/commit/2447d57bd36fb7c3477851d37c7d96bd73eb4fd9))
- **studio:** saúde de vários repositórios na tela inicial e em lote ([`628d70b`](https://github.com/imozart/git-nexus/commit/628d70b6476ee0938737c099d20e40251520526b))
- **studio:** dicas na saúde do repositório ([`b16588e`](https://github.com/imozart/git-nexus/commit/b16588e1acaad8338a21d107ebc6805179311ca1))
- **studio:** mostrar os maiores arquivos da história do repositório ([`c0130c3`](https://github.com/imozart/git-nexus/commit/c0130c3fe7aad6d18749a1f30654c038864e4ef6))
- **studio:** saúde do repositório, com tamanhos e otimização ([`f5ea3c8`](https://github.com/imozart/git-nexus/commit/f5ea3c878436dd2bf9537fb3cd13e9dff842c0bd))
- **studio:** consultar vários repositórios e senha única por lote ([`93c9308`](https://github.com/imozart/git-nexus/commit/93c93088ab37d7d1ccf39ff9f9480d277cf68687))
- **studio:** criar e publicar branch e tag em vários repositórios ([`617f7a3`](https://github.com/imozart/git-nexus/commit/617f7a387ccb9381ff6f229bb108b18059891809))
- **studio:** ações em lote nos repositórios, com prévia e relatório ([`d6ec1b4`](https://github.com/imozart/git-nexus/commit/d6ec1b45d227914802aea6c3c19eccfbf4f1b925))
- **studio:** worktrees do mesmo repositório num cartão só ([`a3473ec`](https://github.com/imozart/git-nexus/commit/a3473ec4bad0015b6c66c96ab7215469f9e7b426))

### 🐛 Correções

- **git-core:** barra invertida no relatório e teste do rebase estável ([`01c43d7`](https://github.com/imozart/git-nexus/commit/01c43d794039077475c11bb8a422076e62063a0f))
- **ui-kit:** ícone Mais ações aparece nos botões pequenos ([`1bbd5db`](https://github.com/imozart/git-nexus/commit/1bbd5db528783ea6ceb19339ef5e22a28b88b9e7))
- **git-core:** relatório do lote não trava com muitos espaços ([`26d1b78`](https://github.com/imozart/git-nexus/commit/26d1b7889e401df1c87b3002cf99f44023fbe851))
- **git-core:** barra invertida no relatório do lote não quebra a tabela ([`35c083b`](https://github.com/imozart/git-nexus/commit/35c083bf2e013cdf082eaead9f258f52d37dd590))

### 🧪 Testes

- **studio:** mais tempo para preparar o teste de saúde em lote ([`e2f1d69`](https://github.com/imozart/git-nexus/commit/e2f1d69e93bd4ebb5249ee69b8adf34e7a2fedd3))
- **studio:** dica do atalho de emoji conforme o sistema ([`3c76fa6`](https://github.com/imozart/git-nexus/commit/3c76fa6bf61e169b33e5dbfb0cc84106440d9728))

## [1.31.0] - 2026-12-03

### ✨ Novidades

- **studio:** exportar e importar grupos de repositórios ([`022e4d5`](https://github.com/imozart/git-nexus/commit/022e4d5637b327a7e90604800899e372a09fd12e))
- **studio:** conjuntos da pesquisa viram grupos de repositórios ([`ddaeae2`](https://github.com/imozart/git-nexus/commit/ddaeae22409a5ae4bec05cc31d0bcf59e84114dd))
- **studio:** arrastar repositórios para grupos e selecionar vários ([`689143f`](https://github.com/imozart/git-nexus/commit/689143f662de7050d1b4105a88b59026f7c2efc4))

### 🐛 Correções

- **git-core:** não travar com caminhos cheios de barras nos grupos importados ([`b0a71ca`](https://github.com/imozart/git-nexus/commit/b0a71ca315b3ef2a8f86f5e472b3f3110fcff723))

## [1.30.0] - 2026-12-03

### ✨ Novidades

- **studio:** favoritos e grupos de repositórios na tela inicial ([`51a6e3f`](https://github.com/imozart/git-nexus/commit/51a6e3fa53d63055829a3d0fcd10ef868e7ce65d))

## [1.29.1] - 2026-12-03

### 🐛 Correções

- **studio:** erro ao abrir um repositório com o Log do Git já aberto ([`0f793a4`](https://github.com/imozart/git-nexus/commit/0f793a467f9be0b6f38c43371d1317d281f098f3))

## [1.29.0] - 2026-12-03

### ✨ Novidades

- **studio:** efeito translúcido na faixa de abas como opção ([`4ac465e`](https://github.com/imozart/git-nexus/commit/4ac465e395696de6bba001ee8f3a6ce364f20eac))
- **studio:** andamento no ícone da barra de tarefas e do Dock ([`e3e0e5e`](https://github.com/imozart/git-nexus/commit/e3e0e5e07fe3a78e9863abe6f06a822b4a501e31))
- **studio:** detalhe ao lado da lista em Operações e Tags ([`d109db5`](https://github.com/imozart/git-nexus/commit/d109db5002b8f2cbdfb3654a09fc41bea413971d))
- **studio:** abrir conflitos num mesclador externo ([`afb721f`](https://github.com/imozart/git-nexus/commit/afb721fc4781064bc19c83384319f3dc81b81210))
- **studio:** cabeçalhos e painéis se ajustam ao próprio espaço ([`3be7459`](https://github.com/imozart/git-nexus/commit/3be74598a5f0cddf2722621f51052a36bac78beb))
- **studio:** novas opções de Busca e Git nas Configurações ([`a1682c4`](https://github.com/imozart/git-nexus/commit/a1682c4e4643f223a05ae72271d7e44c30888fbb))
- **studio:** novas opções de Geral e Aparência nas Configurações ([`9f86d66`](https://github.com/imozart/git-nexus/commit/9f86d66791740a5e8b11f676d114ad8364fde808))
- **studio:** escolher o editor e o terminal nas Configurações ([`ce8e720`](https://github.com/imozart/git-nexus/commit/ce8e72093603af8fb644063f9d5e7bfa9b186d3d))
- **ui-kit:** skeleton com reflexo nas listas que carregam ([`6948d6a`](https://github.com/imozart/git-nexus/commit/6948d6a7e94032929a2f3ee51f46b5cebedebd06))
- **ui-kit:** transições na troca de visão, na faixa de operação e nos avisos ([`988c98f`](https://github.com/imozart/git-nexus/commit/988c98fe740b0aa7fdddab6bedea76c69c8c0b99))

### 🐛 Correções

- **git-core:** índice de busca não é usado enquanto é apagado ([`f0a92e5`](https://github.com/imozart/git-nexus/commit/f0a92e54b2c17302ae8fd94974f1d8a42d68909c))
- **git-core:** índice de busca estragado é refeito uma vez só ([`f024250`](https://github.com/imozart/git-nexus/commit/f024250f7b7edabb0d75da7adc56c655d6105082))
- **studio:** textos das ferramentas externas nos arquivos de tradução ([`9012119`](https://github.com/imozart/git-nexus/commit/90121195ffa36b30c30cb0819c2c1480458c4551))

### 📚 Documentação

- capturas do Grafo no tema claro (filtros, detalhe e comparação) ([`72ad239`](https://github.com/imozart/git-nexus/commit/72ad23999df6acc3007c79041de33304847bed2d))

### 🧪 Testes

- **studio:** navegador dos testes não baixa componentes nem extensões ([`96aa73a`](https://github.com/imozart/git-nexus/commit/96aa73aa93b48d9480443a65478b10c258ad59ce))

## [1.28.0] - 2026-12-02

### ✨ Novidades

- **studio:** cherry-pick de vários commits, Criar PR/MR e novas entradas na comparação ([`bb985dc`](https://github.com/imozart/git-nexus/commit/bb985dc0bfe5beb092c614251785d269c0653627))
- **studio:** diff lado a lado, palavra por palavra e todos os arquivos no detalhe do commit ([`63270d1`](https://github.com/imozart/git-nexus/commit/63270d1539e49084be9d07d304461e8f1fb49221))

### 🐛 Correções

- **studio:** id das seções de "Todos os arquivos" pelo useId do Vue ([`87803d0`](https://github.com/imozart/git-nexus/commit/87803d06b88b2c0d71b784256001eb0900f764dd))

### ⚡ Performance

- **studio:** grafo com 100 mil commits a 60 quadros por segundo e primeiro commit em 220 ms ([`ed94924`](https://github.com/imozart/git-nexus/commit/ed9492474b922f3f37cc146d7dfef1b4991c216f))

### 🤖 CI/CD

- **ui-tests:** divide os testes de interface em 4 jobs paralelos ([`224b44b`](https://github.com/imozart/git-nexus/commit/224b44b3fc094005efea82a9c3d8dbcb9bd9320d))
- **ui-tests:** aumenta o limite do job de 25 para 40 minutos ([`7965458`](https://github.com/imozart/git-nexus/commit/7965458e1708d5033c9d58160a13ab24f75ccd49))

### 🧹 Manutenção

- **deps-dev:** corrige o alerta do tar (override para ^8.0.0) ([`ae190a3`](https://github.com/imozart/git-nexus/commit/ae190a3a1dd7313357e88df577dc8fb915682922))
- **deps-dev:** corrige o alerta do cross-spawn (override para ^7.1.0) ([`dd6b5cf`](https://github.com/imozart/git-nexus/commit/dd6b5cf4cc6bb3154c7ed767cf5e153579af19ef))
- **deps-dev:** atualizar THIRD_PARTY_NOTICES para o vue 3.5.46 ([`16ee9df`](https://github.com/imozart/git-nexus/commit/16ee9df5b8503aaa401e6be89f6a815414cd546e))
- **deps-dev:** bump vue ([`d58632c`](https://github.com/imozart/git-nexus/commit/d58632ccab398b920dd423c35112b88f38d38176))

## [1.27.0] - 2026-11-30

### ✨ Novidades

- **grafo:** detalhe do commit fixo e comparar revisões ([`1f74e77`](https://github.com/imozart/git-nexus/commit/1f74e77e63952bce4b8dadfdbdaf51c2479109db))
- **grafo:** barra de busca compacta e filtros do grafo ([`1f75da9`](https://github.com/imozart/git-nexus/commit/1f75da900337155e65e2ef0ae0c6d95536e3f346))
- **studio:** grafo com lista densa: colunas, chips de branch e tag e estado do commit ([`86f57d5`](https://github.com/imozart/git-nexus/commit/86f57d527fb8edcdaf022219c77ebe18b2af4ed3))
- **studio:** primeiro uso guiado, dicas contextuais e folha de atalhos ([`671591b`](https://github.com/imozart/git-nexus/commit/671591bb38d71a0066b17950d2cd69807e2954f0))
- **studio:** Log do Git separado entre o que a pessoa fez e o que roda em segundo plano ([`d94bf7f`](https://github.com/imozart/git-nexus/commit/d94bf7f2bbac786b0c2dba80ee96efed8329f76a))
- **studio:** Ferramentas agrupadas, com o que o repositório não usa recolhido ([`8730769`](https://github.com/imozart/git-nexus/commit/87307698d6551088dbc8c913243166d018edcbd1))
- **studio:** tela inicial com cartões ricos, ordenação, filtros e três densidades ([`9c7f214`](https://github.com/imozart/git-nexus/commit/9c7f214e1a17330c0ae2167d86f42379cf5ada78))
- **studio:** central de Configurações com seções, busca, Git, atalhos remapeáveis e exportação ([`5a65977`](https://github.com/imozart/git-nexus/commit/5a659771624f65b0d085e5219137dd3b02abc068))
- **studio:** conflitos sob demanda: faixa de operação em todas as visões e visão só quando há conflito ([`3d93e7d`](https://github.com/imozart/git-nexus/commit/3d93e7d2a21bd53d48aa7218306108d83f418e51))
- **studio:** cabeçalho do repositório separando ações da identidade, com caminho completo ([`f059fbc`](https://github.com/imozart/git-nexus/commit/f059fbc88a2887185b26d44fab8f6643ffca7ffd))
- **studio:** uma aba por repositório com seletor de visão (Staging, Grafo, Ferramentas, Conflitos) ([`d08ca65`](https://github.com/imozart/git-nexus/commit/d08ca65fe06e60eb3e38530a219ec89fbad95ac8))

### 🐛 Correções

- **git-core:** mensagens da comparação por chave (sem tm(pt, en) novo) ([`bca9ec8`](https://github.com/imozart/git-nexus/commit/bca9ec8763d2861ded034314872097c0b4ef96a9))
- **git-core:** formato único do git log para parseLog (a busca e o rebase liam o e-mail como assunto) ([`180d2f6`](https://github.com/imozart/git-nexus/commit/180d2f66acd69f4f0b51bb3fc929c00608d9fb1d))
- **git-core:** validação do e-mail das Configurações em tempo linear (ReDoS) ([`b07a8b8`](https://github.com/imozart/git-nexus/commit/b07a8b817aee9b55482e03932abdc623e93df060))
- **git-core:** consulta do índice também descarta o resultado se o manifesto mudou no meio ([`2c7d563`](https://github.com/imozart/git-nexus/commit/2c7d563a79f74d437937943a3fa2c82a8c7c5e25))
- **git-core:** consulta do índice descarta o resultado se o índice foi apagado no meio dela ([`0429871`](https://github.com/imozart/git-nexus/commit/0429871afaad08e51fce77eeb9994a65da34c5d8))
- **studio:** atalho das visões vira Ctrl+Alt+1..4 e o período da história cobre o dia inteiro ([`c708b06`](https://github.com/imozart/git-nexus/commit/c708b06707f252932900dec92a6f16e20befb75d))

### 📚 Documentação

- creditar o Claude como contribuidor e assinar commits feitos por IA ([`ddfbcec`](https://github.com/imozart/git-nexus/commit/ddfbcec40de3ed58c952e9ebc7ad9e764df7f358))

### 🧪 Testes

- **ui:** cherry-pick.mjs liga Todos os branches no Grafo (padrão agora é o branch atual) ([`c1adece`](https://github.com/imozart/git-nexus/commit/c1adece80a7153733ca5737faa7aefe034d5e920))
- **grafo:** identidade do Git no repositório do teste de filtros (CI sem config global) ([`ecae27c`](https://github.com/imozart/git-nexus/commit/ecae27ccf1872657b2256e08d1e965203e89093a))
- **studio:** home-cartoes aceita caminho POSIX (a CI roda em Linux) ([`f00f005`](https://github.com/imozart/git-nexus/commit/f00f00506cc3cc978762e525a8d0c39e5bc9dc0b))

### 🤖 CI/CD

- **deps:** bump actions/dependency-review-action ([`2365432`](https://github.com/imozart/git-nexus/commit/2365432ff03c236751d934c0f3625c18f6892302))

### 🧹 Manutenção

- **deps-dev:** bump the ferramentas group with 2 updates ([`0cf8b90`](https://github.com/imozart/git-nexus/commit/0cf8b90a3c55937473b9bf93f01ec27fac6bb6b4))
- **deps-dev:** bump electron ([`eaa44f8`](https://github.com/imozart/git-nexus/commit/eaa44f8f99a28e2986b0a8d76b0fece41d3b9a26))

## [1.26.0] - 2026-11-25

### ✨ Novidades

- **studio:** índice de busca persistente na janela de pesquisa, com proposta, diálogo e carga manual ([`1aaf03d`](https://github.com/imozart/git-nexus/commit/1aaf03d2c88049a9a9b7ec580b4cb8cc51e5e2fd))
- **git-core:** índice de busca por trigramas que só encurta a lista de arquivos do git grep ([`3948a0b`](https://github.com/imozart/git-nexus/commit/3948a0be67075a542cd194720895ca1f06cd3318))
- **studio:** buscar na história a partir da pesquisa e do editor (fase 9 de #233) ([`8dd1b4f`](https://github.com/imozart/git-nexus/commit/8dd1b4f7e084256e696bcbbda9b7b07d9d7806d9))
- **git-core:** busca na história com o selo entrou, saiu ou mudou (fase 9 de #233) ([`7438383`](https://github.com/imozart/git-nexus/commit/74383837fd2221cc548253dfa01321880eab78e1))
- **studio:** buscar em vários repositórios ao mesmo tempo (fase 8 de #233) ([`d273bb4`](https://github.com/imozart/git-nexus/commit/d273bb42c4acf9b4761c7c879b91a10e67536ab0))
- **studio:** orquestrador e modelo da busca em vários repositórios (fase 8 de #233) ([`734afd6`](https://github.com/imozart/git-nexus/commit/734afd6f2003c0638b55b734d56d5ace7b292283))
- **studio:** acessibilidade, medição e documentação da pesquisa (fase 7 de #233) ([`e72f30f`](https://github.com/imozart/git-nexus/commit/e72f30f394ab00c513c58e852b5c9b19df03942f))
- **studio:** substituir em vários arquivos com prévia, exclusão, cópia de segurança e desfazer ([`6513754`](https://github.com/imozart/git-nexus/commit/651375422b9de3ecc9d7d86fddbda459d3bae843))
- **studio:** filtros, escopos, histórico de pesquisas e linhas de contexto na janela de pesquisa ([`dcfca46`](https://github.com/imozart/git-nexus/commit/dcfca46174a00d368c205b2907229d4872edc2ee))
- **studio:** janela Pesquisar no repositório (Ctrl+F) com edição segura do arquivo ([`451bf05`](https://github.com/imozart/git-nexus/commit/451bf0517b0cc20f32326ceb98b0655a1567fd55))
- **studio:** substituir no arquivo com grupos, manter a caixa e vários cursores (Ctrl+H) ([`4d4e1c1`](https://github.com/imozart/git-nexus/commit/4d4e1c1bddd1a93b80562e6fab4f68f842168289))
- **studio:** campo de pesquisa do kit e barra de busca no arquivo (Ctrl+F) ([`9f90a26`](https://github.com/imozart/git-nexus/commit/9f90a2666001d9719ae1dfbf3393ccd4b7f0d852))
- **studio:** busca v2 pelo IPC com startSearch, cancelSearch e eventos em lote ([`e31765d`](https://github.com/imozart/git-nexus/commit/e31765d223110599f5c42edcdcc2758dcb8f3091))
- **git-core:** núcleo de busca v2 com escopos, máscaras, colunas, contexto, várias linhas, lotes e cancelamento ([`4801ae1`](https://github.com/imozart/git-nexus/commit/4801ae14178bc2ef463f9ae72f1b865e422de475))

### 🐛 Correções

- **git-core:** uma reconstrução por defeito do índice e sem apagar o índice novo por erro do velho ([`754a445`](https://github.com/imozart/git-nexus/commit/754a4453cc3a947833b13040df0a8729f3417c3d))
- **git-core:** índice quebrado ao abrir recomeça sozinho; testes sem corrida com a reconstrução ([`8fa6d6f`](https://github.com/imozart/git-nexus/commit/8fa6d6fb692c2f7d61f09a50921207c9f6b92383))
- **git-core:** atualização do índice não depende de outra busca, e o que está corrompido recomeça ([`83adda1`](https://github.com/imozart/git-nexus/commit/83adda127a06a176a447be709dc3669377c41d64))
- **git-core:** cleanFolder sem expressão regular nas barras das pontas (alerta do CodeQL) ([`c3ee454`](https://github.com/imozart/git-nexus/commit/c3ee454fa66d6458bcb5b856bae5bcb8531b6ada))
- **studio:** harness de interface marca o ponto de partida dos lotes de pesquisa ao carregar a página ([`352d00d`](https://github.com/imozart/git-nexus/commit/352d00d74f55c5c26e39474fd3341f6d827313f0))
- **studio:** chaves sw.ro.* contam como dinâmicas e o teste de edição não depende do foco direto no editor ([`fa9fac5`](https://github.com/imozart/git-nexus/commit/fa9fac57400dd0387982a5da65c58cc32addfa34))
- **studio:** apaga o perfil do navegador logo após cada teste de interface ([`0a1c5f0`](https://github.com/imozart/git-nexus/commit/0a1c5f0e134d8f7f5ce73eb93d17bc6acdf99103))
- **studio:** teste de desempenho da busca tolera a instrumentação da cobertura ([`e3ac070`](https://github.com/imozart/git-nexus/commit/e3ac070bd67d6d48b6bf6d675027ad75ade3047b))
- **studio:** testes de interface não deixam pastas gn-* nem navegadores para trás ([`0cf5a3c`](https://github.com/imozart/git-nexus/commit/0cf5a3c622be8085634ea58da2e7fa061fd25665))
- **studio:** o script injetado pelo harness de interface é JavaScript puro, sem anotações de tipo ([`d65430e`](https://github.com/imozart/git-nexus/commit/d65430e35c069a942f52b27807ac9cf209017325))
- **git-core:** leitor do git grep sai do pure.ts, que também é compilado sem os tipos do node ([`453de75`](https://github.com/imozart/git-nexus/commit/453de75e0c8bba23581b93d9dba4095e1978b409))

### 📚 Documentação

- **pesquisa:** aponta a captura da janela para um arquivo que existe ([`d178e64`](https://github.com/imozart/git-nexus/commit/d178e64da7fae9cb6aad165b979b7a392f94b3b9))
- **pesquisa:** capturas reais da substituição em vários arquivos ([`7fd33ea`](https://github.com/imozart/git-nexus/commit/7fd33ea357dc75dd84d413506386e88f69720975))
- **pesquisa:** capturas reais dos filtros, histórico e mensagens da janela de pesquisa ([`a8dd00a`](https://github.com/imozart/git-nexus/commit/a8dd00a964157a8eb0a85cb7940f524706712c2a))
- **studio:** mockups do layout sugerido para a pesquisa no repositório ([#233](https://github.com/imozart/git-nexus/pull/233)) ([`b3ba552`](https://github.com/imozart/git-nexus/commit/b3ba55207c9f3243466660a96fb2555d2918189e))
- **studio:** como a busca v2 funciona e como medi-la ([`54dc20a`](https://github.com/imozart/git-nexus/commit/54dc20a6c1f0260466f81ba5d74e4c0b8c974ba4))

### 🧪 Testes

- **git-core:** a medição de cancelar não exige cancelamento quando a varredura é rápida demais ([`32bcb36`](https://github.com/imozart/git-nexus/commit/32bcb369e59f6ad70a9c2851b2d934951d882309))
- **studio:** capturas da pesquisa sem o caminho do repositório ([`b2a2287`](https://github.com/imozart/git-nexus/commit/b2a2287373b68d44b00ec31ce03e82b1cc6bd0a1))
- **studio:** diagnóstico do search-window sem JSON.stringify dentro de template ([`fd57252`](https://github.com/imozart/git-nexus/commit/fd5725241cb53774241a29551799618744d3bd90))
- **studio:** search-window mostra a lista quando a linha do arquivo não aparece ([`a5b020c`](https://github.com/imozart/git-nexus/commit/a5b020c4b09ebd5548f86b1c972e926f585f670b))
- **git-core:** busca v2 com repositório real, oráculo, cancelamento e medição de 20 mil arquivos ([`ce883d2`](https://github.com/imozart/git-nexus/commit/ce883d25ff239b27b94af5e3ec79faff41975e90))

## [1.25.0] - 2026-11-23

### ✨ Novidades

- **studio:** resolver conflitos simples por regras e reconhecer resolucoes do rerere ([`387b616`](https://github.com/imozart/git-nexus/commit/387b6169a0bf91277c8bf8c3bf640323b7f1eb41))
- **studio:** resolvedor lado a lado, destaque por palavra, espaços e fim de linha ([`5cb0651`](https://github.com/imozart/git-nexus/commit/5cb065103d7735ec8767e00e0b1231b320c7c57e))
- **studio:** decisão para conflitos de apagado, renomeado, binário, modo e submódulo ([`0115e8c`](https://github.com/imozart/git-nexus/commit/0115e8ce556f84e8c307fb193abe136c15594740))
- **studio:** navegação, ações em massa, desfazer, rascunho e reabrir conflito no resolvedor ([`1b8d173`](https://github.com/imozart/git-nexus/commit/1b8d173749fc9b65d8cab57f16ae2cdbecade70b))

### 🐛 Correções

- **studio:** prévia de imagem do conflito sem relaxar a CSP e testes estáveis no Linux ([`7722fa2`](https://github.com/imozart/git-nexus/commit/7722fa2ab8039f0eaf5b7c80f967a828600fab8b))

### ⚡ Performance

- **studio:** resolvedor desenha só o que está perto da tela e dobra os trechos iguais em arquivos grandes ([`2020766`](https://github.com/imozart/git-nexus/commit/20207665d9c74259206f7ff00797b5baa85f25df))

### 📚 Documentação

- **studio:** seção Resolver conflitos no guia de uso e como medir o resolvedor ([`789afef`](https://github.com/imozart/git-nexus/commit/789afefbaab737f1b68d04c5c94d80c12ecc89ef))
- **studio:** capturas dos conflitos simples e do rerere ([`22e7a68`](https://github.com/imozart/git-nexus/commit/22e7a68873b37152a5bc1d8920520640ae4ab565))
- **studio:** capturas do resolvedor lado a lado, palavras, espaços e fim de linha ([`e5a2da0`](https://github.com/imozart/git-nexus/commit/e5a2da0a099b2757d8f9aba8558dee97fc08b930))

### 🧪 Testes

- **studio:** desempenho do motor e da tela, acessibilidade por teclado e eficácia sobre conflitos reais ([`cd60ede`](https://github.com/imozart/git-nexus/commit/cd60ede07e77cf5b179e3f535924f6f19a6ec2e5))
- **git-core:** lista de tm(pt, en) acompanha resolveInsideRepo, que foi para paths.ts ([`77f9304`](https://github.com/imozart/git-nexus/commit/77f9304d692ddd111fc189f8ce1f205b2f69ba01))
- **studio:** conflitos simples e rerere (unitarios, repositorio real e interface) ([`42e8000`](https://github.com/imozart/git-nexus/commit/42e8000edb62d737a81075a2c43f1459b3d398eb))
- **studio:** texto das marcas lido sem regex de tags (alerta do CodeQL) ([`e4f5976`](https://github.com/imozart/git-nexus/commit/e4f59767e3bacfad92e4a672fd6d50c310d6171a))
- **git-core:** bit de execução do teste de conflito também no disco (Linux) ([`9d483f8`](https://github.com/imozart/git-nexus/commit/9d483f863cc2779d1e58007b3fc9d9885bb18022))

### 🧹 Manutenção

- **deps-dev:** bump electron ([`2607674`](https://github.com/imozart/git-nexus/commit/2607674322e82a6aed1d8276fd2f4b5ea32a7357))

## [1.24.0] - 2026-11-19

### ✨ Novidades

- **studio:** resolvedor de conflitos com o resultado em foco e decisão linha a linha ([`40800b8`](https://github.com/imozart/git-nexus/commit/40800b828625200938844adc9917464cce373a47))

### 🧪 Testes

- **studio:** extrair o texto da linha realçada sem regex de tag (alerta do CodeQL) ([`e266317`](https://github.com/imozart/git-nexus/commit/e2663177873bca2e1c11d9402660bf68edbf6d97))

## [1.23.0] - 2026-11-19

### ✨ Novidades

- **git-core:** motor de fusão de três vias para o resolvedor de conflitos ([`3e7e5cf`](https://github.com/imozart/git-nexus/commit/3e7e5cf361cd113bf718cf38231528da0b1a6211))
- **ui:** migrar os title= das telas para o GnTooltip ([`6450558`](https://github.com/imozart/git-nexus/commit/6450558b74bafcefab324e749730e870b664f226))
- **ui-kit:** dica multilinha e GnSegmented com GnTooltip, z-index do confete por token ([`a52f833`](https://github.com/imozart/git-nexus/commit/a52f833a4fc4396a11572fab31b53409181e92b4))

### 🧪 Testes

- **ui:** regras de convenção de elevação, camadas, foco e dicas, e docs/INTERFACE.md ([`2f0088e`](https://github.com/imozart/git-nexus/commit/2f0088e2f7b1b8f9ed277894669361dc096f94c7))

## [1.22.0] - 2026-11-19

### ✨ Novidades

- **ci:** comentar nos PRs e issues a versão publicada, em beta e estável ([`385264b`](https://github.com/imozart/git-nexus/commit/385264b2d8e5e96194517230129ca06fd013c2f1))

### 🐛 Correções

- **ci:** escapar a barra invertida junto com o pipe nos títulos dos comentários de release ([`6910268`](https://github.com/imozart/git-nexus/commit/6910268a37841f1fb67220365386ca68237952e6))

## [1.21.0] - 2026-11-19

### ✨ Novidades

- **ui-kit:** componente GnTooltip (dica estilizada) nos botões de ícone e nas abas laterais ([`8e5d76a`](https://github.com/imozart/git-nexus/commit/8e5d76a61242b1fe12c5a5c1c6ea891524eb7113))
- **ui:** feedback visual da linha arrastada no rebase interativo ([`3b1c196`](https://github.com/imozart/git-nexus/commit/3b1c19673c34e926842c402439ff7bd29b5f48c4))
- **ui:** paleta de comandos usa os tokens de elevação, fundo de overlay, raio e camada ([`adbc00b`](https://github.com/imozart/git-nexus/commit/adbc00b2f973cd26d78fc3701e4d89fe169ea6f2))
- **ui:** menus e popovers usam os tokens de elevação, raio e camada, com entrada em fade ([`e8cf02b`](https://github.com/imozart/git-nexus/commit/e8cf02ba9d557e523929cf941329655ccbbd588e))
- **ui:** diálogos de confirmação, novidades, branch, credencial e clone usam o GnDialog ([`c808b95`](https://github.com/imozart/git-nexus/commit/c808b957eaab7363aa2c4218e7e83a6bc42a1639))
- **ui:** anel de foco nos campos de texto, com o token --gn-ring ([`83de408`](https://github.com/imozart/git-nexus/commit/83de408f90490a2ed48edced885678ec1b352b9f))

## [1.20.0] - 2026-11-19

### ✨ Novidades

- **ui:** barra de título integrada às abas da janela (Windows, Linux e macOS) ([`219f151`](https://github.com/imozart/git-nexus/commit/219f1515c9971146c81f60c11107bb7f7290461e))

### 🐛 Correções

- **ui:** mensagem de cores da barra de título por chave em vez de tm(pt, en) ([`881c179`](https://github.com/imozart/git-nexus/commit/881c17917406540d51da2b3507dd093b741db574))
- **ui-tests:** valores entram no código da página por lit() em vez de JSON.stringify ([`6ad475a`](https://github.com/imozart/git-nexus/commit/6ad475a52566f5af54bda85a5f22c768c5d4aabb))
- tirar comentários HTML do teste de convenções até não restar nenhum ([`9245ffa`](https://github.com/imozart/git-nexus/commit/9245ffacc915078f55135c9a8edd7d41276507a0))
- limite explícito do atraso do Git simulado no harness ([`acef52c`](https://github.com/imozart/git-nexus/commit/acef52c9454129a345eafec9ccf4f723da46dcae))
- **harness:** valida o intervalo do atraso do Git simulado (alerta de resource-exhaustion) ([`44879c9`](https://github.com/imozart/git-nexus/commit/44879c9d9d4b8a7b94ef87e70f8863e111114f87))

## [1.19.0] - 2026-11-19

### ✨ Novidades

- aviso de Git ausente com bloqueio e barra de progresso da instalação ([`d95c055`](https://github.com/imozart/git-nexus/commit/d95c055733f49b4c59231e03cc6e4a613f8f3a0e))
- detectar o Git e instalá-lo por sistema com o app bloqueado enquanto falta ([`f32a0b4`](https://github.com/imozart/git-nexus/commit/f32a0b450177a8e9a0c06acedd1b2c41f46da628))

### 🐛 Correções

- textos do instalador do Git por chave, makeHas por plataforma e limite do atraso no harness ([`f8213d8`](https://github.com/imozart/git-nexus/commit/f8213d8543e8ed85045240021bbfc186e83b9ba2))

### 🧪 Testes

- teste de interface e documentação do fluxo de Git ausente ([`02f9e58`](https://github.com/imozart/git-nexus/commit/02f9e582bdc6b3ee2c2e1313dd579cfa1ce5320f))

## [1.18.0] - 2026-11-18

### ✨ Novidades

- **ci:** teste do ciclo de atualização do ZIP portátil com o app empacotado no Windows ([`06f89f9`](https://github.com/imozart/git-nexus/commit/06f89f9fe6056caacc461ac4c8ed4fdf7351941f))
- **ci:** gerar e conferir o THIRD_PARTY_NOTICES das dependências distribuídas ([`44091d9`](https://github.com/imozart/git-nexus/commit/44091d92ef9be12d32ac45cf2c4eb77d9aa2174d))
- **ui:** movimento reduzido em toda a interface (sistema e opção do app) ([`893752e`](https://github.com/imozart/git-nexus/commit/893752e2d6115cd0085e24daa04f79b2c7fc065b))
- **i18n:** escolher o idioma na primeira abertura, com o do sistema já marcado ([`6d40ea4`](https://github.com/imozart/git-nexus/commit/6d40ea4cdfd462cee9863101707c216109e9910b))
- **core:** mensagens do núcleo por chave e idioma, com migração gradual de tm(pt, en) ([`6f9f30d`](https://github.com/imozart/git-nexus/commit/6f9f30d0783ed58416fae46fa249a5953ddad49d))
- **i18n:** catálogo único de idiomas (nome nativo e direção), sem bandeiras ([`348deb6`](https://github.com/imozart/git-nexus/commit/348deb6b11e11cd88a48e85ca7bd1e00badb4c61))

### 🤖 CI/CD

- abrir issues semanais dos alertas do code scanning ([`96353a3`](https://github.com/imozart/git-nexus/commit/96353a3554cf8ddd3b589ce595b496269d4a14f1))

## [1.17.0] - 2026-11-18

### ✨ Novidades

- **ui:** grupos do ComboBox recolhíveis, com seta que gira (Local aberto e Remoto recolhido no Nova branch) ([`a26c350`](https://github.com/imozart/git-nexus/commit/a26c350e4280d36d0e97b7c64335a65b4035ae1d))
- **ui:** ComboBox com grupos e busca na lista; Nova branch agrupa em Local e Remoto ([`342c6bb`](https://github.com/imozart/git-nexus/commit/342c6bba8a748ccfa56f77069ce468bf99270ea8))
- **ui:** versões do diálogo Novidades em cartões clicáveis e expansíveis ([`faf30bc`](https://github.com/imozart/git-nexus/commit/faf30bc98328b4822daafea4bcf040aadcf734ce))
- **ui:** configurações em abas por grupo, com idioma e tema em ComboBox ([`1000172`](https://github.com/imozart/git-nexus/commit/1000172ef76caab0d94f9f975225de4a6742cdb9))
- **ui:** regra de convenção para fontes e documentação de tipografia e configurações ([`a7f66f0`](https://github.com/imozart/git-nexus/commit/a7f66f0a64bc0cedc865ec214fef6ef1b32d37c5))
- **ui:** reunir idioma, atualização, busca automática e tema no diálogo de configurações ([`8e3ef1d`](https://github.com/imozart/git-nexus/commit/8e3ef1d4f3a0e5c691d9c54a3a106ff2ab9b9981))
- **ui:** diálogo de configurações com a seção Aparência (fontes e ligaduras) ([`be1a371`](https://github.com/imozart/git-nexus/commit/be1a3711cec23085906a95100859badf58105a74))
- **ui-kit:** componente GnDialog (overlay, foco preso, Esc e entrada animada) ([`758d472`](https://github.com/imozart/git-nexus/commit/758d472f9af2ff311e77b3fccdfa20da1e0d6d96))
- **ui-kit:** tokens de elevação, raio, fundo de overlay, camadas e foco ([`b5aa032`](https://github.com/imozart/git-nexus/commit/b5aa032d912f35ce162d500564ea5dff88db59a1))
- **ui:** revisar o layout com a fonte monoespaçada e detector de quebras na janela mínima ([`9a8eb0f`](https://github.com/imozart/git-nexus/commit/9a8eb0f53be66df5344d94f00b450734e6deb01a))
- **ui:** preferências de fonte (interface, código e ligaduras) guardadas e aplicadas ao abrir ([`8892745`](https://github.com/imozart/git-nexus/commit/8892745aa52f2d516c99894f68b0dad58288ceb5))
- **ui:** aplicar a JetBrains Mono ao app inteiro, com ligaduras desligadas por padrão ([`8e8e8c0`](https://github.com/imozart/git-nexus/commit/8e8e8c0eb7fd2f504f94fc4a03daadf65b6bb9fd))
- **ui:** embutir a JetBrains Mono v2.304 no app (arquivos, @font-face, licença OFL e pacote) ([`7c7eaf2`](https://github.com/imozart/git-nexus/commit/7c7eaf2aab2d9a9f30b0024b31677c38cb83519d))

### 🐛 Correções

- **ui:** corrige o fechamento do bloco de tipografia na junção dos testes de convenção ([`8e21dbd`](https://github.com/imozart/git-nexus/commit/8e21dbd934c8807a27ca94f4a1f0b64d74f05066))
- **ui:** Nova branch e Ir para tag ou commit usam o ComboBox do app em vez de select e datalist nativos ([`f13f544`](https://github.com/imozart/git-nexus/commit/f13f544f3cbb9400326acf0a2bba1fa3d449bd12))
- **ui:** campo .gitignore do Novo repositório usa o ComboBox do app ([`951f02f`](https://github.com/imozart/git-nexus/commit/951f02f03a171ee6f51bc93849f8bd8a9de78b3c))
- **ui-kit:** Esc do GnDialog fecha antes a lista aberta de dentro (combobox) e só depois o diálogo ([`e660fc0`](https://github.com/imozart/git-nexus/commit/e660fc04455df4f6c2ff7d4770a07249d5f2df8c))
- **ui:** engrenagem das configurações com a mesma altura, borda e respiro do botão Comandos ([`5031842`](https://github.com/imozart/git-nexus/commit/50318428666aad7969528965085da7d8660a9174))

### 📚 Documentação

- regrava as imagens e GIFs de docs/media com a interface nova e registra o método ([`9676296`](https://github.com/imozart/git-nexus/commit/96762967c91440137b49723308e297bf9cedf10f))
- configurações em abas, com idioma e tema em lista ([`650af91`](https://github.com/imozart/git-nexus/commit/650af9169091c1b033604a6ea4ac854cb06c66bb))

### 🧹 Manutenção

- **ci:** registra o picomatch (GHSA-fc5q-39xc-vjpf) como risco aceito em auditConfig.ignoreGhsas ([`dadc7a1`](https://github.com/imozart/git-nexus/commit/dadc7a1f241c8d7542b9f544d8439f8e9f560a32))
- **ci:** aceitar com prazo o aviso do picomatch (sem correção, só dev) na auditoria ([`f6d3637`](https://github.com/imozart/git-nexus/commit/f6d3637ec66d799c3b326c8bc5869e31e7d699c0))

### 🔹 Outras alterações

- Revert "Merge branch 'chore/audit-picomatch' into release/homologacao-v1.17" ([`1753724`](https://github.com/imozart/git-nexus/commit/1753724036f10f64c0a213d39ad812d2dc446f34))

## [1.16.0] - 2026-11-18

### ✨ Novidades

- **commit:** assinar commits (GPG, SSH ou X.509) pelo formulário, respeitando commit.gpgsign ([`a19709b`](https://github.com/imozart/git-nexus/commit/a19709bbab38ede085559e54cd2696ff8f660d58))
- **lfs:** seção Git LFS em Ferramentas com estado dos arquivos e download ([`09d4a29`](https://github.com/imozart/git-nexus/commit/09d4a29bdbb77714aae32c8546f108644ac5f781))
- **submodules:** seção Submódulos em Ferramentas com estado, inicializar e atualizar ([`d126e36`](https://github.com/imozart/git-nexus/commit/d126e36cd0038010e8361220def750d7cd1d8283))
- **auth:** diálogo de usuário e senha e mensagens claras quando o remoto pede credenciais ([`22c2959`](https://github.com/imozart/git-nexus/commit/22c295916c79d7e6f5c2b5174b75cce8791502e8))
- **app:** notificações do sistema quando a busca traz commits novos e a atualização está pronta ([`2707027`](https://github.com/imozart/git-nexus/commit/27070274a1f375e633e1c83aeaa953ad2ed7b82e))
- **search:** busca no conteúdo dos arquivos (git grep) com resultados por arquivo e linha ([`43427c1`](https://github.com/imozart/git-nexus/commit/43427c16a78a4b9cae9d0a7347c5d1cbaee5758e))
- **repos:** clonar um repositório e criar um novo (git clone e git init) pela tela inicial ([`5d9823d`](https://github.com/imozart/git-nexus/commit/5d9823d3c20c8916fe8fb27ca975f5ce44e2d630))
- **ui:** tema claro e opção Escuro / Claro / Sistema, lembrada entre as aberturas ([`d9c90ac`](https://github.com/imozart/git-nexus/commit/d9c90ac0e62ebb133dca955c7103834a442c582e))

### 🐛 Correções

- **submodules:** teste configura a identidade do git dentro do submódulo (CI não tem global) ([`65ff688`](https://github.com/imozart/git-nexus/commit/65ff68817bd33b12022597cce263f5cf79534f79))
- **commit:** teste de interface monta valores por base64 e propaga correções ([`67233ae`](https://github.com/imozart/git-nexus/commit/67233ae20e52e9e7fb17f309318e91e954174174))
- **lfs:** teste de interface monta valores na página por base64 e propaga correções ([`95b990d`](https://github.com/imozart/git-nexus/commit/95b990d725d5ec021f6ec99446e1f684c974dc58))
- **submodules:** ler o status campo a campo e propagar correções da pilha ([`ff8dc1a`](https://github.com/imozart/git-nexus/commit/ff8dc1ae4da43cf49a3a2f21ce51cd47a864db11))
- **notifications:** teste de interface monta valores na página por base64 (alerta do CodeQL) ([`c0d7701`](https://github.com/imozart/git-nexus/commit/c0d7701ecb7baf03c43b9b9940388f0304303998))
- **search:** teste de interface monta valores na página por base64 (alerta do CodeQL) ([`ced2702`](https://github.com/imozart/git-nexus/commit/ced270209831fe275bdebb702f23725606b6afb3))
- **clone:** reconhecer repositório inexistente no Linux e evitar regex quadrática ([`136d7f5`](https://github.com/imozart/git-nexus/commit/136d7f5d76858250417901142686284fe2b4b946))

## [1.15.0] - 2026-11-17

### ✨ Novidades

- **app:** abrir o repositório no terminal e no editor ([`536aab8`](https://github.com/imozart/git-nexus/commit/536aab8f6ef4a00447402958cca47a7d8bb251fb))
- **app:** zoom da interface por Ctrl+= / Ctrl+- / Ctrl+0 e pela paleta ([`02516e1`](https://github.com/imozart/git-nexus/commit/02516e1478f2e9612dcb113c0a30be05f4d7ef77))
- **app:** lembrar tamanho, posição e estado maximizado da janela ([`ab60c75`](https://github.com/imozart/git-nexus/commit/ab60c75bf7ab149cbdf76f48208e755a2e709b23))
- **sync:** envio forçado seguro (force-with-lease) depois de rebase ou amend ([`9da9656`](https://github.com/imozart/git-nexus/commit/9da9656b88fe3dc63b5ac76b9ad80685d5379b37))
- **tags:** painel de tags para listar, criar, enviar, apagar e ir para a tag ([`467f788`](https://github.com/imozart/git-nexus/commit/467f7884d86393be5564a1269d6ac2ec4582515a))
- **merge:** faixa de merge em andamento com abortar e continuar ([`6c23238`](https://github.com/imozart/git-nexus/commit/6c23238ad5fe2bbaddd65d2c7b298814dbe5c958))
- **graph:** cherry-pick e revert de commit, com continuar e abortar ([`e0b8c18`](https://github.com/imozart/git-nexus/commit/e0b8c188defdf83ea1261b50ce5d7aa0a152654d))
- **commit:** emendar o último commit pelo formulário de commit ([`6df36eb`](https://github.com/imozart/git-nexus/commit/6df36eb01cb6538b63e9b2bdd88cccd2028f3217))

### 🐛 Correções

- **app:** montar os caminhos do VS Code no Windows com win32.join ([`808c35d`](https://github.com/imozart/git-nexus/commit/808c35d3a52ad9199d6b382b281846c2b1702b3f))

## [1.14.0] - 2026-11-17

### ✨ Novidades

- **update:** confete ao abrir o app pela primeira vez após uma atualização ([`e503ce1`](https://github.com/imozart/git-nexus/commit/e503ce1e802bfbba3c71babfa19c45f70344864b))
- **app:** log geral de erros do app em gitnexus-app.log e aviso discreto ([`d1b1276`](https://github.com/imozart/git-nexus/commit/d1b12769ac1dfba1899112bd90bb94f818d0b29f))

### 🐛 Correções

- **git:** ignorar EPIPE ao enviar entrada ao git e trocar a regex do index.lock ([`e78021d`](https://github.com/imozart/git-nexus/commit/e78021dd0a5cdb465fb3876766a4843ab1ab3ade))
- **sync:** atualizar em lote usa o mesmo caminho do painel (stash e mensagens) ([`2ab1f53`](https://github.com/imozart/git-nexus/commit/2ab1f537b00b4ebe99943e6e26f2c38bfbd12a4d))
- **commit:** cada causa de falha do commit mostra a própria mensagem ([`8529339`](https://github.com/imozart/git-nexus/commit/8529339fe95fed21294f12f263dfa773f8aad7c2))
- **git:** consultas rodam com GIT_OPTIONAL_LOCKS=0 e não disputam o index.lock ([`a0bdc33`](https://github.com/imozart/git-nexus/commit/a0bdc33bbafd6abf204fb1f113ae16dcae07fa16))

### 🧪 Testes

- **sync:** dar mais tempo aos cenários de atualizar em lote na suíte inteira ([`961ddee`](https://github.com/imozart/git-nexus/commit/961ddee2d911ad39fb4bac51573983fcd84b5b1b))

## [1.13.2] - 2026-11-17

### 🐛 Correções

- **diff:** descartar e incluir linhas preservam o fim de linha de cada linha ([`1b057d8`](https://github.com/imozart/git-nexus/commit/1b057d8a3472e78690c83a1d761649f6400cf962))

## [1.13.1] - 2026-11-17

### 🐛 Correções

- **update:** apagar pasta de preparo com app.asar não falha mais com EBUSY ([`73da0da`](https://github.com/imozart/git-nexus/commit/73da0da8cb46d1e89991f00e05152917f7fd87d9))

## [1.13.0] - 2026-11-16

### ✨ Novidades

- **diff:** codificação do arquivo no rodapé, lista completa e gravação sem corromper bytes ([`3842656`](https://github.com/imozart/git-nexus/commit/3842656e78a1d75cf561cd367d225be547067c68))

## [1.12.0] - 2026-11-16

### ✨ Novidades

- **update:** log da atualização em arquivo para todas as instalações ([`65094bf`](https://github.com/imozart/git-nexus/commit/65094bfd13af929fbcf919c94f4a7397a25a8fa2))
- **build:** incluir portable no nome do ZIP portátil do Windows ([`62b57f6`](https://github.com/imozart/git-nexus/commit/62b57f6c75dda2d2f3b90df8e4961a4ccd6c1eca))

### 📚 Documentação

- **ci:** documentar o limite de 100 caracteres do título do PR ([`1cfe1b3`](https://github.com/imozart/git-nexus/commit/1cfe1b333b1bd9091213f3e34890940fd1cffc2b))

## [1.11.0] - 2026-11-16

### ✨ Novidades

- **branches:** indicador de sincronização único em todas as telas e filtro de branches desatualizadas ([`f7da463`](https://github.com/imozart/git-nexus/commit/f7da463babbf780bf11958de14e2abd3f3a3309c))
- **branches:** botão de sincronização com progresso, painel de commits, push e atualizar com alterações locais ([`f56f3ac`](https://github.com/imozart/git-nexus/commit/f56f3ac8a025261885681302bc7f8e12b34f889a))
- **branches:** comparar a branch atual com a branch base (origin/main) ([`5d88bd5`](https://github.com/imozart/git-nexus/commit/5d88bd50a6861bfa3ff43af8b34702e0c43f3028))
- **branches:** busca automática em segundo plano para manter o adiante/atrás fiel ao remoto ([`b8ffa60`](https://github.com/imozart/git-nexus/commit/b8ffa6010c2aaefd8762e4702bba6ff4faa8d3b4))
- **branches:** indicador de sincronização (adiante/atrás) no botão do seletor de branch ([`2ad95e6`](https://github.com/imozart/git-nexus/commit/2ad95e678bd4d35c72532f8f907510b97759c1e6))

## [1.10.0] - 2026-11-16

### ✨ Novidades

- **branches:** seletor de branch no cabeçalho do repositório ([`9e2a109`](https://github.com/imozart/git-nexus/commit/9e2a1093094a7a624edda5e24697c974612469ee))
- **branches:** listar, trocar, criar da versão mais recente, excluir, merge, rebase e pull ([`37790aa`](https://github.com/imozart/git-nexus/commit/37790aaf3abe2eec8cc2660f6793f814dc26e4ae))

### 🐛 Correções

- **branches:** leitura do reflog em tempo linear e teste sem JSON.stringify em código ([`d46ac61`](https://github.com/imozart/git-nexus/commit/d46ac61011f93f10a82a9dc04112943f4da1cda9))

### 🧪 Testes

- **ui:** registrar os botões de lista e menu do BranchPicker na lista de exceções ([`d42477b`](https://github.com/imozart/git-nexus/commit/d42477b52c06d574a411e4804fded185bc257552))

## [1.9.1] - 2026-11-16

### 🐛 Correções

- **seguranca:** limita o esquema da URL em redactSecrets e tira JSON.stringify do código dos testes de UI ([`124b16e`](https://github.com/imozart/git-nexus/commit/124b16e894680a690cb012c5a109afe1fc9e4045))

## [1.9.0] - 2026-11-16

### ✨ Novidades

- **ui:** botões por contexto, navegação do diff agrupada, seletores e ícones padronizados ([`203976e`](https://github.com/imozart/git-nexus/commit/203976ee739304dc4e082da416cbe5b92287806d))
- **ui-kit:** GnIcon, GnIconButton, GnButtonGroup e GnSegmented; botão leve colorido e azul sólido acessível ([`a66034c`](https://github.com/imozart/git-nexus/commit/a66034c5de7c4433804fc7662657d8610712bf6e))

### ♻️ Refatorações

- **update:** faixa de atualização usa GnButton, no padrão de cores dos botões ([`9fd2a13`](https://github.com/imozart/git-nexus/commit/9fd2a13deaf79fa8d6eaf4c30c1a8e1192d160bd))

### 📚 Documentação

- **ui:** guia dos componentes Gn*, regras de cor e ícones, e teste que impede regressão ([`7347b8e`](https://github.com/imozart/git-nexus/commit/7347b8ecca5ef17c1a431b0e694a56705bd9c8a0))

### 🧪 Testes

- **ui:** CoreInterface tem 9 botões crus na main (a faixa ganhou Baixar manualmente no estado pronto) ([`a3f4af5`](https://github.com/imozart/git-nexus/commit/a3f4af577fc9c95568bcdab1ab62fe1c7b1b057e))
- **ui:** azul sólido do botão passa a ser o --gn-accent-solid no teste de tons ([`a6bd88e`](https://github.com/imozart/git-nexus/commit/a6bd88ea4c4390d60c9c456d5a90d39c00374a10))

## [1.8.2] - 2026-11-16

### 🐛 Correções

- **update:** atualização do ZIP portátil não depende mais do PowerShell e não fecha o app às cegas ([`6ca7038`](https://github.com/imozart/git-nexus/commit/6ca70388d4bda5f7ff2c889bff38a317dd0ffc48))

## [1.8.1] - 2026-11-16

### 🐛 Correções

- **release:** empacotar o CHANGELOG já com a entrada da versão da própria release ([`7ca263d`](https://github.com/imozart/git-nexus/commit/7ca263db79a4c87396f54341cf4b9d603ff611a2))
- **changelog:** mostrar a versão em uso na lista de novidades ([`a8e6155`](https://github.com/imozart/git-nexus/commit/a8e6155fc2dcda70a982ed7dd5a0107e6b0928f4))

## [1.8.0] - 2026-11-16

### ✨ Novidades

- **changelog:** visualizar o CHANGELOG.md dentro do app, com botão "Ver no GitHub" ([`f54bca0`](https://github.com/imozart/git-nexus/commit/f54bca0a226382faa19338e0cee7eb30b78e4643))

## [1.7.0] - 2026-11-16

### ✨ Novidades

- **update:** atualização dentro do app também no ZIP portátil do Windows ([`e81caad`](https://github.com/imozart/git-nexus/commit/e81caadca949de533e7b796dd73d5e4441525797))

### 📚 Documentação

- configuração do repositório público e textos desatualizados ([`feb0d9b`](https://github.com/imozart/git-nexus/commit/feb0d9b5fcd67448a4693b323e0e7a0226073ce1))
- política de assinatura bilíngue para o SignPath Foundation ([`bdeb881`](https://github.com/imozart/git-nexus/commit/bdeb881a6efa53551bfb4b5ae69f0980051f0e67))

### 🤖 CI/CD

- **dependabot:** merge automático de atualizações patch e minor ([`3eef7e3`](https://github.com/imozart/git-nexus/commit/3eef7e33dc39d109e691b9480de5c1b242eca7f6))

### 🧹 Manutenção

- **deps-dev:** bump @types/node from 24.19.2 to 26.6.6 ([`6462959`](https://github.com/imozart/git-nexus/commit/64629594d98a00b068b773f989af4f46c3fa3bd8))
- **deps-dev:** corrige o alerta do minimatch (override para >= 11.0.1) ([`a2e859b`](https://github.com/imozart/git-nexus/commit/a2e859b0b043aadaef5abf788cfd3e70bbf033cd))

## [1.6.0] - 2026-11-15

### ✨ Novidades

- **ui:** botões com cor semântica (prop tone no GnButton) ([`a869e1b`](https://github.com/imozart/git-nexus/commit/a869e1b59c9162e34a6b85c929b3662a8e1b1aba))

### 📚 Documentação

- badges no README (saúde da main, versão, downloads, licença, plataformas) ([`a80cda2`](https://github.com/imozart/git-nexus/commit/a80cda232db3def0185af40d3a2f537200e68f54))

### 🧪 Testes

- usa um domínio de exemplo no teste de reconhecimento do GitLab ([`ff842ef`](https://github.com/imozart/git-nexus/commit/ff842efb10f6b53e6f493f6db868378972c0de5b))

### 🤖 CI/CD

- **deps:** bump signpath/github-action-submit-signing-request ([`128c5bf`](https://github.com/imozart/git-nexus/commit/128c5bfe616f88c5624eb348b3586d1fb7b74452))

## [1.5.2] - 2026-11-15

### ♻️ Refatorações

- **ui:** seletor de idioma usa o ComboBox padrão ([`9defb29`](https://github.com/imozart/git-nexus/commit/9defb29f3f6b1d52fca712759691a97c1631eea5))

### 📚 Documentação

- CONTRIBUTING, SECURITY, CODE_OF_CONDUCT e modelo de PR ([`36afcfe`](https://github.com/imozart/git-nexus/commit/36afcfe50e91ef819bd3f732385fbfb71939226b))
- README curto e guias de uso, desenvolvimento e CI ([`ba1d03f`](https://github.com/imozart/git-nexus/commit/ba1d03f91ae41c9b7b7a80fa6a0133099d257e82))

### 🧪 Testes

- **e2e:** testes na janela real do Electron com o app empacotado ([`3f2d1f8`](https://github.com/imozart/git-nexus/commit/3f2d1f86c08895696b0b0d5570209800bbf37281))

### 🤖 CI/CD

- **release:** label sem-release para pular a release de um PR ([`4bea4eb`](https://github.com/imozart/git-nexus/commit/4bea4eb859318cbb389ae88bd13ee11b36048363))
- **labels:** label desatualizada para PRs atrás da main ([`5b90253`](https://github.com/imozart/git-nexus/commit/5b902538e1c806463b3844c2989d169e0dd336b9))
- **deps:** Dependabot semanal com grupos e espera de 7 dias ([`4fa102b`](https://github.com/imozart/git-nexus/commit/4fa102b1f30fadfca6d1817ad7d0896a1bb781d1))
- **release:** beta agendado toda segunda, só quando há novidade ([`6d1f9c2`](https://github.com/imozart/git-nexus/commit/6d1f9c2c65159e9632cc7e31bd5157c0de54d58c))
- **release:** publicar release só quando há mudança no app ([`fc46b51`](https://github.com/imozart/git-nexus/commit/fc46b5171b16aec5f56051442798000aff3a91d8))

## [1.5.1] - 2026-11-15

### 🤖 CI/CD

- **release:** changelog lista todos os commits da versão ([`212a6cb`](https://github.com/imozart/git-nexus/commit/212a6cbe4c5644bcf55ea117231bd341a159b435))

## [1.5.0] - 2026-11-15

### ✨ Novidades

- **ui:** todos os comboboxes seguem o padrão do seletor de idioma ([`a2e6872`](https://github.com/imozart/git-nexus/commit/a2e6872e2ef43af6e3ad89cb47d262a3d72709ab))

### 🐛 Correções

- **tools:** aba Arquivo travava em repositórios grandes (combobox com busca) ([`e61c6bf`](https://github.com/imozart/git-nexus/commit/e61c6bf57ff818821f761fc266cc6729a9432a29))

### 🤖 CI/CD

- **release:** CHANGELOG.md gerado a cada release estável, em workflow próprio ([`07f9a97`](https://github.com/imozart/git-nexus/commit/07f9a97f0949001c6e60cd687b571a8514912ae1))
- **labels:** ordem de merge e label bloqueado para PRs empilhados ([`b7079a7`](https://github.com/imozart/git-nexus/commit/b7079a76ba9b4c7b7ad3e91ee1ac25df347fcdec))
- **labels:** label de conflito nos PRs abertos ([`680fb96`](https://github.com/imozart/git-nexus/commit/680fb9604bf992904a6bb3d8c9b44483b9595db5))
- **labels:** label de tamanho do PR (XS a XL) pelas linhas alteradas ([`c252d3e`](https://github.com/imozart/git-nexus/commit/c252d3e4b7a425324c38f31598aadc64f3c969b7))
- **branch:** verificar o nome da branch (tipo/descrição) em todo PR ([`f52a941`](https://github.com/imozart/git-nexus/commit/f52a94180474cf2e00f5efe01b3f0e4968a8c409))
- **release:** categorias das notas de release geradas pelo GitHub, por label ([`266c63f`](https://github.com/imozart/git-nexus/commit/266c63f10198c20ad7471bf379bfada58394fb3f))
- **labels:** label de tipo pelo título do PR, com a branch como alternativa ([`b5a9dcc`](https://github.com/imozart/git-nexus/commit/b5a9dccbad5eaa9251135ddf411fcfbc8b7494a4))
- **labels:** catálogo de labels versionado e sincronização automática ([`7cea57b`](https://github.com/imozart/git-nexus/commit/7cea57b9dcaf2a87fb052091e1e1331fe97a99bd))
- composite action para preparar o repositório nos workflows ([`68fca8a`](https://github.com/imozart/git-nexus/commit/68fca8ad4f3c801e4dc50f5e615830eee74ff07b))
- rótulos automáticos por pasta e fechamento de itens parados ([`d161e89`](https://github.com/imozart/git-nexus/commit/d161e8999dcdf0b16c55c8ad75593b6b563125b6))
- verificação semanal da main com issue em caso de falha ([`8c4cf2b`](https://github.com/imozart/git-nexus/commit/8c4cf2baf54ef2b779ab2402d908a69996a4a666))
- abrir uma issue quando a release falha ([`27ba0c8`](https://github.com/imozart/git-nexus/commit/27ba0c8c6ffc218e11ed87aef4812661b20f060b))
- versão do Node em um arquivo só (.node-version) ([`3898858`](https://github.com/imozart/git-nexus/commit/3898858d1bd0e42848da40f16fbc38d3d3d3e0a0))
- varredura de segredos no histórico (gitleaks) ([`359484b`](https://github.com/imozart/git-nexus/commit/359484b64663f3f5d44d29545d33bcbd43be84ab))
- SBOM e proveniência assinada nas releases ([`ae5987a`](https://github.com/imozart/git-nexus/commit/ae5987a6a5f49fe4d65a004d75d4f3635fdc3738))
- testes de interface automatizados no repositório ([`7b07e90`](https://github.com/imozart/git-nexus/commit/7b07e9028c2faeef6ae855de5515cb4455702cc8))
- teste de fumaça do app empacotado ([`d09be7a`](https://github.com/imozart/git-nexus/commit/d09be7aec7585e0b7548d6c5a4cc6f98b35b6546))
- cache do Electron nos builds da release ([`ad07c32`](https://github.com/imozart/git-nexus/commit/ad07c32ddeeb4fbcad95bc83c89eacbf2924bf83))
- revisão e auditoria de dependências no PR ([`2599805`](https://github.com/imozart/git-nexus/commit/25998055c593ceafd92106c432f39383f3cb7430))
- cobertura de testes com piso mínimo ([`afcb0eb`](https://github.com/imozart/git-nexus/commit/afcb0eb8ee083973fe82ed3ed6fb62d2cd5ac713))
- título do PR, lint dos workflows e ensaio do empacotamento ([`f5e011c`](https://github.com/imozart/git-nexus/commit/f5e011c8938876e0c30db37e84c27cbc0553723d))

### 🧹 Manutenção

- **repo:** templates de issue em formulário, no padrão do Beekeeper e adaptados ao GitNexus ([`cb83e21`](https://github.com/imozart/git-nexus/commit/cb83e2167c5fae739ab63db2766b324965e000d1))
- **repo:** CODEOWNERS por área do repositório ([`10d9308`](https://github.com/imozart/git-nexus/commit/10d9308c99ae5f5de51c6033b6ce0480f162531a))

## [1.4.0] - 2026-11-15

### ✨ Novidades

- **ui:** painéis laterais recolhíveis com faixas nomeadas ([`12e464a`](https://github.com/imozart/git-nexus/commit/12e464a8afac2b32f72270db3926fac127491647))
- **log:** aba de log com os comandos git executados, por repositório ([`0436ea9`](https://github.com/imozart/git-nexus/commit/0436ea9f008ad857350c220841289947cc9c44e9))
- **i18n:** seletor de idioma com bandeira e lista arredondada ([`6a50009`](https://github.com/imozart/git-nexus/commit/6a50009b0949ba83d4ce4a9d4457ab7c31c5af41))

### 🤖 CI/CD

- versão no código e canal beta ([`fe0a082`](https://github.com/imozart/git-nexus/commit/fe0a082fbd554722c4846e324411b84cb204931c))

## [1.3.0] - 2026-11-14

### ✨ Novidades

- **packaging:** manifesto do Flatpak/Flathub gerado a cada release ([`cc738cf`](https://github.com/imozart/git-nexus/commit/cc738cfd2c8fd5e47c054facd1bd07256a8be9b3))
- **i18n:** traduzir todas as telas e as mensagens do núcleo ([`cfa607e`](https://github.com/imozart/git-nexus/commit/cfa607eb9bde420eee22485bb18ac64f15adc0d2))
- **update:** instalar a atualização dentro do app, com SHA-256 conferido ([`c7fb367`](https://github.com/imozart/git-nexus/commit/c7fb367ad0b2b319830f8060447c8667496e31bd))

### 📚 Documentação

- vitrine com GIFs no README e página do projeto ([`2634faa`](https://github.com/imozart/git-nexus/commit/2634faabff080e3c5218b0cb49611e291b8b0f5a))

## [1.2.0] - 2026-11-14

### ✨ Novidades

- **i18n:** multi-idioma (pt-BR e inglês) com troca na hora ([`38c2cbc`](https://github.com/imozart/git-nexus/commit/38c2cbcc522b71b00586efae258aaeaf2cdc6c27))
- **hosting:** GitHub e GitLab (inclusive on-premise): PRs/MRs, CI e criar PR ([`278796d`](https://github.com/imozart/git-nexus/commit/278796d81a5bf0dbbafd612954fc3db320bea3b8))
- **packaging:** manifestos de winget, Scoop e Homebrew a cada release ([`7dc487f`](https://github.com/imozart/git-nexus/commit/7dc487f7dd33ed230f8cb114174e35dcb89b4451))
- **update:** avisar quando houver uma versão nova ([`7e4fd35`](https://github.com/imozart/git-nexus/commit/7e4fd351e029092fdce1824effce113bcf15dec9))
- **release:** versão e changelog dentro do app, com o núcleo do pipeline ([`2a03496`](https://github.com/imozart/git-nexus/commit/2a03496a30e11879e2b3405da9e32ea2fbdfae70))
- **rebase:** rebase interativo visual ([`67474f3`](https://github.com/imozart/git-nexus/commit/67474f33246bf0bdc428d3b020039d8b5277ee54))
- **palette:** paleta de comandos (Ctrl+K) e atalhos de teclado ([`fe95d57`](https://github.com/imozart/git-nexus/commit/fe95d57b78f7580d6721d509c36db37c6f09f9dc))
- **dashboard:** painel de repositórios com ahead/behind, fetch e pull em lote ([`a9e23c2`](https://github.com/imozart/git-nexus/commit/a9e23c20bf88d460fad1ab463cac57fbb1fce41f))
- **history:** busca no histórico, histórico de arquivo e blame ([`02cb911`](https://github.com/imozart/git-nexus/commit/02cb911bb0fb41ef7229de0c147341825e6f674f))
- **stash:** stash com nome e restauração parcial ([`5aa9c72`](https://github.com/imozart/git-nexus/commit/5aa9c72b1d1b8835f4d0b652aeef3a58d397639c))
- **staging:** stage e unstage por linha e por bloco ([`6ea837b`](https://github.com/imozart/git-nexus/commit/6ea837bc5b43e601ae32a5c08efacdd22983ffd2))
- **ops:** histórico de operações com desfazer (reflog) e aba Ferramentas ([`30bff95`](https://github.com/imozart/git-nexus/commit/30bff9522a02efa03053d42779a82f76f8ee9a03))
- **policy:** política do time versionada, ticket pela branch e scanner de segredos ([`79664d8`](https://github.com/imozart/git-nexus/commit/79664d866b9f8963567e14746a7c1750656c38dc))

### 🐛 Correções

- **ops:** encurtar hash no resumo do reset ([`b22ae15`](https://github.com/imozart/git-nexus/commit/b22ae15ae2aaed47f482b672a990176c7db6f3c1))

### ⚡ Performance

- repositórios grandes (stage em lotes, lista com janela, filtro e conflitos pelo índice) ([`769b450`](https://github.com/imozart/git-nexus/commit/769b45022986286de9f0c759ab635be5b0916d9f))

### 🤖 CI/CD

- **release:** assinar o Windows pelo SignPath quando configurado ([`4fa15fc`](https://github.com/imozart/git-nexus/commit/4fa15fcb333e096daa1206c582a552d1aa036054))

### 🧹 Manutenção

- adotar a licença GPL-3.0 ([`a45cb06`](https://github.com/imozart/git-nexus/commit/a45cb06fc7b8737f9576a208b8baaefb1f642890))

## [1.1.0] - 2026-11-13

### ✨ Novidades

- **app:** adicionar ícone do aplicativo e desktopName no Linux ([`766a4b4`](https://github.com/imozart/git-nexus/commit/766a4b44909ba03f6d01851bbad44e97e9cb4b85))

## [1.0.0] - 2026-11-13

### ✨ Novidades

- **ci:** notificar falha da release por e-mail e cancelar a matriz inteira ([`072f28a`](https://github.com/imozart/git-nexus/commit/072f28a1886911430a0daff0f2463dd311636157))
- navegação entre arquivos no diff, build só 64 bits e limpeza ([`0fd6fb5`](https://github.com/imozart/git-nexus/commit/0fd6fb50e58ca6a2d88fcdb344f67d4117b48cca))
- implementa o MVP do GitNexus com releases automáticas ([`00b59ab`](https://github.com/imozart/git-nexus/commit/00b59ab4e09a5c5565fe35aa1b40894199a71a24))

### 🐛 Correções

- **build:** informar homepage no package.json para gerar deb e rpm ([`09d49ab`](https://github.com/imozart/git-nexus/commit/09d49ab1848ebf1e3a934594a2353e986d1b3d73))
- **build:** definir executableName do Linux e não cancelar a matriz ao falhar ([`ea2412d`](https://github.com/imozart/git-nexus/commit/ea2412d1b93e58a9f8bffb23bc1c17c4f9eb7cf0))
- **ci:** usar bash no job de build para expandir VERSION no Windows ([`19a6649`](https://github.com/imozart/git-nexus/commit/19a66491184807ec986fefc595263fc94539d75a))

### 🔹 Outras alterações

- Initial commit ([`3836781`](https://github.com/imozart/git-nexus/commit/3836781649b234584ffc6d07731856ed0a7d186a))

[1.34.0]: https://github.com/imozart/git-nexus/compare/v1.33.0...v1.34.0
[1.33.0]: https://github.com/imozart/git-nexus/compare/v1.32.0...v1.33.0
[1.32.0]: https://github.com/imozart/git-nexus/compare/v1.31.0...v1.32.0
[1.31.0]: https://github.com/imozart/git-nexus/compare/v1.30.0...v1.31.0
[1.30.0]: https://github.com/imozart/git-nexus/compare/v1.29.1...v1.30.0
[1.29.1]: https://github.com/imozart/git-nexus/compare/v1.29.0...v1.29.1
[1.29.0]: https://github.com/imozart/git-nexus/compare/v1.28.0...v1.29.0
[1.28.0]: https://github.com/imozart/git-nexus/compare/v1.27.0...v1.28.0
[1.27.0]: https://github.com/imozart/git-nexus/compare/v1.26.0...v1.27.0
[1.26.0]: https://github.com/imozart/git-nexus/compare/v1.25.0...v1.26.0
[1.25.0]: https://github.com/imozart/git-nexus/compare/v1.24.0...v1.25.0
[1.24.0]: https://github.com/imozart/git-nexus/compare/v1.23.0...v1.24.0
[1.23.0]: https://github.com/imozart/git-nexus/compare/v1.22.0...v1.23.0
[1.22.0]: https://github.com/imozart/git-nexus/compare/v1.21.0...v1.22.0
[1.21.0]: https://github.com/imozart/git-nexus/compare/v1.20.0...v1.21.0
[1.20.0]: https://github.com/imozart/git-nexus/compare/v1.19.0...v1.20.0
[1.19.0]: https://github.com/imozart/git-nexus/compare/v1.18.0...v1.19.0
[1.18.0]: https://github.com/imozart/git-nexus/compare/v1.17.0...v1.18.0
[1.17.0]: https://github.com/imozart/git-nexus/compare/v1.16.0...v1.17.0
[1.16.0]: https://github.com/imozart/git-nexus/compare/v1.15.0...v1.16.0
[1.15.0]: https://github.com/imozart/git-nexus/compare/v1.14.0...v1.15.0
[1.14.0]: https://github.com/imozart/git-nexus/compare/v1.13.2...v1.14.0
[1.13.2]: https://github.com/imozart/git-nexus/compare/v1.13.1...v1.13.2
[1.13.1]: https://github.com/imozart/git-nexus/compare/v1.13.0...v1.13.1
[1.13.0]: https://github.com/imozart/git-nexus/compare/v1.12.0...v1.13.0
[1.12.0]: https://github.com/imozart/git-nexus/compare/v1.11.0...v1.12.0
[1.11.0]: https://github.com/imozart/git-nexus/compare/v1.10.0...v1.11.0
[1.10.0]: https://github.com/imozart/git-nexus/compare/v1.9.1...v1.10.0
[1.9.1]: https://github.com/imozart/git-nexus/compare/v1.9.0...v1.9.1
[1.9.0]: https://github.com/imozart/git-nexus/compare/v1.8.2...v1.9.0
[1.8.2]: https://github.com/imozart/git-nexus/compare/v1.8.1...v1.8.2
[1.8.1]: https://github.com/imozart/git-nexus/compare/v1.8.0...v1.8.1
[1.8.0]: https://github.com/imozart/git-nexus/compare/v1.7.0...v1.8.0
[1.7.0]: https://github.com/imozart/git-nexus/compare/v1.6.0...v1.7.0
[1.6.0]: https://github.com/imozart/git-nexus/compare/v1.5.2...v1.6.0
[1.5.2]: https://github.com/imozart/git-nexus/compare/v1.5.1...v1.5.2
[1.5.1]: https://github.com/imozart/git-nexus/compare/v1.5.0...v1.5.1
[1.5.0]: https://github.com/imozart/git-nexus/compare/v1.4.0...v1.5.0
[1.4.0]: https://github.com/imozart/git-nexus/compare/v1.3.0...v1.4.0
[1.3.0]: https://github.com/imozart/git-nexus/compare/v1.2.0...v1.3.0
[1.2.0]: https://github.com/imozart/git-nexus/compare/v1.1.0...v1.2.0
[1.1.0]: https://github.com/imozart/git-nexus/compare/v1.0.0...v1.1.0
[1.0.0]: https://github.com/imozart/git-nexus/releases/tag/v1.0.0
