import { episode } from './roll.js'
import { existsSync, readFileSync, writeFileSync, mkdirSync, renameSync } from 'node:fs'
const root = process.argv[2] || '.local/long',
  shard = Number(process.argv[3])
mkdirSync(root, { recursive: true })
const file = root + '/paired-' + shard + '.json'
if ([0, 1, 2, 3].includes(shard)) {
  const logs = existsSync(file) ? JSON.parse(readFileSync(file)) : []
  for (let k = logs.length; k < 250; k++) {
    const i = 4 * k + shard
    const pair = ['ideal', 'noise', 'camera'].map(
      (mode) => episode('test', i, null, false, mode).summary,
    )
    logs.push(pair)
    if (k % 10 === 9) {
      writeFileSync(file + '.tmp', JSON.stringify(logs))
      renameSync(file + '.tmp', file)
    }
  }
} else {
  const rows = [0, 1, 2, 3].flatMap((i) =>
    JSON.parse(readFileSync(root + '/paired-' + i + '.json')),
  )
  if (new Set(rows.map((r) => r[0].seed)).size !== 1000) throw Error('Missing starts')
  const result = {}
  for (const [j, key] of ['ideal', 'noise', 'camera'].entries()) {
    const data = rows.map((r) => r[j])
    const sum = (f) => data.reduce((s, r) => s + f(r), 0)
    const avg = (f) => Number((sum(f) / data.length).toFixed(2))
    result[key] = {
      games: data.length,
      wins: sum((r) => Number(r.won)),
      seconds: avg((r) => r.seconds),
      presses: avg((r) => r.presses),
      delayMs: avg((r) => r.delayMs),
      missing: avg((r) => r.missing),
      fraction: avg((r) => r.landed / r.rings),
    }
  }
  result.byJet = {}
  for (const [k, name] of ['Classic', 'Floor', 'Mixed', 'Sides'].entries()) {
    const group = rows.filter(([r]) => (r.classic ? 0 : r.kind + 1) === k)
    result.byJet[name] = { games: group.length }
    for (const [j, key] of ['ideal', 'noise', 'camera'].entries())
      result.byJet[name][key] = group.filter((r) => r[j].won).length
  }
  writeFileSync(root + '/paired.json', JSON.stringify(result, null, 2) + '\n')
  console.log(result)
}
