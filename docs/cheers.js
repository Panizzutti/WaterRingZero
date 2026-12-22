import { trackLandings, showLanding, playLanding } from './landings.js?v=12'

const $ = (id) => document.getElementById(id)
const motion = matchMedia('(prefers-reduced-motion: reduce)')
const sound = $('arena-sound')
const params = new URLSearchParams(location.search)
const preference = 'WaterRingZero.arenaAudio'
let enabled = !params.has('broadcast')
try {
  if (localStorage.getItem(preference) === 'false') enabled = false
} catch {}
if (params.get('sound') === '1') enabled = true
if (params.get('sound') === '0' || !window.AudioContext) enabled = false
sound.setAttribute('aria-pressed', String(enabled))
let ctx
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
async function unlock(feedback = false) {
  if (!enabled) return
  try {
    ctx ??= new AudioContext()
    if (ctx.state !== 'running') await ctx.resume()
    if (feedback) bell(587)
  } catch {
    // Sound permission is optional. A later gesture can retry.
  }
}
function gesture(e) {
  if (e.isTrusted && !sound.contains(e.target) && ctx?.state !== 'running') unlock()
}
window.addEventListener('pointerup', gesture)
window.addEventListener('keydown', gesture)
if (navigator.userActivation?.hasBeenActive || params.get('sound') === '1') unlock()
sound.onclick = () => {
  if (!window.AudioContext) return
  enabled = !enabled
  sound.setAttribute('aria-pressed', String(enabled))
  try {
    localStorage.setItem(preference, String(enabled))
  } catch {}
  if (enabled) unlock(true)
  else {
    // Discard scheduled chimes so unmuting never replays an old celebration.
    ctx?.close().catch(() => {})
    ctx = undefined
  }
}

function victoryBurst() {
  if (motion.matches) return
  const container = $('splash')
  const tag = document.createElement('span')
  tag.className = 'hit-number'
  tag.textContent = '+5'
  tag.style.left = '50%'
  tag.style.top = '39%'
  container.append(tag)
  const count = 26
  for (let i = 0; i < count; i++) {
    const a = (2 * Math.PI * i) / count
    const radius = 9 + Math.random() * 12
    const dot = document.createElement('i')
    dot.style.left = dot.style.top = '50%'
    dot.style.color = ['#ffe167', '#ffffff', '#5affe3', '#ff8651'][i % 4]
    dot.style.setProperty('--dx', Math.cos(a) * radius + 'cqw')
    dot.style.setProperty('--dy', Math.sin(a) * radius + 'cqw')
    container.append(dot)
  }
}
$('splash').addEventListener('animationend', (e) => e.target.remove())

export function resetCheers(env, visible) {
  const tank = $('arena-tank')
  $('splash').replaceChildren()
  tank.querySelectorAll('.landing-pop').forEach((tag) => tag.remove())
  return trackLandings(env, (ring, index) => {
    if (!visible()) return
    showLanding(tank, env, ring, index)
    if (enabled) playLanding(ctx, env.count)
  })
}

// The decision reward and the per-ring effects run at different cadences.
export function celebrate(env, gain, visible) {
  if (!visible) return
  if (!motion.matches && (gain > 0 || env.won)) {
    $('a-reward').animate([{ transform: 'scale(1.13)' }, { transform: 'scale(1)' }], {
      duration: 330,
      easing: 'ease-out',
    })
  }
  if (env.won) {
    victoryBurst()
    const chord = [523, 659, 784, 1047, 1319, 1568]
    chord.forEach((hz, i) => bell(hz, i * 0.085, 0.056))
  }
}
