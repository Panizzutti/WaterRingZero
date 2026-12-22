import { photoProjection } from './projection.js?v=7'
import { listToys } from './profiles.js?v=7'
import { neuralPlayer } from './planner.js?v=7'
import { loadStrategy } from './strategy.js?v=7'
import readout from './readout.js?v=7'
import { detector, peaks } from './detect.js?v=4'
import { loadValues, predictMove } from './features.js?v=4'
import { controller } from './policy.js?v=4'
import fixed from './fixed.js?v=4'
import variable from './variable.js?v=4'

const $ = (s) => document.querySelector('#camera-panel ' + s)
const video = $('video'),
  view = $('#view'),
  ctx = view.getContext('2d'),
  status = $('#status')
const frame = document.createElement('canvas'),
  sample = document.createElement('canvas')
sample.width = 96
sample.height = 80
const sampleCtx = sample.getContext('2d', { willReadFrequently: true })
let stream,
  model,
  box,
  origin,
  rings = [],
  posts = [],
  tool = 'rings',
  revision = 0
let sourceID = 0
let opening = false
function stop() {
  opening = false
  sourceID++
  stream?.getTracks().forEach((t) => t.stop())
  stream = null
  video.srcObject = null
  video.hidden = true
  view.hidden = false
  $('#live').textContent = 'Open camera'
  $('#close-camera').hidden = true
  $('#edit').hidden = !box
  $('#example-cover').hidden = !!box
  $('#demo').hidden = !box
}
window.addEventListener('pagehide', stop)
function closeCamera() {
  if (stream || opening) {
    stop()
    status.textContent = 'Camera closed.'
  }
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) closeCamera()
})
new IntersectionObserver(([entry]) => {
  if (!entry.isIntersecting) closeCamera()
}).observe($('#photo-preview'))
function show() {
  ctx.drawImage(frame, ...box, 0, 0, view.width, view.height)
  for (const p of [...rings, ...posts]) {
    const x = p.x * view.width,
      y = p.y * view.height
    ctx.beginPath()
    if (posts.includes(p)) ctx.rect(x - 8, y - 8, 16, 16)
    else ctx.arc(x, y, 10, 0, Math.PI * 2)
    ctx.lineWidth = 6
    ctx.strokeStyle = '#092a43'
    ctx.stroke()
    ctx.lineWidth = 3
    ctx.strokeStyle = posts.includes(p) ? '#5ffaff' : '#ffdd43'
    ctx.stroke()
  }
  $('#action').textContent = ''
  status.textContent = rings.length + ' rings (yellow) · ' + posts.length + ' peg tips (cyan)'
}
function choose(next) {
  tool = next
  view.classList.toggle('cropping', tool === 'crop')
  for (const id of ['rings', 'pegs', 'crop']) $('#' + id).ariaPressed = String(tool === id)
  $('#guide').textContent =
    next === 'crop'
      ? 'Drag a box around the water chamber to detect again.'
      : 'Tap to add or remove ' +
        (next === 'rings' ? 'a ring.' : 'a peg tip.') +
        ' Check the markers before asking for a move.'
}
async function scan() {
  const rev = ++revision
  choose('rings')
  view.height = Math.max(40, Math.min(850, Math.round((view.width * box[3]) / box[2])))
  rings = []
  posts = []
  show()
  $('#edit').hidden = false
  status.textContent = 'Looking for rings and peg tips…'
  try {
    if (!model) {
      const res = await fetch('detector.bin?v=7')
      if (!res.ok) throw Error()
      model = detector(new Float32Array(await res.arrayBuffer()))
    }
    if (rev !== revision) return
    // Area averaging avoids aliasing detailed artwork into false ring detections.
    sample.width = 96 * 6
    sample.height = 80 * 6
    sampleCtx.drawImage(frame, ...box, 0, 0, sample.width, sample.height)
    const raw = sampleCtx.getImageData(0, 0, sample.width, sample.height).data
    const rgb = new Float32Array(96 * 80 * 3)
    for (let y = 0; y < sample.height; y++)
      for (let x = 0; x < sample.width; x++) {
        const i = (y * sample.width + x) * 4,
          j = (Math.floor(y / 6) * 96 + Math.floor(x / 6)) * 3
        for (let c = 0; c < 3; c++) rgb[j + c] += raw[i + c] / 36
      }
    const map = model(rgb)
    rings = peaks(map, 0)
    posts = peaks(map, 1).slice(0, 5)
    show()
  } catch {
    status.textContent = 'Detector unavailable. Tap to mark rings and peg tips.'
  }
}
function capture(image, w, h) {
  const scale = Math.min(1, 1400 / Math.max(w, h))
  frame.width = Math.max(1, Math.round(w * scale))
  frame.height = Math.max(1, Math.round(h * scale))
  frame.getContext('2d').drawImage(image, 0, 0, frame.width, frame.height)
  stop()
  $('#example-cover').hidden = true
  $('#demo').hidden = false
  $('#restore').click()
}
$('#restore').onclick = () => {
  box = [0, 0, frame.width, frame.height]
  scan()
}
$('#live').onclick = async () => {
  if (stream) {
    if (video.videoWidth) capture(video, video.videoWidth, video.videoHeight)
    return
  }
  revision++
  opening = true
  $('#photo-preview').scrollIntoView({ block: 'center' })
  $('#close-camera').hidden = false
  const id = ++sourceID
  try {
    const media = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' } },
      audio: false,
    })
    if (id !== sourceID) {
      media.getTracks().forEach((t) => t.stop())
      return
    }
    opening = false
    $('#example-cover').hidden = true
    $('#demo').hidden = false
    stream = media
    video.srcObject = media
    video.hidden = false
    view.hidden = true
    $('#edit').hidden = true
    await video.play()
    if (id !== sourceID) return
    $('#live').textContent = 'Capture'
    status.textContent = 'Capture the whole tank, then crop to its edges.'
  } catch {
    if (id === sourceID) {
      stop()
      status.textContent = 'Camera unavailable. Try a photo instead.'
    }
  }
}
async function load(url) {
  stop()
  const id = sourceID
  const image = new Image()
  image.src = url
  try {
    await image.decode()
    if (id === sourceID) capture(image, image.naturalWidth, image.naturalHeight)
  } catch {
    status.textContent = 'Choose a readable photo.'
  }
}
$('#choose-photo').onclick = () => $('#file').click()
$('#close-camera').onclick = closeCamera
$('#file').onchange = async (e) => {
  const file = e.target.files[0]
  if (!file) return
  const url = URL.createObjectURL(file)
  try {
    await load(url)
  } finally {
    URL.revokeObjectURL(url)
    e.target.value = ''
  }
}
$('#example-cover').onclick = $('#demo').onclick = () => load('assets/example.jpg')
for (const id of ['crop', 'rings', 'pegs']) $('#' + id).onclick = () => choose(id)
function point(e) {
  const r = view.getBoundingClientRect()
  return {
    x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)),
    y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)),
  }
}
view.onpointerdown = (e) => {
  if (!box) return
  view.setPointerCapture(e.pointerId)
  origin = point(e)
}
view.onpointermove = (e) => {
  if (!origin || tool !== 'crop') return
  const p = point(e)
  show()
  ctx.strokeStyle = 'white'
  ctx.lineWidth = 3
  ctx.strokeRect(
    origin.x * view.width,
    origin.y * view.height,
    (p.x - origin.x) * view.width,
    (p.y - origin.y) * view.height,
  )
}
view.onpointercancel = () => {
  origin = null
}
view.onpointerup = (e) => {
  if (!origin) return
  const p = point(e),
    a = origin
  origin = null
  if (tool === 'crop') {
    const [x, y, w, h] = box,
      dx = Math.abs(a.x - p.x),
      dy = Math.abs(a.y - p.y)
    if (dx > 0.1 && dy > 0.1) {
      box = [x + Math.min(a.x, p.x) * w, y + Math.min(a.y, p.y) * h, w * dx, h * dy]
      scan()
    } else show()
    return
  }
  revision++
  const list = tool === 'rings' ? rings : posts
  const distance = (q) => Math.hypot((q.x - p.x) * view.width, (q.y - p.y) * view.height)
  list.sort((a, b) => distance(a) - distance(b))
  if (list.length && distance(list[0]) < 21) list.shift()
  else if (list !== posts || list.length < 5) list.push(p)
  else {
    status.textContent = 'Tap a cyan square to remove it first.'
    return
  }
  show()
}
let values, network
let suggestion = 0
let profiles = listToys($('#calibration'))
window.addEventListener('toysaved', () => {
  const selected = $('#calibration').selectedIndex
  profiles = listToys($('#calibration'))
  $('#calibration').selectedIndex = selected
})
$('#calibration').onchange = () => {
  suggestion++
  $('#selector').selectedIndex = 0
  $('#action').textContent = ''
}
$('#strength').onchange = $('#selector').onchange = () => {
  suggestion++
  if ($('#selector').selectedIndex !== 0) $('#calibration').selectedIndex = 0
  $('#action').textContent = ''
}
$('#move').onclick = async () => {
  const version = ++suggestion
  const id = revision
  const text = $('#action')
  const adjustable = $('#strength').selectedIndex === 1
  if ($('#selector').selectedIndex === 0) {
    try {
      const data = photoProjection(
        rings,
        posts,
        view.width / view.height,
        profiles[$('#calibration').selectedIndex - 1]?.config,
      )
      network ??= loadStrategy(
        new Float32Array(await (await fetch('strategy.bin?v=7')).arrayBuffer()),
      )
      if (version !== suggestion || id !== revision) return
      const a = neuralPlayer(adjustable, network, readout)(data)
      text.textContent = a
        ? (a.side ? 'Right' : 'Left') + ' · ' + Math.round(a.power * 100) + '% power'
        : 'Wait and check again'
    } catch (error) {
      text.textContent = error.message
    }
    return
  }
  if (posts.length !== 2 || !rings.length) {
    text.textContent = 'Choose the 1–5 pegs model or mark two tips and the rings.'
    return
  }
  posts.sort((a, b) => a.x - b.x)
  const obs = {
    rings: rings.map((p) => ({ x: p.x, y: 1 - p.y })),
    posts: posts.map((p) => p.x),
    tip: 1 - (posts[0].y + posts[1].y) / 2,
  }
  if ($('#selector').selectedIndex === 1) {
    try {
      values ??= loadValues(new Float32Array(await (await fetch('values.bin?v=4')).arrayBuffer()))
      if (version !== suggestion || id !== revision) return
      const { action } = predictMove(values, obs, adjustable)
      text.textContent = action
        ? (action % 2 ? 'Left' : 'Right') + ' · ' + (action > 2 ? 70 : 100) + '% power'
        : 'Wait and check again'
    } catch {
      text.textContent = 'Model unavailable. Try the other policy.'
    }
    return
  }
  const policy = controller(adjustable ? variable : fixed, () => 0.5, { singleStroke: true })
  const [left, right] = policy(obs)
  text.textContent =
    left || right
      ? (left ? 'Left' : 'Right') + ' · ' + Math.round((left || right) * 100) + '% power'
      : 'Wait and check again'
}
