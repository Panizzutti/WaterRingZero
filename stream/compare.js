// Paired evaluation of the same network with and without simulation lookahead.
// Separate from PPO validation. Both runs use the current game and arena timing.
import { readFileSync } from 'node:fs'
import { makeRound } from '../docs/arena-engine.js'
import { loadActor } from '../docs/delayed.js'
import { shapes, MAX_PEGS } from '../docs/layout.js'
import { HZ } from '../docs/physics.js'

const actor = loadActor(
  new Float32Array(readFileSync(new URL('../docs/ppo.bin', import.meta.url)).buffer),
)
const rows = [false, true].map((hybrid) => ({
  hybrid,
  games: 0,
  wins: 0,
  landed: 0,
  rings: 0,
  seconds: 0,
  presses: 0,
  recoveries: 0,
}))
const times = Number(process.argv[2] ?? 2)
if (!Number.isInteger(times) || times < 1)
  throw Error('Use a positive whole number of repetitions.')
for (let j = 0; j < times; j++) {
  for (const [index, family] of shapes.entries()) {
    for (let pegs = 1; pegs <= MAX_PEGS; pegs++) {
      const seed =
        (Math.imul(1000003, (j * shapes.length + index) * MAX_PEGS + pegs) + 17900003) >>> 0
      for (const row of rows) {
        const game = makeRound(
          actor,
          { seed, family, pegs, variable: true },
          { hybrid: row.hybrid },
        )
        while (!game.done) game.step()
        row.games++
        row.wins += Number(game.env.won)
        row.landed += game.env.count
        row.rings += game.env.rings.length
        row.presses += game.presses
        row.recoveries += game.recoveries
        row.seconds += game.env.tick / HZ
      }
    }
  }
  console.log(JSON.stringify(rows))
}
