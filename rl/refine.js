// Warm-started cross-entropy policy search. Each worker scores full episodes
// independently. The main thread alone samples weights and selects checkpoints.
import { writeFileSync } from 'node:fs'
import { Worker, isMainThread, parentPort } from 'node:worker_threads'
import { once } from 'node:events'
import { random } from '../docs/physics.js'
import { readFileSync } from 'node:fs'
import { create, HZ } from '../docs/physics.js'
import { shuffle } from '../docs/layout.js'
import { neuralPlayer, advance } from '../docs/planner.js'
import { loadStrategy } from '../docs/strategy.js'
const model = loadStrategy(new Float32Array(readFileSync('docs/strategy.bin').buffer))
function episode(seed, w) {
  const rng = random(seed * 9239)
  const c = seed % 10 ? shuffle(seed * 7919) : {}
  const e = create(seed, { ...c, drag: 0.21 + 0.08 * rng(), gravity: 470 + 100 * rng() })
  const choose = neuralPlayer(seed % 4 < 2, model, w)
  let reward = 0,
    pushes = 0
  while (!e.won && e.tick < 20 * HZ) {
    const a = choose(e)
    if (a) pushes++
    advance(e, a, 72)
    reward -= 0.4 * (1 - e.count / e.rings.length)
  }
  reward +=
    (e.count / e.rings.length) * 6 + (e.won ? 10 + (20 - e.tick / HZ) * 0.5 : 0) - 0.11 * pushes
  return { reward, won: e.won, time: e.tick / HZ, pushes }
}
const generations = 12,
  population = 16,
  shared = 8,
  unique = 4,
  validation = 32
const sequence = (n, fn) => Array.from({ length: n }, (_, i) => fn(i))
function score({ w, seeds }) {
  const games = seeds.map((seed) => episode(seed, w))
  const mean = (key) => games.reduce((sum, r) => sum + Number(r[key]), 0) / games.length
  return {
    reward: mean('reward'),
    wins: mean('won') * games.length,
    seconds: mean('time'),
    presses: mean('pushes'),
  }
}

async function train(mode) {
  const base = 2570000
  const rng = random(base + 129)
  const normal = () => Math.sqrt(-2 * Math.log(1 - rng())) * Math.cos(2 * Math.PI * rng())
  let mean = [0, 0.12, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    sigma = mean.map(() => 0.09)
  const workers = sequence(4, () => new Worker(new URL(import.meta.url)))
  async function evaluate(jobs) {
    const results = []
    let cursor = 0
    await Promise.all(
      workers.map(async (worker) => {
        while (cursor < jobs.length) {
          const id = cursor++
          worker.postMessage(jobs[id])
          const [result] = await once(worker, 'message')
          results[id] = result
        }
      }),
    )
    return results
  }
  const training = []
  let best = -Infinity,
    selected,
    weights
  try {
    for (let g = 0; g <= generations; g++) {
      if (g > 0) {
        const start = base + (g - 1) * (shared + population * unique)
        const jobs = sequence(population, (i) => ({
          w: mean.map((v, j) => v + normal() * sigma[j]),
          seeds: [
            ...sequence(shared, (j) => start + j),
            ...sequence(unique, (j) => start + shared + i * unique + j),
          ],
        }))
        const scores = await evaluate(jobs)
        const elite = jobs
          .map(({ w }, i) => ({ w, ...scores[i] }))
          .sort((a, b) => b.reward - a.reward)
          .slice(0, 4)
        const avg = (fn) => elite.reduce((s, p) => s + fn(p.w), 0) / elite.length
        mean = mean.map((v, i) => 0.25 * v + 0.75 * avg((w) => w[i]))
        sigma = sigma.map((v, i) =>
          Math.max(0.02, 0.4 * v + 0.6 * Math.sqrt(avg((w) => (w[i] - mean[i]) ** 2))),
        )
      }
      const parts = await evaluate(
        sequence(2, (i) => ({
          w: mean,
          seeds: sequence(validation / 2, (j) => base + 50000 + (i * validation) / 2 + j),
        })),
      )
      const row = { generation: g }
      for (const key of Object.keys(parts[0]))
        row[key] = (parts[0][key] + parts[1][key]) / (key === 'wins' ? 1 : 2)
      if (row.reward > best) {
        best = row.reward
        selected = g
        weights = mean
      }
      training.push(row)
      console.log(mode, JSON.stringify(row), 'best', selected)
    }
    const report = {
      mode,
      generations,
      population,
      shared,
      unique,
      validation,
      base,
      selected,
      training,
    }
    writeFileSync(
      new URL('./results/' + mode + '.json', import.meta.url),
      JSON.stringify(report, null, 2) + '\n',
    )
    writeFileSync(
      new URL('../docs/' + mode + '.js', import.meta.url),
      'export default ' + JSON.stringify(weights) + '\n',
    )
  } finally {
    await Promise.all(workers.map((w) => w.terminate()))
  }
}
if (isMainThread) await train('readout')
else parentPort.on('message', (job) => parentPort.postMessage(score(job)))
