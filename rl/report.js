import { readFileSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { HZ } from '../docs/physics.js'

const load = (name) =>
  JSON.parse(readFileSync(new URL('./results/' + name + '.json', import.meta.url)))
const groups = ['classic-fixed', 'classic-variable', 'shuffle-fixed', 'shuffle-variable'].map(load)
const report = {}
for (const key of ['original', 'trained', 'planned']) {
  const games = groups.flatMap((group) => {
    const rows = group[key]
    assert.equal(rows.length, 64)
    rows.forEach(({ seed, won, ticks, presses }, i) => {
      assert.equal(seed, 320001 + i)
      assert(ticks > 0 && ticks <= 45 * HZ && (won || ticks === 45 * HZ))
      assert(presses >= 0 && presses <= Math.ceil(ticks / (HZ / 5)))
    })
    return rows
  })
  const avg = (field) => games.reduce((sum, g) => sum + g[field], 0) / games.length
  report[key] = {
    classic: games.slice(0, 128).filter((g) => g.won).length,
    shuffle: games.slice(128).filter((g) => g.won).length,
    wins: games.filter((g) => g.won).length,
    seconds: avg('ticks') / HZ,
    presses: avg('presses'),
  }
}
const content = 'export default ' + JSON.stringify(report, null, 2) + '\n'
const dest = new URL('../docs/results.js', import.meta.url)
if (process.argv.includes('--check')) assert.equal(readFileSync(dest, 'utf8'), content)
else writeFileSync(dest, content)
console.table(report)
