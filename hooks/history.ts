import type { Past } from '../types'

const KEPT = 200

const words = (text: string) => new Set(text.toLowerCase().match(/[\p{L}\p{N}_]{4,}/gu) ?? [])

export const remember = (all: readonly Past[], one: Past) => [...all, one].slice(-KEPT)

/** Past tasks that touched the same files or share two or more words. Newest wins a tie. */
export function related(all: readonly Past[], text: string, files: readonly string[] = [], max = 3): Past[] {
  const wanted = words(text)

  return all
    .map((past, age) => {
      const sameFiles = past.files.filter(file => files.includes(file)).length
      const sameWords = [...words(past.request)].filter(word => wanted.has(word)).length

      return { past, age, score: sameFiles * 3 + (sameWords >= 2 ? sameWords : 0) }
    })
    .filter(entry => entry.score > 0)
    .sort((a, b) => b.score - a.score || b.age - a.age)
    .slice(0, max)
    .map(entry => entry.past)
}

export const pastLine = (past: Past) =>
  `${past.date} · ${past.request.slice(0, 120)} · ${past.files.slice(0, 4).join(', ')}` +
  (past.hard.length > 0 ? ` · was hard: ${past.hard.join('; ').slice(0, 200)}` : '')
