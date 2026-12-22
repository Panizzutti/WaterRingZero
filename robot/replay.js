import { createInterface } from 'node:readline'
import { adapter } from './adapter.js'
import { readFileSync } from 'node:fs'
import { loadActor } from '../docs/delayed.js'
function candidate(file) {
  const bytes = readFileSync(file)
  const weights = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 4)
  if (bytes.byteLength % 4 || !weights.every(Number.isFinite)) throw Error('Invalid candidate')
  return loadActor(weights)
}
const act = process.argv[3]
  ? (await import('./tracked.js')).tracked(
      JSON.parse(readFileSync(process.argv[3], 'utf8')),
      process.argv[2],
      process.argv[4] ? candidate(process.argv[4]) : null,
    )
  : adapter(process.argv[2])
for await (const line of createInterface({ input: process.stdin })) {
  try {
    console.log(JSON.stringify(act(JSON.parse(line))))
  } catch {
    console.log(JSON.stringify({ left: 0, right: 0, reason: 'invalid frame' }))
  }
}
