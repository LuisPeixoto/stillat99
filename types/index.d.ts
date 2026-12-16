export type Level = 'trivial' | 'easy' | 'normal' | 'hard'
/** Who makes one attempt at a step: a Claude agent, or a model of another provider. */
export type Link =
  | { by: 'claude'; model: 'haiku' | 'sonnet' | 'opus'; effort: 'low' | 'medium' | 'high' }
  | {
      by: 'external'
      /** The name the person gave it in their configuration. */
      name: string
      provider: string
      model: string
      effort?: string
      /** Who receives the code, for the person to read. */
      where: string
      isRemote: boolean
      strength: number
    }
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
  /** What kind of work it is ("docs", "refactor"...), for the person's rules. */
  type: string
  /** A model the person asked for in the conversation. Beats every rule except a ban. */
  asked: string
  /** A model Claude picked for this step, and `why`. A preference of the person may be overridden only with a reason. */
  executor: string
  why: string
  /** Decided by code from the configuration, shown before approval. Empty: Claude agents by level. */
  chain: Link[]
  /** Why the last attempt was turned down, for the next one. */
  feedback: string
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
  /** Who received the code, for a model of another provider. */
  provider?: string
  tokens?: number
  /** Runs on this machine: nothing leaves it, and there is no bill. */
  isLocal?: boolean
  /** Why this attempt did not count. */
  problem?: string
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
  /** From the person's configuration when the plan was made. 0: no limit of their own. */
  limits: { total: number; models: Record<string, number> }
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
