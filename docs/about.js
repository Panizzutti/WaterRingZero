import { create, press, step, fork, HZ } from './physics.js'
import { renderer } from './render.js'
const $ = (id) => document.getElementById(id)
const draw = renderer($('water'), $('objects'))
const ctx = $('trail').getContext('2d')
const e = create(123)
press(e, 0)
for (let i = 0; i < 0.2 * HZ; i++) step(e)
const capture = fork(e)
const before = capture.rings[1]
const point = (r) => [5 * r.x, 5 * (131 - r.y * 0.955 + r.z * 0.19)]
function update() {
  const ms = Number($('delay').value)
  const frame = fork(capture)
  const ticks = Math.round((ms * HZ) / 1000)
  const path = [point(before)]
  for (let i = 0; i < ticks; i++) {
    step(frame)
    path.push(point(frame.rings[1]))
  }
  draw(frame, 0)
  const after = frame.rings[1]
  const distance = Math.hypot(after.x - before.x, after.y - before.y)
  ctx.clearRect(0, 0, 800, 670)
  ctx.shadowBlur = 6
  ctx.shadowColor = '#103752'
  ctx.strokeStyle = '#fff'
  ctx.lineWidth = 5
  ctx.setLineDash([12, 9])
  ctx.beginPath()
  ctx.arc(...path[0], 42, 0, 2 * Math.PI)
  ctx.stroke()
  ctx.setLineDash([])
  ctx.beginPath()
  for (const p of path) ctx.lineTo(...p)
  ctx.stroke()
  for (const p of [path[0], path.at(-1)]) {
    ctx.fillStyle = '#fff'
    ctx.beginPath()
    ctx.arc(...p, 7, 0, 2 * Math.PI)
    ctx.fill()
  }
  $('ms').textContent = ms + ' ms'
  $('mm').textContent = distance.toFixed(1) + ' mm'
}
$('delay').oninput = update
update()
