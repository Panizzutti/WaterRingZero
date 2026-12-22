import { planner, policyPlayer, advance } from './planner.js?v=4'
import { solve } from './search.js?v=4'
let decide,
  plan,
  expected = 0
self.onmessage = ({ data: { env, ahead, adjustable, seed, policyOnly, deep } }) => {
  decide ??= (policyOnly ? policyPlayer : planner)(adjustable, seed)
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
