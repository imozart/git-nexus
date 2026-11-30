## O que muda

<!-- O que este PR faz, em poucas linhas. Se parte de outro PR (pilha), diga de qual. -->

## Por quê

<!-- O problema ou a necessidade. Link para a issue: "Closes #123" fecha a issue ao mergear. -->

## Como testar

<!-- Passos para ver funcionando, ou os testes que cobrem. Capturas de tela ou GIFs ajudam em mudança visual. -->

## Checklist

- [ ] O **título** segue o Conventional Commits (`tipo(escopo): descrição`) e tem **no máximo 100 caracteres**, e a **branch** é `tipo/descricao` com o mesmo tipo
- [ ] As **mensagens dos commits** também seguem o padrão (delas saem a versão e o `CHANGELOG.md`)
- [ ] Commits feitos por **IA** têm o trailer `Co-Authored-By:` da ferramenta e o diff foi **revisado por um humano** ([regra](https://github.com/imozart/git-nexus/blob/main/CONTRIBUTING.md#commits-feitos-por-ia)); se não houve IA, marque também
- [ ] Testes escritos ou ajustados (`pnpm typecheck` e `pnpm test` passam)
- [ ] Textos novos da interface estão em `pt-BR.ts` **e** `en.ts`
- [ ] Documentação atualizada, se a mudança afeta o uso ou a infraestrutura
- [ ] Sem segredos, tokens, caminhos pessoais ou dados de clientes (código, testes, imagens, GIFs)
