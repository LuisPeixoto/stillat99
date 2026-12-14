// Long output goes into a SQLite FTS5 index so the model asks for the part it needs instead of
// reading all of it. This file only builds SQL and reads answers; the module runs `sqlite3`.

/** The first that has FTS5 wins: some PATHs hold a sqlite3 built without it. */
export const SQLITE_CANDIDATES = ['/usr/bin/sqlite3', 'sqlite3']

export const SQLITE_ARGS = ['-batch', '-init', '/dev/null', '-safe', '-cmd', '.timeout 5000', '-json']

export const PROBE_SQL = "CREATE VIRTUAL TABLE probe USING fts5(x, tokenize='trigram');\n"

const CHUNK = 1_500
const KEPT_SOURCES = 30
const INDEXED_LIMIT = 2_000_000
const HITS = 5
const WINDOW = 700

/** Output is untrusted text, so it reaches SQL only as hex: nothing in it can end a string. */
function text(value: string): string {
  let hex = ''
  for (const byte of utf8(value)) hex += byte.toString(16).padStart(2, '0')

  return `CAST(X'${hex}' AS TEXT)`
}

function utf8(value: string): number[] {
  const bytes: number[] = []
  for (const char of value) {
    let code = char.codePointAt(0)!
    if (code === 0) continue
    if (code >= 0xd800 && code <= 0xdfff) code = 0xfffd
    if (code < 0x80) bytes.push(code)
    else if (code < 0x800) bytes.push(0xc0 | (code >> 6), 0x80 | (code & 63))
    else if (code < 0x10000) bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 63), 0x80 | (code & 63))
    else bytes.push(0xf0 | (code >> 18), 0x80 | ((code >> 12) & 63), 0x80 | ((code >> 6) & 63), 0x80 | (code & 63))
  }

  return bytes
}

/** Pieces of whole lines, each knowing the line it starts on. */
export function chunk(output: string): { line: number; body: string }[] {
  const chunks: { line: number; body: string }[] = []
  let body = ''
  let start = 1
  const flush = () => {
    if (body.trim()) chunks.push({ line: start, body })
    body = ''
  }
  output
    .slice(0, INDEXED_LIMIT)
    .split('\n')
    .forEach((line, i) => {
      if (body.length + line.length > CHUNK) flush()
      if (line.length > CHUNK) {
        for (let at = 0; at < line.length; at += CHUNK) chunks.push({ line: i + 1, body: line.slice(at, at + CHUNK) })

        return
      }
      if (!body) start = i + 1
      body += `${line}\n`
    })
  flush()

  return chunks
}

const SCHEMA = [
  'CREATE TABLE IF NOT EXISTS sources(id TEXT PRIMARY KEY, name TEXT, seq INTEGER);',
  "CREATE VIRTUAL TABLE IF NOT EXISTS words USING fts5(source UNINDEXED, line UNINDEXED, body, tokenize='porter unicode61');",
  "CREATE VIRTUAL TABLE IF NOT EXISTS parts USING fts5(source UNINDEXED, line UNINDEXED, body, tokenize='trigram');",
]

/** Replaces this source and drops all but the newest few, so the file stays small. */
export function indexSql(id: string, name: string, output: string): string {
  return [
    ...SCHEMA,
    'BEGIN;',
    `DELETE FROM words WHERE source = ${text(id)};`,
    `DELETE FROM parts WHERE source = ${text(id)};`,
    `INSERT OR REPLACE INTO sources VALUES(${text(id)}, ${text(name.slice(0, 120))}, (SELECT coalesce(max(seq), 0) + 1 FROM sources));`,
    ...chunk(output).map(c => `INSERT INTO words VALUES(${text(id)}, ${c.line}, ${text(c.body)});`),
    `INSERT INTO parts SELECT * FROM words WHERE source = ${text(id)};`,
    `DELETE FROM sources WHERE seq <= (SELECT max(seq) FROM sources) - ${KEPT_SOURCES};`,
    'DELETE FROM words WHERE source NOT IN (SELECT id FROM sources);',
    'DELETE FROM parts WHERE source NOT IN (SELECT id FROM sources);',
    'COMMIT;',
    '',
  ].join('\n')
}

export const terms = (query: string) => query.match(/[\p{L}\p{N}_./:-]+/gu)?.slice(0, 12) ?? []

/** Whole words first (`words`), then any substring of three or more characters (`parts`). */
export function searchSql(table: 'words' | 'parts', query: string): string | null {
  const usable = terms(query).filter(term => table === 'words' || term.length >= 3)
  if (usable.length === 0) return null
  const match = usable.map(term => `"${term}"`).join(' OR ')

  return (
    `SELECT sources.name AS name, ${table}.line AS line, ${table}.body AS body FROM ${table} ` +
    `JOIN sources ON sources.id = ${table}.source WHERE ${table} MATCH ${text(match)} ` +
    `ORDER BY bm25(${table}), sources.seq DESC LIMIT ${HITS};\n`
  )
}

/** Only the stretch around the first match of each hit. */
export function formatHits(json: string, query: string): string {
  if (!json.trim()) return ''
  let rows: { name: string; line: number; body: string }[]
  try {
    rows = JSON.parse(json)
  } catch {
    return ''
  }
  const wanted = terms(query).map(term => term.toLowerCase())

  return rows
    .map(row => {
      const lower = row.body.toLowerCase()
      const found = wanted.map(term => lower.indexOf(term)).filter(at => at >= 0)
      const at = found.length > 0 ? Math.min(...found) : 0
      const from = row.body.lastIndexOf('\n', Math.max(0, at - 200)) + 1
      const line = row.line + row.body.slice(0, from).split('\n').length - 1

      return `--- ${row.name} · line ${line}\n${row.body.slice(from, from + WINDOW).trimEnd()}`
    })
    .join('\n')
}
