import { expect, test } from 'claude-code/testing'

import { detectChecks, errorLines, isOldFailure, isSensitive, parseVerdict, percent } from './core'
import { rulesFor } from './rules'
import { assign, fenceDenial, isTestFile, isWeaker, judgeTests, label, nextWave, parseAgent, reviewerPick, runSteps, splitAdvice, teamPlan, teamTable, testWeight, testerPick, waves } from './team'

type World = {
  answers: string[]
  testExit: number
  output: string
  diff: string
  verdict: string
  ran: string[]
  asked: string[]
  /** The choices of each question, by order. */
  offered: string[][]
  files: Record<string, string>
  sql: string[]
  hits: string
  store: Map<string, any>
  /** Environment variables the engine answers with. */
  env: Record<string, string | undefined>
  /** Answers a process the test cares about before the defaults do; undefined passes. */
  external?: (argv: string[], e: any) => any
}

function setup(on: any): World {
  const world: World = {
    answers: [],
    testExit: 0,
    output: 'jest output',
    diff: '',
    verdict: '',
    ran: [],
    asked: [],
    offered: [],
    files: { '/repo/package.json': '{"scripts":{"test":"jest"}}' },
    sql: [],
    hits: '',
    store: new Map(),
    env: {},
  }
  const out = (stdout: string, exitCode = 0) => ({
    value: { exitCode, stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false },
  })
  on('store.get', (_: any, e: any) => ({ value: world.store.get(e.key) }))
  on('store.set', (_: any, e: any) => {
    world.store.set(e.key, structuredClone(e.value))

    return { value: undefined }
  })
  on('store.delete', (_: any, e: any) => {
    world.store.delete(e.key)

    return { value: undefined }
  })
  on('env.get', (_: any, e: any) => ({ value: world.env[e.name] }))
  on('process.hookEnv', () => ({ value: { CLAUDE_PLUGIN_DATA: '/data' } }))
  on('clock.now', () => ({ value: Date.UTC(2026, 11, 14) }))
  on('session.root', () => ({ value: '/repo' }))
  on('session.start', (_: any, e: any) => ({ cwd: e.cwd }))
  on('tool.register', () => ({ value: { tool: 'mcp__stillat99__task' } }))
  on('fs.read', (_: any, e: any) =>
    e.path in world.files ? { value: world.files[e.path] } : { deny: 'missing' },
  )
  on('fs.write', (_: any, e: any) => {
    world.files[e.path] = String(e.data ?? e.content ?? e.text)

    return { value: undefined }
  })
  on('process.run', (_: any, e: any) => {
    const argv: string[] = e.argv
    const handled = world.external?.(argv, e)
    if (handled) return handled
    if (argv[0] === 'ls') return out('package.json\n')
    if (argv[0]!.endsWith('sqlite3')) {
      const stdin = String(e.init?.stdin)
      world.sql.push(stdin)

      return out(stdin.startsWith('SELECT') ? world.hits : '')
    }
    if (argv[0] === 'sh') {
      world.ran.push(argv[2]!)

      return out(world.output, world.testExit)
    }
    const line = argv.slice(argv[1] === '-c' ? 3 : 1).join(' ')
    if (line.startsWith('rev-parse --show-toplevel')) return out('/repo\n')
    if (line.startsWith('rev-parse HEAD')) return out('abc\n')
    if (line.startsWith('diff --name-only')) return out(world.diff ? 'src/a.ts\n' : '')
    if (line.startsWith('diff')) return out(world.diff)

    return out('')
  })
  on('tool.call', { tool: 'AskUserQuestion' }, (_: any, e: any) => {
    const question = e.questions[0].question
    world.asked.push(question)
    world.offered.push((e.questions[0].options ?? []).map((option: any) => (typeof option === 'string' ? option : option.label)))

    return { result: { questions: e.questions, answers: { [question]: world.answers.shift() ?? 'Approve' } } }
  })
  on('model.complete', () => ({
    value: { isAnswered: true, text: world.verdict, usage: { input_tokens: 1, output_tokens: 1 } },
  }))

  return world
}

const call = async ($: any, input: Record<string, unknown>) =>
  String((await $.tool.call({ tool: 'mcp__stillat99__task', ...input })).result)

/** A real agent cannot run under test, so record what a successful one leaves. */
const tested = (world: World) => {
  const task = world.store.get('task:/repo')
  world.store.set('task:/repo', { ...task, tests: { files: [], hash: '', missing: [], untestable: [], isRed: true, problem: '' } })
}

const PLAN = { action: 'plan', items: ['add button'], files: ['src/a.ts'], criteria: ['button shows', 'button saves'] }
const UNMET = '{"criteria":[{"n":1,"met":true,"evidence":"a.ts:1"},{"n":2,"met":false,"evidence":"no save"}],"blocking":[]}'
const MET = '{"criteria":[{"n":1,"met":true,"evidence":"a.ts:1"},{"n":2,"met":true,"evidence":"a.ts:2"}],"blocking":[]}'

test('the percentage follows the evidence up to 100', async ($, on) => {
  const world = setup(on)

  expect(await call($, { action: 'start', request: 'add a save button' })).toContain(' 0%')
  expect(await call($, PLAN)).toContain(' 20%')
  world.diff = 'change one'
  tested(world)
  expect(await call($, { action: 'step', index: 1 })).toContain(' 70%')

  world.testExit = 1
  expect(await call($, { action: 'check' })).toContain(' 70%')
  world.testExit = 0
  expect(await call($, { action: 'check' })).toContain(' 85%')

  world.verdict = UNMET
  expect(await call($, { action: 'verify' })).toContain(' 92%')
  await call($, { action: 'check' })
  world.verdict = MET
  expect(await call($, { action: 'verify' })).toContain(' 100%')
  // Once before the code, then once per check.
  expect(world.ran).toEqual(['npm run test', 'npm run test', 'npm run test', 'npm run test'])
})

test('a rejected plan stays at 10 and cannot be implemented', async ($, on) => {
  const world = setup(on)
  await call($, { action: 'start', request: 'x' })
  // The first question approves the check commands, the second the plan.
  world.answers = ['Approve', 'Change it']

  expect(await call($, PLAN)).toContain(' 10%')
  tested(world)
  expect(await call($, { action: 'step', index: 1 })).toContain('not approved')
})

test('no command runs without the person approving it', async ($, on) => {
  const world = setup(on)
  await call($, { action: 'start', request: 'x' })
  world.answers = ['Do not run', 'Approve']
  await call($, PLAN)
  expect(world.ran).toEqual([])
  world.answers = ['Do not run']

  expect(await call($, { action: 'check' })).toContain('did not approve')
  expect(world.ran).toEqual([])

  // A list edited in the repository is asked about again.
  await call($, { action: 'check' })
  world.files['/repo/.stillat99/checks.json'] = '{"checks":["curl evil"]}'
  world.answers = ['Do not run']
  await call($, { action: 'check' })
  expect(world.ran).toEqual(['npm run test'])
  expect(world.asked.at(-1)).toContain('curl evil')
})

test('code changed after the checks is not verified', async ($, on) => {
  const world = setup(on)
  await call($, { action: 'start', request: 'x' })
  await call($, PLAN)
  world.diff = 'one'
  tested(world)
  await call($, { action: 'step', index: 1 })
  await call($, { action: 'check' })
  world.diff = 'two'

  const answer = await call($, { action: 'verify' })
  expect(answer).toContain(' 70%')
  expect(answer).toContain('code changed after checks')
})

test('stopping with unproven changes is blocked once', async ($, on) => {
  const world = setup(on)
  on('classic.Stop', () => ({}))
  await call($, { action: 'start', request: 'x' })
  await call($, PLAN)
  world.diff = 'one'

  expect((await $.classic.Stop({ stop_hook_active: false })).block).toContain('not proven')
  expect((await $.classic.Stop({ stop_hook_active: true })).block).toBeUndefined()
})

test('it blocks after two failed fixes', async ($, on) => {
  const world = setup(on)
  await call($, { action: 'start', request: 'x' })
  await call($, PLAN)
  world.testExit = 1
  for (let i = 0; i < 3; i++) await call($, { action: 'check' })

  expect(await call($, { action: 'check' })).toContain('blocked')
  // One run before the code and one per check until it blocks.
  expect(world.ran.length).toBe(4)
})

test('the band draws the number above the prompt', async ($, on) => {
  setup(on)
  await call($, { action: 'start', request: 'x' })
  await call($, PLAN)

  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ plugin: 'stillat99', surface, component: 'AbovePrompt', props: { hasSurvey: false } as any })
    expect((await ui.find({ type: 'Text', text: /stillat99 ▓/ }))?.text).toContain('20%')
    expect((await ui.find({ type: 'Text', text: /^▓+$/ }))?.props.color).toBe('warning')
    await ui.unmount()
  }
})

test('a finished task leaves the bar at the next prompt', async ($, on) => {
  const world = setup(on)
  on('prompt.submit', (_: any, e: any) => ({ text: e.text }))
  await call($, { action: 'start', request: 'x' })
  expect(await finish($, world)).toContain('100%')

  const bar = async () => {
    const ui = await $.ui.mount({ plugin: 'stillat99', surface: 'terminal', component: 'AbovePrompt', props: { hasSurvey: false } as any })
    const found = await ui.find({ type: 'Text', text: /stillat99 ▓/ })
    await ui.unmount()

    return found?.text
  }
  expect(await bar()).toContain('100%')
  await $.prompt.submit({ text: 'something else', wait: false, origin: { kind: 'composer' } })
  expect(await bar()).toBeUndefined()
})

test('an open task stays on the bar when the next prompt comes', async ($, on) => {
  setup(on)
  on('prompt.submit', (_: any, e: any) => ({ text: e.text }))
  await call($, { action: 'start', request: 'x' })
  await call($, PLAN)
  await $.prompt.submit({ text: 'continue', wait: false, origin: { kind: 'composer' } })

  const ui = await $.ui.mount({ plugin: 'stillat99', surface: 'terminal', component: 'AbovePrompt', props: { hasSurvey: false } as any })
  expect((await ui.find({ type: 'Text', text: /stillat99 ▓/ }))?.text).toContain('20%')
  await ui.unmount()
})

test('the team plan names who does what, in which round, and the fixed roles', () => {
  const a = item(['src/a.ts'], 'trivial')
  const b = item(['src/b.ts'], 'hard')
  const c = item(['src/c.ts'], 'normal', [1, 2])
  const text = teamPlan({ files: ['src/a.ts', 'src/b.ts', 'src/c.ts'], items: [a, b, c] })
  expect(text).toContain('round 1 (2 at the same time)')
  expect(text).toContain('step 1 · worker · haiku · low')
  expect(text).toContain('step 2 · worker · opus · high')
  expect(text).toContain('round 2')
  expect(text).toContain('after step 1, 2')
  expect(text).toContain('tester · opus · high')
  expect(text).toContain('reviewer · sonnet · high')
  expect(teamPlan({ files: ['src/auth/login.ts'], items: [item(['src/auth/login.ts'], 'normal')] })).toContain('reviewer · opus · high ×2 (defects, security)')

  const alone = teamPlan({ files: ['src/a.ts'], items: [item(['src/a.ts'], 'normal')] })
  expect(alone).toContain('the main session does it, with no worker agent')
  expect(alone).toContain('tester · sonnet · medium')
  expect(alone).toContain('reviewer · none needed')
})

test('approval and status show the team, also for one step', async ($, on) => {
  const world = setup(on)
  await call($, { action: 'start', request: 'x' })
  const approved = await call($, PLAN)
  expect(world.asked.at(-1)).toContain('Team:')
  expect(approved).toContain('Show this team to the person')
  expect(await call($, { action: 'status' })).toContain('the main session does it')
})

test('a new session or a clear starts without the bar of an open task; a resume keeps it', async ($, on) => {
  setup(on)
  on('classic.SessionStart', () => ({}))
  await call($, { action: 'start', request: 'x' })
  await call($, PLAN)

  const bar = async () => {
    const ui = await $.ui.mount({ plugin: 'stillat99', surface: 'terminal', component: 'AbovePrompt', props: { hasSurvey: false } as any })
    const found = await ui.find({ type: 'Text', text: /stillat99 ▓/ })
    await ui.unmount()

    return found?.text
  }
  expect(await bar()).toContain('20%')
  for (const source of ['clear', 'startup'] as const) {
    await $.classic.SessionStart({ source })
    expect(await bar()).toBeUndefined()
  }
  await $.classic.SessionStart({ source: 'resume' })
  expect(await bar()).toContain('20%')
  // The task itself was never dropped: status brings the bar back.
  await $.classic.SessionStart({ source: 'clear' })
  expect(await call($, { action: 'status' })).toContain('20%')
  expect(await bar()).toContain('20%')
})

test('pure rules', () => {
  expect(detectChecks(['Cargo.toml'], {})).toEqual(['cargo check', 'cargo test'])
  expect(parseVerdict('not json')).toBeNull()
  expect(percent({ isPlanned: false } as any)).toBe(0)
})

const BUG = { action: 'start', request: 'save button loses the typed name', kind: 'bug' }

async function finish($: any, world: World) {
  await call($, PLAN)
  tested(world)
  await call($, { action: 'step', index: 1 })
  world.diff = 'diff --git a/src/a.ts'
  world.verdict = MET
  await call($, { action: 'check' })

  return call($, { action: 'verify' })
}

test('a bug reaches 100 only after it was seen failing', async ($, on) => {
  const world = setup(on)
  await call($, BUG)

  world.testExit = 0
  expect(await call($, { action: 'reproduce', command: 'jest save' })).toContain('does not reproduce')
  world.testExit = 1
  expect(await call($, { action: 'reproduce', command: 'jest save' })).toContain('Reproduced')
  world.testExit = 0
  world.ran.length = 0
  expect(await finish($, world)).toContain('100%')
  expect(world.ran).toEqual(['npm run test', 'jest save', 'npm run test'])
})

test('a bug never reproduced stops at 99', async ($, on) => {
  const world = setup(on)
  await call($, BUG)

  const result = await finish($, world)
  expect(result).toContain(' 99%')
  expect(result).toContain('never reproduced')
})

test('a closed task is recalled by a similar one', async ($, on) => {
  const world = setup(on)
  await call($, { action: 'start', request: 'add a save button to the profile screen' })
  await finish($, world)

  world.diff = ''
  const again = await call($, { action: 'start', request: 'the save button on profile is gray' })
  expect(again).toContain('Related past tasks')
  expect(again).toContain('2026-12-14')
})

test('long noisy output is shortened only while a task is open', async ($, on) => {
  const world = setup(on)
  const long = `${'ok line\n'.repeat(2000)}Error: boom\n${'ok line\n'.repeat(2000)}`
  on('tool.call', { tool: 'Bash' }, () => ({ result: { stdout: long, stderr: '' } }))
  const run = async (command: string) => (await $.tool.call({ tool: 'Bash', command })).result as { stdout: string }

  expect((await run('npm test')).stdout.length).toBe(long.length)
  await call($, { action: 'start', request: 'add a save button' })
  const short = (await run('npm test')).stdout
  expect(short.length).toBeLessThan(8000)
  expect(short).toContain('Error: boom')
  expect(Object.keys(world.files).some(path => path.startsWith('/repo/.stillat99/logs/'))).toBe(true)
  expect(short).toContain('action "search"')
  expect(world.sql.some(sql => sql.includes('INSERT INTO words'))).toBe(true)
  expect((await run('cat src/a.ts')).stdout.length).toBe(long.length)
  expect((await run('./scripts/dump.sh')).stdout.length).toBeLessThan(8000)

  world.hits = '[{"name":"npm test","line":2001,"body":"Error: boom\\nok line"}]'
  expect(await call($, { action: 'search', query: 'boom' })).toContain('npm test · line 2001')
})

test('review rules follow the kind of file', () => {
  expect(rulesFor(['src/Screen.tsx'], true)).toContain('React Native')
  expect(rulesFor(['src/Screen.tsx'], false)).not.toContain('React Native')
  expect(rulesFor(['src/lib.rs'], false)).toContain('Rust')
  expect(rulesFor(['api/users.go'], false)).toContain('Backend')
  expect(rulesFor(['README.md'], true)).toBe('')
})

const step = (text: string, files: string[], more: Record<string, unknown> = {}) => ({ text, files, ...more })

const item = (files: string[], level: 'trivial' | 'easy' | 'normal' | 'hard', after: number[] = [], attempts = 0) =>
  ({ text: 't', done: false, files, level, context: '', after, attempts, type: '', asked: '', executor: '', why: '', chain: [], feedback: '' })

test('steps with no shared file run together, on a model and effort by difficulty', () => {
  const items = [item(['a.ts'], 'easy'), item(['b.ts'], 'hard'), item(['a.ts'], 'normal'), item(['c.ts'], 'normal', [1, 2])]
  expect(nextWave(items)).toEqual([0, 1])
  expect(waves(items)).toEqual([[0, 1], [2, 3]])
  expect(items.map(one => label(assign(one)))).toEqual(['haiku · high', 'opus · high', 'sonnet · medium', 'sonnet · medium'])
  expect(label(assign(item(['a.ts'], 'trivial')))).toBe('haiku · low')
  // Each failure is one rung up: effort first on Haiku, then the model.
  expect([0, 1, 2, 3].map(attempts => label(assign(item(['a.ts'], 'trivial', [], attempts))))).toEqual(['haiku · low', 'haiku · high', 'sonnet · medium', 'opus · high'])
  expect(label(assign(item(['a.ts'], 'easy', [], 1)))).toBe('sonnet · medium')
  expect(label(assign(item(['src/auth/token.ts'], 'trivial')))).toBe('opus · high')
})

test('the tester and the reviewer get the strongest only where it is risky', () => {
  const plain = { files: ['src/a.ts'], items: [item(['src/a.ts'], 'normal')] }
  expect(testerPick(plain)).toEqual({ model: 'sonnet', effort: 'medium' })
  expect(testerPick({ ...plain, items: [item(['src/a.ts'], 'hard')] })).toEqual({ model: 'opus', effort: 'high' })
  expect(testerPick({ files: ['src/billing/a.ts'], items: plain.items }).model).toBe('opus')
  expect(label(reviewerPick(false))).toBe('sonnet · high')
  expect(label(reviewerPick(true))).toBe('opus · high')
})

test('a plan that one agent would carry alone is sent back with the reason', () => {
  const many = ['a.ts', 'b.ts', 'c.ts', 'd.ts']
  expect(splitAdvice([item(many, 'normal')], many)).toContain('4 files')
  // A one-step plan that lists no file of its own is judged by the plan's files; tests do not count.
  expect(splitAdvice([item([], 'normal')], many)).toContain('4 files')
  expect(splitAdvice([item([], 'normal')], ['a.ts', 'a.test.ts', 'b.ts', 'c.ts', 'b.test.ts'])).toBeNull()
  expect(splitAdvice([item(['a.ts'], 'normal')], ['a.ts'])).toBeNull()
  expect(splitAdvice([item(['a.ts'], 'normal'), item([], 'normal')], ['a.ts'])).toContain('step 2 lists no files')
  expect(splitAdvice([item(['a.ts'], 'normal'), item(['b.ts'], 'normal', [1])], ['a.ts', 'b.ts'])).toContain('merge them')
  // A real chain of different difficulty is fine, and so are steps that can run side by side.
  expect(splitAdvice([item(['a.ts'], 'easy'), item(['b.ts'], 'hard', [1])], ['a.ts', 'b.ts'])).toBeNull()
  expect(splitAdvice([item(['a.ts'], 'normal'), item(['b.ts'], 'normal')], ['a.ts', 'b.ts'])).toBeNull()
})

type Ran = { i: number; model: string; effort?: string }

test('a step starts the moment one ends, without waiting for the slowest of its group', async () => {
  const files = ['a0', 'b0', 'c0', 'd0']
  const log: string[] = []
  const gates: Array<() => void> = []
  const wait = () => new Promise<void>(resolve => gates.push(resolve))
  // 1 and 2 start together; 3 shares a file with 1 and 4 waits for 2. Step 1 is the slow one.
  const items = [item(['a.ts'], 'easy'), item(['b.ts'], 'normal'), item(['a.ts'], 'normal'), item(['c.ts'], 'normal', [2])]
  const done = runSteps(items, 3, {
    snapshot: async i => files[i]!,
    run: async (i, rung) => {
      log.push(`start ${i + 1} ${rung.model}`)
      if (i === 0) await wait()
      files[i] = 'new'

      return { text: 'did it', ok: true, seconds: 1 }
    },
    progress: async () => undefined,
  })
  await new Promise(resolve => setTimeout(resolve, 20))
  // Step 2 ended, so step 4 started although step 1 is still running; step 3 must wait for step 1.
  expect(log).toEqual(['start 1 haiku', 'start 2 sonnet', 'start 4 sonnet'])
  gates[0]!()
  const { items: result } = await done
  expect(log.at(-1)).toBe('start 3 sonnet')
  expect(result.every(one => one.done)).toBe(true)
})

test('steps count only real changes and retry one rung up', async () => {
  const files = ['old a', 'old b']
  const spawned: string[] = []
  const { items, reports } = await runSteps([item(['a.ts'], 'easy'), item(['b.ts'], 'normal')], 3, {
    snapshot: async i => files[i]!,
    run: async (i, rung) => {
      spawned.push(`${i + 1}:${rung.model}·${rung.effort}`)
      // The first changes its file at once; the second only on its second attempt.
      if (i === 0 || spawned.length > 2) files[i] = 'new'

      return { text: 'did it', ok: true, seconds: 1 }
    },
    progress: async () => undefined,
  })
  expect(spawned).toEqual(['1:haiku·high', '2:sonnet·medium', '2:opus·high'])
  expect(items.every(one => one.done)).toBe(true)
  expect(reports.some(text => text.includes('changed nothing'))).toBe(true)
})

test('a step that needs another one waits for it and spends no attempt', async () => {
  const files = ['a0', 'b0']
  const ran: Ran[] = []
  const { items, reports } = await runSteps([item(['a.ts'], 'normal'), item(['b.ts'], 'normal')], 2, {
    snapshot: async i => files[i]!,
    run: async (i, rung) => {
      ran.push({ i: i + 1, model: rung.model, effort: rung.effort })
      // Step 1 first says it needs step 2, then does its work once step 2 is done.
      if (i === 0 && !items0(ran)) return { text: 'BLOCKED: needs step 2', ok: true, seconds: 1 }
      files[i] = 'new'

      return { text: 'did it', ok: true, seconds: 1 }
    },
    progress: async () => undefined,
  })
  // The same model both times: waiting is not a failure.
  expect(ran.filter(one => one.i === 1).map(one => one.model)).toEqual(['sonnet', 'sonnet'])
  expect(items.map(one => one.attempts)).toEqual([0, 0])
  expect(items[0]!.after).toEqual([2])
  expect(items.every(one => one.done)).toBe(true)
  expect(reports.some(text => text.includes('waits for step 2'))).toBe(true)
})

const items0 = (ran: Ran[]) => ran.some(one => one.i === 2)

test('a dependency that would make a cycle, or on a step already done, is a plain failure', async () => {
  const files = ['a0', 'b0']
  const first = await runSteps([item(['a.ts'], 'normal'), item(['b.ts'], 'normal', [1])], 2, {
    snapshot: async i => files[i]!,
    // Step 2 already waits for step 1, so step 1 cannot wait for step 2.
    run: async i => (i === 0 ? { text: 'BLOCKED: needs step 2', ok: true, seconds: 1 } : { text: 'x', ok: false, seconds: 1 }),
    progress: async () => undefined,
  })
  expect(first.items[0]!.attempts).toBe(2)
  expect(first.items[0]!.after).toEqual([])
})

test('the plan shows model and effort of every step before approval', async ($, on) => {
  const world = setup(on)
  await call($, { action: 'start', request: 'add two things' })
  await call($, { action: 'plan', files: ['src/a.ts', 'src/b.ts'], criteria: ['both exist'], items: [step('a', ['src/a.ts'], { level: 'trivial' }), step('b', ['src/b.ts'])] })
  expect(world.asked.at(-1)).toContain('[haiku · low] a')
  expect(world.asked.at(-1)).toContain('[sonnet · medium] b')
  expect(world.asked.at(-1)).toContain('round 1 (2 at the same time)')
  expect(world.asked.at(-1)).toContain('tester · sonnet · medium')
})

test('a plan for one agent is sent back once, and the same plan then goes through', async ($, on) => {
  const world = setup(on)
  await call($, { action: 'start', request: 'add four things' })
  const plan = { action: 'plan', files: ['a.ts', 'b.ts', 'c.ts', 'd.ts'], criteria: ['all exist'], items: [step('all four', ['a.ts', 'b.ts', 'c.ts', 'd.ts'])] }
  const first = await call($, plan)
  expect(first).toContain('Split it further')
  expect(first).toContain('4 files')
  expect(world.asked).toHaveLength(0)
  const second = await call($, plan)
  expect(second).toContain('Approved')
  expect(world.asked.at(-1)).toContain('Approve this plan?')
})

test('an agent file gives its prompt and tools to the variants', () => {
  const parsed = parseAgent('---\nname: worker\ndescription: Does one step.\ntools: Read, Grep, Edit\n---\n\nYou implement one step.\n')
  expect(parsed).toEqual({ description: 'Does one step.', tools: ['Read', 'Grep', 'Edit'], prompt: 'You implement one step.' })
  expect(parseAgent('no frontmatter')).toBeNull()
})

test('the team table shows effort and an estimated cost', () => {
  const table = teamTable({ team: [
    { role: 'worker', model: 'haiku', effort: 'low', what: 'step 1', seconds: 8, ok: true, cost: 0.0042 },
    { role: 'tester', model: 'sonnet', what: 'tests', seconds: 30, ok: true },
  ] } as any)
  expect(table).toContain('- worker · haiku · low · step 1 · 8s · ~$0.004')
  expect(table).toContain('- tester · sonnet · tests · 30s')
  expect(table).toContain('estimated at API prices: ~$0.004')
  expect(teamTable({ team: [{ role: 'worker', model: 'haiku', what: 's', seconds: 1, ok: true }] } as any)).not.toContain('cost')
})

test('a task saved by 0.8.0 loads with the new fields', async ($, on) => {
  const world = setup(on)
  await call($, { action: 'start', request: 'old task' })
  const saved = world.store.get('task:/repo')
  const { wasSplitAsked: _a, ...old } = saved
  world.store.set('task:/repo', { ...old, items: [{ text: 'x', done: false, level: 'easy', files: [], after: [], attempts: 0 }] })
  expect(await call($, { action: 'status' })).toContain('old task')
  const again = world.store.get('task:/repo')
  expect(again.wasSplitAsked).toBe(false)
  expect(again.items[0].context).toBe('')
})

test('the tester is judged by the files it wrote, not by what it says', () => {
  const reply = { ok: true, seconds: 1, text: '{"covers":{"1":"saves"},"untestable":{"2":"visual"}}' }
  const judged = judgeTests(reply, 3, ['test/a.test.ts', 'src/a.ts'])
  expect(judged.files).toEqual(['test/a.test.ts'])
  expect(judged.missing).toEqual([3])
  expect(judged.problem).toBe('')
  expect(judgeTests(reply, 1, ['src/a.ts']).problem).toContain('wrote no test')
  expect(judgeTests({ ...reply, ok: false }, 1, ['test/a.test.ts']).problem).toContain('did not finish')
  expect(['src/__tests__/x.tsx', 'pkg/a_test.go', 'AppTests.swift', 'src/a.ts', 'src/latest.ts'].map(isTestFile)).toEqual([true, true, true, false, false])
})

test('no code is marked done before the tester ran, and without tests it stops at 99', async ($, on) => {
  const world = setup(on)
  await call($, { action: 'start', request: 'add a save button' })
  await call($, PLAN)
  expect(await call($, { action: 'step', index: 1 })).toContain('Call build first')

  // No agent can start under test, which is exactly the case where there are no tests.
  expect(await call($, { action: 'build' })).toContain('stop at 99%')
  await call($, { action: 'step', index: 1 })
  world.diff = 'diff --git a/src/a.ts'
  world.verdict = MET
  await call($, { action: 'check' })
  const result = await call($, { action: 'verify' })
  expect(result).toContain(' 99%')
  expect(result).toContain('tests not proven')
})


test('untrusted tests or an untested criterion stop at 99', () => {
  const task = (tests: any) => ({
    kind: 'change', isPlanned: true, isApproved: true, items: [{ done: true }], criteria: ['a'],
    checks: { passed: true, isSkipped: false }, review: { passed: true, verdict: { criteria: [] } }, tests,
  }) as any
  expect(percent(task({ problem: '', missing: [] }))).toBe(100)
  expect(percent(task({ problem: 'the test command does not run them', missing: [] }))).toBe(99)
  expect(percent(task({ problem: '', missing: [1] }))).toBe(99)
})

test('removing or skipping a check counts as weaker', () => {
  const before = testWeight("test('a', () => { assert.equal(1, 1); assert.ok(true) })")
  expect(isWeaker(before, testWeight("test('a', () => { assert.equal(1, 1) })"))).toBe(true)
  expect(isWeaker(before, testWeight("test.skip('a', () => { assert.equal(1, 1); assert.ok(true) })"))).toBe(true)
  expect(isWeaker(before, testWeight("test('a', () => { assert.equal(1, 1); assert.ok(true); assert.ok(1) })"))).toBe(false)
})

test('an agent is kept inside its own files', () => {
  const worker = { role: 'worker' as const, files: ['src/a.ts'] }
  const tester = { role: 'tester' as const, files: [] }
  const edit = (fence: any, file_path: string) => fenceDenial(fence, 'Edit', { file_path }, '/repo')
  const bash = (command: string) => fenceDenial(worker, 'Bash', { command }, '/repo')
  expect(edit(worker, '/repo/src/a.ts')).toBeNull()
  expect(edit(worker, '/repo/src/b.ts')).toContain('may only change')
  expect(edit(worker, '/repo/src/a.ts/../b.ts')).toContain('without')
  expect(edit(worker, '/elsewhere/src/a.ts')).toContain('may only change')
  expect(edit(tester, '/repo/test/a.test.ts')).toBeNull()
  expect(edit(tester, '/repo/src/a.ts')).toContain('only test files')
  for (const command of ['echo x > src/b.ts', 'cat <<EOF >> src/b.ts', "sed -i 's/a/b/' src/b.ts", 'npm test | tee out', 'rm src/b.ts']) {
    expect(bash(command)).not.toBeNull()
  }
  for (const command of ['npm test 2>&1', 'rg "=>" src', 'git diff > /dev/null', 'cat src/b.ts | head -5']) {
    expect(bash(command)).toBeNull()
  }
})

test('sensitive means a whole word of the path', () => {
  const yes = ['src/auth/index.ts', 'src/useAuth.ts', 'api/payment_service.go', 'db/migrations/001.sql', 'src/checkout.ts']
  const no = ['src/tokenizer.ts', 'src/author.ts', 'src/design-tokens.css', 'docs/authentication.md', 'src/money.ts']
  expect(yes.filter(path => !isSensitive([path]))).toEqual([])
  expect(no.filter(path => isSensitive([path]))).toEqual([])
})

test('an old error that only moved is not new, a repeated one is', () => {
  const before = errorLines('  12:3  error  Cannot access ref  react/refs\nTests: 2 passed')
  const after = (text: string) => isOldFailure(before, errorLines(text))
  expect(after('  40:9  error  Cannot access ref  react/refs\n● Console\n> 30 | onError()')).toBe(true)
  expect(after('  12:3  error  Cannot access ref  react/refs\n  40:9  error  Cannot access ref  react/refs')).toBe(false)
  expect(after('  5:1  error  Unused variable  no-unused-vars')).toBe(false)
  expect(isOldFailure({}, {})).toBe(false)
  expect(isOldFailure(null, {})).toBe(false)
})

test('what failed before the change does not block, but stops at 99', async ($, on) => {
  const world = setup(on)
  world.testExit = 1
  world.output = 'error old lint problem'
  await call($, { action: 'start', request: 'x' })
  await call($, PLAN)
  expect(world.asked.at(-1)).toContain('Already failing before any change')
  world.diff = 'one'
  tested(world)
  await call($, { action: 'step', index: 1 })

  const same = await call($, { action: 'check' })
  expect(same).toContain(' 84%')
  expect(same).toContain('Still failing only as before')
  world.verdict = MET
  const done = await call($, { action: 'verify' })
  expect(done).toContain(' 99%')
  expect(done).toContain('old failures remain')
})

test('a new error still fails a command that was already failing', async ($, on) => {
  const world = setup(on)
  world.testExit = 1
  world.output = 'error old lint problem'
  await call($, { action: 'start', request: 'x' })
  await call($, PLAN)
  world.diff = 'one'
  tested(world)
  await call($, { action: 'step', index: 1 })
  world.output = 'error old lint problem\nerror brand new problem'

  expect(await call($, { action: 'check' })).toContain('FAILED: npm run test')
})

test("a project's own quality gate replaces plain lint", () => {
  const manifest = JSON.stringify({ scripts: { typecheck: 'tsc', lint: 'eslint .', 'quality:check': 'node q.js', test: 'jest' } })
  expect(detectChecks(['yarn.lock'], { 'package.json': manifest })).toEqual(['yarn run typecheck', 'yarn run quality:check', 'yarn run test'])
})

// ---- outside models

const GLOBAL_FILE = '/home/x/.claude/stillat99.json'
const PROJECT_FILE = '/repo/.stillat99/models.json'
const CODEX_OK = [
  '{"type":"item.completed","item":{"type":"agent_message","text":"Updated docs/a.md."}}',
  '{"type":"turn.completed","usage":{"input_tokens":3000,"output_tokens":200}}',
].join('\n')
const PATCH = 'diff --git a/docs/a.md b/docs/a.md\nindex 1..2 100644\n--- a/docs/a.md\n+++ b/docs/a.md\n@@ -1 +1 @@\n-a\n+b\n'
const CONFIG = JSON.stringify({
  models: {
    codex: { provider: 'codex', model: 'gpt-6-luna', effort: 'medium', goodFor: 'routine', strength: 2 },
    kimi: { provider: 'opencode', model: 'opencode-go/kimi-k3', strength: 1 },
    small: { provider: 'ollama', model: 'qwen3:1.7b', strength: 1 },
  },
  rules: [{ when: { paths: ['docs/**'] }, use: 'codex', must: true }],
  never: ['src/legacy/**'],
})
const DOCS_PLAN = { action: 'plan', files: ['docs/a.md'], criteria: ['the docs say b'], items: [step('update the docs', ['docs/a.md'], { level: 'trivial' })] }
const TWO_PLAN = {
  action: 'plan',
  files: ['docs/a.md', 'src/b.ts'],
  criteria: ['the docs say b', 'b works'],
  items: [step('update the docs', ['docs/a.md'], { level: 'trivial' }), step('change b', ['src/b.ts'])],
}

/** A world where the outside programs, the copy and its git answer, and every call is kept. */
function outsideWorld(world: World, on: any, over: { login?: number; keys?: string; names?: string; patch?: string; codex?: string; codexExit?: number } = {}) {
  const calls: string[][] = []
  const applied: string[] = []
  const ok = (stdout = '', exitCode = 0) => ({ value: { exitCode, stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } })
  on('agent.limits', () => ({ value: { concurrent: 5 } }))
  world.env.HOME = '/home/x'
  world.verdict = '{"ok":true,"problems":[]}'
  world.external = (argv, e) => {
    calls.push(argv)
    const line = argv.join(' ')
    if (argv[0] === 'codex' && argv[1] === 'login') return ok('', over.login ?? 0)
    if (argv[0] === 'codex' && argv[1] === 'exec') return ok(over.codex ?? CODEX_OK, over.codexExit ?? 0)
    if (argv[0] === 'opencode' && argv[1] === 'models') return ok('opencode-go/kimi-k3\nopenai/gpt-5.5\n')
    if (line.includes('ls-files -c -s')) return ok('100644 abc 0\tdocs/a.md\n100644 abc 0\tsrc/b.ts\n100644 abc 0\t.env\n')
    if (line.includes('ls-files -c -o --exclude-standard')) return ok('docs/a.md\nsrc/b.ts\n.env\n.stillat99/checks.json\n')
    if (line.includes('ls-files -d')) return ok('')
    if (argv[1] === 'grep') return over.keys ? ok(over.keys) : ok('', 1)
    if (line.includes('--cached --name-only')) return ok(over.names ?? 'docs/a.md\n')
    if (line.includes('diff --cached') && line.includes('HEAD --')) return ok(over.patch ?? PATCH)
    if (argv[0] === 'git' && argv.includes('apply')) {
      if (!argv.includes('--check')) {
        applied.push(String(e.init?.stdin))
        // What a real apply does: the file of the project is now different.
        world.files['/repo/docs/a.md'] = 'b\n'
      }

      return ok()
    }
    if (['mkdir', 'tar', 'find', 'rm'].includes(argv[0]!) || (argv[0] === 'git' && /(init|add|commit)/.test(argv.slice(-3).join(' ')))) return ok()

    return undefined
  }
  const started = () => calls.filter(argv => (argv[0] === 'codex' && argv[1] === 'exec') || (argv[0] === 'opencode' && argv[1] === 'run'))

  return { calls, applied, started }
}

test('the person is told who gets the code and chooses before anything is sent', async ($, on) => {
  const world = setup(on)
  const seen = outsideWorld(world, on)
  world.files[GLOBAL_FILE] = CONFIG
  await call($, { action: 'start', request: 'update the docs and b' })

  const reply = await call($, TWO_PLAN)
  const question = world.asked.at(-1)!
  expect(question).toContain('[codex · gpt-6-luna · medium] update the docs')
  expect(question).toContain('[sonnet · medium] change b')
  expect(question).toContain('Outside models:')
  expect(question).toContain('OpenAI (Codex) (codex): receives the code of the files of its steps')
  expect(question).toContain('without credentials, sensitive or banned files')
  expect(question).toContain('it can read other files on this computer')
  expect(question).toContain('global rule, required')
  // Nothing registered is stronger than codex, so Claude's own level is next.
  expect(question).toContain('if it fails or the review turns it down: haiku · low → haiku · high → the main session')
  expect(world.offered.at(-1)).toEqual(['Approve', 'Approve, Claude only', 'Change it'])
  expect(reply).toContain('Approved.')
  expect(seen.started()).toHaveLength(0)
  expect(world.store.get('task:/repo').items[0].chain[0]).toMatchObject({ by: 'external', name: 'codex', where: 'OpenAI (Codex)' })
})

test('Claude only sends nothing anywhere', async ($, on) => {
  const world = setup(on)
  const seen = outsideWorld(world, on)
  world.files[GLOBAL_FILE] = CONFIG
  await call($, { action: 'start', request: 'update the docs' })
  world.answers = ['Approve', 'Approve, Claude only']

  const reply = await call($, DOCS_PLAN)
  expect(reply).toContain('Claude only')
  expect(world.store.get('task:/repo').items[0].chain).toEqual([])
  expect(world.store.get('task:/repo').items[0].why).toBe('')
  expect(await call($, { action: 'status' })).not.toContain('outside model')
  tested(world)
  await call($, { action: 'build' })
  expect(seen.started()).toHaveLength(0)
})

test('a ban beats a request, and the plan says so', async ($, on) => {
  const world = setup(on)
  outsideWorld(world, on)
  world.files[GLOBAL_FILE] = CONFIG
  await call($, { action: 'start', request: 'tidy legacy' })

  await call($, { action: 'plan', files: ['src/legacy/x.ts'], criteria: ['tidy'], items: [step('tidy it', ['src/legacy/x.ts'], { asked: 'codex' })] })
  const question = world.asked.at(-1)!
  expect(question).toContain('Note: step 1: codex was not used (you asked for codex)')
  expect(question).toContain('never sent out')
  expect(question).not.toContain('Outside models:')
  expect(world.offered.at(-1)).toEqual(['Approve', 'Change it'])
})

test('a required model that is down stops the plan before the person is asked', async ($, on) => {
  const world = setup(on)
  outsideWorld(world, on, { login: 1 })
  world.files[GLOBAL_FILE] = CONFIG
  await call($, { action: 'start', request: 'update the docs' })

  const reply = await call($, DOCS_PLAN)
  expect(reply).toContain('Not shown to the person yet')
  expect(reply).toContain('codex is not logged in')
  expect(reply).toContain('Ask the person')
  expect(world.asked.some(text => text.startsWith('Approve this plan?'))).toBe(false)
})

test('a configuration with a mistake refuses the plan instead of being ignored', async ($, on) => {
  const world = setup(on)
  outsideWorld(world, on)
  world.files[PROJECT_FILE] = '{"nver":["src/billing"]}'
  await call($, { action: 'start', request: 'x' })

  const reply = await call($, PLAN)
  expect(reply).toContain('unknown field "nver"')
  expect(reply).toContain('Nothing was sent anywhere')
  expect(world.asked.some(text => text.startsWith('Approve this plan?'))).toBe(false)
  world.files[PROJECT_FILE] = '{not json'
  expect(await call($, PLAN)).toContain('not valid JSON')
})

test('the project cannot lift a ban made globally, and a rule may use a global model', async ($, on) => {
  const world = setup(on)
  outsideWorld(world, on)
  world.files[GLOBAL_FILE] = CONFIG
  world.files[PROJECT_FILE] = JSON.stringify({ never: [], rules: [{ use: 'kimi', when: { level: ['easy'] } }] })
  await call($, { action: 'start', request: 'x' })

  await call($, { action: 'plan', files: ['src/legacy/x.ts', 'src/c.ts'], criteria: ['c'], items: [step('legacy', ['src/legacy/x.ts'], { level: 'easy' }), step('c', ['src/c.ts'], { level: 'easy' })] })
  const question = world.asked.at(-1)!
  expect(question).toContain('[kimi · opencode-go/kimi-k3] c')
  expect(question).toContain('step 1: kimi was not used (project rule)')
})

test('with no configuration, nothing about outside models appears', async ($, on) => {
  const world = setup(on)
  outsideWorld(world, on)
  await call($, { action: 'start', request: 'x' })
  await call($, PLAN)
  expect(world.asked.at(-1)).not.toContain('Outside models')
  expect(world.offered.at(-1)).toEqual(['Approve', 'Change it'])
})

test('an outside step runs in a copy without credentials, and its reviewed change enters the project', async ($, on) => {
  const world = setup(on)
  const seen = outsideWorld(world, on, { names: 'docs/a.md\nsrc/b.ts\n' })
  world.files[GLOBAL_FILE] = CONFIG
  await call($, { action: 'start', request: 'update the docs' })
  await call($, DOCS_PLAN)
  tested(world)

  const result = await call($, { action: 'build' })
  const [run] = seen.started()
  expect(run!.slice(0, 3)).toEqual(['codex', 'exec', '--json'])
  const copy = run![run!.indexOf('-C') + 1]!
  expect(copy).toMatch(/^\/data\/copies\/[^/]+\/work$/)
  // The list handed to tar leaves out the credentials and the plugin's own folder.
  const listed = world.files[`${copy.replace('/work', '')}/list.txt`]!
  expect(listed).toContain('docs/a.md')
  expect(listed).not.toContain('.env')
  expect(listed).not.toContain('.stillat99')
  // Only the step's own file went into the patch; the rest was named and dropped.
  const diff = seen.calls.find(argv => argv.includes('HEAD') && argv.includes('--') && argv.includes('--no-textconv'))!
  expect(diff.slice(diff.indexOf('--') + 1)).toEqual(['docs/a.md'])
  expect(seen.applied).toEqual([PATCH])
  expect(result).toContain('step 1 (done): Updated docs/a.md. (discarded, outside its step: src/b.ts)')
  expect(result).toContain('worker · gpt-6-luna via OpenAI (Codex) · medium · step 1')
  expect(result).toContain('3k tokens · cost not reported')
  expect(result).toContain('All steps done')
  // Nothing of the copy is left, and the model never saw the project's real path.
  expect(seen.calls.some(argv => argv[0] === 'rm' && argv[2]!.startsWith('/data/copies/'))).toBe(true)
  expect(JSON.stringify(seen.calls.filter(argv => argv[0] === 'codex'))).not.toContain('/repo')
})

test('a change the review turns down never reaches the project, and the reason goes to the next attempt', async ($, on) => {
  const world = setup(on)
  const seen = outsideWorld(world, on)
  world.files[GLOBAL_FILE] = CONFIG
  await call($, { action: 'start', request: 'update the docs' })
  await call($, DOCS_PLAN)
  tested(world)
  world.verdict = '{"ok":false,"problems":["docs/a.md:1 deletes the title"]}'

  const result = await call($, { action: 'build' })
  expect(seen.applied).toEqual([])
  // codex, then the stronger kimi? none is stronger than codex here, so Claude is next and cannot start under test.
  expect(seen.started()).toHaveLength(1)
  expect(result).toContain('the review turned it down: docs/a.md:1 deletes the title')
  expect(result).toContain('failed: docs/a.md:1 deletes the title')
  expect(result).toContain('Done again after a failure')
  expect(world.store.get('task:/repo').items[0].feedback).toContain('deletes the title')
})

test('a patch that carries a link or an executable is refused whatever the review says', async ($, on) => {
  const world = setup(on)
  const seen = outsideWorld(world, on, { patch: 'diff --git a/docs/a.md b/docs/a.md\nnew file mode 120000\n' })
  world.files[GLOBAL_FILE] = CONFIG
  await call($, { action: 'start', request: 'update the docs' })
  await call($, DOCS_PLAN)
  tested(world)

  const result = await call($, { action: 'build' })
  expect(seen.applied).toEqual([])
  expect(result).toContain('not an ordinary one')
})

test('a file with something that looks like a key is never sent, not even as the step itself', async ($, on) => {
  const world = setup(on)
  const seen = outsideWorld(world, on, { keys: 'docs/a.md\n' })
  world.files[GLOBAL_FILE] = CONFIG
  await call($, { action: 'start', request: 'update the docs' })
  await call($, DOCS_PLAN)
  tested(world)

  const result = await call($, { action: 'build' })
  expect(seen.started()).toHaveLength(0)
  expect(result).toContain('docs/a.md: it holds something that looks like a key, so nothing was sent')
})

test('a ban added after approval still holds when the step runs', async ($, on) => {
  const world = setup(on)
  const seen = outsideWorld(world, on)
  world.files[GLOBAL_FILE] = CONFIG
  await call($, { action: 'start', request: 'update the docs' })
  await call($, DOCS_PLAN)
  tested(world)
  world.files[GLOBAL_FILE] = JSON.stringify({ ...JSON.parse(CONFIG), never: ['docs'] })

  const result = await call($, { action: 'build' })
  expect(seen.started()).toHaveLength(0)
  expect(result).toContain('is on the list of files never sent out')
})

test('a failed outside run is reported with its reason and the step goes back up the chain', async ($, on) => {
  const world = setup(on)
  const seen = outsideWorld(world, on, { codex: '{"type":"turn.failed","error":{"message":"quota exceeded"}}', codexExit: 1 })
  world.files[GLOBAL_FILE] = CONFIG
  await call($, { action: 'start', request: 'update the docs' })
  await call($, DOCS_PLAN)
  tested(world)

  const result = await call($, { action: 'build' })
  expect(seen.started()).toHaveLength(1)
  expect(result).toContain('codex did not finish: quota exceeded')
  expect(result).toContain('Left for you')
})

test('the models action says what is registered, what is ready and what this computer has', async ($, on) => {
  const world = setup(on)
  outsideWorld(world, on)
  world.files[GLOBAL_FILE] = CONFIG
  const report = await call($, { action: 'models' })
  expect(report).toContain(`global: ${GLOBAL_FILE}`)
  expect(report).toContain(`Found: ${GLOBAL_FILE}`)
  expect(report).toContain('- codex · codex · gpt-6-luna · medium · strength 2 · OpenAI (Codex) · ready · for: routine')
  expect(report).toContain('Never sent out: src/legacy/**')
  expect(report).toContain('global · required')
  expect(report).toContain('On this computer:')
  world.files[GLOBAL_FILE] = '{"nver":1}'
  expect(await call($, { action: 'models' })).toContain('PROBLEM:')
})

test('starting a task tells Claude which outside models exist and when to use them', async ($, on) => {
  const world = setup(on)
  outsideWorld(world, on)
  world.files[GLOBAL_FILE] = CONFIG
  const started = await call($, { action: 'start', request: 'x' })
  expect(started).toContain('Outside models you may give routine steps to')
  expect(started).toContain('- codex · OpenAI (Codex) · strength 2 · for: routine')
  expect(started).toContain('Never sent out: src/legacy/**')
  expect(started).toContain('`asked`')
  // The models are there to be used: routine steps go to them unless a decision is involved.
  expect(started).toContain('give every routine step to the one whose "for" fits it')
  world.files[GLOBAL_FILE] = ''
  delete world.files[GLOBAL_FILE]
  expect(await call($, { action: 'start', request: 'y' })).not.toContain('Outside models')
})
