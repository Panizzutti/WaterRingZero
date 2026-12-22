import { outlet, bounds, capacity, arrange, MAX_PEGS } from './layout.js?v=7'
import { create, H, W } from './physics.js?v=7'

const $ = (s) => document.querySelector(s)
const number = (id) => Number($('#' + id).value)
const controls = [
  ['position', 'Outlet', 5, 46, '%'],
  ['direction', 'Inward angle', -10, 90, '°'],
  ['x', 'Horizontal position', 5, 95, '%'],
  ['base', 'Shelf height', 20, 45, '%'],
  ['tip', 'Tip height', 39, 84, '%'],
]
const sides = [0, 1]
const modified = new Set()
let initial,
  draft,
  selected = 0
function setAngle(i, side, angle) {
  const direction = $('#direction' + i)
  direction.min = side ? 25 : -10
  direction.max = side ? 90 : 48
  direction.value = Math.round(angle)
}
function sliders(column, fields, i) {
  for (const [key, name, min, max] of fields) {
    const id = key + i
    const label = document.createElement('label')
    label.innerHTML =
      name +
      ' <output id="' +
      id +
      'Val"></output><input type="range" min="' +
      min +
      '" max="' +
      max +
      '" id="' +
      id +
      '">'
    column.append(label)
    const input = label.querySelector('input')
    input.oninput = () => {
      modified.add(id)
      preview()
    }
  }
}
function selectPeg(i) {
  selected = i
  for (const [j, tab] of [...$('#tabs').children].entries()) {
    tab.ariaPressed = String(i === j)
    $('#peg' + j).hidden = i !== j
  }
  preview()
}
export function prepareEditor() {
  for (let n = 1; n <= MAX_PEGS; n++) {
    const button = document.createElement('button')
    button.textContent = n
    button.ariaLabel = n + (n === 1 ? ' peg' : ' pegs')
    button.onclick = () => {
      if (initial.pegs.length !== n) rearrange(n)
    }
    $('#pegCount').append(button)
  }
  $('#reroll').onclick = () => rearrange(initial.pegs.length)
  function rearrange(n) {
    const current = edited()
    // Recompute the sizing budget from the chamber when removing pegs too.
    const original = current.layout ? nativeScale : 1
    const next = arrange(
      { ...current, scale: original, count: number('quantity') },
      n,
      Math.floor(Math.random() * 2 ** 32),
    )
    $('#quantity').value = next.count
    $('#quantity').oninput()
    edit(next, true)
    $('#parts').open = true
  }
  for (const i of sides) {
    const column = document.createElement('div')
    column.innerHTML =
      '<strong>' +
      (i ? 'Right' : 'Left') +
      '</strong><label>Jet<select id="mount' +
      i +
      '"><option>Floor</option><option>Side</option></select></label>'
    $('#hardware').append(column)
    sliders(column, controls.slice(0, 2), i)
    $('#mount' + i).onchange = () => {
      const side = $('#mount' + i).value === 'Side'
      setAngle(i, side, side ? 55 : 4)
      $('#position' + i).value = side ? 14 : 18
      for (const field of ['mount', 'direction', 'position']) modified.add(field + i)
      preview()
    }
  }
}
let nativeScale
export function edit(config, keepScale = false) {
  draft = config
  initial = create(1, { ...config, count: 0 })
  if (!keepScale) nativeScale = initial.scale
  modified.clear()
  const h = initial.layout?.height ?? H
  for (const i of sides) {
    const q = initial.outlets?.[i]
    $('#mount' + i).value = q?.side ? 'Side' : 'Floor'
    $('#position' + i).value = Math.round(100 * (q?.position ?? 27 / W))
    setAngle(i, q?.side, q?.angle ?? 0)
  }
  $('#tabs').replaceChildren()
  $('#pegFields').replaceChildren()
  for (const [i, p] of initial.pegs.entries()) {
    const btn = document.createElement('button')
    btn.textContent = String(i + 1)
    btn.ariaLabel = 'Edit peg ' + (i + 1)
    btn.onclick = () => selectPeg(i)
    $('#tabs').append(btn)
    const fields = document.createElement('div')
    fields.id = 'peg' + i
    $('#pegFields').append(fields)
    sliders(fields, controls.slice(2), i)
    $('#x' + i).value = Math.round((p.x * 100) / W)
    $('#base' + i).value = Math.round((p.base * 100) / h)
    $('#tip' + i).value = Math.round((p.tip * 100) / h)
  }
  for (const [i, button] of [...$('#pegCount').children].entries())
    button.ariaPressed = String(i + 1 === initial.pegs.length)
  selectPeg(0)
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
  if (initial.pegs.some((_, i) => ['x', 'base', 'tip'].some((key) => modified.has(key + i)))) {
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
  const pegs = cfg.pegs ?? initial.pegs
  for (const [i, p] of pegs.entries()) {
    const color = i === selected ? '#bf3b1a' : '#124359'
    html +=
      '<path data-peg="' +
      i +
      '" stroke="' +
      color +
      '" stroke-width="2.6" d="M' +
      p.x +
      ' ' +
      (h - p.tip) +
      ' V' +
      (h - p.base) +
      'm-' +
      8 * initial.scale +
      ' 0h' +
      16 * initial.scale +
      '"/>'
    html +=
      '<text x="' +
      p.x +
      '" y="' +
      (h - p.tip - 4) +
      '" text-anchor="middle" fill="' +
      color +
      '" stroke="none" font-size="9">' +
      (i + 1) +
      '</text>'
    for (const [key, , , , unit] of controls.slice(2))
      $('#' + key + i + 'Val').value = number(key + i) + unit
  }
  for (const i of sides) {
    const q = cfg.outlets?.[i] ?? { x: i ? 133 : 27, y: 0, angle: 0 }
    for (const [key, , , , unit] of controls.slice(0, 2))
      $('#' + key + i + 'Val').value = number(key + i) + unit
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
    pegs.length +
    (pegs.length === 1 ? ' peg' : ' pegs')
  $('#problem').textContent = ''
}
export function check(cfg, seed) {
  const k = cfg.scale ?? 1
  const pegs = cfg.pegs ?? initial.pegs
  const inside = (p, y, r) => {
    const [l, h] = bounds(cfg.layout, y)
    return p.x >= l + r && p.x <= h - r
  }
  if (pegs.some((p, i) => i > 0 && p.x - pegs[i - 1].x < 26 * k))
    throw Error('Move the pegs farther apart.')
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
