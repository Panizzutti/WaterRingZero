import { HZ } from './physics.js'
// Carry the fractional tick forward. Browser refresh rate only affects display.
export function makeClock(tick) {
  let then = null,
    credit = 0
  return (now) => {
    if (now === null) {
      then = null
      return 0
    }
    const dt = then === null ? 0 : Math.max(0, now - then)
    then = now
    credit += dt * HZ
    while (credit >= 1000 - 1e-7) {
      tick()
      credit -= 1000
    }
    return dt / 1000
  }
}
