import { constants, readFileSync } from 'node:fs'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { makeBoss, makeDirector, makeRound } from '../docs/arena-engine.js'
import { challengeConfig } from '../docs/challenge.js'
import { loadActor } from '../docs/delayed.js'
import { HZ, random } from '../docs/physics.js'
import { emptyTally, pickTier, tallyResult, tiers, validTally } from '../docs/tiers.js?v=11'
import { readQueue } from './queue.js'
import { readActor, readTelemetry } from './telemetry.js'

const local = fileURLToPath(new URL('../.local/', import.meta.url))
let channel, pinned

// Keep the bytes alive even if the trainer promotes a new model and removes
// the old file while a spectator is connecting.
export function channelActor(episode) {
  if (!pinned?.episode || String(episode) !== String(pinned.episode)) return null
  return pinned.bytes
}

function actor(episode, bytes) {
  const weights = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 4)
  if (!weights.every(Number.isFinite)) throw Error('Invalid policy')
  return { episode, bytes, model: loadActor(weights) }
}

async function selectedActor(run, fallback) {
  try {
    const { best, initialEpisode = 0 } = await readTelemetry(run)
    const version = initialEpisode + best.episodes
    if (version) return actor(version, await readActor(best.episodes, run))
  } catch {
    // Missing, incomplete or concurrently replaced checkpoint. Retry next round.
  }
  return fallback
}

async function saveJson(file, data) {
  const text = JSON.stringify(data)
  await mkdir(dirname(file), { recursive: true })
  await writeFile(file + '.tmp', text, {
    flag: constants.O_CREAT | constants.O_TRUNC | constants.O_WRONLY | constants.O_NOFOLLOW,
    mode: 0o600,
  })
  await rename(file + '.tmp', file)
  return text
}

function tallyText(file) {
  try {
    return readFileSync(file, { flag: constants.O_RDONLY | constants.O_NOFOLLOW, encoding: 'utf8' })
  } catch (error) {
    if (error.code === 'ENOENT') return null
    throw error
  }
}

function openTally(directory) {
  const file = join(directory, 'arena-tally.json')
  let totals = emptyTally()
  let saved
  try {
    const text = tallyText(file)
    if (text !== null) {
      const restored = JSON.parse(text)
      if (!validTally(restored)) throw Error('Invalid arena tally')
      totals = restored
    }
    saved = text
  } catch {
    // Keep an unreadable tally intact and count this session in memory.
  }
  return {
    get totals() {
      return totals
    },
    async record(result) {
      totals = structuredClone(totals)
      tallyResult(totals, result.tier, result)
      if (saved === undefined) return
      try {
        // Never replace a file changed externally while the server was live.
        if (tallyText(file) !== saved) return
        saved = await saveJson(file, totals)
      } catch {
        // A later successful save includes games from the outage.
      }
    },
  }
}

async function cursor(file) {
  try {
    const id = JSON.parse(await readFile(file, { flag: constants.O_RDONLY | constants.O_NOFOLLOW }))
    if (!Number.isSafeInteger(id) || id < 0) throw Error('Invalid channel cursor')
    return id
  } catch (error) {
    if (error.code === 'ENOENT') return 0
    throw error
  }
}

function submittedSpec(id, design) {
  if (design.kind === 'boss' || design.kind === 'tier') {
    const spec = makeBoss(design.seed)
    return { ...spec, title: spec.title + ' #' + id }
  }
  return {
    seed: design.seed,
    family: design.family,
    pegs: design.pegs,
    variable: true,
    classic: false,
    title: 'Viewer #' + id,
    type: 'Viewer',
    config: challengeConfig(design),
  }
}

async function viewerRound(model, directory, queue) {
  const file = join(directory, 'channel-cursor.json')
  try {
    const after = await cursor(file)
    const { items } = await queue(after)
    for (const { id, design } of items) {
      if (!Number.isSafeInteger(id) || id <= after) continue
      const requestedTier = design.kind === 'tier' ? design.tier : null
      if (design.kind === 'tier' && !tiers.some((t) => t.id === requestedTier)) continue
      let game
      try {
        game = makeRound(model, submittedSpec(id, design))
      } catch {
        // A chamber that cannot fit all the rings must not block later toys.
        continue
      }
      // Commit the ID before publishing. A reboot during playback won't put
      // this viewer back at the front of the queue.
      await saveJson(file, id)
      return { game, requestedTier }
    }
  } catch {
    // Never replay the queue from zero on a corrupt or unwritable cursor.
  }
  return null
}

// One simulation per server, independent of the number of connected clients.
// The first round is available synchronously using the bundled checkpoint.
export function startChannel({
  directory = process.env.WRZ_DATA_DIR || local,
  run,
  queue = readQueue,
  now = Date.now,
  schedule = setTimeout,
  seed = now(),
} = {}) {
  if (channel) return channel
  const next = makeDirector(seed)
  const tally = openTally(directory)
  // Draw from a separate stream every round, including requested tiers. A
  // request changes neither the next draw nor the director's physics seeds.
  const rolls = random(seed ^ 0x74696572)
  const drawTier = () => pickTier(Math.floor(rolls() * 2 ** 32))
  const fallback = actor(0, readFileSync(new URL('../docs/ppo.bin', import.meta.url)))
  let game = makeRound(fallback.model, next())
  let round = 1,
    tier = drawTier(),
    startedAt = now(),
    recent = [],
    previousDirector,
    timer
  pinned = fallback

  function getNow() {
    return {
      round,
      spec: game.spec,
      startedAt,
      serverTime: now(),
      episode: pinned.episode,
      recent,
      tier,
      tally: tally.totals,
    }
  }
  getNow.stop = () => {
    if (channel !== getNow) return
    clearTimeout(timer)
    channel = pinned = null
  }

  async function update() {
    if (channel !== getNow) return
    const elapsed = now() - startedAt
    const due = Math.floor((elapsed * HZ) / 1000)
    // Bound a single batch if the Mac has been asleep or busy training.
    const target = Math.min(due, game.env.tick + HZ / 2)
    while (!game.done && game.env.tick < target) game.step()
    let wait = game.env.tick < due ? 0 : 50
    if (game.done) {
      if (recent.at(-1)?.round !== round) {
        const { env, spec, presses, reward } = game
        const result = {
          round,
          tier,
          won: env.won,
          presses,
          reward,
          seconds: env.tick / HZ,
          type: spec.type,
          landed: env.count,
          rings: env.rings.length,
        }
        recent = [...recent.slice(-19), result]
        await tally.record(result)
        if (channel !== getNow) return
      }
      wait = startedAt + Math.ceil((game.env.tick * 1000) / HZ) + 3000 - now()
      if (wait <= 0) {
        const selected = await selectedActor(run, fallback)
        if (channel !== getNow) return
        let upcoming
        if (game.spec.type !== 'Viewer' && game.spec.type !== 'Boss') {
          previousDirector = game
          upcoming = await viewerRound(selected.model, directory, queue)
        }
        if (channel !== getNow) return
        game = upcoming?.game ?? makeRound(selected.model, next(previousDirector))
        const rolled = drawTier()
        tier = upcoming?.requestedTier ?? rolled
        pinned = selected
        round++
        startedAt = now()
        wait = 50
      }
    }
    timer = schedule(update, wait)
    timer?.unref?.()
  }

  channel = getNow
  timer = schedule(update, 50)
  timer?.unref?.()
  return getNow
}
