import test from 'node:test'
import assert from 'node:assert/strict'
import {
  create,
  random,
  press,
  step,
  orient,
  HZ,
  BASE,
  POSTS,
  TIP,
  R,
  T,
  H,
  W,
  DEPTH,
  flow,
} from '../docs/physics.js'
import { makeClock } from '../docs/clock.js'
import { controller, observe } from '../docs/policy.js'
import fixed from '../docs/fixed.js'
import variable from '../docs/variable.js'
import { episode } from '../rl/env.js'

function run(e, ticks) {
  for (let i = 0; i < ticks; i++) step(e)
}
function single(x, y, normal = [0, 1, 0]) {
  const e = create(1, { count: 1 })
  const [nx, ny, nz] = normal
  Object.assign(e.rings[0], { x, y, nx, ny, nz })
  orient(e.rings[0])
  return e
}
test('real time and deterministic trajectories at different frame rates', () => {
  function trial(fps) {
    const e = create(123)
    const clock = makeClock(() => {
      if (e.tick % 55 === 0) press(e, e.tick % 2)
      step(e)
    })
    for (let i = 0; i <= fps * 5; i++) clock((1000 * i) / fps)
    assert.equal(e.tick, 5 * HZ)
    clock(null)
    clock(50000)
    assert.equal(e.tick, 5 * HZ)
    return e
  }
  for (const fps of [30, 60, 90, 120, 144]) assert.deepEqual(trial(fps), trial(180))
})
test('rest, settling speed, buoyancy and tilt', () => {
  const e = single(80, 115)
  run(e, HZ)
  assert(e.rings[0].vy < -35 && e.rings[0].vy > -47)
  run(e, HZ * 5)
  assert(Math.abs(e.rings[0].y - T) < 0.08)
  const b = single(80, 115)
  b.gravity = 0
  run(b, HZ)
  assert.equal(b.rings[0].y, 115)
  b.gravity = 520
  b.tilt = 0.12
  run(b, HZ)
  assert(b.rings[0].x > 81)
})
test('pump refill, strength, mirror symmetry and decay', () => {
  const a = create(1),
    b = create(1)
  assert(press(a, 0))
  assert(!press(a, 0))
  assert(press(b, 1, 0.5))
  step(a)
  step(b)
  assert.equal(a.pumps[0].speed, 2 * b.pumps[1].speed)
  run(b, 35)
  run(a, 35)
  assert(press(b, 1))
  assert(press(a, 1))
  run(a, 36)
  const q = flow(a, 32, 25)
  assert(q.v > 0)
  run(a, HZ * 6)
  assert(Math.abs(flow(a, 32, 25).v) < 0.01)
  const mirror = create(7)
  press(mirror, 0)
  press(mirror, 1)
  step(mirror)
  const l = flow(mirror, 24, 34),
    r = flow(mirror, W - 24, 34)
  assert(Math.abs(l.u + r.u) < 1e-6 && Math.abs(l.v - r.v) < 1e-6)
})
test('threading is geometric and a win takes half a second', () => {
  const e = single(POSTS[0], TIP + 8)
  run(e, HZ / 2)
  assert.equal(e.count, 1)
  assert(!e.won)
  run(e, HZ)
  assert(e.won)
  const offset = single(POSTS[0] + R + 5, TIP - 9)
  step(offset)
  assert.equal(offset.count, 0)
  const front = single(POSTS[0], TIP - 9, [0, 0, 1])
  front.rings[0].z = 7
  step(front)
  assert.equal(front.count, 0)
})
test('a loaded peg keeps a stack separated', () => {
  const e = create()
  for (let i = 0; i < 6; i++) {
    const r = e.rings[i]
    Object.assign(r, { x: POSTS[i % 2], y: BASE + 7 + Math.floor(i / 2) * 6, nx: 0, ny: 1, nz: 0 })
    orient(r)
  }
  run(e, HZ)
  assert(e.won)
  assert.equal(e.count, 6)
  for (let i = 2; i < 6; i++) assert(e.rings[i].y - e.rings[i - 2].y > 2 * T - 0.1)
})
test('random pumping keeps the hoops in the tank with unit normals', () => {
  const rng = random(90)
  for (let seed = 0; seed < 8; seed++) {
    const e = create(seed)
    for (let t = 0; t < HZ * 20; t++) {
      if (t % 36 === 0) press(e, rng() > 0.5 ? 0 : 1, 0.6 + 0.4 * rng())
      step(e)
      for (const r of e.rings) {
        assert(Math.abs(Math.hypot(r.nx, r.ny, r.nz) - 1) < 1e-8)
        const extent = (n) => R * Math.sqrt(1 - n * n) + T
        assert(Math.min(r.x, W - r.x) > extent(r.nx) - 1.5)
        assert(Math.min(r.y, H - r.y) > extent(r.ny) - 1.5)
        assert(DEPTH / 2 - Math.abs(r.z) > extent(r.nz) - 1.5)
      }
    }
  }
})
test('both policies use only front-view data and output legal actions', () => {
  const frame = observe(create(5))
  assert.deepEqual(Object.keys(frame.rings[0]), ['x', 'y'])
  for (const w of [fixed, variable]) {
    const policy = controller(w, random(30))
    for (let i = 0; i < 40; i++)
      for (const p of policy(frame)) {
        assert(p === 0 || (w === fixed ? p === 1 : p >= 0.35 && p <= 1))
      }
    assert([11001, 11002, 11003, 11004].some((seed) => episode(seed, w, { limit: 45 }).won))
  }
})

import { adapter } from '../robot/adapter.js'
test('robot replay matches the policy after camera coordinate conversion', () => {
  const obs = observe(create(5))
  const frame = {
    width: 800,
    height: 670,
    posts: obs.posts.map((x) => 800 * x),
    tip: (1 - obs.tip) * 670,
    rings: obs.rings.map((r) => [r.x * 800, (1 - r.y) * 670]),
  }
  const a = adapter('variable', 102),
    policy = controller(variable, random(102), { singleStroke: true })
  for (let t = 0; t < 4000; t += 200) {
    const [left, right] = policy(obs)
    assert(!(left && right))
    assert.deepEqual(a({ ...frame, t }), { t, left, right })
    assert.equal(a({ ...frame, t: t + 50 }).reason, 'early or out of order')
  }
  assert.equal(a({ ...frame, t: 4000, rings: [] }).left, 0)
  assert.equal(a({ ...frame, t: 4000, complete: true }).reason, 'complete')
})

import { shuffle } from '../docs/layout.js'
import { planner, nextDecision, advance } from '../docs/planner.js'

test('shuffle moves each nozzle, changes the outline and keeps rings inside the glass', () => {
  const base = create()
  assert.equal(base.layout, null)
  assert.equal(base.jets, base.rightJets)
  const features = new Set()
  for (let i = 1; i <= 12; i++) {
    const seed = i * 7919
    const params = shuffle(seed)
    assert.deepEqual(shuffle(seed), params)
    const e = create(i, params)
    assert.notEqual(e.jets, e.rightJets)
    assert(e.jets > e.layout.points[0][0] + 7 && W - e.rightJets < e.layout.points[1][0] - 7)
    features.add(JSON.stringify(e.layout.points))
    for (let t = 0; t < 4 * HZ; t++) {
      if (t % 60 === 0) press(e, t % 120 === 0 ? 0 : 1)
      step(e)
      for (const r of e.rings)
        for (const { nx, ny, offset } of e.layout.walls) {
          const dist = r.x * nx + r.y * ny - offset
          const reach = T + R * Math.sqrt(Math.max(0, 1 - (nx * r.nx + ny * r.ny) ** 2))
          assert(dist > reach - 1.5)
        }
    }
  }
  assert.equal(features.size, 12)
})
test('planner waits on a complete stack and spaces every press across both pumps', () => {
  assert.equal(2 * (R + T), 21.6)
  assert.equal(2 * T, 4.4)
  for (const variable of [false, true]) {
    const pick = planner(variable, 123)
    const e = create(123, shuffle(876))
    const times = []
    while (e.tick < 8 * HZ && !e.won) {
      const a = pick(e)
      if (a) {
        assert(a.power <= 1 && a.power >= 0.35)
        if (!variable) assert.equal(a.power, 1)
        if (times.length) assert(e.tick - times.at(-1) >= 0.2 * HZ)
        times.push(e.tick)
      }
      advance(e, a, nextDecision(a))
    }
    assert(times.length > 0)
    const complete = single(POSTS[0], TIP - 6)
    step(complete)
    assert.equal(pick(complete), null)
    assert(nextDecision({ recovery: true }) >= 0.2 * HZ)
  }
})

import { shapes, chamber } from '../docs/layout.js'
test('all chamber families fit their rings and two jets, with variable inclination', () => {
  const counts = new Set()
  for (const shape of shapes) {
    for (let i = 1; i <= 128; i++) {
      const options = shuffle(i, shape)
      const e = create(i, options)
      counts.add(e.rings.length)
      assert(e.jets >= e.layout.points[0][0] + 7.99)
      assert(W - e.rightJets <= e.layout.points[1][0] - 7.99)
      assert(e.tip > e.base + 26)
      for (const r of e.rings) {
        for (const wall of e.layout.walls)
          assert(wall.nx * r.x + wall.ny * r.y - wall.offset >= R + T)
        for (const q of e.rings)
          if (q !== r) assert(Math.hypot(q.x - r.x, q.y - r.y) >= 2 * (R + T))
      }
    }
  }
  assert.deepEqual([...counts].sort(), [4, 5, 6, 7, 8])
  assert.throws(() =>
    chamber([
      [0, 0],
      [100, 0],
      [80, 40],
      [100, 90],
      [0, 90],
    ]),
  )
  const e = single(80, 100)
  e.pitch = 0.25
  run(e, 36)
  assert(e.rings[0].z > 0)
})
