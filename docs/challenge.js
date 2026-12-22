import { create } from './physics.js?v=12'
import { capacity, shapes, shuffle } from './layout.js?v=7'

// Only the seed and four bounded controls cross the network. All collision
// geometry, forces and material parameters are rebuilt by the simulator.
export function challengeConfig(design) {
  const within = (n, lo, hi) => Number.isInteger(n) && n >= lo && n <= hi
  if (
    !design ||
    typeof design !== 'object' ||
    Array.isArray(design) ||
    Object.keys(design).sort().join(',') !== 'family,pegs,rings,seed,tilt' ||
    !shapes.includes(design.family) ||
    !within(design.seed, 1, 0xffffffff) ||
    !within(design.tilt, -25, 25) ||
    !within(design.pegs, 1, 5) ||
    !within(design.rings, 2, 12)
  )
    throw Error('Invalid challenge')
  const config = shuffle(design.seed, design.family, design.pegs)
  if (design.rings > capacity(config.pegs, config.scale))
    throw Error('Too many rings for these pegs')
  const trial = { ...config, tilt: (Math.PI * design.tilt) / 180, count: design.rings }
  create(design.seed, trial) // Reject layouts the initial rings cannot fit inside.
  return trial
}
