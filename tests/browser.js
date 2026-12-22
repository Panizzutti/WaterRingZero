import { chromium } from 'playwright-core'
import { mkdir } from 'node:fs/promises'
import assert from 'node:assert/strict'
const browser = await chromium.launch({ channel: 'chrome' })
const url = process.argv[2] || 'http://127.0.0.1:8174/'
await mkdir('.local', { recursive: true })
try {
  for (const [width, height] of [
    [393, 852],
    [1280, 800],
    [320, 568],
  ]) {
    const mobile = width < 500
    const p = await browser.newPage({ viewport: { width, height }, hasTouch: mobile, isMobile: mobile })
    const errors = []
    p.on('pageerror', (e) => errors.push(String(e)))
    p.on('response', (r) => {
      if (r.status() >= 400) errors.push(r.url())
    })
    await p.goto(url)
    await p.waitForFunction(() => document.querySelector('canvas').width === 800)
    await p.evaluate(() => document.fonts.ready)
    await p.screenshot({ path: '.local/screen' + width + '.png' })
    const size = await p.evaluate(() => [document.body.scrollWidth, document.body.scrollHeight])
    console.log(width, height, size, errors)
    assert(size[0] <= width && size[1] <= height)
    assert.equal(await p.locator('h1').textContent(), 'WATERRINGZERO')
    await p.locator('#help').click()
    await p.locator('#close').click()
    const start = Date.now()
    if (mobile) await p.locator('#left').tap()
    else await p.keyboard.press('a')
    await p.waitForTimeout(500)
    await p.screenshot({ path: '.local/play' + width + '.png' })
    await p.waitForTimeout(700)
    const seconds = Number((await p.locator('time').textContent()).split(':')[1])
    console.log({ seconds, elapsed: (Date.now() - start) / 1000 })
    assert(seconds >= 1 && Math.abs(seconds + 0.5 - (Date.now() - start) / 1000) < 1)
    await p.locator('#reset').click()
    await p.getByRole('button', { name: 'Variable' }).click()
    await p.keyboard.down('d')
    await p.waitForTimeout(400)
    await p.keyboard.up('d')
    await p.locator('#agent').click()
    const fps = await p.evaluate(
      () =>
        new Promise((resolve) => {
          let n = 0,
            t = performance.now()
          function frame() {
            n++
            if (performance.now() - t < 1500) requestAnimationFrame(frame)
            else resolve((n * 1000) / (performance.now() - t))
          }
          requestAnimationFrame(frame)
        }),
    )
    console.log('fps', fps, 'time', await p.locator('time').textContent())
    await p.locator('#agent').click()
    assert.deepEqual(errors, [])
    await p.close()
  }
} finally {
  await browser.close()
}
