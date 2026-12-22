import { createInterface } from 'node:readline'
import { adapter } from './adapter.js'
const act = adapter(process.argv[2])
for await (const line of createInterface({ input: process.stdin })) {
  try {
    console.log(JSON.stringify(act(JSON.parse(line))))
  } catch {
    console.log(JSON.stringify({ left: 0, right: 0, reason: 'invalid frame' }))
  }
}
