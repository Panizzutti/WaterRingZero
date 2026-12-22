const $ = (selector) => document.querySelector(selector)
const names = {
  spring: 'Clear water',
  lagoon: 'Lagoon',
  reef: 'Coral reef',
  duck: 'Duck & cover',
  space: 'Purrbit',
  sushi: 'Sushi on the run',
}

export function scenes(store, pause) {
  const panel = $('#gallery'),
    art = $('#art'),
    roll = $('#rollArt')
  let linked = new URL(location.href).searchParams.get('scene')
  let selected = store('scene'),
    objectURL,
    layout
  if (!Object.hasOwn(names, selected)) selected = 'spring'
  roll.checked = store('rollArt') === 'true'

  function draw() {
    const file = selected === 'photo' ? objectURL : 'assets/' + selected + '.jpg'
    const tank = $('#tank')
    tank.style.backgroundImage = 'url("' + file + '")'
    tank.style.backgroundSize =
      selected === 'spring'
        ? '100% var(--water-height,112%)'
        : selected === 'photo'
          ? 'cover'
          : '100% 100%'
    $('#stage').dataset.scene = selected
    for (const b of $('#scenes').children) b.ariaPressed = String(b.dataset.scene === selected)
    // Fit the painted insert inside the shoulders of a shaped tank, with
    // a soft bleed beyond the print so the glass stays filled to the rim.
    art.hidden = !layout || ['spring', 'reef', 'lagoon', 'photo'].includes(selected)
    if (!art.hidden) {
      const h = layout.height
      let left = 0,
        right = 160
      for (const y of [h * 0.15, h * 0.86])
        for (const w of layout.walls) {
          if (Math.abs(w.nx) < 1e-5) continue
          const bound = (w.offset - w.ny * y) / w.nx
          if (w.nx > 0) left = Math.max(left, bound)
          else right = Math.min(right, bound)
        }
      art.style.inset = [
        ((134 - h) * 100) / 134 + '%',
        ((160 - right) * 100) / 160 + '%',
        0,
        (left * 100) / 160 + '%',
      ].join(' ')
      art.style.backgroundImage = tank.style.backgroundImage
    }
    tank.classList.toggle('bleed', !art.hidden)
  }
  function select(key) {
    selected = key
    if (key !== 'photo') store('scene', key)
    draw()
  }
  for (const [key, name] of Object.entries(names)) {
    const b = document.createElement('button')
    b.dataset.scene = key
    b.innerHTML = '<img alt="" src="assets/' + key + '.jpg">' + name
    b.onclick = () => {
      select(key)
      panel.close()
    }
    $('#scenes').append(b)
  }
  roll.onchange = () => store('rollArt', String(roll.checked))
  $('#paint').onclick = () => {
    pause()
    panel.showModal()
  }
  $('#galleryClose').onclick = () => panel.close()
  $('#localPhoto').onchange = async (e) => {
    const file = e.target.files[0]
    if (!file) return
    const src = URL.createObjectURL(file)
    const img = new Image()
    img.src = src
    try {
      await img.decode()
      if (objectURL) URL.revokeObjectURL(objectURL)
      objectURL = src
      roll.checked = false
      roll.onchange()
      select('photo')
      panel.close()
      $('#photoError').textContent = ''
    } catch {
      URL.revokeObjectURL(src)
      $('#photoError').textContent = 'Choose a readable photo.'
    }
    e.target.value = ''
  }
  return (shape, newRound) => {
    layout = shape
    if (Object.hasOwn(names, linked)) {
      selected = linked
      linked = null
      draw()
    } else if (newRound && roll.checked) {
      const choices = Object.keys(names).filter((k) => k !== selected)
      select(choices[Math.floor(Math.random() * choices.length)])
    } else draw()
  }
}
