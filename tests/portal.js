import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
await mkdir('.local', { recursive: true })
const base = process.argv[2] || 'http://127.0.0.1:8174/'
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const page = await browser.newPage({
    viewport: { width: 393, height: 852 },
    isMobile: true,
    hasTouch: true,
  })
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push(r.url())
  })
  await page.goto(base + '?v=13')
  await page.evaluate(() => document.fonts.ready)
  const shot = async (n) => page.screenshot({ path: '.local/review-' + n + '.png' })
  await shot('home')
  const jump = async (id) => page.locator('#links a[href="#' + id + '"]').tap()
  await jump('camera')
  await shot('camera')
  const chooser = page.waitForEvent('filechooser')
  await page.locator('#choose-photo').tap()
  await (await chooser).setFiles('docs/assets/example.jpg')
  await page.waitForFunction(() =>
    document.querySelector('#status').textContent.startsWith('6 rings'),
  )
  await jump('learning')
  await page.locator('#progress').scrollIntoViewIfNeeded()
  await page.locator('#history').waitFor()
  assert.equal(await page.locator('#steps').textContent(), '67,584')
  assert.equal(await page.locator('#candidate td').first().textContent(), '162')
  const select = async (i) => {
    await page.locator('#checkpoint').fill(String(i))
    return page.locator('#candidate td').first().textContent()
  }
  assert.equal(await select(0), '131')
  assert.equal(await select(3), '127')
  assert.equal(await select(15), '148')
  assert.equal(await select(26), '157')
  assert.equal(await page.locator('#candidate th').textContent(), 'PPO · Demo')
  assert.equal(await select(45), '161')
  assert.equal(await page.locator('#steps').textContent(), '92,160')
  assert.equal(await select(33), '162')
  assert.equal(await page.locator('#candidate th').textContent(), 'PPO · Best')
  await shot('graph')
  await page.locator('#previewPPO').tap()
  await page.waitForFunction(() => document.querySelector('#hint').textContent.includes('PPO ·'))
  assert.equal(await page.locator('#lagValue').textContent(), '120 ms')
  await page.locator('#agent').tap()
  for (const [width, height] of [
    [568, 320],
    [852, 393],
    [320, 568],
    [1280, 800],
  ]) {
    await page.setViewportSize({ width, height })
    await jump('play')
    const bounds = await page.evaluate(() => {
      const box = (s) => document.querySelector(s).getBoundingClientRect()
      return [
        document.documentElement.scrollWidth,
        box('#toy').top,
        box('#bar').bottom,
        box('#toy').bottom,
        box('#training').bottom,
        box('#reset').width,
      ]
    })
    console.log(width, bounds)
    await shot(width)
    assert(
      bounds[0] <= width &&
        bounds[1] >= bounds[2] - 1 &&
        bounds[3] <= height &&
        bounds[4] <= height &&
        bounds[5] >= 30,
    )
  }
  assert.deepEqual(errors, [])
  console.log('Portal verification passed')
} finally {
  await browser.close()
}
