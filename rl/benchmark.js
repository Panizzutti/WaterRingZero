import readout from '../docs/readout.js'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { shuffle, shapes } from '../docs/layout.js'
import { create, HZ } from '../docs/physics.js'
import { loadStrategy } from '../docs/strategy.js'
import { advance, nextDecision, planner, neuralPlayer } from '../docs/planner.js'

const split = Number(process.argv[2])
const modes = ['neural', 'physics', 'hybrid']
const file = (mode, i) => '.local/bench7-' + mode + '-' + i + '.json'
if (Number.isInteger(split)) {
  mkdirSync('.local', { recursive: true })
  const run = process.argv[3] ? [process.argv[3]] : modes
  for (const mode of run) {
    if (!modes.includes(mode)) throw Error('Unknown agent')
    const model =
      mode === 'physics'
        ? null
        : loadStrategy(new Float32Array(readFileSync('docs/strategy.bin').buffer))
    const logs = []
    for (let k = split; k < 36; k += 4) {
      const seed = 3740130 + k
      const targets = Math.floor(k / 6)
      const type = targets ? ['Floor', 'Mixed', 'Side'][k % 3] : 'Classic'
      let c = {}
      if (targets) {
        const family = shapes[(k - 6) % shapes.length]
        let n = seed * 100
        do {
          c = shuffle(++n, family, targets)
        } while (c.outlets.filter((o) => o.side).length !== k % 3)
      }
      for (const variable of [false, true]) {
        const e = create(seed, c)
        const decide =
          mode === 'neural'
            ? neuralPlayer(variable, model, readout)
            : planner(variable, seed, model)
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
          pegs: e.pegs.length,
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
    writeFileSync(file(mode, split), JSON.stringify(logs))
  }
} else {
  const all = modes.flatMap((mode) =>
    [0, 1, 2, 3].flatMap((i) => JSON.parse(readFileSync(file(mode, i)))),
  )
  const results = {}
  for (const mode of modes) {
    const rows = all.filter((r) => r.mode === mode)
    if (rows.length !== 72) throw Error('Incomplete benchmark')
    const avg = (f) => rows.reduce((v, r) => v + f(r), 0) / rows.length
    const wins = (f) => rows.filter((r) => f(r) && r.won).length
    results[mode] = {
      classic: wins((r) => !r.layout),
      shuffle: wins((r) => r.layout),
      seconds: avg((r) => r.seconds),
      presses: avg((r) => r.strokes),
      landed: avg((r) => r.landed / r.count),
      byCount: [1, 2, 3, 4, 5].map((n) => wins((r) => r.layout && r.pegs === n)),
      byJet: ['Floor', 'Mixed', 'Side'].map((t) => wins((r) => r.type === t)),
    }
  }
  console.log(results)
  writeFileSync('rl/results/general.json', JSON.stringify(all, null, 2) + '\n')
  writeFileSync('docs/general.js', 'export default ' + JSON.stringify(results, null, 2) + '\n')
}
