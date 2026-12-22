import { constants } from 'node:fs'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { challengeConfig } from '../docs/challenge.js'
import { tiers } from '../docs/tiers.js'
import { createTickets } from './tickets.js'

const local = fileURLToPath(new URL('../.local/', import.meta.url))
const limit = 32
const maxBody = 512
const cooldown = 10_000
const costs = new Map(tiers.map(({ id, cost }) => [id, cost]))

function httpsUrl(value) {
  if (!value) return null
  try {
    const url = new URL(value)
    if (url.protocol === 'https:' && !url.username && !url.password) return url.href
  } catch {}
  return null
}

function allowed(req, origin) {
  if (origin) {
    const url = httpsUrl(origin)
    return url && url === new URL(url).origin + '/' && req.headers.origin + '/' === url
  }
  const port = req.socket.localPort
  const suffix = port === 80 ? '' : ':' + port
  const host = req.headers.host
  return (
    (host === '127.0.0.1' + suffix || host === 'localhost' + suffix) &&
    req.headers.origin === 'http://' + host
  )
}

function checked(design) {
  if (design?.kind === 'boss' || design?.kind === 'tier') {
    const { kind, tier, seed } = design
    if (
      Object.keys(design).length !== (kind === 'tier' ? 3 : 2) ||
      (kind === 'tier' && !costs.has(tier)) ||
      !Number.isInteger(seed) ||
      seed < 1 ||
      seed > 0xffffffff
    )
      throw Error('Invalid challenge request')
    return kind === 'tier' ? { kind, tier, seed } : { kind, seed }
  }
  challengeConfig(design)
  const { seed, family, pegs, rings, tilt } = design
  return { seed, family, pegs, rings, tilt }
}

async function restore(file) {
  let text
  try {
    text = await readFile(file, { flag: constants.O_RDONLY | constants.O_NOFOLLOW })
  } catch (error) {
    if (error.code === 'ENOENT') return []
    throw error
  }
  const rows = JSON.parse(text)
  if (!Array.isArray(rows) || rows.length > limit) throw Error('Invalid queue')
  return rows.map(({ id, design }, i) => {
    if (!Number.isSafeInteger(id) || id <= (rows[i - 1]?.id ?? 0)) throw Error('Invalid queue ID')
    return { id, design: checked(design) }
  })
}

export function createQueue({ directory = local, origin, support, now = Date.now } = {}) {
  const file = join(directory, 'challenges.json')
  const supportUrl = httpsUrl(support)
  const { lookup, watchTickets } = createTickets(now, Boolean(httpsUrl(origin)))
  let history,
    writing = false,
    next = 0

  function load() {
    return (history ??= restore(file))
  }

  async function readQueue(after = 0) {
    const items = (await load()).filter((row) => row.id > after)
    return { items: structuredClone(items), supportUrl }
  }

  async function handleQueue(req, res, url) {
    res.setHeader('Cache-Control', 'no-store')
    const reply = (code, body) =>
      res.writeHead(code, { 'Content-Type': 'application/json' }).end(JSON.stringify(body))
    if (req.method === 'GET') {
      const cursor = url.searchParams.getAll('after')
      const after = cursor[0] ?? '0'
      if (cursor.length > 1 || !/^\d+$/.test(after) || !Number.isSafeInteger(Number(after)))
        return res.writeHead(400).end()
      try {
        return reply(200, await readQueue(Number(after)))
      } catch {
        return res.writeHead(503).end()
      }
    }
    if (req.method !== 'POST') return res.writeHead(405, { Allow: 'GET, POST' }).end()
    if (!allowed(req, origin)) return res.writeHead(403).end()
    if (req.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json')
      return res.writeHead(415).end()
    if (Number(req.headers['content-length']) > maxBody) return res.writeHead(413).end()
    let design
    try {
      const chunks = []
      let size = 0
      for await (const chunk of req.iterator({ destroyOnReturn: false })) {
        size += chunk.length
        if (size > maxBody) return res.writeHead(413, { Connection: 'close' }).end()
        chunks.push(chunk)
      }
      design = checked(JSON.parse(Buffer.concat(chunks).toString('utf8')))
    } catch {
      return res.writeHead(400).end()
    }

    const session = design.kind === 'tier' ? lookup(req) : null
    const cost = costs.get(design.tier)
    if (design.kind === 'tier' && (!session || session.tickets < cost))
      return reply(402, { tickets: session?.tickets ?? 0 })

    // One writer, one global cooldown. Debit only after committing the design.
    const wait = next - now()
    if (writing || wait > 0)
      return res.writeHead(429, { 'Retry-After': writing ? 10 : Math.ceil(wait / 1000) }).end()
    writing = true
    try {
      const items = await load()
      const id = (items.at(-1)?.id ?? 0) + 1
      if (!Number.isSafeInteger(id)) throw Error('Queue full')
      const updated = [...items, { id, design }].slice(-limit)
      await mkdir(directory, { recursive: true })
      await writeFile(file + '.tmp', JSON.stringify(updated), {
        flag: constants.O_CREAT | constants.O_TRUNC | constants.O_WRONLY | constants.O_NOFOLLOW,
        mode: 0o600,
      })
      await rename(file + '.tmp', file)
      history = Promise.resolve(updated)
      next = now() + cooldown
      if (session) {
        session.tickets -= cost
        return reply(201, { id, tickets: session.tickets })
      }
      return reply(201, { id })
    } catch {
      return res.writeHead(503).end()
    } finally {
      writing = false
    }
  }

  return { handleQueue, readQueue, watchTickets }
}

export const funding = httpsUrl(process.env.WRZ_SUPPORT_URL)

export const { handleQueue, readQueue, watchTickets } = createQueue({
  directory: process.env.WRZ_DATA_DIR,
  origin: process.env.WRZ_ORIGIN,
  support: funding,
})
