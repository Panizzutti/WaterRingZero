import { inputs, view } from './strategy.js?v=7'
import { loadValues } from './features.js?v=7'
import { HZ } from './physics.js?v=12'
import { makeRecovery, finish } from './recovery.js?v=12'

export const dimensions = 152
export const loadActor = (weights) => loadValues(weights, dimensions, 256)
const mirror = [0, 2, 1, 4, 3]
export const stroke = (a) => (a ? { side: (a - 1) % 2, power: a > 2 ? 0.7 : 1 } : null)

// The trainer and camera controller only use the observed image.
export function delayedPlayer(model, variable, random = null) {
  return player(model, variable, random, null)
}

// Only a simulated toy has full 3D state available for short physical trials.
export function hybridPlayer(model, variable) {
  const review = makeRecovery()
  const plan = player(model, variable, null, function* (env, action, options, commit) {
    return commit(yield* review.plan(env, action, options))
  })
  const choose = (...args) => finish(plan(...args))
  choose.plan = plan
  return choose
}

// Each action uses the last available image. Motor lag is an estimate, never
// the sampled future lag. The first 144 entries match the distilled network.
function player(model, variable, random, review) {
  let frame,
    last = 0,
    streak = 0,
    idle = 0
  return (image, { age, motor, gap }, save = null) => {
    if (gap > 850) {
      frame = null
      last = streak = idle = 0
    }
    frame = view(image, frame)
    const logits = [0, 0, 0, 0, 0]
    const pair = []
    for (const flip of [false, true]) {
      const a = flip ? mirror[last] : last
      let x = inputs(frame, flip)
      x.push(
        Number(variable),
        age / 200,
        motor / 150,
        gap / 400,
        idle / 3,
        streak / 3,
        a % 2 ? 1 : 0,
        a && !(a % 2) ? 1 : 0,
      )
      pair.push(x)
      for (const layer of model) {
        x = layer.bias.map((b, k) => {
          const row = layer.weight[k]
          for (let j = 0; j < x.length; j++) b += x[j] * row[j]
          return layer.bias.length === 5 ? b : Math.max(0, b)
        })
      }
      for (let j = 0; j < 5; j++) logits[j] += 0.5 * x[flip ? mirror[j] : j]
    }
    let mask = variable ? 31 : 7
    if (idle >= 3) mask &= ~1
    if (streak >= 3 && last) mask &= last % 2 ? ~10 : ~20
    for (let j = 0; j < 5; j++) if (!(mask & (1 << j))) logits[j] = -Infinity
    const high = Math.max(...logits)
    let pick = logits.indexOf(high)
    if (random) {
      const probs = logits.map((x) => Math.exp(x - high)),
        total = probs.reduce((s, v) => s + v, 0)
      let t = random() * total
      for (let j = 0; j < 5; j++)
        if ((t -= probs[j]) < 0) {
          pick = j
          break
        }
      save(pair, mask, pick, Math.log(probs[pick] / total))
    }
    let action = stroke(pick)
    function commit(candidate) {
      if (candidate !== action) {
        // Feed the executed choice back to the network's previous-action
        // features and keep the streak and fixed-power masks in force.
        const code = candidate ? candidate.side + (candidate.power === 1 ? 1 : 3) : 0
        if (mask & (1 << code)) {
          action = candidate
          pick = code
        }
      }
      streak = pick ? (last && last % 2 === pick % 2 ? streak + 1 : 1) : 0
      idle = pick ? 0 : idle + 1
      last = pick
      return action
    }
    if (!review) return commit(action)
    return review(
      image,
      action,
      {
        variable,
        delay: Math.round(((age + motor) * HZ) / 1000),
        gap: Math.round((gap * HZ) / 1000),
      },
      commit,
    )
  }
}
