// Headless capacity check. These rounds never train, rank or publish a policy.
import { readFileSync } from 'node:fs'
import { cpus } from 'node:os'
import { makeDirector, makeRound } from '../docs/arena-engine.js'
import { HZ } from '../docs/physics.js'
import { loadActor } from '../docs/delayed.js'

const actor = loadActor(new Float32Array(readFileSync('docs/ppo.bin').buffer))
const next = makeDirector(0)
let game,
  ticks = 0,
  slowest = 0
const start = performance.now()
const usage = process.cpuUsage()
const count = 24
for (let i = 0; i < count; i++) {
  const before = performance.now()
  game = makeRound(actor, next(game))
  while (!game.done) game.step()
  ticks += game.env.tick
  slowest = Math.max(slowest, (performance.now() - before) / 1000 / (game.env.tick / HZ))
}
const cpu = process.cpuUsage(usage)
const wall = (performance.now() - start) / 1000
console.log(cpus()[0].model, process.platform, process.arch, process.version)
console.log(
  count +
    ' exhibition games · ' +
    (ticks / HZ).toFixed(1) +
    ' simulated seconds in ' +
    wall.toFixed(2) +
    ' s',
)
console.log(
  'Average CPU for real-time play · ' +
    ((cpu.user + cpu.system) / 1e4 / (ticks / HZ)).toFixed(2) +
    '% of one core',
)
console.log('Slowest round · ' + (1 / slowest).toFixed(1) + '× real time')
console.log('Peak process memory · ' + (process.resourceUsage().maxRSS / 1024).toFixed(1) + ' MiB')
console.log('Excludes serving viewers, drawing, training and video encoding.')
