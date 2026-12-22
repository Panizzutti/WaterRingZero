import { planner, advance } from './planner.js'

let decide
self.onmessage = ({ data: { env, ahead, adjustable, seed } }) => {
  decide ??= planner(adjustable, seed)
  // Predict the state at the next decision while the main thread keeps
  // drawing the actual trajectory. Manual intervention terminates this worker.
  advance(env, null, ahead)
  self.postMessage({ at: env.tick, action: decide(env) })
}
