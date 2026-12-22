import { W, H, T, PEG, R, flow } from './physics.js'
// Small software depth buffer. Sweep a sphere along each torus and post,
// then shade the visible surface. Works without a GPU or WebGL.
const S = 5,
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
function sphere(x, y, z, r, id) {
  const u = x * S,
    v = (H - 3 - y * 0.955 + z * 0.19) * S,
    w = (z * 0.982 + y * 0.19) * S,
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
        material[index] = id
      }
    }
  }
}
function hardware(env) {
  depth.fill(-999)
  for (const x of env.posts) {
    for (let y = env.base; y <= env.tip; y += 0.17) sphere(x, y, 0, PEG, 8)
    // A circular shelf with a contrasting band along the lower edge.
    for (let i = -48; i <= 48; i++) {
      const z = Math.sqrt(96 - (i / 5) ** 2)
      sphere(x + i / 5, env.base - 1, z, 1.9, 9)
      sphere(x + i / 5, env.base + 0.5, z, 1.9, 8)
    }
  }
  return [depth.slice(), material.slice()]
}
function solid(env, base) {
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
    const br = 0.46 + 0.64 * light + z * 0.0008
    const glint = 200 * spec + 32 * (1 - nz) + 10 * light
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
  return (env, dt) => {
    if (env !== previous || last !== env.tick) {
      if (env !== previous) base = hardware(env)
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
      if (p.r > 0.5) bubble(p.x, H - p.y, p.r)
      else {
        water.fillStyle = '#d9ffff91'
        water.fillRect(p.x, H - p.y, 2 * p.r, 2 * p.r)
      }
    }
    for (let i = 0; i < 2; i++) {
      const x = i ? W - env.rightJets : env.jets
      const power = env.pumps[i].speed / 580
      if (power > 0.02) {
        const end = x + 85 * env.slopes[i]
        const g = water.createLinearGradient(x, H, end, H - 85)
        g.addColorStop(0, 'rgba(136,255,255,' + Math.min(0.5, power * 0.46) + ')')
        g.addColorStop(1, '#93eaff00')
        water.fillStyle = g
        water.beginPath()
        water.moveTo(x - 3, H)
        water.lineTo(end - 18, H - 85)
        water.lineTo(end + 18, H - 85)
        water.lineTo(x + 3, H)
        water.fill()
        for (let j = 1; j <= power * 25; j++) {
          const a = (env.tick * 0.018 + j * 0.237) % 1
          bubble(
            x + env.slopes[i] * 78 * a + (2 + 8 * a) * Math.sin(j * 137 + a * 8),
            H - 78 * a,
            0.29 + (j % 5) * 0.11,
          )
        }
      }
      water.fillStyle = '#0a4369'
      water.beginPath()
      water.roundRect(x - 7, H - 3, 14, 6, 2)
      water.fill()
      water.fillStyle = '#8cdde9'
      water.fillRect(x - 6, H - 3, 12, 0.65)
      for (let j = -4; j <= 4; j += 2) {
        water.fillStyle = '#3f869d'
        water.fillRect(x + j - 0.4, H - 2, 0.8, 2)
      }
    }
  }
}
