import { expect, test } from 'claude-code/testing'

import type { Item, Link } from '../types'
import {
  EMPTY, callFor, checkConfig, forbidden, isPrivate, matches, mergeConfig, ollamaHas, outsidePrompt, parseCodex, parseConfig, parseOpenCode, parseReview, patchProblem, providersOf, resolve, whyNotOutside,
} from './external'
import type { Config } from './external'
import { pathOf } from './shell'
import { chainOf, label, linkLabel, linkOf, nextWave, runSteps, teamPlan, teamTable, waves } from './team'

const must = (text: string, source: 'project' | 'global' = 'project') => {
  const config = parseConfig(text, source)
  if (typeof config === 'string') throw new Error(config)

  return config
}

const GLOBAL = must(
  JSON.stringify({
    models: {
      codex: { provider: 'codex', model: 'gpt-6-luna', effort: 'medium', goodFor: 'routine', strength: 2, parallel: 2 },
      kimi: { provider: 'opencode', model: 'opencode-go/kimi-k3', goodFor: 'docs', strength: 1 },
      big: { provider: 'opencode', model: 'opencode-go/glm-5.4', strength: 3 },
    },
    rules: [{ when: { level: ['trivial', 'easy'] }, use: 'kimi' }],
    never: ['src/legacy/**'],
    parallel: 4,
  }),
  'global',
)

type Step = Pick<Item, 'text' | 'level' | 'files' | 'type' | 'asked' | 'executor' | 'why'>
const step = (more: Partial<Step> = {}): Step => ({ text: 'a step', level: 'easy', files: ['src/a.ts'], type: '', asked: '', executor: '', why: '', ...more })
const names = (chain: Link[]) => chain.map(link => (link.by === 'external' ? link.name : `${link.model}/${link.effort}`))

test('a configuration is read strictly: a typo must not lose a ban', () => {
  expect(parseConfig('{', 'global')).toContain('not valid JSON')
  expect(parseConfig('{"nver":["a"]}', 'global')).toContain('unknown field "nver"')
  expect(parseConfig('{"models":{"x":{"provider":"gemini","model":"m"}}}', 'global')).toContain('provider must be one of')
  expect(parseConfig('{"models":{"claude":{"provider":"codex","model":"m"}}}', 'global')).toContain('not claude')
  expect(parseConfig('{"models":{"x":{"provider":"codex","model":"--dangerously-bypass"}}}', 'global')).toContain('model id')
  expect(parseConfig('{"models":{"x":{"provider":"codex","model":"a b"}}}', 'global')).toContain('model id')
  expect(parseConfig('{"models":{"x":{"provider":"codex","model":"m","command":"rm"}}}', 'global')).toContain('unknown field "command"')
  expect(parseConfig('{"rules":[{"use":"bad name!"}]}', 'global')).toContain('rules[0].use')
  expect(checkConfig(must('{"rules":[{"use":"ghost"}]}'))).toContain('"ghost"')
  expect(checkConfig(GLOBAL)).toBeNull()
  expect(parseConfig('{"never":["/etc"]}', 'global')).toContain('relative')
  expect(parseConfig('{"never":["../x"]}', 'global')).toContain('inside it')
  expect(parseConfig('{"parallel":0}', 'global')).toContain('parallel')
  expect(parseConfig('{"models":{"x":{"provider":"codex","model":"m","strength":9}}}', 'global')).toContain('strength')
  expect(typeof parseConfig('{}', 'global')).toBe('object')
  expect(GLOBAL.models.codex).toEqual({ provider: 'codex', model: 'gpt-6-luna', effort: 'medium', goodFor: 'routine', strength: 2, parallel: 2 })
})

test('the project wins, but a ban from either file stays', () => {
  const project = must('{"models":{"codex":{"provider":"codex","model":"gpt-7"}},"never":["secret-notes/"],"parallel":2,"rules":[{"use":"opus","when":{"type":["db"]}}]}')
  const merged = mergeConfig(GLOBAL, project)
  expect(merged.models.codex!.model).toBe('gpt-7')
  expect(merged.models.kimi).toBeDefined()
  expect(merged.never).toEqual(['src/legacy/**', 'secret-notes/'])
  expect(merged.parallel).toBe(2)
  expect(merged.rules.map(rule => rule.source)).toEqual(['project', 'global'])
  expect(mergeConfig(GLOBAL, EMPTY).never).toEqual(['src/legacy/**'])
})

test('a pattern naming a folder covers what is inside; case never matters', () => {
  expect(matches('src/legacy', 'src/legacy/a.ts')).toBe(true)
  expect(matches('src/legacy/', 'src/Legacy/deep/a.ts')).toBe(true)
  expect(matches('src/legacy/**', 'src/legacy/a.ts')).toBe(true)
  expect(matches('**/*.sql', 'db/x/y.sql')).toBe(true)
  expect(matches('*.sql', 'db/y.sql')).toBe(false)
  expect(matches('docs/*.md', 'docs/a.md')).toBe(true)
  expect(matches('docs/*.md', 'docs/sub/a.md')).toBe(false)
  expect(matches('src/bill', 'src/legacy/a.ts')).toBe(false)
  expect(matches('a.b', 'aXb')).toBe(false)
})

test('credentials, sensitive code and banned paths never leave', () => {
  for (const path of ['.env', '.env.local', 'app/.env.production', 'keys/server.pem', 'id_rsa', 'config/.npmrc', '.aws/config', 'secrets.json', 'infra/prod.tfvars', 'a/service-account-x.json']) {
    expect(isPrivate(path)).toBe(true)
  }
  for (const path of ['src/environment.ts', 'docs/keys.md', 'src/monkey.ts', 'README.md']) expect(isPrivate(path)).toBe(false)
  expect(forbidden('src/auth/login.ts', [])).toContain('sensitive')
  expect(forbidden('src/legacy/x.ts', ['src/legacy/**'])).toContain('never sent out')
  expect(forbidden('src/ui/x.ts', ['src/legacy/**'])).toBeNull()
  expect(whyNotOutside([], [])).toContain('no files')
  expect(whyNotOutside(['src/a.ts', '.env'], [])).toContain('.env')
  // The copy holds the project only: a file of another folder cannot be given to an outside model.
  expect(whyNotOutside(['src/a.ts', '/work/other-repo/src/b.ts'], [])).toContain('outside the project')
})

test('with no configuration nothing changes', () => {
  expect(resolve(step(), EMPTY)).toEqual({ chain: [], why: '', notes: [] })
  expect(resolve(step({ executor: 'codex', why: 'cheap' }), EMPTY)).toEqual({ chain: [], why: '', notes: [] })
  // Without a model of its own there is nothing to ask for.
  expect(resolve(step({ asked: 'codex' }), EMPTY).problem).toContain('no such model')
})

test('a ban beats what the person asked for, and says so', () => {
  const config = must('{"models":{"codex":{"provider":"codex","model":"m"}},"never":["src/legacy"],"rules":[{"use":"codex","must":true}]}')
  const banned = resolve(step({ files: ['src/legacy/tax.ts'], asked: 'codex' }), config)
  expect(banned.chain).toEqual([])
  expect(banned.notes[0]).toContain('never sent out')
  const sensitive = resolve(step({ files: ['src/auth/token.ts'] }), config)
  expect(sensitive.chain).toEqual([])
  expect(sensitive.notes[0]).toContain('sensitive')
  expect(resolve(step({ files: [] }), config).notes[0]).toContain('no files')
  expect(resolve(step({ files: ['src/a.ts', '.env'] }), config).chain).toEqual([])
})

test('the order: conversation, project rules, global rules, Claude, then Claude agents as before', () => {
  const project = must(
    '{"models":{"mine":{"provider":"opencode","model":"opencode-go/m","strength":1}},"rules":[{"when":{"type":["docs"]},"use":"mine","must":true},{"when":{"level":["easy"]},"use":"mine"}]}',
  )
  const merged = mergeConfig(GLOBAL, project)
  // The conversation beats a required project rule.
  const asked = resolve(step({ type: 'docs', asked: 'codex' }), merged)
  expect(names(asked.chain)[0]).toBe('codex')
  expect(asked.why).toBe('you asked for codex')
  // Project rule beats the global one (global: easy → kimi).
  expect(names(resolve(step({ type: 'docs' }), merged).chain)[0]).toBe('mine')
  expect(resolve(step({ type: 'docs' }), merged).why).toContain('project rule, required')
  // Only the global rule matches: easy → kimi.
  const globalOnly = resolve(step({ level: 'trivial' }), mergeConfig(GLOBAL, EMPTY))
  expect(names(globalOnly.chain)[0]).toBe('kimi')
  expect(globalOnly.why).toBe('global rule')
  // No rule matches: Claude chooses, with a reason.
  const own = resolve(step({ level: 'normal', executor: 'codex', why: 'mechanical rename' }), mergeConfig(GLOBAL, EMPTY))
  expect(names(own.chain)[0]).toBe('codex')
  expect(own.why).toContain('mechanical rename')
  // Nothing matches and Claude chose nothing: the agents that always ran it.
  expect(resolve(step({ level: 'normal' }), mergeConfig(GLOBAL, EMPTY)).chain).toEqual([])
})

test('Claude may change a preference with a reason, never a requirement', () => {
  const merged = mergeConfig(GLOBAL, EMPTY)
  const preferred = step({ level: 'trivial' })
  expect(names(resolve(preferred, merged).chain)[0]).toBe('kimi')
  const changed = resolve({ ...preferred, executor: 'codex', why: 'touches two modules' }, merged)
  expect(names(changed.chain)[0]).toBe('codex')
  expect(changed.why).toContain('over your preference for kimi')
  const unexplained = resolve({ ...preferred, executor: 'codex' }, merged)
  expect(names(unexplained.chain)[0]).toBe('kimi')
  expect(unexplained.notes[0]).toContain('without saying why')
  const required = mergeConfig(GLOBAL, must('{"rules":[{"use":"kimi","must":true}]}'))
  expect(names(resolve({ ...preferred, executor: 'codex', why: 'because' }, required).chain)[0]).toBe('kimi')
  expect(resolve({ ...step(), executor: 'ghost', why: 'x' }, merged).problem).toContain('not registered')
})

test('two required models for one step send it back to be split', () => {
  const config = mergeConfig(GLOBAL, must('{"rules":[{"use":"kimi","must":true,"when":{"paths":["docs/**"]}},{"use":"codex","must":true,"when":{"paths":["src/**"]}}]}'))
  const both = resolve(step({ files: ['docs/a.md', 'src/b.ts'] }), config)
  expect(both.problem).toContain('split the step')
  expect(resolve(step({ files: ['docs/a.md'] }), config).problem).toBeUndefined()
})

test('a required rule needs one file to match, a preference needs them all', () => {
  const required = must('{"models":{"a":{"provider":"codex","model":"m"}},"rules":[{"use":"a","must":true,"when":{"paths":["docs/**"]}}]}')
  const preferred = must('{"models":{"a":{"provider":"codex","model":"m"}},"rules":[{"use":"a","when":{"paths":["docs/**"]}}]}')
  const mixed = step({ files: ['docs/a.md', 'src/b.ts'] })
  expect(resolve(mixed, required).chain.length).toBeGreaterThan(0)
  expect(resolve(mixed, preferred).chain).toEqual([])
  expect(resolve(step({ files: ['docs/a.md'] }), preferred).chain.length).toBeGreaterThan(0)
})

test('the chain climbs outside models by strength, then Claude, then the main session', () => {
  const merged = mergeConfig(GLOBAL, EMPTY)
  const { chain } = resolve(step({ level: 'normal', asked: 'kimi' }), merged)
  // kimi (1) → codex (2) is the next stronger, then two Claude attempts at the step's own level.
  expect(names(chain)).toEqual(['kimi', 'codex', 'sonnet/medium', 'opus/high'])
  expect(names(resolve(step({ level: 'normal', asked: 'big' }), merged).chain)).toEqual(['big', 'sonnet/medium', 'opus/high'])
  const down = { codex: 'not logged in' }
  expect(names(resolve(step({ level: 'normal', asked: 'kimi' }), merged, down).chain)).toEqual(['kimi', 'big', 'sonnet/medium', 'opus/high'])
})

test('a model that is down stops a requirement but only a note for a preference', () => {
  const merged = mergeConfig(GLOBAL, EMPTY)
  const asked = resolve(step({ asked: 'codex' }), merged, { codex: 'codex is not logged in' })
  expect(asked.problem).toContain('not logged in')
  expect(asked.problem).toContain('Ask the person')
  const preference = resolve(step({ level: 'trivial' }), merged, { kimi: 'opencode is not installed' })
  expect(preference.chain).toEqual([])
  expect(preference.notes[0]).toContain('Claude does this step')
})

test('naming Claude in a rule or in the conversation picks its rung', () => {
  const merged = mergeConfig(GLOBAL, must('{"rules":[{"use":"opus","when":{"type":["db"]}}]}'))
  expect(names(resolve(step({ type: 'db' }), merged).chain)).toEqual(['opus/high', 'opus/high'])
  expect(resolve(step({ asked: 'claude' }), merged).chain).toEqual([])
  expect(names(resolve(step({ asked: 'sonnet' }), merged).chain)).toEqual(['sonnet/medium', 'opus/high'])
})

test('a step with no chain of its own runs as it always did', () => {
  const old = { text: 't', done: false, files: ['a.ts'], level: 'easy', context: '', after: [], attempts: 0 } as unknown as Item
  expect(chainOf(old).map(link => linkLabel(link))).toEqual(['haiku · high', 'sonnet · medium'])
  expect(linkLabel(linkOf({ ...old, attempts: 5 }))).toBe('sonnet · medium')
  const sensitive = { ...old, files: ['src/auth/a.ts'] } as Item
  expect(chainOf(sensitive).map(link => linkLabel(link))).toEqual(['opus · high', 'opus · high'])
})

test('how each program is called keeps it inside its copy', () => {
  const codex = callFor(GLOBAL.models.codex!, '/data/copy/work', '/data/idle', 'PROMPT')
  expect(codex.argv.slice(0, 3)).toEqual(['codex', 'exec', '--json'])
  expect(codex.argv).toContain('workspace-write')
  expect(codex.argv.join(' ')).toContain('-C /data/copy/work')
  expect(codex.argv.join(' ')).toContain('model_reasoning_effort="medium"')
  expect(codex.argv.at(-1)).toBe('-')
  expect(codex.argv.join(' ')).not.toMatch(/dangerously|danger-full|bypass/)
  expect(codex.stdin).toBe('PROMPT')

  const open = callFor(GLOBAL.models.kimi!, '/data/copy/work', '/data/idle', 'PROMPT')
  expect(open.argv).toEqual(['opencode', 'run', '--standalone', '--format', 'json', '-m', 'opencode-go/kimi-k3'])
  expect(open.argv.join(' ')).not.toMatch(/--auto|yolo|dangerously/)
  expect(open.env.XDG_CONFIG_HOME).toBe('/data/idle')
  // The program takes its working folder from PWD; left as the parent's it would work in the real project.
  expect(open.env.PWD).toBe('/data/copy/work')
  expect(open.env.OPENCODE_DISABLE_PROJECT_CONFIG).toBe('1')
  const rules = JSON.parse(open.env.OPENCODE_CONFIG_CONTENT!).permissions as { action: string; resource: string; effect: string }[]
  expect(rules[0]).toEqual({ action: '*', resource: '*', effect: 'deny' })
  expect(rules.some(rule => rule.action === 'shell' || rule.action === 'webfetch')).toBe(false)
  expect(rules.at(-1)).toEqual({ action: 'external_directory', resource: '/data/copy/work/*', effect: 'allow' })

  const local = callFor({ provider: 'ollama', model: 'qwen3:1.7b', goodFor: '', strength: 1 }, '/d', '/i', 'p')
  expect(local.argv.at(-1)).toBe('ollama/qwen3:1.7b')
})

test('who gets the code is said in words, and only local runs are free of it', () => {
  const link = (name: string) => resolve(step({ asked: name }), GLOBAL).chain[0] as Extract<Link, { by: 'external' }>
  expect(link('codex').where).toBe('OpenAI (Codex)')
  expect(link('kimi').where).toBe('OpenCode Go')
  expect(link('codex').isRemote).toBe(true)
  const local = must('{"models":{"small":{"provider":"ollama","model":"qwen3:1.7b"},"cloud":{"provider":"ollama","model":"gpt-oss:120b-cloud"}}}')
  expect((resolve(step({ asked: 'small' }), local).chain[0] as any).isRemote).toBe(false)
  expect((resolve(step({ asked: 'small' }), local).chain[0] as any).where).toBe('Ollama on this computer')
  expect((resolve(step({ asked: 'cloud' }), local).chain[0] as any).isRemote).toBe(true)
  const plan = providersOf([{ chain: resolve(step({ asked: 'kimi' }), GLOBAL).chain }, { chain: resolve(step({ asked: 'codex' }), GLOBAL).chain }])
  expect(plan.map(one => one.where).sort()).toEqual(['OpenAI (Codex)', 'OpenCode Go'])
})

// Recorded from the real programs on this machine.
const CODEX_OUT = [
  '{"type":"thread.started","thread_id":"01a2"}',
  '{"type":"turn.started"}',
  '{"type":"item.completed","item":{"id":"item_0","type":"agent_message","text":"I will check the file."}}',
  '{"type":"item.completed","item":{"id":"item_2","type":"command_execution","command":"cat >> src/a.js","aggregated_output":"","exit_code":0,"status":"completed"}}',
  '{"type":"item.completed","item":{"id":"item_3","type":"agent_message","text":"Added `triple(n)` to src/a.js."}}',
  '{"type":"turn.completed","usage":{"input_tokens":38967,"cached_input_tokens":25876,"output_tokens":185,"reasoning_output_tokens":0}}',
].join('\n')

const OPENCODE_OUT = [
  '{"type":"step_start","timestamp":1,"part":{"type":"step-start"}}',
  '{"type":"tool_use","part":{"type":"tool","tool":"read","state":{"status":"error","error":"Permission denied: external_directory"}}}',
  '{"type":"step_finish","part":{"type":"step-finish","cost":0.000297618,"tokens":{"input":1251,"output":109,"reasoning":73,"cache":{"read":256,"write":0}}}}',
  '{"type":"step_finish","part":{"type":"step-finish","cost":0.000102042,"tokens":{"input":87,"output":57,"reasoning":83,"cache":{"read":1664,"write":0}}}}',
  '{"type":"text","part":{"type":"text","text":"Added triple to src/a.js."}}',
].join('\n')

test('what Codex and OpenCode print is read for the answer, the use and the price', () => {
  expect(parseCodex(CODEX_OUT, 0)).toEqual({ ok: true, text: 'Added `triple(n)` to src/a.js.', tokens: 39152 })
  expect(parseCodex(CODEX_OUT, 1).ok).toBe(false)
  expect(parseCodex('{"type":"turn.failed","error":{"message":"quota exceeded"}}', 1)).toEqual({ ok: false, text: 'quota exceeded' })
  // Cut off before the end: no finished turn, so it cannot count.
  expect(parseCodex(CODEX_OUT.split('\n').slice(0, 4).join('\n'), 0).ok).toBe(false)
  expect(parseCodex('', 0).ok).toBe(false)

  const out = parseOpenCode(OPENCODE_OUT, 0)
  expect(out.ok).toBe(true)
  expect(out.text).toBe('Added triple to src/a.js.')
  expect(out.tokens).toBe(1251 + 109 + 73 + 87 + 57 + 83)
  expect(Math.abs(out.cost! - 0.00039966) < 1e-9).toBe(true)
  expect(parseOpenCode('{"type":"error","error":{"type":"provider.auth","message":"Request failed: 400"}}', 1)).toEqual({ ok: false, text: 'Request failed: 400' })
  expect(parseOpenCode('not json at all', 0).ok).toBe(false)
})

test('the project path never reaches the prompt', () => {
  const prompt = outsidePrompt({
    request: 'fix /repo/src/a.ts',
    criteria: ['it works'],
    step: 'edit /repo/src/a.ts',
    files: ['src/a.ts'],
    context: 'see /repo/src/b.ts:4',
    tests: ['test/a.test.ts'],
    earlier: [],
    feedback: 'touched /repo',
    root: '/repo',
  })
  expect(prompt).not.toContain('/repo')
  expect(prompt).toContain('edit src/a.ts')
  expect(prompt).toContain('see src/b.ts:4')
  expect(prompt).toContain('BLOCKED:')
  expect(prompt).toContain('test/a.test.ts')
})

test('a patch from outside may not carry links, modes, binaries or submodules', () => {
  const fine = 'diff --git a/src/a.ts b/src/a.ts\nindex 1..2 100644\n--- a/src/a.ts\n+++ b/src/a.ts\n@@ -1 +1 @@\n-a\n+b\n'
  expect(patchProblem(fine)).toBeNull()
  expect(patchProblem('diff --git a/x b/x\nnew file mode 100644\n--- /dev/null\n+++ b/x\n')).toBeNull()
  expect(patchProblem('diff --git a/x b/x\nnew file mode 120000\n')).toContain('not an ordinary')
  expect(patchProblem('diff --git a/x b/x\nnew file mode 100755\n')).toContain('not an ordinary')
  expect(patchProblem('diff --git a/x b/x\nold mode 100644\nnew mode 100755\n')).toContain('mode')
  expect(patchProblem('diff --git a/x b/x\nGIT binary patch\n')).toContain('binary')
  expect(patchProblem('Subproject commit abc')).toContain('submodule')
})

test('the review answer is read, and a doubtful one is not an approval', () => {
  expect(parseReview('{"ok":true,"problems":[]}')).toEqual({ ok: true, problems: [] })
  expect(parseReview('Here: {"ok":false,"problems":["a.ts:3 removes a check"]}')).toEqual({ ok: false, problems: ['a.ts:3 removes a check'] })
  expect(parseReview('{"ok":"yes"}')).toBeNull()
  expect(parseReview('fine')).toBeNull()
})

test('a local Ollama is asked for its models, by exact name', () => {
  const json = '{"models":[{"name":"qwen3:1.7b"},{"name":"all-minilm:latest"}]}'
  expect(ollamaHas(json, 'qwen3:1.7b')).toBe(true)
  expect(ollamaHas(json, 'all-minilm')).toBe(true)
  expect(ollamaHas(json, 'qwen3')).toBe(false)
  expect(ollamaHas('', 'x')).toBe(false)
})

const out = (name: string, files: string[], more: Partial<Item> = {}): Item => {
  const level = more.level ?? 'easy'

  return {
    text: name, done: false, files, level, context: '', after: [], attempts: 0, type: '', asked: '', executor: '', why: '', feedback: '',
    chain: name === 'none' ? [] : resolve(step({ asked: name, files, level }), GLOBAL).chain,
    ...more,
  } as Item
}

test('an outside model carries only as many steps at once as it was allowed', () => {
  const items = [out('codex', ['a.ts']), out('codex', ['b.ts']), out('codex', ['c.ts']), out('kimi', ['d.ts'])]
  const limits = { codex: 2 }
  expect(nextWave(items, 5, [], limits)).toEqual([0, 1, 3])
  expect(nextWave(items, 5, [0, 1], limits)).toEqual([3])
  expect(nextWave(items, 5, [0], limits)).toEqual([1, 3])
  expect(nextWave(items, 5, [])).toEqual([0, 1, 2, 3])
  expect(waves(items, 5, limits)).toEqual([[0, 1, 3], [2]])
  // The total counts all of them.
  expect(nextWave(items, 2, [], limits)).toEqual([0, 1])
})

test('a failed outside step climbs the chain and ends with the main session', async () => {
  const files = ['a0']
  const tried: string[] = []
  const reviews = ['the review turned it down: it removed a check', 'changed nothing']
  const { items, reports } = await runSteps([out('kimi', ['a.ts'], { level: 'normal' })], 3, {
    snapshot: async () => files[0]!,
    run: async (_i, link, items) => {
      tried.push(linkLabel(link))
      const feedback = reviews.shift()
      if (feedback !== undefined) return { text: 'no', ok: false, seconds: 3, feedback: feedback.startsWith('the review') ? feedback : undefined, tokens: 900, cost: 0.002 }
      files[0] = 'new'

      return { text: 'done', ok: true, seconds: 2 }
    },
    progress: async () => undefined,
  })
  // kimi fails, codex (the next stronger one) fails, Claude's own level then does it.
  expect(tried).toEqual(['kimi · opencode-go/kimi-k3', 'codex · gpt-6-luna · medium', 'sonnet · medium'])
  expect(items[0]!.done).toBe(true)
  expect(items[0]!.attempts).toBe(2)
  expect(reports.join('\n')).toContain('changed nothing')

  // When everything fails, the step is left for the main session.
  const none = await runSteps([out('kimi', ['a.ts'])], 3, {
    snapshot: async () => 'same',
    run: async () => ({ text: 'x', ok: false, seconds: 1 }),
    progress: async () => undefined,
  })
  expect(none.items[0]!.done).toBe(false)
  expect(none.items[0]!.attempts).toBe(4)
})

test('the reason an attempt was turned down reaches the next one and the table', async () => {
  const seen: string[] = []
  const files = ['x']
  const team: any[] = []
  const { items } = await runSteps([out('kimi', ['a.ts'])], 3, {
    snapshot: async () => files[0]!,
    run: async (_i, _link, current) => {
      seen.push(current[0]!.feedback)
      if (seen.length === 1) return { text: 'ok', ok: false, seconds: 5, feedback: 'it deleted a test', tokens: 1200 }
      files[0] = 'y'

      return { text: 'done', ok: true, seconds: 1 }
    },
    progress: async (_items, members) => void team.push(...members),
  })
  expect(seen).toEqual(['', 'it deleted a test'])
  expect(items[0]!.feedback).toBe('')
  expect(team[0]).toMatchObject({ provider: 'OpenCode Go', tokens: 1200, ok: false, problem: 'it deleted a test' })
  const table = teamTable({ team } as any)
  expect(table).toContain('worker · opencode-go/kimi-k3 via OpenCode Go · step 1 · 5s · 1k tokens · cost not reported · failed: it deleted a test')
  expect(table).toContain('Done again after a failure: step 1')
  const local = teamTable({ team: [{ role: 'worker', model: 'qwen3:1.7b', what: 'step 1', seconds: 9, ok: true, provider: 'Ollama on this computer', isLocal: true }] } as any)
  expect(local).toContain('local, no cost')
})

test('the plan names the outside model, who gets the code, and where a failure goes', () => {
  const items = [out('codex', ['a.ts'], { why: 'you asked for codex' }), out('none', ['b.ts'])]
  const text = teamPlan({ files: ['a.ts', 'b.ts'], items, limits: { total: 4, models: { codex: 1 } } })
  expect(text).toContain('step 1 · outside model · codex · gpt-6-luna · medium')
  expect(text).toContain('you asked for codex · the code of these files goes to OpenAI (Codex)')
  expect(text).toContain('if it fails or the review turns it down: big')
  expect(text).toContain('→ the main session')
  expect(text).toContain('step 2 · worker · haiku · high')
  expect(text).toContain('up to 4 at once')
  expect(text).toContain('only after Claude reviewed it')
  expect(label({ model: 'haiku', effort: 'low' })).toBe('haiku · low')
  // One step with an outside model is not the main session's.
  expect(teamPlan({ files: ['a.ts'], items: [items[0]!] })).not.toContain('the main session does it')
})

test('a plan without outside models reads as before', () => {
  const plain = [out('none', ['a.ts'])]
  expect(teamPlan({ files: ['a.ts', 'b.ts'], items: plain })).not.toContain('outside')
  const config: Config = EMPTY
  expect(resolve(step(), config).chain).toEqual([])
})

test('a file of another repository is read by its full path, so a change there is seen', () => {
  expect(pathOf('/repo', 'src/a.ts')).toBe('/repo/src/a.ts')
  // Under the root it would be /repo//work/lib/b.ts, which never exists: every step on it looked like "changed nothing".
  expect(pathOf('/repo', '/work/lib/b.ts')).toBe('/work/lib/b.ts')
})
