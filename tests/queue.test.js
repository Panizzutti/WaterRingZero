import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { createQueue } from '../stream/queue.js'

const design = { seed: 1, family: 'Dome', pegs: 1, rings: 2, tilt: 0 }

async function fixture(t, options = {}) {
  const directory = await mkdtemp('./.queue-')
  t.after(() => rm(directory, { recursive: true, force: true }))
  let time = 0
  const queue = createQueue({ ...options, directory, now: () => time })
  async function send(method, path, body, headers = {}) {
    const req = Readable.from(body ? [Buffer.from(body)] : [])
    req.method = method
    req.socket = { localPort: 8174 }
    req.headers = {
      host: '127.0.0.1:8174',
      origin: 'http://127.0.0.1:8174',
      'content-type': 'application/json',
      ...headers,
    }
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
      end(data) {
        if (data) this.body = JSON.parse(data)
      },
    }
    await queue.handleQueue(req, res, new URL(path, 'http://localhost'))
    assert.equal(res.headers['Cache-Control'], 'no-store')
    return res
  }
  const post = (item = design, headers) =>
    send('POST', '/challenges', JSON.stringify(item), headers)
  return { directory, queue, send, post, advance: (ms = 10_000) => (time += ms) }
}

function viewer(queue) {
  const headers = {}
  let cookie
  const response = {
    setHeader(name, value) {
      assert.equal(name, 'Set-Cookie')
      cookie = value
      headers.cookie = value.split(';')[0]
    },
  }
  return {
    headers,
    get cookie() {
      return cookie
    },
    poll(round, completed) {
      const recent = completed ? [{ round: completed }] : []
      return queue.watchTickets({ headers }, response, { enabled: !!round, round, recent })
    },
  }
}

test('challenge readers keep independent cursors across eviction and restart', async (t) => {
  const { directory, queue, send, post, advance } = await fixture(t)
  assert.deepEqual(await queue.readQueue(), { items: [], supportUrl: null })
  for (let id = 1; id <= 34; id++) {
    const response = await post({ ...design, tilt: (id % 10) - 5 })
    assert.equal(response.code, 201)
    assert.deepEqual(response.body, { id })
    advance()
  }
  const all = await queue.readQueue()
  assert.equal(all.items.length, 32)
  assert.equal(all.items[0].id, 3)
  const page = await send('GET', '/challenges?after=32')
  assert.deepEqual(page.body.items, all.items.slice(-2))
  assert.deepEqual(await queue.readQueue(32), page.body)
  assert.deepEqual(await createQueue({ directory }).readQueue(), all)
  assert.equal((await send('GET', '/challenges?after=-1')).code, 400)
})

test('global cooldown admits one simultaneous write, then expires', async (t) => {
  const { queue, post, advance } = await fixture(t)
  const pair = await Promise.all([post(), post()])
  assert.deepEqual(pair.map((r) => r.code).sort(), [201, 429])
  const retry = await post()
  assert.equal(retry.code, 429)
  assert.equal(retry.headers['Retry-After'], 10)
  advance()
  assert.deepEqual((await post()).body, { id: 2 })
  assert.equal((await queue.readQueue()).items.length, 2)
})

test('boss seeds share the regular queue, cooldown and restart history', async (t) => {
  const { directory, post, send, advance } = await fixture(t)
  const first = { kind: 'boss', seed: 1 }
  const last = { kind: 'boss', seed: 0xffffffff }
  assert.equal((await post(first)).code, 201)
  assert.equal((await post()).code, 429)
  advance()
  assert.equal((await post()).code, 201)
  advance()
  assert.deepEqual((await post(last)).body, { id: 3 })
  const items = [first, design, last].map((design, i) => ({ id: i + 1, design }))
  assert.deepEqual((await send('GET', '/challenges')).body.items, items)
  assert.deepEqual((await createQueue({ directory }).readQueue(1)).items, items.slice(1))
})

test('boss requests require only the tag and one nonzero uint32 seed', async (t) => {
  const { queue, post } = await fixture(t)
  for (const seed of [undefined, null, false, '1', 0, -1, 1.5, 0x100000000])
    assert.equal((await post({ kind: 'boss', seed })).code, 400)
  assert.equal((await post({ kind: 'boss', seed: 1, tilt: 0 })).code, 400)
  assert.equal((await post({ kind: 'boss', ...design })).code, 400)
  assert.equal((await post({ kind: 'other', seed: 1 })).code, 400)
  assert.deepEqual((await queue.readQueue()).items, [])
})

const gold = { kind: 'tier', tier: 'gold', seed: 0xffffffff }

test('tickets require two polls in one shared round plus a confirmed finish', async (t) => {
  const { queue, advance } = await fixture(t)
  const a = viewer(queue)
  assert.equal(a.poll(), null)
  assert.equal(a.cookie, undefined)
  assert.equal(a.poll(1), 5)
  assert.match(a.cookie, /HttpOnly; SameSite=Strict/)
  advance(4999)
  assert.equal(a.poll(1), 5)
  advance(1)
  assert.equal(a.poll(2, 1), 5)
  advance(5000)
  assert.equal(a.poll(2, 1), 5)
  assert.equal(a.poll(2, 2), 6)
  assert.equal(a.poll(2, 2), 6)
  assert.equal(a.poll(3, 2), 6)
  advance(5000)
  assert.equal(a.poll(3, 2), 6)
  assert.equal(a.poll(4, 3), 7)
  assert.equal(viewer(queue).poll(4, 3), 5)
  advance(24 * 60 * 60 * 1000)
  assert.equal(a.poll(5, 4), 5)
})

test('a late viewer cannot earn during the results pause and inactive sessions are evicted', async (t) => {
  const { queue, advance } = await fixture(t)
  const old = viewer(queue)
  const active = viewer(queue)
  assert.equal(old.poll(1, 1), 5)
  advance()
  assert.equal(old.poll(1, 1), 5)
  active.poll(2)
  const first = old.cookie
  const second = active.cookie
  for (let i = 0; i < 4095; i++) viewer(queue).poll(2)
  active.poll(2)
  old.poll(2)
  assert.equal(active.cookie, second)
  assert.notEqual(old.cookie, first)
})

test('the queue enforces public tier prices without storing viewer tokens', async (t) => {
  const { directory, queue, post, advance } = await fixture(t)
  const a = viewer(queue)
  a.poll(1)
  const missing = await post(gold)
  assert.equal(missing.code, 402)
  assert.deepEqual(missing.body, { tickets: 0 })
  const denied = await post({ ...gold, tier: 'monkey' }, a.headers)
  assert.equal(denied.code, 402)
  assert.deepEqual(denied.body, { tickets: 5 })
  const accepted = await post(gold, a.headers)
  assert.equal(accepted.code, 201)
  assert.deepEqual(accepted.body, { id: 1, tickets: 0 })
  advance()
  assert.equal((await post(gold, a.headers)).code, 402)
  const items = [{ id: 1, design: gold }]
  assert.deepEqual(JSON.parse(await readFile(join(directory, 'challenges.json'))), items)
  assert.deepEqual((await createQueue({ directory }).readQueue()).items, items)
  assert.deepEqual((await post({ kind: 'boss', seed: 1 }, a.headers)).body, { id: 2 })
  advance()
  assert.deepEqual((await post(design, a.headers)).body, { id: 3 })
  assert.equal(a.poll(1, 1), 1)
  const plastic = { ...gold, tier: 'plastic', seed: 1 }
  assert.equal((await post(plastic, a.headers)).code, 429)
  advance()
  assert.deepEqual((await post(plastic, a.headers)).body, { id: 4, tickets: 0 })
})

test('tier selection rejects hidden fields, invalid IDs and malformed seeds', async (t) => {
  const { post, queue } = await fixture(t)
  const a = viewer(queue)
  a.poll(1)
  for (const tier of ['Gold', 'unknown', '__proto__', null, undefined])
    assert.equal((await post({ ...gold, tier }, a.headers)).code, 400)
  for (const seed of [0, -1, 1.5, '2', 0x100000000])
    assert.equal((await post({ ...gold, seed }, a.headers)).code, 400)
  assert.equal((await post({ ...gold, cost: 0 }, a.headers)).code, 400)
  assert.equal(a.poll(1), 5)
})

test('failed persistence leaves tickets intact and proxy sessions use Secure cookies', async (t) => {
  const origin = 'https://arena.example'
  const { queue, directory, post } = await fixture(t, { origin })
  const a = viewer(queue)
  a.poll(1)
  assert.match(a.cookie, /; Secure/)
  await mkdir(join(directory, 'challenges.json.tmp'))
  assert.equal((await post(gold, { ...a.headers, origin })).code, 503)
  assert.equal(a.poll(1), 5)
})

test('only same-origin, bounded JSON designs accepted, no free text or excess rings', async (t) => {
  const { send, post, queue } = await fixture(t, { support: 'http://example.org' })
  for (const origin of [undefined, 'null', 'https://other.example', 'http://localhost:8174'])
    assert.equal((await post(design, { origin })).code, 403)
  assert.equal((await post(design, { host: 'evil', origin: 'http://evil' })).code, 403)
  assert.equal((await post(design, { 'content-type': 'text/plain' })).code, 415)
  assert.equal((await send('POST', '/challenges', 'x'.repeat(513))).code, 413)
  assert.equal((await send('POST', '/challenges', '{')).code, 400)
  for (const values of [
    { seed: 0 },
    { tilt: 1.5 },
    { name: 'someone' },
    { rings: 12 },
    { family: 'unlisted' },
  ])
    assert.equal((await post({ ...design, ...values })).code, 400)
  assert.deepEqual(await queue.readQueue(), { items: [], supportUrl: null })
})

test('a configured HTTPS origin gates submissions, and HTTPS support links are public', async (t) => {
  const origin = 'https://arena.example'
  const support = 'https://donate.example/fund'
  const { post, send } = await fixture(t, { origin, support })
  assert.equal((await post()).code, 403)
  assert.equal((await post(design, { origin: origin + '.invalid' })).code, 403)
  assert.equal((await post(design, { origin })).code, 201)
  assert.deepEqual((await send('GET', '/challenges')).body, {
    items: [{ id: 1, design }],
    supportUrl: support,
  })
})

test('a malformed queue on disk is preserved and unavailable', async (t) => {
  const { directory, send, post } = await fixture(t)
  await writeFile(join(directory, 'challenges.json'), '[{"id":1,"design":null}]')
  assert.equal((await send('GET', '/challenges')).code, 503)
  assert.equal((await post()).code, 503)
})
