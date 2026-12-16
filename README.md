# GameFlow

Seu guia pessoal para jogos: escreva o roteiro, acompanhe os troféus e saiba sempre o próximo passo. Sem cadastro e sem servidor, tudo fica guardado só no seu aparelho.

**Em construção.** O que já funciona:

- [x] **Marco 1:** cadastrar, editar e excluir jogos, com capa por endereço ou por imagem do aparelho
- [x] **Marco 2:** guia com seções, tarefas, subtarefas, dicas, anotações e próximo passo
- [x] **Marco 3:** início com rolagem lateral das capas, a cor de cada jogo e a grade com busca
- [x] **Marco 4:** troféus, colar a lista do PSNProfiles e ligar cada troféu a uma tarefa do guia
- [ ] **Marco 5:** backup, uso sem internet e publicação

## Rodar no computador

É preciso ter o [Node.js](https://nodejs.org/) 20 ou mais novo, só para desenvolver. O site não usa o Node.

```
npm install    # só na primeira vez
npm start      # abre em http://localhost:5180
npm test       # testes das regras e da leitura da lista
npm run lint   # padrão do código
```

Os dados ficam presos ao endereço e ao navegador: um jogo cadastrado em `localhost:5180` não aparece no site publicado. A passagem de um para o outro será pelo backup, no marco 5.

## Documentação

- [Especificação](docs/SPEC.md): regras, telas, dados, visual e marcos
