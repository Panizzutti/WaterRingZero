import test from 'node:test'
import assert from 'node:assert/strict'
import { create, fork, H, HZ, press, step, W } from '../docs/physics.js'
import { shapes, shuffle } from '../docs/layout.js'
import { createSurface } from '../docs/surface.js'

function stroke(env, side, power, ticks = 18) {
  const surface = createSurface(env)
  press(env, side, power)
  for (let i = 1; i <= ticks; i++) {
    step(env)
    if (i % 6 === 0) surface.step(6 / HZ)
  }
  return surface
}

test('tilting the tank moves the same air pocket into its high corner', () => {
  const upright = createSurface(create())
  const tilt = 0.28
  const left = createSurface(create(1, { tilt }))
  const right = createSurface(create(1, { tilt: -tilt }))
  assert(left.inAir(1, H - 1) && !left.inAir(W - 1, H - 1))
  assert(right.inAir(W - 1, H - 1) && !right.inAir(1, H - 1))
  assert(Math.abs(left.x) < 1e-6 && left.y < upright.y)
  assert(Math.abs(right.y - H) < 1e-6 && right.x > 0)
  const wedge = ((W - right.x) * (H - left.y)) / 2
  assert(Math.abs(wedge - W * upright.depth) < 0.1)
  const horizontal = createSurface(create(1, { tilt: Math.PI / 2 }))
  assert(Math.abs(horizontal.depth * H - W * upright.depth) < 0.1)
})

test('opposite pumps produce mirrored swells with a larger response for a stronger press', () => {
  const left = stroke(create(), 0, 1)
  const right = stroke(create(), 1, 1)
  const soft = stroke(create(), 0, 0.35)
  assert(left.heights[0] < -1)
  assert(Math.abs(left.heights[0]) > 2 * Math.abs(soft.heights[0]))
  for (const [i, h] of left.heights.entries()) assert(Math.abs(h - right.heights.at(-i - 1)) < 1e-6)
  const settled = stroke(create(), 0, 1, 5 * HZ)
  assert(settled.heights.every((h) => Math.abs(h) < 0.01))
})

test('side jets and steep angles excite bounded waves without modifying physics', () => {
  let lateral = 0
  for (const [i, family] of shapes.entries()) {
    const config = shuffle(i + 1, family, (i % 5) + 1)
    const env = create(i, { ...config, tilt: ((i - 5) * Math.PI) / 10, pitch: Math.PI / 2 })
    const before = fork(env)
    const side = config.outlets.findIndex((q) => q.side)
    if (side >= 0) lateral++
    const surface = stroke(env, Math.max(0, side), 1)
    press(before, Math.max(0, side), 1)
    for (let j = 0; j < 18; j++) step(before)
    assert.deepEqual(env, before)
    assert(surface.heights.some((h) => Math.abs(h) > 0.1))
    assert(surface.heights.every((h) => Math.abs(h) <= Math.min(3.2, surface.depth * 0.55) + 1e-9))
  }
  assert(lateral > 0)
})
