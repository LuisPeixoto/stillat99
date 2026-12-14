---
name: debug
description: Find the cause of a bug or slowness, prove it with a failing command, then fix it.
argument-hint: <symptom, error, link or ticket key>
disable-model-invocation: true
---

# stillat99: debug

Problem: $ARGUMENTS

Read `${CLAUDE_PLUGIN_ROOT}/skills/start/SKILL.md` and follow it as written, with this request,
`kind: "bug"` and its debug rules. In the final report, state the root cause in one sentence, with the
file and line, and the command that reproduced it.
