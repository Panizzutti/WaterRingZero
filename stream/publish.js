// The public site reads this feed without a connection to the training host.
// Only the sanitized telemetry, generated tank specs and selected actor leave it.
import { execFile } from 'node:child_process'
import { mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { readActor, readTelemetry } from './telemetry.js'
import { slotName } from '../docs/live.js'
import { tiers } from '../docs/tiers.js'

const branch = 'refs/heads/arena-data'
const repository = 'git@github.com:Panizzutti/WaterRingZero.git'
const directory = fileURLToPath(new URL('../.local/arena-feed.git', import.meta.url))

// An independent bare repository with no working tree or shared index.
// Construct each commit from a short list of in-memory blobs. A push can
// only advance the feed branch, including during retries and after a reboot.
export function gitFeed(cwd = directory, remote = repository) {
  function git(args, input) {
    return new Promise((resolve, reject) => {
      const proc = execFile(
        'git',
        args,
        {
          cwd,
          timeout: 30000,
          env: {
            ...process.env,
            GIT_TERMINAL_PROMPT: '0',
            GIT_SSH_COMMAND: 'ssh -o BatchMode=yes -o ConnectTimeout=10',
          },
        },
        (error, stdout) => (error ? reject(error) : resolve(stdout.trim())),
      )
      proc.stdin.on('error', () => {})
      proc.stdin.end(input)
    })
  }
  let parent
  const assets = new Map()
  const blob = (input) => git(['hash-object', '-w', '--stdin'], input)
  return async (data, weights) => {
    const version = data.initialEpisode + data.best.episodes
    if (!Number.isSafeInteger(version) || version <= 0 || weights.length !== 424980)
      throw Error('Invalid public player')
    if (parent === undefined) {
      await mkdir(cwd, { recursive: true })
      await git(['init', '--bare', '-b', 'arena-data', '.'])
      const exists = await git(['ls-remote', '--heads', remote, branch])
      if (exists) {
        await git(['fetch', '--no-tags', remote, branch])
        const tip = await git(['rev-parse', 'FETCH_HEAD'])
        const tree = await git(['ls-tree', tip])
        for (const line of tree.split('\n')) {
          const match = /^100644 blob ([a-f0-9]{40})\t(actor-\d+\.bin|minute-\d+\.json)$/.exec(line)
          if (match) assets.set(match[2], match[1])
        }
        parent = tip
      } else parent = ''
    }
    const filename = 'actor-' + version + '.bin'
    const hash = await blob(weights)
    if (assets.has(filename) && assets.get(filename) !== hash)
      throw Error('Refusing to overwrite an existing player')
    assets.set(filename, hash)
    const latest = await blob(JSON.stringify(data))
    const ended = ['paused', 'stale', 'finished'].includes(data.phase)
    for (let i = 0; i < 12; i++) {
      const slot = slotName(i * 60000)
      if (ended || !assets.has(slot) || slot === slotName(data.published)) assets.set(slot, latest)
    }
    const files = [['feed.json', latest], ...assets]
    const tree = await git(
      ['mktree'],
      files.map(([name, id]) => '100644 blob ' + id + '\t' + name + '\n').join(''),
    )
    const commit = await git([
      '-c',
      'user.name=WaterRingZero',
      '-c',
      'user.email=28750199+Panizzutti@users.noreply.github.com',
      'commit-tree',
      tree,
      ...(parent ? ['-p', parent] : []),
      '-m',
      'Arena · ' + (data.previousGames + data.episodes) + ' training games',
    ])
    try {
      await git(['push', remote, commit + ':' + branch])
    } catch (error) {
      // A timeout may have happened after the remote accepted the commit.
      parent = undefined
      throw error
    }
    parent = commit
    await git(['update-ref', branch, commit])
  }
}

export function publicRound({ round, startedAt, tier, episode, spec }) {
  // Custom layouts and the ticket queue stay on the local server.
  if (
    !['Classic', 'Shuffle', 'Challenge'].includes(spec.type) ||
    ![round, startedAt, episode, spec.seed, spec.pegs].every(Number.isSafeInteger) ||
    !tiers.some((t) => t.id === tier) ||
    typeof spec.family !== 'string' ||
    typeof spec.title !== 'string'
  )
    return null
  const { seed, family, pegs, title, type } = spec
  return {
    round,
    startedAt,
    tier,
    episode,
    spec: { seed, family, pegs, title, type, variable: true, classic: type === 'Classic' },
  }
}

export function startPublisher(channel, send = gitFeed()) {
  let rounds = [],
    updates = [],
    saved,
    nextSend = 0
  async function check() {
    try {
      const now = Date.now()
      const current = channel()
      if (rounds.at(-1)?.startedAt !== current.startedAt) {
        const round = publicRound(current)
        if (round) rounds = [...rounds.slice(-29), round]
      }
      const data = await readTelemetry()
      if (!data.initialEpisode) throw Error('Expected a continuation run')
      if (updates.at(-1)?.updated !== data.updated) {
        const { episodes, updated, phase, evaluating } = data
        updates = [
          ...updates.slice(-49),
          { episodes, updated, phase, evaluating, checks: data.validation.length },
        ]
      }
      const key = data.updated + '/' + data.phase
      if (now < nextSend || (key === saved && ['stale', 'finished', 'paused'].includes(data.phase)))
        return
      nextSend = (Math.floor(now / 60000) + 1) * 60000
      const weights = await readActor(data.best.episodes)
      await send({ ...data, published: now, rounds, updates }, weights)
      saved = key
      console.log(
        new Date().toISOString(),
        'Published',
        data.previousGames + data.episodes,
        data.phase,
      )
    } catch (e) {
      nextSend = Date.now() + 15000
      console.error(new Date().toISOString(), 'Feed retry:', e.message.slice(0, 200))
    } finally {
      setTimeout(check, 3000).unref()
    }
  }
  check()
}
