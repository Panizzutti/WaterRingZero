import { W, H, flow } from './physics.js?v=12'
import { createSurface } from './surface.js?v=12'
// Small software depth buffer. Sweep a sphere along each torus and post,
// then shade the visible surface. Works without a GPU or WebGL.
const params = new URLSearchParams(location.search)
const S = params.has('broadcast') && params.has('lite') ? 3 : 5,
  width = W * S,
  height = H * S,
  size = width * height
const depth = new Float32Array(size),
  material = new Uint8Array(size)
const palette = [
  [255, 63, 34],
  [255, 208, 15],
  [41, 246, 157],
  [255, 73, 144],
  [255, 158, 17],
  [118, 108, 255],
  [255, 244, 215],
  [127, 245, 23],
  [240, 254, 248],
  [26, 163, 193],
]
const scratch = document.createElement('canvas')
scratch.width = width
scratch.height = height
const ctx = scratch.getContext('2d')
const pixels = ctx.createImageData(width, height)
const data = pixels.data
// Orthographic view from slightly above. The two axes must stay orthogonal
// so the spherical tube cross sections retain their physical radius.
const sin = 0.19
const cos = Math.sqrt(1 - sin * sin)
export function projectY(y, z = 0) {
  return H / 2 + (H / 2 - y) * cos + z * sin
}

function sphere(x, y, z, r, id) {
  const u = x * S,
    v = projectY(y, z) * S,
    w = (z * cos + y * sin) * S,
    a = r * S
  for (let j = Math.max(0, Math.ceil(v - a)); j <= Math.min(height - 1, v + a); j++) {
    const rr = a * a - (j - v) ** 2
    const radius = Math.sqrt(rr)
    const stop = Math.min(width - 1, u + radius)
    for (let i = Math.max(0, Math.ceil(u - radius)); i <= stop; i++) {
      const index = i + j * width,
        h = w + Math.sqrt(rr - (i - u) ** 2)
      if (h > depth[index]) {
        depth[index] = h
        // Split the shelf lip's two colors at its physical equator.
        material[index] = id === 9 && (v - j) * cos + (h - w) * sin >= 0 ? 8 : id
      }
    }
  }
}
function shelf(x, base, { FOOT, LIP }) {
  // The collision shape is a disc swept by a ball. Draw the flat top
  // directly at its true depth, then sweep the ball around the entire rim.
  const radius = FOOT - LIP
  const y = base + LIP
  const u = x * S,
    v = projectY(y) * S,
    r = radius * S
  for (let j = Math.max(0, Math.ceil(v - r * sin)); j <= Math.min(height - 1, v + r * sin); j++) {
    const z = (j - v) / sin
    const span = Math.sqrt(Math.max(0, r * r - z * z))
    const h = z * cos + y * sin * S
    for (let i = Math.max(0, Math.ceil(u - span)); i <= Math.min(width - 1, u + span); i++) {
      const index = i + j * width
      if (h > depth[index]) {
        depth[index] = h
        material[index] = 8
      }
    }
  }
  for (let i = 0; i < 256; i++) {
    const angle = (i * 2 * Math.PI) / 256
    sphere(x + radius * Math.cos(angle), base, radius * Math.sin(angle), LIP, 9)
  }
}
function hardware(env) {
  depth.fill(-999)
  const { PEG } = env.body
  for (const { x, base, tip } of env.pegs) {
    for (let y = base; y < tip; y += 0.17) sphere(x, y, 0, PEG, 8)
    sphere(x, tip, 0, PEG, 8)
    shelf(x, base, env.body)
  }
  return [depth.slice(), material.slice()]
}
function solid(env, base) {
  const { R, T } = env.body
  depth.set(base[0])
  material.set(base[1])
  env.rings.forEach((r, id) => {
    for (let i = 0; i < 220; i++) {
      const c = R * Math.cos((i * Math.PI) / 110),
        s = R * Math.sin((i * Math.PI) / 110)
      sphere(
        r.x + c * r.ax + s * r.bx,
        r.y + c * r.ay + s * r.by,
        r.z + c * r.az + s * r.bz,
        T,
        id % 8,
      )
    }
  })
  for (let i = 0; i < size; i++) {
    const z = depth[i],
      k = 4 * i
    if (z === -999) {
      data[k + 3] = 0
      continue
    }
    const dx = Math.max(-4, Math.min(4, (depth[i - 1] - depth[i + 1]) * 0.5)) || 0
    const dy = Math.max(-4, Math.min(4, (depth[i - width] - depth[i + width]) * 0.5)) || 0
    const nz = 1 / Math.sqrt(1 + dx * dx + dy * dy)
    const light = Math.max(0, (0.58 - 0.4 * dx - 0.71 * dy) * nz)
    const spec = Math.max(0, (0.9 - 0.236 * dx - 0.366 * dy) * nz) ** 26
    // Soft contact darkening, reflected strip light and shallow surface ripples.
    const occlusion = Number(depth[i - width * 6] > z + 6) + Number(depth[i - 6] > z + 6)
    const phase = (i % width) * 0.021 + ((i / width) | 0) * 0.038 + env.tick * 0.008
    const caustic = Math.max(0, Math.cos(phase + Math.sin(phase * 1.6))) ** 10
    const br = 0.42 + 0.67 * light + z * 0.0008 - occlusion * 0.065 + caustic * 0.095
    const rim = Math.max(0, (0.58 + 0.79 * dx - 0.2 * dy) * nz) ** 20
    const glint = 200 * spec + 78 * rim + 32 * (1 - nz) + 10 * light
    const rgb = palette[material[i]]
    data[k] = rgb[0] * br + glint
    data[k + 1] = rgb[1] * br + glint + 10
    data[k + 2] = rgb[2] * br + glint + 18
    data[k + 3] = 255
  }
  ctx.putImageData(pixels, 0, 0)
}
export function renderer(canvas, objectCanvas) {
  for (const el of [canvas, objectCanvas]) {
    el.width = width
    el.height = height
  }
  const water = canvas.getContext('2d'),
    obj = objectCanvas.getContext('2d')
  water.scale(S, S)
  const motes = Array.from({ length: 96 }, (_, i) => ({
    x: W * Math.random(),
    y: H * Math.random(),
    r: i < 17 ? 0.55 + Math.random() * 1.25 : 0.12 + Math.random() * 0.32,
  }))
  let last = -1,
    previous,
    surface,
    base
  function bubble(x, y, r) {
    water.beginPath()
    water.arc(x, y, r, 0, 2 * Math.PI)
    water.strokeStyle = '#c2fbff99'
    water.lineWidth = 0.21
    water.stroke()
    water.fillStyle = '#b8f5ff24'
    water.fill()
    water.beginPath()
    water.arc(x - 0.34 * r, y - 0.46 * r, 0.23 * r, 0, 2 * Math.PI)
    water.fillStyle = '#ffffffed'
    water.fill()
  }
  const spray = []
  function nozzle(env, i, dt) {
    const q = env.outlets?.[i] ?? { x: i ? W - env.rightJets : env.jets, y: 0, angle: 0 }
    const p = env.pumps[i],
      power = p.speed / 580
    const a = ((i ? -1 : 1) * q.angle * Math.PI) / 180
    const k = env.scale
    water.save()
    water.translate(q.x, H - q.y)
    water.rotate(a)
    water.scale(k, k)
    if (power > 0.02) {
      const g = water.createLinearGradient(0, 0, 0, -54)
      g.addColorStop(0, 'rgba(161,250,255,' + Math.min(0.48, power * 0.42) + ')')
      g.addColorStop(1, '#93eaff00')
      water.fillStyle = g
      water.beginPath()
      water.moveTo(-3, 0)
      water.lineTo(-14, -54)
      water.lineTo(14, -54)
      water.lineTo(3, 0)
      water.fill()
      for (let j = dt * power * 155; j > 0 && spray.length < 150; j--) {
        if (j < 1 && Math.random() > j) break
        const d = (Math.random() - 0.5) * 6 * k
        spray.push({
          x: q.x + 6 * k * Math.sin(a) + d * Math.cos(a),
          y: q.y + 6 * k * Math.cos(a) - d * Math.sin(a),
          life: 0.36 + Math.random() * 0.38,
          r: 0.25 + 0.58 * Math.random(),
        })
      }
    }
    const alloy = water.createLinearGradient(-8, 0, 8, 0)
    for (const [t, col] of [
      [0, '#0e4761'],
      [0.17, '#7dbace'],
      [0.32, '#ecffff'],
      [0.66, '#65b1c6'],
      [1, '#092d46'],
    ])
      alloy.addColorStop(t, col)
    water.fillStyle = alloy
    water.beginPath()
    water.roundRect(-8, -4, 16, 11, 2)
    water.fill()
    for (const [radius, color] of [
      [7, '#c8f7ff'],
      [5.6, '#245876'],
      [4.2, '#062b47'],
    ]) {
      water.fillStyle = color
      water.beginPath()
      water.ellipse(0, -4, radius, radius * 0.32, 0, 0, 2 * Math.PI)
      water.fill()
    }
    water.restore()
  }
  function showFlow(env) {
    water.beginPath()
    for (let y = 5; y < (env.layout?.height ?? H); y += 8) {
      for (let x = 5; x < W; x += 8) {
        const { u, v } = flow(env, x, y)
        const speed = Math.hypot(u, v)
        if (speed < 7) continue
        const l = Math.min(6, 1 + speed / 38)
        const a = u / speed,
          b = -v / speed,
          X = x + l * a,
          Y = H - y + l * b
        water.moveTo(x, H - y)
        water.lineTo(X, Y)
        water.lineTo(X - 1.2 * a - 0.7 * b, Y - 1.2 * b + 0.7 * a)
        water.moveTo(X, Y)
        water.lineTo(X - 1.2 * a + 0.7 * b, Y - 1.2 * b - 0.7 * a)
      }
    }
    water.lineWidth = 0.4
    water.strokeStyle = '#c1ffffba'
    water.stroke()
  }
  return (env, dt, currents = false) => {
    if (env !== previous || surface.roll !== env.tilt || surface.pitch !== env.pitch)
      surface = createSurface(env)
    surface.step(dt)
    if (env !== previous || last !== env.tick) {
      if (env !== previous) {
        base = hardware(env)
        spray.length = 0
      }
      solid(env, base)
      last = env.tick
      previous = env
      obj.clearRect(0, 0, width, height)
      obj.shadowColor = 'rgba(0,23,56,.55)'
      obj.shadowBlur = 3
      obj.shadowOffsetY = 5
      obj.shadowOffsetX = 2
      obj.drawImage(scratch, 0, 0)
    }
    water.clearRect(0, 0, W, H)
    // Flow, particles and both nozzles are on the chamber's z=0 plane.
    // Leave the glass border in the coordinates of the CSS clipping polygon.
    water.save()
    water.translate(0, projectY(H))
    water.scale(1, cos)
    for (const p of motes) {
      const f = flow(env, p.x, p.y)
      p.x =
        (W +
          p.x +
          dt *
            (f.u * 0.58 -
              Math.sin(env.tilt) * (2 + 4 * p.r) +
              1.6 * Math.sin(p.y * 0.35 + p.r * 8))) %
        W
      p.y = (H + p.y + dt * (f.v * 0.58 + Math.cos(env.tilt) * (2 + 4 * p.r))) % H
      if (surface.inAir(p.x, p.y)) continue
      if (p.r > 0.5) bubble(p.x, H - p.y, p.r)
      else {
        water.fillStyle = '#d9ffff91'
        water.beginPath()
        water.arc(p.x, H - p.y, p.r, 0, 2 * Math.PI)
        water.fill()
      }
    }
    if (currents) showFlow(env)
    for (let i = 0; i < 2; i++) nozzle(env, i, dt)
    for (let j = spray.length - 1; j >= 0; j--) {
      const p = spray[j],
        f = flow(env, p.x, p.y)
      p.x += dt * (f.u - 12 * Math.sin(env.tilt))
      p.y += dt * (f.v + 12 * Math.cos(env.tilt))
      p.life -= dt
      if (p.life <= 0 || surface.inAir(p.x, p.y)) spray.splice(j, 1)
      else bubble(p.x, H - p.y, p.r * Math.min(1, p.life * 6))
    }
    water.restore()
    surface.draw(water)
    if (env.layout) {
      water.beginPath()
      for (const [x, y] of env.layout.points) water.lineTo(x, H - y)
      water.closePath()
      const light = water.createLinearGradient(0, H - env.layout.height, W, H)
      light.addColorStop(0, '#ffffffaa')
      light.addColorStop(0.4, '#8bddee44')
      light.addColorStop(1, '#053259aa')
      water.lineWidth = 3.1
      water.strokeStyle = light
      water.stroke()
    }
  }
}
