<p align="center">
  <img src="assets/hero.svg" width="100%" alt="stillat99. 99% is not done: the completion percentage comes from evidence, not from the model.">
</p>

<p align="center">
  <a href="https://github.com/LuisPeixoto/stillat99/actions/workflows/ci.yml"><img alt="CI" src="https://img.shields.io/github/actions/workflow/status/LuisPeixoto/stillat99/ci.yml?branch=main&style=flat-square&label=ci&labelColor=1A1208&color=3FB950"></a>
  <a href="https://github.com/LuisPeixoto/stillat99/releases"><img alt="Release" src="https://img.shields.io/github/v/release/LuisPeixoto/stillat99?style=flat-square&labelColor=1A1208&color=F2A93B"></a>
  <img alt="Claude Code 2.1.287 or later" src="https://img.shields.io/badge/claude_code-%E2%89%A5_2.1.287-F2A93B?style=flat-square&labelColor=1A1208">
  <img alt="macOS and Linux" src="https://img.shields.io/badge/macOS_%C2%B7_Linux-F2A93B?style=flat-square&labelColor=1A1208">
  <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-F2A93B?style=flat-square&labelColor=1A1208"></a>
</p>

<h3 align="center">Your agent says "done". Is it?</h3>

<p align="center">
  stillat99 runs one task from request to proof, with a team of agents,<br>
  and shows a completion percentage that the model cannot type in.
</p>

<p align="center">
  <a href="https://stillat99.luispeixoto.dev">Website</a> &nbsp;·&nbsp;
  <a href="#install">Install</a> &nbsp;·&nbsp;
  <a href="#watch-a-task-run">Watch it run</a> &nbsp;·&nbsp;
  <a href="#the-number">The number</a> &nbsp;·&nbsp;
  <a href="#the-team">The team</a> &nbsp;·&nbsp;
  <a href="#where-it-stands">Where it stands</a> &nbsp;·&nbsp;
  <a href="README.pt-BR.md">Português</a>
</p>

<br>

## Why

"Done, everything works" costs a model nothing to write. Then you open the diff: a criterion was
skipped, a test was loosened, the lint was never run.

stillat99 replaces the claim with a number computed from things that happened: **a plan you approved,
tests that failed before the code and pass after it, your own build commands, and a second model that
did not write the change.** Without all of that the bar stops short, and tells you why.

## Install

At the prompt of a Claude Code terminal session:

```
/plugin install stillat99 --marketplace LuisPeixoto/stillat99
```

Answer `y` to add the marketplace, choose a scope, then give it a task:

```
/stillat99:start add a discount to the package price on the product card
/stillat99:debug the save button loses the typed name
/stillat99:models choose which other AIs may take routine steps
```

A task can be a sentence, a link or a ticket key: whatever your MCP tools or `gh` can read. It runs
inside a git repository and never commits.

## Watch a task run

One real session, recorded from the request to the end. The replay is faster; the clock in the picture
is the real one.

<img src="assets/run.svg" width="100%" alt="A recorded stillat99 run: the bar through every state it went through, ending at 100%.">

The request, shortened, in a throwaway repository: *add four money helpers, `tax`, `installments`,
`points` and `summary`, each in its own file under `src/` with its own test under `test/`.*

**A plan you approve before a single line changes**, with who does what (the prompt of that run; the list of
files is left out and long lines are cut):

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

**Who worked**, from the closing report of the same run:

| Agent | Model and effort | Work |
|---|---|---|
| tester | Opus, high | the tests, before any code |
| worker | Haiku, high | `tax`, `points` |
| worker | Opus, high | `installments` |
| worker | Haiku, high | `summary` |
| reviewer | Sonnet, high | the review of the diff |

From the request to 100% took 1 min 44 s, with 20 tests passing. The agents cost about US$ 0.32,
estimated at API prices. The report also said what nobody had asked for: `installments` does not check
`n`, so `n = 0` loses the amount. It left that as it was and said so.

## The number

The percentage is not stored anywhere. It is computed, each time, from what has happened.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/number-dark.svg">
  <img src="assets/number-light.svg" width="100%" alt="The number, to scale: 100 cells. With proof it passes 10, 20, 70 and 85 and reaches 100. With one thing unproven the last cell stays empty and it stops at 99.">
</picture>

| Reached | What had to happen |
|---|---|
| 10% | the plan is written |
| 20% | **you** approved it |
| 20 to 70% | plan steps are done; with agents, a step counts only if its files really changed |
| 85% | your build, type and test commands pass, and the reproduction too if it is a bug |
| 100% | a separate model, which did not write the change, finds every criterion met and nothing blocking |

It measures finished work, not time left. If verification finds a problem, the bar shows how many
criteria are met so far (for example 92%) and the task goes back to fixing.

### Five ways to end at 99

Some tasks finish and still lack proof. The bar closes at 99 and says which proof is missing, in these
words:

| The bar says | What was missing |
|---|---|
| `done, no automatic checks` | the project has no command that checks anything |
| `done, bug never reproduced` | a fix for a bug nobody saw failing proves nothing |
| `done, tests not proven` | the tests passed before the code existed, the test command never ran them, or the tester could not finish |
| `done, some criteria untested` | one thing you asked for has no test behind it |
| `done, old failures remain` | your lint or tests were already broken before, and still are |

Removing or skipping one of the tester's checks fails verification. Editing code after a check throws
that evidence away. After two failed fixes the task blocks until you allow more.

## The team

The plugin, not the model, starts the agents and picks each one's model.

| Agent | When it runs | Model |
|---|---|---|
| **scout** | finding where a change belongs; up to 3 at once | Haiku |
| **tester** | before any code: writes tests from your criteria | Sonnet; Opus on sensitive files |
| **worker** | one per plan step, up to 5 at once; a step starts the moment one ends | by difficulty, below |
| **reviewer** | 3 or more code files, a hard step, or sensitive files | Sonnet, high effort; two Opus passes if sensitive |
| **architect** | a design decision with several reasonable answers | Opus, high effort |

A worker's **model and effort** come from the step's level. Each failure moves the step one rung up, and
Haiku thinks harder before the model changes:

| Level | For | Starts on |
|---|---|---|
| `trivial` | a text, a constant, a rename | Haiku, low effort |
| `easy` | follows a pattern that already exists | Haiku, high effort |
| `normal` | ordinary logic | Sonnet, medium effort |
| `hard`, or a sensitive file | concurrency, money, security | Opus, high effort |

A plan that puts more than three files in one step, or lists steps with no files, is sent back **once**
to be split, because steps with no file in common run side by side. A plan of one small step is done
without workers: an agent for it would cost more than it saves. A worker that only lacks the code of
another step says so, waits for it and loses no attempt. "Sensitive" means a whole word of the path,
such as `auth`, `payment` or `migration`.

### Other AIs on routine steps

Out of the box every worker is Claude. If you register other models, Claude can hand them the routine steps
while it plans and reviews: **Codex**, **OpenCode** (including OpenCode Go) and **Ollama**, side by side with
the Claude workers. Nothing changes until you do, and nothing is sent anywhere before you approve a plan.

`/stillat99:models` sets it up by conversation, or write the file yourself: `~/.claude/stillat99.json` for every
project, `.stillat99/models.json` for one (it can be committed).

```json
{
  "models": {
    "codex": { "provider": "codex", "model": "gpt-6-luna", "effort": "medium", "goodFor": "routine refactors", "strength": 2, "parallel": 2 },
    "kimi":  { "provider": "opencode", "model": "opencode-go/kimi-k3", "goodFor": "texts and docs", "strength": 1 }
  },
  "rules": [
    { "when": { "type": ["docs"], "level": ["trivial", "easy"], "paths": ["docs/**"] }, "use": "kimi", "must": true }
  ],
  "never": ["src/billing/**"],
  "parallel": 4
}
```

- **Rules** match by kind of work, difficulty or folder, and are required (`must`) or a preference Claude may
  override by saying why. Ask in chat ("use Codex for this") and that step goes to it.
- **Order of weight:** bans, then what you ask in chat, then the project's rules, then your global rules, then
  Claude's choice. With no rule, Claude decides. The project file cannot lift a global ban.
- **The plan shows**, for each step, the model, why, which provider gets the code, and what happens if it
  fails. You choose `Approve`, `Approve, Claude only` or `Change it`.
- **A failed step climbs**: a stronger outside model if there is one, then Claude one level up, then the main
  session. The same happens when the review turns the change down.
- **The report** says which model did each step, how long, the cost when the provider reports it (Codex
  reports tokens only), and what was done again.

The outside model works on a **copy** of the project, with its own git, so it cannot commit to yours. The copy
leaves out credentials (`.env`, keys, `.npmrc`...), sensitive files, your bans, and any file that looks like it
holds a key. Only changes to the step's own files come back, as a patch, and **Claude reviews it before it
enters your project**. The tester's files never come back. The proof stays the same: `check` and `verify` run
on your real project, so the number needs the same evidence as before. See [SECURITY.md](SECURITY.md) for what
this does not protect.

## What it will never do

- **Commit or push.** Your history is yours. An outside model never even sees it.
- **Send code to another provider unasked.** The plan names who gets it, and nothing leaves before you say yes.
- **Let an agent write outside its files.** A worker can only write the files of its step; the tester,
  only test files. Shell commands that write files are refused to both.
- **Run a command you did not approve.** Check commands run only after you approve that exact list.
- **Blame you for what was already broken.** Checks run once before any change. Old failures do not
  block; only new error lines do.
- **Fill your context with noise.** Long command output is cut to what matters and kept searchable in
  a local SQLite index.
- **Forget.** A closed task leaves up to three lines for the next one that touches the same ground.

<details>
<summary><b>More detail</b></summary>

<br>

**Bugs.** `/stillat99:debug` forbids a fix before the cause is known. It needs a command that fails
because of the bug, run and seen failing before the first edit; the same command must pass afterwards.
Without that, the task stops at 99.

**Check commands** are detected from your manifests (`package.json`, `Cargo.toml`, `go.mod`, `pom.xml`,
`gradlew`, `pyproject.toml`), or read from `.stillat99/checks.json`. A `quality:check` script replaces
`lint`. They run through `sh` **without a further permission prompt** once approved, and a changed list
is asked about again. Approving `npm run test` approves whatever that script does, so read it in
repositories you do not trust. You can commit `.stillat99/checks.json` to share the list with your team.

**Short output.** Reading commands (`cat`, `rg`, `git diff`...) are never cut. A failed command is left
as it is, except that a failed check is indexed whole. Needs a `sqlite3` with FTS5.

**State** lives in the plugin's own store, outside the repository, so editing files cannot move the
number. `.stillat99/task.md` is a readable copy, and the plugin already keeps its own state files out
of git.

**Review rules** for TypeScript, React Native, Rust, backend and interface files are given to the
verification model only when the diff touches those files.

**The bar** is amber while it works, red when a check failed or the task is blocked, green only at 100.

</details>

## Where it stands

stillat99 is young, and this page does not claim it is cheaper or faster than anything. The one
side-by-side run so far, on a small task against another orchestrator, ended even: the same hidden test
score, similar cost and time. Version 0.9.0 against 0.8.0, one run each of the same request: 71 s and
US$ 0.27 against 87 s and US$ 0.30, both at 100%. One run each is noise, not proof. What it offers is
narrower: **the number cannot be talked up.**

Known rough edges:

- Sometimes the model writes the plan in chat and stops. Answer "register the plan".
- A dependency the plan forgets to state can waste a worker run.
- One task per repository at a time, and diffs over 150,000 characters must be split.

## Requirements

Claude Code 2.1.287 or later · a git repository · macOS or Linux

## Contributing

Bug reports from real tasks are the most useful thing you can send. See
[CONTRIBUTING.md](CONTRIBUTING.md), [CHANGELOG.md](CHANGELOG.md) and [SECURITY.md](SECURITY.md). The
look of the project, and how to rebuild it, is in [assets/BRAND.md](assets/BRAND.md).

## License

[MIT](LICENSE) © Luis Peixoto

<br>

<img src="assets/closing.svg" width="100%" alt="100, earned, not typed.">
