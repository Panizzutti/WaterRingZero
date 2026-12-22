// Fixed playout delay leaves room for GitHub publication and browser polling.
// All counters step through observed trainer writes. Never infer completed games
// from wall time, browser frames or the average rate of earlier batches.
export const delay = 120000
export const source = 'https://raw.githubusercontent.com/Panizzutti/WaterRingZero/arena-data/'

export function liveView(feed, now) {
  const clock = now - delay
  if (
    !Number.isFinite(feed.published) ||
    !feed.validation?.length ||
    !Number.isSafeInteger(feed.episodes) ||
    !Number.isSafeInteger(feed.previousGames) ||
    !Array.isArray(feed.rounds) ||
    !Array.isArray(feed.updates)
  )
    throw Error('Invalid arena feed')
  const buffered = clock <= feed.published && feed.published <= now + 60000
  const tick =
    buffered && (feed.updates.findLast((item) => item.updated * 1000 <= clock) ?? feed.updates[0])
  const stats = tick
    ? {
        ...feed,
        ...tick,
        evaluating: tick.evaluating,
        validation: feed.validation.slice(0, tick.checks),
        recentBatches: feed.recentBatches.filter((item) => item.updated <= tick.updated),
      }
    : feed
  const time = tick ? Math.min(now, Math.max(clock, tick.updated * 1000)) : now
  const stale =
    !buffered || time - stats.updated * 1000 > 300000 || stats.updated * 1000 > time + 60000
  const phase = stale && !['paused', 'finished'].includes(stats.phase) ? 'stale' : stats.phase
  const round = buffered && feed.rounds.findLast((item) => item.startedAt <= clock)
  return {
    stats: { ...stats, phase },
    time,
    round: round && clock - round.startedAt < 49000 ? round : null,
    clock,
  }
}

// GitHub's raw CDN can ignore query parameters for five minutes. Rotate the
// filename once a minute and leave half a minute for the upload to propagate.
export const slotName = (time) => 'minute-' + (Math.floor(time / 60000) % 12) + '.json'
