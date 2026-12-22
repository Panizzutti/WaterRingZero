// Search ahead while the toy is paused. Keep several alternatives that differ
// in which pump fires and when, with a cost of 140 ms per stroke.
import { fork, HZ } from './physics.js?v=12'
import { potential, advance } from './planner.js?v=12'
const slot = 72
const options = [
  null,
  { side: 0, power: 1 },
  { side: 1, power: 1 },
  { side: 0, power: 0.74 },
  { side: 1, power: 0.74 },
]
export function solve(initial, variable, width = 4) {
  let beam = [{ e: initial, seq: [], n: 0 }],
    best = null
  for (let level = 0; level < 24; level++) {
    const pool = []
    for (const { e, seq, n } of beam) {
      if (best && e.tick / HZ + 0.14 * n >= best.cost) continue
      for (let i = 0; i < (variable ? 5 : 3); i++) {
        const a = options[i],
          p = n + Number(i > 0)
        if (i && seq.length >= 3 && seq.slice(-3).every((j) => options[j]?.side === a.side))
          continue
        const now = fork(e)
        advance(now, a, slot)
        const then = fork(now)
        advance(then, null, 198)
        const path = seq.concat(i)
        if (then.won) {
          const cost = then.tick / HZ + 0.14 * p
          if (then.tick <= 45 * HZ && (!best || cost < best.cost))
            best = { cost, seq: path, n: p, t: then.tick / HZ }
        } else {
          const score =
            then.count * 2.7 + now.count * 0.6 + potential(then) + 0.65 * potential(now) - 0.13 * p
          pool.push({ e: now, n: p, seq: path, score })
        }
      }
    }
    if (!pool.length) break
    pool.sort((a, b) => b.score - a.score)
    beam = pool.slice(0, width)
  }
  if (!best) return null

  return { ...best, actions: best.seq.map((i) => options[i]) }
}
