<p align="center">
  <img src="assets/hero.svg" width="100%" alt="stillat99: uma barra de progresso que fica em 99 por cento até haver prova">
</p>

<p align="center">
  <a href="https://github.com/LuisPeixoto/stillat99/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/LuisPeixoto/stillat99/actions/workflows/ci.yml/badge.svg"></a>
  <img alt="Claude Code 2.1.287 or later" src="https://img.shields.io/badge/Claude_Code-%E2%89%A5_2.1.287-f2a93b">
  <img alt="macOS and Linux" src="https://img.shields.io/badge/macOS_·_Linux-0d1117">
  <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-3fb950"></a>
</p>

<p align="center">
  <b>Seu agente diz "pronto". Está mesmo?</b><br>
  O stillat99 leva uma tarefa do pedido até a prova, com uma equipe de agentes,<br>
  e mostra uma porcentagem de conclusão que o modelo não consegue digitar.
</p>

<p align="center">
  <a href="#instalação">Instalação</a> ·
  <a href="#o-que-aparece">O que aparece</a> ·
  <a href="#como-uma-tarefa-anda">Como funciona</a> ·
  <a href="#o-número">O número</a> ·
  <a href="#a-equipe">A equipe</a> ·
  <a href="README.md">English</a>
</p>

---

## Por quê

Escrever "pronto, está tudo funcionando" não custa nada a um modelo. Aí você abre o diff: um critério
ficou de fora, um teste foi afrouxado, o lint nunca rodou.

O stillat99 troca a afirmação por um número calculado a partir do que aconteceu: **um plano que você
aprovou, testes que falharam antes do código e passam depois, os comandos do seu projeto e um segundo
modelo que não escreveu a mudança.** Sem tudo isso, a barra para antes, e diz por quê.

## Instalação

No campo de digitação de uma sessão do Claude Code no terminal:

```
/plugin install stillat99 --marketplace LuisPeixoto/stillat99
```

Responda `y` para adicionar o marketplace, escolha o escopo e rode a primeira tarefa:

```
/stillat99:start aplique o desconto no valor da embalagem no card do produto
/stillat99:debug o botão salvar perde o nome digitado
```

Ele recebe uma frase, um link ou o número de um ticket: o que suas ferramentas MCP ou o `gh` conseguirem ler.
Responde no seu idioma; a barra e as perguntas do plugin são em inglês.

## O que aparece

**Uma barra ao vivo acima do campo de digitação.** Âmbar enquanto trabalha, vermelha quando precisa de você, verde só em 100.

```
stillat99 ▓▓▓▓▓▓▓░░░ 70% · checks failed (fix 1 of 2) · items 3/3
```

**Um plano que você aprova antes de qualquer linha mudar**, com quem faz o quê:

```
Approve this plan?

Steps:
1. [normal] refund(): deadline, quantities and shipping rules
2. [easy] refundReceipt(): the receipt text, built on step 1

Agents, in order: 1 then 2

Done when:
1. a return is accepted up to day 7 after delivery and refused on day 8
2. shipping comes back only when every item does
```

**A lista de quem trabalhou**, no final:

```
Agents used: 4
- tester · sonnet · tests · 49s
- worker · opus · step 1 · 20s
- worker · haiku · step 2 · 8s
- reviewer · sonnet · defects review · 26s
```

## Como uma tarefa anda

<img src="assets/flow.svg" width="100%" alt="Plano, que você aprova. Testador, cujos testes precisam falhar primeiro. Workers, até três ao mesmo tempo. Verificações, em que só erro novo conta. Verificação final por um modelo que não escreveu o código.">

## O número

| Chega em | O que precisou acontecer |
|---|---|
| 10% | o plano foi escrito |
| 20% | **você** aprovou |
| 20 a 70% | passos do plano feitos; com agentes, um passo só conta se os arquivos dele mudaram de fato |
| 85% | os comandos de build, tipos e testes passam, e a reprodução, se for um bug |
| 100% | um modelo separado, que viu só o diff e não o escreveu, confirma todos os critérios |

Mede trabalho concluído, não tempo restante.

<img src="assets/at-99.svg" width="100%" alt="O que segura uma tarefa em 99: não há teste, bug nunca visto falhando, testes verdes cedo demais, critério sem teste, falhas antigas, testes não independentes">

Param em 99%: projeto sem comando de verificação, bug nunca reproduzido, testes que passam antes do
código ou que o comando de teste não roda, critério sem teste, falha antiga e testador que não terminou.
Apagar ou pular uma checagem do testador reprova. Editar código depois da checagem descarta a prova.
Depois de duas correções sem sucesso, a tarefa bloqueia até você liberar.

## A equipe

Quem dispara os agentes e escolhe o modelo de cada um é o plugin, não o modelo.

| Agente | Quando roda | Modelo |
|---|---|---|
| **scout** | achar onde a mudança mora, até 3 de uma vez | Haiku |
| **tester** | antes de qualquer código: escreve testes a partir dos seus critérios | Sonnet; Opus em arquivo sensível |
| **worker** | um por passo do plano, lado a lado quando não dividem arquivo | por dificuldade: Haiku, Sonnet, Opus; um nível acima após falha |
| **reviewer** | 3 ou mais arquivos de código, passo difícil ou arquivo sensível | Sonnet; duas passagens em Opus se sensível |
| **architect** | decisão de desenho com várias respostas razoáveis | Opus |

Plano de um passo é feito sem workers. "Sensível" é uma palavra inteira do caminho, como `auth`,
`payment` ou `migration`.

## Feito para não atrapalhar

- **Nunca faz commit nem push.**
- **Agentes cercados.** O worker só escreve nos arquivos do passo dele; o testador, só em testes.
- **Seus comandos, sua aprovação.** Só rodam depois que você aprova aquela lista exata.
- **O que já estava quebrado não é culpa da tarefa.** As verificações rodam uma vez antes de qualquer
  mudança. Falha antiga não bloqueia; só linha de erro nova.
- **Contexto mais limpo.** Saída longa de comando é cortada no que importa e fica pesquisável num índice
  SQLite local.
- **Ele lembra.** Uma tarefa fechada deixa até três linhas para a próxima que mexer no mesmo lugar.

<details>
<summary><b>Mais detalhes</b></summary>

**Comandos de verificação** são detectados nos manifestos ou lidos de `.stillat99/checks.json`. Um script
`quality:check` substitui o `lint`. Depois de aprovados, rodam pelo `sh` **sem novo pedido de permissão**,
e uma lista alterada é perguntada de novo. Aprovar `npm run test` aprova o que esse script fizer, então
leia-o em repositórios em que você não confia.

**Saída curta.** Comandos de leitura (`cat`, `rg`, `git diff`...) nunca são cortados. Precisa de um
`sqlite3` com FTS5.

**Estado** fica no armazenamento do plugin, fora do repositório. `.stillat99/task.md` é uma cópia
legível; coloque `.stillat99/` no seu `.gitignore`.

</details>

## Requisitos

Claude Code 2.1.287 ou mais novo · um repositório git · macOS ou Linux

## Em que pé está

O stillat99 é novo, e esta página não afirma que ele é mais barato ou mais rápido que nada. A única
comparação lado a lado até agora, numa tarefa pequena contra outro orquestrador, deu empate: a mesma
nota nos testes escondidos, custo e tempo parecidos. O que ele oferece é mais estreito: **o número não
pode ser inflado na conversa.**

Arestas conhecidas:

- Às vezes o modelo escreve o plano no chat e para. Responda "registre o plano".
- Uma dependência que o plano esquece de declarar pode desperdiçar um worker.
- Uma tarefa por repositório de cada vez, e diffs acima de 150 mil caracteres precisam ser divididos.

## Contribuir

Relato de problema em tarefa real é o mais útil que você pode mandar. Veja
[CONTRIBUTING.md](CONTRIBUTING.md), [CHANGELOG.md](CHANGELOG.md) e [SECURITY.md](SECURITY.md).

## Créditos

Ideias, não código, de [superpowers](https://github.com/obra/superpowers),
[claude-mem](https://github.com/thedotmack/claude-mem),
[context-mode](https://github.com/mksglu/context-mode) e
[impeccable](https://github.com/pbakaus/impeccable).

## Licença

[MIT](LICENSE) © Luis Peixoto
