import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname } from 'node:path'
const types = {
  '.html': 'text/html',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.woff2': 'font/woff2',
  '.jpg': 'image/jpeg',
  '.json': 'application/json',
  '.bin': 'application/octet-stream',
  '.svg': 'image/svg+xml',
}
createServer(async (req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname
  try {
    const file = path === '/' ? 'index.html' : path.slice(1)
    if (!/^(assets\/)?[a-zA-Z0-9_-]+\.[a-z0-9]+$/.test(file)) throw Error()
    const content = await readFile(new URL('./docs/' + file, import.meta.url))
    res.writeHead(200, { 'Content-Type': types[extname(file)] || 'text/plain' }).end(content)
  } catch {
    res.writeHead(404).end()
  }
}).listen(8174, '127.0.0.1', () => console.log('http://127.0.0.1:8174/'))
