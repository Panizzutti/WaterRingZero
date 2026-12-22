import { H, W } from './physics.js?v=7'
import { MAX_PEGS } from './layout.js?v=7'

// Shared boundary between calibrated observations and the neural player.
// No access to simulator state, scoring flags or ring identities.
export function projection({ layout, pegs, outlets, scale, tilt = 0, pitch = 0, rings }) {
  if (!pegs.length || pegs.length > MAX_PEGS || pegs.some((p, i) => i > 0 && p.x <= pegs[i - 1].x))
    throw Error('Mark one to five distinct peg tips.')
  const mean = (key) => pegs.reduce((sum, p) => sum + p[key], 0) / pegs.length
  return {
    layout,
    pegs,
    outlets,
    scale,
    posts: pegs.map((p) => p.x),
    jets: outlets?.[0].x ?? 27,
    rightJets: outlets ? W - outlets[1].x : 27,
    tip: mean('tip'),
    base: mean('base'),
    tilt,
    pitch,
    rings,
  }
}

// The crop covers the visible glass, not the entire reference field.
export function photoProjection(rings, posts, aspect, profile) {
  const n = posts.length
  const known = profile?.pegs?.length ?? 2
  if (profile && known !== n)
    throw Error('This toy has ' + known + ' pegs. Check the cyan markers.')
  if (profile && rings.length !== profile.count)
    throw Error('This toy has ' + profile.count + ' rings. Check the yellow markers.')
  if (!n || !rings.length || rings.length > 12) throw Error('Mark 1–5 tips and 1–12 rings.')
  const layout = profile?.layout
  const left = layout ? Math.min(...layout.points.map((p) => p[0])) : 0
  const right = layout ? Math.max(...layout.points.map((p) => p[0])) : W
  const h = layout?.height ?? (profile ? H : Math.min(H, Math.max(58, W / aspect)))
  const map = (p) => ({ x: left + p.x * (right - left), y: (1 - p.y) * h })
  const pegs = posts
    .map(map)
    .sort((a, b) => a.x - b.x)
    .map(({ x, y }, i) => {
      const base = profile?.pegs?.[i].base ?? Math.min(y * 0.56, 0.31 * h)
      if (y <= base || y < 3) throw Error('Check the cyan peg tips and crop.')
      return { x, base, tip: y }
    })
  return projection({
    ...profile,
    layout: layout ?? { height: h, walls: [] },
    pegs,
    rings: rings.map(map),
    scale: profile?.scale ?? Math.min(1, Math.sqrt(h / H), 3.7 / n),
  })
}
