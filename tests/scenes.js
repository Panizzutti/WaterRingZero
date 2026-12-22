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
  p.on('pageerror', (e) => errors.push(String(e)))
  p.on('response', (r) => {
    if (r.status() >= 400) errors.push(r.url())
  })
  await p.goto(process.argv[2] || 'http://127.0.0.1:8174/')
  const tap = (selector) => p.locator(selector).tap()
  const scene = () => p.locator('#stage').getAttribute('data-scene')
  for (const name of ['duck', 'sushi', 'space']) {
    await tap('#paint')
    await p.locator('#scenes img').evaluateAll((imgs) => Promise.all(imgs.map((el) => el.decode())))
    if (name === 'duck') await p.screenshot({ path: '.local/gallery.png' })
    await tap('#scenes [data-scene=' + name + ']')
    assert.equal(await scene(), name)
    assert(
      await p
        .locator('#target')
        .evaluate((el) => el.offsetHeight < 1.6 * parseFloat(getComputedStyle(el).fontSize)),
    )
    await p.screenshot({ path: '.local/' + name + '.png' })
  }
  await p.reload()
  await tap('#options')
  assert.equal(await scene(), 'space')
  await p.locator('#quantity').fill('8')
  await p.locator('#force').fill('115')
  await tap('#repeat')
  await tap('#apply')
  await tap('#reset')
  assert.equal(await p.locator('#target').textContent(), '/ 8')
  await tap('#options')
  assert.equal(await p.locator('#force').inputValue(), '115')
  await p.locator('#family').selectOption({ label: 'Diamond' })
  await tap('#apply')
  await p.screenshot({ path: '.local/diamond5.png' })
  await tap('#paint')
  await tap('#rollArt')
  await tap('#galleryClose')
  await tap('#reset')
  assert.notEqual(await scene(), 'space')
  await tap('#paint')
  await p.locator('#localPhoto').setInputFiles('docs/assets/reef.jpg')
  await p.locator('#stage[data-scene=photo]').waitFor()
  await tap('#classic')
  assert.equal(await p.locator('#target').textContent(), '/ 6')
  console.log('Backgrounds, personal photo, repeat, strength and ring count passed', errors)
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
