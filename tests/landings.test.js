import test from 'node:test'
import assert from 'node:assert/strict'
import { create, HZ, orient, step } from '../docs/physics.js'
import { playLanding, trackLandings } from '../docs/landings.js'

function setup(...pegs) {
  const env = { rings: pegs.map((peg) => ({ peg })) }
  const events = []
  const tick = trackLandings(env, (ring, i) => {
    assert.equal(ring, env.rings[i])
    events.push(i)
  })
  function advance(ticks, ...next) {
    next.forEach((peg, i) => {
      env.rings[i].peg = peg
    })
    for (let i = 0; i < ticks; i++) tick()
  }
  return { advance, events }
}

test('threading triggers once after 65–85 ms of stable physics contact', () => {
  const env = create(1, { count: 1 })
  const ring = env.rings[0]
  Object.assign(ring, { x: env.pegs[0].x, y: env.pegs[0].tip + 8, nx: 0, ny: 1, nz: 0, z: 0 })
  orient(ring)
  let contact
  const hits = []
  const tick = trackLandings(env, () => hits.push(env.tick))
  for (let n = 0; n < HZ * 2; n++) {
    step(env)
    if (ring.peg >= 0) contact ??= env.tick
    tick()
  }
  assert(env.won)
  assert.equal(hits.length, 1)
  const ms = ((hits[0] - contact) * 1000) / HZ
  assert(ms >= 65 && ms <= 85)
})

test('detects individual gains even when simultaneous losses cancel the net count', () => {
  const { advance, events } = setup(0, 1, -1, -1)
  advance(HZ)
  assert.deepEqual(events, [])
  advance(HZ, -1, -1, 0, 0)
  assert.deepEqual(events, [2, 3])
  advance(HZ, 1, 1, -1, -1)
  assert.deepEqual(events, [2, 3, 0, 1])
})

test('brief contacts and changes of peg never combine into one stable contact', () => {
  const { advance, events } = setup(-1)
  advance(9, 0)
  advance(8, 1)
  advance(1, -1)
  advance(10, 1)
  assert.deepEqual(events, [])
  advance(12, 1)
  assert.deepEqual(events, [0])
})

test('brief slips do not double count, but a genuine release rearms the ring', () => {
  const { advance, events } = setup(-1)
  advance(HZ, 0)
  for (let i = 0; i < 5; i++) {
    advance(9, -1)
    advance(24, 0)
  }
  assert.deepEqual(events, [0])
  advance(30, -1)
  advance(HZ, 0)
  assert.deepEqual(events, [0, 0])
})

test('absent, suspended and closed audio contexts stay silent', () => {
  for (const ctx of [null, undefined, { state: 'suspended' }, { state: 'closed' }])
    playLanding(ctx, 2)
})
