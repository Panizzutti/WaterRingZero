import { constants, readFileSync } from 'node:fs'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { makeBoss, makeDirector, makeRound } from '../docs/arena-engine.js'
import { challengeConfig } from '../docs/challenge.js'
import { loadActor } from '../docs/delayed.js'
import { HZ } from '../docs/physics.js'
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
    const { best } = await readTelemetry(run)
    if (best.episodes) return actor(best.episodes, await readActor(best.episodes, run))
  } catch {
    // Missing, incomplete or concurrently replaced checkpoint. Retry next round.
  }
  return fallback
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
  if (design.kind === 'boss') {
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
      let game
      try {
        game = makeRound(model, submittedSpec(id, design))
      } catch {
        // A chamber that cannot fit all the rings must not block later toys.
        continue
      }
      // Commit the ID before publishing. A reboot during playback won't put
      // this viewer back at the front of the queue.
      await mkdir(directory, { recursive: true })
      await writeFile(file + '.tmp', JSON.stringify(id), {
        flag: constants.O_CREAT | constants.O_TRUNC | constants.O_WRONLY | constants.O_NOFOLLOW,
        mode: 0o600,
      })
      await rename(file + '.tmp', file)
      return game
    }
  } catch {
    // Never replay the queue from zero on a corrupt or unwritable cursor.
  }
  return null
}

// One simulation per server, independent of the number of connected clients.
// The first round is available synchronously using the bundled checkpoint.
export function startChannel({
  directory = local,
  run,
  queue = readQueue,
  now = Date.now,
  schedule = setTimeout,
  seed = now(),
} = {}) {
  if (channel) return channel
  const next = makeDirector(seed)
  const fallback = actor(0, readFileSync(new URL('../docs/ppo.bin', import.meta.url)))
  let game = makeRound(fallback.model, next())
  let round = 1,
    startedAt = now(),
    recent = [],
    previousDirector,
    timer
  pinned = fallback

  function getNow() {
    return { round, spec: game.spec, startedAt, serverTime: now(), episode: pinned.episode, recent }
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
        recent = [
          ...recent.slice(-19),
          {
            round,
            won: env.won,
            presses,
            reward,
            seconds: env.tick / HZ,
            type: spec.type,
            landed: env.count,
            rings: env.rings.length,
          },
        ]
      }
      wait = Math.ceil((game.env.tick * 1000) / HZ) + 3000 - elapsed
      if (wait <= 0) {
        const selected = await selectedActor(run, fallback)
        if (channel !== getNow) return
        let upcoming
        if (game.spec.type !== 'Viewer' && game.spec.type !== 'Boss') {
          previousDirector = game
          upcoming = await viewerRound(selected.model, directory, queue)
        }
        if (channel !== getNow) return
        game = upcoming ?? makeRound(selected.model, next(previousDirector))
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
