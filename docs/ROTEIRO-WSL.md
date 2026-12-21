# Roteiro do WSL2

Como o app se comporta com um repositório **dentro** de uma distribuição WSL2, aberto pelo caminho `\\wsl$\<distro>\...` ou `\\wsl.localhost\<distro>\...`. Nesse caso o app roda o Git **lá dentro** (`wsl.exe -d <distro> --cd <pasta> --exec git ...`), e não o Git do Windows pelo compartilhamento 9P. A medição no fim mostra por quê.

Este roteiro é o critério de release para o WSL2 (#318). Ele tem três partes:

1. **Git de verdade:** `packages/git-core/test/wsl-real.test.ts`. Cria um repositório na distribuição, com espaço e acento no caminho, e passa pelo fluxo inteiro. Só roda no Windows, com `GN_WSL_DISTROS`:

   ```sh
   GN_WSL_DISTROS=Debian,Ubuntu pnpm exec vitest run packages/git-core/test/wsl-real.test.ts
   ```

   Com `GN_WSL_TERMINATE=1`, ele também **desliga** a distribuição (`wsl --terminate`) e confere que o primeiro comando a liga de novo. Não use numa distribuição com trabalho aberto.
2. **Interface:** `apps/studio/scripts/ui-tests/tests/wsl-roteiro.mjs` (`GN_WSL_DISTROS=Ubuntu pnpm --filter @git-nexus/studio ui-test wsl-roteiro`). Percorre a lista com o selo WSL2, o diff, o stage pela caixa do arquivo, o commit pelo formulário e a busca no conteúdo, com capturas. Sem `GN_WSL_DISTROS`, o `run.mjs` nem inclui os testes `wsl-*`.
3. **Na CI:** o `wsl.yml` roda a parte 1 num runner `windows-latest`, com o [setup-wsl](https://github.com/Vampire/setup-wsl), em Debian 13 e Ubuntu 24.04, no WSL2 **e** no WSL1. Ele roda no PR que mexe no WSL, toda segunda-feira e manualmente. Inclui o teste da distribuição desligada.

## Resultado (2026-12-21)

Windows 11 Pro (26300), Git do Windows 2.56.1. **Debian 13** com Git 2.47.3 (usuário comum) e **Ubuntu 26.04.1 LTS** com Git 2.53.0 (root). O tempo é o do teste, que inclui criar o cenário.

| Passo | Debian | Ubuntu | Resultado |
|---|---|---|---|
| O git roda dentro da distribuição (o de lá, não o do Windows) | 455 ms | 393 ms | ok |
| As variáveis do app chegam ao git lá dentro (`WSLENV`) | 412 ms | 551 ms | ok (estava **falhando**: corrigido) |
| Varrer a pasta raiz pelo caminho `\\wsl$` acha o repositório | 26 ms | 25 ms | ok |
| Status, stage/unstage e diff, com acento no nome | 3,4 s | 2,6 s | ok |
| Commit, histórico e hook da distribuição que rejeita (a saída aparece) | 3,4 s | 2,8 s | ok |
| Push, fetch e pull (remoto no sistema de arquivos da distribuição) | 6,9 s | 7,2 s | ok |
| Branches e stash | 5,1 s | 5,5 s | ok |
| Rebase interativo (renomear um commit) | 5,4 s | 5,8 s | ok (estava **bloqueado**: corrigido) |
| Conflito de merge: os três lados e a resolução | 4,2 s | 4,6 s | ok |
| Resolução gravada (rerere) reconhecida ao reaplicar | 9,4 s | 10,3 s | ok (estava **falhando**: corrigido) |
| Busca no conteúdo (`git grep`) e na história | 2,0 s | 1,6 s | ok, sem o índice de busca (ver abaixo) |
| Distribuição que não existe: a mensagem explica | 176 ms | 195 ms | ok (era o texto cru do `wsl.exe`) |
| Interface: lista com o selo WSL2, diff, stage, commit com o ticket da branch, busca | 34 s | 25 s | ok |
| Terminal e editor | n/a | n/a | corrigido; teste de unidade (abrir janelas fica fora do teste) |
| Push por SSH/HTTPS com pedido de senha | n/a | n/a | **não funciona** ainda: issue própria |

### Capturas (Ubuntu)

| Lista | Alterações |
|---|---|
| ![Lista de repositórios com o selo WSL2](media/wsl/lista.png) | ![Diff de um arquivo do repositório no WSL](media/wsl/alteracoes.png) |
| **Commit** | **Busca no conteúdo** |
| ![Formulário de commit com o ticket da branch](media/wsl/commit.png) | ![Busca no conteúdo achando a linha](media/wsl/busca.png) |

## O que foi corrigido

- **As variáveis de ambiente não chegavam ao git:** o `wsl.exe` só repassa o que estiver no `WSLENV`. Sem isso, o `GIT_TERMINAL_PROMPT=0` não valia lá dentro, e um push que pedisse senha ficava esperando para sempre. Agora o runner monta o `WSLENV` com as variáveis do app (`wslEnvFor`). Nunca entram o `PATH` nem variáveis com caminho do Windows.
- **O rebase interativo era recusado no WSL**, e os arquivos temporários de que o git precisa ficavam na pasta temporária do Windows, que o git da distribuição não enxerga. Isso valia para a lista do rebase, as três versões do conflito no rerere e o blob da prévia do lockfile. Agora eles vão para uma pasta dentro do `.git` do repositório (`git-scratch.ts`), gravada pelo `\\wsl$` e lida pelo git pelo caminho Linux.
- **Renomear um commit vazio parava o rebase**, também fora do WSL: o `commit --amend` recusava o commit sem mudança. Agora ele usa `--allow-empty`.
- **Erros do próprio `wsl.exe`** (Git não instalado na distribuição, distribuição removida) apareciam crus e, no caso da distribuição, em UTF-16. Agora vêm em UTF-8 (`WSL_UTF8=1`) e com uma explicação antes.
- **Terminal e editor:** o terminal abria o Windows Terminal num caminho `\\wsl$` (o Prompt de Comando nem entra num caminho UNC). Agora ele abre **dentro** da distribuição (`wt.exe wsl.exe -d <distro> --cd <pasta>`, depois o `wsl.exe` sozinho). O VS Code e o VSCodium abrem pela extensão WSL (`--remote wsl+<distro> <pasta>`), sem o 9P.

## O que fica para depois

- **Pedido de senha no WSL:** a ponte de senhas do app (`askpass`) usa um *named pipe* do Windows, e o `GIT_ASKPASS` é um caminho do Windows, que o git da distribuição não executa. Um push por HTTPS ou SSH que peça senha **falha na hora** com "terminal prompts disabled" (antes, ficava parado). Com credencial já guardada na distribuição (*credential helper*, chave SSH sem frase-senha ou com `ssh-agent`), funciona. A correção tem issue própria.
- **Índice de busca no WSL:** continua desligado. O índice fica na pasta de dados do app no Windows e seria construído lendo os arquivos pelo 9P, que é o caminho lento da medição abaixo. A busca sem índice (`git grep` dentro da distribuição) deu o mesmo resultado, e no repositório do teste respondeu em menos de 2 s. Só vale levar o índice para dentro da distribuição se aparecer um repositório WSL grande o bastante para a busca sem índice incomodar. Até lá, não há issue.

## Status de 20 mil arquivos: dentro da distribuição × pelo 9P

Repositório de 20.000 arquivos criado dentro da distribuição, `git status` limpo, 5 execuções seguidas, mediana:

| Distribuição | Git dentro da distribuição (`wsl.exe`) | Git do Windows pelo `\\wsl$` (9P) |
|---|---|---|
| Ubuntu 26.04 | **284 ms** (273, 284, 330, 272, 393) | **48,1 s** (35,4, 48,1, 40,9, 55,7, 57,1) |
| Debian 13 | **354 ms** (291, 354, 363, 362, 320) | **55,3 s** (44,2, 78,4, 55,3, 43,3, 62,1) |

Pelo 9P o status é **mais de 150 vezes mais lento**, e o Git do Windows ainda avisa que o `core.fsmonitor` não funciona ali e reescreve o índice do repositório. A decisão de rodar o Git dentro da distribuição está confirmada.
