# Changelog

All notable changes to this project. The format follows [Keep a Changelog](https://keepachangelog.com/),
and versions follow [Semantic Versioning](https://semver.org/).

## [0.9.2] - 2026-12-15

### Fixed
- An open task, such as one blocked after failed fixes, came back on the bar in every new session and after
  `/clear`, so its old number stayed there for good. A new session or a clear now starts without the bar.
  The task is still kept for the repository: the bar returns on resume, or when `start` or `status` is called.

## [0.9.1] - 2026-12-15

### Fixed
- The bar above the prompt kept the number of a finished task (for example 99% or 100%) over all the work
  that came after it. A closed task now leaves the bar at the next prompt. An open task stays.

### Changed
- The plan now shows the whole team before you approve it: the tester, every step with its model and effort,
  which steps run at the same time and which wait for another, and the reviewer. A plan of one step says so
  plainly, instead of showing nothing about agents. The same block comes back after approval and from `status`,
  and the model is asked to show it to you.

## [0.9.0] - 2026-12-15

### Added
- Each worker now has an effort as well as a model. A new `trivial` level starts on Haiku with low effort,
  `easy` on Haiku with high effort, `normal` on Sonnet with medium effort, `hard` on Opus with high effort.
  A failure moves the step one rung up. The tester and the reviewer have an effort too.
- A plan that puts more than three files in one step, or lists steps with no files, is sent back once to
  be split, before the person is asked.
- A step can carry `context`: what exploring already found, so its agent does not search again.
- The bill of agents shows effort and an estimated cost per agent and in total.

### Changed
- Steps run from a queue: one starts the moment another ends, instead of waiting for the slowest of its
  group. Up to five run at once, within what the session allows.
- A worker that only lacks the code of another step answers `BLOCKED: needs step N`, waits for that step and
  loses no attempt.

## [0.8.0] - 2026-12-14

### Added
- A visual identity: banner, diagrams, icon and a social card.
- The bar above the prompt is colored: amber while working, red when it needs you, green at 100%.
- Continuous integration on Linux and macOS, issue and pull request templates, contributor documents.

## [0.7.0] - 2026-12-14

### Fixed
- A project with old lint or test failures no longer stays at 70% forever. Checks run once before any
  change, and only new error lines fail afterwards; the task then stops at 99%.
- The "tests fail before the code" proof runs only the test commands.

### Changed
- A `quality:check` script replaces `lint` when check commands are detected.

## [0.6.0] - 2026-12-14

### Fixed
- Tests that pass before the code exists, tests the command does not run and criteria with no test now
  stop the task at 99%. Removing or skipping a tester's check fails verification.
- Agents can only write their own files.
- Review is no longer triggered by test files, and sensitive paths are matched by whole word.

## [0.5.0] - 2026-12-14

### Added
- First public version: plan approval, a tester agent that writes tests first, workers in parallel with
  a model chosen by difficulty, independent verification, short command output with local search, and
  memory of past tasks.
