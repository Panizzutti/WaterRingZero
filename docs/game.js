import { mountShell, samples } from './shell.js?v=12'
import { listToys, saveToy } from './profiles.js?v=7'
import { prepareEditor, edit, edited, check } from './editor.js?v=7'
import { scenes } from './scenes.js?v=12'
import { create, press, step, orient, HZ, W, H } from './physics.js?v=12'
import { renderer } from './render.js?v=12'
import { shuffle, shapes, arrange } from './layout.js?v=7'
import { nextDecision } from './planner.js?v=12'
import results from './general.js?v=7'
import { makeClock } from './clock.js'
import { trackLandings, showLanding, playLanding } from './landings.js?v=12'

document
  .querySelectorAll('svg:not([viewBox])')
  .forEach((el) => el.setAttribute('viewBox', '0 0 24 24'))
const $ = (s) => document.querySelector(s)
const buttons = [$('#left'), $('#right')]
const modes = [...document.querySelectorAll('#mode button')]
const draw = renderer($('#water'), $('#objects'))
const audio = $('#sound'),
  dialog = $('dialog'),
  lab = $('#lab'),
  settings = $('#settings'),
  gallery = $('#gallery'),
  agent = $('#agent')
const held = [null, null],
  modifiers = new Set(),
  light = [0, 0]
let caps = []
let env,
  clock,
  afterStep,
  active,
  bot,
  pending,
  physicsOnly = false,
  policyOnly = false,
  preview = false,
  deep = false,
  config = {},
  seed,
  validatedSeed,
  thinking = 0,
  shuffled = false,
  strokes = 0,
  agentStart = 0,
  lastStroke = -Infinity,
  assisted,
  mode = 0,
  ctx,
  first = true
const timeLabel = $('time'),
  scoreLabel = $('#score')
const hud = [...document.querySelectorAll('.hud div')]
function value(key, val) {
  try {
    if (val !== undefined) localStorage.setItem('WaterRingZero.' + key, val)
    return localStorage.getItem('WaterRingZero.' + key)
  } catch {
    return null
  }
}
function tone(hz, end, volume = 0.05, duration = 0.13, delay = 0) {
  if (!ctx || audio.ariaPressed === 'false') return
  const t = ctx.currentTime + delay,
    voice = ctx.createOscillator(),
    gain = ctx.createGain()
  voice.frequency.setValueAtTime(hz, t)
  voice.frequency.exponentialRampToValueAtTime(end, t + duration)
  gain.gain.setValueAtTime(0, t)
  gain.gain.linearRampToValueAtTime(volume, t + 0.008)
  gain.gain.exponentialRampToValueAtTime(0.0001, t + duration)
  voice.connect(gain)
  gain.connect(ctx.destination)
  voice.start(t)
  voice.stop(t + duration)
}
function enable() {
  if (!ctx && window.AudioContext) ctx = new AudioContext()
  if (ctx?.state === 'suspended') ctx.resume()
}
audio.ariaPressed = value('audio') ?? 'true'
audio.onclick = () => {
  enable()
  audio.ariaPressed = audio.ariaPressed === 'false' ? 'true' : 'false'
  value('audio', audio.ariaPressed)
  tone(550, 750)
}
function time(ticks) {
  const sec = Math.floor(ticks / HZ)
  return [Math.floor(sec / 60), sec % 60].map((n) => String(n).padStart(2, '0')).join(':')
}
function best() {
  const n = Number(value('best' + mode))
  $('#best').textContent = n ? time(n) : '––:––'
  return n
}
function hint() {
  $('main').classList.toggle('variable', mode === 1)
  $('main').classList.toggle('shuffled', shuffled)
  $('#hint').textContent = bot
    ? (policyOnly ? 'Policy only' : 'Agent playing') + ' · Tap a pump to take over.'
    : mode
      ? 'Tap higher for a stronger jet, lower for a gentler one.'
      : 'Tap the pumps to land all ' +
        env.rings.length +
        ' rings on ' +
        (env.pegs.length === 1 ? 'the peg.' : env.pegs.length + ' pegs.')
  $('#watchNow span').textContent = bot ? 'Stop AI' : 'Watch AI'
  agent.ariaPressed = String(!!bot)
  $('#agent span').textContent = bot ? 'Stop AI' : 'Watch AI'
  modes.forEach((b, i) => (b.ariaPressed = String(i === mode)))
  best()
}
function ui() {
  const current = time(env.tick)
  if (timeLabel.textContent !== current) timeLabel.textContent = current
  if (scoreLabel.textContent !== String(env.count)) scoreLabel.textContent = env.count
  hud.forEach((el, i) => {
    const scene = $('#stage').dataset.scene
    const center = scene === 'sushi' ? W * 0.56 : W * 0.5
    const x = ['reef', 'lagoon', 'photo'].includes(scene)
      ? i
        ? W - 20
        : 20
      : center + (i ? 20 : -20)
    const covered = env.rings.some((r) => r.y > H - 25 && Math.abs(r.x - x) < 28)
    el.classList.toggle('covered', covered)
  })
}
const decorate = scenes(value, () => {
  clear()
  clock(null)
})
function reset(reuse = false) {
  stopAgent()
  if (reuse !== true) {
    seed = Math.floor(Math.random() * 2 ** 32)
    if (!$('#repeat').checked) {
      const pool = shapes.filter((name) => name !== env?.layout?.name)
      const next = pool[Math.floor(Math.random() * pool.length)]
      config = shuffled ? shuffle(Math.floor(Math.random() * 2 ** 32), next) : {}
    }
  }
  try {
    env = create(seed, config)
  } catch (error) {
    if (!$('#repeat').checked || validatedSeed === undefined) throw error
    // A dense custom chamber can defeat the randomized packing order.
    seed = validatedSeed
    env = create(seed, config)
  }
  validatedSeed = seed
  decorate(env.layout, reuse !== true)
  thinking = 0
  $('#target').textContent = '/ ' + env.rings.length
  showTank()
  const glass = $('#tank')
  const host = $('#seal')
  if (env.layout) {
    const kind = env.layout.name
    // Lock the finish to the tank when replaying with a different player.
    const demo = Object.values(samples).find(
      ([name, , , start]) => kind === name && env.layout.seed === start,
    )
    const finish = demo ? 0 : (env.layout.seed ?? seed)
    const material = ['Capsule', 'Console', 'Pocket', 'Arcade', 'Panorama'].includes(kind)
      ? 'plastic'
      : kind === 'Dome'
        ? 'wood'
        : ['silver', 'copper', 'gold', 'wood'][finish % 4]
    caps = mountShell(glass, env, material, finish, bindPump)
  } else {
    delete host.dataset.shell
    host.querySelectorAll('.mould,.lens,.cap').forEach((el) => el.remove())
    caps = []
    for (const key of ['clipPath', 'width', 'height', 'top', 'left', 'borderRadius'])
      glass.style[key] = ''
    glass.style.removeProperty('--water-height')
  }
  strokes = 0
  lastStroke = -Infinity
  if (first && !env.layout) {
    // Paused display pose, released into the regular integrator on first input.
    const pose = [
      [30, 83, 0.68, 0.5],
      [69, 103, -0.55, 1.44],
      [126, 87, -0.5, -0.4],
      [80, 57, 0.8, -1.7],
      [35, 21, 0.45, 1.05],
      [122, 24, -0.58, 1.4],
    ]
    env.rings.forEach((r, i) => {
      const [x, y, nx, ny] = pose[i]
      Object.assign(r, { x, y, nx, ny, nz: 1 })
      orient(r)
    })
  }
  first = false
  glass.querySelectorAll('.landing-pop').forEach((tag) => tag.remove())
  const advance = makeClock(tick)
  let previous = null
  let showFrom = 0
  // Keep the tracker in sync even if a long frame needs many physics steps.
  clock = (now) => {
    const gap = previous === null || now === null ? 0 : (now - previous) / 1000
    showFrom = env.tick + (gap - 0.25) * HZ
    previous = now
    return advance(now)
  }
  afterStep = trackLandings(env, (ring, index) => {
    if (env.tick < showFrom) return
    showLanding(glass, env, ring, index)
    if (audio.ariaPressed === 'true') playLanding(ctx, env.count)
  })
  active = false
  assisted = false
  clear()
  light.fill(0)
  $('#finish').hidden = true
  hint()
  ui()
}
function fire(i, power) {
  if (!press(env, i, power)) return
  active = true
  lastStroke = performance.now()
  strokes++
  if (bot)
    $('#hint').textContent =
      (preview
        ? 'PPO'
        : policyOnly
          ? 'Policy'
          : deep
            ? 'Search'
            : physicsOnly
              ? 'Physics'
              : 'Planner') +
      ' · ' +
      strokes +
      (strokes === 1 ? ' press' : ' presses') +
      ' · Tap to take over.'
  light[i] = env.tick + 16
  if (mode) {
    const position = 1 - (power - 0.35) / 0.65
    buttons[i].style.setProperty('--strike', 14 + 72 * position + '%')
  }
  tone(i ? 250 : 190, i ? 85 : 67, 0.08 * power)
  tone(520, 840, 0.024 * power, 0.09, 0.04)
}
function stopAgent() {
  if (bot) {
    bot.onmessage = null
    bot.onerror = null
    bot.terminate()
  }
  bot = null
  pending = null
  physicsOnly = false
  policyOnly = false
  preview = false
  deep = false
}
let captureAt = null
let lagTicks = 0
$('#lag').oninput = () => {
  $('#lagValue').textContent = $('#lag').value + ' ms'
}
function requestPlan(ahead) {
  pending = null
  captureAt = null
  bot.postMessage({
    env,
    ahead,
    adjustable: !!mode,
    physicsOnly,
    policyOnly,
    preview,
    lagTicks,
    deep,
    seed: ahead === 0 ? seed : undefined,
  })
}
function tick() {
  if (!active || env.won) return
  if (bot && env.tick - agentStart >= 45 * HZ) {
    stopAgent()
    hint()
    $('#hint').textContent = 'Agent stopped after 45s. Take over or try again.'
  }
  if (bot && policyOnly && captureAt !== null && env.tick >= captureAt) requestPlan(0)
  if (bot && pending && env.tick >= pending.at && performance.now() - lastStroke >= 200) {
    const { action } = pending
    if (action) fire(action.side, action.power)
    if (policyOnly) {
      // Schedule the next observation from the actual game clock.
      captureAt = pending.at - lagTicks + nextDecision(action, true)
      pending = null
    } else requestPlan(nextDecision(action))
  }
  step(env)
  afterStep()
  if (env.won) {
    const record = best(),
      pb =
        !shuffled &&
        !config.outlets &&
        !config.pegs &&
        env.rings.length === 6 &&
        env.gain === 1 &&
        !env.tilt &&
        !env.pitch &&
        !assisted &&
        (!record || env.tick < record)
    if (pb) value('best' + mode, env.tick)
    $('#result').textContent = bot ? 'Agent cleared it!' : pb ? 'New best!' : 'All landed!'
    $('#elapsed').textContent = time(env.tick) + '.' + Math.floor(((env.tick % HZ) * 10) / HZ)
    $('#total').textContent =
      strokes +
      (strokes === 1 ? ' press' : ' presses') +
      (thinking ? ' · ' + thinking.toFixed(1) + 's planning' : '')
    $('#finish').hidden = false
    stopAgent()
    hint()
    clear()
    ;[523, 659, 784, 1047].forEach((f, i) => tone(f, f, 0.08, 0.28, 0.1 * i))
  }
}
let inView = true
new IntersectionObserver(([entry]) => {
  inView = entry.isIntersecting
  clear()
  clock(null)
}).observe($('#toy'))
function frame(now) {
  if (inView && !dialog.open && !lab.open && !settings.open && !gallery.open && !document.hidden) {
    const dt = clock(now)
    for (let i = 0; i < 2; i++) {
      const pushed = held[i] !== null || env.tick < light[i]
      buttons[i].classList.toggle('down', pushed)
      caps[i]?.classList.toggle('pushed', pushed)
    }
    if (dt || !env.tick) draw(env, Math.min(dt, 0.05), $('#currents').checked)
    if (active) ui()
  }
  requestAnimationFrame(frame)
}
// The ends of the pad have full-strength and gentle landing areas for thumbs.
function tapPower(button, clientY) {
  const { top, height } = button.getBoundingClientRect()
  const fraction = Math.max(0, Math.min(1, ((clientY - top) / height - 0.2) / 0.6))
  return 1 - 0.65 * fraction
}
function down(i, source, power) {
  if (held[i] !== null || dialog.open || lab.open || settings.open || gallery.open || env.won)
    return
  if (bot) {
    stopAgent()
    hint()
  }
  if ($('#hint').textContent.startsWith('Your turn')) hint()
  held[i] = source
  if (!active) clock(performance.now())
  enable()
  fire(i, mode ? power : 1)
}
function up(i, source) {
  if (held[i] === source) held[i] = null
}
function clear() {
  held.fill(null)
  modifiers.clear()
}
function bindPump(b, i) {
  b.oncontextmenu = (e) => e.preventDefault()
  b.onpointerdown = (e) => {
    if (e.button !== 0) return
    b.setPointerCapture(e.pointerId)
    down(i, e.pointerId, tapPower(b, e.clientY))
  }
  b.onpointerup = b.onpointercancel = b.onlostpointercapture = (e) => up(i, e.pointerId)
  b.onclick = (e) => {
    // Assistive activation or keyboard focus activation has no pointer position.
    if (e.detail === 0 && !e.pointerType) {
      down(i, 'click', 0.675)
      up(i, 'click')
    }
  }
}
buttons.forEach(bindPump)
const keys = { KeyA: 0, KeyD: 1, ArrowLeft: 0, ArrowRight: 1 }
window.onkeydown = (e) => {
  if (
    !inView ||
    e.target.closest('.chapter, #arena') ||
    dialog.open ||
    lab.open ||
    settings.open ||
    gallery.open ||
    e.altKey ||
    e.ctrlKey ||
    e.metaKey
  )
    return
  if (mode && (e.code === 'ArrowUp' || e.code === 'ArrowDown')) {
    e.preventDefault()
    modifiers.add(e.code)
  }
  if (e.code in keys) {
    e.preventDefault()
    if (e.repeat) return
    const power = modifiers.has('ArrowUp') ? 1 : modifiers.has('ArrowDown') ? 0.35 : 0.675
    down(keys[e.code], e.code, power)
  }
  if (!e.repeat && e.code === 'KeyR') reset()
}
window.onkeyup = (e) => {
  modifiers.delete(e.code)
  if (e.code in keys) up(keys[e.code], e.code)
}
window.onblur = clear
document.onvisibilitychange = () => {
  clear()
  clock(null)
}
$('#help').onclick = () => {
  clear()
  dialog.showModal()
  clock(null)
}
$('#close').onclick = () => dialog.close()
$('#reset').onclick = $('#again').onclick = reset
modes.forEach(
  (b, i) =>
    (b.onclick = () => {
      if (i === mode) return
      if (active || bot) reset(true)
      clear()
      mode = i
      hint()
    }),
)
$('#shuffle').onclick = () => {
  $('#repeat').checked = false
  shuffled = true
  reset()
}
$('#classic').onclick = () => {
  $('#repeat').checked = false
  shuffled = false
  reset()
}
for (const [label, key] of [
  ['Neural', 'neural'],
  ['Physics', 'physics'],
  ['Hybrid', 'hybrid'],
]) {
  const detail = $('#counts').insertRow()
  for (const entry of [label, ...results[key].byCount]) detail.insertCell().textContent = entry
  const row = $('#scores').insertRow()
  const { classic, shuffle, seconds, presses } = results[key]
  for (const entry of [
    label,
    classic + '/12',
    shuffle + '/60',
    seconds.toFixed(1) + ' s',
    presses.toFixed(1),
  ])
    row.insertCell().textContent = entry
}
$('#training').onclick = () => {
  clear()
  lab.showModal()
  lab.scrollTop = 0
  clock(null)
}
$('#back').onclick = () => lab.close()
function watch(only, search = false, physical = false, experimental = false) {
  lab.close()
  reset(true)
  deep = search
  physicsOnly = physical
  preview = experimental
  policyOnly = only
  toggleAgent()
}
$('#deep').onclick = () => watch(false, true)
$('#plain').onclick = () => watch(true)
$('#ppo').onclick = () => watch(true, false, false, true)
$('#physics').onclick = () => watch(false, false, true)
$('#planned').onclick = () => watch(false)
agent.onclick = toggleAgent
function toggleAgent() {
  if (env.won) reset()
  if (bot) stopAgent()
  else {
    enable()
    clear()
    assisted = true
    agentStart = env.tick
    lagTicks = policyOnly ? Math.round((Number($('#lag').value) * HZ) / 1000) : 0
    bot = new Worker(new URL('./agent-worker.js?v=12', import.meta.url), { type: 'module' })
    bot.onmessage = ({ data }) => {
      if (data.ms !== undefined) {
        thinking = data.ms / 1000
        $('#hint').textContent =
          (data.solved ? 'Plan found' : 'Using live planner') +
          ' · ' +
          thinking.toFixed(1) +
          's search'
      }
      pending = { ...data, at: data.at + lagTicks }
      if (!active) clock(null)
      active = true
    }
    bot.onerror = () => {
      stopAgent()
      hint()
      $('#hint').textContent = 'Agent unavailable. Reload to try again.'
    }
    requestPlan(0)
  }
  hint()
  if (deep) $('#hint').textContent = 'Searching for a short solution… Tap a pump to take over.'
}
const radians = Math.PI / 180
const degrees = (x) => Math.round(x / radians)
const family = $('#family')
function showTank() {
  const name = env.layout?.name ?? 'Classic'
  $('#stage').dataset.pegs = env.pegs.length
  $('#options span').textContent =
    env.tilt || env.pitch || env.layout ? name + ' · ' + degrees(env.tilt) + '°' : 'Tank & tilt'
  $('#spec').textContent =
    name +
    ' · ' +
    env.rings.length +
    ' rings · ' +
    env.pegs.length +
    (env.pegs.length === 1 ? ' peg' : ' pegs')
}
for (const name of shapes) family.add(new Option(name, name))
for (const name of ['Classic', ...shapes]) {
  const button = document.createElement('button')
  button.title = name
  button.setAttribute('aria-label', name + ' shape')
  const points =
    name === 'Classic'
      ? [
          [0, 0],
          [W, 0],
          [W, H],
          [0, H],
        ]
      : shuffle(121, name).layout.points
  button.innerHTML =
    '<svg viewBox="0 0 160 134"><polygon points="' +
    points.map(([x, y]) => x + ',' + (H - y)).join(' ') +
    '"/></svg>'
  button.onclick = () => {
    family.value = name
    family.onchange()
  }
  $('#profiles').append(button)
}
function angles() {
  $('#quantityValue').textContent = $('#quantity').value
  $('#forceValue').textContent = $('#force').value + '%'
  for (const key of ['roll', 'pitch']) $('#' + key + 'Value').textContent = $('#' + key).value + '°'
}
family.onchange = () => {
  const n = Number($('#pegCount [aria-pressed=true]')?.textContent ?? 2)
  edit(
    family.value === (env.layout?.name ?? 'Classic') && n === env.pegs.length
      ? config
      : family.value === 'Classic'
        ? n === 2
          ? {}
          : arrange({}, n, Math.floor(Math.random() * 2 ** 32))
        : shuffle(Math.floor(Math.random() * 2 ** 32), family.value, n),
  )
  angles()
  markFamily()
}
function markFamily() {
  ;[...$('#profiles').children].forEach(
    (b, i) => (b.ariaPressed = String(i === family.selectedIndex)),
  )
}
$('#quantity').oninput = $('#force').oninput = $('#roll').oninput = $('#pitch').oninput = angles
let upright = false
$('#options').onclick = () => {
  upright = false
  clear()
  family.value = env.layout?.name ?? 'Classic'
  edit(config)
  markFamily()
  $('#library').open = false
  $('#nickname').value = ''
  $('#savedStatus').textContent = ''
  library = listToys($('#saved'))
  $('#quantity').value = env.rings.length
  $('#force').value = Math.round(env.gain * 100)
  $('#roll').value = degrees(env.tilt)
  $('#pitch').value = degrees(env.pitch)
  angles()
  $('#parts').open = false
  settings.showModal()
  settings.scrollTop = 0
  clock(null)
}
$('#upright').onclick = () => {
  upright = true
  $('#roll').value = $('#pitch').value = 0
  angles()
}
function applySettings(action = 'play') {
  const next = edited()
  const changed =
    next.layout !== config.layout || next.outlets !== config.outlets || next.pegs !== config.pegs
  for (const [key, id] of [
    ['tilt', 'roll'],
    ['pitch', 'pitch'],
  ]) {
    const v = Number($('#' + id).value)
    const current = next[key] ?? env[key]
    next[key] = v === degrees(current) && !upright ? current : v * radians
  }
  next.count = Number($('#quantity').value)
  next.gain =
    Number($('#force').value) === Math.round((next.gain ?? env.gain) * 100)
      ? (next.gain ?? env.gain)
      : Number($('#force').value) / 100
  try {
    check(next, seed)
  } catch (e) {
    $('#problem').textContent = e.message
    $('#problem').scrollIntoView({ block: 'center' })
    return
  }
  if (action === 'export') {
    const e = create(seed, next)
    const profile = {
      points: e.layout?.points,
      pegs: e.pegs,
      scale: e.scale,
      outlets:
        e.outlets ??
        [e.jets, W - e.rightJets].map((x) => ({ x, y: 0, angle: 0, width: 14, side: false })),
      count: e.rings.length,
      tilt: e.tilt,
      pitch: e.pitch,
    }
    const a = document.createElement('a')
    a.href = URL.createObjectURL(
      new Blob([JSON.stringify(profile, null, 2)], { type: 'application/json' }),
    )
    a.download = 'WaterRingZero-' + e.pegs.length + '-pegs.json'
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 30000)
    return
  }
  if (action === 'save') {
    try {
      const name = $('#nickname').value.trim()
      saveToy(name, next)
      window.dispatchEvent(new Event('toysaved'))
      library = listToys($('#saved'))
      $('#saved').selectedIndex = library.length
      $('#savedStatus').textContent = 'Saved ' + name + ' on this device. Tap Apply to play.'
      $('#repeat').checked = true
    } catch (error) {
      $('#savedStatus').textContent = error.message
    }
    return
  }
  config = next
  shuffled = !!config.layout || !!config.pegs || !!config.outlets
  settings.close()
  if (changed || env.won || config.count !== env.rings.length || config.gain !== env.gain) {
    reset(true)
    return
  }
  if (config.tilt !== env.tilt || config.pitch !== env.pitch) {
    stopAgent()
    env.tilt = config.tilt
    env.pitch = config.pitch
    if (active) assisted = true
    showTank()
    hint()
  }
}
let library = []
$('#saveToy').onclick = () => applySettings('save')
$('#exportToy').onclick = () => applySettings('export')
$('#apply').onclick = () => applySettings()
$('#saved').onchange = () => {
  const entry = library[$('#saved').selectedIndex - 1]
  if (!entry) return
  const cfg = entry.config
  family.value = cfg.layout?.name ?? 'Classic'
  markFamily()
  edit(cfg)
  upright = false
  $('#quantity').value = cfg.count
  $('#force').value = Math.round(cfg.gain * 100)
  $('#roll').value = degrees(cfg.tilt)
  $('#pitch').value = degrees(cfg.pitch)
  $('#repeat').checked = true
  $('#nickname').value = entry.name
  $('#savedStatus').textContent = 'Loaded ' + entry.name + '. Tap Apply to play.'
  angles()
}
function wide() {
  settings.close()
  seed = 10
  config = shuffle(seed, 'Console', 2)
  shuffled = true
  $('#repeat').checked = true
  reset(true)
}
prepareEditor()
$('#wide').onclick = wide
const link = new URL(location.href).searchParams
if (/^[1-5]$/.test(link.get('pegs'))) {
  seed = link.get('pegs') === '1' ? 5 : 85
  config = shuffle(seed, 'Arcade', Number(link.get('pegs')))
  shuffled = true
  $('#repeat').checked = true
  reset(true)
} else if (link.get('toy') === 'wide') wide()
else if (Object.hasOwn(samples, link.get('toy'))) {
  seed = samples[link.get('toy')][3]
  config = shuffle(seed, samples[link.get('toy')][0], 2)
  shuffled = true
  reset(true)
} else reset()
for (const el of document.querySelectorAll('#try-toys button'))
  el.onclick = () => {
    gallery.close()
    const [family, , , start] = samples[el.dataset.toy]
    seed = start
    config = shuffle(seed, family, 2)
    shuffled = true
    $('#repeat').checked = false
    reset(true)
  }
function previewRun() {
  $('#lag').value = '120'
  $('#lag').oninput()
  watch(true, false, false, true)
}
$('#previewPPO').onclick = previewRun
$('#watchNow').onclick = toggleAgent
// Keep the full controls in view when the toy changes size in landscape.
window.addEventListener('orientationchange', () => {
  if (inView)
    window.addEventListener(
      'resize',
      () => requestAnimationFrame(() => $('#play').scrollIntoView()),
      { once: true },
    )
})
$('#playNow').onclick = () => {
  if (bot) stopAgent()
  if (env.won) reset()
  hint()
  $('#play').focus({ preventScroll: true })
  $('#hint').textContent = 'Your turn · Tap either pump to start.'
  if (active) $('#hint').textContent = 'Your turn · Tap either pump to keep playing.'
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches)
    for (const button of buttons)
      button.animate([{ scale: 1 }, { scale: 1.07 }, { scale: 1 }], {
        duration: 500,
        iterations: 2,
      })
}
for (const button of document.querySelectorAll('[data-player]')) {
  button.onclick = () => {
    $('#' + button.dataset.player).click()
    location.hash = 'play'
    $('#play').scrollIntoView()
  }
}
for (const a of lab.querySelectorAll('a[href^="#"]')) a.onclick = () => lab.close()
const links = [...document.querySelectorAll('#links a')]
let selected = links[0]
function markSection() {
  const current =
    links.findLast((a) => $(a.hash).getBoundingClientRect().top <= innerHeight * 0.32) ?? links[0]
  if (current === selected) return
  selected?.removeAttribute('aria-current')
  current.setAttribute('aria-current', 'location')
  selected = current
}
window.addEventListener('scroll', markSection, { passive: true })
window.addEventListener('resize', markSection)
markSection()
if (link.get('agent') === 'ppo' && (!location.hash || location.hash === '#play')) {
  previewRun()
  $('#play').scrollIntoView()
}
if (!location.hash && (link.has('toy') || link.has('pegs'))) $('#play').scrollIntoView()
requestAnimationFrame(frame)
