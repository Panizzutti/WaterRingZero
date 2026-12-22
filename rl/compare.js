// The same ring starts and layouts for every model, with the game's decision
// clock and global minimum between presses. Timings are simulation seconds.
import assert from 'node:assert/strict'
import { create, HZ, press, step } from '../docs/physics.js'
import { shuffle } from '../docs/layout.js'
import { planner, nextDecision, policyPlayer } from '../docs/planner.js'
import fixed from './linear/fixed.js'
import variable from './linear/variable.js'
import { writeFileSync } from 'node:fs'

function trial(seed, mixed, adjustable, variant) {
  const env = create(seed, mixed ? shuffle(seed * 7919, undefined, 2) : {})
  const policyOnly = variant !== 'planned'
  const weights = variant === 'original' ? (adjustable ? variable : fixed) : undefined
  const act = policyOnly ? policyPlayer(adjustable, seed, weights) : planner(adjustable, seed)
  let due = 0,
    last = -Infinity,
    presses = 0
  while (!env.won && env.tick < 45 * HZ) {
    if (env.tick === due) {
      const action = act(env)
      due += nextDecision(action, policyOnly)
      if (action) {
        assert(env.tick - last >= HZ / 5)
        assert(action.power >= 0.35 && action.power <= 1 && (adjustable || action.power === 1))
        assert(press(env, action.side, action.power))
        last = env.tick
        presses++
      }
    }
    step(env)
  }
  return { seed, won: env.won, ticks: env.tick, presses }
}

const n = Number(process.argv[2] || 64)
const group = process.argv[3]
const first = Number(process.argv[4] || 320001)
for (const name of ['classic-fixed', 'classic-variable', 'shuffle-fixed', 'shuffle-variable']) {
  if (group && group !== name) continue
  const runs = {}
  for (const variant of ['original', 'trained', 'planned']) {
    const results = Array.from({ length: n }, (_, i) =>
      trial(first + i, name.startsWith('shuffle'), name.endsWith('variable'), variant),
    )
    runs[variant] = results
    const mean = (k) => results.reduce((a, r) => a + r[k], 0) / n
    console.log(
      name,
      variant,
      results.filter((r) => r.won).length + '/' + n,
      (mean('ticks') / HZ).toFixed(2),
      mean('presses').toFixed(2),
    )
  }
  if (first === 320001 && n === 64)
    writeFileSync(
      new URL('./results/' + name + '.json', import.meta.url),
      JSON.stringify(runs) + '\n',
    )
}
