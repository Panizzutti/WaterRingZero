import test from 'node:test'
import assert from 'node:assert/strict'
import { tiers, pickTier, emptyTally, tallyResult, validTally } from '../docs/tiers.js'

test('rarities are strictly decreasing and sum to 100% including the monkey', () => {
  let odds = 0
  for (const [i, t] of tiers.entries()) {
    if (i > 0) assert(t.chance < tiers[i - 1].chance && t.cost > tiers[i - 1].cost)
    const value = (p) => Math.floor((p / 100) * 2 ** 32)
    assert.equal(pickTier(value(odds + 0.0001)), t.id)
    odds += t.chance
    assert.equal(pickTier(value(odds - 0.0001)), t.id)
  }
  assert.equal(odds, 100)
  assert.equal(pickTier(0xffffffff), 'monkey')
})

test('win and loss metrics only update the played tier', () => {
  const counts = emptyTally()
  const record = { won: true, seconds: 20.3, presses: 12, landed: 6, rings: 6, reward: 4.7 }
  tallyResult(counts, 'gold', record)
  tallyResult(counts, 'gold', { ...record, won: false, seconds: 45, landed: 4, reward: -0.5 })
  assert.deepEqual(counts.gold, {
    games: 2,
    wins: 1,
    seconds: 65.3,
    presses: 24,
    landed: 10,
    rings: 12,
    reward: 4.2,
  })
  assert.equal(counts.monkey.games, 0)
  assert(validTally(counts))
  counts.gold.wins = 4
  assert(!validTally(counts))
})
