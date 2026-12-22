import readout from '../docs/readout.js'
// Feed a calibrated front projection into exactly the policy used on the site.
// The only frame data are ring centres, timestamp, inclination and a stop flag.
// Coordinates use the entire rectified 160 x 134 reference field with
// bottom-left origin, including unused space above a shallow tank.
import { readFileSync } from 'node:fs'
import { delayedPlayer } from '../docs/delayed.js'
import { neuralPlayer } from '../docs/planner.js'
import { loadStrategy } from '../docs/strategy.js'
import { projection } from '../docs/projection.js'
import { chamber, MAX_PEGS } from '../docs/layout.js'
import { H, W } from '../docs/physics.js'

const weights = readFileSync(new URL('../docs/strategy.bin', import.meta.url))
const model = loadStrategy(new Float32Array(weights.buffer, weights.byteOffset, weights.length / 4))
const range = (v, lo, hi) => Number.isFinite(v) && v >= lo && v <= hi
export function tracked(profile, mode = 'fixed', actor = null) {
  if (!['fixed', 'variable'].includes(mode)) throw Error('Use fixed or variable')
  const { pegs, outlets, scale, points } = profile
  const layout = points ? chamber(points) : null
  const h = layout?.height ?? H
  if (
    !range(scale, 0.5, 1) ||
    !Array.isArray(pegs) ||
    !range(pegs.length, 1, MAX_PEGS) ||
    outlets?.length !== 2 ||
    !pegs.every((p) => range(p.x, 0, W) && range(p.base, 0, h) && range(p.tip, p.base, h)) ||
    !outlets.every(
      (q) =>
        range(q.x, 0, W) && range(q.y, 0, h) && range(q.angle, -10, 90) && range(q.width, 1, 30),
    ) ||
    pegs.some((p, i) => p.tip <= p.base || (i > 0 && p.x <= pegs[i - 1].x)) ||
    outlets[0].x >= outlets[1].x
  )
    throw Error('Invalid toy calibration')
  const geometry = projection({ layout, pegs, outlets, scale })
  const choose = actor
    ? delayedPlayer(actor, mode === 'variable')
    : neuralPlayer(mode === 'variable', model, readout)
  let last = -Infinity,
    lastStroke = -Infinity,
    expected = profile.count,
    done = false
  return (frame) => {
    const stop = (reason) => ({ left: 0, right: 0, reason })
    if (frame?.complete === true) done = true
    if (done) return stop('complete')
    const { t, rings, tilt = 0, pitch = 0 } = frame ?? {}
    if (!range(t, 0, Number.MAX_SAFE_INTEGER) || t - last < 400)
      return stop('early or out of order')
    const { now = t, motorMs = profile.motorMs ?? 0 } = frame
    const age = now - t
    if (!range(now, t, Number.MAX_SAFE_INTEGER) || !range(motorMs, 0, 150))
      return stop('invalid timing')
    if (age > 200 || age + motorMs > 300) return stop('stale frame')
    const due = now + motorMs
    if (due - lastStroke < 200) return stop('stroke too close')
    if (![tilt, pitch].every((v) => range(v, -Math.PI / 2, Math.PI / 2)))
      return stop('invalid inclination')
    if (
      !Array.isArray(rings) ||
      !range(rings.length, 1, 12) ||
      rings.length !== (expected ?? rings.length) ||
      !rings.every(
        (p) =>
          Array.isArray(p) &&
          range(p[0], 0, W) &&
          range(p[1], 0, h) &&
          (!layout || layout.walls.every((w) => w.nx * p[0] + w.ny * p[1] >= w.offset)),
      )
    )
      return stop('invalid tracks')
    expected = rings.length
    const gap = Number.isFinite(last) ? t - last : 400
    last = t
    const a = choose(
      { ...geometry, tilt, pitch, rings: rings.map(([x, y]) => ({ x, y })) },
      { age, motor: motorMs, gap: gap > 850 ? 1200 : gap },
    )
    if (a) lastStroke = due
    return { t, left: a?.side === 0 ? a.power : 0, right: a?.side === 1 ? a.power : 0 }
  }
}
