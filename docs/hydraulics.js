// Planar recirculation model in mm. Sample the curl of a stream function
// in the nozzle frame. The outlet is a local exception to no-through-flow.
// Taking the discrete curl makes the divergence zero on interior grid points
// with the matching centered stencil. The 3D drag model samples between nodes.
const dx = 2,
  nx = 81,
  ny = 68,
  size = nx * ny
const cache = new Map()
const fields = new WeakMap()
const sigmoid = (t) => 0.5 + 0.5 * Math.tanh(t)
function build(env) {
  const grid = new Float32Array(size * 8)
  const psi = new Float64Array(size)
  const h = env.layout?.height ?? 134
  const walls = env.layout?.walls ?? []
  for (let side = 0; side < 2; side++) {
    const q = env.outlets[side]
    const sign = side ? -1 : 1
    for (let mode = 0; mode < 2; mode++) {
      const index = 4 * side + 2 * mode
      const angle = ((q.angle + (mode ? (q.side ? -14 : 13) : 0)) * Math.PI) / 180
      const u = Math.sin(angle),
        v = Math.cos(angle)
      const width = q.width
      for (let j = 0; j < ny; j++)
        for (let i = 0; i < nx; i++) {
          const x = i * dx,
            y = j * dx,
            a = sign * (x - q.x),
            b = y - q.y
          const s = a * u + b * v
          const d = a * v - b * u
          // A broad return passage closes the circulation through the tank.
          const spread = width + Math.max(0, s) * 0.105
          const source = sigmoid(d / spread)
          const ret = sigmoid((d - 66) / 32)
          let clearance = Math.min(x, 160 - x, y, h - y)
          for (const wall of walls)
            clearance = Math.min(clearance, wall.nx * x + wall.ny * y - wall.offset)
          const edge = 1 - Math.exp(-Math.max(0, clearance) / 10)
          const throat = Math.exp(-0.5 * ((s * s) / 190 + (d * d) / 340))
          const fade = edge + (1 - edge) * 0.87 * throat
          psi[i + nx * j] = sign * 2.95 * width * (source - ret) * fade * sigmoid((s + 22) / 12)
        }
      for (let j = 0; j < ny; j++)
        for (let i = 0; i < nx; i++) {
          const k = i + j * nx
          const left = i ? 1 : 0,
            right = i < nx - 1 ? 1 : 0,
            up = j < ny - 1 ? nx : 0,
            down = j ? nx : 0
          grid[k * 8 + index] = (psi[k - down] - psi[k + up]) / (((up + down) / nx) * dx)
          grid[k * 8 + index + 1] = (psi[k + right] - psi[k - left]) / ((right + left) * dx)
        }
    }
  }
  return grid
}
function gridFor(e) {
  let grid = fields.get(e)
  if (grid) return grid
  const key = JSON.stringify([e.layout?.points, e.outlets])
  grid = cache.get(key)
  if (!grid) {
    grid = build(e)
    if (cache.size >= 12) cache.delete(cache.keys().next().value)
    cache.set(key, grid)
  }
  fields.set(e, grid)
  return grid
}
function at(g, k, s, t) {
  const m = k + nx * 8
  return (g[k] * (1 - s) + g[k + 8] * s) * (1 - t) + (g[m] * (1 - s) + g[m + 8] * s) * t
}
export function velocity(e, x, y, out) {
  out.u = out.v = 0
  if (e.pumps[0].speed < 0.01 && e.pumps[1].speed < 0.01) return out
  const g = gridFor(e),
    i = (x / dx) | 0,
    j = (y / dx) | 0,
    s = x / dx - i,
    t = y / dx - j
  for (let side = 0; side < 2; side++) {
    const p = e.pumps[side]
    if (p.speed < 0.01) continue
    const k = 8 * (i + nx * j) + 4 * side
    const a = p.speed * (1 - p.mix),
      b = p.speed * p.mix
    out.u += a * at(g, k, s, t) + b * at(g, k + 2, s, t)
    out.v += a * at(g, k + 1, s, t) + b * at(g, k + 3, s, t)
  }
  return out
}
