import { episode } from './env.js'
import fixed from '../docs/fixed.js'
import variable from '../docs/variable.js'
const n = Number(process.argv[2] || 80)
for (const varied of [false, true]) {
  for (const [name, w] of Object.entries({ fixed, variable })) {
    for (const trained of [true, false]) {
      const runs = Array.from({ length: n }, (_, i) =>
        episode(11001 + i, trained ? w : null, { varied, variable: name === 'variable', limit: 45 }),
      )
      const wins = runs.filter((r) => r.won).sort((a, b) => a.time - b.time)
      const avg = (k) => (runs.reduce((a, r) => a + r[k], 0) / n).toFixed(2)
      const mid = Math.floor(wins.length / 2)
      const median = wins.length
        ? wins.length % 2
          ? wins[mid].time
          : (wins[mid - 1].time + wins[mid].time) / 2
        : NaN
      console.log(
        varied ? 'varied' : 'nominal',
        name,
        trained ? 'trained' : 'random',
        wins.length + '/' + n,
        'median win',
        median.toFixed(2),
        'mean capped',
        avg('time'),
        'mean score',
        avg('count'),
        'pumps',
        avg('pushes'),
      )
    }
  }
}
