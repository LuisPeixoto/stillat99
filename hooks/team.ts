// Who does what: which steps can run at the same time, and on which model. Code decides, so it
// does not depend on the model remembering to delegate.
import type { Item, Level, Link, Member, Task, Tests } from '../types'
import { isSensitive } from './core'

export const MAX_PARALLEL = 5

export type Model = 'haiku' | 'sonnet' | 'opus'
export type Effort = 'low' | 'medium' | 'high'
export type Rung = { model: Model; effort: Effort }

// Cheapest first. A failure moves a step one rung up; Haiku costs a twentieth of Sonnet,
// so it gets to think harder before the model changes.
export const RUNGS: readonly Rung[] = [
  { model: 'haiku', effort: 'low' },
  { model: 'haiku', effort: 'high' },
  { model: 'sonnet', effort: 'medium' },
  { model: 'opus', effort: 'high' },
]
export const START: Record<Level, number> = { trivial: 0, easy: 1, normal: 2, hard: 3 }

const claude = (rung: Rung): Link => ({ by: 'claude', ...rung })

/** Two attempts by Claude, one rung up after a failure: what every step gets when nothing else was chosen. */
export function claudeChain(from: number): Link[] {
  return [claude(RUNGS[from]!), claude(RUNGS[Math.min(RUNGS.length - 1, from + 1)]!)]
}

/** Who tries a step, in order. A plan from before outside models, or with none configured, has no chain of its own. */
export function chainOf(item: Item): Link[] {
  if (item.chain && item.chain.length > 0) return item.chain

  return claudeChain(isSensitive(item.files) ? 3 : START[item.level])
}

/** The attempt the step is on, or the last one when they are used up. */
export const linkOf = (item: Item): Link => {
  const chain = chainOf(item)

  return chain[Math.min(item.attempts, chain.length - 1)]!
}

const maxAttempts = (item: Item) => chainOf(item).length

/** By difficulty, one rung up after a failure; sensitive files always get the strongest. */
export function assign(item: Item): Rung {
  const base = isSensitive(item.files) ? 3 : START[item.level]
  // After the outside attempts, the first Claude one is the step's own level.
  const own = chainOf(item).filter((link): link is Extract<Link, { by: 'claude' }> => link.by === 'claude')
  const current = linkOf(item)
  if (item.chain?.length > 0 && own.length > 0) {
    const link = current.by === 'claude' ? current : own[0]!

    return { model: link.model, effort: link.effort }
  }

  return RUNGS[Math.min(RUNGS.length - 1, base + item.attempts)]!
}

export const modelFor = (item: Item) => assign(item).model

export const label = (pick: Rung) => `${pick.model} · ${pick.effort}`

export const linkLabel = (link: Link) =>
  link.by === 'claude' ? label(link) : `${link.name} · ${link.model}${link.effort ? ` · ${link.effort}` : ''}`

/** The tester writes what everything else is judged by, so risky work gets the strongest. */
export function testerPick(task: Pick<Task, 'files' | 'items'>): Rung {
  return isSensitive(task.files) || task.items.some(item => item.level === 'hard')
    ? { model: 'opus', effort: 'high' }
    : { model: 'sonnet', effort: 'medium' }
}

export const reviewerPick = (isRisky: boolean): Rung => ({ model: isRisky ? 'opus' : 'sonnet', effort: 'high' })

export const overlaps = (a: string, b: string) => a === b || a.startsWith(`${b}/`) || b.startsWith(`${a}/`)

/** How many steps may run at once on each outside model, by the name the person gave it. */
export type Limits = Record<string, number>

const outsideName = (item: Item) => {
  const link = linkOf(item)

  return link.by === 'external' ? link.name : null
}

/**
 * Open steps whose dependencies are done and that share no file with each other or with the ones
 * already running. A step with no files runs alone. `max` counts the running ones too, and `limits`
 * caps what one outside model may carry at once.
 */
export function nextWave(items: readonly Item[], max = MAX_PARALLEL, running: readonly number[] = [], limits: Limits = {}): number[] {
  const wave: number[] = []
  if (running.some(i => items[i]!.files.length === 0)) return wave
  const taken: string[] = running.flatMap(i => items[i]!.files)
  const busy = (name: string) => [...running, ...wave].filter(i => outsideName(items[i]!) === name).length
  for (const [i, item] of items.entries()) {
    if (running.length + wave.length >= max) break
    if (running.includes(i) || item.done || item.attempts >= maxAttempts(item) || !item.after.every(n => items[n - 1]?.done)) continue
    const name = outsideName(item)
    if (name !== null && limits[name] !== undefined && busy(name) >= limits[name]!) continue
    if (item.files.length === 0) {
      if (wave.length === 0 && running.length === 0) return [i]
      continue
    }
    if (item.files.some(file => taken.some(other => overlaps(file, other)))) continue
    wave.push(i)
    taken.push(...item.files)
  }

  return wave
}

/** The order as it would run if every step succeeds, for the person to see before approving. */
export function waves(items: readonly Item[], max = MAX_PARALLEL, limits: Limits = {}): number[][] {
  let left = items.map(item => ({ ...item, done: false, attempts: 0 }))
  const order: number[][] = []
  for (let wave = nextWave(left, max, [], limits); wave.length > 0; wave = nextWave(left, max, [], limits)) {
    order.push(wave)
    left = left.map((item, i) => (wave.includes(i) ? { ...item, done: true } : item))
  }

  return order
}

const MAX_FILES_PER_STEP = 3

/**
 * Why a plan should be split further before anyone runs it, or null. Splitting costs an agent's
 * start-up, so this only asks where one agent would do much more, or nothing could run beside another.
 */
export function splitAdvice(items: readonly Item[], planned: readonly string[]): string | null {
  const reasons: string[] = []
  items.forEach((item, i) => {
    const own = (item.files.length > 0 ? item.files : items.length === 1 ? planned : []).filter(file => !isTestFile(file))
    if (own.length > MAX_FILES_PER_STEP) {
      reasons.push(`step ${i + 1} changes ${own.length} files; give each group of up to ${MAX_FILES_PER_STEP} files its own step so they run side by side`)
    }
  })
  if (items.length > 1) {
    const unlisted = items.flatMap((item, i) => (item.files.length === 0 ? [i + 1] : []))
    if (unlisted.length > 0) reasons.push(`step ${unlisted.join(', ')} lists no files, so it can only run alone: say which files it changes`)
    const order = waves(items)
    if (unlisted.length === 0 && order.every(wave => wave.length === 1) && new Set(items.map(item => item.level)).size === 1) {
      reasons.push('every step waits for the one before and all have the same level, so splitting only adds agent start-up: merge them, or drop the "after" that is not a real dependency')
    }
  }

  return reasons.length > 0 ? reasons.join('; ') : null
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

export type Run = {
  text: string
  ok: boolean
  seconds: number
  cost?: number
  effort?: string
  /** Set when the attempt was turned down: what the next one must know. */
  feedback?: string
  /** An outside model's own report of its use. */
  tokens?: number
}

/** What running the steps needs from the outside. */
export type Floor = {
  /** Changes when the files of that step do. */
  snapshot: (index: number) => Promise<string>
  run: (index: number, link: Link, items: readonly Item[], earlier: readonly string[]) => Promise<Run>
  /** Called when steps start (no members yet) and each time one ends. `running` names those still going. */
  progress: (items: Item[], members: Member[], running: string[]) => Promise<void>
}

const NEEDS = /^\s*BLOCKED:?\s*needs step (\d+)/i

/** Does step `from` wait, directly or through others, for step number `target`? */
function waitsFor(items: readonly Item[], from: number, target: number, seen = new Set<number>()): boolean {
  if (seen.has(from)) return false
  seen.add(from)

  return (items[from]?.after ?? []).some(n => n === target || waitsFor(items, n - 1, target, seen))
}

/**
 * Keeps up to `max` steps running. A step starts the moment its dependencies are done and no
 * running step shares a file with it, so one slow step never holds back the others. A step counts
 * only if its agent answered and its files really changed.
 */
export async function runSteps(start: readonly Item[], max: number, floor: Floor, signal?: AbortSignal, limits: Limits = {}) {
  let items = [...start]
  const reports: string[] = []
  const running = new Map<number, { label: string; done: Promise<void> }>()
  const names = () => [...running.entries()].map(([i, one]) => `step ${i + 1}: ${one.label}`)

  const launch = (i: number) => {
    const link = linkOf(items[i]!)
    const entry = { label: linkLabel(link), done: Promise.resolve() }
    running.set(i, entry)
    entry.done = (async () => {
      const before = await floor.snapshot(i)
      let run: Run
      try {
        run = await floor.run(i, link, items, [...reports])
      } catch (error) {
        run = { text: `did not run: ${String(error)}`, ok: false, seconds: 0 }
      }
      const changed = before !== (await floor.snapshot(i))
      const need = NEEDS.exec(run.text)
      const wanted = need ? Number(need[1]) : 0
      const isWaiting =
        wanted >= 1 && wanted <= items.length && wanted - 1 !== i && !items[wanted - 1]!.done && !items[i]!.after.includes(wanted) && !waitsFor(items, wanted - 1, i + 1)
      const ok = run.ok && changed && !/^\s*BLOCKED/i.test(run.text)
      const member: Member = {
        role: 'worker',
        model: link.model,
        effort: run.effort ?? link.effort,
        what: isWaiting ? `step ${i + 1} (waited for step ${wanted})` : `step ${i + 1}`,
        seconds: run.seconds,
        ok: ok || isWaiting,
        cost: run.cost,
        ...(link.by === 'external' ? { provider: link.where, tokens: run.tokens, isLocal: !link.isRemote } : {}),
        ...(ok || isWaiting ? {} : { problem: (run.feedback ?? (changed ? run.text : 'changed nothing')).replace(/\s+/g, ' ').slice(0, 160) }),
      }
      // A missing dependency is the plan's fault, not the agent's: no attempt is spent.
      items = items.map((item, at) =>
        at !== i
          ? item
          : isWaiting
            ? { ...item, after: [...item.after, wanted] }
            : { ...item, done: ok, attempts: item.attempts + (ok ? 0 : 1), feedback: ok ? '' : (run.feedback ?? item.feedback ?? '') },
      )
      reports.push(
        isWaiting
          ? `step ${i + 1} (waits for step ${wanted})`
          : `step ${i + 1} (${ok ? 'done' : changed ? 'failed' : 'changed nothing'}): ${run.text.slice(0, 400)}`,
      )
      running.delete(i)
      await floor.progress(items, [member], names())
    })()
  }

  while (!signal?.aborted) {
    const ready = nextWave(items, max, [...running.keys()], limits)
    for (const i of ready) launch(i)
    if (ready.length > 0) await floor.progress(items, [], names())
    if (running.size === 0) break
    await Promise.race([...running.values()].map(one => one.done))
  }
  await Promise.all([...running.values()].map(one => one.done))

  return { items, reports }
}

export function workerPrompt(task: Task, index: number, earlier: readonly string[]): string {
  const item = task.items[index]!

  return [
    `The task, for context:\n${task.request}`,
    `Done when:\n${task.criteria.map((text, i) => `${i + 1}. ${text}`).join('\n')}`,
    `YOUR STEP, and only this one:\n${item.text}`,
    `Files you may change:\n${item.files.join('\n') || task.files.join('\n')}`,
    item.context ? `Already found while exploring (start here, search only for what is missing):\n${item.context}` : '',
    'Other agents may be editing other files right now. Change nothing outside your files. A test or check may fail only because another step is not done yet: judge your own step by what it is meant to do.',
    task.tests && task.tests.files.length > 0
      ? `A tester already wrote the tests: ${task.tests.files.join(', ')}. Make the ones for your step pass. Never edit or delete them; if one is wrong, say so in your reply.`
      : '',
    earlier.length > 0 ? `Already done by others:\n${earlier.join('\n')}` : '',
    item.attempts > 0 ? 'A previous attempt at this step failed. Read the files as they are now before changing them.' : '',
    item.feedback ? `The last attempt, by another model, was turned down: ${item.feedback}` : '',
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

/**
 * The team as the person should see it before approving: who does each step, which ones run together,
 * and the fixed roles around them. Built from the plan alone, so it shows even when nothing has run.
 */
export function teamPlan(task: Pick<Task, 'files' | 'items'> & { limits?: Task['limits'] }): string {
  const { items } = task
  const outside = items.some(item => linkOf(item).by === 'external')
  const tester = label(testerPick(task))
  const risky = isSensitive(task.files)
  const reviewer = items.length > 0 && (risky || task.files.filter(file => !isTestFile(file)).length >= 3 || items.some(i => i.level === 'hard'))
    ? `${label(reviewerPick(risky))}${risky ? ' ×2 (defects, security)' : ''}`
    : 'none needed, the main session verifies the diff'
  const lines = ['Team:', `- tester · ${tester} · writes the tests first, from the criteria`]
  if (items.length < 2 && !outside) {
    lines.push('- 1 step: the main session does it, with no worker agent (a new agent would only add start-up cost)')
  } else {
    waves(items, MAX_PARALLEL, task.limits?.models).forEach((wave, round) => {
      const together = wave.length > 1 ? ` (${wave.length} at the same time)` : ''
      lines.push(`- round ${round + 1}${together}:`)
      for (const i of wave) {
        const item = items[i]!
        const after = item.after.length > 0 ? ` · after step ${item.after.join(', ')}` : ''
        const files = item.files.length > 0 ? ` · ${item.files.join(', ')}` : ' · no files listed, runs alone'
        const head = linkOf({ ...item, attempts: 0 })
        lines.push(`    step ${i + 1} · ${head.by === 'external' ? 'outside model' : 'worker'} · ${linkLabel(head)}${after}${files}`)
        if (head.by === 'external') {
          const rest = chainOf(item).slice(1).map(linkLabel)
          lines.push(`        ${item.why || 'chosen by configuration'} · the code of these files goes to ${head.where}`)
          lines.push(`        if it fails or the review turns it down: ${[...rest, 'the main session'].join(' → ')}`)
        }
      }
    })
    lines.push(`- up to ${task.limits?.total || MAX_PARALLEL} at once. A failed step is tried again one level up, then goes back to the main session`)
    if (outside) lines.push('- an outside model works on a copy and its change enters the project only after Claude reviewed it')
  }
  lines.push(`- reviewer · ${reviewer}`)

  return lines.join('\n')
}

const money = (usd: number) => `~$${usd.toFixed(usd < 0.1 ? 3 : 2)}`

const tokens = (n: number) => (n >= 1000 ? `${Math.round(n / 1000)}k` : String(n))

/** What a member cost, in the words that fit: a price, a count with no price, or nothing to pay. */
const spent = (m: Member) => {
  if (m.cost !== undefined) return ` · ${money(m.cost)}`
  if (m.isLocal) return ' · local, no cost'
  if (m.provider) return `${m.tokens ? ` · ${tokens(m.tokens)} tokens` : ''} · cost not reported`

  return ''
}

export const teamTable = (task: Task) => {
  if (task.team.length === 0) return ''
  const costs = task.team.flatMap(m => (m.cost === undefined ? [] : [m.cost]))
  const lines = task.team.map(
    m =>
      `- ${m.role} · ${m.model}${m.provider ? ` via ${m.provider}` : ''}${m.effort ? ` · ${m.effort}` : ''} · ${m.what} · ${m.seconds}s${spent(m)}` +
      `${m.ok ? '' : ` · failed${m.problem ? `: ${m.problem}` : ''}`}`,
  )
  // A step that failed once and then counted was done again by someone else.
  const redone = task.team.filter(m => !m.ok && m.problem && m.role === 'worker').map(m => `${m.what} (${m.model}: ${m.problem})`)

  return (
    `\nAgents used: ${task.team.length}\n${lines.join('\n')}` +
    (redone.length > 0 ? `\nDone again after a failure: ${redone.join('; ')}` : '') +
    (costs.length > 0 ? `\nAgents cost, estimated at API prices: ${money(costs.reduce((a, b) => a + b, 0))}${task.team.some(m => m.provider && m.cost !== undefined) ? ' (an outside provider\'s own figure where it gave one)' : ''}` : '')
  )
}

/** An agent definition file: what its frontmatter says and its prompt. */
export function parseAgent(text: string): { description: string; tools?: string[]; prompt: string } | null {
  const found = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(text.replace(/\r\n/g, '\n'))
  if (!found) return null
  const fields = new Map<string, string>()
  for (const line of found[1]!.split('\n')) {
    const at = line.indexOf(':')
    if (at > 0) fields.set(line.slice(0, at).trim(), line.slice(at + 1).trim())
  }
  const tools = fields.get('tools')

  return {
    description: fields.get('description') ?? '',
    tools: tools ? tools.split(',').map(tool => tool.trim()).filter(Boolean) : undefined,
    prompt: found[2]!.trim(),
  }
}
