import { controller } from '../docs/policy.js'
import { random } from '../docs/physics.js'
import fixed from '../docs/fixed.js'
import variable from '../docs/variable.js'

// Dry run only. The caller supplies tracks in a rectified camera image.
// t is capture time in ms. A new session starts with a new adapter.
export function adapter(mode = 'fixed', seed = 1) {
  if (mode !== 'fixed' && mode !== 'variable') throw Error('Use fixed or variable')
  const policy = controller(mode === 'fixed' ? fixed : variable, random(seed), {
    singleStroke: true,
  })
  let last = -Infinity,
    expected
  return (frame) => {
    const stop = (reason) => ({ left: 0, right: 0, reason })
    if (!frame || !Number.isFinite(frame.t) || frame.t < 0) return stop('invalid timestamp')
    if (frame.t - last < 200) return stop('early or out of order')
    const { t, width, height, posts, tip, rings, complete } = frame
    if (complete === true) return stop('complete')
    const ok = (x, bound) => Number.isFinite(x) && x >= 0 && x <= bound
    if (
      !Number.isFinite(width) ||
      !Number.isFinite(height) ||
      width <= 0 ||
      height <= 0 ||
      !Array.isArray(posts) ||
      posts.length !== 2 ||
      !posts.every((x) => ok(x, width)) ||
      posts[0] >= posts[1] ||
      !ok(tip, height)
    )
      return stop('invalid geometry')
    if (
      !Array.isArray(rings) ||
      rings.length < 1 ||
      (expected !== undefined && rings.length !== expected) ||
      !rings.every((p) => Array.isArray(p) && ok(p[0], width) && ok(p[1], height))
    )
      return stop('missing or inconsistent ring tracks')
    expected ??= rings.length
    last = t
    const [left, right] = policy({
      posts: posts.map((x) => x / width),
      tip: 1 - tip / height,
      rings: rings.map(([x, y]) => ({ x: x / width, y: 1 - y / height })),
    })
    return { t, left, right }
  }
}
