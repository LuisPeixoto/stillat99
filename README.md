# stillat99

> Your agent says "done". It's at 99% until proven.

A Claude Code plugin that runs one task end to end and shows a completion percentage above the prompt.
The number is computed from evidence; the model cannot type it in.

```
stillat99 ▓▓▓▓▓▓▓░░░ 70% · checks failed (fix 1 of 2) · items 3/3
```

Português: [README.pt-BR.md](README.pt-BR.md)

> Early version: it has not been benchmarked on real projects yet.

## Install

At the prompt of a Claude Code terminal session (2.1.287 or later):

```
/plugin install stillat99 --marketplace LuisPeixoto/stillat99
```

Answer `y` to add the marketplace, then choose a scope.

## Use

```
/stillat99:start add a save button to the client screen
/stillat99:debug the save button loses the typed name
```

## The team

The plugin, not the model, starts the agents and picks each one's model.

| Agent | When | Model |
|---|---|---|
| scout | looking for where a change belongs, up to 3 at once | Haiku |
| tester | always, before any code: writes the tests from your criteria; if it cannot, the task stops at 99% | Sonnet; Opus for sensitive files |
| worker | one per plan step, at the same time when steps share no file (up to 3) | by difficulty: Haiku, Sonnet, Opus; one up after a failure; Opus for sensitive files |
| reviewer | when 3 or more code files changed (tests not counted), a step was hard, or files are sensitive | Sonnet; two Opus passes for sensitive files |
| architect | a design decision with several reasonable answers | Opus |

A plan with one step is implemented without workers. A step counts only if its files really changed.
Workers can only write the files of their step, and the tester only test files.

## What it does beyond the number

- **Bugs:** the fix only reaches 100% if a command was seen failing before it and passing after it.
- **Short output:** long command output is cut to the start, the lines that mention trouble and the
  end. All of it goes into a SQLite FTS5 index (`.stillat99/index.db`), and the model searches it for
  the part it needs. Reading commands (`cat`, `rg`, `git diff`...) are never cut. Failed commands are
  left as they are, except that a failed check is indexed whole. Needs a `sqlite3` with FTS5.
- **Memory:** a closed task is recorded; a later task that shares words or files sees up to three lines.
- **Review rules** for TypeScript, React Native, Rust, backend and interface files go only to the
  verification model, and only when the diff touches those files.
- **After compaction** the summary is told a task is open, so it is not forgotten.

## The percentage

| Reached | When |
|---|---|
| 10% | the plan is written |
| 20% | **you** approve the plan |
| 20 to 70% | plan items are marked done (marked by the model) |
| 85% | your build, type and test commands pass, and the reproduction if it is a bug |
| 100% | a separate model, which saw only the diff, finds every criterion met |

These stop at 99%: a project with no check commands, a bug never reproduced, tests that pass before
the code exists or that the test command does not run, and a criterion with no test. Removing or
skipping one of the tester's checks fails verification. Editing code after a check throws that evidence away.

The checks also run once before any code changes. A command that already fails there only fails later
if it shows a new error line; the plan you approve names those commands, and the task stops at 99%.
After two failed fixes the task blocks until you allow more.

It measures finished steps, not time left.

## Requirements

- Claude Code 2.1.287 or later
- a git repository
- macOS or Linux (commands run through `sh`)

## What it runs on your machine

Check commands are detected from your manifests, or read from `.stillat99/checks.json` (a
`quality:check` script replaces `lint`). They run
**without a permission prompt**, and only after you approve that exact list. A changed list is asked
about again. Approving `npm run test` approves whatever that script does, so read it in repositories
you do not trust.

The task state lives in the plugin's own store, outside the repository. `.stillat99/task.md` is a
readable copy.

## Limits

- One task per repository at a time.
- Stopping with unproven changes is challenged once, not prevented.
- Diffs over 150,000 characters are not verified: split the task.

## Credits

Ideas, not code, from [superpowers](https://github.com/obra/superpowers) (debugging and verification
discipline), [claude-mem](https://github.com/thedotmack/claude-mem) (small index of past work first),
[context-mode](https://github.com/mksglu/context-mode) (keep large output out of the context) and
[impeccable](https://github.com/pbakaus/impeccable) (checking interfaces for missing states).

## License

MIT. See [LICENSE](LICENSE).
