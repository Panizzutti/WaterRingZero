import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { makeBoss, makeDirector, makeRound } from '../docs/arena-engine.js'
import { loadActor, delayedPlayer } from '../docs/delayed.js'
import { create, HZ } from '../docs/physics.js'
import { advance } from '../docs/planner.js'
import { capacity, shapes, shuffle } from '../docs/layout.js'

// Bias the policy toward soft strokes, then full ones when soft is masked.
const weights = new Float32Array(106245)
weights[weights.length - 2] = 2
weights[weights.length - 4] = 1
const model = loadActor(weights)

test('a 120 ms delay precedes contact, with 400 ms decisions and a final partial window', () => {
  for (const variable of [false, true]) {
    // Disable the jets to exercise the full deadline regardless of the policy.
    const round = makeRound(model, { seed: 42, config: { gain: 0 }, variable })
    const delay = Math.round(HZ * 0.12)
    while (round.env.tick < delay) round.step()
    assert.equal(round.action, 'wait')
    assert.equal(round.power, 0)
    assert.equal(round.presses, 0)
    round.step()
    assert.equal(round.action, 'left')
    assert.equal(round.power, variable ? 0.7 : 1)
    assert.equal(round.presses, 1)
    assert.equal(round.reward, 0)
    assert.equal(round.lastPress, delay)
    while (!round.done) {
      const last = round.lastPress
      round.step()
      if (round.lastPress !== last) assert.equal(round.lastPress - last, HZ * 0.4)
    }
    assert.equal(round.env.tick, 45 * HZ)
    assert.equal(round.env.won, false)
    assert.equal(round.decisions, 113)
    assert.equal(round.presses, 113)
    assert.equal(round.delta, -0.065)
    assert(Math.abs(round.reward + 113 * 0.065) < 1e-10)
    const reward = round.reward
    round.step()
    assert.equal(round.reward, reward)
    assert.equal(round.env.tick, 45 * HZ)
  }
})

test('a win during motor transit settles the planned stroke and bonus exactly once', () => {
  const round = makeRound(model, { seed: 1, config: { count: 1 } })
  const { env } = round
  const peg = env.pegs[0]
  Object.assign(env.rings[0], { x: peg.x, y: peg.base + 6, nx: 0, ny: 1, nz: 0 })
  env.count = 1
  env.rest = HZ / 2 - 1
  round.step()
  assert(env.won && round.done)
  assert.equal(round.presses, 0)
  assert.equal(round.decisions, 1)
  assert.equal(round.delta, 5 - 0.025)
  round.step()
  assert.equal(round.reward, 5 - 0.025)
  assert.equal(env.tick, 1)
})

test('one-tick playback agrees with batched PPO inference and raw rollout rewards', () => {
  const actor = loadActor(new Float32Array(readFileSync('docs/ppo.bin').buffer))
  const spec = makeDirector(0)()
  const round = makeRound(actor, spec)
  const env = create(spec.seed)
  const choose = delayedPlayer(actor, spec.variable)
  let total = 0
  while (!env.won && env.tick < 45 * HZ) {
    const prior = env.count / env.rings.length
    const due = Math.min(env.tick + 72, 45 * HZ)
    const action = choose(env, { age: 60, motor: 60, gap: 400 })
    advance(env, null, 22)
    if (!env.won) advance(env, action, due - env.tick)
    const score = env.count / env.rings.length
    total += 2 * (score - prior) + 0.04 * (score - 1) - (action ? 0.025 : 0) + (env.won ? 5 : 0)
    while (round.env.tick < env.tick && !round.done) round.step()
    assert.equal(round.env.tick, env.tick)
    assert.equal(round.reward, total)
    assert.deepEqual(round.env.rings, env.rings)
  }
  assert(round.done)
})

test('the director replays a varied sequence of playable configurations', () => {
  const next = makeDirector(18)
  const replay = makeDirector(18)
  const families = new Set(),
    counts = new Set(),
    types = new Set(),
    modes = new Set()
  let previous
  for (let i = 0; i < 180; i++) {
    const spec = next(previous)
    assert.deepEqual(spec, replay(previous))
    if (!i) assert.equal(spec.type, 'Classic')
    assert(spec.title && spec.title.length <= 25)
    const round = makeRound(model, spec)
    const { env } = round
    assert.equal(env.pegs.length, spec.pegs)
    if (!spec.classic) {
      assert.equal(env.layout.name, spec.family)
      assert.notEqual(env.layout.name, previous?.env.layout?.name)
      families.add(env.layout.name)
    }
    counts.add(spec.pegs)
    types.add(spec.type)
    modes.add(spec.variable)
    previous = { done: true, env }
  }
  assert.deepEqual(families, new Set(shapes))
  assert.deepEqual(counts, new Set([1, 2, 3, 4, 5]))
  assert.deepEqual(types, new Set(['Classic', 'Shuffle', 'Challenge']))
  assert.equal(modes.size, 2)
})

test('only challenges favor features associated with losses', () => {
  const losses = makeDirector(123)
  const wins = makeDirector(123)
  const target = create(1, shuffle(1, 'Pocket', 5))
  let matching = 0
  for (let i = 0; i < 180; i++) {
    // Insert the same geometry with opposite outcomes before candidate ranking.
    const previous = (won) => (i % 3 ? { done: true, env: { ...target, won } } : null)
    const a = losses(previous(false))
    const b = wins(previous(true))
    if (a.type !== 'Challenge') assert.deepEqual(a, b)
    else {
      matching += Number(a.pegs === 5) - Number(b.pegs === 5)
      matching += Number(a.family === 'Pocket') - Number(b.family === 'Pocket')
    }
  }
  assert(matching > 30)
})

test('boss layouts replay by request seed, with crowded, tilted tanks and room on the pegs', () => {
  const families = new Set(),
    counts = new Set(),
    titles = new Set()
  for (const seed of [0xffffffff, ...Array.from({ length: 64 }, (_, i) => i)]) {
    const spec = makeBoss(seed)
    assert.deepEqual(makeBoss(seed), spec)
    assert.equal(spec.type, 'Boss')
    assert.equal(spec.seed, seed)
    assert(spec.variable && spec.title.length <= 25)
    const { env } = makeRound(model, JSON.parse(JSON.stringify(spec)))
    assert.equal(env.pegs.length, spec.pegs)
    assert.equal(env.layout.name, spec.family)
    assert(env.rings.length >= 8 && env.rings.length <= 11)
    assert(env.rings.length < capacity(env.pegs, env.scale))
    assert(env.outlets.some((q) => q.side))
    assert(env.outlets.some((q) => q.angle < 55))
    const tilt = Math.round((Math.abs(env.tilt) * 180) / Math.PI)
    assert(tilt >= 12 && tilt <= 20)
    families.add(spec.family)
    counts.add(spec.pegs)
    titles.add(spec.title)
  }
  assert(families.size > 5)
  assert.deepEqual(counts, new Set([2, 3, 4, 5]))
  assert(titles.size >= 3)
})
