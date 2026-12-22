// Resume after the last complete start. Compare all players with clean observations.
import { evaluate, loadNet } from './games.js'
import { existsSync, mkdirSync, readFileSync, writeFileSync, renameSync } from 'node:fs'
const root = process.argv[2] || '.local/long'
mkdirSync(root, { recursive: true })
const file = root + '/comparison.json'
const net = loadNet('docs/strategy.bin')
const prior = existsSync(file) ? JSON.parse(readFileSync(file)) : []
const labels = ['neural', 'physics', 'hybrid']
for (let i = prior.length; i < 1000; i++) {
  if (existsSync(root + '/pause')) break
  const trials = labels.map((mode) => evaluate(net, 'test', i, mode))
  prior.push(trials)
  writeFileSync(file + '.tmp', JSON.stringify(prior))
  renameSync(file + '.tmp', file)
  if (prior.length % 10 === 0) console.log(prior.length, new Date().toISOString())
}
for (const [j, label] of labels.entries()) {
  const data = prior.map((row) => row[j])
  for (const kind of [-1, 0, 1, 2]) {
    const rows = data.filter((r) => (r.classic ? -1 : r.kind) === kind)
    if (!rows.length) continue
    const sum = (k) => rows.reduce((s, r) => s + Number(r[k]), 0)
    console.log(
      label,
      ['classic', 'floor', 'mixed', 'sides'][kind + 1],
      rows.length,
      sum('won'),
      sum('seconds') / rows.length,
      sum('presses') / rows.length,
    )
  }
}
