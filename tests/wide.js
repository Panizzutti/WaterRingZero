import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
await mkdir('.local', { recursive: true })
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const p = await browser.newPage({
    viewport: { width: 393, height: 852 },
    hasTouch: true,
    isMobile: true,
  })
  const errors = []
  p.on('pageerror', (e) => {
    errors.push(String(e))
    console.log(e)
  })
  p.on('response', (r) => {
    if (r.status() >= 400) {
      errors.push(r.url())
      console.log(r.url())
    }
  })
  await p.goto((process.argv[2] || 'http://127.0.0.1:8174/') + '?v=7&toy=wide')
  await p.waitForFunction(() => document.querySelector('#target').textContent === '/ 3')
  const tap = (id) => p.locator('#' + id).tap()
  const shot = (id) => p.screenshot({ path: '.local/' + id + '.png' })
  await shot('wide')
  await p.setViewportSize({ width: 852, height: 393 })
  await p.locator('#links a[href="#play"]').tap()
  const tank = await p.locator('#tank').boundingBox(),
    pump = await p.locator('#left').boundingBox()
  assert(pump.x + pump.width < tank.x)
  assert(
    await p.evaluate(
      () =>
        document.querySelector('#training').getBoundingClientRect().bottom <= innerHeight &&
        document.querySelector('#toy').getBoundingClientRect().bottom <= innerHeight,
    ),
  )
  await shot('landscape')
  await p.setViewportSize({ width: 393, height: 852 })
  await tap('training')
  await tap('physics')
  await p.waitForTimeout(1400)
  await shot('jet')
  await p.waitForSelector('#finish:not([hidden])', { timeout: 20000 })
  console.log(await p.locator('#elapsed').textContent(), await p.locator('#total').textContent())
  await tap('options')
  await p.locator('#currents').check()
  await tap('parts summary')
  await p.locator('#preview').evaluate((el) => el.scrollIntoView({ block: 'start' }))
  await shot('editor')
  await p.locator('#mount1').selectOption({ label: 'Floor' })
  assert.equal(await p.locator('#direction1').inputValue(), '4')
  await p.locator('#mount1').selectOption({ label: 'Side' })
  assert.equal(await p.locator('#direction1').inputValue(), '55')
  await p.locator('#mount1').selectOption({ label: 'Floor' })
  for (const [id, value] of [
    ['position0', '24'],
    ['direction0', '74'],
    ['direction1', '18'],
    ['x0', '32'],
    ['base0', '32'],
    ['tip1', '69'],
    ['quantity', '8'],
    ['roll', '40'],
  ]) {
    if (id === 'tip1') await p.locator('#tabs button').nth(1).tap()
    await p.locator('#' + id).fill(value)
  }
  await tap('apply')
  await p.locator('#settings').waitFor({ state: 'hidden', timeout: 3000 })
  assert.equal(await p.locator('#target').textContent(), '/ 8')
  await shot('custom')
  await tap('options')
  assert.equal(await p.locator('#direction0').inputValue(), '74')
  assert.equal(await p.locator('#mount1').inputValue(), 'Floor')
  await tap('apply')
  await tap('training')
  await tap('physics')
  await p.waitForFunction(() => document.querySelector('#hint').textContent.includes('Physics ·'))
  await tap('left')
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
