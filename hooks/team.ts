// Who does what: which steps can run at the same time, and on which model. Code decides, so it
// does not depend on the model remembering to delegate.
import type { Item, Level, Member, Task, Tests } from '../types'
import { isSensitive } from './core'

export const MAX_PARALLEL = 3
const MAX_ATTEMPTS = 2
const LADDER = ['haiku', 'sonnet', 'opus'] as const
const START: Record<Level, number> = { easy: 0, normal: 1, hard: 2 }

/** By difficulty, one rung up after a failure; sensitive files always get the strongest. */
export function modelFor(item: Item): (typeof LADDER)[number] {
  const base = isSensitive(item.files) ? 2 : START[item.level]

  return LADDER[Math.min(2, base + item.attempts)]!
}

const overlaps = (a: string, b: string) => a === b || a.startsWith(`${b}/`) || b.startsWith(`${a}/`)

/** Open steps whose dependencies are done and that share no file. A step with no files runs alone. */
export function nextWave(items: readonly Item[], max = MAX_PARALLEL): number[] {
  const wave: number[] = []
  const taken: string[] = []
  for (const [i, item] of items.entries()) {
    if (wave.length >= max) break
    if (item.done || item.attempts >= MAX_ATTEMPTS || !item.after.every(n => items[n - 1]?.done)) continue
    if (item.files.length === 0) {
      if (wave.length === 0) return [i]
      continue
    }
    if (item.files.some(file => taken.some(other => overlaps(file, other)))) continue
    wave.push(i)
    taken.push(...item.files)
  }

  return wave
}

/** The order as it would run if every step succeeds, for the person to see before approving. */
export function waves(items: readonly Item[], max = MAX_PARALLEL): number[][] {
  let left = items.map(item => ({ ...item, done: false, attempts: 0 }))
  const order: number[][] = []
  for (let wave = nextWave(left, max); wave.length > 0; wave = nextWave(left, max)) {
    order.push(wave)
    left = left.map((item, i) => (wave.includes(i) ? { ...item, done: true } : item))
  }

  return order
}

/** What one agent is allowed to write. */
export type Fence = { role: 'worker' | 'tester'; files: readonly string[] }

// Editing goes through Edit and Write, where the path can be checked; the shell is for reading and running.
const SHELL_WRITE = /(^|[^0-9&>=-])>{1,2}(?![&=])|\bsed\s+(-\w*\s+)*-\w*i|\btee\b|(^|[;&|]\s*)(rm|mv|cp)\s/

/** Why this call is refused, or null. A prompt asks an agent to stay in its files; this makes it. */
export function fenceDenial(
  fence: Fence,
  tool: string,
  input: { file_path?: string; notebook_path?: string; command?: string },
  root: string,
): string | null {
  if (tool === 'Bash') {
    const command = String(input.command ?? '').replace(/\d?>&\d|\d?>\s*\/dev\/null/g, '')

    return SHELL_WRITE.test(command) ? 'Change files with Edit or Write, not through the shell.' : null
  }
  if (tool !== 'Edit' && tool !== 'Write' && tool !== 'NotebookEdit') return null
  const full = String(input.file_path ?? input.notebook_path ?? '')
  const path = full.startsWith(`${root}/`) ? full.slice(root.length + 1) : full
  if (path.split('/').includes('..')) return 'Use a path inside the project, without "..".'
  if (fence.role === 'tester') return isTestFile(path) && !path.startsWith('/') ? null : `The tester writes only test files, not ${path}.`

  return fence.files.some(file => overlaps(path, file)) ? null : `Your step may only change: ${fence.files.join(', ')}. Not ${path}.`
}

export type Run = { text: string; ok: boolean; seconds: number }

/** What running a wave needs from the outside. */
export type Floor = {
  /** Changes when the files of that step do. */
  snapshot: (index: number) => Promise<string>
  run: (index: number, model: string, items: readonly Item[], earlier: readonly string[]) => Promise<Run>
  before: (running: string[]) => Promise<void>
  after: (items: Item[], members: Member[]) => Promise<void>
}

/** Runs the open steps in waves. A step counts only if its agent answered and its files really changed. */
export async function runWaves(start: readonly Item[], max: number, floor: Floor, signal?: AbortSignal) {
  let items = [...start]
  const reports: string[] = []

  for (let wave = nextWave(items, max); wave.length > 0 && !signal?.aborted; wave = nextWave(items, max)) {
    const models = wave.map(i => modelFor(items[i]!))
    await floor.before(models)
    const before = await Promise.all(wave.map(floor.snapshot))
    const runs = await Promise.all(wave.map((i, n) => floor.run(i, models[n]!, items, reports)))
    const after = await Promise.all(wave.map(floor.snapshot))
    const members: Member[] = []
    wave.forEach((i, n) => {
      const run = runs[n]!
      const changed = before[n] !== after[n]
      const ok = run.ok && changed && !/^\s*BLOCKED/i.test(run.text)
      members.push({ role: 'worker', model: models[n]!, what: `step ${i + 1}`, seconds: run.seconds, ok })
      items = items.map((item, at) => (at === i ? { ...item, done: ok, attempts: item.attempts + (ok ? 0 : 1) } : item))
      reports.push(`step ${i + 1} (${ok ? 'done' : changed ? 'failed' : 'changed nothing'}): ${run.text.slice(0, 400)}`)
    })
    await floor.after(items, members)
  }

  return { items, reports }
}

export function workerPrompt(task: Task, index: number, earlier: readonly string[]): string {
  const item = task.items[index]!

  return [
    `The task, for context:\n${task.request}`,
    `Done when:\n${task.criteria.map((text, i) => `${i + 1}. ${text}`).join('\n')}`,
    `YOUR STEP, and only this one:\n${item.text}`,
    `Files you may change:\n${item.files.join('\n') || task.files.join('\n')}`,
    'Other agents may be editing other files right now. Change nothing outside your files.',
    task.tests && task.tests.files.length > 0
      ? `A tester already wrote the tests: ${task.tests.files.join(', ')}. Make the ones for your step pass. Never edit or delete them; if one is wrong, say so in your reply.`
      : '',
    earlier.length > 0 ? `Already done by others:\n${earlier.join('\n')}` : '',
    item.attempts > 0 ? 'A previous attempt at this step failed. Read the files as they are now before changing them.' : '',
  ]
    .filter(Boolean)
    .join('\n\n')
}

const TEST_PATH = /(^|\/)(tests?|__tests__|specs?|e2e)\/|\.(test|spec)\.[a-z]+$|_test\.(go|py|rb)$|(^|\/)test_[^/]+\.py$|Tests?\.(swift|java|kt|cs)$/

export const isTestFile = (path: string) => TEST_PATH.test(path)

export const testWeight = (text: string) => ({
  checks: text.match(/\b(test|it)\s*\(|\bassert\w*|\bexpect\s*\(|#\[test\]|\bfunc Test|\bdef test_|\bXCTAssert\w*/g)?.length ?? 0,
  skips: text.match(/\.(skip|only|todo)\b|\bxit\s*\(|@(Ignore|Disabled)|#\[ignore\]|mark\.skip|\bt\.Skip\(/g)?.length ?? 0,
})

/** Fewer checks or more skips than the tester left. Gutted assertions are for the verifier to catch. */
export const isWeaker = (before: ReturnType<typeof testWeight>, after: ReturnType<typeof testWeight>) =>
  after.checks < before.checks || after.skips > before.skips

export function testerPrompt(task: Task): string {
  return [
    `Request:\n${task.request}`,
    `Criteria to cover, by number:\n${task.criteria.map((text, i) => `${i + 1}. ${text}`).join('\n')}`,
    `The plan others will follow (use its names):\n${task.items.map(item => `- ${item.text}`).join('\n')}`,
    task.repro ? `This command already reproduces the bug: ${task.repro.command}` : '',
  ]
    .filter(Boolean)
    .join('\n\n')
}

/** What the tester really did: from the files it changed, checked against what it claims. */
export function judgeTests(run: Run, total: number, touched: readonly string[]): Omit<Tests, 'hash' | 'isRed'> {
  const files = touched.filter(isTestFile)
  let claimed: { covers?: Record<string, unknown>; untestable?: Record<string, unknown> } | null = null
  try {
    claimed = JSON.parse(run.text.slice(run.text.indexOf('{'), run.text.lastIndexOf('}') + 1))
  } catch {
    claimed = null
  }
  const numbers = Array.from({ length: total }, (_, i) => i + 1)
  const missing = numbers.filter(n => !claimed?.covers?.[n] && !claimed?.untestable?.[n])
  const problem = !run.ok
    ? `the tester did not finish: ${run.text.slice(0, 200)}`
    : files.length === 0
      ? 'the tester wrote no test'
      : claimed
        ? ''
        : 'the tester gave no coverage list'

  return { files, missing, untestable: Object.entries(claimed?.untestable ?? {}).map(([n, why]) => `${n}: ${why}`), problem }
}

export function reviewPrompt(task: Task, changed: readonly string[], rules: string, lens: 'defects' | 'security'): string {
  return [
    lens === 'security'
      ? 'Look only for security problems: access control, injection, secrets, unsafe input, data exposure.'
      : 'Look for real defects: wrong behaviour, broken callers, missed edge cases, a criterion with no test.',
    `Request:\n${task.request}`,
    `Changed files:\n${changed.join('\n')}`,
    `See the change with: git diff ${task.baseSha}`,
    rules ? `Common defects in these files:\n${rules}` : '',
    'Reply with JSON only: {"blocking":["file:line what breaks"],"notes":["..."]}',
  ]
    .filter(Boolean)
    .join('\n\n')
}

export function parseFindings(text: string): { blocking: string[]; notes: string[] } | null {
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start < 0 || end < start) return null
  try {
    const raw = JSON.parse(text.slice(start, end + 1))

    return Array.isArray(raw.blocking) ? { blocking: raw.blocking, notes: raw.notes ?? [] } : null
  } catch {
    return null
  }
}

export const teamTable = (task: Task) =>
  task.team.length === 0
    ? ''
    : `\nAgents used: ${task.team.length}\n${task.team
        .map(m => `- ${m.role} · ${m.model} · ${m.what} · ${m.seconds}s${m.ok ? '' : ' · failed'}`)
        .join('\n')}`
