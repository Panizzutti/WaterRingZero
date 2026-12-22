import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname } from 'node:path'
import { handleQueue, funding, watchTickets } from './stream/queue.js'
import { handleTelemetry } from './stream/telemetry.js'

const channel = process.env.WRZ_CHANNEL === '1' ? await import('./stream/channel.js') : null
const current = channel?.startChannel({ directory: process.env.WRZ_DATA_DIR })

if (current && process.env.WRZ_PUBLISH === '1') {
  const { startPublisher } = await import('./stream/publish.js')
  startPublisher(current)
}

const types = {
  '.html': 'text/html',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.woff2': 'font/woff2',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.json': 'application/json',
  '.bin': 'application/octet-stream',
  '.svg': 'image/svg+xml',
}
const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost')
    const path = url.pathname
    if (path === '/channel.json' || path === '/channel.bin') {
      res.setHeader('Cache-Control', 'no-store')
      if (req.method !== 'GET') return res.writeHead(405, { Allow: 'GET' }).end()
      if (path === '/channel.json') {
        const data = current ? { enabled: true, ...current() } : { enabled: false }
        const tickets = watchTickets(req, res, data)
        return res
          .writeHead(200, { 'Content-Type': 'application/json' })
          .end(JSON.stringify({ ...data, tickets, supportUrl: funding }))
      }
      const episode = url.searchParams.get('episode')
      if (!episode || !/^\d+$/.test(episode)) return res.writeHead(400).end()
      const actor = channel?.channelActor(Number(episode))
      if (!actor) return res.writeHead(409).end()
      return res.writeHead(200, { 'Content-Type': 'application/octet-stream' }).end(actor)
    }
    if (path === '/challenges') return await handleQueue(req, res, url)
    if (path === '/arena.json' || path === '/arena.bin') return await handleTelemetry(req, res, url)
    const file = path === '/' ? 'index.html' : path.slice(1)
    if (!/^(assets\/)?[a-zA-Z0-9_-]+\.[a-z0-9]+$/.test(file)) return res.writeHead(404).end()
    const content = await readFile(new URL('./docs/' + file, import.meta.url))
    res.writeHead(200, { 'Content-Type': types[extname(file)] || 'text/plain' }).end(content)
  } catch {
    res.writeHead(404).end()
  }
})
server.listen(Number(process.env.PORT || 8174), '127.0.0.1', () =>
  console.log(`http://127.0.0.1:${server.address().port}/`),
)
