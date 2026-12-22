import { W, H, HZ } from './physics.js'
export const INTERVAL = HZ / 5

// The controller consumes only a front view, with x and y measured as
// fractions of the tank from the bottom left. No simulator state or ring IDs.
export function observe(env, rng = null) {
  const noise = () => (rng ? (rng() - 0.5) * 0.012 : 0)
  return {
    posts: env.posts.map((x) => x / W),
    tip: env.tip / H,
    rings: env.rings.map((r) => ({ x: r.x / W + noise(), y: r.y / H + noise() })),
  }
}

function features({ rings, posts, tip }, side, previous) {
  let low = 0,
    rising = 0,
    high = 0,
    near = 0,
    risk = 0,
    other = 0,
    opposite = 0,
    middle = 0
  for (const r of rings) {
    const same = r.x < 0.5 === (side === 0)
    const gap = Math.abs(r.x - posts[r.x < 0.5 ? 0 : 1])
    if (gap < 0.059 && r.y < tip && r.y > 0.31) {
      if (same) risk += 0.4
      continue
    }
    if (!same) {
      if (r.y < 0.3) other++
      if (r.y > tip) opposite++
    } else if (r.y > tip) {
      high++
      if (gap < 0.1) near++
    } else if (r.y < 0.28) {
      if (Math.abs(r.x - 0.5) < 0.11) middle++
      else low++
    } else rising++
  }
  return [1, low, rising, high, near, risk, other, opposite, middle, previous[side], previous[1 - side]]
}
function dot(f, w, i) {
  let value = 0
  for (let j = 0; j < f.length; j++) value += f[j] * w[i + j]
  return value
}
function sigmoid(x) {
  return 1 / (1 + Math.exp(-x))
}
export function controller(weights, rng, { singleStroke = false } = {}) {
  let recent = [0, 0]
  return (frame) => {
    const action = [0, 1].map((side) => {
      const f = features(frame, side, recent)
      if (rng() >= sigmoid(dot(f, weights, 0))) return 0
      return weights.length === f.length ? 1 : 0.35 + 0.65 * sigmoid(dot(f, weights, f.length))
    })
    // A two-actuator robot must issue just one command per decision. Keep
    // the stronger proposal and alternate sides on ties using recent history.
    if (singleStroke && action[0] && action[1]) {
      const chosen =
        action[0] === action[1] ? Number(recent[0] > recent[1]) : Number(action[1] > action[0])
      action[1 - chosen] = 0
    }
    recent = recent.map((v, i) => 0.5 * v + action[i])
    return action
  }
}
