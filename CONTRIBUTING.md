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
- Every behavior change comes with a test in `hooks/register.test.tsx`.
- Commit messages follow [Conventional Commits](https://www.conventionalcommits.org/).
- One purpose per pull request.

## Where things are

| Path | What it holds |
|---|---|
| `hooks/register.tsx` | the tool, the gates, the agents and the hooks |
| `hooks/core.ts` | the percentage, check detection, failure comparison |
| `hooks/team.ts` | models, waves of work, fences, agent prompts |
| `hooks/search.ts`, `hooks/trim.ts` | short output and the local index |
| `agents/`, `skills/` | agent definitions and the two commands |
