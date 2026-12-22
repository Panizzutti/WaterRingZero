import { fork, HZ, press, step } from './physics.js?v=12'

const stall = Math.round(2.4 * HZ)
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
const interval = Math.round(0.4 * HZ)

// Yield at physical tick boundaries. The arena can distribute the work
// across motor transit, while a worker can finish the same trial immediately.
function* advance(env, ticks) {
  for (let i = 0; i < ticks && !env.won; i++) {
    step(env)
    yield
  }
}

export function finish(trial, budget = Infinity) {
  for (let i = 0; i < budget; i++) {
    const result = trial.next()
    if (result.done) return result.value
  }
  // null means a completed decision to wait. undefined means still planning.
  return undefined
}

// When the last hoop is descending at a peg tip, check whether a quiet
// interval lets it thread. Avoid diverting a landing that is already underway.
function approaching(env) {
  if (env.count !== env.rings.length - 1) return false
  const ring = env.rings.find((r) => r.peg < 0)
  const radius = env.body.R
  if (!ring || ring.vy >= 0) return false
  return env.pegs.some(
    (p) => Math.abs(ring.x - p.x) < radius && Math.abs(ring.y - p.tip) < 2 * radius,
  )
}

// Simulation only. Predict one ordinary pump stroke after the camera and motor
// delay. The caller still schedules and executes the chosen stroke as usual.
function* probe(env, stuck, proposed, variable, delay, gap, attempt) {
  const start = fork(env)
  yield* advance(start, delay)
  if (start.won || start.count !== env.count || start.pumps.some((p) => p.reload)) return proposed
  const targets = stuck.filter((i) => {
    const r = start.rings[i]
    return r.peg < 0 && distance(r, env.rings[i]) <= 3 * env.scale
  })
  if (!targets.length) return proposed
  // Keep the full integration rate. In crowded chambers screen candidates
  // over a shorter interval before checking the safety of a loaded stack.
  const horizon = Math.min(gap, interval)
  const preview = Math.min(horizon, Math.floor((4 * interval) / start.rings.length))
  const initial = Math.min(preview, Math.round(0.08 * HZ))

  function* releases(action) {
    const trial = fork(start)
    if (action && !press(trial, action.side, action.power)) return false
    yield* advance(trial, initial)
    // Abandon an ineffective jet early when even the initial pulse cannot
    // move any of the stalled rings or give them appreciable velocity.
    if (
      targets.every((i) => {
        const r = trial.rings[i]
        return distance(r, start.rings[i]) < 0.3 * start.scale && Math.hypot(r.vx, r.vy) < 5
      })
    )
      return false
    yield* advance(trial, preview - initial)
    // Require at least one ring radius of motion across the glass. Rocking in
    // depth against a shelf can look like motion without clearing the shelf.
    const freed = targets.some((i) => {
      const r = trial.rings[i],
        origin = start.rings[i]
      return r.peg >= 0 || Math.hypot(r.x - origin.x, r.y - origin.y) >= start.body.R
    })
    if (!freed) return false
    if (start.count) yield* advance(trial, horizon - preview)
    return start.rings.every((r, i) => r.peg < 0 || trial.rings[i].peg >= 0)
  }

  if (yield* releases(proposed)) return proposed
  const first = proposed?.side === 0 ? 1 : 0
  // Alternate which strength gets the first chance on repeated stalls.
  // Try just one strength per side on the most expensive crowded toys.
  const powers = variable ? (attempt % 2 ? [1, 0.7] : [0.7, 1]) : [1]
  if (start.rings.length >= 6) powers.length = 1
  for (const power of powers) {
    for (const side of [first, 1 - first]) {
      if (proposed?.side === side && proposed.power === power) continue
      const candidate = { side, power, recovery: true }
      if (yield* releases(candidate)) return candidate
    }
  }
  return proposed
}

// A ring pressed against the glass may only start moving once the second
// pressure pulse arrives. For a persistent jam, spend the same forecast
// budget on a single sequence using the less active pump.
function* breakJam(env, index, delay, gap, age, side) {
  const trial = fork(env)
  yield* advance(trial, delay)
  if (trial.won || trial.count !== env.count || trial.pumps.some((p) => p.reload)) return null
  const ring = trial.rings[index]
  const origin = env.rings[index]
  if (ring.peg >= 0 || distance(ring, origin) > 3 * env.scale) return null
  // Risk one landing after 4.8 s, at most two after 7.2 s. A first
  // intervention always has to preserve the entire stack.
  const maxLoss = Math.min(2, Math.floor(age / stall) - 1)
  for (let strokes = 1; strokes <= 3; strokes++) {
    if (!press(trial, side, 1)) return null
    yield* advance(trial, Math.min(gap, interval))
    if (trial.count < env.count - maxLoss) return null
    if (ring.peg >= 0 || Math.hypot(ring.x - origin.x, ring.y - origin.y) >= env.body.R)
      return { index, side, strokes, x: origin.x, y: origin.y }
  }
  return null
}

export function makeRecovery() {
  let anchors = [],
    follow = null,
    previousTick = -1,
    count = 0,
    attempt = 0,
    retryAt = 0
  function* plan(env, proposed, { variable = true, delay = 22, gap = 72 } = {}) {
    const { tick, rings, scale } = env
    if (
      tick < previousTick ||
      tick - previousTick > 2 * gap ||
      rings.length !== anchors.length ||
      env.count > count
    ) {
      anchors = []
      follow = null
      attempt = 0
      retryAt = tick + stall
    }
    previousTick = tick
    count = env.count
    const stuck = []
    for (const [i, r] of rings.entries()) {
      if (r.peg >= 0) anchors[i] = null
      else if (!anchors[i] || distance(r, anchors[i]) > 3 * scale)
        anchors[i] = { x: r.x, y: r.y, z: r.z, tick }
      else if (tick - anchors[i].tick >= stall) stuck.push(i)
    }
    if (env.won || !env.gain) return proposed
    if (follow) {
      const { index, side, x, y, due } = follow
      const ring = rings[index]
      if (tick === due && ring.peg < 0 && Math.hypot(ring.x - x, ring.y - y) < env.body.R) {
        follow.due += gap
        if (--follow.strokes === 0) follow = null
        return { side, power: 1, recovery: true }
      }
      follow = null
    }
    const checkLanding = proposed && approaching(env)
    const stalled = stuck.length > 0 && tick >= retryAt
    if (!checkLanding && !stalled) return proposed
    // Capture once. A resumed forecast must never inspect later live states.
    const snapshot = fork(env)
    if (checkLanding) {
      const coast = fork(snapshot)
      yield* advance(coast, delay + Math.min(gap, interval))
      if (coast.count === coast.rings.length) return null
      if (!stalled) return proposed
    }
    // Bound prediction work even on toys whose jets cannot reach a ring.
    retryAt = tick + stall
    const oldest = stuck.reduce((a, b) => (anchors[b].tick < anchors[a].tick ? b : a))
    const age = tick - anchors[oldest].tick
    if (age >= 2 * stall && gap >= HZ / 5 && gap <= interval) {
      const anchor = anchors[oldest]
      const side = anchor.nextSide ?? (snapshot.pumps[0].speed > snapshot.pumps[1].speed ? 1 : 0)
      anchor.nextSide = 1 - side
      const escape = yield* breakJam(snapshot, oldest, delay, gap, age, side)
      if (!escape) return proposed
      if (escape.strokes > 1) follow = { ...escape, strokes: escape.strokes - 1, due: tick + gap }
      return { side, power: 1, recovery: true }
    }
    return yield* probe(snapshot, stuck, proposed, variable, delay, gap, attempt++)
  }
  const override = (...args) => finish(plan(...args))
  override.plan = plan
  return override
}
