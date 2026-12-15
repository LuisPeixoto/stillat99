import { barText, isBlocked, percent } from './core.js'
import { assign } from './team.js'
import { ENDINGS, taskFrom } from './state.js'

const root = document.documentElement
const $ = (selector, scope = document) => scope.querySelector(selector)
const $$ = (selector, scope = document) => [...scope.querySelectorAll(selector)]
const still = matchMedia('(prefers-reduced-motion: reduce)')
const clamp = (value, low, high) => Math.min(high, Math.max(low, value))

/* The hole. The dark page starts as the missing cell and grows until it is the whole screen. */
const gate = $('.gate')
const portal = $('.portal')
let portalOn = false

function portalFrame() {
  if (!portalOn) return
  const stage = $('.stage').getBoundingClientRect()
  const travel = gate.offsetHeight - stage.height
  // The last quarter of the travel holds the opened page still, so it can be read.
  const progress = clamp(-gate.getBoundingClientRect().top / (travel * 0.72), 0, 1)
  const eased = progress < 0.5 ? 2 * progress * progress : 1 - (-2 * progress + 2) ** 2 / 2
  const hole = $('.hole').getBoundingClientRect()
  portal.style.setProperty('--top', `${(hole.top - stage.top) * (1 - eased)}px`)
  portal.style.setProperty('--left', `${(hole.left - stage.left) * (1 - eased)}px`)
  root.style.setProperty('--open', eased.toFixed(3))
}

function portalMode() {
  const wanted = !still.matches && innerHeight >= 560
  if (wanted === portalOn) return portalFrame()
  portalOn = wanted
  root.classList.toggle('portal-on', wanted)
  portal.style.removeProperty('--top')
  portal.style.removeProperty('--left')
  portalFrame()
}

/* The line at the foot of the window: it fills as the page is read and stops at 99. */
const cells = $$('.meter i')
function meter() {
  const span = root.scrollHeight - innerHeight
  const full = Math.floor(clamp(span > 0 ? scrollY / span : 0, 0, 1) * 99)
  cells.forEach((cell, i) => cell.classList.toggle('on', i < full))
}

let queued = false
function frame() {
  if (queued) return
  queued = true
  requestAnimationFrame(() => {
    queued = false
    portalFrame()
    meter()
  })
}
addEventListener('scroll', frame, { passive: true })
addEventListener('resize', () => {
  portalMode()
  frame()
})
still.addEventListener('change', portalMode)
portalMode()
meter()

/* A link to a section must not stop halfway through the hole. */
$$('a[href^="#"]').forEach(link =>
  link.addEventListener('click', event => {
    const target = document.getElementById(link.hash.slice(1))
    if (!target) return
    event.preventDefault()
    target.scrollIntoView({ behavior: still.matches ? 'auto' : 'smooth' })
    target.focus({ preventScroll: true })
    history.pushState(null, '', link.hash)
  }),
)

/* The recorded run. */
function player() {
  const box = $('.run-chart')
  if (!box) return
  const data = JSON.parse($('#run-data').textContent)
  const range = $('.scrub input', box)
  const button = $('.scrub button', box)
  const end = data.end
  const speed = 7
  let time = end
  let playing = false
  let last = 0

  function show(next) {
    time = clamp(next, 0, end)
    box.style.setProperty('--t', (time / end).toFixed(4))
    range.value = String(time)
    const state = data.states.reduce((found, one) => (one.t <= time ? one : found), data.states[0])
    $('.readout b', box).textContent = state.percent
    box.classList.toggle('full', state.percent === 100)
    const items = state.items ? ` · items ${state.items}` : ''
    $('.readout .words', box).textContent = state.status + items
    $('.readout .clock', box).textContent = `${Math.floor(time)} s`
    $$('.lane', box).forEach(lane => {
      const from = Number(lane.dataset.from)
      const to = Number(lane.dataset.to)
      lane.classList.toggle('now', time >= from && time < to)
      lane.classList.toggle('past', time >= to)
    })
  }

  function label() {
    button.textContent = playing ? button.dataset.pause : time >= end ? button.dataset.replay : button.dataset.play
  }

  function tick(stamp) {
    if (!playing) return
    show(time + (Math.min(64, stamp - last) / 1000) * speed)
    last = stamp
    if (time >= end) playing = false
    label()
    if (playing) requestAnimationFrame(tick)
  }

  function play(yes) {
    playing = yes
    if (yes && time >= end) show(0)
    label()
    if (yes) {
      last = performance.now()
      requestAnimationFrame(tick)
    }
  }

  button.addEventListener('click', () => play(!playing))
  range.addEventListener('input', () => {
    playing = false
    show(Number(range.value))
    label()
  })
  show(end)
  label()
  if (still.matches || !('IntersectionObserver' in window)) return
  show(0)
  label()
  const seen = new IntersectionObserver(
    entries => {
      if (!entries.some(entry => entry.isIntersecting)) return
      seen.disconnect()
      play(true)
    },
    { threshold: 0.35 },
  )
  seen.observe($('.plot', box))
}

/* The instrument. */
function instrument() {
  const form = $('.ledger')
  if (!form) return
  const output = $('.gauge')
  let state = { ...ENDINGS['done, tests not proven'] }

  function read() {
    const data = new FormData(form)
    const yes = name => data.get(name) === 'on'

    return {
      plan: yes('plan'), approved: yes('approved'), steps: Number(data.get('steps')), red: yes('red'), covered: yes('covered'),
      checks: data.get('checks'), clean: yes('clean'), bug: yes('bug'), repro: yes('repro'), review: data.get('review'),
    }
  }

  function write() {
    for (const [name, value] of Object.entries(state)) {
      const field = form.elements[name]
      if (field.type === 'checkbox') field.checked = value
      else field.value = String(value)
    }
  }

  function show() {
    const task = taskFrom(state)
    const value = percent(task)
    const text = barText(task)
    const tone = isBlocked(task) || task.checks?.passed === false ? 'red' : value === 100 ? 'green' : 'amber'
    output.dataset.tone = tone
    $('.big b', output).textContent = value
    $$('.cells i', output).forEach((cell, i) => cell.classList.toggle('on', i < Math.floor(value / 10)))
    // The plugin draws the bar with block characters; here the cells above do that job.
    $('.bar-text', output).textContent = text.replace(/[▓░]{10} /, '')
    $$('.row[data-only="bug"]', form).forEach(row => {
      row.hidden = !state.bug
    })
    $$('.endings button').forEach(button => button.setAttribute('aria-pressed', String(button.textContent === text.split(' · ')[1] && task.isClosed)))
  }

  form.addEventListener('input', () => {
    state = read()
    $('.reply').hidden = true
    show()
  })
  form.addEventListener('submit', event => event.preventDefault())
  $$('.endings button').forEach(button =>
    button.addEventListener('click', () => {
      state = { ...ENDINGS[button.textContent] }
      $('.reply').hidden = true
      write()
      show()
    }),
  )
  $('.say').addEventListener('click', () => {
    const reply = $('.reply')
    reply.hidden = true
    void reply.offsetWidth // restarts the entrance
    reply.hidden = false
  })
  write()
  show()
}

/* The ladder: the model and effort a step gets, by the plugin's assign(). */
function ladder() {
  const box = $('.ladder')
  if (!box) return
  let attempts = 0

  function show() {
    const level = $('input[name="level"]:checked', box).value
    const sensitive = $('input[name="sensitive"]', box).checked
    const files = [sensitive ? 'src/auth.ts' : 'src/price.ts']
    const rungs = $$('.rung', box)
    const tried = Array.from({ length: attempts }, (_, n) => assign({ level, files, attempts: n }))
    const pick = assign({ level, files, attempts: Math.min(attempts, 1) })
    const key = rung => `${rung.model}-${rung.effort}`
    const gaveUp = attempts >= 2
    rungs.forEach(rung => {
      rung.classList.toggle('failed', tried.some(one => key(one) === rung.dataset.rung))
      rung.classList.toggle('now', !gaveUp && key(pick) === rung.dataset.rung)
    })
    $('.attempt b', box).textContent = Math.min(attempts + 1, 2)
    $('.attempt', box).hidden = gaveUp
    $('.gave-up', box).hidden = !gaveUp
    const button = $('button', box)
    button.textContent = gaveUp ? button.dataset.reset : button.dataset.fail
  }

  box.addEventListener('input', () => {
    attempts = 0
    show()
  })
  $('button', box).addEventListener('click', () => {
    attempts = attempts >= 2 ? 0 : attempts + 1
    show()
  })
  show()
}

/* Copying. The last cell of the page is also a copy button, and still does not make it 100. */
async function copy(text) {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    // No permission, or a page that is not secure: select the text and ask the browser to copy it.
    const field = Object.assign(document.createElement('textarea'), { value: text })
    field.setAttribute('readonly', '')
    field.style.cssText = 'position:fixed;top:0;opacity:0'
    document.body.append(field)
    field.select()
    const done = document.execCommand('copy')
    field.remove()

    return done
  }
}

$$('[data-copy]').forEach(button =>
  button.addEventListener('click', async () => {
    if (!(await copy(button.dataset.copy))) return
    if (button.classList.contains('last')) {
      $('.after').hidden = false
      return
    }
    const label = button.dataset.label ?? button.textContent
    button.dataset.label = label
    button.textContent = button.dataset.done
    setTimeout(() => (button.textContent = label), 1600)
  }),
)

root.classList.add('js')
player()
instrument()
ladder()
