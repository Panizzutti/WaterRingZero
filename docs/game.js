import { create, random, press, step, orient, HZ, W, H } from './physics.js'
import { renderer } from './render.js'
import { controller, INTERVAL, observe } from './policy.js'
import fixed from './fixed.js'
import variable from './variable.js'
import { makeClock } from './clock.js'

const $ = (s) => document.querySelector(s)
const buttons = [$('#left'), $('#right')]
const modes = [...document.querySelectorAll('#mode button')]
const draw = renderer($('#water'), $('#objects'))
const audio = $('#sound'),
  dialog = $('dialog'),
  agent = $('#agent')
const held = [null, null],
  light = [0, 0]
let env,
  clock,
  active,
  bot,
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
  $('#hint').textContent = bot
    ? 'Agent playing · Tap a pump to take over.'
    : mode
      ? 'Hold to build power. Release to pump.'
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
  env = create(Math.random() * 2 ** 32)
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
  bot = null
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
  light[i] = env.tick + 16
  tone(i ? 250 : 190, i ? 85 : 67, 0.08 * power)
  tone(520, 840, 0.024 * power, 0.09, 0.04)
}
function tick() {
  if (!active || env.won) return
  if (bot && env.tick % INTERVAL === 0) {
    const act = bot(observe(env))
    for (let i = 0; i < 2; i++) if (act[i]) fire(i, act[i])
  }
  const was = env.count
  step(env)
  if (env.count > was) tone(580 + env.count * 80, 1100, 0.065, 0.24)
  if (env.won) {
    const record = best(),
      pb = !assisted && (!record || env.tick < record)
    if (pb) value('best' + mode, env.tick)
    $('#result').textContent = bot ? 'Agent cleared it!' : pb ? 'New best!' : 'All six landed!'
    $('#elapsed').textContent = time(env.tick) + '.' + Math.floor(((env.tick % HZ) * 10) / HZ)
    $('#finish').hidden = false
    bot = null
    hint()
    clear()
    ;[523, 659, 784, 1047].forEach((f, i) => tone(f, f, 0.08, 0.28, 0.1 * i))
  }
}
function frame(now) {
  if (!dialog.open && !document.hidden) {
    const dt = clock(now)
    for (let i = 0; i < 2; i++) {
      buttons[i].classList.toggle('down', held[i] !== null || env.tick < light[i])
      const level = mode && held[i] !== null ? power(held[i]) * 100 : 0
      buttons[i].style.setProperty('--level', level + '%')
    }
    if (dt || !env.tick) draw(env, Math.min(dt, 0.05))
    if (active) ui()
  }
  requestAnimationFrame(frame)
}
function power(start) {
  return 0.35 + 0.65 * Math.min(1, (performance.now() - start) / 510)
}
function down(i) {
  if (held[i] !== null || dialog.open || env.won) return
  enable()
  if (bot) {
    bot = null
    hint()
  }
  held[i] = performance.now()
  if (!active) clock(null)
  if (!mode) fire(i, 1)
  else active = true
}
function up(i) {
  if (held[i] !== null && mode) fire(i, power(held[i]))
  held[i] = null
}
function clear() {
  held.fill(null)
}
buttons.forEach((b, i) => {
  b.oncontextmenu = (e) => e.preventDefault()
  b.onpointerdown = (e) => {
    if (e.button !== 0) return
    b.setPointerCapture(e.pointerId)
    down(i)
  }
  b.onpointerup = () => up(i)
  b.onpointercancel = () => (held[i] = null)
  b.onclick = (e) => {
    if (e.detail === 0) {
      down(i)
      up(i)
    }
  }
})
const keys = { KeyA: 0, KeyD: 1, ArrowLeft: 0, ArrowRight: 1 }
window.onkeydown = (e) => {
  if (e.repeat || dialog.open || e.altKey || e.ctrlKey || e.metaKey) return
  if (e.code in keys) {
    e.preventDefault()
    down(keys[e.code])
  }
  if (e.code === 'KeyR') reset()
}
window.onkeyup = (e) => {
  if (e.code in keys) up(keys[e.code])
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
      if (active) reset()
      clear()
      mode = i
      hint()
    }),
)
agent.onclick = () => {
  if (env.won) reset()
  if (bot) bot = null
  else {
    enable()
    clear()
    if (!active) clock(null)
    active = assisted = true
    bot = controller(mode ? variable : fixed, random(Math.random() * 2 ** 32))
  }
  hint()
}
reset()
requestAnimationFrame(frame)
