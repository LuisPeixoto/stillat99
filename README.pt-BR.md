# stillat99

> Seu agente diz "pronto". Está em 99% até provar.

Plugin do Claude Code que conduz uma tarefa do começo ao fim e mostra a porcentagem de conclusão
acima do campo de digitação. O número é calculado a partir de provas; o modelo não escreve esse valor.

> Versão inicial: ainda não foi medida em projetos reais.

## Instalação

No campo de digitação de uma sessão do Claude Code no terminal (2.1.287 ou mais novo):

```
/plugin install stillat99 --marketplace LuisPeixoto/stillat99
```

Responda `y` para adicionar o marketplace e escolha o escopo.

## Uso

```
/stillat99:start adicionar um botão salvar na tela de cliente
/stillat99:debug o botão salvar perde o nome digitado
```

## A equipe

Quem inicia os agentes e escolhe o modelo de cada um é o plugin, não o modelo.

| Agente | Quando | Modelo |
|---|---|---|
| scout | procurar onde a mudança entra, até 3 ao mesmo tempo | Haiku |
| tester | sempre, antes do código: escreve os testes a partir dos critérios; se não conseguir, a tarefa para em 99% | Sonnet; Opus em área sensível |
| worker | um por passo do plano, ao mesmo tempo quando não há arquivo em comum (até 3) | pela dificuldade: Haiku, Sonnet, Opus; sobe um nível se falhar; Opus em área sensível |
| reviewer | 3 ou mais arquivos de código mudados (testes não contam), passo difícil ou arquivo sensível | Sonnet; duas passagens em Opus se sensível |
| architect | decisão de desenho com várias respostas razoáveis | Opus |

Plano de um passo só é feito sem workers. Um passo só conta se os arquivos dele mudaram de fato.
Workers só escrevem nos arquivos do próprio passo, e o tester só em arquivos de teste.

## O que faz além do número

- **Bugs:** só chega a 100% se um comando foi visto falhando antes da correção e passando depois.
- **Saída curta:** saída longa de comando vira começo, linhas com problema e fim. Tudo vai para um
  índice SQLite com FTS5 (`.stillat99/index.db`), e o modelo busca só o trecho que precisa. Comandos de
  leitura (`cat`, `rg`, `git diff`...) nunca são cortados. Comandos que falham ficam como estão, mas uma
  verificação que falha é indexada inteira. Precisa de um `sqlite3` com FTS5.
- **Memória:** tarefa encerrada fica registrada; uma próxima com palavras ou arquivos em comum vê até
  três linhas sobre ela.
- **Regras de revisão** para TypeScript, React Native, Rust, backend e interface vão só para o modelo
  verificador, e só quando o diff toca esses arquivos.
- **Depois de compactar** a conversa, o resumo é avisado de que há tarefa aberta.

## A porcentagem

| Chega a | Quando |
|---|---|
| 10% | o plano foi escrito |
| 20% | **você** aprova o plano |
| 20 a 70% | itens do plano concluídos (marcados pelo modelo) |
| 85% | build, tipos e testes passam, e a reprodução se for bug |
| 100% | outro modelo, que só vê o diff, confirma todos os critérios |

Param em 99%: projeto sem comandos de verificação, bug nunca reproduzido, testes que passam antes do
código existir ou que o comando de teste não roda, e critério sem teste. Apagar ou pular uma checagem
do tester reprova a verificação. Editar código depois da checagem descarta a prova.

As verificações também rodam uma vez antes de qualquer código mudar. Um comando que já falha ali só
reprova depois se mostrar uma linha de erro nova; o plano que você aprova nomeia esses comandos, e a
tarefa para em 99%.
Depois de duas correções sem sucesso a tarefa bloqueia até você liberar.

Mede etapas concluídas, não tempo restante.

## Requisitos

Claude Code 2.1.287 ou mais novo, repositório git, macOS ou Linux.

## O que roda na sua máquina

Os comandos de verificação são detectados nos manifestos ou lidos de `.stillat99/checks.json` (um
script `quality:check` substitui o `lint`). Rodam
**sem pedido de permissão**, e só depois de você aprovar aquela lista exata. Se a lista mudar, a
pergunta volta. Aprovar `npm run test` aprova o que esse script fizer, então leia antes em
repositórios em que você não confia.

## Créditos

Ideias, não código, de [superpowers](https://github.com/obra/superpowers),
[claude-mem](https://github.com/thedotmack/claude-mem),
[context-mode](https://github.com/mksglu/context-mode) e
[impeccable](https://github.com/pbakaus/impeccable).

## Licença

MIT. Veja [LICENSE](LICENSE).
