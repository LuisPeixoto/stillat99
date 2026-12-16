---
name: models
description: Choose which outside models (Codex, OpenCode, Ollama) may take routine steps, and set the rules, bans and limits.
argument-hint: <what to set up, optional>
disable-model-invocation: true
---

# stillat99: models

Request: $ARGUMENTS

Load the tool once: `ToolSearch` with `select:mcp__stillat99__task`. If it does not exist, say that
stillat99 needs a Claude Code version with mods (2.1.287 or later) and stop.

Reply in the person's language. This only writes configuration files; it never starts a task.

1. Call `models`. It shows the two files (global and this project's), what is registered and whether each
   model is ready, the rules, the bans, and which programs this computer has (Codex, OpenCode with its
   providers, Ollama). A line that starts with `PROBLEM` means a file does not read cleanly: fix that first.
2. Ask the person, one question at a time and only what the report cannot answer:
   - which models to register, and what each is good for (a short sentence) and how strong it is (a number:
     1 to 5, higher is stronger; a failed step moves to the next stronger one, then to Claude);
   - rules by situation: the kind of work, the difficulty, or a folder or file; and for each, whether it is
     **required** (`must`: Claude cannot change it) or a **preference** (Claude may choose otherwise and says why);
   - folders and files that must never be sent out (`never`), and how many steps may run at once, in total
     and per model;
   - whether it is for every project (global file) or only this one (the project file, which can be committed).
3. Write the file with the Write tool at the path `models` reported. Never put commands in it: a model is a
   name, a provider and a model id.

```json
{
  "models": {
    "codex": { "provider": "codex", "model": "gpt-6-luna", "effort": "medium", "goodFor": "routine and mechanical refactors", "strength": 2, "parallel": 2 },
    "kimi":  { "provider": "opencode", "model": "opencode-go/kimi-k3", "goodFor": "texts and docs", "strength": 1 },
    "local": { "provider": "ollama", "model": "qwen3:1.7b", "strength": 1 }
  },
  "rules": [
    { "when": { "type": ["docs"], "level": ["trivial", "easy"], "paths": ["docs/**"] }, "use": "kimi", "must": true }
  ],
  "never": ["src/billing/**"],
  "parallel": 4
}
```

   - `provider` is `codex`, `opencode` or `ollama`. For `opencode` the model id is `provider/model`, as
     `opencode models` lists it (OpenCode Go ones start with `opencode-go/`). Ollama runs through OpenCode
     and must be running; a model name with `cloud` in it runs on Ollama's servers and is treated as remote.
   - `effort` (optional): `low`, `medium` or `high`. `parallel` (optional) caps that model; the top-level
     `parallel` caps all of them (up to 10).
   - `rules[].when` may have `type`, `level` (`trivial`, `easy`, `normal`, `hard`) and `paths` (relative
     globs). All its parts must match. `use` is a registered name, or `claude`, `haiku`, `sonnet`, `opus`.
   - Bans win over everything. Sensitive files (login, payment, security, migrations), credentials and files
     that look like they hold a key are never sent, whatever the rules say. The project file cannot lift a
     global ban.
4. Call `models` again to check it reads cleanly and that each model shows `ready`. If one is unavailable,
   say what the report says to do (log in, start Ollama, connect the provider); do not change the person's
   choice on your own.
5. Tell the person, in a few lines: what is set, that the plan will show who gets each step and where the code
   goes, and that nothing is sent anywhere until they approve a plan. Say that Codex cannot write outside its
   copy but can read other files on the computer, if a Codex model was registered.
