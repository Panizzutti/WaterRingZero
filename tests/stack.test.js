import test from 'node:test'
import assert from 'node:assert/strict'
import { create, HZ, orient, step } from '../docs/physics.js'

// Sample one continuous hoop centerline independently of the contact solver.
const samples = 512
const cos = Float64Array.from({ length: samples }, (_, i) => Math.cos((2 * Math.PI * i) / samples))
const sin = Float64Array.from({ length: samples }, (_, i) => Math.sin((2 * Math.PI * i) / samples))

function clearances({ body, pegs, rings }) {
  const { R, T, PEG, FOOT, LIP } = body
  const pin = pegs[0]
  let pair = Infinity,
    shaft = Infinity,
    shelf = Infinity
  for (let i = 0; i < 5; i++) {
    const a = rings[i]
    for (let k = 0; k < samples; k++) {
      const x = a.x + R * (a.ax * cos[k] + a.bx * sin[k])
      const y = a.y + R * (a.ay * cos[k] + a.by * sin[k])
      const z = a.z + R * (a.az * cos[k] + a.bz * sin[k])
      // The shaft is a capsule. The rounded shelf sweeps a sphere over a disc.
      const radial2 = (x - pin.x) ** 2 + z * z
      const dy = y - Math.max(pin.base, Math.min(pin.tip, y))
      shaft = Math.min(shaft, radial2 + dy * dy)
      const dr = Math.max(0, Math.sqrt(radial2) - (FOOT - LIP))
      shelf = Math.min(shelf, dr * dr + (y - pin.base) ** 2)
      for (let j = 0; j < i; j++) {
        // Project onto the other hoop's plane and find the exact distance
        // to its circle. The two tube radii are removed below.
        const b = rings[j]
        const u = x - b.x,
          v = y - b.y,
          w = z - b.z
        const h = u * b.nx + v * b.ny + w * b.nz
        const radius = Math.sqrt(Math.max(0, u * u + v * v + w * w - h * h))
        pair = Math.min(pair, (radius - R) ** 2 + h * h)
      }
    }
  }
  // At the closest pair of points, the separation is normal to the first
  // circle's tangent. Its nearest sample (angle ≤ π/N) moves at most s along
  // that tangent and h radially. Thus sample² ≤ (distance + h)² + s².
  const s = R * Math.sin(Math.PI / samples)
  const h = R * (1 - Math.cos(Math.PI / samples))
  const lowerBound = (squared) => Math.sqrt(Math.max(0, squared - s * s)) - h
  return {
    hoops: lowerBound(pair) - 2 * T,
    shaft: lowerBound(shaft) - T - PEG,
    shelf: lowerBound(shelf) - T - LIP,
  }
}

function stack(scale, tilt, pitch, drop) {
  const env = create(123, { count: 6, scale, tilt, pitch })
  const pin = env.pegs[0]
  for (let i = 0; i < 5; i++) {
    const falling = drop && i === 4
    const ring = env.rings[i]
    Object.assign(ring, {
      x: pin.x,
      y: falling ? pin.tip + 6.6 * scale : pin.base + (6.6 + 6.2 * i) * scale,
      vy: falling ? -95 : 0,
      nx: i % 2 ? 0.075 : -0.075,
      ny: 1,
      nz: i % 3 === 0 ? 0.025 : -0.025,
    })
    orient(ring)
  }
  // Keep the game running beyond its half-second win check.
  Object.assign(env.rings[5], { x: 137, y: 12, nx: 0, ny: 1, nz: 0 })
  orient(env.rings[5])
  return env
}

for (const [name, scale, tilt, pitch, drop] of [
  ['tilted five-ring stack', 1, 0.27, 0.11, false],
  ['scaled stack under reverse tilt', 0.6, -0.33, 0.16, false],
  ['fifth ring dropping over the tip', 1, 0, 0, true],
]) {
  test(name + ' keeps the tubes clear of one another and the peg', () => {
    const env = stack(scale, tilt, pitch, drop)
    assert(
      Object.values(clearances(env)).every((gap) => gap > 0),
      'initial rings must be disjoint',
    )
    const violations = new Map()
    for (let tick = 1; tick <= 3 * HZ; tick++) {
      step(env)
      // Allow 10% of the tube diameter during impacts and 5% after settling.
      const phase = tick <= 2 * HZ ? 'impact' : 'settled'
      const tolerance = 2 * env.body.T * (phase === 'impact' ? 0.1 : 0.05)
      for (const [surface, gap] of Object.entries(clearances(env))) {
        const key = phase + ' ' + surface
        assert(Number.isFinite(gap), key + ' clearance must be finite')
        if (gap < -tolerance && gap < (violations.get(key)?.gap ?? Infinity))
          violations.set(key, { gap, tick, tolerance })
      }
    }
    assert.equal(env.tick, 3 * HZ)
    assert(
      env.rings.slice(0, 5).every((r) => r.peg === 0),
      'all five rings should remain threaded',
    )
    assert.deepEqual(Object.fromEntries(violations), {})
  })
}
