import { planner, policyPlayer, advance } from './planner.js?v=3'

let decide
self.onmessage = ({ data: { env, ahead, adjustable, seed, policyOnly } }) => {
  decide ??= (policyOnly ? policyPlayer : planner)(adjustable, seed)
  // Advance to the requested observation time while the main thread draws.
  // The policy receives only the resulting front view. The planner can also
  // use the internal state for counterfactual strokes.
  advance(env, null, ahead)
  self.postMessage({ at: env.tick, action: decide(env) })
}
