import readout from '../docs/readout.js'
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

import { shuffle, bounds, outlet, capacity } from '../docs/layout.js'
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
    assert(e.jets < W - e.rightJets)
    features.add(JSON.stringify(e.layout.points))
    for (let t = 0; t < 4 * HZ; t++) {
      if (t % 60 === 0) press(e, t % 120 === 0 ? 0 : 1)
      step(e)
      for (const r of e.rings)
        for (const { nx, ny, offset } of e.layout.walls) {
          const dist = r.x * nx + r.y * ny - offset
          const reach = T + R * Math.sqrt(Math.max(0, 1 - (nx * r.nx + ny * r.ny) ** 2))
          assert(dist > reach * e.scale - 1.5)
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
      for (const [i, q] of e.outlets.entries()) {
        const b = bounds(e.layout, q.y)
        if (q.side) assert(q.y > 0 && q.x === b[i])
        else assert(q.y === 0 && q.x > b[0] && q.x < b[1])
      }
      for (let j = 1; j < e.pegs.length; j++) {
        assert(e.pegs[j - 1].base !== e.pegs[j].base)
        assert(e.pegs[j - 1].tip !== e.pegs[j].tip)
        assert(e.pegs[j].x - e.pegs[j - 1].x >= 26 * e.scale)
      }
      assert(capacity(e.pegs, e.scale) >= e.rings.length)
      for (const p of e.pegs) {
        const [left, right] = bounds(e.layout, p.base)
        assert(p.x >= left + 12 * e.scale && p.x <= right - 12 * e.scale)
      }
      for (const r of e.rings) {
        for (const wall of e.layout.walls)
          assert(wall.nx * r.x + wall.ny * r.y - wall.offset >= (R + T) * e.scale - 1e-8)
        for (const q of e.rings)
          if (q !== r) assert(Math.hypot(q.x - r.x, q.y - r.y) >= 2 * (R + T) * e.scale - 1e-8)
      }
    }
  }
  assert.deepEqual(
    [...counts].sort((a, b) => a - b),
    [3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
  )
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

test('opposite wall outlets generate inward flow, including on an asymmetric tank', () => {
  for (const layout of [null, shuffle(215, 'Asymmetric').layout]) {
    const outlets = [0, 1].map((i) => outlet(layout, i, true, 0.28, 90))
    for (const i of [0, 1]) {
      const e = create(42, { layout, outlets, count: 3 })
      press(e, i)
      run(e, 20)
      const q = outlets[i],
        sign = i ? -1 : 1
      const f = flow(e, q.x + 16 * sign, q.y)
      assert(f.u * sign > 160 && Math.abs(f.v) < Math.abs(f.u))
    }
  }
})
test('independent pin tips and shelves determine threading in the same frame', () => {
  const pegs = [
    { x: 39, base: 20, tip: 51 },
    { x: 102, base: 39, tip: 90 },
  ]
  const e = create(10, { pegs, count: 2, scale: 0.6 })
  for (const [i, r] of e.rings.entries()) {
    Object.assign(r, { x: pegs[i].x, y: 62, z: 0, nx: 0, ny: 1, nz: 0 })
    orient(r)
  }
  step(e)
  assert.deepEqual(
    e.rings.map((r) => r.peg),
    [-1, 1],
  )
})
test('randomized wide and skewed tanks fit all pegs and have enough stack height', () => {
  for (const family of shapes)
    for (let seed = 1; seed <= 2000; seed++) {
      const c = shuffle(seed, family)
      const e = create(seed, c)
      if (family === 'Console') assert(e.layout.height < 75)
      for (const p of c.pegs)
        for (const [y, r] of [
          [p.base, 12],
          [p.tip, 4],
        ]) {
          const [a, b] = bounds(c.layout, y)
          assert(p.x >= a + r * c.scale && p.x <= b - r * c.scale)
        }
      assert(capacity(c.pegs, c.scale) >= c.count)
    }
})

import { readFileSync } from 'node:fs'
import { tracked } from '../robot/tracked.js'
import { neuralPlayer } from '../docs/planner.js'
import { loadStrategy, view, inputs } from '../docs/strategy.js'
test('calibrated ring tracks alone reproduce the web neural player', () => {
  const model = loadStrategy(new Float32Array(readFileSync('docs/strategy.bin').buffer))
  for (let n = 1; n <= 5; n++)
    for (const variable of [false, true]) {
      const c = shuffle(10, 'Console', n)
      const pick = tracked({ ...c, points: c.layout.points }, variable ? 'variable' : 'fixed')
      const decide = neuralPlayer(variable, model, readout)
      const e = create(10, c)
      for (let t = 0; t < 6000 && !e.won; t += 400) {
        const f = {
          t,
          tilt: e.tilt,
          pitch: e.pitch,
          rings: e.rings.map((r) => [r.x, r.y]).reverse(),
        }
        const a = decide(e)
        assert.deepEqual(pick(f), {
          t,
          left: a?.side === 0 ? a.power : 0,
          right: a?.side === 1 ? a.power : 0,
        })
        assert.equal(pick({ ...f, t: t + 190 }).reason, 'early or out of order')
        assert.equal(pick({ ...f, t: t + 400, rings: [] }).reason, 'invalid tracks')
        assert.equal(inputs(view(e)).length, 144)
        advance(e, a, 72)
      }
      assert.equal(pick({ complete: true }).reason, 'complete')
      assert.equal(pick({ t: 6200 }).reason, 'complete')
    }
})

test('after three waits the neural agent can choose either pump', () => {
  for (const wanted of [0, 1]) {
    const model = [
      { weight: Array.from({ length: 5 }, () => Array(144).fill(0)), bias: [10, 0, 0, 0, 0] },
    ]
    model[0].bias[1 + wanted] = model[0].bias[2 - wanted] = 1
    // A negative bias on the other side comes from the projected tilt.
    model[0].weight[1 + wanted][2] = 1
    model[0].weight[2 - wanted][2] = -1
    const player = neuralPlayer(false, model)
    const env = create(1, { tilt: 0.4 })
    for (let i = 0; i < 3; i++) assert.equal(player(env), null)
    assert.equal(player(env).side, wanted)
  }
})

import { photoProjection } from '../docs/projection.js'
test('the first, middle and last pegs can all hold and score independent rings', () => {
  const counts = new Set()
  for (let k = 1; k <= 256; k++) counts.add(shuffle(k).pegs.length)
  assert.deepEqual([...counts].sort(), [1, 2, 3, 4, 5])
  for (let n = 1; n <= 5; n++) {
    const c = shuffle(40, 'Arcade', n)
    const e = create(1, { ...c, count: n, tilt: 0, pitch: 0 })
    for (const [i, p] of e.pegs.entries()) {
      const r = e.rings[i]
      Object.assign(r, { x: p.x, y: p.base + 6 * e.scale, z: 0, nx: 0, ny: 1, nz: 0 })
      orient(r)
    }
    run(e, HZ / 2)
    assert.equal(e.pumps.length, 2)
    assert.equal(e.count, n)
    assert(e.won)
    assert.deepEqual(
      e.rings.map((r) => r.peg),
      Array.from({ length: n }, (_, i) => i),
    )
  }
})
test('every tip is encoded and calibrated camera coordinates match the front view', () => {
  const c = shuffle(56, 'Console', 5)
  const e = create(12, c)
  const h = c.layout.height
  const xs = c.layout.points.map((p) => p[0]),
    left = Math.min(...xs),
    span = Math.max(...xs) - left
  const toImage = (x, y) => ({ x: (x - left) / span, y: 1 - y / h })
  const tips = c.pegs.map((p) => toImage(p.x, p.tip)).reverse()
  const rings = e.rings.map((r) => toImage(r.x, r.y))
  const f = view(photoProjection(rings, tips, span / h, c))
  for (const flip of [false, true]) {
    const want = inputs(view(e), flip)
    assert(inputs(f, flip).every((x, i) => Math.abs(x - want[i]) < 1e-8))
  }
  const before = inputs(f)
  tips[2].y += 0.03
  assert.notDeepEqual(inputs(view(photoProjection(rings, tips, span / h, c))), before)
  assert.throws(() => photoProjection(rings, tips.slice(0, 4), span / h, c), /5 pegs/)
})
