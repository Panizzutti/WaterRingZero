import { create, HZ } from '../docs/physics.js'
import { shuffle } from '../docs/layout.js'
import { advance } from '../docs/planner.js'
import { solve } from '../docs/search.js'
import { writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const rows = []
for (let i = 0; i < 16; i++) {
  for (const name of ['classic-fixed', 'classic-variable', 'shuffle-fixed', 'shuffle-variable']) {
    const seed = 320001 + i
    const e = create(seed, name.startsWith('shuffle') ? shuffle(seed * 7919) : {})
    const t = performance.now()
    const result = solve(e, name.endsWith('variable'))
    const ms = Math.round(performance.now() - t)
    if (result) {
      for (const a of result.actions) advance(e, a, 72)
      advance(e, null, 198)
      assert(e.won && e.tick / HZ === result.t)
    }
    const row = { name, seed, ms, won: e.won, presses: result?.n, seconds: result?.t }
    rows.push(row)
    console.log(JSON.stringify(row))
  }
}
writeFileSync(new URL('./results/search.json', import.meta.url), JSON.stringify(rows) + '\n')
