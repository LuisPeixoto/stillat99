export type Level = 'trivial' | 'easy' | 'normal' | 'hard'
export type Item = {
  text: string
  done: boolean
  level: Level
  files: string[]
  /** What exploring already found for this step (paths, patterns to copy), so its agent need not search again. */
  context: string
  /** Numbers (from 1) of the steps that must finish first. */
  after: number[]
  attempts: number
}
/** An agent that ran, for the person to see who did what. */
export type Member = {
  role: string
  model: string
  /** How hard it was asked to think. */
  effort?: string
  what: string
  seconds: number
  ok: boolean
  /** Estimated US dollars at API prices; absent when the engine did not report it. */
  cost?: number
}
export type CheckRun = {
  command: string
  ok: boolean
  tail: string
  /** Error lines of a failed run, counted, to compare with another run. */
  errors?: Record<string, number>
  /** Failed, but with nothing it did not already fail with before the change. */
  isOld?: boolean
}
/** Per command run before any code changed: its error lines, or null when it passed. */
export type Baseline = Record<string, Record<string, number> | null>
export type Verdict = {
  criteria: { n: number; met: boolean; evidence: string }[]
  blocking: string[]
  outOfScope: string[]
  notes: string[]
}
/** A closed task, kept to inform later ones. */
export type Past = { date: string; request: string; files: string[]; hard: string[] }
/** What the tester agent left behind. */
export type Tests = {
  files: string[]
  /** Of those files as the tester left them, so later edits show. */
  hash: string
  /** How much they checked then, so weakening shows. */
  weight?: { checks: number; skips: number }
  /** Criteria with no test and no reason given. */
  missing: number[]
  untestable: string[]
  /** Did a check fail before the code was written? null: not run. */
  isRed: boolean | null
  /** Why there is no independent test, when there is none. */
  problem: string
}
export type Task = {
  kind: 'change' | 'bug'
  /** A command that failed before the fix; it must pass after it. */
  repro: { command: string; tail: string } | null
  /** What went wrong on the way, for the next task that comes near. */
  hard: string[]
  team: Member[]
  tests: Tests | null
  baseline: Baseline
  /** The plan was already sent back once to be split further; it is never sent back twice. */
  wasSplitAsked: boolean
  request: string
  baseSha: string
  dirtyAtStart: string[]
  startFingerprint: string
  criteria: string[]
  files: string[]
  items: Item[]
  isPlanned: boolean
  isApproved: boolean
  isClosed: boolean
  checks: { runs: CheckRun[]; passed: boolean; isSkipped: boolean; fingerprint: string } | null
  review: { verdict: Verdict; passed: boolean; fingerprint: string } | null
  fails: { checks: number; review: number }
  note: string
}

declare module 'claude-code' {
  interface PluginState {
    stillat99: { task: Task | null; isEngaged: boolean }
  }
}
