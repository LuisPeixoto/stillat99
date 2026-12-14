import type { Task, Verdict } from '../types'

export const MAX_FIXES = 2

// Whole words of the path, so "tokenizer" and "author" do not count. Style and text files never do.
const SENSITIVE = new Set(
  ('auth authn authz authentication authorization login session sessions token tokens secret secrets password passwords ' +
    'passwd credential credentials permission permissions payment payments checkout billing crypto encrypt decrypt ' +
    'encryption migration migrations').split(' '),
)
const HARMLESS = /\.(css|scss|sass|less|svg|md|mdx|txt|png|jpe?g|gif|webp)$/i

const words = (path: string) => path.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z0-9]+/)

export const isSensitive = (paths: readonly string[]) =>
  paths.some(path => !HARMLESS.test(path) && words(path).some(word => SENSITIVE.has(word)))

export const isBlocked = (task: Task) => task.fails.checks > MAX_FIXES || task.fails.review > MAX_FIXES

const metCount = (task: Task) =>
  task.review ? new Set(task.review.verdict.criteria.filter(c => c.met).map(c => c.n)).size : 0

const isUnproven = (task: Task) => task.kind === 'bug' && !task.repro

const hasOldFailures = (task: Task) => !!task.checks?.runs?.some(run => run.isOld)

/** Derived from evidence only; nothing stores the number. */
export function percent(task: Task): number {
  if (!task.isPlanned) return 0
  if (!task.isApproved) return 10

  const done = task.items.filter(item => item.done).length
  const total = task.items.length
  if (done < total || total === 0) return 20 + Math.floor((50 * done) / Math.max(1, total))
  if (!task.checks?.passed) return 70

  // No checks, or a bug never seen failing, can never reach 100.
  const untrusted = !!task.tests?.problem || !!task.tests?.missing.length
  const checked = task.checks.isSkipped || isUnproven(task) || untrusted || hasOldFailures(task) ? 84 : 85
  if (!task.review) return checked
  if (task.review.passed) return checked + 15
  const share = Math.floor((15 * metCount(task)) / Math.max(1, task.criteria.length))

  return checked + Math.min(14, share)
}

export function status(task: Task): string {
  if (isBlocked(task)) return 'blocked, needs you'
  if (task.isClosed) {
    if (isUnproven(task)) return 'done, bug never reproduced'

    if (task.checks?.isSkipped) return 'done, no automatic checks'

    if (task.tests?.problem) return 'done, tests not proven'

    if (hasOldFailures(task)) return 'done, old failures remain'

    return task.tests?.missing.length ? 'done, some criteria untested' : 'done'
  }
  if (!task.isPlanned) return 'exploring'
  if (!task.isApproved) return 'waiting for your ok'
  if (task.checks && !task.checks.passed) return `checks failed (fix ${task.fails.checks} of ${MAX_FIXES})`
  if (task.items.some(item => !item.done)) return 'implementing'
  if (!task.checks) return 'needs checks'
  if (!task.review) return 'needs verification'
  const missing = task.criteria.length - metCount(task)
  if (missing > 0) return `${missing} ${missing === 1 ? 'criterion' : 'criteria'} missing`

  return 'review found problems'
}

export function barText(task: Task): string {
  const value = percent(task)
  const cells = Math.floor(value / 10)
  const done = task.items.filter(item => item.done).length
  const items = task.items.length > 0 ? ` · items ${done}/${task.items.length}` : ''
  const note = task.note ? ` · ${task.note}` : ''

  return `stillat99 ${'▓'.repeat(cells)}${'░'.repeat(10 - cells)} ${value}% · ${status(task)}${items}${note}`
}

const FAILURE = /error|fail|✖|✘|✕|●|panic/i
// Code frames, console noise and summary counts change between runs without meaning a new failure.
const NOISE = /^\s*>?\s*\d*\s*\||● Console|console\.(error|warn|log)|^\s*(Tests|Test Suites|Snapshots):|✖ \d+ problems?/

/** Numbers are dropped, so an old error that only moved to another line still matches. */
export function errorLines(output: string): Record<string, number> {
  const found: Record<string, number> = {}
  for (const line of output.replace(/\x1b\[[0-9;]*m/g, '').split('\n')) {
    if (!FAILURE.test(line) || NOISE.test(line)) continue
    const key = line.replace(/\d+/g, '#').trim()
    found[key] = (found[key] ?? 0) + 1
  }

  return found
}

/** With no error line to compare, a failure is never taken for an old one. */
export const isOldFailure = (before: Record<string, number> | null | undefined, after: Record<string, number>) =>
  !!before && Object.keys(before).length > 0 && Object.entries(after).every(([line, count]) => count <= (before[line] ?? 0))

export const isTestCommand = (command: string) => /test|jest|vitest|spec/i.test(command)

/** `names` is the root listing, `read` the text of the manifests among them. */
export function detectChecks(names: readonly string[], read: Readonly<Record<string, string>>): string[] {
  const has = (name: string) => names.includes(name)
  const found: string[] = []

  if (read['package.json']) {
    let scripts: Record<string, string> = {}
    try {
      scripts = JSON.parse(read['package.json']).scripts ?? {}
    } catch {
      scripts = {}
    }
    const manager = has('pnpm-lock.yaml') ? 'pnpm' : has('yarn.lock') ? 'yarn' : has('bun.lock') || has('bun.lockb') ? 'bun' : 'npm'
    const types = ['typecheck', 'type-check', 'tsc'].find(name => scripts[name])
    if (types) found.push(`${manager} run ${types}`)
    else if (has('tsconfig.json')) found.push('npx --no-install tsc --noEmit')
    // A project's own quality gate knows which errors are old; plain lint does not.
    const lint = ['quality:check', 'lint'].find(name => scripts[name])
    if (lint) found.push(`${manager} run ${lint}`)
    if (scripts.test && !scripts.test.includes('no test specified')) found.push(`${manager} run test`)
    if (found.length === 0 && scripts.build) found.push(`${manager} run build`)
  }
  if (has('Cargo.toml')) found.push('cargo check', 'cargo test')
  if (has('go.mod')) found.push('go build ./...', 'go test ./...')
  if (has('pom.xml')) found.push(has('mvnw') ? './mvnw -q test' : 'mvn -q test')
  if (has('gradlew')) found.push('./gradlew test')
  if (read['pyproject.toml']?.includes('pytest')) found.push('pytest')

  return found
}

export function parseVerdict(text: string): Verdict | null {
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start < 0 || end < start) return null
  try {
    const raw = JSON.parse(text.slice(start, end + 1))
    if (!Array.isArray(raw.criteria) || !Array.isArray(raw.blocking)) return null

    return { criteria: raw.criteria, blocking: raw.blocking, outOfScope: raw.outOfScope ?? [], notes: raw.notes ?? [] }
  } catch {
    return null
  }
}

export const isPass = (verdict: Verdict, total: number) =>
  verdict.blocking.length === 0 &&
  Array.from({ length: total }, (_, i) => i + 1).every(n => verdict.criteria.some(c => c.n === n && c.met === true))

export const outOfPlan = (changed: readonly string[], planned: readonly string[], before: readonly string[]) =>
  changed.filter(
    path => !before.includes(path) && !planned.some(p => path === p || path.startsWith(`${p.replace(/\/$/, '')}/`)),
  )

export function hash(text: string): string {
  let value = 0x811c9dc5
  for (let i = 0; i < text.length; i++) value = Math.imul(value ^ text.charCodeAt(i), 0x01000193)

  return `${text.length}:${(value >>> 0).toString(16)}`
}
