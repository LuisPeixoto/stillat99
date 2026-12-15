// Builds the website into site/dist, one page per language. No dependencies.
//
//   node site/build.mjs           build
//   node site/build.mjs --check   build, then verify it (exit 1 on a problem)
//
// The page runs the plugin's own rules: hooks/core.ts and hooks/team.ts, with their types removed.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { barText, percent } from '../hooks/core.ts'
import { CRITERIA, ENDINGS, STEPS, taskFrom } from './assets/state.js'

const root = dirname(fileURLToPath(import.meta.url))
const repo = resolve(root, '..')
const dist = join(root, 'dist')
const checkMode = process.argv.includes('--check')

const URL_BASE = 'https://stillat99.luispeixoto.dev'
const BUDGET = 300 * 1024 // the folder travels with the plugin to everyone who installs it
const LOCALES = [
  { code: 'en', path: '', lang: 'en', og: 'en_US' },
  { code: 'pt', path: 'pt/', lang: 'pt-BR', og: 'pt_BR' },
]

const read = (...parts) => readFileSync(join(...parts), 'utf8')
const version = JSON.parse(read(repo, '.claude-plugin', 'plugin.json')).version
const strings = Object.fromEntries(LOCALES.map(l => [l.code, JSON.parse(read(root, 'i18n', `${l.code}.json`))]))
const escape = value => String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const join_ = (list, one) => list.map(one).join('')

rmSync(dist, { recursive: true, force: true })
mkdirSync(join(dist, 'assets'), { recursive: true })

// ---------------------------------------------------------------------------------------------
// Assets, each named by its content
// ---------------------------------------------------------------------------------------------

function emit(name, content) {
  const digest = createHash('sha256').update(content).digest('hex').slice(0, 10)
  const [stem, extension] = name.split('.')
  const file = `${stem}.${digest}.${extension}`
  writeFileSync(join(dist, 'assets', file), content)

  return file
}

/** A plugin source file as a browser module, pointing at the hashed names of what it imports. */
function compile(source, imports = {}) {
  let code = stripTypeScriptTypes(source)
  for (const [from, to] of Object.entries(imports)) code = code.replaceAll(`from '${from}'`, `from './${to}'`)

  return code
}

const core = emit('core.js', compile(read(repo, 'hooks', 'core.ts')))
const team = emit('team.js', compile(read(repo, 'hooks', 'team.ts'), { './core': core }))
const stateName = emit('state.js', read(root, 'assets', 'state.js'))
const main = emit('main.js', compile(read(root, 'assets', 'main.js'), { './core.js': core, './team.js': team, './state.js': stateName }))
const font = emit('martian.woff2', readFileSync(join(root, 'assets', 'fonts', 'martian.woff2')))
cpSync(join(root, 'assets', 'fonts', 'OFL.txt'), join(dist, 'assets', 'OFL.txt'))
const css = emit('styles.css', read(root, 'assets', 'styles.css').replace('fonts/martian.woff2', font))
const nine = read(root, 'assets', 'nine.svg').replace('<svg ', '<svg preserveAspectRatio="xMinYMax meet" focusable="false" ')

// ---------------------------------------------------------------------------------------------
// The recorded run, as phases on one time axis
// ---------------------------------------------------------------------------------------------

function recordedRun() {
  const { states } = JSON.parse(read(repo, 'assets', 'run.json'))
  const first = test => {
    const found = states.find(test)
    if (!found) throw new Error('run.json: a phase of the run is missing')

    return found.t
  }
  const approval = first(s => s.status === 'waiting for your ok')
  const approved = first(s => s.status === 'implementing')
  const working = first(s => s.agents.some(a => a.startsWith('step')))
  const checks = first(s => s.status === 'needs checks')
  const verify = first(s => s.status === 'needs verification')
  const done = first(s => s.status === 'done')
  const stepEnd = n => first(s => s.t > working && !s.agents.some(a => a.startsWith(`step ${n} `)))
  const lanes = [
    ['explore', 0, approval],
    ['approval', approval, approved],
    ['tester', approved, working],
    ...[1, 2, 3].map(n => [`step${n}`, working, stepEnd(n)]),
    ['checks', checks, verify],
    ['verify', verify, done],
  ]

  return { states, lanes, end: done }
}

const run = recordedRun()

function runChart(t) {
  const x = seconds => +((seconds / run.end) * 1000).toFixed(2)
  let path = 'M0 100'
  let last = 0
  for (const state of run.states) {
    if (state.percent === last) continue
    path += ` H${x(state.t)} V${100 - state.percent}`
    last = state.percent
  }
  path += ' H1000'
  const ticks = join_([10, 20, 70, 100], p => `<span class="tick" style="bottom:${p}%">${p}</span>`)
  const lanes = join_(run.lanes, ([key, from, to]) => {
    const start = (from / run.end).toFixed(4)
    const length = ((to - from) / run.end).toFixed(4)

    return `<li class="lane${key === 'approval' ? ' you' : ''}" data-from="${from}" data-to="${to}" style="--from:${start};--len:${length}"><span class="name">${escape(t.run.lanes[key])} <span class="sr">${Math.round(from)}–${Math.round(to)} s</span></span><span class="track" aria-hidden="true"><span class="bar"></span></span></li>`
  })
  const final = run.states.at(-1)
  const data = JSON.stringify({ end: run.end, states: run.states.map(({ t: at, percent: value, status, items }) => ({ t: at, percent: value, status, items })) })

  return `<div class="run-chart full">
  <div class="readout"><p class="value"><b>${final.percent}</b><small>%</small></p><p class="state"><span class="words">${final.status} · items ${final.items}</span><span class="clock">${Math.floor(run.end)} s</span></p></div>
  <div class="timeline">
    <div class="plot" role="img" aria-label="${escape(t.run.percentLabel)}: 0, 10, 20, 36, 53, 70, 85, 100">${ticks}<svg viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true"><path class="ghost" d="${path}"/><path class="drawn" d="${path}"/></svg></div>
    <ol class="lanes">${lanes}</ol>
    <div class="head" aria-hidden="true"></div>
  </div>
  <div class="scrub"><button type="button" data-play="${escape(t.run.play)}" data-pause="${escape(t.run.pause)}" data-replay="${escape(t.run.replay)}">${escape(t.run.replay)}</button><input type="range" min="0" max="${run.end}" step="0.1" value="${run.end}" aria-label="${escape(t.run.time)}"></div>
  <script type="application/json" id="run-data">${data}</script>
</div>`
}

// ---------------------------------------------------------------------------------------------
// The instrument. Its first state is computed here by the same code the page runs.
// ---------------------------------------------------------------------------------------------

const START = ENDINGS['done, tests not proven']

function instrument(t) {
  const text = t.try
  const task = taskFrom(START)
  const value = percent(task)
  const bar = barText(task).replace(/[▓░]{10} /, '')
  const toggle = (name, only = '') =>
    `<label class="row switch"${only ? ` data-only="${only}"` : ''}${only && !START[only] ? ' hidden' : ''}><span>${escape(text.rows[name])}</span><input type="checkbox" name="${name}"${START[name] ? ' checked' : ''}><i aria-hidden="true"></i></label>`
  const choose = (name, options) =>
    `<fieldset class="row"><legend>${escape(text.rows[name])}</legend><div class="choices">${join_(options, ([v, label]) => `<label><input type="radio" name="${name}" value="${v}"${String(START[name]) === v ? ' checked' : ''}><span>${escape(label)}</span></label>`)}</div></fieldset>`

  return `<div class="instrument">
  <div class="gauge" data-tone="amber">
    <p class="big" aria-hidden="true"><b>${value}</b><small>%</small></p>
    <p class="label">${escape(text.bar)}</p>
    <div class="cells" aria-hidden="true">${join_(Array.from({ length: 10 }, (_, i) => i < Math.floor(value / 10)), on => `<i${on ? ' class="on"' : ''}></i>`)}</div>
    <p class="bar-text" role="status" aria-label="${escape(text.announce)}">${escape(bar)}</p>
    <button type="button" class="say">${escape(text.say)}</button>
    <p class="reply" role="status" hidden><b>“${escape(text.said)}”</b><span>${escape(text.unmoved)}</span></p>
  </div>
  <div>
    <form class="ledger" aria-label="${escape(text.ledger)}">
      ${toggle('plan')}
      ${toggle('approved')}
      ${choose('steps', Array.from({ length: STEPS + 1 }, (_, i) => [String(i), `${i}/${STEPS}`]))}
      ${toggle('red')}
      ${toggle('covered')}
      ${choose('checks', Object.entries(text.options.checks))}
      ${toggle('clean')}
      ${toggle('bug')}
      ${toggle('repro', 'bug')}
      ${choose('review', Object.entries(text.options.review).map(([k, v]) => [k, v.replace('5', String(CRITERIA))]))}
    </form>
    <div class="endings"><p>${escape(text.presets)}</p><div>${join_(Object.keys(ENDINGS), name => `<button type="button" aria-pressed="${name === 'done, tests not proven'}">${name}</button>`)}</div></div>
  </div>
</div>`
}

/** percent() as written in the plugin, comments and numbers marked. */
function source() {
  const found = read(repo, 'hooks', 'core.ts').match(/\/\*\* Derived[\s\S]*?\n\}\n/)
  if (!found) throw new Error('hooks/core.ts: percent() was not found')

  return found[0]
    .trimEnd()
    .split('\n')
    .map(line => {
      const at = line.search(/\/\/|\/\*/)
      const code = at < 0 ? line : line.slice(0, at)
      const comment = at < 0 ? '' : `<span class="c">${escape(line.slice(at))}</span>`

      return escape(code).replace(/\b\d+\b/g, '<span class="n">$&</span>') + comment
    })
    .join('\n')
}

// ---------------------------------------------------------------------------------------------
// The team, and the small lists
// ---------------------------------------------------------------------------------------------

function ladder(t) {
  const text = t.team.ladder
  const rungs = [['haiku', 'low'], ['haiku', 'high'], ['sonnet', 'medium'], ['opus', 'high']]
  const name = model => model[0].toUpperCase() + model.slice(1)

  return `<div class="ladder">
  <h3>${escape(text.title)}</h3>
  <p>${escape(text.lead)}</p>
  <div class="controls">
    <fieldset><legend>${escape(text.level)}</legend><div class="choices">${join_(Object.entries(text.levels), ([v, label]) => `<label><input type="radio" name="level" value="${v}"${v === 'easy' ? ' checked' : ''}><span>${escape(label)}</span></label>`)}</div></fieldset>
    <label class="check"><input type="checkbox" name="sensitive">${escape(text.sensitive)}</label>
  </div>
  <ol class="rungs">${join_(rungs, ([model, effort]) => `<li class="rung${model === 'haiku' && effort === 'high' ? ' now' : ''}" data-rung="${model}-${effort}"><b>${name(model)}</b><span>${escape(text.effort[effort])}</span></li>`)}</ol>
  <div class="foot-row"><button type="button" data-fail="${escape(text.fail)}" data-reset="${escape(text.reset)}">${escape(text.fail)}</button><span class="attempt" role="status">${escape(text.attempt)} <b>1</b></span><span class="gave-up" role="status" hidden>${escape(text.back)}</span></div>
</div>`
}

function blocks(t) {
  return {
    nine,
    proofs: join_(t.why.proofs, p => `<li><b>${escape(p.title)}</b><span>${escape(p.text)}</span></li>`),
    runChart: runChart(t),
    facts: join_(t.run.facts, f => `<li><b>${escape(f.value)}</b><span>${escape(f.text)}</span></li>`),
    instrument: instrument(t),
    source: source(),
    roles: join_(t.team.roles, r => `<tr><td>${escape(r.name)}</td><td>${escape(r.when)}</td><td>${escape(r.model)}</td><td>${escape(r.writes)}</td></tr>`),
    ladder: ladder(t),
    never: join_(t.never.items, i => `<li><h3>${escape(i.title)}</h3><p>${escape(i.text)}</p></li>`),
    edges: join_(t.stands.list, line => `<li>${escape(line)}</li>`),
    commands: join_(t.install.steps, s => `<li><p class="label">${escape(s.label)}</p><div class="command"><code>${escape(s.command)}</code><button type="button" data-copy="${escape(s.command)}" data-done="${escape(t.install.copied)}">${escape(t.install.copy)}</button></div></li>`),
    field: '<i></i>'.repeat(99),
    meter: '<i></i>'.repeat(100),
  }
}

// ---------------------------------------------------------------------------------------------
// Pages
// ---------------------------------------------------------------------------------------------

const pageUrl = locale => `${URL_BASE}/${locale.path}`

function head(locale, t) {
  const og = `${URL_BASE}/og-${locale.code}.png`
  const alternates = LOCALES.map(o => `<link rel="alternate" hreflang="${o.lang}" href="${pageUrl(o)}">`).join('\n')
  const json = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'SoftwareApplication', '@id': `${URL_BASE}/#app`, name: 'stillat99', url: pageUrl(locale), description: t.meta.description,
        applicationCategory: 'DeveloperApplication', operatingSystem: 'macOS, Linux', softwareVersion: version, inLanguage: locale.lang,
        license: 'https://opensource.org/licenses/MIT', codeRepository: 'https://github.com/LuisPeixoto/stillat99', image: og,
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' }, author: { '@id': `${URL_BASE}/#author` },
      },
      { '@type': 'Person', '@id': `${URL_BASE}/#author`, name: 'Luis Peixoto', url: 'https://github.com/LuisPeixoto' },
    ],
  }

  return `<meta name="robots" content="index, follow, max-image-preview:large">
<link rel="canonical" href="${pageUrl(locale)}">
${alternates}
<link rel="alternate" hreflang="x-default" href="${pageUrl(LOCALES[0])}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="stillat99">
<meta property="og:title" content="${escape(t.meta.title)}">
<meta property="og:description" content="${escape(t.meta.description)}">
<meta property="og:url" content="${pageUrl(locale)}">
<meta property="og:image" content="${og}">
<meta property="og:image:width" content="1280">
<meta property="og:image:height" content="640">
<meta property="og:image:alt" content="${escape(t.meta.ogAlt)}">
<meta property="og:locale" content="${locale.og}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:image" content="${og}">
<script type="application/ld+json">${JSON.stringify(json)}</script>`
}

function render(template, scope, raw) {
  return template
    .replace(/\{\{\{(\w+)\}\}\}/g, (_, key) => {
      if (!(key in raw)) throw new Error(`template: no block called ${key}`)

      return raw[key]
    })
    .replace(/\{\{([\w.]+)\}\}/g, (_, path) => {
      const value = path.split('.').reduce((at, part) => at?.[part], scope)
      if (value === undefined) throw new Error(`template: ${path} is not defined`)

      return escape(value)
    })
}

const template = read(root, 'template.html')
const pages = LOCALES.map((locale, i) => {
  const t = strings[locale.code]
  const other = LOCALES[(i + 1) % LOCALES.length]
  const scope = { t, lang: locale.lang, font: `/assets/${font}`, css: `/assets/${css}`, js: `/assets/${main}`, otherHref: `/${other.path}`, otherLang: other.lang }
  const html = render(template, scope, { ...blocks(t), head: head(locale, t) })
  mkdirSync(join(dist, locale.path), { recursive: true })
  writeFileSync(join(dist, locale.path, 'index.html'), html)

  return { locale, t, html, file: join(locale.path, 'index.html') }
})
writeFileSync(join(dist, '404.html'), render(read(root, '404.html'), { t: strings.en, css: `/assets/${css}` }, {}))

/** The day the newest of `files` was last committed, or today when git cannot say. */
function lastModified(files) {
  let newest = 0
  for (const file of files) {
    try {
      const out = execFileSync('git', ['log', '-1', '--format=%ct', '--', resolve(root, file)], { cwd: repo, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
      if (out) newest = Math.max(newest, Number(out))
    } catch {
      // No git here: the fallback below applies.
    }
  }

  return new Date(newest ? newest * 1000 : Date.now()).toISOString().slice(0, 10)
}

const urls = LOCALES.map(locale => {
  const lastmod = lastModified(['template.html', `i18n/${locale.code}.json`, 'assets/styles.css', '../hooks/core.ts', '../assets/run.json'])
  const alternates = LOCALES.map(o => `<xhtml:link rel="alternate" hreflang="${o.lang}" href="${pageUrl(o)}"/>`).join('')

  return `<url><loc>${pageUrl(locale)}</loc><lastmod>${lastmod}</lastmod>${alternates}</url>`
}).join('')
writeFileSync(join(dist, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">${urls}</urlset>\n`)
cpSync(join(root, 'static'), dist, { recursive: true })
writeFileSync(join(dist, '.nojekyll'), '')

console.log(`Built ${pages.length} pages into ${relative(process.cwd(), dist) || '.'}`)

// ---------------------------------------------------------------------------------------------
// Checks
// ---------------------------------------------------------------------------------------------

function walk(dir) {
  return readdirSync(dir).flatMap(name => {
    const path = join(dir, name)

    return statSync(path).isDirectory() ? walk(path) : [path]
  })
}

function keys(value, prefix = '') {
  if (typeof value !== 'object') return [prefix]

  return Object.entries(value).flatMap(([k, v]) => keys(v, `${prefix}.${k}`))
}

if (checkMode) {
  const problems = []
  const fail = message => problems.push(message)

  const reference = keys(strings.en)
  for (const { code } of LOCALES.slice(1)) {
    const own = new Set(keys(strings[code]))
    for (const key of reference) if (!own.has(key)) fail(`${code}: missing ${key}`)
    for (const key of own) if (!reference.includes(key)) fail(`${code}: extra ${key}`)
  }

  const typed = new Set(read(root, 'assets', 'fonts', 'chars.txt').replace(/\n/g, ''))
  for (const { locale, t, html } of pages) {
    const at = message => fail(`${locale.code}: ${message}`)
    if (/\{\{|\}\}/.test(html.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<pre[\s\S]*?<\/pre>/g, ''))) at('a placeholder was left in the page')
    const title = t.meta.title.length
    if (title < 30 || title > 62) at(`the title has ${title} characters, keep it between 30 and 62`)
    const description = t.meta.description.length
    if (description < 110 || description > 165) at(`the description has ${description} characters, keep it between 110 and 165`)
    const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map(m => m[1])
    if (new Set(ids).size !== ids.length) at('an id is used twice')
    for (const [, anchor] of html.matchAll(/href="#([^"]+)"/g)) if (!ids.includes(anchor)) at(`#${anchor} does not exist`)
    for (const [, target] of html.matchAll(/(?:href|src)="(\/[^"#]*)"/g)) {
      const file = join(dist, target, target.endsWith('/') ? 'index.html' : '')
      if (!existsSync(file)) at(`${target} is not in the build`)
    }
    const visible = html
      .replace(/<(script|style|svg)[\s\S]*?<\/\1>/g, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
    const unknown = [...new Set(visible.replace(/\s/g, ' '))].filter(c => !typed.has(c))
    if (unknown.length) at(`the font does not have ${unknown.join(' ')}: add it to SITE_CHARS in assets/build.py`)
  }

  // What the page offers as endings must be what the plugin says.
  for (const [words, ledger] of Object.entries(ENDINGS)) {
    const task = taskFrom(ledger)
    const said = barText(task).split(' · ')[1]
    const expected = words === 'done' ? 100 : 99
    if (said !== words || percent(task) !== expected) fail(`the ledger for "${words}" gives ${percent(task)}% "${said}"`)
  }

  if (read(root, 'static', 'CNAME').trim() !== new URL(URL_BASE).host) fail('static/CNAME does not match the site address')
  if (!read(root, 'static', 'robots.txt').includes(`${URL_BASE}/sitemap.xml`)) fail('robots.txt does not point to the sitemap')
  const weight = walk(root).filter(file => !file.startsWith(dist)).reduce((sum, file) => sum + statSync(file).size, 0)
  if (weight > BUDGET) fail(`site/ weighs ${Math.round(weight / 1024)} KB, the limit is ${BUDGET / 1024} KB: it is downloaded with the plugin`)

  if (problems.length) {
    console.error(`\n${problems.length} problem(s):`)
    for (const problem of problems) console.error(`  - ${problem}`)
    process.exit(1)
  }
  console.log(`Checked: no problems. site/ weighs ${Math.round(weight / 1024)} KB of ${BUDGET / 1024}.`)
}
