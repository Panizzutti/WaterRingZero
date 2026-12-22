import { constants } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const run = process.env.WRZ_RUN || fileURLToPath(new URL('../.local/million/', import.meta.url))
const readOptions = { flag: constants.O_RDONLY | constants.O_NOFOLLOW }
// Three dense layers with biases in the delayed actor.
const actorBytes =
  ((152 + 1) * 256 + (256 + 1) * 256 + (256 + 1) * 5) * Float32Array.BYTES_PER_ELEMENT

function count(n) {
  if (!Number.isSafeInteger(n) || n < 0) throw Error('Invalid count')
  return n
}

function metrics({ games, wins, seconds, presses, score, delayMs }) {
  if (
    !count(games) ||
    count(wins) > games ||
    ![seconds, presses, score, delayMs].every(Number.isFinite)
  )
    throw Error('Invalid metrics')
  return { games, wins, seconds, presses, score, delayMs }
}

function checkpoint(row) {
  return { episodes: count(row.episodes), ...metrics(row) }
}

function snapshot({
  episodes,
  phase,
  updated,
  baseline,
  history,
  best,
  settings,
  evaluating,
  recentBatches,
  reason,
}) {
  if (
    !Number.isFinite(updated) ||
    !history.length ||
    !['training', 'validation', 'testing', 'paused', 'finished'].includes(phase)
  )
    throw Error('Incomplete run')
  if (
    phase !== 'paused' &&
    phase !== 'finished' &&
    (Date.now() / 1000 - updated > 300 || updated > Date.now() / 1000 + 60)
  )
    phase = 'stale'
  return {
    episodes: count(episodes),
    phase,
    updated,
    baseline: metrics(baseline),
    validation: history.map(checkpoint),
    best: checkpoint(best),
    ...(settings?.seedOffset !== undefined && {
      previousGames: count(settings.seedOffset),
      initialEpisode: count(settings.initialEpisode),
      frequency: count(settings.frequency),
      batch: count(settings.batch),
      recentBatches: recentBatches.slice(-50).map(({ episodes, updated }) => {
        if (!Number.isFinite(updated)) throw Error('Invalid timestamp')
        return { episodes: count(episodes), updated }
      }),
    }),
    ...(evaluating && {
      evaluating: { completed: count(evaluating.completed), games: count(evaluating.games) },
    }),
    ...(['plateau', 'cap'].includes(reason) && { reason }),
  }
}

export async function readTelemetry(directory = run) {
  const status = JSON.parse(await readFile(join(directory, 'status.json'), readOptions))
  const data = snapshot(status)
  if (status.best.file !== `best-${data.best.episodes}.bin`) throw Error('Invalid selection')
  return data
}

export async function readActor(episode, directory = run) {
  const { best } = await readTelemetry(directory)
  if (best.episodes !== episode) throw Error('Selection changed')
  return weightsFor(best, directory)
}

async function weightsFor(best, directory) {
  const weights = await readFile(join(directory, `best-${best.episodes}.bin`), readOptions)
  if (weights.length !== actorBytes) throw Error('Invalid actor')
  return weights
}

export async function handleTelemetry(req, res, url, directory = run) {
  res.setHeader('Cache-Control', 'no-store')
  if (req.method !== 'GET') return res.writeHead(405, { Allow: 'GET' }).end()
  const binary = url.pathname === '/arena.bin'
  const requested = url.searchParams.getAll('episode')
  if (binary && (requested.length !== 1 || !/^\d+$/.test(requested[0])))
    return res.writeHead(400).end()
  try {
    const data = await readTelemetry(directory)
    if (!binary)
      return res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(data))

    // A promotion between the two requests requires the browser to refresh its snapshot.
    if (requested[0] !== String(data.best.episodes)) return res.writeHead(409).end()
    const weights = await weightsFor(data.best, directory)
    return res.writeHead(200, { 'Content-Type': 'application/octet-stream' }).end(weights)
  } catch {
    return res.writeHead(503).end()
  }
}
