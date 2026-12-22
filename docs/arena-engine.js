import { create, HZ, press, random, step } from './physics.js?v=7'
import { capacity, MAX_PEGS, shapes, shuffle } from './layout.js?v=7'
import { delayedPlayer } from './delayed.js?v=8'
import { decisionReward } from './reward.js'

const timing = { age: 60, motor: 60, gap: 400 }
const delay = Math.round(((timing.age + timing.motor) * HZ) / 1000)
const period = Math.round((timing.gap * HZ) / 1000)
const limit = 45 * HZ

// Keep the policy's capture, contact and reward times separate. Rendering
// may batch multiple physics ticks per frame without affecting decisions.
export function makeRound(model, spec) {
  const { seed, classic, family, pegs, variable = true } = spec
  const env = create(seed, spec.config ?? (classic ? {} : shuffle(seed, family, pegs)))
  const choose = delayedPlayer(model, variable)
  let prior, planned
  const round = {
    env,
    spec,
    done: false,
    reward: 0,
    delta: 0,
    decisions: 0,
    presses: 0,
    action: 'wait',
    power: 0,
    lastPress: -Infinity,
    step() {
      if (round.done) return
      const phase = env.tick % period
      if (phase === 0) {
        prior = env.count / env.rings.length
        planned = choose(env, timing)
      }
      if (phase === delay) {
        round.power = 0
        round.action = 'wait'
        if (
          planned &&
          env.tick - round.lastPress >= HZ / 5 &&
          press(env, planned.side, planned.power)
        ) {
          round.lastPress = env.tick
          round.presses++
          round.power = planned.power
          round.action = planned.side === 0 ? 'left' : 'right'
        }
      }
      step(env)
      round.done = env.won || env.tick >= limit
      if (round.done || env.tick % period === 0) {
        round.delta = decisionReward(prior, env.count / env.rings.length, planned, env.won)
        round.reward += round.delta
        round.decisions++
      }
    },
  }
  return round
}

const titles = {
  Pocket: 'Pocket Tide',
  Panorama: 'The Great Wide Blue',
  Capsule: 'Bubble Shuttle',
  Dome: 'Jellyfish Dome',
  Diamond: 'Sunken Gem',
  Flask: 'Message in a Bottle',
  Shield: 'Turtle Cove',
  Asymmetric: 'Crooked Bay',
  Console: 'Pixel Pier',
  Arcade: 'Coin Drop',
}

function traits({ layout, pegs, outlets }) {
  return [layout.name, pegs.length, 'jets' + outlets.filter((q) => q.side).length]
}

const bosses = ['The Kraken', 'The Codfather', 'Claw & Order', 'Squid Pro Quo']

// Rank geometry only. No hidden rollouts or changes to the policy. Prefer
// lateral flow and staggered tips, but keep a jet that can still lift rings.
export function makeBoss(seed) {
  const rng = random(Math.imul(seed, 2654435761))
  const integer = (n) => Math.floor(rng() * n)
  const title = bosses[integer(bosses.length)]
  let best,
    high = -Infinity
  for (let i = 0; i < 20; i++) {
    const family = shapes[integer(shapes.length)]
    const pegs = 2 + integer(MAX_PEGS - 1)
    const config = shuffle(integer(2 ** 32), family, pegs)
    const slots = capacity(config.pegs, config.scale)
    config.count = Math.min(8 + integer(4), slots - 1)
    const tilt = 12 + integer(9)
    config.tilt = ((rng() < 0.5 ? tilt : -tilt) * Math.PI) / 180
    const tips = config.pegs.map((p) => p.tip)
    const stagger = (Math.max(...tips) - Math.min(...tips)) / config.layout.height
    const lateral = config.outlets.filter((q) => q.side).length
    const lift = config.outlets.some((q) => q.angle < 55)
    const score =
      lateral +
      5 * stagger +
      config.count / slots +
      config.count / 4 +
      tilt / 12 +
      (family === 'Asymmetric' ? 0.5 : 0) -
      (lift ? 0 : 5)
    if (score <= high) continue
    try {
      // Ring spacing can be the limiting factor even when peg capacity is high.
      create(seed, config)
    } catch {
      continue
    }
    high = score
    best = { seed, variable: true, classic: false, config, family, pegs, type: 'Boss', title }
  }
  if (!best) throw Error('Could not fit a boss layout')
  return best
}

// The director learns which layouts to revisit. Only the completed rounds
// on this screen inform the estimates. The policy weights stay untouched.
export function makeDirector(seed) {
  const rng = random(seed)
  const integer = (n) => Math.floor(rng() * n)
  const difficulty = new Map()
  const estimate = (key) => difficulty.get(key) ?? 0.5
  let index = 0
  return function next(previous = null) {
    if (previous?.done && previous.env.layout && previous.env.outlets) {
      const env = previous.env
      const loss = env.won ? 0 : 1 - 0.5 * (env.count / env.rings.length)
      for (const key of traits(env)) {
        // Forget stale outcomes as the stream switches to newer checkpoints.
        difficulty.set(key, 0.8 * estimate(key) + 0.2 * loss)
      }
    }

    const i = index++
    const variable = i === 0 || rng() < 0.5
    if (i % 10 === 0) {
      return {
        seed: integer(2 ** 32),
        variable,
        classic: true,
        family: 'Classic',
        pegs: 2,
        title: 'Six Ring Lagoon',
        type: 'Classic',
      }
    }
    // Keep exploring uniformly between challenges. Ranking fresh shapes by
    // their recent results avoids simulating hidden games on the UI thread.
    const challenge = i % 3 === 0 && difficulty.size > 0
    const pool = shapes.filter((name) => name !== previous?.env.layout?.name)
    let best,
      high = -Infinity
    for (let j = 0; j < (challenge ? 12 : 1); j++) {
      const seed = integer(2 ** 32)
      const family = pool[integer(pool.length)]
      const pegs = 1 + integer(MAX_PEGS)
      const config = shuffle(seed, family, pegs)
      const score = traits(config).reduce((sum, key) => sum + estimate(key), 0)
      if (score > high) {
        high = score
        best = {
          seed,
          variable,
          classic: false,
          family,
          pegs,
          title: titles[family],
          type: challenge ? 'Challenge' : 'Shuffle',
        }
      }
    }
    return best
  }
}
