import { tiers, emptyTally, tallyResult, validTally, pickTier } from './tiers.js?v=11'

const $ = (id) => document.getElementById(id)
const storeKey = 'WaterRingZero.arena.history.v1'
const randomTier = () => pickTier(crypto.getRandomValues(new Uint32Array(1))[0])
const number = (n) => n.toLocaleString('en-US')
const percent = (row) => (row.games ? ((row.wins / row.games) * 100).toFixed(1) + '%' : '—')
const mean = (row, what, places = 1) => (row.games ? (row[what] / row.games).toFixed(places) : '—')
const dialog = $('tier-dialog')
const broadcast = document.documentElement.classList.contains('broadcast')
function read() {
  try {
    const data = JSON.parse(localStorage.getItem(storeKey))
    if (validTally(data?.tally) && Number.isSafeInteger(data.tickets) && data.tickets >= 0)
      return data
  } catch {}
  return { tickets: 5, tally: emptyTally() }
}
function save(data) {
  try {
    localStorage.setItem(storeKey, JSON.stringify(data))
  } catch {}
}

export function collection(request) {
  let shared = false,
    selected,
    current,
    submitting = false,
    stats = read()
  const cards = tiers.map((t) => {
    const button = document.createElement('button')
    button.type = 'button'
    button.dataset.tier = t.id
    button.innerHTML =
      '<svg class="tier-art" viewBox="0 0 64 64" aria-hidden="true"><use href="assets/tiers.svg#' +
      t.id +
      '"/></svg><span>' +
      t.name +
      '</span><b>0</b>'
    button.disabled = broadcast
    button.onclick = () => {
      selected = t
      dialog.dataset.tier = t.id
      $('selected-icon').setAttribute('href', 'assets/tiers.svg#' + t.id)
      $('selected-name').textContent = t.name
      $('tier-odds').textContent = t.chance + '% natural chance'
      $('tier-status').textContent = ''
      details()
      dialog.showModal()
    }
    $('tier-list').append(button)
    return button
  })
  $('tier-close').onclick = () => dialog.close()
  $('tier-go').onclick = async () => {
    if (submitting || stats.tickets < selected.cost) return
    submitting = true
    const tier = selected
    details()
    try {
      const answer = await request(tier, shared)
      if (Number.isSafeInteger(answer?.tickets)) stats.tickets = answer.tickets
      if (answer?.played) {
        stats.tickets -= tier.cost
        save(stats)
        dialog.close()
        $('arena').scrollIntoView()
      } else if (selected === tier)
        $('tier-status').textContent = answer?.message ?? 'Please try again.'
    } finally {
      submitting = false
      refresh()
    }
  }
  function details() {
    const row = stats.tally[selected.id]
    const metrics = [
      ['Completed', number(row.games)],
      ['Wins', number(row.wins)],
      ['Win rate', percent(row)],
      ['Avg. reward', mean(row, 'reward', 2)],
      ['Avg. time', mean(row, 'seconds') + (row.games ? ' s' : '')],
      ['Avg. presses', mean(row, 'presses')],
      ['Rings landed', number(row.landed) + ' / ' + number(row.rings)],
    ]
    $('tier-figures').replaceChildren(
      ...metrics.map(([label, value]) => {
        const cell = document.createElement('div')
        cell.textContent = label
        const b = document.createElement('b')
        b.textContent = value
        cell.append(b)
        return cell
      }),
    )
    $('ticket-info').textContent =
      (shared ? 'Shared arena · ' : 'This device · ') +
      number(stats.tickets) +
      ' tickets. Earn one free ticket per round watched for 5+ seconds through the finish.'
    $('tier-go').textContent =
      (shared ? 'Request' : 'Play') +
      ' a ' +
      selected.name +
      ' boss · ' +
      selected.cost +
      ' ticket' +
      (selected.cost === 1 ? '' : 's')
    $('tier-go').disabled = submitting || stats.tickets < selected.cost
  }
  function refresh() {
    if (!current) return
    const row = stats.tally[current.id]
    const total = Object.values(stats.tally).reduce((s, t) => s + t.games, 0)
    $('tier-current').textContent = current.name + ' · ' + current.chance + '% odds'
    $('tier-summary').textContent = row.games
      ? number(row.wins) +
        '/' +
        number(row.games) +
        ' wins · ' +
        mean(row, 'seconds') +
        's · ' +
        mean(row, 'presses') +
        ' presses · ' +
        mean(row, 'reward', 2) +
        ' reward'
      : 'No completed rounds yet'
    $('ticket-total').hidden = false
    $('ticket-total').textContent = broadcast
      ? number(total) + ' rounds'
      : number(stats.tickets) + ' tickets'
    cards.forEach((card, i) => {
      const t = tiers[i],
        count = stats.tally[t.id]
      card.querySelector('b').textContent = number(count.games)
      card.title =
        t.name +
        ' · ' +
        number(count.games) +
        ' rounds · ' +
        number(count.wins) +
        ' wins · ' +
        t.chance +
        '% natural chance'
      card.setAttribute('aria-label', card.title)
      card.toggleAttribute('data-current', t.id === current.id)
    })
    if (dialog.open) details()
  }
  return {
    begin(id = randomTier(), onAir = false) {
      if (shared !== onAir) {
        dialog.close()
        shared = onAir
        stats = shared ? { tally: emptyTally(), tickets: 0 } : read()
      }
      current = tiers.find((t) => t.id === id) ?? tiers[0]
      $('arena').dataset.tier = current.id
      $('tier-on-air').textContent = '· ' + current.name
      $('tier-mark').firstElementChild.setAttribute('href', 'assets/tiers.svg#' + current.id)
      refresh()
    },
    sync(channel) {
      if (!shared || !validTally(channel.tally)) return
      stats = { tally: channel.tally, tickets: channel.tickets ?? 0 }
      refresh()
    },
    finished(result, watched) {
      if (shared) return
      stats = read()
      tallyResult(stats.tally, current.id, result)
      if (watched >= 5) stats.tickets++
      save(stats)
      refresh()
    },
  }
}
