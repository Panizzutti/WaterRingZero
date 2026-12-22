import { tracked } from '../robot/tracked.js'
import { readFileSync } from 'node:fs'
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
await mkdir('.local', { recursive: true })
const b = await chromium.launch({ channel: 'chrome' })
const url = process.argv[2] || 'http://127.0.0.1:8174/'
try {
  const p = await b.newPage({
    viewport: { width: 393, height: 852 },
    isMobile: true,
    hasTouch: true,
  })
  p.setDefaultTimeout(15000)
  const errors = []
  p.on('pageerror', (e) => {
    errors.push(String(e))
    console.log(e)
  })
  const tap = (id) => p.locator('#' + id).tap()
  const shot = (id) => p.screenshot({ path: '.local/' + id + '.png' })
  await p.goto(url + '?v=7&pegs=5')
  await p.locator('#stage[data-pegs="5"]').waitFor()
  await shot('five')
  await tap('agent')
  await p.locator('#finish:not([hidden])').waitFor({ timeout: 20000 })
  console.log(await p.locator('#elapsed').textContent(), await p.locator('#total').textContent())
  await tap('reset')
  for (const n of [1, 3, 4, 2, 5]) {
    await tap('options')
    await p
      .locator('#pegCount button')
      .nth(n - 1)
      .tap()
    assert.deepEqual(await p.locator('#hardware strong').allTextContents(), ['Left', 'Right'])
    assert.equal(await p.locator('#preview [data-peg]').count(), n)
    await p
      .locator('#tabs button')
      .nth(n - 1)
      .tap()
    await p.locator('#tip' + (n - 1)).fill('67')
    if (n === 5) {
      await p.locator('#parts').evaluate((el) => el.scrollIntoView({ block: 'start' }))
      await shot('peg-editor')
      await p.locator('#quantity').fill('6')
      await tap('library summary')
      await p.locator('#nickname').fill('Toy A')
      await tap('saveToy')
      const dl = p.waitForEvent('download')
      await tap('exportToy')
      const profile = JSON.parse(readFileSync(await (await dl).path()))
      assert.equal(profile.pegs.length, 5)
      assert.equal(typeof tracked(profile), 'function')
      assert.match(await p.locator('#savedStatus').textContent(), /Saved Toy A/)
    }
    await tap('apply')
    await p.locator('#stage[data-pegs="' + n + '"]').waitFor()
    if (n === 1) await shot('single')
    await tap('left')
  }
  await tap('classic')
  await p.goto(url + '?v=7')
  await p.locator('#stage[data-pegs="2"]').waitFor()
  await tap('options')
  await tap('library summary')
  await p.locator('#saved').selectOption({ label: 'Toy A' })
  await tap('apply')
  await p.locator('#stage[data-pegs="5"]').waitFor()
  await tap('training')
  await tap('plain')
  await p.waitForFunction(() => document.querySelector('#hint').textContent.includes('Policy ·'))
  await tap('left')
  await tap('agent')
  await p.waitForFunction(() => document.querySelector('#hint').textContent.includes('Planner ·'))
  await p.locator('#links a[href="#camera"]').tap()
  await tap('example-cover')
  await p.waitForFunction(() => document.querySelector('#status').textContent.includes('yellow'))
  await p.locator('#calibration').selectOption({ label: 'Toy A' })
  await tap('move')
  assert.match(await p.locator('#action').textContent(), /5 pegs/)
  await tap('pegs')
  const box = await p.locator('#view').boundingBox()
  for (const x of [0.15, 0.5, 0.85])
    await p.locator('#view').tap({ position: { x: box.width * x, y: box.height * 0.38 } })
  assert.match(await p.locator('#status').textContent(), /5 peg/)
  await tap('move')
  await p.waitForFunction(() =>
    /^(Left|Right|Wait)/.test(document.querySelector('#action').textContent),
  )
  assert.deepEqual(errors, [])
  console.log('1–5 targets, editor, save, load and both players passed')
} finally {
  await b.close()
}
