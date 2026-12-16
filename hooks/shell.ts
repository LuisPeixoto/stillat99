// Small helpers over the engine's process and file access, shared by the tool and by the copies made for outside models.
import type { EngineInterface } from 'claude-code'

export async function git($: EngineInterface, root: string, args: string[], stdin?: string): Promise<string> {
  const ran = await $.process.run(['git', '-c', 'core.quotepath=off', ...args], { cwd: root, stdin })
  if (ran.exitCode !== 0) throw new Error(`git ${args[0]} failed: ${ran.stderr.slice(0, 300)}`)

  return ran.stdout
}

/** A step may list a file of another repository by its full path: it is read where it is, not under the root. */
export const pathOf = (root: string, file: string) => (file.startsWith('/') ? file : `${root}/${file}`)

export async function readText($: EngineInterface, path: string): Promise<string | null> {
  try {
    return String(await $.fs.read(path))
  } catch {
    return null
  }
}
