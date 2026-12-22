import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { game, evaluate, loadNet } from '../rl/long/games.js'
import { episode } from '../rl/long/roll.js'
import { tracked } from '../robot/tracked.js'
import { loadActor, delayedPlayer } from '../docs/delayed.js'
import { HZ } from '../docs/physics.js'

test('1,000 disjoint test starts balance every shape, peg count, jet mounting and power', () => {
  let classics = 0,
    variable = 0
  const cells = new Map()
  for (let i = 0; i < 1000; i++) {
    const g = game('test', i)
    variable += Number(g.variable)
    if (g.classic) {
      classics++
      continue
    }
    const { layout, pegs, outlets } = g.e
    assert.equal(pegs.length, g.targets)
    const key = [layout.name, pegs.length, outlets.filter((q) => q.side).length, g.variable].join()
    cells.set(key, (cells.get(key) || 0) + 1)
  }
  assert.equal(classics, 100)
  assert.equal(variable, 500)
  assert.equal(cells.size, 300)
  assert([...cells.values()].every((n) => n === 3))
  assert(game('train', 999999).seed < game('valid', 0).seed)
  assert(game('valid', 599).seed < game('test', 0).seed)
  assert.throws(() => game('train', 1000000))
})

test('camera latency advances physics and preserves the 200 ms global stroke gap', () => {
  const events = []
  const a = episode('test', 0, null, false, 'camera', (r) => events.push(r)).summary
  assert.deepEqual(a, episode('test', 0, null).summary)
  assert.equal(events.length, a.presses)
  assert(events.length > 3)
  let last = -Infinity
  for (const event of events) {
    const due = event.capture + Math.round(((event.age + event.travel) * HZ) / 1000)
    assert.equal(event.press, Math.max(due, last + HZ / 5))
    assert(event.press - last >= HZ / 5)
    last = event.press
  }
  const clean = episode('test', 0, null, false, 'ideal').summary
  const baseline = evaluate(loadNet('docs/strategy.bin'), 'test', 0)
  for (const key of ['won', 'seconds', 'presses', 'landed', 'area'])
    assert.equal(clean[key], baseline[key])
  assert.equal(clean.missing, 0)
  assert.equal(clean.delayMs, 0)
})

test('PPO uses observation age, enforces the action mask and terminates rollout data', () => {
  const weights = new Float32Array(106245)
  weights[145] = 1 // image age
  weights[153 * 256] = 1
  weights[(153 + 257) * 256 + 256] = 100
  weights[weights.length - 5] = 1
  weights[weights.length - 2] = 1000
  const model = loadActor(weights)
  const { e } = game('smoke', 0)
  const choose = delayedPlayer(model, false)
  const timing = { gap: 400, age: 30, motor: 70 }
  assert.equal(choose(e, { ...timing, age: 0 }), null)
  for (let i = 0; i < 3; i++) assert.deepEqual(choose(e, timing), { side: 0, power: 1 })
  assert.deepEqual(choose(e, timing), { side: 1, power: 1 })
  assert.equal(delayedPlayer(model, true)(e, timing).power, 0.7)
  const { data } = episode('smoke', 0, model, true)
  assert(data.length > 0 && data.every((row) => row.length === 309 && row.every(Number.isFinite)))
  assert.equal(data.at(-1)[308], 1)
  assert.equal(data.filter((r) => r[308]).length, 1)
})

test('tracked replay rejects stale frames and strokes that could land too close together', () => {
  const profile = JSON.parse(readFileSync('robot/console.json'))
  const frame = JSON.parse(readFileSync('robot/console.jsonl', 'utf8').split('\n')[0])
  const weights = new Float32Array(106245)
  weights[weights.length - 4] = 1
  const pick = tracked(profile, 'fixed', loadActor(weights))
  assert.equal(pick({ ...frame, now: -5 }).reason, 'invalid timing')
  assert.equal(pick({ ...frame, now: 201 }).reason, 'stale frame')
  assert.equal(pick({ ...frame, now: 170, motorMs: 135 }).reason, 'stale frame')
  assert.equal(pick({ ...frame, now: 165, motorMs: 120 }).left, 1)
  assert.equal(pick({ ...frame, t: 400, now: 420, motorMs: 30 }).reason, 'stroke too close')
  assert.equal(pick({ ...frame, t: 400, now: 440, motorMs: 50 }).left, 1)
  assert.equal(pick({ complete: true }).reason, 'complete')
})

test('the published PPO checkpoint reproduces the calibrated replay decisions', () => {
  const net = loadActor(new Float32Array(readFileSync('docs/ppo.bin').buffer))
  for (const variable of [false, true]) {
    const { e } = game('test', 27)
    const profile = { points: e.layout.points, pegs: e.pegs, scale: e.scale, outlets: e.outlets }
    const act = tracked(profile, variable ? 'variable' : 'fixed', net)
    const choose = delayedPlayer(net, variable)
    for (let i = 0; i < 8; i++) {
      const t = i * 400
      const age = 30 + i * 5,
        motor = 62
      const frame = {
        rings: e.rings.map((r) => [r.x, r.y]),
        t,
        tilt: e.tilt,
        pitch: e.pitch,
        now: t + age,
        motorMs: motor,
      }
      const a = choose(e, { age, motor, gap: 400 })
      const decision = act(frame)
      assert.deepEqual(decision, {
        t,
        left: a?.side === 0 ? a.power : 0,
        right: a?.side === 1 ? a.power : 0,
      })
    }
  }
})
