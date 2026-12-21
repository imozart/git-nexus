# Distribuição por gerenciadores de pacote

A cada release, o workflow `release.yml` roda `scripts/gen-packaging.mjs` e guarda os manifestos como artefato
**`packaging-manifests`** da execução (30 dias). Eles já trazem a versão, as URLs de download e os **SHA-256 reais**.
Também dá para gerar manualmente de qualquer release publicada:

```bash
gh release download v1.3.0 -p SHA256SUMS.txt
node scripts/gen-packaging.mjs --version 1.3.0 --repo imozart/git-nexus --sums SHA256SUMS.txt --out packaging-out
```

> **Pré-requisito geral:** o repositório precisa ser **público**, com licença de código aberto (GPL-3.0 ✔).
> A publicação nos catálogos abaixo exige contas/PRs seus; nada disso é feito automaticamente.

## O que vai dentro do pacote: fonte e licenças

A fonte **JetBrains Mono** (4 arquivos `.woff2`) é empacotada **dentro do `app.asar`**, junto com o resto do renderer, e carregada por URL relativa: não há instalação de fonte no sistema nem acesso à internet. A **licença da fonte** (SIL OFL 1.1, `JetBrainsMono-OFL.txt`) e o `THIRD_PARTY_NOTICES.md` seguem **soltos em `resources/`** (`extraResources` em `apps/studio/electron-builder.yml`), para quem recebe o pacote conseguir ler sem abrir o `app.asar`. Os manifestos dos gerenciadores não precisam de nada a mais.

**Atualizar a fonte no futuro:** baixar o release novo da JetBrains Mono, trocar os quatro arquivos e o `OFL.txt` em `apps/ui-kit/src/styles/fonts/` **sem modificar** (a licença exige outro nome para versões modificadas), recalcular os SHA-256 no `SOURCES.md` dessa pasta, atualizar o `THIRD_PARTY_NOTICES.md` e rodar `npx vitest run apps/ui-kit/test/fonts.test.ts`.

**Avisos das bibliotecas JavaScript:** o `THIRD_PARTY_NOTICES.md` (na raiz, copiado para o pacote como `THIRD_PARTY_NOTICES.md` ao lado do `LICENSE.txt`) tem uma região **gerada** com nome, versão, licença e texto de cada biblioteca embutida (dependências de todos os pacotes do monorepo, menos ferramentas de build/teste, e as `dependencies` transitivas). Depois de adicionar ou atualizar uma dependência, rode `pnpm notices` e inclua o arquivo no commit; o CI roda `pnpm check:notices` e reprova se o arquivo estiver desatualizado ou se aparecer uma licença fora da lista permitida em `scripts/lib/notices.mjs` (MIT, ISC, BSD, Apache-2.0 e afins, todas compatíveis com a GPL-3.0). A parte escrita à mão (JetBrains Mono) fica fora das marcas `GERADO:INICIO`/`GERADO:FIM`. O runtime do Electron/Chromium traz as próprias licenças (`LICENSE.electron.txt`, `LICENSES.chromium.html`).

## winget (Windows)

Catálogo oficial: <https://github.com/microsoft/winget-pkgs>.

1. **Primeira vez:** faça um fork de `microsoft/winget-pkgs`, copie `packaging-out/winget/manifests/...` para a mesma árvore e abra um PR.
   Alternativa: `wingetcreate submit packaging-out/winget/manifests/i/Imozart/GitNexus/<versão>` (precisa de um token de acesso pessoal do GitHub).
2. A validação automática do repositório testa o instalador (`nullsoft`, por usuário) e o SmartScreen/antivírus. **Instaladores sem assinatura
   tendem a ser mais lentos para aprovar** (veja `CODE_SIGNING.md`).
3. **Versões seguintes:** use a ação [`vedantmgoyal9/winget-releaser`](https://github.com/vedantmgoyal9/winget-releaser) num job depois da
   publicação (precisa de um PAT em `WINGET_TOKEN`), ou repita o PR com os novos manifestos.

Instalação pelo usuário: `winget install Imozart.GitNexus`.

## Scoop (Windows, versão portátil)

O Scoop instala o **ZIP portátil**. Não há catálogo central para aceitar manifestos novos sem critérios de popularidade; o caminho é um **bucket próprio**:

1. Crie o repositório `imozart/scoop-gitnexus` e coloque `packaging-out/scoop/gitnexus.json` em `bucket/gitnexus.json`.
2. O manifesto já tem `checkver: github` e `autoupdate`, então o próprio Scoop (ou a ação de Excavator) atualiza as versões depois.
3. `persist: GitNexusData` mantém seus repositórios e preferências entre atualizações.

Instalação pelo usuário: `scoop bucket add gitnexus https://github.com/imozart/scoop-gitnexus` e `scoop install gitnexus`.

## Homebrew (macOS)

Casks de apps novos e sem assinatura/notarização **não são aceitos** no `homebrew-cask` oficial; o caminho é um **tap próprio**:

1. Crie o repositório `imozart/homebrew-gitnexus` e coloque `packaging-out/homebrew/Casks/gitnexus.rb` em `Casks/gitnexus.rb`.
2. O cask usa `livecheck` com `github_latest`; atualize a versão e os SHA-256 a cada release (o artefato `packaging-manifests` já os traz prontos).

Instalação pelo usuário: `brew install --cask imozart/gitnexus/gitnexus`.

> Sem notarização, o macOS bloqueia o app na primeira abertura. O cask não resolve isso; é preciso a conta Apple Developer (`CODE_SIGNING.md`).

## Flathub (Linux)

O pipeline gera também o manifesto do **Flatpak** (`flatpak/io.github.imozart.git-nexus.yml`, `.desktop` e `.metainfo.xml`), junto com os de
winget, Scoop e Homebrew (artefato `packaging-manifests` da release).

**ID do aplicativo:** `io.github.imozart.git-nexus`. Para IDs `io.github.*`, o Flathub confere o dono pelo GitHub: o último componente
precisa ser o nome do repositório (`github.com/imozart/git-nexus`). Um ID com domínio próprio (`dev.gitnexus.studio`) exigiria provar o
controle do domínio. Os instaladores de Windows e macOS continuam com o `appId` do `electron-builder.yml`.

O app executa o `git` do sistema, e dentro do sandbox do Flatpak ele não existe. Em vez de enfraquecer o sandbox com
`flatpak-spawn --host`, o manifesto **compila o próprio git como um módulo** (em `/app/bin`, que já está no `PATH`), a partir do tarball
oficial do kernel.org com SHA-256 fixo (`FLATPAK.git` em `scripts/lib/flatpak.mjs`; atualize a versão e o hash quando sair um git novo).
A compilação usa `NO_RUST=1`: a parte em Rust do git é opcional até o Git 3.0, e o SDK não tem o `cargo`.
O app em si vem dos pacotes `tar.gz` da release (x64 e arm64), rodando com `zypak-wrapper` sobre o `org.electronjs.Electron2.BaseApp`
(runtime `org.freedesktop.Platform` 26.08). O ícone é o `apps/studio/build/icon.svg`, baixado da tag da release com SHA-256: o Flatpak
recusa PNG acima de 512 px, e o do pacote tem 1024.

### Permissões do Flatpak

| Permissão | Por quê |
|---|---|
| `--share=network` | fetch, pull, push, clone e a API do GitHub/GitLab |
| `--share=ipc`, `--device=dri` | a janela do Electron (memória compartilhada do X11 e aceleração gráfica) |
| `--socket=wayland` e `--socket=fallback-x11` | Wayland onde houver; X11 só sem Wayland (`ELECTRON_OZONE_PLATFORM_HINT=auto`) |
| `--filesystem=home` | os repositórios ficam na pasta do usuário. O git precisa do caminho real da pasta, com o `.git`, os hooks e os submódulos, e o portal de arquivos entrega uma cópia num caminho do portal, que não serve para um repositório |
| `--talk-name=org.freedesktop.secrets` | os tokens do GitHub/GitLab ficam cifrados no cofre do sistema (safeStorage → libsecret) |

Sem `--filesystem=host`, sem `flatpak-spawn --host` e sem acesso ao barramento do sistema.

### Teste na CI (`flatpak.yml`)

O `.github/workflows/flatpak.yml` roda em todo PR que mexe no Flatpak, a cada release estável (chamado pelo `release.yml`, sem bloquear a
release) e manualmente:

1. **Constrói** com o `flatpak-builder` do `org.flatpak.Builder` (o mesmo do Flathub), com as capturas espelhadas como na construção do Flathub.
   No PR, o `tar.gz` é o da branch, empacotado ali (`scripts/flatpak-local.mjs`). Na release, o manifesto é exatamente o que vai para o
   Flathub, com o link e o SHA-256 do `tar.gz` publicado.
2. **Lint:** `flatpak-builder-lint manifest` e `repo`; o do repositório inclui a validação do metainfo pelo `appstream`. Só duas regras
   ficam de fora, com o motivo em `scripts/lib/flatpak-lint-exceptions.json`: o espelhamento das capturas e do ícone para
   `dl.flathub.org/media`, que só a construção do Flathub faz.
3. **Abre o app no sandbox** num display virtual, com o cofre de segredos de verdade (gnome-keyring), e roda o teste de fumaça completo
   (`GITNEXUS_SMOKE=1 GITNEXUS_SMOKE_DEEP=1`, `apps/studio/src/entrypoints/smoke-deep.ts`). Ele confere que a interface responde, que o
   git do pacote faz um commit num repositório temporário e que um token guardado no cofre volta igual e cifrado (nunca no `basic_text`).
4. Guarda o `.flatpak`, o manifesto e o log como artefato (`flatpak-<versão ou commit>`).

Resultado local (Ubuntu 26.04 no WSL2, 2026-12-21): os dois lints passam, o `.desktop` é válido, e o teste de fumaça imprimiu
`git version 2.56.1; cofre: gnome_libsecret` e `GITNEXUS_SMOKE_OK`.

Para repetir num Linux com `flatpak`, use os comandos dos passos do workflow:

```sh
node scripts/flatpak-local.mjs --archive apps/studio/release/GitNexus-<versão>-linux-x64.tar.gz --out flatpak-build
cd flatpak-build
flatpak run --filesystem="$PWD" org.flatpak.Builder --user --force-clean --install --repo=repo \
  --mirror-screenshots-url=https://dl.flathub.org/media/ build io.github.imozart.git-nexus.yml
GITNEXUS_SMOKE=1 GITNEXUS_SMOKE_DEEP=1 flatpak run io.github.imozart.git-nexus
```

### Envio ao Flathub

O Flathub recebe um app novo por **pull request** num repositório dele, o [`flathub/flathub`](https://github.com/flathub/flathub). Quem abre é uma
pessoa mantenedora, com a própria conta do GitHub (a mesma `imozart` do ID ajuda na verificação). Guia oficial:
[submission](https://docs.flathub.org/docs/for-app-authors/submission).

**Antes:** uma release estável publicada **depois** deste ID (`io.github.imozart.git-nexus`), com o job "Flatpak da release" verde. O manifesto
dela aponta para o `tar.gz` e para o ícone daquela tag.

1. **Pegue os arquivos.** Na página da execução da release (Actions → Release → a execução da versão), baixe o artefato
   `flatpak-<versão>`. Dele você usa três arquivos: `io.github.imozart.git-nexus.yml`, `io.github.imozart.git-nexus.desktop` e
   `io.github.imozart.git-nexus.metainfo.xml`.
2. **Faça um fork** de <https://github.com/flathub/flathub>. Na tela do fork, **desmarque** "Copy the `master` branch only": o pedido é
   feito contra a branch `new-pr`, que só vem com o fork completo.
3. **Crie a branch e ponha os arquivos** na raiz do fork:

   ```sh
   git clone --branch=new-pr https://github.com/imozart/flathub.git
   cd flathub
   git checkout -b io.github.imozart.git-nexus
   cp <pasta do artefato>/io.github.imozart.git-nexus.{yml,desktop,metainfo.xml} .
   git add . && git commit -m "Add io.github.imozart.git-nexus" && git push -u origin io.github.imozart.git-nexus
   ```

4. **Abra o pull request** no GitHub: base `flathub/flathub` **`new-pr`** (não `master`) ← a sua branch. Título: `Add io.github.imozart.git-nexus`.
   Preencha o checklist do modelo; ele pede para confirmar que você leu as regras e que o app é seu.
5. **Construção de teste:** comente `bot, build` no pull request. O Flathub constrói o pacote na infraestrutura dele e responde com o
   resultado e um link para instalar a versão de teste. Se falhar, ajuste os arquivos na mesma branch (um push atualiza o pull request) e
   comente `bot, build` de novo.
6. **Revisão:** revisores do Flathub comentam (permissões, metainfo, ícone). Responda no próprio pull request. O `--filesystem=home` costuma
   ser questionado; a justificativa está na tabela de permissões acima.
7. **Aceito:** o Flathub cria o repositório `flathub/io.github.imozart.git-nexus` e convida você como mantenedor (o GitHub exige 2FA para
   aceitar). A partir daí, a publicação no Flathub sai de lá, e o pull request inicial é fechado.
8. **Verificação** (o selo "verificado" na loja): entre em <https://flathub.org> com a conta `imozart` do GitHub e confirme o app no painel
   de desenvolvedor. Para IDs `io.github.imozart.*`, a conta do GitHub é a prova.

**A cada release depois disso:** no repositório `flathub/io.github.imozart.git-nexus`, troque o `url` e o `sha256` do `tar.gz` e do ícone
pelos do manifesto novo (artefato `flatpak-<versão>`), num pull request lá. O Flathub constrói e publica depois do merge. Isso pode ser
automatizado com o `x-checker-data` do [flatpak-external-data-checker](https://github.com/flathub-infra/flatpak-external-data-checker),
que abre esse pull request sozinho quando sai uma release.
