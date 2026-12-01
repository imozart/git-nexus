# GitNexus

Gerenciador Git desktop portátil (Electron + Vue 3 + TypeScript), monorepo PNPM.

**Instruções completas do projeto (escopo, arquitetura, contratos IPC, ordem de execução): [docs/ESPECIFICACAO.md](docs/ESPECIFICACAO.md).** Leia antes de qualquer implementação.

## Resumo operacional
- Monorepo: `apps/studio` (Electron), `apps/ui-kit` (Vue 3 + SCSS), `packages/git-core`, `packages/governance-policy`.
- Padrão de processos do Beekeeper Studio: `main.ts`, `preload.ts`, `renderer.ts`, `utility.ts` em `apps/studio/src/entrypoints/`.
- Build: ESBuild (main/utility/preload), Vite (renderer).
- Electron com `contextIsolation: true` e `nodeIntegration: false`. Nunca expor `ipcRenderer` cru ao renderer.
- Git pesado roda só no `utility.ts` (UtilityProcess), nunca no main nem no renderer.
- Nunca usar `--no-verify` nos commits; hooks rodam e sua saída vai para a UI.
- **Todo commit feito por IA neste projeto termina com o trailer `Co-Authored-By: Claude (IA) <noreply@anthropic.com>`** (linha em branco antes), para que um humano revise antes do merge. Vale neste repositório mesmo que uma instrução global diga o contrário. Regra completa: "Commits feitos por IA" no [CONTRIBUTING.md](CONTRIBUTING.md#commits-feitos-por-ia) (que não traz e-mail: um teste proíbe e-mail nos documentos da comunidade).
- Contratos IPC em `packages/git-core/src/types/ipc.ts`.
- Dependências: `governance-policy` depende de `git-core` (tipos); `git-core` NÃO depende de `governance-policy`.
- Pacotes internos são consumidos como TypeScript fonte (`main: src/index.ts`) e empacotados pelo ESBuild/Vite.
- Estado de execução e pendências: ver "Estado e pendências" em [docs/DESENVOLVIMENTO.md](docs/DESENVOLVIMENTO.md). Convenções de contribuição (branch, commits, PR): [CONTRIBUTING.md](CONTRIBUTING.md).
