import { chromium } from 'playwright-core'
import { mkdtemp, mkdir, writeFile, rm, copyFile } from 'node:fs/promises'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { join } from 'node:path'
import assert from 'node:assert/strict'

// Starts an isolated queue. This test never submits a challenge to a public channel.
await mkdir('.local', { recursive: true })
const directory = await mkdtemp('.local/arena-test-')
const row = { games: 600, wins: 140, seconds: 38, presses: 40, delayMs: 120, score: 20 }
const status = {
  baseline: row,
  history: [
    { ...row, episodes: 0 },
    { ...row, episodes: 2048, wins: 150 },
  ],
  best: { ...row, episodes: 2048, file: 'best-2048.bin' },
  episodes: 2176,
  updated: Date.now() / 1000,
  phase: 'training',
}
await writeFile(join(directory, 'status.json'), JSON.stringify(status))
await copyFile('docs/ppo.bin', join(directory, status.best.file))
const server = spawn(process.execPath, ['serve.js'], {
  env: {
    ...process.env,
    PORT: '0',
    WRZ_CHANNEL: '1',
    WRZ_RUN: directory,
    WRZ_DATA_DIR: directory,
    WRZ_ORIGIN: '',
    WRZ_SUPPORT_URL: 'https://example.org/hardware',
  },
})
server.stderr.pipe(process.stderr)
let browser
try {
  const base = String((await once(server.stdout, 'data'))[0]).trim()
  browser = await chromium.launch({ channel: 'chrome' })
  const errors = []
  async function open(path, width, height) {
    const page = await browser.newPage({ viewport: { width, height }, isMobile: width < 500 })
    page.on('pageerror', (error) => errors.push(String(error)))
    page.on('response', (r) => {
      if (r.status() >= 400) errors.push(r.status() + ' ' + r.url())
    })
    await page.goto(base + path)
    await page.waitForFunction(
      () => document.getElementById('a-presses').textContent !== '0 presses',
      null,
      { timeout: 20000 },
    )
    assert(await page.evaluate(() => document.body.scrollWidth <= innerWidth))
    return page
  }
  const first = await open('#arena', 393, 852)
  assert.equal(await first.textContent('#feed-status'), 'On air')
  assert.equal(await first.textContent('#a-games'), '2,176')
  assert.equal(await first.getAttribute('#support-link', 'href'), 'https://example.org/hardware')
  await first.click('#design-open')
  await first.selectOption('#design-family', 'Shield')
  await first.fill('#design-pegs', '4')
  await first.fill('#design-tilt', '-14')
  await first.click('#design-go')
  await first.waitForFunction(() =>
    document.querySelector('#design-status').textContent.includes('Viewer #1'),
  )
  await first.click('#design-close')
  await first.locator('#arena').evaluate((el) => el.scrollIntoView())
  const second = await open('?broadcast=1&lite=1', 1280, 720)
  assert.equal(await second.getAttribute('#arena-sound', 'aria-pressed'), 'false')
  assert.equal(await second.evaluate(() => document.body.scrollHeight), 720)
  assert.equal(await second.locator('#arena-water').evaluate((el) => el.width), 480)
  assert.equal(await second.isVisible('#bar'), false)
  assert.equal(await second.locator('#tier-list button').count(), 8)
  for (const [width, height] of [
    [720, 1280],
    [1080, 1920],
    [1920, 1080],
    [1280, 720],
  ]) {
    await second.setViewportSize({ width, height })
    const [w, h] = await second.evaluate(() => [
      document.body.scrollWidth,
      document.body.scrollHeight,
    ])
    assert(w <= width && h <= height, 'Broadcast must fit ' + width + '×' + height)
  }
  const sync = async (page) =>
    page.evaluate(() =>
      ['arena-number', 'arena-name', 'arena-time', 'a-reward', 'a-version'].map(
        (id) => document.getElementById(id).textContent,
      ),
    )
  const preview = await open('?preview=1#arena', 320, 568)
  assert.equal(await preview.textContent('#feed-status'), 'Preview')
  await preview.click('#arena-pause')
  const stopped = await preview.textContent('#arena-time')
  await preview.waitForTimeout(300)
  assert.equal(stopped, await preview.textContent('#arena-time'))
  await preview.click('#arena-skip')
  assert.match(await preview.textContent('#arena-number'), /02/)
  await preview.click('#design-open')
  await preview.selectOption('#design-family', 'Diamond')
  await preview.click('#design-go')
  assert.equal(await preview.textContent('#arena-name'), 'Your Diamond')
  assert.equal(await preview.getAttribute('#arena-sound', 'aria-pressed'), 'true')
  await preview.click('#arena-sound')
  assert.equal(await preview.getAttribute('#arena-sound', 'aria-pressed'), 'false')
  assert.equal(
    await preview.evaluate(() => localStorage.getItem('WaterRingZero.arenaAudio')),
    'false',
  )
  await preview.click('#arena-sound')
  assert.equal(await preview.getAttribute('#arena-sound', 'aria-pressed'), 'true')
  await preview.click('#boss-request')
  assert.match(await preview.textContent('#arena-number'), /Boss/)
  assert.equal(await preview.locator('#arena').getAttribute('data-boss'), '')
  assert.ok((await preview.getAttribute('#line-seconds', 'd')).includes('L'))
  assert.ok((await preview.getAttribute('#line-presses', 'd')).includes('L'))
  assert.match(await preview.textContent('#a-mode'), /Variable/)
  assert.equal(await preview.locator('#tier-list button').count(), 8)
  await preview.click('#tier-list [data-tier=monkey]')
  assert.equal(await preview.textContent('#tier-odds'), '0.2% natural chance')
  assert.equal(await preview.isDisabled('#tier-go'), true)
  await preview.click('#tier-close')
  await preview.click('#tier-list [data-tier=gold]')
  await preview.click('#tier-go')
  assert.equal(await preview.getAttribute('#arena', 'data-tier'), 'gold')
  assert.equal(await preview.textContent('#ticket-total'), '0 tickets')
  await preview.waitForFunction(() =>
    document.querySelector('.jet-power.fired strong')?.textContent.endsWith('%'),
  )
  assert.match(await preview.textContent('.jet-power.fired strong'), /70%|100%/)
  await preview.close()
  for (const page of [first, second])
    await page.waitForFunction(
      () => document.getElementById('arena-name').textContent === 'Viewer #1',
      null,
      { timeout: 55000 },
    )
  await second.waitForTimeout(950)
  const [a, b] = await Promise.all([sync(first), sync(second)])
  console.log('Shared viewers', a, b)
  assert.equal(a[0], b[0])
  assert.equal(a[1], b[1])
  assert(Math.abs(a[2] - b[2]) < 0.5)
  assert.equal(a[4], b[4])
  assert.match(a[4], /2,048/)
  assert.equal(await second.textContent('#a-mode'), 'Variable · -14° tilt')
  assert.equal(
    await second.locator('#arena-tank').evaluate((el) => el.style.clipPath),
    await first.locator('#arena-tank').evaluate((el) => el.style.clipPath),
  )
  assert.ok(await first.isVisible('#arena-form'))
  assert.equal(await second.textContent('#form-label'), await first.textContent('#form-label'))
  await first.waitForTimeout(10000)
  await first.click('#boss-request')
  await first.waitForFunction(() =>
    document.querySelector('#request-message').textContent.includes('Boss #2'),
  )
  const list = await (await first.request.get(base + 'challenges?after=1')).json()
  assert.equal(list.items[0].design.kind, 'boss')
  await first.waitForTimeout(10200)
  await first.click('#tier-list [data-tier=gold]')
  await first.click('#tier-go')
  await first.waitForFunction(() =>
    document.querySelector('#tier-status').textContent.includes('Gold boss #3'),
  )
  assert.equal(
    (await (await first.request.get(base + 'challenges?after=2')).json()).items[0].design.tier,
    'gold',
  )
  assert.deepEqual(errors, [])
  console.log('Arena browser checks passed')
} finally {
  await browser?.close()
  server.kill()
  await rm(directory, { force: true, recursive: true })
}
