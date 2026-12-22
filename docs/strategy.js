import { encode, predictMove, loadValues } from './features.js?v=6'
import { observe } from './policy.js?v=6'
import { bounds } from './layout.js?v=6'
import { W, H } from './physics.js?v=6'

// The neural player sees two front projections and a measured toy profile.
// It has no ring ids, normal vectors, depth, contact flags or pump state.
export function view(e, previous, rng) {
  const f = observe(e, rng)
  const h = e.layout?.height ?? H
  f.geometry = e.pegs.map((p, i) => {
    const q = e.outlets?.[i] ?? { y: 0, angle: 0, width: 14 }
    return [
      p.base / H,
      p.tip / H,
      q.y / H,
      Math.sin((q.angle * Math.PI) / 180),
      Math.cos((q.angle * Math.PI) / 180),
      q.width / 15,
      ...[0.04, 0.25, 0.6, 0.87].map((y) => Math.abs(bounds(e.layout, h * y)[i] / W - i)),
    ]
  })
  f.height = h / H
  f.scale = e.scale
  f.last = previous ? { ...previous, last: null } : null
  return f
}
export function inputs(f, flip = false) {
  const x = encode(f, flip)
  const before = f.last ? encode(f.last, flip) : x
  const out = [...x, f.height, f.scale]
  for (const i of flip ? [1, 0] : [0, 1]) {
    const [base, tip, y, u, v, width] = f.geometry[i]
    let low = 0,
      stack = 0,
      above = 0,
      inJet = 0
    for (const r of f.rings) {
      const dx = (r.x - f.nozzles[i]) * W * (i ? -1 : 1),
        dy = (r.y - y) * H
      const d = (dx * v - dy * u) / (width * 15)
      inJet += Math.exp(-d * d - Math.max(0, dx * u + dy * v) / 55)
      if (Math.abs(r.x - f.posts[i]) < 0.055 * f.scale && r.y >= base && r.y < tip) stack++
      if (Math.abs(r.x - f.posts[i]) < 0.12 && r.y >= tip) above++
      if (r.x < 0.5 === (i === 0) && r.y < base) low++
    }
    out.push(...f.geometry[i], low / 4, stack / 4, above / 4, inJet / 4)
  }
  for (const start of [8, 29]) for (let i = start; i < start + 18; i++) out.push(x[i] - before[i])
  return out
}
export const loadStrategy = (weights) => loadValues(weights, 113, 256)
export const rank = (model, frame, variable) => predictMove(model, frame, variable, inputs)
