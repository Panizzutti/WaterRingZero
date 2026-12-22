import { outlet, bounds, capacity } from './layout.js?v=6'
import { create, H, W } from './physics.js?v=6'

const $ = (s) => document.querySelector(s)
const number = (id) => Number($('#' + id).value)
const controls = [
  ['position', 'Outlet', 5, 46, '%'],
  ['direction', 'Inward angle', -10, 90, '°'],
  ['x', 'Peg position', 12, 88, '%'],
  ['base', 'Shelf height', 20, 45, '%'],
  ['tip', 'Tip height', 45, 82, '%'],
]
const sides = [0, 1]
const modified = new Set()
let initial, draft
function setAngle(i, side, angle) {
  const direction = $('#direction' + i)
  direction.min = side ? 25 : -10
  direction.max = side ? 90 : 48
  direction.value = Math.round(angle)
}
export function prepareEditor() {
  for (const i of sides) {
    const column = document.createElement('div')
    column.innerHTML =
      '<strong>' +
      (i ? 'Right' : 'Left') +
      '</strong><label>Jet<select id="mount' +
      i +
      '"><option>Floor</option><option>Side</option></select></label>'
    for (const [key, name, min, max] of controls) {
      const id = key + i
      column.innerHTML +=
        '<label>' +
        name +
        ' <output id="' +
        id +
        'Val"></output><input type="range" min="' +
        min +
        '" max="' +
        max +
        '" id="' +
        id +
        '"></label>'
    }
    $('#hardware').append(column)
    $('#mount' + i).onchange = () => {
      const side = $('#mount' + i).value === 'Side'
      setAngle(i, side, side ? 55 : 4)
      $('#position' + i).value = side ? 14 : 18
      for (const field of ['mount', 'direction', 'position']) modified.add(field + i)
      preview()
    }
    for (const [key] of controls) {
      $('#' + key + i).oninput = () => {
        modified.add(key + i)
        preview()
      }
    }
  }
}

export function edit(config) {
  draft = config
  initial = create(1, { ...config, count: 0 })
  modified.clear()
  const h = initial.layout?.height ?? H
  for (const i of sides) {
    const q = initial.outlets?.[i],
      p = initial.pegs[i]
    $('#mount' + i).value = q?.side ? 'Side' : 'Floor'
    $('#position' + i).value = Math.round(100 * (q?.position ?? 27 / W))
    setAngle(i, q?.side, q?.angle ?? 0)
    $('#x' + i).value = Math.round((p.x * 100) / W)
    $('#base' + i).value = Math.round((p.base * 100) / h)
    $('#tip' + i).value = Math.round((p.tip * 100) / h)
  }
  preview()
}
export function edited() {
  const cfg = { ...draft }
  const h = initial.layout?.height ?? H
  const get = (key, i, previous, range = 100) =>
    modified.has(key + i) ? (number(key + i) * range) / 100 : previous
  if (sides.some((i) => modified.has('position' + i) || modified.has('direction' + i))) {
    cfg.outlets = sides.map((i) => {
      const q = initial.outlets?.[i]
      return outlet(
        initial.layout,
        i,
        $('#mount' + i).value === 'Side',
        get('position', i, q?.position ?? 27 / W, 1),
        get('direction', i, q?.angle ?? 0),
        q?.width ?? 14,
      )
    })
    cfg.jets = cfg.outlets[0].x
    cfg.rightJets = W - cfg.outlets[1].x
  }
  if (sides.some((i) => ['x', 'base', 'tip'].some((key) => modified.has(key + i)))) {
    cfg.pegs = initial.pegs.map((p, i) => ({
      x: get('x', i, p.x, W),
      base: get('base', i, p.base, h),
      tip: get('tip', i, p.tip, h),
    }))
  }
  return cfg
}
export function preview() {
  const cfg = edited(),
    h = initial.layout?.height ?? H
  const pts = initial.layout?.points ?? [
    [0, 0],
    [W, 0],
    [W, H],
    [0, H],
  ]
  let html =
    '<polygon fill="#c4ebe9" stroke="#226781" points="' +
    pts.map(([x, y]) => x + ',' + (h - y)).join(' ') +
    '"/>'
  for (const i of sides) {
    const q = cfg.outlets?.[i] ?? { x: i ? 133 : 27, y: 0, angle: 0 },
      p = (cfg.pegs ?? initial.pegs)[i]
    for (const [key, , , , unit] of controls)
      $('#' + key + i + 'Val').value = number(key + i) + unit
    html +=
      '<path stroke="#124359" stroke-width="3" d="M' +
      p.x +
      ' ' +
      (h - p.tip) +
      ' V' +
      (h - p.base) +
      'm-8 0h16"/>'
    html +=
      '<path stroke="#ec5325" stroke-width="2.6" transform="translate(' +
      q.x +
      ' ' +
      (h - q.y) +
      ')rotate(' +
      (i ? -1 : 1) * q.angle +
      ')" d="M0 0v-21m-4 5 4-5 4 5"/>'
  }
  $('#preview').setAttribute('viewBox', '-4 -5 168 ' + (h + 10))
  $('#preview').innerHTML = html
  $('#spec').textContent =
    (initial.layout?.name ?? 'Classic') +
    ' · ' +
    Math.round(h) +
    ' mm high · ' +
    Math.round((cfg.pegs ?? initial.pegs)[1].x - (cfg.pegs ?? initial.pegs)[0].x) +
    ' mm between pegs'
  $('#problem').textContent = ''
}
export function check(cfg, seed) {
  const k = cfg.scale ?? 1
  const pegs = cfg.pegs ?? initial.pegs
  const inside = (p, y, r) => {
    const [l, h] = bounds(cfg.layout, y)
    return p.x >= l + r && p.x <= h - r
  }
  if (pegs[1].x - pegs[0].x < 26 * k) throw Error('Move the pegs farther apart.')
  if (
    pegs.some(
      (p) => p.tip - p.base < 10 * k || !inside(p, p.base, 12 * k) || !inside(p, p.tip, 4 * k),
    )
  )
    throw Error('Keep each peg inside the glass and its tip above the shelf.')
  if (capacity(pegs, k) < cfg.count)
    throw Error('Raise the tips or remove rings to leave stacking room.')
  create(seed, cfg)
}
