import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { makeRound } from '../docs/arena-engine.js'
import { delayedPlayer, hybridPlayer, loadActor } from '../docs/delayed.js'
import { create, fork, HZ, orient, press, step } from '../docs/physics.js?v=12'
import { shuffle } from '../docs/layout.js'
import { makeRecovery } from '../docs/recovery.js'

const right = { side: 1, power: 1 }
const gap = 72
const delay = 22

function advance(env, n) {
  for (let i = 0; i < n; i++) step(env)
}

// Pocket Tide, seed 27129. The yellow hoop lies flat against the front glass
// beside peg three. Replay the resting pose independently of the policy file.
function pocket() {
  const env = create(27129, shuffle(27129, 'Pocket', 4))
  const poses = [
    [71.652, 47.697, -1.354, -1, 0, 1],
    [82.228, 47.366, 8.182, 0, -1, -1],
    [46.76, 54.721, -0.189, 1, 0, 0],
  ]
  poses.forEach(([x, y, z, ny, nz, peg], i) => {
    const ring = env.rings[i]
    Object.assign(ring, { x, y, z, nx: 0, ny, nz, peg })
    orient(ring)
  })
  env.count = 2
  return env
}

function observe(env, choose, original = right) {
  for (let i = 0; i < 6; i++) {
    assert.equal(choose(env, original), original)
    advance(env, gap)
  }
}

function forecast(env, action) {
  const trial = fork(env)
  advance(trial, delay)
  if (action) assert(press(trial, action.side, action.power))
  advance(trial, gap)
  return trial
}

test('Pocket Tide escapes a weak jet after 2.4 s and keeps both threaded rings', () => {
  for (const variable of [true, false]) {
    const env = pocket()
    const recover = makeRecovery()
    const choose = (e, action) => recover(e, action, { variable })
    observe(env, choose)
    assert.equal(env.tick, HZ * 2.4)
    const snapshot = structuredClone(env)
    const action = choose(env, right)
    assert.deepEqual(action, { side: 0, power: variable ? 0.7 : 1, recovery: true })
    assert.deepEqual(env, snapshot)
    const x = env.rings[1].x
    assert(Math.abs(forecast(env, right).rings[1].x - x) < 0.5)
    const released = forecast(env, action)
    assert(released.rings[1].x - x > 20)
    assert.equal(released.rings[0].peg, 1)
    assert.equal(released.rings[2].peg, 0)
    // Even if the caller ignores the suggested stroke, avoid another burst.
    advance(env, gap)
    assert.equal(choose(env, right), right)
  }
})

test('keeps useful policy strokes, respects reload and skips ineffective alternatives', () => {
  const left = { side: 0, power: 1 }
  for (const scenario of ['effective', 'reload', 'weak']) {
    const env = pocket()
    const choose = makeRecovery()
    const original = scenario === 'effective' ? left : null
    observe(env, choose, original)
    if (scenario === 'reload') env.pumps[1].reload = delay + 1
    if (scenario === 'weak') env.gain = 0.0001
    assert.equal(choose(env, original), original)
  }
})

test('each loose ring is tracked separately and landings restart the stall timer', () => {
  const env = create(311, { ...shuffle(311, 'Pocket', 4), count: 4 })
  advance(env, 1200)
  assert.equal(env.count, 0)
  const choose = makeRecovery()
  observe(env, choose, null)
  // Another ring is moving freely across the top of the tank.
  Object.assign(env.rings[0], { x: 80, y: 108, z: 0, vx: 30, vy: -25 })
  const action = choose(env, null)
  assert(action?.recovery)
  const next = forecast(env, action)
  assert(
    next.rings.some(
      (r, i) => i > 0 && Math.hypot(r.x - env.rings[i].x, r.y - env.rings[i].y) >= env.body.R,
    ),
  )
  const second = makeRecovery()
  observe(env, second, null)
  env.count++
  env.rings[0].peg = 0
  assert.equal(second(env, null), null)
})

test('a predicted final landing can veto an unnecessary neural press', () => {
  const weights = new Float32Array(106245)
  weights[weights.length - 4] = 1
  const actor = loadActor(weights)
  const env = create(123, { count: 1 })
  const peg = env.pegs[0]
  Object.assign(env.rings[0], {
    x: peg.x,
    y: peg.tip + 8,
    vy: -25,
    z: 0,
    nx: 0,
    ny: 1,
    nz: 0,
  })
  orient(env.rings[0])
  const timing = { age: 60, motor: 60, gap: 400 }
  assert(delayedPlayer(actor, false)(env, timing))
  assert.equal(hybridPlayer(actor, false)(env, timing), null)
  assert.equal(forecast(env, null).count, 1)
})

test('the arena executes delayed rescue strokes, while raw PPO retains its original choice', () => {
  const actor = loadActor(new Float32Array(readFileSync('docs/ppo.bin').buffer))
  const spec = { seed: 27129, family: 'Pocket', pegs: 4 }
  const raw = makeRound(actor, spec, { hybrid: false })
  const hybrid = makeRound(actor, spec)
  while (!hybrid.recovery && hybrid.env.tick < 15 * HZ) {
    raw.step()
    hybrid.step()
  }
  assert.equal(hybrid.recoveries, 1)
  assert.equal(hybrid.action, 'left')
  assert.equal(hybrid.lastPress % gap, delay)
  for (let i = 0; i < gap; i++) {
    raw.step()
    hybrid.step()
  }
  assert.equal(raw.recoveries, 0)
  assert.equal(hybrid.env.count, 2)
  assert(hybrid.env.rings[1].x - raw.env.rings[1].x > 15)
})

test('spreading forecasts over the motor delay preserves synchronous worker decisions', () => {
  const model = loadActor(new Float32Array(readFileSync('docs/ppo.bin').buffer))
  const round = makeRound(model, { seed: 27129, family: 'Pocket', pegs: 4 })
  const worker = hybridPlayer(model, true)
  const env = fork(round.env)
  let recoveries = 0
  while (!round.done && env.tick < 20 * HZ) {
    const action = worker(env, { age: 60, motor: 60, gap: 400 })
    advance(env, delay)
    if (action) press(env, action.side, action.power)
    if (action?.recovery) recoveries++
    advance(env, gap - delay)
    while (!round.done && round.env.tick < env.tick) round.step()
    assert.deepEqual(round.env.rings, env.rings)
    assert.equal(round.recoveries, recoveries)
  }
  assert(recoveries > 0)
})

test('movement, an observation gap or starting over disarms the previous stall', () => {
  for (const change of ['motion', 'gap', 'reset']) {
    const env = pocket()
    const choose = makeRecovery()
    observe(env, choose)
    if (change === 'motion') env.rings[1].x += 4 * env.scale
    if (change === 'gap') env.tick += HZ
    if (change === 'reset') env.tick = 0
    assert.equal(choose(env, right), right)
  }
})

test('persistent Dome jams can require a second delayed pulse on the neglected pump', () => {
  const net = loadActor(new Float32Array(readFileSync('docs/ppo.bin').buffer))
  for (const [seed, index, side] of [
    [115, 2, 'left'],
    [135, 5, 'right'],
    [97, 6, 'left'],
  ]) {
    const config = { ...shuffle(seed, 'Dome', 4), count: 7 }
    const game = makeRound(net, { seed, config })
    const ring = game.env.rings[index]
    while (!game.recovery && game.env.tick < 25 * HZ) game.step()
    assert.equal(game.recovery, true)
    assert.equal(game.action, side)
    assert.equal(game.power, 1)
    const { x, y } = ring
    const start = game.lastPress
    for (let i = 0; i < gap; i++) game.step()
    if (seed === 115) {
      // The first impulse alone cannot clear the neighboring rings.
      assert(Math.hypot(ring.x - x, ring.y - y) < game.env.body.R)
      assert.equal(game.recovery, true)
      assert.equal(game.action, side)
      assert.equal(game.lastPress - start, gap)
    }
    for (let i = 0; i < 2 * gap; i++) game.step()
    assert(Math.hypot(ring.x - x, ring.y - y) > game.env.body.R)
  }
})
