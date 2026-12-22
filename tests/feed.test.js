import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { gitFeed, publicRound } from '../stream/publish.js'
import { readTelemetry } from '../stream/telemetry.js'

async function fixture(t) {
  await mkdir('.local', { recursive: true })
  const dir = await mkdtemp(resolve('.local/feed-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const check = {
    games: 600,
    wins: 140,
    seconds: 39,
    presses: 41,
    score: 19,
    delayMs: 120,
    private: true,
    episodes: 0,
  }
  const updated = Date.now() / 1000
  const status = {
    episodes: 128,
    phase: 'training',
    updated,
    history: [check],
    baseline: check,
    best: { ...check, file: 'best-0.bin' },
    settings: {
      initialEpisode: 67584,
      seedOffset: 92160,
      frequency: 2048,
      batch: 128,
      private: true,
    },
    recentBatches: [{ updated, episodes: 128, private: true }],
    evaluating: { completed: 96, games: 600, private: true },
  }
  await writeFile(join(dir, 'status.json'), JSON.stringify(status))
  const data = await readTelemetry(dir)
  return { dir, data }
}

test('the continuation exposes numeric progress with no private fields or viewer designs', async (t) => {
  const { data } = await fixture(t)
  assert.equal(data.previousGames + data.episodes, 92288)
  assert.equal(data.initialEpisode + data.best.episodes, 67584)
  assert.equal(data.recentBatches[0].episodes, 128)
  assert.deepEqual(data.evaluating, { completed: 96, games: 600 })
  assert.doesNotMatch(JSON.stringify(data), /private|file|\.bin/)
  const round = {
    round: 1,
    startedAt: Date.now(),
    tier: 'gold',
    episode: 0,
    spec: { seed: 15, pegs: 2, type: 'Classic', family: 'Classic', title: 'Lagoon', private: true },
    private: true,
  }
  assert.doesNotMatch(JSON.stringify(publicRound(round)), /private/)
  round.spec.type = 'Viewer'
  assert.equal(publicRound(round), null)
})

test('the isolated feed advances after restart, pins immutable models and leaves main untouched', async (t) => {
  const { dir, data } = await fixture(t)
  data.published = Date.now()
  const remote = join(dir, 'test.git')
  const git = (...args) => execFileSync('git', args, { cwd: dir, encoding: 'utf8' }).trim()
  git('init', '--bare', '-b', 'main', remote)
  const actor = Buffer.alloc(424980, 1)
  await gitFeed(join(dir, 'one'), remote)(data, actor)
  const sender = gitFeed(join(dir, 'two'), remote)
  await assert.rejects(sender(data, Buffer.alloc(424980)), /overwrite/)
  data.episodes += 128
  await sender(data, actor)
  const check = (...args) => git('--git-dir', remote, ...args)
  assert.equal(check('branch', '--list'), 'arena-data')
  assert.equal(check('rev-list', '--count', 'arena-data'), '2')
  const files = check('ls-tree', '--name-only', 'arena-data').split('\n')
  assert.equal(files.length, 14)
  assert.ok(files.every((name) => /^(actor-67584\.bin|feed\.json|minute-\d+\.json)$/.test(name)))
  assert.deepEqual(JSON.parse(check('show', 'arena-data:feed.json')), data)
})

import { liveView, slotName, delay } from '../docs/live.js'

test('the delayed feed never invents training between saved batches or counts validation', async (t) => {
  const { data } = await fixture(t)
  const time = Date.now()
  const tick = (ago, episodes, phase = 'training') => ({
    updated: (time - ago) / 1000,
    episodes,
    checks: 1,
    phase,
  })
  const feed = {
    ...data,
    published: time,
    episodes: 256,
    updates: [
      tick(60000, 128),
      tick(40000, 256),
      { ...tick(30000, 256, 'validation'), evaluating: { completed: 192, games: 600 } },
    ],
    rounds: [
      { startedAt: time - 50000, round: 12 },
      { startedAt: time - 25000, round: 13 },
    ],
  }
  const view = (ago) => liveView(feed, time + delay - ago)
  assert.equal(view(45000).stats.episodes, 128)
  assert.equal(view(40001).stats.episodes, 128)
  assert.equal(view(40000).stats.episodes, 256)
  assert.equal(view(40000).stats.evaluating, undefined)
  assert.equal(view(30000).stats.evaluating.completed, 192)
  assert.equal(view(30000).round.round, 12)
  assert.equal(view(1000).round.round, 13)
  assert.equal(view(-1000).round, null)
  assert.equal(view(-1000).stats.phase, 'stale')
  for (const phase of ['paused', 'finished']) {
    feed.phase = phase
    assert.equal(view(-1000).stats.phase, phase)
    assert.equal(view(-1000).stats.episodes, 256)
  }
  assert.equal(
    liveView({ ...feed, phase: 'training', published: time + 62000 }, time).stats.phase,
    'stale',
  )
  assert.throws(() => liveView({ ...feed, validation: [] }, time))
  assert.equal(new Set(Array.from({ length: 12 }, (_, i) => slotName(time + i * 60000))).size, 12)
})
