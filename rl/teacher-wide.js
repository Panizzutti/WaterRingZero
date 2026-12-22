// Collect counterfactual values on trajectories spanning free, partial and
// stacked states. The student gets noisy 2D observations only.
import { fork, create, random, HZ, step, press } from '../docs/physics.js'
import { shuffle } from '../docs/layout.js'
import { view, inputs } from '../docs/strategy.js'
import { writeFileSync, mkdirSync } from 'node:fs'
const split = Number(process.argv[2])
const rand = random(1897 + split)
const rows = []
function advance(e, ticks) {
  for (let t = 0; t < ticks && !e.won; t++) step(e)
}
function move(e, i) {
  if (i) press(e, (i - 1) % 2, i > 2 ? 0.7 : 1)
}
function utility(e) {
  let value = e.count
  for (const r of e.rings)
    if (r.peg < 0) {
      value += Math.max(
        ...e.pegs.map(
          (p) =>
            0.1 * Math.min(1, r.y / p.tip) +
            (r.y > p.tip - 3 * e.scale
              ? 0.17 * Math.max(0, 1 - Math.abs(r.x - p.x) / (27 * e.scale))
              : 0),
        ),
      )
    }
  return value
}
for (let j = 0; j < 512; j++) {
  const seed = 1010000 + split * 512 + j
  const config = j % 10 ? shuffle(seed * 7919) : {}
  const e = create(seed, {
    ...config,
    gain: 0.9 + 0.2 * rand(),
    drag: 0.21 + 0.08 * rand(),
    gravity: 470 + 100 * rand(),
    bias: rand() * 0.16 - 0.08,
  })
  if (j % 5 === 1) {
    e.tilt = (rand() - 0.5) * 1.6
    e.pitch = (rand() - 0.5) * 1.2
  }
  let previous
  const latency = Math.floor(15 * rand())
  for (let k = 0; k < 9 && !e.won; k++) {
    const f = view(e, previous, rand)
    previous = f
    advance(e, latency)
    if (e.won) break
    const scores = []
    for (let i = 0; i < 5; i++) {
      const branch = fork(e)
      move(branch, i)
      advance(branch, 120)
      const early = utility(branch)
      advance(branch, 132)
      scores.push(utility(branch) + 0.25 * early + (branch.won ? 1 : 0) - (i ? 0.06 : 0))
    }
    const avg = scores.reduce((a, b) => a + b) / 5
    const targets = scores.map((v) => v - avg)
    rows.push(
      ...inputs(f),
      ...targets,
      ...inputs(f, true),
      ...[0, 2, 1, 4, 3].map((i) => targets[i]),
    )
    const limit = j % 4 < 2 ? 3 : 5
    const best = scores.indexOf(Math.max(...scores.slice(0, limit)))
    move(e, rand() < 0.13 ? Math.floor(rand() * limit) : best)
    advance(e, 72 - latency)
  }
  if (j % 64 === 63) console.log(split, j + 1, rows.length / 236)
}
mkdirSync('.local', { recursive: true })
writeFileSync('.local/wide-' + split + '.bin', new Float32Array(rows))
