import { create, random, HZ } from '../../docs/physics.js'
import { shuffle, shapes } from '../../docs/layout.js'
import { neuralPlayer, advance, nextDecision, planner } from '../../docs/planner.js'
import { loadStrategy } from '../../docs/strategy.js'
import readout from '../../docs/readout.js'
import { readFileSync } from 'node:fs'

// 10% Classic. Every 1,000 trials cover the full product of 10 families,
// five peg counts, three mounting arrangements and two power modes.
const offsets = { train: 10000000, valid: 12000000, test: 13000000, smoke: 14000000 }
export function game(split, i) {
  const seed = offsets[split] + i
  if (!Number.isSafeInteger(seed) || !Number.isInteger(i) || i < 0 || i >= 1e6)
    throw Error('unknown trial')
  const classic = i % 10 === 9
  const j = i - Math.floor(i / 10)
  const variable = classic ? Math.floor(i / 10) % 2 === 1 : j % 2 === 1
  const targets = classic ? 2 : 1 + (Math.floor(j / 2) % 5)
  const kind = classic ? 0 : Math.floor(j / 10) % 3
  const family = shapes[(Math.floor(j / 30) + (Math.floor(j / 2) % 15) * 3) % shapes.length]
  const rng = random(Math.imul(seed, 2654435761))
  let c = {}
  if (!classic) {
    // Use independent streams per trial, including rejection sampling.
    do {
      c = shuffle(Math.floor(rng() * 2 ** 32), family, targets)
    } while (c.outlets.filter((q) => q.side).length !== kind)
  }
  if (split === 'train' || split === 'smoke') {
    c.drag = 0.21 + 0.08 * rng()
    c.gravity = 470 + 100 * rng()
    if (!classic && rng() < 0.12) {
      c.tilt = (rng() - 0.5) * 1.2
      c.pitch = (rng() - 0.5) * 0.8
    }
  }
  return { e: create(seed, c), seed, variable, kind, targets, classic, rng }
}
export function loadNet(file) {
  const bytes = readFileSync(file)
  return loadStrategy(new Float32Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 4))
}
export function evaluate(net, split, i, mode = 'neural') {
  const { e, seed, variable, kind, targets, classic } = game(split, i)
  const play =
    mode === 'neural'
      ? neuralPlayer(variable, net, readout)
      : planner(variable, seed, mode === 'hybrid' ? net : null)
  let presses = 0,
    area = 0
  while (!e.won && e.tick < 45 * HZ) {
    const a = play(e)
    if (a) presses++
    const start = e.tick
    advance(e, a, Math.min(nextDecision(a, mode === 'neural'), 45 * HZ - start))
    area += ((e.tick - start) * e.count) / e.rings.length
  }
  return {
    seed,
    variable,
    kind,
    targets,
    classic,
    layout: e.layout?.seed ?? null,
    family: e.layout?.name ?? 'Classic',
    rings: e.rings.length,
    won: e.won,
    seconds: e.tick / HZ,
    presses,
    landed: e.count,
    area: area / e.tick,
  }
}
