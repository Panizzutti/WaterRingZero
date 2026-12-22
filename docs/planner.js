import { HZ, W, press, step, random } from './physics.js?v=2'
import { controller, observe } from './policy.js'
import fixed from './fixed.js'
import variable from './variable.js'

// Evaluate a short stroke followed by free motion. The simulated agent can
// see depth and velocity for predictions. Hardware only has the 2D policy.
const CADENCE = Math.round(HZ * 0.4)
export function nextDecision(action) {
  return action?.recovery ? Math.round(HZ * 0.25) : CADENCE
}

export function advance(env, action, ticks) {
  if (action) press(env, action.side, action.power)
  for (let i = 0; i < ticks && !env.won; i++) step(env)
}
function potential(env) {
  let sum = 0
  for (const r of env.rings) {
    if (r.peg >= 0) continue
    const gap = Math.min(Math.abs(env.posts[0] - r.x), Math.abs(env.posts[1] - r.x))
    const alignment = Math.max(0, 1 - gap / 28)
    sum += Math.min(1, r.y / env.tip) * 0.24
    if (r.y >= env.tip - 3) sum += alignment * 0.32
  }
  return sum
}
function predict(env, action, follow) {
  const future = structuredClone(env)
  advance(future, action, CADENCE)
  advance(future, follow, 126 - CADENCE)
  const mid = future.count + 0.5 * potential(future)
  advance(future, null, 180)
  let score = 3 * future.count + 0.4 * mid + potential(future)
  if (future.won) score += 20 + (env.tick - future.tick) / HZ
  return score
}
export function planner(adjustable, seed = 1) {
  const prior = controller(adjustable ? variable : fixed, random(seed))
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
    const proposal = prior(observe(env))
    const actions = [null]
    for (const side of [0, 1]) {
      if (env.pumps[side].reload || (previous === side && streak >= 3)) continue
      actions.push({ side, power: 1 })
      if (adjustable) {
        actions.push({ side, power: stalled ? 0.4 + rng() * 0.3 : 0.57 })
        actions.push({
          side,
          power: stalled
            ? 0.72 + rng() * 0.26
            : proposal[side] > 0.68 && proposal[side] < 0.94
              ? proposal[side]
              : 0.79,
        })
      }
    }
    let choice = next,
      best = -Infinity
    next = null
    if (!choice && stuck !== null) {
      const r = env.rings[stuck]
      const side = r.x < W / 2 ? 0 : 1
      if (previous !== side || streak < 2) {
        tracks[stuck].since = env.tick
        choice = { side, power: 1, recovery: true }
        next = { side, power: 1 }
      }
    }
    if (!choice) {
      for (const action of actions) {
        let score = predict(env, action, null)
        if (action) {
          score -= 0.2 + (action.side === previous ? 0.075 : 0)
          if (proposal[action.side]) score += 0.045
        } else if (idle > 0) score -= 0.26 * idle
        if (score > best) {
          best = score
          choice = action
        }
      }
      // A low ring may need a second pulse before it clears the tip.
      // Only spend extra search time on pairs after progress has stalled.
      if (stalled && best < 3.4 * env.count + 2) {
        for (const first of actions) {
          if (!first || first.power !== 1) continue
          for (const side of [0, 1]) {
            if (side === first.side && previous === side && streak >= 2) continue
            const follow = { side, power: adjustable ? 0.65 + rng() * 0.35 : 1 }
            const score = predict(env, first, follow) - 0.43
            if (score > best) {
              best = score
              choice = first
              next = follow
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
