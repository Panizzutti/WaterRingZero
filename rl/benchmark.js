import readout from '../docs/readout.js'
import { readFileSync, writeFileSync } from 'node:fs'
import { shuffle, shapes } from '../docs/layout.js'
import { create, HZ } from '../docs/physics.js'
import { loadStrategy } from '../docs/strategy.js'
import { advance, nextDecision, planner, neuralPlayer } from '../docs/planner.js'

const split = Number(process.argv[2])
const modes = ['neural', 'physics', 'hybrid']
const file = (i) => '.local/bench-' + i + '.json'
if (Number.isInteger(split)) {
  const model = loadStrategy(new Float32Array(readFileSync('docs/strategy.bin').buffer))
  const logs = []
  for (let k = split; k < 24; k += 4) {
    const seed = 1973127 + k
    // Six independent toys per hydraulic arrangement. Cover all hulls.
    const type = ['Classic', 'Floor', 'Mixed', 'Side'][Math.floor(k / 6)]
    let c = {}
    if (k >= 6) {
      const family = shapes[(k - 6) % shapes.length]
      let n = seed
      do {
        c = shuffle(++n, family)
      } while (c.outlets.filter((o) => o.side).length !== Math.floor(k / 6) - 1)
    }
    for (const variable of [false, true])
      for (const mode of modes) {
        const e = create(seed, c)
        const decide =
          mode === 'neural'
            ? neuralPlayer(variable, model, readout)
            : planner(variable, seed, mode === 'hybrid' ? model : null)
        let strokes = 0,
          peak = 0
        while (!e.won && e.tick < 45 * HZ) {
          const a = decide(e)
          if (a) strokes++
          advance(e, a, Math.min(nextDecision(a), 45 * HZ - e.tick))
          peak = Math.max(peak, e.count)
        }
        logs.push({
          seed,
          layout: c.layout?.seed ?? null,
          name: c.layout?.name ?? 'Classic',
          type,
          variable,
          mode,
          seconds: e.tick / HZ,
          strokes,
          peak,
          landed: e.count,
          count: e.rings.length,
          won: e.won,
        })
        console.log(k, variable, mode, strokes, e.count, e.rings.length, e.won)
      }
  }
  writeFileSync(file(split), JSON.stringify(logs))
} else {
  const all = [0, 1, 2, 3].flatMap((i) => JSON.parse(readFileSync(file(i))))
  const results = {}
  for (const mode of modes) {
    const rows = all.filter((r) => r.mode === mode)
    const avg = (f) => rows.reduce((v, r) => v + f(r), 0) / rows.length
    const wins = (classic) => rows.filter((r) => (r.name === 'Classic') === classic && r.won).length
    results[mode] = {
      classic: wins(true),
      shuffle: wins(false),
      seconds: avg((r) => r.seconds),
      presses: avg((r) => r.strokes),
      landed: avg((r) => r.landed / r.count),
    }
  }
  console.log(results)
  writeFileSync('rl/results/general.json', JSON.stringify(all, null, 2) + '\n')
  writeFileSync('docs/general.js', 'export default ' + JSON.stringify(results, null, 2) + '\n')
}
