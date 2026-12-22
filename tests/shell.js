import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
const base = process.argv[2] || 'http://127.0.0.1:8174/'
await mkdir('.local', { recursive: true })
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const page = await browser.newPage({
    viewport: { width: 393, height: 852 },
    isMobile: true,
    hasTouch: true,
  })
  const errors = []
  page.on('pageerror', (err) => errors.push(String(err)))
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push([r.status(), r.url()])
  })
  await page.goto(base + '?preview=1&toy=wood&v=12.2#arena')
  await page.waitForFunction(
    () =>
      document.querySelector('#a-version').textContent.includes('physics') &&
      document.querySelector('.arena-glass .cap'),
  )
  await page.waitForFunction(() => document.querySelector('#a-presses').textContent !== '0 presses')
  // The chosen demo lands its first ring between two network decisions.
  await page.waitForFunction(() => parseInt(document.querySelector('#a-landed').textContent) > 0)
  assert.notEqual(await page.textContent('#reward-event'), 'Looking for a first ring')
  await page.screenshot({ path: '.local/phone-wood.png' })
  assert.equal(await page.locator('#arena').getAttribute('data-tier'), 'wood')
  assert.equal(await page.locator('#arena-name').textContent(), 'Walnut Cove')
  await page.locator('#arena-pause').tap()
  await page.locator('#links a[href="#play"]').tap()
  for (const [name, form] of [
    ['fish', 'fish'],
    ['phone', 'pocket'],
    ['console', 'console'],
    ['wood', 'wood'],
  ]) {
    await page.locator('#paint').tap()
    await page.locator('#try-toys [data-toy=' + name + ']').tap()
    await page.waitForSelector('#seal[data-shell=' + form + '] .lens')
    assert.equal(await page.locator('#seal .cap').count(), 2)
    await page.locator('#seal .cap').first().tap()
    await page.waitForFunction(() => document.querySelector('time').textContent !== '00:00')
    await page.screenshot({ path: '.local/phone-' + name + '-play.png' })
  }
  await page.locator('#classic').tap()
  assert.equal(await page.locator('#seal .cap').count(), 0)
  assert.equal(await page.locator('#seal .lens').count(), 0)

  // Sample the shell beneath each vertex. The whole window must sit on
  // material, including the widest shoulders and the narrowest flat shapes.
  const failed = await page.evaluate(async () => {
    const { mountShell } = await import('./shell.js?v=12')
    const { shuffle, shapes } = await import('./layout.js?v=7')
    const failures = []
    const host = document.createElement('div')
    const tank = document.createElement('div')
    host.style.cssText = 'position:fixed;left:0;top:0;width:160px;height:134px;visibility:hidden'
    host.append(tank)
    document.body.append(host)
    for (const asset of [
      'fish.webp',
      'console.webp',
      'pocket.webp',
      'carved.webp',
      'wave.webp',
      'walnut.webp',
      'steel.jpg',
    ]) {
      const image = new Image()
      image.src = 'assets/' + asset
      await image.decode()
    }
    for (const form of shapes)
      for (const tier of ['wood', 'plastic', 'gold']) {
        const { layout } = shuffle(303, form, 2)
        mountShell(tank, { layout }, tier, 303)
        const canvas = host.querySelector('.mould')
        for (let i = 0; !canvas.dataset.finish && i < 120; i++)
          await new Promise((resolve) => requestAnimationFrame(resolve))
        if (canvas.dataset.finish !== 'ready') throw Error('Missing artwork: ' + form + ' ' + tier)
        const pixels = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data
        const scale = parseFloat(tank.style.width) / 100
        const left = parseFloat(tank.style.left) * 1.6
        const top = parseFloat(tank.style.top) * 1.34
        for (const [x, y] of layout.points) {
          const i = Math.round(((left + x * scale) * canvas.width) / 160)
          const j = Math.round(((top + (134 - y) * scale) * canvas.height) / 134)
          if (pixels[4 * (i + j * canvas.width) + 3] < 244) {
            failures.push([form, tier, i, j, pixels[4 * (i + j * canvas.width) + 3]])
            break
          }
        }
      }
    host.remove()
    return failures
  })
  assert.deepEqual(failed, [])
  assert.deepEqual(errors, [])
  console.log('Four playable toy presets and 30 aperture checks passed')
} finally {
  await browser.close()
}
