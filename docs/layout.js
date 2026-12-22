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

export function shuffle(seed, family) {
  const rng = random(Math.imul(seed, 2654435761))
  const between = (a, b) => a + (b - a) * rng()
  const name = family ?? shapes[Math.floor(rng() * shapes.length)]
  if (!shapes.includes(name)) throw Error('Unknown tank shape')
  const span =
    name === 'Pocket' ? between(102, 122) : name === 'Capsule' ? between(127, 148) : between(145, W)
  const h = name === 'Panorama' ? between(98, 110) : between(120, H)
  const l = (W - span) / 2,
    r = W - l
  // Each pair gives a horizontal and vertical cut at a corner.
  const small = () => [between(4, 11), between(5, 14)]
  const cuts = {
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
  const spacing = between(41, Math.min(69, span * 0.45))
  const base = between(35, 44)
  return {
    layout,
    spacing,
    base,
    tip: between(base + 30, Math.min(h - 27, base + 46)),
    jets: between(l + bottomLeft + 8, l + span * 0.34),
    rightJets: between(l + bx + 8, l + span * 0.34),
    slopes: [between(-0.06, 0.16), between(-0.16, 0.06)],
    count: 4 + Math.floor((name === 'Pocket' ? 3 : 5) * rng()),
    gain: between(0.91, 1.12),
    bias: between(-0.07, 0.07),
    tilt: between(-0.16, 0.16),
    pitch: between(-0.09, 0.09),
  }
}
