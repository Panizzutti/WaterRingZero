import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const p = await browser.newPage({
    viewport: { width: 393, height: 852 },
    hasTouch: true,
    isMobile: true,
  })
  const errors = []
  p.on('pageerror', (e) => errors.push(String(e)))
  await p.goto(process.argv[2] || 'http://127.0.0.1:8174/')
  await p.waitForFunction(() => document.querySelector('canvas').width === 800)
  for (const name of ['Dome', 'Diamond', 'Pocket', 'Asymmetric', 'Classic']) {
    await p.locator('#options').tap()
    await p.locator('#family').selectOption({ label: name })
    await p.locator('#roll').fill('12')
    await p.locator('#pitch').fill('-6')
    if (name === 'Classic') await p.locator('#upright').tap()
    if (name === 'Dome') await p.screenshot({ path: '.local/settings.png' })
    await p.locator('#apply').tap()
    const label = await p.locator('#options').textContent()
    assert(name === 'Classic' ? label === 'Tank & tilt' : label.includes(name + ' · 12°'))
    await p.screenshot({ path: '.local/tank-' + name + '.png' })
  }
  await p.locator('#training').tap()
  await p.locator('#deep').tap()
  await p.waitForFunction(
    () => document.querySelector('#hint').textContent.includes(' press'),
    undefined,
    { timeout: 45000 },
  )
  console.log(await p.locator('#hint').textContent())
  await p.locator('#left').tap()
  assert.equal(await p.locator('#agent').getAttribute('aria-pressed'), 'false')
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
