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
  files: Record<string, string>
  sql: string[]
  hits: string
  store: Map<string, any>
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
    files: { '/repo/package.json': '{"scripts":{"test":"jest"}}' },
    sql: [],
    hits: '',
    store: new Map(),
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
