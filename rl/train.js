// Cross-entropy policy search. Compare candidates on common random numbers
// and validate the elite mean on separate seeds before checkpointing.
import { writeFileSync } from 'node:fs'
import { random } from '../docs/physics.js'
import { episode } from './env.js'
const mode = process.argv[2] || 'fixed'
if (!['fixed', 'variable'].includes(mode)) throw Error('Use fixed or variable')
const rng = random(129)
const normal = () => Math.sqrt(-2 * Math.log(1 - rng())) * Math.cos(2 * Math.PI * rng())
let mean = [-0.6, 0.7, 0.5, -0.4, -0.7, -0.15, -0.1, 0.2, 0.6, -0.4, 0.2]
if (mode === 'variable') mean.push(1, 0.4, 0.15, -0.5, -0.2, -0.25, 0, 0, 0.2, 0, 0)
let sigma = mean.map(() => 1),
  best = -Infinity
function score(w, seed, n) {
  let sum = 0
  for (let j = 0; j < n; j++) sum += episode(seed + j, w).reward
  return sum / n
}
for (let g = 0; g < Number(process.argv[3] || 20); g++) {
  const pool = Array.from({ length: 14 }, () => {
    const w = mean.map((v, i) => v + normal() * sigma[i])
    return { w, r: score(w, 2000 + g * 20, 5) }
  }).sort((a, b) => b.r - a.r)
  const elite = pool.slice(0, 4)
  const avg = (fn) => elite.reduce((s, p) => s + fn(p.w), 0) / elite.length
  mean = mean.map((v, i) => 0.25 * v + 0.75 * avg((w) => w[i]))
  sigma = sigma.map((v, i) =>
    Math.max(0.24, 0.4 * v + 0.6 * Math.sqrt(avg((w) => (w[i] - mean[i]) ** 2))),
  )
  const val = score(mean, 7000, 16)
  console.log(mode, g, pool[0].r.toFixed(2), val.toFixed(2))
  if (val > best) {
    best = val
    writeFileSync(
      new URL('../docs/' + mode + '.js', import.meta.url),
      'export default ' + JSON.stringify(mean) + '\n',
    )
  }
}
