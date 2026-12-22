import { view, rank } from './strategy.js?v=7'
import { fork, HZ, press, step, random } from './physics.js?v=12'
import { controller, observe } from './policy.js?v=7'
import fixed from './fixed.js?v=7'
import variable from './variable.js?v=7'

// Evaluate a short stroke followed by free motion. The simulated agent can
// see depth and velocity for predictions. Hardware only has the 2D policy.
const CADENCE = Math.round(HZ * 0.4)
export function policyPlayer(adjustable, seed, weights = adjustable ? variable : fixed) {
  const decide = controller(weights, random(seed), { singleStroke: true })
  return (env) => {
    const [left, right] = decide(observe(env))
    return left ? { side: 0, power: left } : right ? { side: 1, power: right } : null
  }
}

export function nextDecision(action, policyOnly = false) {
  if (policyOnly) return CADENCE
  return action?.recovery ? Math.round(HZ * 0.25) : CADENCE
}

export function advance(env, action, ticks) {
  if (action) press(env, action.side, action.power)
  for (let i = 0; i < ticks && !env.won; i++) step(env)
}
export function neuralPlayer(adjustable, model, weights = null) {
  let frame,
    idle = 0,
    last = -1,
    streak = 0
  return (env) => {
    frame = view(env, frame)
    const { scores } = rank(model, frame, adjustable)
    // A small wait penalty prevents repeatedly choosing the same stationary
    // projection forever. Limit same-side runs to three consecutive strokes.
    if (weights) {
      // A shared linear readout over the network scores, apparent motion,
      // nearby free rings and recent actions. Fit on full episode returns.
      const prev = frame.last
      for (const i of [0, 1]) {
        let stack = 0,
          low = 0,
          high = 0,
          pressure = 0,
          near = 0
        for (const r of frame.rings) {
          if (r.x < 0.5 !== (i === 0)) continue
          const { x, base, tip } = frame.targets.reduce((a, b) =>
            Math.abs(r.x - a.x) <= Math.abs(r.x - b.x) ? a : b,
          )
          const d = Math.abs(r.x - x)
          if (d < 0.05 * frame.scale && r.y >= base && r.y < tip) stack++
          else if (r.y < base) low++
          else if (r.y > tip) {
            high++
            near += Math.max(0, 1 - d / 0.12)
          }
          pressure += Math.exp(-5 * Math.abs(r.x - frame.nozzles[i]) - 2 * r.y)
        }
        const meanY = (f) => f.rings.reduce((v, r) => v + r.y, 0) / f.rings.length
        const rise = prev ? meanY(frame) - meanY(prev) : 0
        for (let j = i + 1; j < scores.length; j += 2) {
          const features = [
            1,
            Math.min(idle, 3),
            last === i ? streak : 0,
            last === 1 - i ? 1 : 0,
            low / 3,
            stack / 3,
            high / 3,
            near,
            pressure,
            4 * rise,
            j > 2 ? 1 : 0,
            frame.geometry[i][2] * 4,
            frame.tilt * (i ? -1 : 1),
          ]
          for (let k = 0; k < features.length; k++) scores[j] += weights[k] * features[k]
        }
      }
    } else scores[0] -= 0.12 * idle
    if (idle >= 3) scores[0] = -Infinity
    if (last >= 0 && streak >= 3)
      for (let i = last + 1; i < scores.length; i += 2) scores[i] = -Infinity
    const action = scores.indexOf(Math.max(...scores))
    const side = (action - 1) % 2
    idle = action ? 0 : idle + 1
    streak = side === last ? streak + 1 : 1
    last = side
    return action ? { side, power: action > 2 ? 0.7 : 1 } : null
  }
}
export function potential(env) {
  let sum = 0
  for (const r of env.rings) {
    if (r.peg >= 0) continue
    let best = 0
    for (const p of env.pegs) {
      const alignment = Math.max(0, 1 - Math.abs(r.x - p.x) / (28 * env.scale))
      const high = Math.min(1, r.y / p.tip)
      best = Math.max(best, high * 0.24 + (r.y >= p.tip - 3 * env.scale ? alignment * 0.32 : 0))
    }
    sum += best
  }
  return sum
}
function predict(env, action, follow) {
  const future = fork(env)
  advance(future, action, CADENCE)
  advance(future, follow, 126 - CADENCE)
  const mid = future.count + 0.5 * potential(future)
  advance(future, null, 180)
  let score = 3 * future.count + 0.4 * mid + potential(future)
  if (future.won) score += 20 + (env.tick - future.tick) / HZ
  return score
}
export function planner(adjustable, seed = 1, model = null) {
  let frame
  const rng = random(seed * 31)
  const tracks = []
  let idle = 0,
    streak = 0,
    previous = -1,
    highest = -1,
    lastGain = 0,
    next = null
  return (env) => {
    if (env.count > highest) {
      highest = env.count
      lastGain = env.tick
    }
    if (env.count === env.rings.length) {
      next = null
      return null
    }
    const stalled = env.tick - lastGain >= HZ * 2.4
    // If a loose ring is barely moving over several decisions, pick the
    // side capable of lifting it, even if the stack may need rebuilding.
    let stuck = null
    for (const [i, r] of env.rings.entries()) {
      const track = (tracks[i] ??= { x: r.x, y: r.y, since: env.tick })
      if (r.peg >= 0 || Math.abs(track.x - r.x) + Math.abs(track.y - r.y) > 4) {
        tracks[i] = { x: r.x, y: r.y, since: env.tick }
      } else if (stalled && env.tick - track.since >= 2 * HZ) {
        stuck = i
      }
    }
    const scores = model ? rank(model, (frame = view(env, frame)), adjustable).scores : null
    const bonus = (a) => scores?.[a ? 1 + a.side + (a.power < 0.85 ? 2 : 0) : 0] ?? 0
    const actions = [null]
    for (const side of [0, 1]) {
      if (env.pumps[side].reload || (previous === side && streak >= 3)) continue
      actions.push({ side, power: 1 })
      if (adjustable) {
        actions.push({ side, power: stalled ? 0.4 + rng() * 0.3 : 0.57 })
        actions.push({
          side,
          power: stalled ? 0.72 + rng() * 0.26 : 0.74,
        })
      }
    }
    let choice = next,
      best = -Infinity
    next = null
    if (!choice && stuck !== null) {
      const r = env.rings[stuck]
      const side = r.x < env.split ? 0 : 1
      if (previous !== side || streak < 2) {
        tracks[stuck].since = env.tick
        choice = { side, power: 1, recovery: true }
        next = { side, power: 1 }
      }
    }
    if (!choice) {
      // Compare waiting and pressing. Extend the three most promising starts
      // by one stroke, then reconsider the follow-up at the next observation.
      const ranked = actions
        .map((action) => {
          const cost = action ? 0.16 + (action.side === previous ? 0.055 : 0) : 0.22 * idle
          const score = predict(env, action, null) - cost + 0.55 * bonus(action)
          return { action, cost, score }
        })
        .sort((a, b) => b.score - a.score)
      best = ranked[0].score
      choice = ranked[0].action
      if (best < 3.4 * env.rings.length + 1) {
        for (const first of ranked.slice(0, env.rings.length > 8 ? 1 : 3)) {
          for (const side of [0, 1]) {
            if (side === first.action?.side && previous === side && streak >= 2) continue
            const follow = { side, power: adjustable && stalled ? 0.65 + rng() * 0.35 : 1 }
            const score =
              predict(env, first.action, follow) - first.cost - 0.2 + 0.55 * bonus(first.action)
            if (score > best) {
              best = score
              choice = first.action
            }
          }
        }
      }
    }
    streak = choice && choice.side === previous ? streak + 1 : 1
    previous = choice?.side ?? -1
    idle = choice ? 0 : idle + 1
    return choice
  }
}
