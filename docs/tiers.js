// Natural odds in percent. A viewer can also request one tier explicitly.
export const tiers = [
  { id: 'plastic', name: 'Plastic', chance: 45, cost: 1 },
  { id: 'wood', name: 'Wood', chance: 26, cost: 2 },
  { id: 'copper', name: 'Copper', chance: 14, cost: 3 },
  { id: 'silver', name: 'Silver', chance: 8, cost: 4 },
  { id: 'gold', name: 'Gold', chance: 4, cost: 5 },
  { id: 'diamond', name: 'Diamond', chance: 2, cost: 8 },
  { id: 'rainbow', name: 'Rainbow', chance: 0.8, cost: 12 },
  { id: 'monkey', name: 'Spinning Monkey', chance: 0.2, cost: 20 },
]

export function pickTier(seed) {
  let draw = ((seed >>> 0) * 100) / 2 ** 32
  for (const tier of tiers) {
    draw -= tier.chance
    if (draw < 0) return tier.id
  }
  return tiers.at(-1).id
}

const values = ['reward', 'seconds', 'presses', 'landed', 'rings']

export function emptyTally() {
  return Object.fromEntries(
    tiers.map(({ id }) => [
      id,
      { games: 0, wins: 0, reward: 0, seconds: 0, presses: 0, landed: 0, rings: 0 },
    ]),
  )
}

export function validTally(all) {
  if (!all || typeof all !== 'object' || Object.keys(all).length !== tiers.length) return false
  const whole = (n) => Number.isSafeInteger(n) && n >= 0
  return tiers.every(({ id }) => {
    const row = all[id]
    return (
      row &&
      Object.keys(row).length === 7 &&
      [row.games, row.wins, row.presses, row.rings, row.landed].every(whole) &&
      row.wins <= row.games &&
      row.landed <= row.rings &&
      Number.isFinite(row.seconds) &&
      row.seconds >= 0 &&
      Number.isFinite(row.reward)
    )
  })
}

export function tallyResult(all, tier, result) {
  const row = all[tier]
  row.games++
  if (result.won) row.wins++
  for (const key of values) row[key] += result[key]
}
