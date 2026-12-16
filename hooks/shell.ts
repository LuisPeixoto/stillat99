// Small helpers over the engine's process and file access, shared by the tool and by the copies made for outside models.
import type { EngineInterface } from 'claude-code'

export async function git($: EngineInterface, root: string, args: string[], stdin?: string): Promise<string> {
  const ran = await $.process.run(['git', '-c', 'core.quotepath=off', ...args], { cwd: root, stdin })
  if (ran.exitCode !== 0) throw new Error(`git ${args[0]} failed: ${ran.stderr.slice(0, 300)}`)

  return ran.stdout
}

export async function readText($: EngineInterface, path: string): Promise<string | null> {
  try {
    return String(await $.fs.read(path))
  } catch {
    return null
  }
}
