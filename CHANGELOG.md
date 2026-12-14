# Changelog

All notable changes to this project. The format follows [Keep a Changelog](https://keepachangelog.com/),
and versions follow [Semantic Versioning](https://semver.org/).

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
