<p align="center">
  <img src="assets/hero.svg" width="100%" alt="stillat99: a progress bar that stays at 99 percent until there is proof">
</p>

<p align="center">
  <a href="https://github.com/LuisPeixoto/stillat99/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/LuisPeixoto/stillat99/actions/workflows/ci.yml/badge.svg"></a>
  <img alt="Claude Code 2.1.287 or later" src="https://img.shields.io/badge/Claude_Code-%E2%89%A5_2.1.287-f2a93b">
  <img alt="macOS and Linux" src="https://img.shields.io/badge/macOS_·_Linux-0d1117">
  <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-3fb950"></a>
</p>

<p align="center">
  <b>Your agent says "done". Is it?</b><br>
  stillat99 runs one task from request to proof, with a team of agents,<br>
  and shows a completion percentage that the model cannot type in.
</p>

<p align="center">
  <a href="#install">Install</a> ·
  <a href="#what-you-see">What you see</a> ·
  <a href="#how-a-task-runs">How it runs</a> ·
  <a href="#the-number">The number</a> ·
  <a href="#the-team">The team</a> ·
  <a href="README.pt-BR.md">Português</a>
</p>

---

## Why

"Done, everything works" costs a model nothing to write. Then you open the diff: a criterion was
skipped, a test was loosened, the lint was never run.

stillat99 replaces the claim with a number computed from things that happened: **a plan you
approved, tests that failed before the code and pass after it, your own build commands, and a second
model that did not write the change.** Without all of that, the bar stops short, and says why.

## Install

At the prompt of a Claude Code terminal session:

```
/plugin install stillat99 --marketplace LuisPeixoto/stillat99
```

Answer `y` to add the marketplace, choose a scope, and run your first task:

```
/stillat99:start add a discount to the package price on the product card
/stillat99:debug the save button loses the typed name
```

It takes a sentence, a link or a ticket key: whatever your MCP tools or `gh` can read.

## What you see

**A live bar above the prompt.** Amber while it works, red when it needs you, green only at 100.

```
stillat99 ▓▓▓▓▓▓▓░░░ 70% · checks failed (fix 1 of 2) · items 3/3
```

**A plan you approve before a single line changes**, with who does what:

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

**The bill of who worked**, at the end:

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

## How a task runs

<img src="assets/flow.svg" width="100%" alt="Plan, which you approve. Tester, whose tests must fail first. Workers, up to five at once. Checks, where only new errors count. Verify, by a model that did not write the code.">

## The number

| Reached | What had to happen |
|---|---|
| 10% | the plan is written |
| 20% | **you** approved it |
| 20 to 70% | plan steps done; with agents, a step counts only if its files really changed |
| 85% | your build, type and test commands pass, and the reproduction if it is a bug |
| 100% | a separate model, which saw only the diff and did not write it, finds every criterion met |

It measures finished work, not time left.

<img src="assets/at-99.svg" width="100%" alt="What keeps a task at 99: no test to run, a bug never seen failing, tests green too early, a criterion without a test, old failures, tests that are not independent">

Editing code after a check throws that evidence away. After two failed fixes the task blocks until
you allow more.

## The team

The plugin, not the model, starts the agents and picks each one's model.

| Agent | When it runs | Model |
|---|---|---|
| **scout** | finding where a change belongs, up to 3 at once | Haiku |
| **tester** | before any code: writes tests from your criteria | Sonnet; Opus for sensitive files |
| **worker** | one per plan step, up to five at once; a step starts the moment one ends | by difficulty, see below |
| **reviewer** | 3 or more code files, a hard step, or sensitive files | Sonnet, high effort; two Opus passes for sensitive files |
| **architect** | a design decision with several reasonable answers | Opus, high effort |

A worker's **model and effort** come from the step's level. Each failure moves the step one rung up,
and Haiku thinks harder before the model changes:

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

## Built to stay out of your way

- **It never commits or pushes.**
- **Agents are fenced.** A worker can only write the files of its step; the tester only test files.
- **Your commands, your approval.** Check commands run only after you approve that exact list.
- **Broken before is not your fault.** Checks run once before any change. Old failures do not block;
  only new error lines do.
- **Quieter context.** Long command output is cut to what matters and kept searchable in a local
  SQLite index.
- **It remembers.** A closed task leaves up to three lines for the next one that touches the same ground.

<details>
<summary><b>More detail</b></summary>

**Bugs.** A fix only reaches 100% if a command was seen failing before it and passing after it.

**Check commands** are detected from your manifests, or read from `.stillat99/checks.json`. A
`quality:check` script replaces `lint`. They run through `sh` **without a further permission
prompt** once approved, and a changed list is asked about again. Approving `npm run test` approves
whatever that script does, so read it in repositories you do not trust.

**Short output.** Reading commands (`cat`, `rg`, `git diff`...) are never cut. Failed commands are
left as they are, except that a failed check is indexed whole. Needs a `sqlite3` with FTS5.

**State** lives in the plugin's own store, outside the repository. `.stillat99/task.md` is a readable
copy; add `.stillat99/` to your `.gitignore`.

**Review rules** for TypeScript, React Native, Rust, backend and interface files are given to the
verification model only when the diff touches those files.

</details>

## Requirements

Claude Code 2.1.287 or later · a git repository · macOS or Linux

## Where it stands

stillat99 is young, and this page does not claim it is cheaper or faster than anything. The one
side-by-side run so far, on a small task against another orchestrator, ended even: the same hidden
test score, similar cost and time. Version 0.9.0 against 0.8.0, one run each of the same request: 71 s and
US$ 0.27 against 87 s and US$ 0.30, both at 100%. One run each is noise, not proof. What it offers is
narrower: **the number cannot be talked up.**

Known rough edges:

- Sometimes the model writes the plan in chat and stops. Answer "register the plan".
- A dependency the plan forgets to state can waste a worker run.
- One task per repository at a time, and diffs over 150,000 characters must be split.

## Contributing

Bug reports from real tasks are the most useful thing you can send. See
[CONTRIBUTING.md](CONTRIBUTING.md), [CHANGELOG.md](CHANGELOG.md) and [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE) © Luis Peixoto
