import readout from './readout.js?v=7'
import { planner, neuralPlayer, advance } from './planner.js?v=7'
import { solve } from './search.js?v=7'
import { loadStrategy } from './strategy.js?v=7'
import { HZ } from './physics.js?v=7'
import { delayedPlayer, loadActor } from './delayed.js?v=8'
let model
let decide,
  plan,
  expected = 0
self.onmessage = async ({
  data: { env, ahead, adjustable, seed, policyOnly, physicsOnly, deep, preview, lagTicks },
}) => {
  if (!decide && preview) {
    const response = await fetch(new URL('./ppo.bin?v=10', import.meta.url))
    if (!response.ok) throw Error('PPO preview unavailable')
    const pick = delayedPlayer(
      loadActor(new Float32Array(await response.arrayBuffer())),
      adjustable,
    )
    // The browser models a fixed total delay. Allocate half to motor transit.
    const ms = (lagTicks * 1000) / HZ
    let previous
    decide = (image) => {
      const gap = previous === undefined ? 400 : ((image.tick - previous) * 1000) / HZ
      previous = image.tick
      return pick(image, { age: ms / 2, motor: ms / 2, gap })
    }
  }
  if (!decide) {
    if (!physicsOnly) {
      const response = await fetch(new URL('./strategy.bin?v=7', import.meta.url))
      model = loadStrategy(new Float32Array(await response.arrayBuffer()))
    }
    decide = policyOnly
      ? neuralPlayer(adjustable, model, readout)
      : planner(adjustable, seed, model)
  }
  advance(env, null, ahead)
  let info = {}
  if (deep && !ahead) {
    const t = performance.now()
    const result = solve(env, adjustable)
    info = { ms: performance.now() - t, solved: !!result }
    plan = result?.actions
  }
  if (plan && env.tick !== expected) plan = null
  expected = env.tick + 72
  // After the final scheduled press the predicted solution coasts to a win.
  const action = plan ? (plan.shift() ?? null) : decide(env)
  self.postMessage({ at: env.tick, action, ...info })
}
