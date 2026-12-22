// The only input to this detector is a 96 × 80 RGB(A) crop. Each pixel
// in the two output maps covers a 4 × 4 square in the original crop.
export function detector(weights) {
  let index = 0,
    channels = 3
  const layers = [16, 32, 48, 48, 32, 2].map((outputs, i) => {
    const stride = i < 2 ? 2 : 1,
      kernel = i < 2 ? 4 : i === 5 ? 1 : 3
    const length = kernel * kernel * channels
    const filters = weights.subarray(index, index + outputs * length)
    index += outputs * length
    const bias = weights.slice(index, index + outputs)
    index += outputs
    const layer = { stride, kernel, channels, filters, bias, length, outputs }
    channels = outputs
    return layer
  })
  if (index !== weights.length) throw Error('Incomplete detector weights')
  return (pixels) => {
    let w = 96,
      h = 80,
      source = new Float32Array(w * h * 3)
    const bpp = pixels.length / (w * h)
    if (bpp !== 3 && bpp !== 4) throw Error('Expected RGB or RGBA crop')
    for (let i = 0; i < w * h; i++)
      for (let c = 0; c < 3; c++) source[3 * i + c] = pixels[bpp * i + c] / 127.5 - 1
    for (const { stride, kernel, channels, filters, bias, length, outputs } of layers) {
      const dest = new Float32Array((w * h * outputs) / (stride * stride))
      let offset = 0
      const patch = new Float32Array(length)
      const pad = kernel > 1 ? 1 : 0
      for (let y = 0; y < h; y += stride)
        for (let x = 0; x < w; x += stride) {
          let t = 0
          for (let v = y - pad; v < y - pad + kernel; v++) {
            for (let u = x - pad; u < x - pad + kernel; u++) {
              const start = (v * w + u) * channels
              if (v < 0 || u < 0 || v >= h || u >= w) {
                patch.fill(0, t, t + channels)
                t += channels
              } else for (let c = 0; c < channels; c++) patch[t++] = source[start + c]
            }
          }
          for (let k = 0; k < outputs; k++) {
            let value = bias[k],
              start = k * length
            for (let j = 0; j < length; j++) value += patch[j] * filters[start + j]
            dest[offset++] = outputs === 2 ? 1 / (1 + Math.exp(-value)) : Math.max(0, value)
          }
        }
      w /= stride
      h /= stride
      source = dest
    }
    return source
  }
}
export function peaks(map, channel, threshold = 0.5) {
  const found = []
  for (let i = 0; i < 480; i++) {
    const score = map[2 * i + channel]
    if (score < threshold) continue
    const x = i % 24,
      y = Math.floor(i / 24)
    let maximum = true
    for (let v = Math.max(0, y - 1); v <= Math.min(19, y + 1); v++)
      for (let u = Math.max(0, x - 1); u <= Math.min(23, x + 1); u++)
        if (map[2 * (v * 24 + u) + channel] > score) maximum = false
    if (maximum) found.push({ x: (x + 0.5) / 24, y: (y + 0.5) / 20, score })
  }
  return found.sort((a, b) => b.score - a.score)
}
