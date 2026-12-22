import { W, H, random } from './physics.js'

// All chambers use the same physical coordinate frame (mm). A convex polygon
// defines both the glass mask and the inward-facing contact planes.
export const shapes = [
  'Pocket',
  'Panorama',
  'Capsule',
  'Dome',
  'Diamond',
  'Flask',
  'Shield',
  'Asymmetric',
  'Console',
  'Arcade',
]
export function chamber(points, name = 'Custom', seed = 0) {
  const walls = []
  for (let i = 0; i < points.length; i++) {
    const [x, y] = points[i],
      [u, v] = points[(i + 1) % points.length]
    const len = Math.hypot(u - x, v - y)
    if (!len || !(x >= 0 && x <= W && y >= 0 && y <= H)) throw Error('Invalid glass vertex')
    const nx = (y - v) / len,
      ny = (u - x) / len,
      offset = nx * x + ny * y
    if (points.some(([a, b]) => nx * a + ny * b - offset < -1e-6))
      throw Error('Use convex counterclockwise glass')
    if (
      (offset === 0 && (nx === 1 || ny === 1)) ||
      (nx === -1 && x === W) ||
      (ny === -1 && y === H)
    )
      continue
    walls.push({ nx, ny, offset })
  }
  return { seed, name, points, walls, height: Math.max(...points.map((p) => p[1])) }
}

export function shuffle(seed, family, targets) {
  const rng = random(Math.imul(seed, 2654435761))
  const between = (a, b) => a + (b - a) * rng()
  const name = family ?? shapes[Math.floor(rng() * shapes.length)]
  if (!shapes.includes(name)) throw Error('Unknown tank shape')
  const span =
    name === 'Pocket' ? between(102, 122) : name === 'Capsule' ? between(127, 148) : between(145, W)
  const h =
    name === 'Console'
      ? between(61, 74)
      : name === 'Arcade'
        ? between(74, 89)
        : name === 'Panorama'
          ? between(98, 110)
          : between(120, H)
  const l = (W - span) / 2,
    r = W - l
  // Each pair gives a horizontal and vertical cut at a corner.
  const small = () => [between(4, 11), between(5, 14)]
  const cuts = {
    Console: [[between(5, 14), h * 0.24], [between(6, 15), h * 0.23], 3],
    Arcade: [[between(10, 22), h * 0.35], [between(12, 26), h * 0.37], 1],
    Pocket: [small(), small(), 4],
    Panorama: [[between(9, 18), h * 0.39], [between(10, 22), h * 0.43], 4],
    Capsule: [[span * 0.15, h * 0.47], [span * 0.33, h * 0.49], 5],
    Dome: [small(), [span * 0.39, between(45, 76)], 6],
    Diamond: [[span * 0.17, h * 0.45], [span * 0.29, h * 0.52], 1],
    Flask: [small(), [span * 0.29, between(45, 70)], 1],
    Shield: [[span * 0.19, between(46, 71)], [between(8, 21), between(10, 24)], 1],
    Asymmetric: [[between(8, 18), between(15, 35)], [between(12, 21), between(20, 37)], 1],
  }
  const [[bx, by], [tx, ty], steps] = cuts[name]
  const skew = name === 'Asymmetric'
  const points = []
  function corner(cx, cy, dx, dy, start) {
    for (let i = 0; i <= steps; i++) {
      const a = ((start + i / steps) * Math.PI) / 2
      points.push([
        Math.max(0, Math.min(W, cx + dx * Math.cos(a))),
        Math.max(0, Math.min(H, cy + dy * Math.sin(a))),
      ])
    }
  }
  corner(r - bx, by, bx, by, -1)
  corner(r - tx, h - ty, tx, ty, 0)
  const topLeft = skew ? between(44, 63) : tx
  corner(l + topLeft, h - (skew ? 65 : ty), topLeft, skew ? 65 : ty, 1)
  const bottomLeft = skew ? between(20, 26) : bx
  corner(l + bottomLeft, skew ? 46 : by, bottomLeft, skew ? 46 : by, 2)
  points.unshift(points.pop())
  const layout = chamber(points, name, seed)
  const flat = h < 90
  const scale = flat ? between(0.55, 0.65) : between(0.72, 1)
  const spacing = between(Math.max(38, span * 0.28), span * 0.51)
  const offset = between(-0.075, 0.075) * span
  const pegs = [-1, 1].map((sign) => {
    const base = between(0.245, 0.36) * h
    const tip = Math.min(h - 22 * scale, base + between(0.26, 0.39) * h)
    const [l, r] = bounds(layout, base),
      [tl, tr] = bounds(layout, tip)
    const x = Math.min(
      r - 12 * scale,
      tr - 4 * scale,
      Math.max(l + 12 * scale, tl + 4 * scale, W / 2 + offset + (sign * spacing) / 2),
    )
    return { x, base, tip }
  })
  const kind = Math.floor(rng() * 4)
  const outlets = [0, 1].map((i) => {
    const side = !!(kind & (1 << i))
    return outlet(
      layout,
      i,
      side,
      side ? between(0.07, 0.265) : between(0.08, 0.27),
      side ? between(36, 85) : between(-5, 21),
      between(10, 15) * Math.sqrt(scale),
    )
  })
  const cfg = {
    layout,
    scale,
    pegs,
    outlets,
    jets: outlets[0].x,
    rightJets: W - outlets[1].x,
    count: Math.min(
      capacity(pegs, scale),
      3 + Math.floor((flat ? 10 : name === 'Pocket' ? 4 : 6) * rng()),
    ),
    gain: between(0.9, 1.16),
    bias: between(-0.1, 0.1),
    tilt: between(-0.24, 0.24),
    pitch: between(-0.11, 0.11),
  }
  const n = targets ?? [1, 2, 2, 3, 3, 4, 5][Math.floor(rng() * 7)]
  return n === 2 ? cfg : arrange(cfg, n, seed)
}

export const MAX_PEGS = 5
export function arrange(config, n, seed) {
  if (!Number.isInteger(n) || n < 1 || n > MAX_PEGS) throw Error('Choose one to five pegs')
  const rng = random(Math.imul(seed, 19349663))
  const layout = config.layout,
    h = layout?.height ?? H
  const between = (a, b) => a + (b - a) * rng()
  // Keep the shelves clear of sloping shoulders. Spread the targets across
  // a common usable interval, reserving room at each end for a rising ring.
  let lo = 0,
    hi = W
  for (const height of [0.25, 0.38, 0.66]) {
    const [l, r] = bounds(layout, height * h)
    lo = Math.max(lo, l)
    hi = Math.min(hi, r)
  }
  const scale = Math.max(0.5, Math.min(config.scale ?? 1, (hi - lo) / (48 + 31 * (n - 1))))
  const inset = Math.min(24 * scale, (hi - lo - 27 * scale * (n - 1)) / 2)
  const left = lo + inset,
    right = hi - inset
  const pitch = (right - left) / Math.max(1, n - 1)
  const jitter = Math.max(0, Math.min(pitch * 0.13, (pitch - 27 * scale) * 0.46))
  const pattern = Math.floor(rng() * 4)
  const pegs = Array.from({ length: n }, (_, i) => {
    const x =
      n === 1
        ? between(left + 0.2 * pitch, right - 0.2 * pitch)
        : left + i * pitch + between(-jitter, jitter)
    const level =
      pattern === 0
        ? i % 2
        : pattern === 1
          ? i / Math.max(1, n - 1)
          : pattern === 2
            ? 1 - i / Math.max(1, n - 1)
            : rng()
    const base = between(0.245, 0.275) * h + level * 0.12 * h
    const tip = Math.min(h - 22 * scale, base + between(0.245, 0.34) * h)
    const [l, r] = bounds(layout, base),
      [tl, tr] = bounds(layout, tip)
    return {
      x: Math.min(r - 12 * scale, tr - 4 * scale, Math.max(l + 12 * scale, tl + 4 * scale, x)),
      base,
      tip,
    }
  })
  return { ...config, pegs, scale, count: Math.min(config.count ?? 6, capacity(pegs, scale)) }
}

// A side outlet can sit on a sloped or curved edge. Intersect the actual
// profile at its height to determine its location, including asymmetry.
export function bounds(layout, y) {
  let l = 0,
    r = W
  for (const w of layout?.walls ?? []) {
    if (Math.abs(w.nx) < 1e-8) continue
    const x = (w.offset - y * w.ny) / w.nx
    if (w.nx > 0) l = Math.max(l, x)
    else r = Math.min(r, x)
  }
  return [l, r]
}
export function outlet(layout, i, side, position, angle, width = 12) {
  const h = layout?.height ?? H
  const y = side ? position * h : 0
  const [l, r] = bounds(layout, y)
  const x = side ? (i ? r : l) : i ? r - position * (r - l) : l + position * (r - l)
  return { x, y, side, position, angle, width }
}

// A resting first centre is one shelf lip and one tube radius above the base.
// Subsequent centres must be separated by one tube diameter.
export function capacity(pegs, k) {
  return pegs.reduce((n, p) => n + Math.floor((p.tip - p.base - 0.2 * k) / (4.4 * k)), 0)
}
