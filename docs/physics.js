import { velocity } from './hydraulics.js?v=7'
// Millimetres, seconds. +y is up, +z points towards the viewer.
export const W = 160,
  H = 134,
  R = 8.6,
  T = 2.2,
  PEG = 1.8,
  BASE = 41,
  TIP = 77
export const POSTS = [53, W - 53],
  JET = 27,
  HZ = 180,
  COUNT = 6
const DT = 1 / HZ,
  INV_I = 2 / (R * R),
  FOOT = 12,
  LIP = 2.4
const clamp = (x, a, b) => Math.max(a, Math.min(x, b))
export function random(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
}

// Stream function for a widening jet with entrainment and a broad return
// current. Its curl is divergence-free. Tabulate the modes once per process.
function stream(x, y, lean) {
  const width = 14 + 0.09 * y,
    core = JET + lean * y
  const edge = (d, scale) => 1 - Math.exp(-d / scale)
  const feed = 0.5 + 0.5 * Math.tanh((x - core) / width)
  const sink = 0.5 + 0.5 * Math.tanh((x - 89) / 34)
  return (
    32 *
    (feed - sink) *
    edge(x, 9) *
    edge(W - x, 12) *
    edge(H - y, 15) *
    (0.65 + 0.35 * edge(y, 17))
  )
}
const stride = W + 1
function table(lean) {
  const grid = new Float32Array(stride * (H + 1) * 2)
  for (let y = 0; y <= H; y++)
    for (let x = 0; x <= W; x++) {
      let i = 2 * (y * stride + x)
      grid[i] = (stream(x, y - 0.05, lean) - stream(x, y + 0.05, lean)) * 10
      grid[i + 1] = (stream(x + 0.05, y, lean) - stream(x - 0.05, y, lean)) * 10
    }
  return grid
}
const narrow = table(0.015),
  wide = table(0.29)
function sample(grid, i, s, t) {
  const j = i + 2 * stride
  return (grid[i] * (1 - s) + grid[i + 2] * s) * (1 - t) + (grid[j] * (1 - s) + grid[j + 2] * s) * t
}
function current(p, x, y, side, out) {
  if (p.speed < 0.01) return
  const xx = side === 1 ? x : W - x
  const i = xx | 0,
    j = y | 0,
    s = xx - i,
    t = y - j,
    k = 2 * (i + stride * j)
  const a = p.speed * (1 - p.mix),
    b = p.speed * p.mix
  out.u += side * (a * sample(narrow, k, s, t) + b * sample(wide, k, s, t))
  out.v += a * sample(narrow, k + 1, s, t) + b * sample(wide, k + 1, s, t)
}
export function flow(env, x, y, out = {}) {
  x = clamp(x, 0, W - 0.001)
  y = clamp(y, 0, H - 0.001)
  if (env.outlets) return velocity(env, x, y, out)
  out.u = out.v = 0
  current(env.pumps[0], clamp(x + JET - env.jets - y * env.slopes[0], 0, W - 0.001), y, 1, out)
  current(env.pumps[1], clamp(x - JET + env.rightJets - y * env.slopes[1], 0.001, W), y, -1, out)
  if (env.layout) {
    // Divert flow tangentially as a sloping wall is approached.
    for (const { nx, ny, offset } of env.layout.walls) {
      const d = nx * x + ny * y - offset
      if (d >= 9) continue
      const normal = (out.u * nx + out.v * ny) * (1 - Math.max(0, d) / 9)
      out.u -= nx * normal
      out.v -= ny * normal
    }
  }
  return out
}
function pump() {
  return { speed: 0, feed: 0, mix: 0, reload: 0 }
}
export function create(
  seed = 1,
  {
    gravity = 520,
    gain = 1,
    drag = 0.25,
    tilt = 0,
    pitch = 0,
    slopes = [0, 0],
    base = BASE,
    pegs = null,
    outlets = null,
    scale = 1,
    spacing = 54,
    tip = TIP,
    jets = JET,
    rightJets = jets,
    layout = null,
    bias = 0,
    count = COUNT,
  } = {},
) {
  const rng = random(seed)
  pegs ??= [(W - spacing) / 2, (W + spacing) / 2].map((x) => ({ x, base, tip }))
  if (
    pegs.length < 1 ||
    !pegs.every((p) => p.x > 0 && p.x < W && p.base > 0 && p.tip > p.base && p.tip < H) ||
    pegs.some((p, i) => i > 0 && p.x <= pegs[i - 1].x)
  )
    throw Error('Ordered upright pegs required')
  if (!(scale >= 0.5 && scale <= 1)) throw Error('Unsupported ring size')
  const body = {
    R: R * scale,
    T: T * scale,
    INV_I: INV_I / (scale * scale),
    PEG: PEG * scale,
    FOOT: FOOT * scale,
    LIP: LIP * scale,
    DEPTH: DEPTH * scale,
    cosine: cosine.map((x) => x * scale),
    sine: sine.map((x) => x * scale),
  }
  const rings = Array.from({ length: count }, (_, i) => ({
    body,
    x: ((i + 0.5) * W) / count + (rng() - 0.5) * 2,
    y: 13 + rng() * 18,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    nx: rng() - 0.5,
    ny: rng() - 0.5,
    nz: 1,
    wx: 0,
    wy: 0,
    wz: 0,
    peg: -1,
  }))
  for (const [i, r] of rings.entries()) {
    orient(r)
  }
  const env = {
    scale,
    pegs,
    outlets,
    body,
    split: (pegs[0].x + pegs.at(-1).x) / 2,
    base: pegs.reduce((sum, p) => sum + p.base, 0) / pegs.length,
    pitch,
    slopes,
    rings,
    posts: pegs.map((p) => p.x),
    tip: pegs.reduce((sum, p) => sum + p.tip, 0) / pegs.length,
    jets,
    rightJets,
    layout,
    bias,
    pumps: [pump(), pump()],
    gravity,
    gain,
    drag,
    tilt,
    tick: 0,
    count: 0,
    rest: 0,
    won: false,
  }
  if (
    layout ||
    pegs.length !== 2 ||
    count > 6 ||
    pegs.some((p) => p.base !== BASE || p.tip !== TIP)
  )
    seedRings(env, rng)
  return env
}
export function press(env, side, power = 1) {
  const p = env.pumps[side]
  if (p.reload || !(power > 0) || env.won) return false
  p.feed += Math.min(power, 1) * env.gain * (side === 0 ? 1 - env.bias : 1 + env.bias) * 710
  p.reload = 36
  return true
}
function updatePump(p) {
  const fresh = p.feed * 0.087
  p.feed -= fresh
  p.speed = p.speed * 0.984 + fresh
  p.mix = clamp(1 - p.speed / 510, 0, 1)
}
export const DEPTH = 25
const N = 20,
  cosine = [],
  sine = []
for (let i = 0; i < N; i++) {
  cosine.push(R * Math.cos((i * 2 * Math.PI) / N))
  sine.push(R * Math.sin((i * 2 * Math.PI) / N))
}
// Orientation is the unit normal. Spin about this axis has no effect on a
// frictionless torus. Construct two perpendicular in-plane unit vectors.
export function orient(r) {
  const inv = 1 / Math.sqrt(r.nx * r.nx + r.ny * r.ny + r.nz * r.nz)
  r.nx *= inv
  r.ny *= inv
  r.nz *= inv
  let x = 0,
    y = 0,
    z = 0
  if (Math.abs(r.nz) < 0.8) {
    x = r.ny
    y = -r.nx
  } else {
    x = r.nz
    z = -r.nx
  }
  const d = 1 / Math.sqrt(x * x + y * y + z * z)
  r.ax = x * d
  r.ay = y * d
  r.az = z * d
  r.bx = r.ny * r.az - r.nz * r.ay
  r.by = r.nz * r.ax - r.nx * r.az
  r.bz = r.nx * r.ay - r.ny * r.ax
}

function shift(r, x, y, z) {
  const { nx, ny, nz } = r
  r.nx += y * nz - z * ny
  r.ny += z * nx - x * nz
  r.nz += x * ny - y * nx
}
// Largest unresolved penetration in the current constraint sweep (millimetres).
let sweepError = 0

// For a point on the centreline the moment arm normal to the contact
// force determines the effective mass. Split position and velocity solves.
function contact(a, b, x, y, z, nx, ny, nz, depth, u = 0, v = 0, w = 0) {
  sweepError = Math.max(sweepError, depth)
  const { INV_I } = a.body
  const ax = y * nz - z * ny,
    ay = z * nx - x * nz,
    az = x * ny - y * nx
  const bx = v * nz - w * ny,
    by = w * nx - u * nz,
    bz = u * ny - v * nx
  const m = 1 / ((b ? 2 : 1) + INV_I * (ax * ax + ay * ay + az * az + bx * bx + by * by + bz * bz))
  const corr = m * depth * 0.7
  a.x += nx * corr
  a.y += ny * corr
  a.z += nz * corr
  shift(a, ax * corr * INV_I, ay * corr * INV_I, az * corr * INV_I)
  if (b) {
    b.x -= nx * corr
    b.y -= ny * corr
    b.z -= nz * corr
    shift(b, -bx * corr * INV_I, -by * corr * INV_I, -bz * corr * INV_I)
  }
  const rel =
    nx * a.vx +
    ny * a.vy +
    nz * a.vz +
    ax * a.wx +
    ay * a.wy +
    az * a.wz -
    (b ? nx * b.vx + ny * b.vy + nz * b.vz + bx * b.wx + by * b.wy + bz * b.wz : 0)
  if (rel >= 0) return
  const imp = -m * rel * (rel < -30 ? 1.12 : 1)
  a.vx += nx * imp
  a.vy += ny * imp
  a.vz += nz * imp
  a.wx += ax * imp * INV_I
  a.wy += ay * imp * INV_I
  a.wz += az * imp * INV_I
  if (b) {
    b.vx -= nx * imp
    b.vy -= ny * imp
    b.vz -= nz * imp
    b.wx -= bx * imp * INV_I
    b.wy -= by * imp * INV_I
    b.wz -= bz * imp * INV_I
  }
}
function wall(a, nx, ny, nz, d) {
  const { R, T } = a.body
  // Analytic extreme of the circle in the wall normal direction.
  const k = nx * a.nx + ny * a.ny + nz * a.nz
  const h = Math.sqrt(Math.max(0, 1 - k * k))
  const depth = R * h + T - d
  if (depth <= 0) return
  const scale = h > 1e-6 ? R / h : 0
  contact(
    a,
    null,
    (k * a.nx - nx) * scale,
    (k * a.ny - ny) * scale,
    (k * a.nz - nz) * scale,
    nx,
    ny,
    nz,
    depth,
  )
}
function obstacle(a, env) {
  const { R, T, DEPTH } = a.body
  if (a.x < 12) wall(a, 1, 0, 0, a.x)
  if (a.x > W - 12) wall(a, -1, 0, 0, W - a.x)
  if (a.y < 12) wall(a, 0, 1, 0, a.y)
  if (a.y > H - 12) wall(a, 0, -1, 0, H - a.y)
  if (env.layout) {
    for (const { nx, ny, offset } of env.layout.walls) {
      const d = nx * a.x + ny * a.y - offset
      if (d < R + T) wall(a, nx, ny, 0, d)
    }
  }
  if (a.z < 0) wall(a, 0, 0, 1, DEPTH / 2 + a.z)
  else wall(a, 0, 0, -1, DEPTH / 2 - a.z)
  for (let i = 0; i < env.pegs.length; i++) {
    const p = env.pegs[i]
    if (a.y >= p.base - 14 && a.y <= p.tip + 13 && Math.abs(a.x - p.x) < 23 * env.scale)
      pegContact(a, p)
  }
}
function pegContact(a, p) {
  const { T, PEG, LIP, FOOT, cosine, sine } = a.body
  const q = a.x - p.x
  // Peg is a vertical capsule, foot is a solid circular disc with rounded rim.
  for (let i = 0; i < N; i++) {
    const c = cosine[i],
      s = sine[i],
      x = c * a.ax + s * a.bx,
      z = c * a.az + s * a.bz
    const px = x + q,
      pz = z + a.z,
      rs = px * px + pz * pz
    if (rs > 210) continue
    const y = c * a.ay + s * a.by,
      py = y + a.y
    if (rs < (PEG + T) ** 2) {
      const dy = py - clamp(py, p.base, p.tip),
        d = Math.sqrt(rs + dy * dy)
      if (d < PEG + T && d > 1e-9) contact(a, null, x, y, z, px / d, dy / d, pz / d, PEG + T - d)
    }
    const dy = py - p.base
    if (Math.abs(dy) < T + LIP) {
      const radial = Math.sqrt(rs),
        dr = Math.max(0, radial - FOOT + LIP)
      const d = Math.sqrt(dr * dr + dy * dy)
      if (d < T + LIP && d > 1e-9) {
        const f = dr / (d * (radial + 1e-9))
        contact(a, null, x, y, z, px * f, dy / d, pz * f, T + LIP - d)
      }
    }
  }
}
// A height test alone misses the contact between two tilted rings on a
// common peg. Measure the rims in 3D regardless of the previous score.
function pair(a, b) {
  const { R, T, cosine, sine } = a.body
  const X = a.x - b.x,
    Y = a.y - b.y,
    Z = a.z - b.z
  const d2 = X * X + Y * Y + Z * Z
  if (d2 > 4 * (R + T) ** 2) return
  // Leave half a sample spacing of margin when locating the nearest arc.
  const range = 2 * T + (R * Math.PI) / N
  let best = range * range,
    A,
    B,
    C
  for (let i = 0; i < N; i++) {
    const c = cosine[i],
      s = sine[i]
    const x = c * a.ax + s * a.bx,
      y = c * a.ay + s * a.by,
      z = c * a.az + s * a.bz
    const u = X + x,
      v = Y + y,
      w = Z + z
    const h = u * b.nx + v * b.ny + w * b.nz
    if (h * h >= best) continue
    const l = u * u + v * v + w * w - h * h
    if (l < (R - range) ** 2 || l > (R + range) ** 2) continue
    const r = Math.sqrt(l),
      dist = h * h + (r - R) ** 2
    if (dist >= best) continue
    best = dist
    A = x
    B = y
    C = z
  }
  if (A === undefined) return

  // Refine angle on A with a bounded Newton step. The nearest point on B
  // is the normalized projection into its plane, so the distance, slope and
  // curvature are all analytic. The contact impulse uses both moment arms.
  for (let pass = 0; pass < 2; pass++) {
    const u = X + A,
      v = Y + B,
      w = Z + C
    const h = u * b.nx + v * b.ny + w * b.nz
    const px = u - h * b.nx,
      py = v - h * b.ny,
      pz = w - h * b.nz
    const radius = Math.sqrt(px * px + py * py + pz * pz)
    if (radius < 1e-8) return
    const k = R / radius
    const D = px * k,
      E = py * k,
      F = pz * k
    const dx = u - D,
      dy = v - E,
      dz = w - F
    if (!pass) {
      const tx = a.ny * C - a.nz * B,
        ty = a.nz * A - a.nx * C,
        tz = a.nx * B - a.ny * A
      const slope = tx * dx + ty * dy + tz * dz
      const tangent = tx * b.nx + ty * b.ny + tz * b.nz
      const radial = (D * tx + E * ty + F * tz) / R
      const curvature =
        R * R - A * dx - B * dy - C * dz - k * (R * R - tangent * tangent - radial * radial)
      if (curvature > 1e-6 && Math.abs(slope) > 1e-7) {
        const dt = clamp(-slope / curvature, -Math.PI / N, Math.PI / N)
        const inv = 1 / Math.sqrt(1 + dt * dt)
        A = (A + dt * tx) * inv
        B = (B + dt * ty) * inv
        C = (C + dt * tz) * inv
        continue
      }
    }
    const len = Math.sqrt(dx * dx + dy * dy + dz * dz)
    if (len >= 2 * T || len < 1e-8) return
    contact(a, b, A, B, C, dx / len, dy / len, dz / len, 2 * T - len, D, E, F)
    return
  }
}
const local = {}
function integrate(r, env, gx, gy, gz, ux, uy, uz) {
  const { R, DEPTH, INV_I, cosine, sine } = r.body
  let fx = gx,
    fy = gy,
    fz = gz,
    tx = 0,
    ty = 0,
    tz = 0
  // Symmetric four-point quadrature for speed-dependent drag and torque.
  for (let i = 0; i < N; i += N / 4) {
    const c = cosine[i],
      s = sine[i],
      x = c * r.ax + s * r.bx,
      y = c * r.ay + s * r.by,
      z = c * r.az + s * r.bz
    flow(env, r.x + x, r.y + y, local)
    const profile = 1 - 0.52 * ((r.z + z) / (DEPTH / 2)) ** 2
    const u = profile * local.u - r.vx - r.wy * z + r.wz * y
    const v = profile * local.v - r.vy - r.wz * x + r.wx * z
    const w =
      0.19 * (local.v + local.u * 0.4) * (1 - ((r.z + z) / (DEPTH / 2)) ** 2) -
      r.vz -
      r.wx * y +
      r.wy * x
    const k = DT * (3 + env.drag * Math.sqrt(u * u + v * v + w * w)),
      f = (0.25 * k) / (1 + k)
    fx += f * u
    fy += f * v
    fz += f * w
    tx += f * (y * w - z * v)
    ty += f * (z * u - x * w)
    tz += f * (x * v - y * u)
  }
  r.vx += fx
  r.vy += fy
  r.vz += fz
  // Broadside alignment from the pressure difference during settling.
  const m =
    DT *
    155 *
    (r.nx * ux + r.ny * uy + r.nz * uz) *
    clamp(-(r.vx * ux + r.vy * uy + r.vz * uz) / 45, 0, 1)
  r.wx = 0.97 * (r.wx + tx * INV_I + m * (r.ny * uz - r.nz * uy))
  r.wy = 0.97 * (r.wy + ty * INV_I + m * (r.nz * ux - r.nx * uz))
  r.wz = 0.97 * (r.wz + tz * INV_I + m * (r.nx * uy - r.ny * ux))
  const spin = r.wx * r.nx + r.wy * r.ny + r.wz * r.nz
  r.wx -= spin * r.nx
  r.wy -= spin * r.ny
  r.wz -= spin * r.nz
  const speed =
    Math.sqrt(r.vx * r.vx + r.vy * r.vy + r.vz * r.vz) +
    R * Math.sqrt(r.wx * r.wx + r.wy * r.wy + r.wz * r.wz)
  if (speed > 305) {
    const k = 305 / speed
    r.vx *= k
    r.vy *= k
    r.vz *= k
    r.wx *= k
    r.wy *= k
    r.wz *= k
  }
  return speed
}
export function step(env) {
  if (env.won) return
  env.tick++
  for (const p of env.pumps) {
    if (p.reload) p.reload--
    updatePump(p)
  }
  const rings = env.rings,
    ux = -Math.sin(env.tilt) * Math.cos(env.pitch),
    uy = Math.cos(env.tilt) * Math.cos(env.pitch),
    uz = -Math.sin(env.pitch),
    gx = -ux * env.gravity * DT,
    gy = -uy * env.gravity * DT,
    gz = -uz * env.gravity * DT
  let speed = 0
  for (const r of rings) speed = Math.max(speed, integrate(r, env, gx, gy, gz, ux, uy, uz))
  const steps = Math.min(3, Math.max(1, Math.ceil(speed / (225 * env.scale))))
  for (let sub = 0; sub < steps; sub++) {
    const dt = DT / steps
    for (const r of rings) {
      r.x += r.vx * dt
      r.y += r.vy * dt
      r.z += r.vz * dt
      shift(r, dt * r.wx, dt * r.wy, dt * r.wz)
    }
    solve(env, rings)
  }
  env.rest = env.count === rings.length ? env.rest + 1 : 0
  env.won = env.rest >= HZ / 2
}
function solve(env, rings) {
  // Loose rings usually need only a single sweep. A heavy stack needs
  // several passes to propagate pressure from the shelf through each rim.
  for (let it = 0; it < 20; it++) {
    sweepError = 0
    for (let i = 0; i < rings.length; i++) {
      const a = rings[i]
      orient(a)
      obstacle(a, env)
      for (let j = 0; j < i; j++) {
        const b = rings[j]
        if (it % 2) pair(b, a)
        else pair(a, b)
      }
    }
    if (sweepError < 0.035 * env.scale) break
  }
  env.count = 0
  for (const r of rings) {
    orient(r)
    // The peg must intersect the interior of the ring disc in 3D.
    r.peg = -1
    const R = env.body.R
    for (let k = 0; k < env.pegs.length; k++) {
      const p = env.pegs[k],
        x = p.x - r.x
      if (Math.abs(x) >= R || Math.abs(r.ny) <= 1e-6) continue
      const y = (r.nz * r.z - r.nx * x) / r.ny
      if (x * x + y * y + r.z * r.z < R * R && r.y + y < p.tip && r.y + y > p.base) {
        r.peg = k
        break
      }
    }
    if (r.peg >= 0) env.count++
  }
}

// Pack loose rings low in the tank with room for their entire bounding
// spheres. Use the same tests for asymmetric or user-specified polygons.
function seedRings(env, rng) {
  const reach = env.body.R + env.body.T
  const fits = (x, y) =>
    (env.layout?.walls ?? []).every((w) => w.nx * x + w.ny * y - w.offset >= reach) &&
    env.pegs.every(
      (p) =>
        Math.abs(p.x - x) > reach + env.body.FOOT ||
        y < p.base - 14 * env.scale ||
        y > p.tip + 14 * env.scale,
    ) &&
    placed.every((p) => (p.x - x) ** 2 + (p.y - y) ** 2 >= (2 * reach) ** 2)
  const placed = []
  for (const r of env.rings) {
    let found = false
    for (let y = reach + 0.5; y < H - reach && !found; y += 3 * env.scale) {
      const start = reach + rng() * 4
      for (let x = start; x < W - reach; x += 3 * env.scale) {
        const px = placed.length % 2 ? W - x : x,
          py = y + rng() * 3
        if (py > H - reach || !fits(px, py)) continue
        Object.assign(r, { x: px, y: py })
        placed.push(r)
        found = true
        break
      }
    }
    if (!found) throw Error('Chamber too small for this many rings')
  }
}

// Predictions only mutate the two pumps, the rigid bodies and scalar counters.
// Geometry and inertia are immutable for the duration of a round.
export function fork(env) {
  return {
    ...env,
    rings: env.rings.map((r) => ({ ...r })),
    pumps: env.pumps.map((p) => ({ ...p })),
  }
}
