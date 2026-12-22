import { create, random, HZ, step, press } from '../docs/physics.js'
import { shuffle } from '../docs/layout.js'
import { observe, controller, INTERVAL } from '../docs/policy.js'
import { planner, nextDecision } from '../docs/planner.js'
import fixed from '../docs/fixed.js'
import variable from '../docs/variable.js'
import assert from 'node:assert/strict'

// Both runs see the same rings and toy. The original controller is replayed
// for comparison, including its historical simultaneous actions.
function run(seed, layout, adjustable, planning) {
  const env = create(seed, layout)
  const act = planning
    ? planner(adjustable, seed)
    : controller(adjustable ? variable : fixed, random(seed))
  const times = []
  let due = 0
  while (!env.won && env.tick < 45 * HZ) {
    if (planning && env.tick === due) {
      const a = act(env)
      due += nextDecision(a)
      if (a) {
        assert(!times.length || env.tick - times.at(-1) >= HZ / 5)
        assert(press(env, a.side, a.power))
        times.push(env.tick)
      }
    } else if (!planning && env.tick % INTERVAL === 0) {
      act(observe(env)).forEach((power, i) => {
        if (press(env, i, power)) times.push(env.tick)
      })
    }
    step(env)
  }
  return { seed, time: env.tick / HZ, won: env.won, count: times.length }
}
const n = Number(process.argv[2] || 20)
for (const mix of [false, true])
  for (const mode of ['fixed', 'variable']) {
    if (process.argv[3] && process.argv[3] !== mode) continue
    for (const planning of [false, true]) {
      const results = []
      for (let i = 0; i < n; i++) {
        const seed = 44001 + i
        const result = run(seed, mix ? shuffle(seed * 7919) : {}, mode === 'variable', planning)
        results.push(result)
        if (process.env.VERBOSE) console.error(result)
      }
      const average = (k) => (results.reduce((a, b) => a + b[k], 0) / n).toFixed(2)
      console.log(
        mix ? 'Shuffle' : 'Classic',
        mode,
        planning ? 'planner' : 'original',
        results.filter((x) => x.won).length + '/' + n,
        average('time'),
        average('count'),
      )
    }
  }
