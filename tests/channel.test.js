import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { channelActor, startChannel } from '../stream/channel.js'
import { createQueue } from '../stream/queue.js'
import { makeBoss, makeDirector, makeRound } from '../docs/arena-engine.js'
import { loadActor } from '../docs/delayed.js'
import { HZ } from '../docs/physics.js'
import { challengeConfig } from '../docs/challenge.js'

const design = { seed: 1, family: 'Dome', pegs: 2, rings: 3, tilt: -8 }
const epoch = 1_800_000_000_000

// Use the real simulator and file readers. Jump the server clock forward
// without having to leave a test running for several minutes.
async function fixture(t) {
  const directory = await mkdtemp('./.channel-')
  t.after(() => rm(directory, { recursive: true, force: true }))
  const save = (name, data) => writeFile(join(directory, name), JSON.stringify(data))
  let time = epoch,
    pending
  const start = () => {
    const getNow = startChannel({
      directory,
      run: directory,
      queue: createQueue({ directory }).readQueue,
      seed: 0,
      now: () => time,
      schedule(task, delay) {
        pending = { task, at: time + delay }
      },
    })
    t.after(getNow.stop)
    return getNow
  }
  async function advance(ms) {
    time += ms
    while (pending && pending.at <= time) {
      const { task } = pending
      pending = null
      await task()
    }
  }
  async function promote(episodes, bytes) {
    const metrics = { games: 12, wins: 3, seconds: 37, presses: 55, score: 18, delayMs: 120 }
    const best = { ...metrics, episodes, file: 'best-' + episodes + '.bin' }
    await writeFile(join(directory, best.file), bytes)
    await save('status.json', {
      phase: 'finished',
      episodes,
      updated: epoch / 1000,
      baseline: metrics,
      history: [best],
      best,
    })
  }
  return { start, advance, directory, save, promote }
}

test('one shared clock follows actual wins, timeouts and the three-second intermission', async (t) => {
  const { start, advance } = await fixture(t)
  const getNow = start()
  assert.equal(getNow, startChannel())
  assert.deepEqual(getNow(), {
    round: 1,
    spec: makeDirector(0)(),
    startedAt: epoch,
    serverTime: epoch,
    episode: 0,
    recent: [],
  })
  assert.equal(channelActor(0), null)
  const model = loadActor(new Float32Array((await readFile('docs/ppo.bin')).buffer))
  for (let i = 1; i <= 2; i++) {
    const spec = JSON.parse(JSON.stringify(getNow().spec))
    const replay = makeRound(model, spec)
    while (!replay.done) replay.step()
    const duration = Math.ceil((replay.env.tick * 1000) / HZ)
    const end = getNow().startedAt + duration
    await advance(duration)
    const recent = getNow().recent
    assert.equal(recent.length, i)
    assert.deepEqual(recent.at(-1), {
      round: i,
      won: replay.env.won,
      presses: replay.presses,
      reward: replay.reward,
      seconds: replay.env.tick / HZ,
      type: spec.type,
      landed: replay.env.count,
      rings: replay.env.rings.length,
    })
    await advance(2999)
    assert.equal(getNow().round, i)
    assert.equal(getNow().serverTime, end + 2999)
    await advance(1)
    assert.equal(getNow().round, i + 1)
    assert.equal(getNow().startedAt, end + 3000)
    assert.equal(getNow().recent.length, i)
  }
})

test('viewers alternate with director rounds and survive restart without repeats', async (t) => {
  const { start, advance, save } = await fixture(t)
  await save(
    'challenges.json',
    [10, 11, 12].map((id) => ({ id, design })),
  )
  const getNow = start()
  await advance(48000)
  const spec = getNow().spec
  assert.equal(spec.type, 'Viewer')
  assert.equal(spec.title, 'Viewer #10')
  assert.deepEqual(spec.config, challengeConfig(design))
  await advance(48000)
  assert.equal(getNow().spec.type, 'Shuffle')
  await advance(48000)
  assert.equal(getNow().spec.title, 'Viewer #11')
  getNow.stop()
  const resumed = start()
  await advance(48000)
  assert.equal(resumed().spec.title, 'Viewer #12')
})

test('boss requests share the viewer queue and history contains only 20 result summaries', async (t) => {
  const { start, advance, save } = await fixture(t)
  const seed = 0xffffffff
  await save('challenges.json', [
    { id: 8, design: { kind: 'boss', seed } },
    { id: 9, design },
  ])
  const getNow = start()
  await advance(48000)
  const boss = makeBoss(seed)
  assert.deepEqual(getNow().spec, { ...boss, title: boss.title + ' #8' })
  await advance(48000)
  assert.equal(getNow().spec.type, 'Shuffle')
  assert.equal(getNow().recent.at(-1).type, 'Boss')
  await advance(48000)
  assert.equal(getNow().spec.title, 'Viewer #9')
  while (getNow().round < 23) await advance(48000)
  const { recent } = getNow()
  assert.deepEqual(
    recent.map((r) => r.round),
    Array.from({ length: 20 }, (_, i) => i + 3),
  )
  assert.equal(recent[1].type, 'Viewer')
  for (const row of recent) {
    assert.equal(
      Object.keys(row).sort().join(','),
      'landed,presses,reward,rings,round,seconds,type,won',
    )
    assert(Number.isFinite(row.reward))
  }
})

test('the actor stays pinned across promotions and never serves a malformed model', async (t) => {
  const { start, advance, promote, directory } = await fixture(t)
  const bundled = await readFile('docs/ppo.bin')
  const getNow = start()
  await promote(128, bundled)
  await advance(48000)
  assert.equal(getNow().episode, 128)
  const other = Buffer.alloc(bundled.length)
  await promote(256, other)
  await rm(join(directory, 'best-128.bin'))
  assert.equal(getNow().episode, 128)
  assert.deepEqual(channelActor(128), bundled)
  assert.equal(channelActor(256), null)
  await advance(48000)
  assert.equal(getNow().episode, 256)
  assert.deepEqual(channelActor('256'), other)
  assert.equal(channelActor(128), null)
  other.writeFloatLE(NaN, 0)
  await promote(512, other)
  await advance(48000)
  assert.equal(getNow().episode, 0)
  assert.equal(channelActor(512), null)
  assert.equal(channelActor(256), null)
})

test('a damaged cursor stops queue consumption without interrupting the show', async (t) => {
  const { start, advance, save } = await fixture(t)
  await save('challenges.json', [{ id: 1, design }])
  await save('channel-cursor.json', -1)
  const getNow = start()
  await advance(48000)
  assert.equal(getNow().round, 2)
  assert.equal(getNow().spec.type, 'Shuffle')
  await save('channel-cursor.json', 0)
  await advance(48000)
  assert.equal(getNow().spec.title, 'Viewer #1')
})
