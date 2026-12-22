// Optional read-only smoke check against an active shared feed.
// node tests/live-browser.js https://panizzutti.github.io/WaterRingZero/
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { setTimeout as sleep } from 'node:timers/promises'
import { chromium } from 'playwright-core'

const base = new URL(process.argv[2] || 'http://127.0.0.1:8196/')
const views = [
  { name: 'mobile', width: 393, height: 852, suffix: '#arena' },
  { name: 'broadcast', width: 1280, height: 720, suffix: '&broadcast=1' },
]
const errors = []
await mkdir('.local', { recursive: true })
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const pages = await Promise.all(
    views.map(async ({ name, width, height, suffix }) => {
      const mobile = name === 'mobile'
      const page = await browser.newPage({
        viewport: { width, height },
        isMobile: mobile,
        hasTouch: mobile,
      })
      page.on('pageerror', (e) => errors.push([name, String(e)]))
      page.on('response', (r) => {
        if (r.status() >= 400) errors.push([name, r.status(), r.url()])
      })
      await page.goto(new URL('?live=1&v=13.1' + suffix, base).href)
      return page
    }),
  )

  const read = (page) =>
    page.evaluate(() => {
      const text = (id) => document.getElementById(id).textContent.trim()
      return {
        feed: text('feed-status'),
        round: text('arena-number'),
        version: text('a-version'),
        games: Number(text('a-games').replaceAll(',', '')),
      }
    })

  // Independent page reads can straddle a round boundary. Sample both together
  // until they agree, requiring progress on each device from its own baseline.
  async function synchronized(minimum, timeout) {
    const deadline = Date.now() + timeout
    let rows
    do {
      rows = await Promise.all(pages.map(read))
      assert.deepEqual(errors, [])
      const [a, b] = rows
      const live = rows.every(
        (row, i) =>
          row.feed === 'Live · 2m delay' &&
          Number.isSafeInteger(row.games) &&
          row.games > minimum[i],
      )
      if (live && a.round === b.round && a.version === b.version && /\d/.test(a.version)) {
        console.log(base.href, rows)
        return rows.map((row) => row.games)
      }
      await sleep(500)
    } while (Date.now() < deadline)
    assert.fail(
      'Expected synchronized live views above ' + minimum + ', got ' + JSON.stringify(rows),
    )
  }

  const initial = await synchronized([92160, 92160], 30000)
  const mobile = pages[0]
  await mobile.tap('#arena-pause')
  assert.equal(await mobile.textContent('#feed-status'), 'Exhibition')
  assert.equal(await mobile.locator('#arena').getAttribute('data-joining'), null)
  assert.ok(
    await mobile.evaluate(() => {
      const title = document.querySelector('#arena-title').getBoundingClientRect()
      const control = document.querySelector('#rejoin').getBoundingClientRect()
      return title.right < control.left && title.top < control.bottom
    }),
  )
  await mobile.tap('#rejoin')
  await mobile.waitForFunction(() =>
    document.querySelector('#feed-status').textContent.startsWith('Live'),
  )
  await synchronized(initial, 180000)
  await Promise.all(
    pages.map((page, i) =>
      page.screenshot({ path: `.local/live-13-${base.hostname}-${views[i].name}.png` }),
    ),
  )
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
