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
    const p = await browser.newPage({
      viewport: { width, height },
      hasTouch: mobile,
      isMobile: mobile,
    })
    const errors = []
    p.on('pageerror', (e) => errors.push(String(e)))
    p.on('response', (r) => {
      if (r.status() >= 400) errors.push(r.url())
    })
    await p.goto(url)
    await p.waitForFunction(() => document.querySelector('canvas').width === 800)
    await p.evaluate(() => document.fonts.ready)
    await p.screenshot({ path: '.local/screen' + width + '.png' })
    await p.locator('#playNow').click()
    const size = await p.evaluate(() => [
      document.body.scrollWidth,
      document.querySelector('#training').getBoundingClientRect().bottom,
    ])
    console.log(width, height, size, errors)
    assert(size[0] <= width && size[1] <= height)
    assert.equal(await p.locator('#toy .badge').textContent(), 'WATERRINGZERO')
    await p.locator('#help').click()
    await p.locator('#close').click()
    await p.locator('#training').click()
    await p.screenshot({ path: '.local/lab' + width + '.png' })
    assert.equal(await p.locator('#scores tr').count(), 3)
    assert(await p.locator('#lab').evaluate((el) => el.scrollWidth <= el.clientWidth))
    await p.locator('#plain').click()
    await p.waitForFunction(() => document.querySelector('#hint').textContent.includes('Policy ·'))
    await p.locator('#training').click()
    await p.locator('#planned').click()
    await p.waitForFunction(() => document.querySelector('#hint').textContent.includes('Planner ·'))
    await p.locator('#reset').click()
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
    const left = p.locator('#left')
    const fixed = await left.boundingBox()
    await p.getByRole('button', { name: 'Variable' }).click()
    const pad = await left.boundingBox()
    assert(pad.height > 1.5 * fixed.height)
    assert(
      await p.evaluate(
        () => document.querySelector('#training').getBoundingClientRect().bottom <= innerHeight,
      ),
    )
    await p.screenshot({ path: '.local/variable' + width + '.png' })
    const positions = () =>
      p
        .locator('.pump button')
        .evaluateAll((nodes) => nodes.map((b) => parseFloat(b.style.getPropertyValue('--strike'))))
    if (mobile) {
      // Hold two real touch points past the refill time. Both strokes must
      // already have fired before either finger moves or lifts.
      const right = await p.locator('#right').boundingBox()
      const touch = await p.context().newCDPSession(p)
      const point = (r, y, id) => ({ x: r.x + r.width / 2, y: r.y + r.height * y, id })
      await touch.send('Input.dispatchTouchEvent', {
        type: 'touchStart',
        touchPoints: [point(pad, 0.1, 1), point(right, 0.9, 2)],
      })
      assert.deepEqual(await positions(), [14, 86])
      await p.waitForTimeout(350)
      await touch.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [point(pad, 0.9, 1), point(right, 0.1, 2)],
      })
      await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      assert.deepEqual(await positions(), [14, 86])
      await p.waitForTimeout(50)
      assert.equal(await p.locator('.pump .down').count(), 0)
      await p.touchscreen.tap(pad.x + pad.width / 2, pad.y + pad.height / 2)
      assert(Math.abs((await positions())[0] - 50) < 2)
      await touch.detach()
    } else {
      await p.mouse.move(pad.x + pad.width / 2, pad.y + pad.height * 0.1)
      await p.mouse.down()
      assert.equal((await positions())[0], 14)
      await p.mouse.up()
    }
    await p.keyboard.down('d')
    assert(Math.abs((await positions())[1] - 50) < 0.01)
    await p.waitForTimeout(400)
    await p.keyboard.up('d')
    const outline = () => p.locator('#tank').evaluate((el) => el.style.clipPath)
    assert.equal(await outline(), '')
    await p.locator('#shuffle').click()
    const firstShape = await outline()
    assert(firstShape.startsWith('polygon('))
    await p.locator('#reset').click()
    assert.notEqual(await outline(), firstShape)
    await p.screenshot({ path: '.local/shuffled' + width + '.png' })
    await p.locator('#agent').click()
    await p.waitForFunction(
      () => document.querySelector('#hint').textContent.includes(' press'),
      undefined,
      { timeout: 10000 },
    )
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
    await p.locator('#classic').click()
    assert.equal(await outline(), '')
    assert.equal(await p.locator('#agent').getAttribute('aria-pressed'), 'false')
    assert.deepEqual(errors, [])
    await p.close()
  }
} finally {
  await browser.close()
}
