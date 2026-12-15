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
1. [haiku · low] src/tax.ts: tax(cents) is 8% of the value, rounded as the project does
2. [haiku · high] src/installments.ts: installments(cents, n), exact sum, remainder to the first
3. [haiku · low] src/points.ts: points(cents), one per full R$ 10
4. [haiku · high] src/summary.ts: summary(cents, n), using the three signatures above

Agents, in order: 1 + 2 + 3 + 4

Done when:
1. tax(cents) returns 8% of cents rounded with percentOf
2. installments(10000, 3) = [3334, 3333, 3333]
3. points(999) = 0, points(1000) = 1, points(2599) = 2
4. each module has its own test and `npm test` passes
```

**A lista de quem trabalhou**, no final:

```
Agents used: 6
- tester · sonnet · medium · tests · 20s · ~$0.065
- worker · haiku · low · step 1 · 4s · ~$0.001
- worker · haiku · low · step 3 · 4s · ~$0.001
- worker · haiku · high · step 4 · 5s · ~$0.001
- worker · haiku · high · step 2 · 6s · ~$0.001
- reviewer · sonnet · high · defects · 18s · ~$0.053
Agents cost, estimated at API prices: ~$0.12
```

## Como uma tarefa anda

<img src="assets/flow.svg" width="100%" alt="Plano, que você aprova. Testador, cujos testes precisam falhar primeiro. Workers, até cinco ao mesmo tempo. Verificações, em que só erro novo conta. Verificação final por um modelo que não escreveu o código.">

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
| **worker** | um por passo do plano, até cinco ao mesmo tempo; um passo começa assim que outro termina | por dificuldade, veja abaixo |
| **reviewer** | 3 ou mais arquivos de código, passo difícil ou arquivo sensível | Sonnet, esforço alto; duas passagens em Opus se sensível |
| **architect** | decisão de desenho com várias respostas razoáveis | Opus, esforço alto |

**Modelo e esforço** (effort) do worker saem do nível do passo. Cada falha sobe o passo um degrau, e o
Haiku pensa mais antes de o modelo mudar:

| Nível | Para | Começa em |
|---|---|---|
| `trivial` | um texto, uma constante, um renomear | Haiku, esforço baixo |
| `easy` | segue um padrão que já existe | Haiku, esforço alto |
| `normal` | lógica comum | Sonnet, esforço médio |
| `hard`, ou arquivo sensível | concorrência, dinheiro, segurança | Opus, esforço alto |

Um plano que põe mais de três arquivos num passo, ou lista passos sem arquivos, volta **uma vez** para ser
dividido, porque passos sem arquivo em comum rodam lado a lado. Plano de um passo pequeno é feito sem
workers: um agente para ele custaria mais do que economiza. O worker que só precisa do código de outro
passo avisa, espera por ele e não perde tentativa. "Sensível" é uma palavra inteira do caminho, como
`auth`, `payment` ou `migration`.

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
nota nos testes escondidos, custo e tempo parecidos. A versão 0.9.0 contra a 0.8.0, uma execução de cada
no mesmo pedido: 71 s e US$ 0,27 contra 87 s e US$ 0,30, as duas em 100%. Uma execução de cada é ruído,
não prova. O que ele oferece é mais estreito: **o número não pode ser inflado na conversa.**

Arestas conhecidas:

- Às vezes o modelo escreve o plano no chat e para. Responda "registre o plano".
- Uma dependência que o plano esquece de declarar pode desperdiçar um worker.
- Uma tarefa por repositório de cada vez, e diffs acima de 150 mil caracteres precisam ser divididos.

## Contribuir

Relato de problema em tarefa real é o mais útil que você pode mandar. Veja
[CONTRIBUTING.md](CONTRIBUTING.md), [CHANGELOG.md](CHANGELOG.md) e [SECURITY.md](SECURITY.md).

## Licença

[MIT](LICENSE) © Luis Peixoto
