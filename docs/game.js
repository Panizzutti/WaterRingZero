import { create, random, press, step, orient, HZ, W, H } from './physics.js'
import { renderer } from './render.js'
import { shuffle } from './layout.js'
import { nextDecision } from './planner.js?v=3'
import results from './results.js?v=3'
import { makeClock } from './clock.js'

const $ = (s) => document.querySelector(s)
const buttons = [$('#left'), $('#right')]
const modes = [...document.querySelectorAll('#mode button')]
const draw = renderer($('#water'), $('#objects'))
const audio = $('#sound'),
  dialog = $('dialog'),
  lab = $('#lab'),
  agent = $('#agent')
const held = [null, null],
  modifiers = new Set(),
  light = [0, 0]
let env,
  clock,
  active,
  bot,
  pending,
  policyOnly = false,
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
      : 'Tap the pumps to land all six rings on the pegs.'
  agent.ariaPressed = String(!!bot)
  $('#agent span').textContent = bot ? 'Stop agent' : 'Watch agent'
  modes.forEach((b, i) => (b.ariaPressed = String(i === mode)))
  best()
}
function ui() {
  const current = time(env.tick)
  if (timeLabel.textContent !== current) timeLabel.textContent = current
  if (scoreLabel.textContent !== String(env.count)) scoreLabel.textContent = env.count
  hud.forEach((el, i) => {
    const covered = env.rings.some((r) => r.y > H - 25 && (i ? W - r.x : r.x) < 50)
    el.classList.toggle('covered', covered)
  })
}
function reset() {
  stopAgent()
  const seed = Math.floor(Math.random() * 2 ** 32)
  env = create(seed, shuffled ? shuffle(Math.floor(Math.random() * 2 ** 32)) : {})
  const glass = $('#tank')
  const border = $('#seal')
  const shape = env.layout?.points
    .map(([x, y]) => (x / W) * 100 + '% ' + (100 - (y / H) * 100) + '%')
    .join(',')
  glass.style.clipPath = shape ? 'polygon(' + shape + ')' : ''
  border.style.clipPath = glass.style.clipPath
  $('.hud').style.setProperty(
    '--inset',
    shape ? Math.min(28, (env.layout.top / W) * 100) + '%' : '3cqw',
  )
  strokes = 0
  lastStroke = -Infinity
  if (first) {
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
    first = false
  }
  clock = makeClock(tick)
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
      (policyOnly ? 'Policy' : 'Planner') +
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
  policyOnly = false
}
function requestPlan(ahead) {
  pending = null
  bot.postMessage({
    env,
    ahead,
    adjustable: !!mode,
    policyOnly,
    seed: ahead === 0 ? Math.floor(Math.random() * 2 ** 32) : undefined,
  })
}
function tick() {
  if (!active || env.won) return
  if (bot && env.tick - agentStart >= 45 * HZ) {
    stopAgent()
    hint()
    $('#hint').textContent = 'Agent stopped after 45s. Take over or try again.'
  }
  if (bot && pending && env.tick >= pending.at && performance.now() - lastStroke >= 200) {
    const { action } = pending
    if (action) fire(action.side, action.power)
    requestPlan(nextDecision(action, policyOnly))
  }
  const was = env.count
  step(env)
  if (env.count > was) tone(580 + env.count * 80, 1100, 0.065, 0.24)
  if (env.won) {
    const record = best(),
      pb = !shuffled && !assisted && (!record || env.tick < record)
    if (pb) value('best' + mode, env.tick)
    $('#result').textContent = bot ? 'Agent cleared it!' : pb ? 'New best!' : 'All six landed!'
    $('#elapsed').textContent = time(env.tick) + '.' + Math.floor(((env.tick % HZ) * 10) / HZ)
    $('#total').textContent = strokes + (strokes === 1 ? ' press' : ' presses')
    $('#finish').hidden = false
    stopAgent()
    hint()
    clear()
    ;[523, 659, 784, 1047].forEach((f, i) => tone(f, f, 0.08, 0.28, 0.1 * i))
  }
}
function frame(now) {
  if (!dialog.open && !lab.open && !document.hidden) {
    const dt = clock(now)
    for (let i = 0; i < 2; i++) {
      buttons[i].classList.toggle('down', held[i] !== null || env.tick < light[i])
    }
    if (dt || !env.tick) draw(env, Math.min(dt, 0.05))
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
  if (held[i] !== null || dialog.open || lab.open || env.won) return
  if (bot) {
    stopAgent()
    hint()
  }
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
buttons.forEach((b, i) => {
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
})
const keys = { KeyA: 0, KeyD: 1, ArrowLeft: 0, ArrowRight: 1 }
window.onkeydown = (e) => {
  if (dialog.open || lab.open || e.altKey || e.ctrlKey || e.metaKey) return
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
      if (active || bot) reset()
      clear()
      mode = i
      hint()
    }),
)
$('#shuffle').onclick = () => {
  shuffled = true
  reset()
}
$('#classic').onclick = () => {
  shuffled = false
  reset()
}
for (const [label, key] of [
  ['Previous policy', 'original'],
  ['New policy', 'trained'],
  ['With planning', 'planned'],
]) {
  const row = $('#scores').insertRow()
  const { wins, seconds, presses } = results[key]
  for (const entry of [label, wins, seconds.toFixed(1) + ' s', presses.toFixed(1)])
    row.insertCell().textContent = entry
}
$('#training').onclick = () => {
  clear()
  lab.showModal()
  lab.scrollTop = 0
  clock(null)
}
$('#back').onclick = () => lab.close()
function watch(only) {
  lab.close()
  reset()
  policyOnly = only
  toggleAgent()
}
$('#plain').onclick = () => watch(true)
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
    bot = new Worker(new URL('./agent-worker.js?v=3', import.meta.url), { type: 'module' })
    bot.onmessage = ({ data }) => {
      pending = data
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
}
reset()
requestAnimationFrame(frame)
