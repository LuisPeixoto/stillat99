// The copy an outside model works in. It holds the project without what must never leave, it has no git
// of its own inside it (a model could rewrite that and make the next git command run its code), and what
// comes back is a patch of only the files the step owns.
import type { EngineInterface } from 'claude-code'

import { SECRET_PATTERNS, forbidden } from './external'
import { git } from './shell'

export type Copy = {
  dir: string
  /** What the model sees and may change. */
  work: string
  /** The baseline, kept outside `work` where the model cannot reach it. */
  gitDir: string
  /** Files left out and why, for the report. */
  left: { path: string; why: string }[]
}

type Made = { copy: Copy } | { problem: string }

const IDENTITY = ['-c', 'user.name=stillat99', '-c', 'user.email=stillat99@localhost', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', '-c', 'core.autocrlf=false']

const inside = (copy: Copy, args: string[]) => ['git', '-c', 'core.quotepath=off', ...IDENTITY, `--git-dir=${copy.gitDir}`, `--work-tree=${copy.work}`, ...args]

async function run($: EngineInterface, argv: string[], cwd?: string, stdin?: string, env?: Record<string, string>) {
  const ran = await $.process.run(argv, { cwd, stdin, env, timeoutMs: 120_000 })
  if (ran.exitCode !== 0) throw new Error(`${argv[0]} ${argv[1] ?? ''} failed: ${ran.stderr.slice(0, 200)}`)

  return ran.stdout
}

const names = (text: string) => text.split('\n').filter(line => line && !line.startsWith('"'))

/**
 * Builds the copy of `root` under `base`. `files` are the ones of the step: if any of them is one that may
 * not leave, nothing is made and the reason comes back.
 */
export async function makeCopy($: EngineInterface, o: { root: string; base: string; id: string; never: readonly string[]; files: readonly string[] }): Promise<Made> {
  const { root } = o
  const tracked = await git($, root, ['ls-files', '-c', '-s'])
  // Submodules show up as one entry of mode 160000: their content is another repository's.
  const gitlinks = new Set(tracked.split('\n').filter(line => line.startsWith('160000 ')).map(line => line.split('\t')[1]!))
  const listed = [...new Set([...names(await git($, root, ['ls-files', '-c', '-o', '--exclude-standard'])).filter(path => !path.endsWith('/'))])]
  const deleted = new Set(names(await git($, root, ['ls-files', '-d'])))

  const left: Copy['left'] = []
  const kept: string[] = []
  for (const path of listed) {
    // The plugin's own notes about the task are not the project's.
    if (deleted.has(path) || gitlinks.has(path) || path.startsWith('.stillat99/')) continue
    const why = forbidden(path, o.never)
    if (why) left.push({ path, why })
    else kept.push(path)
  }

  // Files with something that looks like a key inside. A search that cannot run is a refusal, not a pass.
  const search = await $.process.run(['git', 'grep', '-l', '-I', '-i', '-E', '--untracked', ...SECRET_PATTERNS.flatMap(pattern => ['-e', pattern])], { cwd: root, timeoutMs: 120_000 })
  if (search.exitCode > 1) return { problem: `the search for keys in the project failed, so nothing was sent: ${search.stderr.slice(0, 160)}` }
  const secret = new Set(names(search.stdout))
  for (const path of kept.filter(one => secret.has(one))) left.push({ path, why: 'it holds something that looks like a key' })
  const sent = kept.filter(path => !secret.has(path))

  const refused = o.files.map(file => left.find(one => one.path === file || file.startsWith(`${one.path}/`))).find(Boolean)
  if (refused) return { problem: `${refused.path}: ${refused.why}, so nothing was sent` }
  if (sent.length === 0) return { problem: 'nothing in the project may be sent' }

  const dir = `${o.base}/copies/${o.id}`
  const copy: Copy = { dir, work: `${dir}/work`, gitDir: `${dir}/baseline.git`, left }
  try {
    await run($, ['mkdir', '-p', copy.work])
    await $.fs.write(`${dir}/list.txt`, `${sent.join('\n')}\n`)
    // No extended attributes: on a Mac they travel as extra "._" files.
    const env = { COPYFILE_DISABLE: '1' }
    await run($, ['tar', '-cf', `${dir}/files.tar`, '-T', `${dir}/list.txt`], root, undefined, env)
    await run($, ['tar', '-xf', `${dir}/files.tar`, '-C', copy.work], undefined, undefined, env)
    // A link could point at what was left out.
    await run($, ['find', copy.work, '-type', 'l', '-delete'])
    await run($, ['git', `--git-dir=${copy.gitDir}`, `--work-tree=${copy.work}`, 'init', '-q'])
    await run($, inside(copy, ['add', '-A']))
    await run($, inside(copy, ['commit', '-q', '--allow-empty', '-m', 'base']))
  } catch (error) {
    await dropCopy($, o.base, copy)

    return { problem: `could not make the copy: ${String(error).slice(0, 200)}` }
  }

  return { copy }
}

export type Changes = { patch: string; outside: string[] }

/** What the model changed. Only the files `isAllowed` accepts go into the patch; the rest is named, not kept. */
export async function changes($: EngineInterface, copy: Copy, isAllowed: (path: string) => boolean): Promise<Changes> {
  await run($, inside(copy, ['add', '-A']))
  const changed = names(await run($, inside(copy, ['diff', '--cached', '--name-only', '--no-renames', 'HEAD'])))
  const allowed = changed.filter(isAllowed)
  const outside = changed.filter(path => !isAllowed(path))
  if (allowed.length === 0) return { patch: '', outside }
  const patch = await run($, inside(copy, ['diff', '--cached', '--no-ext-diff', '--no-textconv', '--no-renames', 'HEAD', '--', ...allowed]))

  return { patch, outside }
}

/** Applies to the project, or says why it could not. The check comes first, so a refused patch changes nothing. */
export async function applyPatch($: EngineInterface, root: string, patch: string): Promise<string | null> {
  try {
    await git($, root, ['apply', '--check', '--whitespace=nowarn'], patch)
    await git($, root, ['apply', '--whitespace=nowarn'], patch)

    return null
  } catch (error) {
    return String(error).slice(0, 240)
  }
}

/** Only ever removes what `makeCopy` made. */
export async function dropCopy($: EngineInterface, base: string, copy: Copy): Promise<void> {
  if (!base || !copy.dir.startsWith(`${base}/copies/`) || copy.dir.length <= base.length + 9) return
  try {
    await $.process.run(['rm', '-rf', copy.dir], { timeoutMs: 60_000 })
  } catch {
    // Left behind in the plugin's own data folder; the next run does not depend on it.
  }
}
