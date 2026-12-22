// Fixed-length, permutation-invariant image features. Coordinates are normalized
// to the water chamber frame. Mirror views to share a model across both pumps.
export function encode(frame, flip = false) {
  const {
    rings,
    posts,
    tip,
    tilt = 0,
    pitch = 0,
    nozzles = [27 / 160, 133 / 160],
    base = 41 / 134,
  } = frame
  const values = [tip, base, (flip ? -1 : 1) * tilt, pitch, rings.length / 6]
  for (const s of flip ? [1, 0] : [0, 1]) {
    const sign = s ? -1 : 1
    const here = rings.filter((r) => Number(r.x >= 0.5) === s)
    values.push((0.5 - posts[s]) * sign, (0.5 - nozzles[s]) * sign, here.length / 4)
    for (const y of [0.08, 0.25, 0.42, 0.55, 0.68, 0.85]) {
      for (const x of [-0.16, 0, 0.16]) {
        let sum = 0
        for (const r of here) {
          const dx = sign * (r.x - posts[s]) - x,
            dy = r.y - y
          sum += Math.exp(-65 * (dx * dx + dy * dy))
        }
        values.push(sum)
      }
    }
  }
  return values
}
export function predictMove(model, frame, variable, project = encode) {
  const outputs = [0, 0, 0, 0, 0]
  for (const mirror of [false, true]) {
    let x = project(frame, mirror)
    for (const { weight, bias } of model) {
      x = bias.map((b, k) => {
        const row = weight[k]
        for (let i = 0; i < x.length; i++) b += row[i] * x[i]
        return bias.length === 5 ? b : Math.max(0, b)
      })
    }
    const ids = mirror ? [0, 2, 1, 4, 3] : [0, 1, 2, 3, 4]
    outputs.forEach((_, i) => (outputs[i] += x[ids[i]] / 2))
  }
  const scores = outputs.slice(0, variable ? 5 : 3)
  return { scores, action: scores.indexOf(Math.max(...scores)) }
}
export function loadValues(weights, inputs = 47, hidden = 192) {
  let start = 0
  const layers = [hidden, hidden, 5].map((size) => {
    const weight = Array.from({ length: size }, () => weights.subarray(start, (start += inputs)))
    const bias = Array.from(weights.subarray(start, (start += size)))
    inputs = size
    return { weight, bias }
  })
  if (start !== weights.length) throw Error('Invalid network')
  return layers
}
