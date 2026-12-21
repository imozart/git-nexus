# GitNexus

[![Saúde da main](https://github.com/imozart/git-nexus/actions/workflows/main-health.yml/badge.svg?branch=main)](https://github.com/imozart/git-nexus/actions/workflows/main-health.yml)
[![Última versão](https://img.shields.io/github/v/release/imozart/git-nexus?label=vers%C3%A3o)](https://github.com/imozart/git-nexus/releases/latest)
[![Downloads](https://img.shields.io/github/downloads/imozart/git-nexus/total?label=downloads)](https://github.com/imozart/git-nexus/releases)
[![Licença: GPL-3.0](https://img.shields.io/github/license/imozart/git-nexus)](LICENSE)
![Plataformas: Windows, macOS e Linux](https://img.shields.io/badge/plataformas-Windows%20%7C%20macOS%20%7C%20Linux-lightgrey)
[![Escrito com IA: Claude](https://img.shields.io/badge/escrito%20com%20IA-Claude-d97757?logo=claude&logoColor=white)](#contribuidores)

Gerenciador Git desktop portátil (Electron + Vue 3 + TypeScript) com linter de Conventional Commits em tempo real e resolução visual de conflitos 3-way. Arquitetura inspirada no [Beekeeper Studio](https://github.com/beekeeper-studio/beekeeper-studio/).

> [!NOTE]
> Boa parte do código do GitNexus é escrita pelo **Claude**, a IA da Anthropic. As decisões de produto e de arquitetura são humanas, e todo commit feito por IA é identificado e passa por revisão humana antes de entrar na `main` (veja [Contribuidores](#contribuidores)).

## Vitrine

<table>
  <tr>
    <td width="50%"><b>Commit com linter</b><br /><img src="docs/media/commit-linter.gif" alt="O linter acusando erros e depois aprovando a mensagem do commit" /></td>
    <td width="50%"><b>Resolução de conflito</b><br /><img src="docs/media/conflito.gif" alt="Resolvendo um conflito em três painéis e marcando como resolvido" /></td>
  </tr>
  <tr>
    <td><b>Desfazer de verdade</b><br /><img src="docs/media/desfazer.gif" alt="Desfazendo o último commit pelo histórico de operações" /></td>
    <td><b>Stage por linha</b><br /><img src="docs/media/stage-por-linha.gif" alt="Incluindo uma única linha no commit" /></td>
  </tr>
  <tr>
    <td><b>Rebase interativo visual</b><br /><img src="docs/media/rebase.gif" alt="Juntando e descartando commits no rebase visual" /></td>
    <td><b>Paleta de comandos (Ctrl+K)</b><br /><img src="docs/media/paleta.gif" alt="Paleta de comandos encontrando rebase, stash e blame" /></td>
  </tr>
  <tr>
    <td><b>Tela inicial</b><br /><img src="docs/media/interface/inicio-confortavel-escuro.png" alt="A tela inicial com a lateral de visões e grupos e um cartão por repositório" /></td>
    <td><b>Tema claro</b><br /><img src="docs/media/interface/grafo-lista-1500-claro.png" alt="O Histórico no tema claro, com a lista de commits e o detalhe ao lado" /></td>
  </tr>
</table>

## Instalar

Baixe o pacote do seu sistema na página de [Releases](https://github.com/imozart/git-nexus/releases/latest) (instalador ou ZIP portátil no Windows, DMG no macOS, AppImage/`.deb`/`.rpm` no Linux) e confira o SHA-256 (veja [como verificar](docs/USO.md#verificar-o-que-você-baixou)). O app avisa quando sai uma versão nova e atualiza sozinho onde o formato permite.

Também por gerenciador de pacote. A cada release o pipeline gera os manifestos de **winget**, **Scoop**, **Homebrew** e **Flatpak/Flathub** (este último ainda é um rascunho a testar; veja o PACKAGING) (artefato `packaging-manifests` da execução). Veja [`docs/PACKAGING.md`](docs/PACKAGING.md) para publicá-los. Depois de publicados:

```powershell
winget install Imozart.GitNexus        # Windows (instalador por usuário)
scoop bucket add gitnexus https://github.com/imozart/scoop-gitnexus && scoop install gitnexus   # Windows (portátil)
```
```bash
brew install --cask imozart/gitnexus/gitnexus   # macOS
flatpak install flathub io.github.imozart.git-nexus   # Linux (quando estiver no Flathub; o .flatpak de cada release sai no flatpak.yml)
```

## Documentação

| Quero… | Leia |
|---|---|
| usar o app (atalhos, Alterações, rebase, política do time, PRs/MRs) | [Guia de uso](docs/USO.md) |
| rodar, testar e empacotar o código | [Guia de desenvolvimento](docs/DESENVOLVIMENTO.md) |
| contribuir (branches, commits, PRs) | [CONTRIBUTING](CONTRIBUTING.md) |
| reportar uma vulnerabilidade | [Política de segurança](SECURITY.md) |
| entender a CI e o pipeline de release | [CI e releases](docs/CI.md) e [Automação](docs/AUTOMATION.md) |
| ver o que mudou em cada versão | [CHANGELOG](CHANGELOG.md) |
| adicionar um idioma | [Idiomas](docs/I18N.md) |
| criar ou usar um componente de interface (botões, cores, ícones, tipografia) | [Componentes e regras da interface](docs/INTERFACE.md) |
| a arquitetura e os contratos IPC | [Especificação](docs/ESPECIFICACAO.md) |

Página do projeto: <https://imozart.github.io/git-nexus/> (fonte em [`docs/index.html`](docs/index.html), publicada pelo GitHub Pages). Os GIFs são gravados da interface real.

## Desenvolvimento

Node >= 24 e pnpm 12 (`corepack enable`).

```bash
pnpm install
pnpm dev            # Vite HMR + Electron
pnpm typecheck && pnpm test
```

Estrutura do monorepo, comandos e testes de interface: [docs/DESENVOLVIMENTO.md](docs/DESENVOLVIMENTO.md).

## Contribuidores

| | Papel |
|---|---|
| [**Iago Mozart**](https://github.com/imozart) | Mantenedor: define o produto e a arquitetura, revisa e testa cada mudança e faz o merge. |
| [**Claude**](https://www.anthropic.com/claude) (IA da Anthropic) | Escreve boa parte do código, dos testes e da documentação, sob orientação e revisão do mantenedor. |

Commits feitos por IA levam o trailer `Co-Authored-By: Claude (IA) <noreply@anthropic.com>`, aparecem como coautoria no GitHub e só entram na `main` depois da revisão de um humano. A regra completa está no [CONTRIBUTING](CONTRIBUTING.md#commits-feitos-por-ia).

Quer contribuir também? Comece pelo [CONTRIBUTING](CONTRIBUTING.md).

## Licença

GitNexus é software livre, distribuído sob a **GNU General Public License v3.0 (somente a versão 3)**. Veja o arquivo [`LICENSE`](LICENSE). Você pode usar, estudar, modificar e redistribuir, inclusive comercialmente, desde que mantenha a mesma licença nas versões distribuídas e disponibilize o código-fonte delas.

O app embute a fonte **JetBrains Mono** (SIL Open Font License 1.1), distribuída sem modificação e com a própria licença; as duas licenças convivem. Detalhes em [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md).

Copyright (C) 2026 contribuidores do GitNexus.
