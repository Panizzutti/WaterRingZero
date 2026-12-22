// The case is independent of the physics. Fit its aperture to the actual
// polygon in millimetres. All layers share a single, uniform world scale.
import { H, W } from './physics.js?v=12'

export const samples = {
  fish: ['Capsule', 'plastic', 'Flying Fish', 40],
  console: ['Console', 'plastic', 'Pocket Arcade', 25],
  phone: ['Pocket', 'plastic', 'Ring Hotline', 60],
  wood: ['Dome', 'wood', 'Walnut Cove', 24],
}

// Aperture centre, width and height in the mould, then both button centres
// and their diameter as a fraction of the outside width.
const photos = {
  wave: [0.5, 0.466, 0.759, 0.545, 0.157, 0.843, 0.831, 0.131],
  carved: [0.5, 0.438, 0.746, 0.592, 0.157, 0.843, 0.827, 0.131],
  fish: [0.465, 0.456, 0.48, 0.577, 0.376, 0.553, 0.817, 0.082],
  console: [0.5, 0.542, 0.56, 0.58, 0.12, 0.88, 0.54, 0.125],
  pocket: [0.5, 0.315, 0.59, 0.41, 0.326, 0.674, 0.605, 0.192],
}
const colours = {
  silver: '#e0ecff',
  copper: '#f5966a',
  gold: '#ffcc59',
  diamond: '#6ce3ff',
  monkey: '#78e143',
  rainbow: '#ffa8db',
  wood: '#f2b761',
  plastic: '#ff5938',
}
const mm = (value, span) => (value * 100) / span + '%'
const images = new Map()
function load(file) {
  if (!images.has(file)) {
    const img = new Image()
    img.src = new URL('./assets/' + file, import.meta.url).href
    images.set(file, img)
  }
  return images.get(file)
}

function pathOf(layout) {
  const shape = new Path2D()
  if (!layout) shape.roundRect(0, 0, W, H, 7)
  else {
    for (const [x, y] of layout.points) shape.lineTo(x, H - y)
    shape.closePath()
  }
  return shape
}

function layer(host, name) {
  const canvas = document.createElement('canvas')
  canvas.className = name
  canvas.setAttribute('aria-hidden', 'true')
  const ratio = new URLSearchParams(location.search).has('lite') ? 4 : 7
  canvas.width = W * ratio
  canvas.height = H * ratio
  host.append(canvas)
  const c = canvas.getContext('2d')
  c.scale(ratio, ratio)
  c.lineJoin = 'round'
  c.lineCap = 'round'
  return c
}

function gradient(c, x, y, u, v, ...stops) {
  const paint = c.createLinearGradient(x, y, u, v)
  stops.forEach((s, i) => paint.addColorStop(i / (stops.length - 1), s))
  return paint
}

function stroke(c, path, width, color) {
  c.lineWidth = width
  c.strokeStyle = color
  c.stroke(path)
}

// Recess, black seal, the refracting edge of the acrylic, then softbox
// reflections. Draw once per case. Surface ripples have their own canvas.
function lens(c, path, top, bottom) {
  const hi = gradient(c, 10, top, 70, bottom, '#fffce7', '#88b7c8', '#143343', '#102134', '#e0eddf')
  c.save()
  const outside = new Path2D(path)
  outside.rect(-60, -60, W + 120, H + 120)
  c.clip(outside, 'evenodd')
  stroke(c, path, 6.1, '#0b172450')
  stroke(c, path, 5.3, gradient(c, 80, top, 80, bottom, '#0d101970', '#1d2121aa', '#fffde8cb'))
  stroke(c, path, 4.35, '#0d1b25')
  stroke(c, path, 2.7, hi)
  stroke(c, path, 1.9, '#0a405ea8')
  c.restore()
  c.save()
  c.clip(path)
  stroke(c, path, 7.2, '#03254f21')
  stroke(c, path, 4.2, '#001c312a')
  stroke(
    c,
    path,
    2.4,
    gradient(c, 40, top, 80, bottom, '#dbffffb8', '#d0f9ff26', '#357ab54d', '#91daf977'),
  )
  stroke(c, path, 0.92, gradient(c, 5, top, 135, bottom, 'white', '#c4f9ff3a', '#fff2', '#e1ffff'))
  c.fillStyle = gradient(c, 0, top, 15, bottom, '#ffffff34', '#8deeff0d', '#0021520b', '#001e463a')
  c.fill(path)
  // Reflected window, softened toward the centre of the curved cover.
  const shine = gradient(c, 34, top, 69, top + 63, '#ffffff3c', '#e4fdff12', '#c9fcff00')
  c.fillStyle = shine
  c.fill(new Path2D('M8 ' + top + ' h55 q-32 31 -55 99 h-18 Z'))
  c.fill(new Path2D('M66 ' + top + ' h7 q-31 34 -55 99 h-5 Q38 ' + (top + 29) + ' 66 ' + top + 'Z'))
  c.restore()
}

function screw(c, x, y, rotation) {
  c.save()
  c.translate(x, y)
  c.rotate(rotation)
  const metal = c.createRadialGradient(-1, -1, 0.1, 0, 0, 2.2)
  ;['#fffdf3', '#f9d079', '#81501f', '#361d0a', '#fdcf70'].forEach((col, i) =>
    metal.addColorStop(i / 4, col),
  )
  c.fillStyle = metal
  c.beginPath()
  c.arc(0, 0, 2.1, 0, Math.PI * 2)
  c.fill()
  c.fillStyle = '#422610'
  c.fillRect(-1.26, -0.25, 2.52, 0.5)
  c.fillStyle = '#ffedb9'
  c.fillRect(-1.26, 0.25, 2.52, 0.15)
  c.restore()
}

// A continuous perimeter with a carved thumb rest below each jet. The top
// and shoulders change with the chamber as well as the outside grip profile.
function contour(kind, h, w, grip) {
  const c = new Path2D()
  const a = w / 2 + 12
  const b = h + 14
  const shoulder = h * 0.56
  const side = new Path2D()
  side.moveTo(0, -12)
  if (kind === 'Dome' || kind === 'Capsule') {
    side.bezierCurveTo(a * 0.88, -12, a + 3, h * 0.01, a + 1, shoulder)
  } else if (kind === 'Diamond' || kind === 'Flask') {
    side.lineTo(a * 0.66, -12)
    side.quadraticCurveTo(a * 0.77, -12, a * 0.84, -5)
    side.lineTo(a + 4, h * 0.23)
    side.quadraticCurveTo(a + 6, h * 0.35, a + 5, shoulder)
  } else {
    side.bezierCurveTo(a * 0.36, -12, a * 0.42, -15, a * 0.72, -15)
    side.bezierCurveTo(a + 8, -15, a + 5, h * 0.12, a + 1, shoulder)
  }
  side.bezierCurveTo(a - 3, h * 0.8, a + grip * 1.6, h * 0.93, a + grip, b)
  side.bezierCurveTo(a + grip - 2, b + 21, a - 23, b + 23, a - 35, b + 14)
  side.bezierCurveTo(a * 0.46, b + 6, 21, b + 6, 0, b + 6)
  // Mirror the half without stroking a vertical seam through the centre.
  c.addPath(side)
  c.addPath(side, new DOMMatrix([-1, 0, 0, 1, 0, 0]))
  return c
}

function carve(c, texture, form, tier, seed, { w, h, top, center }, glass) {
  const tint = colours[tier]
  const wood = tier === 'wood'
  c.save()
  c.translate(center, top)
  const curve = contour(form, h, w, 4 + (seed % 5))
  const y = h + 32
  const metal = gradient(c, -60, -10, 50, y, '#fff8df', tint, '#421e08', '#fff5a8', tint)
  c.save()
  c.translate(0, 2.4)
  stroke(c, curve, 1.1, '#020a11ef')
  c.fillStyle = wood ? '#522b19' : '#263345'
  c.fill(curve)
  c.restore()
  c.save()
  c.clip(curve)
  c.fillStyle = wood ? '#97542f' : tint
  c.fillRect(-110, -18, 220, y + 20)
  if (texture?.naturalWidth) {
    const s = texture.naturalWidth
    c.drawImage(texture, s * 0.065, s * 0.065, s * 0.87, s * 0.87, -110, -19, 220, y + 21)
    if (!wood) {
      c.globalCompositeOperation = 'multiply'
      c.fillStyle =
        tier === 'rainbow'
          ? gradient(
              c,
              -90,
              10,
              90,
              90,
              '#ff496c',
              '#ffab36',
              '#ffef66',
              '#31ffd1',
              '#54b1ff',
              '#bb7fff',
              '#f87bfd',
            )
          : tint
      c.fillRect(-110, -19, 220, y + 21)
      c.globalCompositeOperation = 'source-over'
    }
  }
  c.fillStyle = gradient(c, -25, -15, 15, y, '#ffefd546', '#ffefd400', '#3314070a', '#18192259')
  c.fillRect(-110, -19, 220, y + 21)
  const light = gradient(c, -37, -16, 48, y, '#fff3ca', '#fffbe733', '#18100040', '#08070bc9')
  stroke(c, curve, 12, '#210c0119')
  stroke(c, curve, 9, light)
  stroke(c, curve, 7, '#3f21034f')
  stroke(c, curve, 4.6, light)
  stroke(c, curve, 1.4, '#200f0ab0')
  c.restore()
  const aperture = new Path2D()
  aperture.addPath(glass, new DOMMatrix().translate(-center, -top))
  stroke(c, aperture, 12, '#36160873')
  stroke(c, aperture, 10.6, metal)
  stroke(c, aperture, 8.7, '#312717')
  stroke(c, aperture, 7.8, '#64452a')
  for (const sign of [-1, 1]) {
    screw(c, sign * (w / 2 + 5), h * 0.51, sign * 0.72 + (seed % 4))
    for (let i = 0; i < 3; i++) {
      c.fillStyle = '#2d1809b3'
      c.fillRect(sign * (w / 2 - 26) - 2.5, h + 9 + i * 2, 5, 0.9)
    }
  }
  c.font = 'italic 7px Sport,sans-serif'
  c.textAlign = 'center'
  c.fillStyle = '#140c06b0'
  c.fillText('WATERRINGZERO', 0, h + 14, Math.min(w - 78, 48))
  c.fillStyle = metal
  c.fillText('WATERRINGZERO', 0, h + 13.5, Math.min(w - 78, 48))
  c.restore()
}

function fit(layout, photo) {
  const points = layout?.points
  const xs = points?.map(([x]) => x) ?? [0, W]
  const w = Math.max(...xs) - Math.min(...xs)
  const center = Math.min(...xs) + w / 2
  const h = layout?.height ?? H
  const top = H - h
  let y = top - 16,
    width = w + 48,
    height = h + 51,
    left = center - width / 2
  let keys = [
      [center - w / 2 + 4, H + 13],
      [center + w / 2 - 4, H + 13],
    ],
    diameter = 23
  if (photo) {
    const [cx, cy, dx, dy, l, r, b, d] = photos[photo]
    width = w / dx
    height = h / dy
    left = center - cx * width
    y = top + h / 2 - cy * height
    keys = [
      [left + l * width, y + b * height],
      [left + r * width, y + b * height],
    ]
    diameter = photo === 'console' ? d * width : Math.min(d * width, 0.15 * height)
  }
  const scale = Math.min(W / width, H / height)
  const x = (W - width * scale) / 2 - left * scale
  const z = (H - height * scale) / 2 - y * scale
  return { x, z, scale, center, w, h, top, keys, diameter, box: [left, y, width, height] }
}

export function mountShell(tank, env, tier, seed, onPump) {
  const host = tank.parentNode
  host.querySelectorAll('.mould,.lens,.cap').forEach((el) => el.remove())
  const form = env.layout?.name ?? 'Classic'
  const photo =
    tier === 'plastic'
      ? ({
          Capsule: 'fish',
          Console: 'console',
          Arcade: 'console',
          Pocket: 'pocket',
          Panorama: 'console',
        }[form] ?? 'wave')
      : tier === 'wood' &&
          (form === 'Classic' || form === 'Shield' || form === 'Asymmetric' || form === 'Pocket')
        ? 'carved'
        : null
  host.dataset.shell = photo || tier
  const fitment = fit(env.layout, photo)
  const { x, z, scale, keys, diameter, box, top } = fitment
  const path = pathOf(env.layout)
  const c = layer(host, 'mould')
  const crystal = layer(host, 'lens')
  for (const layer of [c, crystal]) {
    layer.translate(x, z)
    layer.scale(scale, scale)
  }
  const src = load(photo ? photo + '.webp' : tier === 'wood' ? 'walnut.webp' : 'steel.jpg')
  const paint = () => {
    if (!c.canvas.isConnected) return
    if (photo && src.naturalWidth) {
      c.drawImage(src, ...box)
      if (photo === 'carved' || photo === 'wave') {
        const [l, t, w, h] = box
        for (const pos of [0.215, 0.785]) screw(c, l + pos * w, t + h * 0.096, pos * 5)
      }
    } else carve(c, src, form, tier, seed, fitment, path)
    c.canvas.dataset.finish = src.naturalWidth ? 'ready' : 'fallback'
  }
  if (src.complete) paint()
  else src.decode().then(paint, paint)
  if (photo && photo !== 'carved')
    c.canvas.style.filter = 'hue-rotate(' + [0, 0, 145, 207, 285][seed % 5] + 'deg)'
  lens(crystal, path, top, H)
  const shape = env.layout?.points.map(([x, y]) => mm(x, W) + ' ' + mm(H - y, H)).join(',')
  Object.assign(tank.style, {
    width: mm(scale, 1),
    height: mm(scale, 1),
    left: mm(x, W),
    top: mm(z, H),
    clipPath: shape ? 'polygon(' + shape + ')' : 'inset(0 round 4.375% / 5.224%)',
    borderRadius: '0',
  })
  tank.style.setProperty('--water-height', mm((H - top) * 1.12, H))
  const caps = keys.map(([cx, cy], i) => {
    const cap = document.createElement('div')
    cap.className = 'cap'
    cap.setAttribute('aria-hidden', 'true')
    cap.style.width = mm(scale * diameter, W)
    cap.style.left = mm(x + cx * scale, W)
    cap.style.top = mm(z + cy * scale, H)
    cap.style.setProperty(
      '--ink',
      tier === 'plastic'
        ? ['#ffd627', '#25ffd7', '#fc5935', '#e7fa3a'][seed % 4]
        : tier === 'wood'
          ? '#dca456'
          : '#ff623f',
    )
    if (onPump) onPump(cap, i)
    host.append(cap)
    return cap
  })
  return caps
}
