import readout from './readout.js?v=7'
import { planner, neuralPlayer, advance } from './planner.js?v=7'
import { solve } from './search.js?v=7'
import { loadStrategy } from './strategy.js?v=7'
let model
let decide,
  plan,
  expected = 0
self.onmessage = async ({
  data: { env, ahead, adjustable, seed, policyOnly, physicsOnly, deep },
}) => {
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
