import { H, HZ, W } from './physics.js?v=12'
import { bounds } from './layout.js?v=7'

const settle = Math.round(HZ * 0.075)
const release = Math.round(HZ * 0.12)

// Observe individual rings after each physics step. A count delta would miss
// a landing when another ring slips off in the same step.
export function trackLandings(env, callback) {
  const states = env.rings.map(({ peg }) => ({ peg, ticks: 0, armed: peg < 0 }))
  return function tick() {
    for (let i = 0; i < states.length; i++) {
      const ring = env.rings[i]
      const state = states[i]
      if (state.peg !== ring.peg) {
        state.peg = ring.peg
        state.ticks = 0
      }
      state.ticks++
      if (ring.peg < 0) {
        if (state.ticks >= release) state.armed = true
      } else if (state.armed && state.ticks >= settle) {
        state.armed = false
        callback(ring, i)
      }
    }
  }
}

function clamp(x, low, high) {
  return Math.max(low, Math.min(high, x))
}

// Use the same projection as render.js. Reserve space above the badge for
// its ascent, checking the side walls at both ends of the animation.
function position(container, env, ring, em) {
  const h = env.layout?.height ?? H
  const y = H / 2 + (ring.y - H / 2) * Math.sqrt(1 - 0.19 ** 2) - ring.z * 0.19
  const anchor = clamp(y + 1.18 * em, em, h - 1.62 * em)
  const others = [...container.querySelectorAll('.landing-pop')]
  let x, cy
  for (const [dx, dy] of [
    [0, 0],
    [0, 1.65],
    [0, -2.4],
    [-2.7, 0],
    [2.7, 0],
  ]) {
    cy = clamp(anchor + dy * em, em, h - 1.62 * em)
    const [l, r] = bounds(env.layout, cy - 0.75 * em)
    const [topL, topR] = bounds(env.layout, cy + 1.55 * em)
    x = clamp(ring.x + dx * em, Math.max(l, topL) + 1.3 * em, Math.min(r, topR) - 1.3 * em)
    if (
      !others.some(
        ({ dataset }) =>
          Math.abs(x - dataset.x) < 2.45 * em && Math.abs(cy - dataset.y) < 1.48 * em,
      )
    )
      break
  }
  return [x, cy]
}

export function showLanding(container, env, ring, index) {
  const width = container.clientWidth
  if (!width) return
  const size = clamp(width * 0.083 * Math.max(0.75, env.scale), 17, 58)
  const [x, y] = position(container, env, ring, (size * W) / width)
  const tag = document.createElement('span')
  tag.className = 'landing-pop'
  tag.setAttribute('aria-hidden', 'true')
  tag.dataset.x = x
  tag.dataset.y = y
  tag.dataset.ring = index
  tag.style.cssText = `
    position:absolute; pointer-events:none; user-select:none; z-index:3;
    left:${(x * 100) / W}%; top:${100 - (y * 100) / H}%; transform:translate(-50%,-50%);
    display:flex; align-items:center; justify-content:center; gap:.12em;
    font:normal ${size}px/1 Barlow,system-ui,sans-serif; letter-spacing:-.03em;
    color:white; width:2.22em; height:1.26em; border-radius:1em;
    background:linear-gradient(#0b496a,#032340); border:.063em solid #fff9ab;
    box-shadow:0 .09em .2em #00264070,0 0 .45em #ffdf4380;`
  const emblem = document.createElement('span')
  emblem.style.cssText = `
    width:.68em; height:.47em; border-radius:50%; transform:rotate(-25deg);
    border:.13em solid #ffdc38; border-top-color:#fff39c;
    box-shadow:0 .06em #eb8400, inset 0 .05em #eb8400;`
  tag.append(emblem, '+1')
  container.append(tag)
  if (typeof tag.animate !== 'function' || matchMedia('(prefers-reduced-motion: reduce)').matches) {
    setTimeout(() => tag.remove(), 750)
    return
  }
  // One animation owns the badge and cleans up its child sparkles.
  const pop = tag.animate(
    [
      { transform: 'translate(-50%,-25%) scale(.6)', opacity: 0 },
      { transform: 'translate(-50%,-45%) scale(1.13)', opacity: 1, offset: 0.14 },
      { transform: 'translate(-50%,-55%) scale(1)', opacity: 1, offset: 0.27 },
      { transform: 'translate(-50%,-75%) scale(1)', opacity: 1, offset: 0.73 },
      { transform: 'translate(-50%,-110%) scale(.88)', opacity: 0 },
    ],
    { duration: 890, easing: 'ease-out', fill: 'forwards' },
  )
  pop.onfinish = pop.oncancel = () => tag.remove()
  for (const [i, dx, dy] of [
    [0, -1.25, -0.68],
    [1, 0.94, -0.93],
    [2, 1.3, 0.46],
    [3, -0.89, 0.9],
  ]) {
    const star = document.createElement('span')
    star.style.cssText = `
      position:absolute; width:.4em; height:.4em; opacity:0;
      background:${i % 2 ? 'white' : '#ffe34e'};
      clip-path:polygon(50% 0,63% 37%,100% 50%,63% 63%,50% 100%,37% 63%,0 50%,37% 37%);`
    tag.append(star)
    star.animate(
      [
        { transform: `translate(${dx * 0.65}em,${dy * 0.65}em) scale(.3)`, opacity: 0 },
        { opacity: 1, offset: 0.18 },
        { transform: `translate(${dx}em,${dy}em) scale(1)`, opacity: 1, offset: 0.5 },
        { transform: `translate(${dx * 1.25}em,${dy * 1.25}em) scale(0)`, opacity: 0 },
      ],
      { delay: 40 + i * 26, duration: 480, easing: 'ease-out' },
    )
  }
}

const notes = [523.25, 587.33, 659.26, 784, 880, 1046.5, 1174.66, 1318.51]
const nextNote = new WeakMap()

export function playLanding(ctx, count) {
  if (ctx?.state !== 'running') return
  // Space simultaneous hits slightly so each drop has a distinct attack.
  const now = ctx.currentTime
  const start = clamp(nextNote.get(ctx) ?? now, now, now + 0.3)
  nextNote.set(ctx, start + 0.057)
  const hz = notes[clamp(count - 1, 0, notes.length - 1)]
  function tone(delay, from, to, peak, duration) {
    const t = start + delay
    const voice = ctx.createOscillator()
    const amp = ctx.createGain()
    voice.type = 'sine'
    voice.frequency.setValueAtTime(from, t)
    voice.frequency.exponentialRampToValueAtTime(to, t + 0.06)
    amp.gain.setValueAtTime(0, t)
    amp.gain.linearRampToValueAtTime(peak, t + 0.006)
    amp.gain.exponentialRampToValueAtTime(0.0001, t + duration)
    voice.connect(amp).connect(ctx.destination)
    voice.start(t)
    voice.stop(t + duration + 0.01)
  }
  tone(0, hz * 0.54, hz * 1.35, 0.076, 0.104)
  tone(0.036, hz, hz, 0.072, 0.435)
  tone(0.072, hz * 1.5, hz * 1.5, 0.03, 0.34)
}
