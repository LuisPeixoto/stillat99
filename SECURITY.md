# Security

stillat99 runs your project's check commands on your machine, after you approve the list.

## Outside models

Only if you register them (see the README). What the plugin does, and what it does not:

- **Nothing is sent before you approve a plan** that names the providers receiving code. `Approve, Claude only`
  sends nothing. The configuration holds names, never commands, so a cloned repository cannot run anything
  through `.stillat99/models.json`. A file that does not read cleanly refuses the plan instead of being ignored.
- **The outside model gets a copy**, not your repository: no `.git`, no symbolic links, and without files that
  look like credentials (`.env*`, `*.pem`, `*.key`, `.npmrc`, `.netrc`...), sensitive files (login, payment,
  security, migrations), files you listed in `never`, and files where a search finds something shaped like a key.
  A step whose own files would be left out is not delegated.
- **What comes back is a patch**, only for the step's own files, never the tester's. A patch with a link, an
  executable or a binary is refused. Claude reviews it before it is applied, and if the review cannot be read,
  it is not applied. The outside model never commits.
- **The proof does not change.** `check` and `verify` run on your project, by Claude.

What this does **not** protect:

- The request, the done-when list and each step's text go to the provider along with the files of the step.
- **Codex can read other files on your computer.** Its sandbox stops writes outside the copy and network use,
  but the installed version does not let a profile limit reads. OpenCode is run with every other path denied.
  Keep that in mind before approving Codex on a machine with secrets outside the repository.
- A key that is not in a recognisable shape, inside a file that is not named like a credentials file, is not
  found. Put such files in `never`.
- The copy has no `node_modules` or build output, so an outside model usually cannot run your tests.
- A run lasts at most 10 minutes and cannot be interrupted before then.
- An Ollama model named `cloud` runs on Ollama's servers and is treated as remote; the others stay on your computer.

## Reporting a problem

Please do not open a public issue. Use **Security → Report a vulnerability** on this repository, which
opens a private report to the maintainer.

Of particular interest: a command running without approval, an agent writing outside its files, code or a
file that should have stayed out of an outside model's copy, or content from a repository or ticket being
followed as an instruction.

Only the latest version receives fixes.
