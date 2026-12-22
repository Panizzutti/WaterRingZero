import { create, random, press, step, HZ } from '../docs/physics.js'
import { shuffle } from '../docs/layout.js'
import { observe, controller, INTERVAL } from '../docs/policy.js'

export function episode(
  seed,
  weights,
  {
    varied = true,
    limit = 35,
    variable = false,
    prob = 0.43,
    shuffled = false,
    singleStroke = true,
  } = {},
) {
  const rand = random(seed * 7919),
    rng = random(seed * 12397)
  const span = (center, width) => center + (2 * rand() - 1) * width
  const params = varied
    ? {
        gain: span(1, 0.13),
        gravity: span(520, 65),
        bias: span(0, 0.09),
        drag: span(0.25, 0.035),
        tilt: span(0, 0.04),
        jets: span(27, 3),
        spacing: span(54, 5),
        tip: span(77, 4),
      }
    : {}
  const env = create(seed, shuffled ? { ...params, ...shuffle(seed * 7919, undefined, 2) } : params)
  const policy = weights
    ? controller(weights, rng, { singleStroke })
    : () => [0, 1].map(() => (rng() < prob ? (variable ? 0.35 + 0.65 * rng() : 1) : 0))
  const latency = varied ? Math.floor(rand() * 16) : 0
  let pushes = 0,
    ret = 0,
    act = [0, 0]
  while (env.tick < limit * HZ && !env.won) {
    if (env.tick % INTERVAL === 0) {
      act = policy(observe(env, varied ? rand : null))
      if (singleStroke && !weights && act[0] && act[1]) act[Number(rng() < 0.5)] = 0
    }
    if (env.tick % INTERVAL === latency) {
      for (let i = 0; i < 2; i++) if (press(env, i, act[i])) pushes++
    }
    step(env)
    ret += (env.count / env.rings.length - 1) / HZ
  }
  const time = env.tick / HZ
  const reward = ret + (env.won ? 10 + 0.5 * (limit - time) : 0) - 0.06 * pushes
  return { reward, won: env.won, time, pushes, count: env.count }
}
