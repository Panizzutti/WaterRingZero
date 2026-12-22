import { readFileSync, writeFileSync } from 'node:fs'
import { loadValues, predictMove } from '../docs/features.js'
import { create, random, press, step } from '../docs/physics.js'
import { shuffle } from '../docs/layout.js'
import { observe } from '../docs/policy.js'
const net = loadValues(new Float32Array(readFileSync('docs/values.bin').buffer))
const rng = random(8862)
const rows = []
for (let j = 0; j < 256; j++) {
  const seed = 800000 + j,
    variable = j % 4 >= 2
  const e = create(seed, j % 2 ? shuffle(seed * 7919, undefined, 2) : {})
  const t = Math.floor(rng() * 1200)
  for (let i = 0; i < t; i++) {
    if (i % 72 === 0 && i < t - 36) press(e, Number(rng() < 0.5))
    step(e)
  }
  if (e.won) continue
  const { rings, posts, tip } = observe(e, rng)
  const { action } = predictMove(net, { rings, posts, tip }, variable)
  const counts = []
  for (let a = 0; a < (variable ? 5 : 3); a++) {
    const f = structuredClone(e)
    if (a) press(f, (a - 1) % 2, a > 2 ? 0.7 : 1)
    for (let i = 0; i < 270; i++) step(f)
    counts.push(f.count)
  }
  rows.push({ seed, action, counts })
}
const avg = (fn) => rows.reduce((s, r) => s + fn(r), 0) / rows.length
console.log(
  'Cases, chosen, uniform, perfect foresight',
  rows.length,
  avg((r) => r.counts[r.action]),
  avg((r) => r.counts.reduce((a, b) => a + b) / r.counts.length),
  avg((r) => Math.max(...r.counts)),
)
writeFileSync('rl/results/values.json', JSON.stringify(rows) + '\n')
