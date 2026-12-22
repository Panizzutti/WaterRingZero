import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
})
const base = process.argv[2] || 'http://127.0.0.1:8174/'
try {
  const p = await browser.newPage({
    viewport: { width: 393, height: 852 },
    hasTouch: true,
    isMobile: true,
  })
  const errors = []
  p.on('pageerror', (e) => errors.push(String(e)))
  p.on('response', (r) => {
    if (r.status() >= 400) errors.push(r.url())
  })
  await p.goto(new URL('camera.html?v=7', base).href)
  await p.waitForURL(/#camera$/)
  await p.locator('#example-cover').click()
  await p.waitForFunction(() => document.querySelector('#status').textContent.includes('yellow'))
  const status = () => p.locator('#status').textContent()
  console.log(await status())
  assert.match(await status(), /^6 rings.*2 peg/)
  for (const model of [0, 1, 2]) {
    await p.locator('#selector').selectOption({ index: model })
    await p.locator('#move').click()
    await p.waitForFunction(() => document.querySelector('#action').textContent.length > 0)
    const move = await p.locator('#action').textContent()
    console.log(move)
    assert.match(move, /^(Left|Right|Wait)/)
  }
  await p.screenshot({ path: '.local/photo.png' })
  await p.locator('#view').tap({ position: { x: 12, y: 12 } })
  assert.match(await status(), /^7 rings/)
  await p.locator('#view').tap({ position: { x: 12, y: 12 } })
  assert.match(await status(), /^6 rings/)
  await p.locator('#live').click()
  await p.waitForFunction(() => document.querySelector('#live').textContent === 'Capture')
  await p.locator('#live').click()
  await p.waitForFunction(() => document.querySelector('#status').textContent.includes('yellow'))
  assert(await p.locator('video').evaluate((v) => v.srcObject === null))
  await p.locator('#live').click()
  await p.waitForFunction(() => document.querySelector('#live').textContent === 'Capture')
  await p.locator('#links a[href="#project"]').tap()
  await p.waitForFunction(()=>document.querySelector('video').srcObject === null)
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
