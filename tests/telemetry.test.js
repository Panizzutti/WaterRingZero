import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { handleTelemetry, readActor, readTelemetry } from '../stream/telemetry.js'

const metrics = { games: 600, wins: 144, seconds: 37, presses: 40, score: 19, delayMs: 120 }

async function fixture(t) {
  const dir = await mkdtemp('./.telemetry-')
  t.after(() => rm(dir, { recursive: true, force: true }))
  const history = [0, 2048, 4096].map((episodes) => ({ episodes, ...metrics }))
  const status = {
    episodes: 4224,
    phase: 'training',
    updated: Date.now() / 1000,
    baseline: metrics,
    history,
    best: { ...history[1], file: 'best-2048.bin' },
    settings: { private: true },
  }
  const save = () => writeFile(join(dir, 'status.json'), JSON.stringify(status))
  const request = async (path, method = 'GET') => {
    const res = {
      headers: {},
      setHeader(key, value) {
        this.headers[key] = value
      },
      writeHead(code, headers) {
        this.code = code
        Object.assign(this.headers, headers)
        return this
      },
      end(body) {
        this.body = body
      },
    }
    await handleTelemetry({ method }, res, new URL(path, 'http://localhost'), dir)
    assert.equal(res.headers['Cache-Control'], 'no-store')
    return res
  }
  return { dir, status, save, request }
}

test('the spectator sees the full validation series and only public metrics', async (t) => {
  const { status, save, request } = await fixture(t)
  const expected = structuredClone(status.history)
  status.history[0].private = true
  status.baseline = { ...metrics, private: true }
  await save()
  const res = await request('/arena.json')
  assert.equal(res.code, 200)
  assert.equal(res.headers['Content-Type'], 'application/json')
  assert.deepEqual(JSON.parse(res.body), {
    episodes: 4224,
    phase: 'training',
    updated: status.updated,
    baseline: metrics,
    validation: expected,
    best: expected[1],
  })
  status.updated -= 301
  for (const phase of ['training', 'paused', 'finished']) {
    status.phase = phase
    await save()
    assert.equal(
      JSON.parse((await request('/arena.json')).body).phase,
      phase === 'training' ? 'stale' : phase,
    )
  }
})

test('missing or invalid data cannot appear as live training', async (t) => {
  const { status, save, request } = await fixture(t)
  assert.equal((await request('/arena.json')).code, 503)
  assert.equal((await request('/arena.json', 'POST')).code, 405)
  status.best = null
  await save()
  assert.equal((await request('/arena.json')).code, 503)
  status.best = { ...status.history[1], score: 'private' }
  await save()
  assert.equal((await request('/arena.json')).code, 503)
})

test('only the current selection can be downloaded, with the expected actor size', async (t) => {
  const { dir, status, save, request } = await fixture(t)
  await save()
  const fetchActor = () => request('/arena.bin?episode=2048')
  for (const query of ['', '?episode=../status.json', '?episode=0&episode=2048'])
    assert.equal((await request('/arena.bin' + query)).code, 400)
  assert.equal((await request('/arena.bin?episode=0')).code, 409)
  assert.equal((await fetchActor()).code, 503)
  const weights = Buffer.alloc(424980, 3)
  const path = join(dir, 'best-2048.bin')
  await writeFile(path, weights.subarray(1))
  assert.equal((await fetchActor()).code, 503)
  await writeFile(path, weights)
  const res = await fetchActor()
  assert.equal(res.code, 200)
  assert.equal(res.headers['Content-Type'], 'application/octet-stream')
  assert.deepEqual(res.body, weights)
  const snapshot = await readTelemetry(dir)
  assert.deepEqual(await readActor(snapshot.best.episodes, dir), weights)
  await assert.rejects(readActor(0, dir), /Selection changed/)
  status.best.file = '../private.bin'
  await save()
  assert.equal((await fetchActor()).code, 503)
  status.best = { ...status.history[2], file: 'best-4096.bin' }
  await save()
  assert.equal((await fetchActor()).code, 409)
  await symlink('best-2048.bin', join(dir, status.best.file))
  assert.equal((await request('/arena.bin?episode=4096')).code, 503)
})
