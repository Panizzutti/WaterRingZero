import { W, H, random } from './physics.js'

// A convex cross-section shared by the glass mask and contact solver.
// Vertices run counterclockwise in physical coordinates, starting at the floor.
export function shuffle(seed) {
  const rng = random(seed)
  const between = (a, b) => a + (b - a) * rng()
  const jets = between(20, 36),
    rightJets = between(20, 36)
  const bottom = Math.min(jets - 8, rightJets - 8, between(8, 21))
  const rise = between(16, 45)
  const type = Math.floor(3 * rng())
  const width = type === 2 ? between(12, 28) : between(23, 47)
  const height = type === 2 ? between(52, 76) : between(21, 46)
  const points = [
    [bottom, 0],
    [W - bottom, 0],
    [W, rise],
    [W, H - height],
  ]
  if (type === 1) {
    // Facets following a quarter-ellipse on each shoulder.
    for (let i = 1; i < 5; i++) {
      const angle = (Math.PI * i) / 10
      points.push([W - width + width * Math.cos(angle), H - height + height * Math.sin(angle)])
    }
  }
  points.push([W - width, H], [width, H])
  for (const [x, y] of points.slice(2, -2).reverse()) points.push([W - x, y])
  const walls = []
  for (let i = 0; i < points.length; i++) {
    const [x, y] = points[i],
      [u, v] = points[(i + 1) % points.length]
    if (x === u || y === v) continue
    const length = Math.hypot(u - x, v - y)
    const nx = (y - v) / length,
      ny = (u - x) / length
    walls.push({ nx, ny, offset: nx * x + ny * y })
  }
  return {
    jets,
    rightJets,
    spacing: between(50, 62),
    tip: between(72, 81),
    layout: { seed, points, walls, top: width, rise },
  }
}
