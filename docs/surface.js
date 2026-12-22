import { flow, H, W } from './physics.js?v=12'

// Work in the plane of the glass, with u along the waterline and v against
// gravity. A fixed air volume migrates to the high corner as the toy tilts.
function area(points) {
  let twice = 0,
    prev = points.at(-1)
  for (const p of points) {
    twice += prev[0] * p[1] - prev[1] * p[0]
    prev = p
  }
  return Math.abs(twice) / 2
}

function waterline(env) {
  const c = Math.cos(env.tilt),
    s = Math.sin(env.tilt)
  const glass = env.layout?.points ?? [
    [0, 0],
    [W, 0],
    [W, H],
    [0, H],
  ]
  const poly = glass.map(([x, y]) => [x * c + y * s, y * c - x * s])
  const top = Math.max(...poly.map((p) => p[1]))
  const target = area(poly) * Math.max(0.045, 3.9 / (env.layout?.height ?? H))
  let low = Math.min(...poly.map((p) => p[1])),
    high = top
  let left, right, level
  for (let i = 0; i < 21; i++) {
    level = (low + high) / 2
    const cap = []
    let a = poly.at(-1)
    left = Infinity
    right = -Infinity
    for (const b of poly) {
      const startAbove = a[1] > level,
        endAbove = b[1] > level
      if (startAbove !== endAbove) {
        const u = a[0] + ((level - a[1]) * (b[0] - a[0])) / (b[1] - a[1])
        cap.push([u, level])
        left = Math.min(left, u)
        right = Math.max(right, u)
      }
      if (endAbove) cap.push(b)
      a = b
    }
    if (area(cap) > target) low = level
    else high = level
  }
  return {
    c,
    s,
    x: left * c - level * s,
    y: left * s + level * c,
    span: right - left,
    depth: top - level,
  }
}

const segments = 64,
  probes = 12

function heightAt(heights, span, u) {
  const at = Math.max(0, Math.min(segments, (u * segments) / span))
  const i = Math.min(segments - 1, Math.floor(at))
  return heights[i] + (heights[i + 1] - heights[i]) * (at - i)
}

// Rendering only. Sample the same circulation field used by the rings.
// Cosine modes reflect at both walls and have zero mean displacement.
export function createSurface(env) {
  const { c, s, x, y, span, depth } = waterline(env)
  const heights = new Float64Array(segments + 1)
  const modes = Array.from({ length: 5 }, (_, i) => {
    const n = i + 1
    const k = (n * Math.PI) / span
    // Gravity-capillary dispersion for water, in mm and seconds. Use actual
    // gravity here since env.gravity includes the ring's buoyancy correction.
    const g = 9810 * Math.max(0.15, Math.cos(env.pitch))
    const frequency2 = (g * k + 72000 * k ** 3) * Math.tanh(k * (env.layout?.height ?? H))
    return {
      k,
      frequency2,
      damping: Math.min(1.8 + n, 0.9 * Math.sqrt(frequency2)),
      height: 0,
      speed: 0,
      inlet: Float64Array.from({ length: probes }, (_, j) =>
        Math.cos((n * Math.PI * (j + 0.5)) / probes),
      ),
      profile: Float64Array.from(heights, (_, j) => Math.cos((n * Math.PI * j) / segments)),
    }
  })
  const jets = env.pumps.map((_, side) => {
    const q = env.outlets?.[side] ?? { x: side ? W - env.rightJets : env.jets, y: 0, angle: 0 }
    const u = (q.x - x) * c + (q.y - y) * s
    const below = (q.x - x) * s - (q.y - y) * c
    const angle = env.tilt + ((side ? -1 : 1) * q.angle * Math.PI) / 180
    const hit = u + (below * Math.sin(angle)) / Math.max(0.45, Math.cos(angle))
    return { position: Math.max(span * 0.08, Math.min(span * 0.92, hit)), energy: 0 }
  })
  const velocity = {},
    lift = new Float64Array(probes)
  let time = 0,
    bead = span * 0.58,
    drift = 0
  function step(seconds) {
    const dt = Math.min(0.2, Math.max(0, seconds))
    time += dt
    let current = 0
    for (let j = 0; j < probes; j++) {
      const u = ((j + 0.5) * span) / probes
      flow(env, x + u * c + 8 * s, y + u * s - 8 * c, velocity)
      lift[j] = velocity.v * c - velocity.u * s
      current += (velocity.u * c + velocity.v * s) / probes
    }
    // Feed transfers to speed, so a rise in their sum detects the new
    // stroke even if several simulation ticks elapsed between frames.
    for (let i = 0; i < jets.length; i++) {
      const jet = jets[i],
        pump = env.pumps[i]
      const energy = (pump.feed + pump.speed) / 710
      const kick = Math.max(0, energy - jet.energy)
      jet.energy = energy
      for (const m of modes)
        m.speed += (32 * kick * Math.cos(m.k * jet.position)) / Math.sqrt((m.k * span) / Math.PI)
    }
    heights.fill(0)
    for (const m of modes) {
      let forcing = 0
      for (let i = 0; i < probes; i++) forcing += m.inlet[i] * lift[i]
      const target = (3.4 * forcing) / (probes * m.frequency2)
      // Closed-form damped step avoids frame-rate-dependent spring instability.
      const d = m.damping
      const w = Math.sqrt(m.frequency2 - d * d)
      const decay = Math.exp(-d * dt),
        a = Math.cos(w * dt),
        b = Math.sin(w * dt) / w
      const offset = m.height - target
      m.height = target + decay * (a * offset + b * (m.speed + d * offset))
      m.speed = decay * (a * m.speed - b * (m.frequency2 * offset + d * m.speed))
      for (let i = 0; i <= segments; i++) heights[i] -= m.height * m.profile[i]
    }
    const limit = Math.min(3.2, depth * 0.55)
    let peak = limit
    for (const h of heights) peak = Math.max(peak, Math.abs(h))
    for (let i = 0; i <= segments; i++) heights[i] *= limit / peak
    drift += (current * 0.17 - drift) * (1 - Math.exp(-6 * dt))
    bead = Math.max(0.14 * span, Math.min(0.86 * span, bead + drift * dt))
  }
  return {
    roll: env.tilt,
    pitch: env.pitch,
    span,
    depth,
    x,
    y,
    heights,
    step,
    inAir(px, py) {
      const u = (px - x) * c + (py - y) * s
      return (px - x) * s - (py - y) * c < heightAt(heights, span, u)
    },
    draw(ctx) {
      ctx.save()
      if (env.layout) {
        ctx.beginPath()
        for (const [px, py] of env.layout.points) ctx.lineTo(px, H - py)
        ctx.closePath()
        ctx.clip()
      }
      ctx.transform(c, -s, s, c, x, H - y)
      drawSurface(ctx, span, depth, heights, bead, time, env.scale)
      ctx.restore()
    },
  }
}

function airBead(ctx, x, y, r, stretch, angle) {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(angle)
  ctx.scale(r * stretch, r)
  const lens = ctx.createRadialGradient(-0.2, -0.25, 0.1, 0, 0, 1)
  lens.addColorStop(0, '#05477728')
  lens.addColorStop(0.65, '#0f648c15')
  lens.addColorStop(0.83, '#cffcff91')
  lens.addColorStop(1, '#01324fc4')
  ctx.fillStyle = lens
  ctx.beginPath()
  ctx.arc(0, 0, 1, 0, Math.PI * 2)
  ctx.fill()
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.arc(0, 0, 0.81, 3.58, 4.77)
  ctx.strokeStyle = '#ffffffed'
  ctx.lineWidth = 0.16
  ctx.stroke()
  ctx.beginPath()
  ctx.arc(0, 0, 0.93, 0.65, 1.9)
  ctx.strokeStyle = '#aeffffcc'
  ctx.lineWidth = 0.1
  ctx.stroke()
  ctx.restore()
}

function drawSurface(ctx, span, depth, heights, bead, time, scale) {
  // Surface tension lifts the water where it wets the glass.
  const meniscus = (u) => 1.35 * (Math.exp(-u / 2.4) + Math.exp((u - span) / 2.4))
  const line = new Path2D()
  line.moveTo(-W, heights[0] - meniscus(0))
  for (let i = 0; i <= segments; i++) {
    const u = (span * i) / segments
    line.lineTo(u, heights[i] - meniscus(u))
  }
  line.lineTo(span + W, heights[segments] - meniscus(span))
  const cap = new Path2D(line)
  cap.lineTo(span + W, -depth - 1)
  cap.lineTo(-W, -depth - 1)
  cap.closePath()
  const air = ctx.createLinearGradient(0, -depth, 0, 0)
  air.addColorStop(0, '#04253fbb')
  air.addColorStop(0.32, '#18648891')
  air.addColorStop(0.8, '#b7ebfc80')
  air.addColorStop(1, '#e1ffffa8')
  ctx.fillStyle = air
  ctx.fill(cap)
  function band(offset, width, color) {
    ctx.save()
    ctx.translate(0, offset)
    ctx.lineWidth = width
    ctx.strokeStyle = color
    ctx.stroke(line)
    ctx.restore()
  }
  const gleam = ctx.createLinearGradient(0, 0, span, 0)
  for (let i = 0; i <= 24; i++) {
    const glint = Math.sin(i * 2.37 + 0.43 * time + heights[Math.round((i * segments) / 24)])
    gleam.addColorStop(i / 24, 'rgba(255,255,255,' + (0.18 + 0.8 * glint ** 4) + ')')
  }
  ctx.lineJoin = 'round'
  band(1.05, 2.3, '#00284340')
  band(0.43, 1.25, '#06406d9e')
  band(-0.39, 1.36, '#65dcef95')
  band(-0.06, 0.67, gleam)
  band(-1.09, 0.2, '#c6ffffc7')
  band(1.35, 0.28, gleam)
  // A trapped bubble and two small satellites slide with the upper return current.
  const r = 1.35 + 0.65 * scale
  const at = (u) => heightAt(heights, span, u) - meniscus(u)
  const angle = Math.atan2(at(bead + r) - at(bead - r), 2 * r)
  const stretch = 1.6 + 0.12 * Math.sin(2.4 * time)
  airBead(ctx, bead, at(bead) + r + 0.3, r, stretch, angle)
  for (const [d, size] of [
    [-2.25, 0.43],
    [2, 0.26],
  ]) {
    const u = bead + d * r
    airBead(ctx, u, at(u) + r * size + 0.65, size * r, 1.15, angle)
  }
}
