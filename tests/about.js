import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
await mkdir('.local', { recursive: true })
const browser = await chromium.launch({ channel: 'chrome' })
const base = process.argv[2] || 'http://127.0.0.1:8174/'
try {
  for (const [width, height] of [
    [393, 852],
    [320, 568],
    [1280, 800],
  ]) {
    const page = await browser.newPage({
      viewport: { width, height },
      hasTouch: width < 500,
      isMobile: width < 500,
    })
    page.setDefaultTimeout(15000)
    const errors = []
    page.on('pageerror', (e) => errors.push(String(e)))
    page.on('response', (r) => {
      if (r.status() >= 400) errors.push(r.url())
    })
    await page.goto(base + '?v=9')
    const jump = (id) => page.locator('#links a[href="#' + id + '"]').click()
    await page.evaluate(() => (window.sessionMark = true))
    await page.locator('#playNow').click()
    await page.locator('#left').click()
    await page.waitForFunction(() => document.querySelector('time').textContent !== '00:00')
    await jump('project')
    await page.waitForTimeout(150)
    const earlier = await page.locator('time').textContent()
    await page.waitForTimeout(1150)
    assert.equal(await page.locator('time').textContent(), earlier)
    assert.equal(await page.locator('#links a[aria-current]').textContent(), 'Project')
    assert(
      await page.evaluate(
        () =>
          new Set(Array.from(document.querySelectorAll('[id]'), (e) => e.id)).size ===
          document.querySelectorAll('[id]').length,
      ),
    )

    await page.waitForFunction(() => document.querySelector('#mm')?.textContent.endsWith('mm'))
    await page.evaluate(() => document.fonts.ready)
    await page.screenshot({ path: '.local/about' + width + '.png' })
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    const travel = async (ms) => {
      await page.locator('#delay').fill(String(ms))
      return parseFloat(await page.locator('#mm').textContent())
    }
    assert.equal(await travel(0), 0)
    const d = await travel(120)
    assert(d > 10 && d < 40)
    assert((await travel(270)) > d)
    assert.equal(await travel(120), d)
    console.log(width, d, errors)
    await page.locator('#delay').press('ArrowRight')
    assert.equal(await page.locator('#delay').inputValue(), '125')
    await jump('play')
    assert(await page.evaluate(() => window.sessionMark))
    assert.notEqual(await page.locator('time').textContent(), '00:00')
    await jump('learning')
    await page.locator('[data-player=physics]').click()
    await page.waitForFunction(() =>
      document.querySelector('#hint').textContent.includes('Physics ·'),
    )
    assert(await page.evaluate(() => window.sessionMark))
    await jump('camera')
    await page.locator('#example-cover').click()
    await page.waitForFunction(() =>
      document.querySelector('#status').textContent.includes('yellow'),
    )
    await jump('play')
    assert(await page.evaluate(() => window.sessionMark))

    await page.locator('#training').click()
    await page.locator('#lag').fill('120')
    assert.equal(await page.locator('#lagValue').textContent(), '120 ms')
    await page.locator('#plain').click()
    await page.waitForFunction(() =>
      document.querySelector('#hint').textContent.includes('Policy ·'),
    )
    await page.locator('#training').click()
    await page.locator('#ppo').click()
    await page.waitForFunction(() => document.querySelector('#hint').textContent.includes('PPO ·'))
    if (width === 393) {
      await jump('learning')
      await page.locator('#previewPPO').click()
      assert(await page.evaluate(() => window.sessionMark))
      await page.waitForFunction(() =>
        document.querySelector('#hint').textContent.includes('PPO ·'),
      )
      await page.goto(base + '?v=9&agent=ppo')
      await page.waitForFunction(() =>
        document.querySelector('#hint').textContent.includes('PPO ·'),
      )
      assert.equal(await page.locator('#lagValue').textContent(), '120 ms')
      await page.screenshot({ path: '.local/ppo.png' })
    }
    assert.deepEqual(errors, [])
    await page.close()
  }
} finally {
  await browser.close()
}
