import { create, press, step, fork, HZ, W, H } from './physics.js?v=12'
import { projectY, renderer } from './render.js?v=12'
const $ = (id) => document.getElementById(id)
const draw = renderer($('demo-water'), $('demo-objects'))
const ctx = $('trail').getContext('2d')
const e = create(123)
press(e, 0)
for (let i = 0; i < 0.2 * HZ; i++) step(e)
const capture = fork(e)
const before = capture.rings[1]
const point = (r) => [(ctx.canvas.width * r.x) / W, (ctx.canvas.height * projectY(r.y, r.z)) / H]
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
  const distance = Math.hypot(
    after.x - before.x,
    projectY(after.y, after.z) - projectY(before.y, before.z),
  )
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height)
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

// The preview data ends at the bundled player. The archive continues through
// early stopping, independent of the current run's arena feed.
async function trainingHistory() {
  const response = await fetch('./validation.json?v=13')
  if (!response.ok) return
  const { baseline, validation: preview, archive } = await response.json()
  const validation = preview.concat(archive.laterChecks)
  const selected = validation.findIndex((row) => row.episodes === archive.selectedEpisode)
  const x = (i) => 36 + (i * 313) / (validation.length - 1)
  const y = (wins) => 111 - (wins - 115) * 2.12
  for (const wins of [120, 130, 140, 150, 160]) {
    const text = document.createElementNS('http://www.w3.org/2000/svg', 'text')
    text.setAttribute('x', 0)
    text.setAttribute('y', y(wins) + 4)
    text.textContent = wins
    const line = document.createElementNS(text.namespaceURI, 'path')
    line.setAttribute('d', 'M36 ' + y(wins) + 'H349')
    $('grid').append(text, line)
  }
  $('reference').setAttribute('d', 'M36 ' + y(baseline.wins) + 'H349')
  $('curve').setAttribute('points', validation.map(({ wins }, i) => x(i) + ',' + y(wins)).join(' '))
  const slider = $('checkpoint')
  slider.max = validation.length - 1
  slider.value = selected
  function select() {
    const i = slider.valueAsNumber
    const { episodes, wins, seconds, presses } = validation[i]
    $('steps').textContent = episodes.toLocaleString('en-US')
    slider.setAttribute(
      'aria-valuetext',
      episodes + ' training games, ' + wins + ' wins in 600 trials',
    )
    $('point').setAttribute('cx', x(i))
    $('point').setAttribute('cy', y(wins))
    const row = $('candidate').cells
    row[0].textContent =
      i === selected ? 'PPO · Best' : i === preview.length - 1 ? 'PPO · Demo' : 'PPO'
    row[1].textContent = wins
    row[2].textContent = seconds.toFixed(2) + ' s'
    row[3].textContent = presses.toFixed(2)
  }
  slider.oninput = select
  select()
  $('history').hidden = false
}
trainingHistory().catch(() => {
  $('history').hidden = true
})
