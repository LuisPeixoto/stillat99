// From the switches on the page to a task the plugin's own percent() and status() can read.
// Nothing here decides a number.

export const STEPS = 3
export const CRITERIA = 5

const all = { plan: true, approved: true, steps: STEPS, red: true, covered: true, checks: 'pass', clean: true, bug: false, repro: false, review: 'pass' }

/** One ledger per way a task can end. The key is the words the bar shows for it. */
export const ENDINGS = {
  'done': all,
  'done, tests not proven': { ...all, red: false },
  'done, some criteria untested': { ...all, covered: false },
  'done, bug never reproduced': { ...all, bug: true },
  'done, no automatic checks': { ...all, checks: 'skip' },
  'done, old failures remain': { ...all, clean: false },
}

export function taskFrom(state) {
  const met = state.review === 'pass' ? CRITERIA : 3
  const review = state.review === 'none' ? null : {
    passed: state.review === 'pass',
    verdict: { criteria: Array.from({ length: met }, (_, i) => ({ n: i + 1, met: true })), blocking: [] },
  }
  const checks = state.checks === 'none' ? null : {
    passed: state.checks !== 'fail',
    isSkipped: state.checks === 'skip',
    runs: state.checks === 'skip' ? [] : [{ isOld: !state.clean }],
  }
  const task = {
    kind: state.bug ? 'bug' : 'change',
    repro: state.bug && state.repro ? {} : null,
    isPlanned: state.plan,
    isApproved: state.approved,
    items: Array.from({ length: state.plan ? STEPS : 0 }, (_, i) => ({ done: i < state.steps })),
    criteria: Array(CRITERIA).fill(''),
    tests: { problem: state.red ? '' : 'passed before the code', missing: state.covered ? [] : [2] },
    checks,
    review,
    fails: { checks: state.checks === 'fail' ? 1 : 0, review: 0 },
    note: '',
  }
  // A task closes only when the verifier passes it with everything before it in place.
  task.isClosed = !!review?.passed && !!checks?.passed && task.isApproved && task.isPlanned && state.steps === STEPS

  return task
}
