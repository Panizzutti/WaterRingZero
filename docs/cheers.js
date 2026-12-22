import { W, H, HZ } from './physics.js?v=7'
// Display and audio respond to scored decisions only. They never touch physics.
const $ = (id) => document.getElementById(id)
const motion = matchMedia('(prefers-reduced-motion: reduce)')
const sound = $('arena-sound')
let ctx,
  enabled = false,
  prior = [],
  high = 0,
  lastGain = -Infinity,
  chain = 0
const notes = [392, 494, 587, 659, 784, 988, 1175, 1319]
function bell(hz, when = 0, volume = 0.05) {
  if (!enabled || ctx?.state !== 'running') return
  const t = ctx.currentTime + when
  for (const [factor, level] of [
    [1, 1],
    [2.01, 0.22],
  ]) {
    const voice = ctx.createOscillator(),
      gain = ctx.createGain()
    voice.frequency.value = hz * factor
    gain.gain.setValueAtTime(0, t)
    gain.gain.linearRampToValueAtTime(volume * level, t + 0.009)
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.36)
    voice.connect(gain).connect(ctx.destination)
    voice.start(t)
    voice.stop(t + 0.38)
  }
}
function toggle() {
  if (!window.AudioContext) return
  enabled = !enabled
  sound.setAttribute('aria-pressed', String(enabled))
  if (enabled) {
    ctx ??= new AudioContext()
    ctx.resume().then(() => bell(587))
  } else ctx?.suspend()
}
sound.onclick = toggle
if (new URLSearchParams(location.search).get('sound') === '1') {
  toggle()
  window.addEventListener(
    'pointerdown',
    () => {
      if (enabled) ctx?.resume()
    },
    { once: true },
  )
}

function burst(x, y, text, win) {
  if (motion.matches) return
  const container = $('splash')
  const tag = document.createElement('span')
  tag.className = 'hit-number'
  tag.textContent = text
  tag.style.left = Math.min(81, Math.max(19, x)) + '%'
  tag.style.top = Math.max(26, y - 11) + '%'
  container.append(tag)
  const count = win ? 26 : 9
  for (let i = 0; i < count; i++) {
    const a = (2 * Math.PI * i) / count
    const radius = (win ? 9 : 4) + Math.random() * (win ? 12 : 3)
    const dot = document.createElement('i')
    dot.style.left = x + '%'
    dot.style.top = y + '%'
    dot.style.color = ['#ffe167', '#ffffff', '#5affe3', '#ff8651'][i % 4]
    dot.style.setProperty('--dx', Math.cos(a) * radius + 'cqw')
    dot.style.setProperty('--dy', Math.sin(a) * radius + 'cqw')
    container.append(dot)
  }
  $('a-reward').animate([{ transform: 'scale(1.13)' }, { transform: 'scale(1)' }], {
    duration: 330,
    easing: 'ease-out',
  })
}
$('splash').addEventListener('animationend', (e) => e.target.remove())

export function resetCheers() {
  $('splash').replaceChildren()
  high = chain = 0
  prior = []
  lastGain = -Infinity
}

export function celebrate(env, gain, visible) {
  const ring = env.rings.find((r, i) => r.peg >= 0 && !(prior[i] >= 0))
  prior = env.rings.map((r) => r.peg)
  const record = env.count > high
  high = Math.max(high, env.count)
  if (gain < 0) chain = 0
  if (!visible) return
  if (env.won) {
    burst(50, 50, '+5', true)
    const chord = [523, 659, 784, 1047, 1319, 1568]
    chord.forEach((hz, i) => bell(hz, i * 0.085, 0.056))
    return
  }
  if (gain <= 0 || !ring) return
  chain = env.tick - lastGain <= 3 * HZ ? chain + gain : gain
  lastGain = env.tick
  const y =
    (100 * (H - 3 - ring.y * 0.955 + ring.z * 0.19 - (H - (env.layout?.height ?? H)) / 2)) / H
  const label = chain >= 2 ? chain + ' in a row!' : '+' + ((2 * gain) / env.rings.length).toFixed(2)
  burst((ring.x / W) * 100, y, label, false)
  const note = notes[Math.min(notes.length - 1, env.count - 1)]
  bell(note)
  if (record) bell(note * 1.5, 0.075, 0.032)
}
