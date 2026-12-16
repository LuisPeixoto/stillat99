<p align="center">
  <img src="assets/hero.pt-BR.svg" width="100%" alt="stillat99. 99% ainda não é pronto: a porcentagem de conclusão vem de evidência, não do modelo.">
</p>

<p align="center">
  <a href="https://github.com/LuisPeixoto/stillat99/actions/workflows/ci.yml"><img alt="CI" src="https://img.shields.io/github/actions/workflow/status/LuisPeixoto/stillat99/ci.yml?branch=main&style=flat-square&label=ci&labelColor=1A1208&color=3FB950"></a>
  <a href="https://github.com/LuisPeixoto/stillat99/releases"><img alt="Versão" src="https://img.shields.io/github/v/release/LuisPeixoto/stillat99?style=flat-square&labelColor=1A1208&color=F2A93B"></a>
  <img alt="Claude Code 2.1.287 ou mais novo" src="https://img.shields.io/badge/claude_code-%E2%89%A5_2.1.287-F2A93B?style=flat-square&labelColor=1A1208">
  <img alt="macOS e Linux" src="https://img.shields.io/badge/macOS_%C2%B7_Linux-F2A93B?style=flat-square&labelColor=1A1208">
  <a href="LICENSE"><img alt="Licença MIT" src="https://img.shields.io/badge/licen%C3%A7a-MIT-F2A93B?style=flat-square&labelColor=1A1208"></a>
</p>

<h3 align="center">Seu agente diz "pronto". Está mesmo?</h3>

<p align="center">
  O stillat99 leva uma tarefa do pedido até a prova, com uma equipe de agentes,<br>
  e mostra uma porcentagem de conclusão que o modelo não consegue digitar.
</p>

<p align="center">
  <a href="https://stillat99.luispeixoto.dev/pt/">Site</a> &nbsp;·&nbsp;
  <a href="#instalação">Instalação</a> &nbsp;·&nbsp;
  <a href="#veja-uma-tarefa-rodando">Veja rodando</a> &nbsp;·&nbsp;
  <a href="#o-número">O número</a> &nbsp;·&nbsp;
  <a href="#a-equipe">A equipe</a> &nbsp;·&nbsp;
  <a href="#em-que-pé-está">Em que pé está</a> &nbsp;·&nbsp;
  <a href="README.md">English</a>
</p>

<br>

## Por quê

Escrever "pronto, está tudo funcionando" não custa nada a um modelo. Aí você abre o diff: um critério
ficou de fora, um teste foi afrouxado, o lint nunca rodou.

O stillat99 troca a afirmação por um número calculado a partir do que aconteceu: **um plano que você
aprovou, testes que falharam antes do código e passam depois, os comandos do seu projeto e um segundo
modelo que não escreveu a mudança.** Sem tudo isso a barra para antes, e diz por quê.

## Instalação

No campo de digitação de uma sessão do Claude Code no terminal:

```
/plugin install stillat99 --marketplace LuisPeixoto/stillat99
```

Responda `y` para adicionar o marketplace, escolha o escopo e dê a primeira tarefa:

```
/stillat99:start aplique o desconto no valor da embalagem no card do produto
/stillat99:debug o botão salvar perde o nome digitado
/stillat99:models escolha quais outras IAs podem pegar passos de rotina
```

Uma tarefa pode ser uma frase, um link ou o número de um ticket: o que suas ferramentas MCP ou o `gh`
conseguirem ler. Ele responde no seu idioma; a barra e as perguntas do plugin são em inglês. Roda dentro
de um repositório git e nunca faz commit.

## Veja uma tarefa rodando

Uma sessão real, gravada do pedido até o fim. A reprodução é mais rápida; o relógio da imagem é o real.

<img src="assets/run.pt-BR.svg" width="100%" alt="Uma execução gravada do stillat99: a barra em cada estado por que passou, terminando em 100%.">

O pedido, resumido, num repositório descartável: *crie quatro funções de dinheiro, `tax`, `installments`,
`points` e `summary`, cada uma num arquivo em `src/` com seu próprio teste em `test/`.*

**Um plano que você aprova antes de qualquer linha mudar**, com quem faz o quê (o aviso dessa execução, em inglês porque o
plugin escreve em inglês; a lista de arquivos foi omitida e as linhas longas, cortadas):

```
Approve this plan?

Steps:
1. [haiku · high] Create src/tax.js exporting `tax(cents)` and src/points.js …
2. [opus · high] Create src/installments.js exporting `installments(cents, n)` …
3. [haiku · high] Create src/summary.js exporting `summary(cents, n)` …

Team:
- tester · opus · high · writes the tests first, from the criteria
- round 1 (3 at the same time):
    step 1 · worker · haiku · high · src/tax.js, src/points.js
    step 2 · worker · opus · high · src/installments.js
    step 3 · worker · haiku · high · src/summary.js
- up to 5 at once. A failed step is tried again one level up, then goes back …
- reviewer · sonnet · high

Done when:
1. tax(cents) in src/tax.js returns 8% of cents, rounded using percentOf
2. installments(cents, n) in src/installments.js returns n parts that add up …
3. points(cents) in src/points.js returns one point per full 1000 cents
4. summary(cents, n) in src/summary.js returns {tax, total, installments, points} …
5. Each of the four helpers has its own test file under test/ and npm test passes
```

**Quem trabalhou**, no relatório final da mesma execução:

| Agente | Modelo e esforço | Trabalho |
|---|---|---|
| tester | Opus, alto | os testes, antes de qualquer código |
| worker | Haiku, alto | `tax`, `points` |
| worker | Opus, alto | `installments` |
| worker | Haiku, alto | `summary` |
| reviewer | Sonnet, alto | a revisão do diff |

Do pedido aos 100% levou 1 min 44 s, com 20 testes passando. Os agentes custaram cerca de US$ 0,32,
estimado a preço de API. O relatório também disse o que ninguém tinha pedido: o `installments` não confere
o `n`, então `n = 0` perde o valor. Ele deixou como estava e avisou.

## O número

A porcentagem não fica guardada em lugar nenhum. Ela é calculada, a cada vez, a partir do que aconteceu.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/number-dark.pt-BR.svg">
  <img src="assets/number-light.pt-BR.svg" width="100%" alt="O número, em escala: 100 células. Com prova ele passa por 10, 20, 70 e 85 e chega a 100. Com uma coisa sem prova a última célula fica vazia e ele para em 99.">
</picture>

| Chega em | O que precisou acontecer |
|---|---|
| 10% | o plano foi escrito |
| 20% | **você** aprovou |
| 20 a 70% | passos do plano feitos; com agentes, um passo só conta se os arquivos dele mudaram de fato |
| 85% | os comandos de build, tipos e testes passam, e a reprodução também, se for um bug |
| 100% | um modelo separado, que não escreveu a mudança, confirma todos os critérios e não aponta nada que bloqueie |

Mede trabalho concluído, não tempo restante. Se a verificação encontra um problema, a barra mostra quantos
critérios já foram atendidos (por exemplo 92%) e a tarefa volta para a correção.

### Cinco jeitos de terminar em 99

Algumas tarefas acabam e ainda assim faltam provas. A barra fecha em 99 e diz qual prova faltou, com
estas palavras:

| A barra diz | O que faltou |
|---|---|
| `done, no automatic checks` | o projeto não tem nenhum comando que verifique algo |
| `done, bug never reproduced` | corrigir um bug que ninguém viu falhar não prova nada |
| `done, tests not proven` | os testes passavam antes de o código existir, o comando de teste nunca os rodou, ou o testador não terminou |
| `done, some criteria untested` | uma coisa que você pediu não tem teste por trás |
| `done, old failures remain` | seu lint ou seus testes já estavam quebrados antes, e continuam |

Apagar ou pular uma checagem do testador reprova a verificação. Editar código depois de uma checagem
descarta aquela prova. Depois de duas correções sem sucesso, a tarefa bloqueia até você liberar.

## A equipe

Quem dispara os agentes e escolhe o modelo de cada um é o plugin, não o modelo.

| Agente | Quando roda | Modelo |
|---|---|---|
| **scout** | achar onde a mudança mora; até 3 de uma vez | Haiku |
| **tester** | antes de qualquer código: escreve testes a partir dos seus critérios | Sonnet; Opus em arquivo sensível |
| **worker** | um por passo do plano, até 5 ao mesmo tempo; um passo começa assim que outro termina | por dificuldade, abaixo |
| **reviewer** | 3 ou mais arquivos de código, um passo difícil ou arquivo sensível | Sonnet, esforço alto; duas passagens em Opus se sensível |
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

### Outras IAs nos passos de rotina

De fábrica todo worker é Claude. Se você registrar outros modelos, o Claude pode entregar a eles os passos de
rotina enquanto planeja e revisa: **Codex**, **OpenCode** (incluindo o OpenCode Go) e **Ollama**, lado a lado
com os workers Claude. Nada muda até você configurar, e nada é enviado antes de você aprovar um plano.

O `/stillat99:models` configura por conversa, ou escreva o arquivo você mesmo: `~/.claude/stillat99.json` para
todos os projetos, `.stillat99/models.json` para um só (pode ir para o git).

```json
{
  "models": {
    "codex": { "provider": "codex", "model": "gpt-6-luna", "effort": "medium", "goodFor": "refactor de rotina", "strength": 2, "parallel": 2 },
    "kimi":  { "provider": "opencode", "model": "opencode-go/kimi-k3", "goodFor": "textos e docs", "strength": 1 }
  },
  "rules": [
    { "when": { "type": ["docs"], "level": ["trivial", "easy"], "paths": ["docs/**"] }, "use": "kimi", "must": true }
  ],
  "never": ["src/billing/**"],
  "parallel": 4
}
```

- **Regras** casam por tipo de trabalho, dificuldade ou pasta, e são obrigatórias (`must`) ou preferência que o
  Claude pode trocar dizendo o motivo. Peça na conversa ("usa o Codex nisso") e o passo vai para ele.
- **Ordem de peso:** proibições, depois o que você pede na conversa, depois as regras do projeto, depois as
  suas regras globais, depois a escolha do Claude. Sem regra, o Claude decide. O arquivo do projeto não
  derruba uma proibição global.
- **O plano mostra**, por passo, o modelo, o motivo, qual provedor recebe o código e o que acontece se
  falhar. Você escolhe `Approve`, `Approve, Claude only` ou `Change it`.
- **Um passo que falha sobe**: um modelo externo mais forte, se houver, depois o Claude um nível acima, depois
  a sessão principal. Vale também quando a revisão reprova a mudança.
- **O relatório** diz qual modelo fez cada passo, quanto tempo levou, o custo quando o provedor informa (o
  Codex informa só tokens) e o que foi refeito.

O modelo externo trabalha numa **cópia** do projeto, com git próprio, então não consegue fazer commit no seu.
A cópia não leva credenciais (`.env`, chaves, `.npmrc`...), arquivos sensíveis, o que você proibiu nem arquivo
que pareça ter uma chave. Só voltam mudanças nos arquivos do próprio passo, em forma de patch, e **o Claude
revisa antes de ele entrar no seu projeto**. Os arquivos do testador nunca voltam. A prova continua a mesma:
`check` e `verify` rodam no projeto real, então o número exige a mesma evidência de antes. O
[SECURITY.md](SECURITY.md) diz o que isso não protege.

## O que ele nunca faz

- **Commit ou push.** O seu histórico é seu. Um modelo externo nem chega a vê-lo.
- **Mandar código a outro provedor sem pedir.** O plano diz quem recebe, e nada sai antes do seu sim.
- **Deixar um agente escrever fora dos arquivos dele.** O worker só escreve nos arquivos do passo; o
  testador, só em testes. Comando de shell que escreve arquivo é recusado para os dois.
- **Rodar um comando que você não aprovou.** Os comandos de verificação só rodam depois que você aprova
  aquela lista exata.
- **Culpar você pelo que já estava quebrado.** As verificações rodam uma vez antes de qualquer mudança.
  Falha antiga não bloqueia; só linha de erro nova.
- **Encher seu contexto de ruído.** Saída longa de comando é cortada no que importa e fica pesquisável
  num índice SQLite local.
- **Esquecer.** Uma tarefa fechada deixa até três linhas para a próxima que mexer no mesmo lugar.

<details>
<summary><b>Mais detalhes</b></summary>

<br>

**Bugs.** O `/stillat99:debug` proíbe correção antes de se saber a causa. Exige um comando que falha por
causa do bug, rodado e visto falhando antes da primeira edição; o mesmo comando precisa passar depois. Sem
isso, a tarefa para em 99.

**Comandos de verificação** são detectados nos manifestos (`package.json`, `Cargo.toml`, `go.mod`,
`pom.xml`, `gradlew`, `pyproject.toml`) ou lidos de `.stillat99/checks.json`. Um script `quality:check`
substitui o `lint`. Depois de aprovados, rodam pelo `sh` **sem novo pedido de permissão**, e uma lista
alterada é perguntada de novo. Aprovar `npm run test` aprova o que esse script fizer, então leia-o em
repositórios em que você não confia. Você pode versionar o `.stillat99/checks.json` para dividir a lista
com o time.

**Saída curta.** Comandos de leitura (`cat`, `rg`, `git diff`...) nunca são cortados. Um comando que falhou
fica como está, exceto que uma checagem que falhou é indexada inteira. Precisa de um `sqlite3` com FTS5.

**Estado** fica no armazenamento do plugin, fora do repositório, então editar arquivos não mexe no número.
O `.stillat99/task.md` é uma cópia legível, e o plugin já mantém os próprios arquivos de estado fora do git.

**Regras de revisão** para TypeScript, React Native, Rust, backend e arquivos de interface só são dadas ao
modelo de verificação quando o diff toca esse tipo de arquivo.

**A barra** é âmbar enquanto trabalha, vermelha quando uma checagem falhou ou a tarefa está bloqueada, e
verde só em 100.

</details>

## Em que pé está

O stillat99 é novo, e esta página não afirma que ele é mais barato ou mais rápido que nada. A única
comparação lado a lado até agora, numa tarefa pequena contra outro orquestrador, deu empate: a mesma nota
nos testes escondidos, custo e tempo parecidos. A versão 0.9.0 contra a 0.8.0, uma execução de cada no
mesmo pedido: 71 s e US$ 0,27 contra 87 s e US$ 0,30, as duas em 100%. Uma execução de cada é ruído, não
prova. O que ele oferece é mais estreito: **o número não pode ser inflado na conversa.**

Arestas conhecidas:

- Às vezes o modelo escreve o plano no chat e para. Responda "registre o plano".
- Uma dependência que o plano esquece de declarar pode desperdiçar um worker.
- Uma tarefa por repositório de cada vez, e diffs acima de 150 mil caracteres precisam ser divididos.

## Requisitos

Claude Code 2.1.287 ou mais novo · um repositório git · macOS ou Linux

## Contribuir

Relato de problema em tarefa real é o mais útil que você pode mandar. Veja
[CONTRIBUTING.md](CONTRIBUTING.md), [CHANGELOG.md](CHANGELOG.md) e [SECURITY.md](SECURITY.md). A identidade
visual do projeto, e como refazê-la, está em [assets/BRAND.md](assets/BRAND.md).

## Licença

[MIT](LICENSE) © Luis Peixoto

<br>

<img src="assets/closing.pt-BR.svg" width="100%" alt="100, conquistado, não digitado.">
