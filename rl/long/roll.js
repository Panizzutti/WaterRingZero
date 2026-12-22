import { game, loadNet } from './games.js'
import { HZ, random } from '../../docs/physics.js'
import { advance, neuralPlayer } from '../../docs/planner.js'
import readout from '../../docs/readout.js'
import { loadActor, delayedPlayer } from '../../docs/delayed.js'
import { decisionReward } from '../../docs/reward.js'
import { readFileSync, writeFileSync } from 'node:fs'
import { createInterface } from 'node:readline'
import { pathToFileURL } from 'node:url'

const old = loadNet('docs/strategy.bin')
const ticks = (ms) => Math.round((ms * HZ) / 1000)

export function episode(split, i, model, training = false, condition = 'camera', trace = null) {
  const { e, seed, variable, kind, targets, classic } = game(split, i)
  const rng = random(Math.imul(seed, 3253)),
    noise = random(Math.imul(seed, 8599))
  const choose = model
    ? delayedPlayer(model, variable, training ? random(Math.imul(seed, 907)) : null)
    : neuralPlayer(variable, old, readout)
  const span = (lo, hi) => lo + rng() * (hi - lo)
  const clean = condition === 'ideal',
    lag = condition === 'camera'
  const period = 1000 / [15, 24, 30, 60][Math.floor(rng() * 4)]
  const pipeline = span(12, 65),
    motor = span(20, 105) * Number(lag)
  const loss = span(0, 0.08),
    jitter = clean ? 0 : span(0.1, 1.35)
  const limit = HZ * (training ? 30 : 45)
  let presses = 0,
    last = -Infinity,
    previous = -72,
    area = 0,
    delays = 0,
    commands = 0,
    missing = 0
  const data = []
  const score = () => e.count / e.rings.length
  while (e.tick < limit && !e.won) {
    const start = e.tick,
      prior = score()
    // Sampling phase, readout/inference, actuator travel, and jitter.
    const age = (span(0, period) + pipeline * span(0.75, 1.25)) * Number(lag)
    const travel = motor * span(0.8, 1.2)
    const delay = ticks(age + travel)
    const drop = !clean && rng() < loss
    let action = null,
      row
    if (drop) missing++
    else {
      const image = {
        ...e,
        rings: e.rings.map((r) => ({
          x: r.x + (2 * noise() - 1) * jitter,
          y: r.y + (2 * noise() - 1) * jitter,
        })),
      }
      const gap = ((start - previous) * 1000) / HZ
      previous = start
      action = choose(image, { age, motor, gap }, (pair, mask, pick, lp) => {
        row = [...pair[0], ...pair[1], mask, pick, lp]
      })
      delays += delay
      commands++
    }
    const due = Math.min(limit, start + 72)
    const pressAt = Math.max(start + delay, last + 36)
    if (action && pressAt < due) {
      advance(e, null, pressAt - start)
      if (!e.won) {
        if (e.pumps[action.side].reload) throw Error('pump still refilling')
        trace?.({ capture: start, press: e.tick, side: action.side, age, travel })
        last = e.tick
        presses++
        advance(e, action, due - e.tick)
      }
    } else advance(e, null, due - start)
    const progress = score()
    area += (e.tick - start) * progress
    if (training) {
      const reward = decisionReward(prior, progress, action, e.won)
      if (row) data.push([...row, reward, 0])
      else if (data.length) data.at(-1)[307] += reward
    }
  }
  if (training && data.length) data.at(-1)[308] = 1
  const summary = {
    seed,
    variable,
    kind,
    targets,
    classic,
    family: e.layout?.name ?? 'Classic',
    rings: e.rings.length,
    won: e.won,
    seconds: e.tick / HZ,
    presses,
    landed: e.count,
    area: area / e.tick,
    delayMs: (delays * 1000) / (HZ * Math.max(1, commands)),
    missing,
  }
  return { data, summary }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  for await (const line of createInterface({ input: process.stdin })) {
    const { split, start, count, file, out, training, condition } = JSON.parse(line)
    const model = file ? loadActor(new Float32Array(readFileSync(file).buffer)) : null
    const summaries = [],
      rows = []
    for (let i = start; i < start + count; i++) {
      const { data, summary } = episode(split, i, model, training, condition)
      summaries.push(summary)
      if (training) for (const d of data) rows.push(...d)
    }
    if (training) writeFileSync(out, new Float32Array(rows))
    console.log(JSON.stringify(summaries))
  }
}
