// Review rules by kind of file. They reach only the verification model, and only when the diff
// touches that kind, so they cost the main conversation nothing.

const REACT_NATIVE = `React Native:
- Lists that can grow use a virtualized list with stable keys, not map inside a ScrollView.
- Effects clean up subscriptions, timers and listeners; no state update after unmount.
- Safe area, keyboard overlap and both platforms are handled where the change shows UI.
- No heavy synchronous work during render or gestures.`

const TYPESCRIPT = `TypeScript:
- No new any, non-null assertion or cast that hides a real type problem.
- Every promise is awaited or its rejection handled; no silent catch.
- Hook dependencies are complete; no stale closure.
- Input from outside (network, storage, URL) is checked before use.`

const RUST = `Rust:
- No unwrap, expect or indexing that can panic on outside input.
- Errors keep their cause; none are dropped with let _ or ok().
- No lock held across an await; unsafe has a stated invariant.`

const BACKEND = `Backend:
- Every new entry point checks who is calling and whether they may touch that record.
- Queries are parameterized; no query inside a loop.
- Migrations are reversible and safe on a table with data.
- Secrets and personal data never reach logs or error responses.`

const UI = `Interface:
- Loading, empty, error and disabled states exist where data or actions can have them.
- Text contrast is readable; controls have a label and are reachable by keyboard or screen reader.
- It reuses the project's components and tokens instead of new one-off colors and spacing.`

export function rulesFor(paths: readonly string[], isReactNative: boolean): string {
  const any = (pattern: RegExp) => paths.some(path => pattern.test(path))
  const found: string[] = []
  const hasScript = any(/\.(ts|tsx|js|jsx|mjs|cjs|vue|svelte)$/i)

  if (hasScript) found.push(TYPESCRIPT)
  if (hasScript && isReactNative) found.push(REACT_NATIVE)
  if (any(/\.rs$/i)) found.push(RUST)
  if (any(/\.(go|java|kt|py|rb|php|cs|sql)$/i) || any(/(^|\/)(server|api|controllers?|services?|migrations?|repositor(y|ies))\//i)) {
    found.push(BACKEND)
  }
  if (any(/\.(tsx|jsx|vue|svelte|css|scss|html)$/i)) found.push(UI)

  return found.join('\n\n')
}
