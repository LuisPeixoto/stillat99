# Contributing

Thank you for looking. The most useful contribution is a report from a real task: what you asked,
where the bar stopped, and what you expected.

## Working on the plugin

```bash
git clone https://github.com/LuisPeixoto/stillat99
cd stillat99
claude plugin test .
claude plugin validate .
```

Try your change in a session without installing it:

```bash
claude --plugin-dir /path/to/stillat99
```

## Rules of the house

- **The number must stay honest.** A change that lets the bar rise without evidence will not be merged.
- Every behavior change comes with a test: in `hooks/register.test.tsx` for the tool, in `hooks/external.test.ts` for
  the configuration and the outside-model rules.
- Anything that can send code to another provider must leave out what the copy leaves out today, and say so
  to the person before it runs. A change there needs a test that shows the file is not in the copy.
- Commit messages follow [Conventional Commits](https://www.conventionalcommits.org/).
- One purpose per pull request.

## Where things are

| Path | What it holds |
|---|---|
| `hooks/register.tsx` | the tool, the gates, the agents and the hooks |
| `hooks/core.ts` | the percentage, check detection, failure comparison |
| `hooks/team.ts` | models, waves of work, fences, agent prompts, who tries each step |
| `hooks/external.ts` | outside models: configuration, priority, how each program is called and read |
| `hooks/copy.ts`, `hooks/shell.ts` | the copy given to an outside model, its patch, and the git helpers |
| `hooks/search.ts`, `hooks/trim.ts` | short output and the local index |
| `agents/`, `skills/` | agent definitions and the commands (`start`, `debug`, `models`) |
