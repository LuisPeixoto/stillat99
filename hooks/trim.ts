/** Above this many characters a noisy command's output is shortened. */
export const OUTPUT_LIMIT = 8_000

// Asking to read something must give all of it; everything else long is cut, since it stays searchable.
const READING = /(^|[;&|(]\s*)(cat|sed|head|tail|less|nl|awk|jq|rg|grep|git\s+(diff|show|blame))\b/

export const isCuttable = (command: string) => !READING.test(command) && !command.includes('.stillat99/logs')

const SIGNAL = /error|fail|panic|exception|warning|not found|✗|✕|✖/i

/** Start, every line that looks like trouble, and the end. */
export function trimOutput(text: string, saved: string, isIndexed: boolean): string {
  const lines = text.split('\n')
  const trouble = lines
    .map((line, i) => ({ line: line.slice(0, 300), n: i + 1 }))
    .filter(entry => SIGNAL.test(entry.line))
    .slice(0, 30)
    .map(entry => `${entry.n}: ${entry.line}`)

  return [
    `[stillat99 shortened ${text.length} characters, ${lines.length} lines. Full output: ${saved}. ${
      isIndexed
        ? 'To find something in it, call mcp__stillat99__task with action "search" and a few words as "query"; do not read the whole file.'
        : 'Read that file by range if you need more.'
    }]`,
    text.slice(0, 1200),
    ...(trouble.length > 0 ? ['--- lines that mention trouble ---', ...trouble] : []),
    '--- end ---',
    text.slice(-2800),
  ].join('\n')
}
