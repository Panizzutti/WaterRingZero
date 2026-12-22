import { liveView, source, delay, slotName } from './live.js?v=13'
import { mountShell, samples } from './shell.js?v=12'
import { collection } from './collection.js?v=11'
import { celebrate, resetCheers } from './cheers.js?v=12'
import { makeBoss, makeDirector, makeRound } from './arena-engine.js?v=12'
import { loadActor } from './delayed.js?v=12'
import { create, HZ } from './physics.js?v=12'
import { shuffle, shapes, capacity } from './layout.js?v=7'
import { renderer } from './render.js?v=12'
import { challengeConfig } from './challenge.js?v=12'

const $ = (id) => document.getElementById(id)
const write = (id, value) => {
  if ($(id).textContent !== value) $(id).textContent = value
}
const fmt = (n) => n.toLocaleString('en-US')
const rate = (m) => (100 * m.wins) / m.games
const percent = (row) => rate(row).toFixed(1) + '%'
const signed = (value, places = 2) =>
  (value > 0 ? '+' : '') + value.toFixed(places).replace('-', '−')
const broadcast = document.documentElement.classList.contains('broadcast')
const sampleKey = new URLSearchParams(location.search).get('toy')
const sample = Object.hasOwn(samples, sampleKey) && !broadcast ? samples[sampleKey] : null
let caps = []
const lite = new URLSearchParams(location.search).has('lite')
const query = new URLSearchParams(location.search)
const previewOnly = location.protocol === 'file:' || query.has('preview') || !!sample
const publicFeed = !previewOnly && (location.hostname.endsWith('.github.io') || query.has('live'))
const staticSite = previewOnly || publicFeed
let schedule,
  following = false,
  detached = false,
  nextPublicPoll = 0,
  joining = false,
  currentView,
  lastTotal,
  displayedTime,
  watched = 0
const paint = renderer($('arena-water'), $('arena-objects'))
const director = makeDirector(crypto.getRandomValues(new Uint32Array(1))[0])
const seed = () => crypto.getRandomValues(new Uint32Array(1))[0] || 1
const setAttribute = (id, name, value) => $(id).setAttribute(name, value)
const plot = (id, d) => setAttribute(id, 'd', d)
let round,
  afterStep,
  player,
  packaged,
  active = false,
  paused = false,
  shared = false
let sequence = 0,
  lastTime,
  elapsed = 0,
  rewardSeries,
  lastCount,
  eventUntil
let offset = 0,
  startedAt,
  pending = false,
  lastPoll = -Infinity,
  lastStats = -Infinity
let lastFrame = 0,
  frameId,
  nextRetry = 0,
  stats

// Only compare like-for-like checks. Exhibition rounds have different layouts.
function recentMetrics(rows) {
  const window = rows.slice(-8)
  $('mini-stats').hidden = window.length < 2
  if (window.length < 2) return
  for (const key of ['seconds', 'presses']) {
    const values = window.map((r) => r[key])
    const min = Math.min(...values)
    const spread = Math.max(0.001, Math.max(...values) - min)
    const label = key === 'seconds' ? ' s' : ''
    write('recent-' + key, values.at(-1).toFixed(1) + label)
    plot(
      'line-' + key,
      'M' +
        values
          .map(
            (v, i) => 2 + (106 * i) / (values.length - 1) + ' ' + (29 - (26 * (v - min)) / spread),
          )
          .join('L'),
    )
    const text =
      'Last ' +
      values.length +
      ' validation checks · ' +
      values[0].toFixed(2) +
      label +
      ' to ' +
      values.at(-1).toFixed(2) +
      label
    $('recent-' + key).parentElement.parentElement.title = text
    $('line-' + key).parentElement.setAttribute('aria-label', key + ' · ' + text)
  }
}
let localResults = []
function showResults(items) {
  $('arena-form').hidden = !items.length
  const won = items.filter((r) => r.won).length
  write('form-label', 'Arena wins ' + won + '/' + items.length)
  setAttribute(
    'form-plot',
    'aria-label',
    'Recent rewards ' + items.map((r) => signed(r.reward)).join(', '),
  )
  $('form-plot').replaceChildren(
    ...items.map((r) => {
      const bar = document.createElement('i')
      bar.style.background = r.won ? 'var(--sun)' : r.reward >= 0 ? 'var(--mint)' : 'var(--live)'
      const h = Math.max(6, Math.min(50, Math.abs(r.reward) * 7))
      bar.style.height = h + '%'
      bar.style.top = (r.reward >= 0 ? -h : h) / 2 + '%'
      bar.title = 'Round ' + r.round + ' · ' + r.type + ' · ' + signed(r.reward)
      return bar
    }),
  )
}
function progress(data, time) {
  const running = data.previousGames !== undefined
  $('training-progress').hidden = !running
  const total = (data.previousGames ?? 0) + (data.episodes ?? data.validation.at(-1).episodes)
  write('a-games', fmt(total))
  if (!running) return
  if (lastTotal && total > lastTotal && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    $('a-games').animate(
      [
        { color: '#54f2cd', transform: 'scale(1.09)' },
        { color: '#fff', transform: 'scale(1)' },
      ],
      { duration: 860, easing: 'ease-out' },
    )
  }
  lastTotal = total
  const { episodes, frequency, evaluating, phase } = data
  const done = phase === 'finished'
  const remaining = frequency - (episodes % frequency)
  const completed = evaluating ? evaluating.completed / evaluating.games : 1 - remaining / frequency
  write('run-count', '+' + fmt(episodes) + ' this run')
  write(
    'check-count',
    done
      ? data.reason === 'plateau'
        ? 'Stopped at plateau'
        : 'Target reached'
      : evaluating
        ? fmt(evaluating.completed) + ' / ' + fmt(evaluating.games) + ' checked'
        : phase === 'testing'
          ? 'Final tests'
          : fmt(remaining) + ' to next check',
  )
  $('check-fill').style.width = (done ? 100 : 100 * completed) + '%'
  const age = Math.max(0, Math.floor(time / 1000 - data.updated))
  const recent = data.recentBatches
  const batch = recent.length > 1 ? recent.at(-1).episodes - recent.at(-2).episodes : data.batch
  const label =
    age < 60
      ? age + 's'
      : age < 3600
        ? Math.floor(age / 60) + 'm'
        : age < 86400
          ? Math.floor(age / 3600) + 'h'
          : Math.floor(age / 86400) + 'd'
  write(
    'feed-clock',
    done
      ? 'Final check'
      : (phase === 'training' ? '+' + fmt(batch) + ' · ' : 'Updated ') + label + ' ago',
  )
  $('a-games').title =
    fmt(data.previousGames) + ' earlier games + ' + fmt(episodes) + ' on the current simulator'
}
function learning(data, time = Date.now()) {
  currentView = data
  progress(data, time)

  recentMetrics(data.validation)
  const { baseline, validation: rows } = data
  const last = rows.at(-1)
  const best = rows.reduce((a, b) => (rate(a) > rate(b) ? a : b))
  const delta = rate(best) - rate(baseline)
  write('a-rate', percent(best))
  write('a-gain', signed(delta, 1) + ' pts')
  write('a-baseline', 'Start ' + percent(baseline))
  write('a-latest', 'Latest ' + percent(last))
  write('validation-result', 'PPO · ' + fmt(last.wins) + ' wins in ' + fmt(last.games) + ' games')
  const history = [rate(baseline), ...rows.map(rate)]
  const low = Math.floor(Math.min(...history) - 0.25),
    high = Math.ceil(Math.max(...history) + 0.25)
  const y = (r) => (12 + ((high - rate(r)) * 110) / (high - low)).toFixed(2)
  const line = rows
    .map((r) => ((500 * r.episodes) / Math.max(1, last.episodes)).toFixed(1) + ' ' + y(r))
    .join('L')
  plot('curve-fill', 'M' + line + 'V142H0Z')
  plot('curve-line', 'M' + line)
  plot('curve-base', 'M0 ' + y(baseline) + 'H500')
  write('curve-high', high + '%')
  write('curve-low', low + '%')
  $('curve-dot').style.top = (100 * y(last)) / 142 + '%'
  $('curve-dot').style.right = last.episodes ? '0' : '100%'
  setAttribute(
    'arena-plot',
    'aria-label',
    'Win rate on ' +
      last.games +
      ' validation games. Start ' +
      percent(baseline) +
      ', best ' +
      percent(best) +
      ', latest ' +
      percent(last),
  )
  const changing = ['training', 'validation', 'testing'].includes(data.phase)
  $('training-state').toggleAttribute('data-changing', changing)
  write(
    'training-state',
    {
      training: 'Training now',
      validation: 'Validating',
      testing: 'Testing',
      finished: 'Run finished',
      paused: 'Run paused',
      stale: 'Updates delayed',
      offline: 'Disconnected',
    }[data.phase] || 'Saved run',
  )
  write(
    'feed-explanation',
    data.previousGames !== undefined
      ? 'A Mac trains the PPO network in batches of ' +
          fmt(data.batch) +
          ' simulated games. The total includes ' +
          fmt(data.previousGames) +
          ' from the earlier run. The new run started with the player selected at ' +
          fmt(data.initialEpisode) +
          ' and checks it every ' +
          fmt(data.frequency) +
          ' new games. The player number counts training in its own lineage. Watching adds no training games. ' +
          (publicFeed
            ? 'The broadcast follows the Mac with a two-minute delay. Pausing, skipping or requesting a tank starts a personal exhibition on this device. Choose Rejoin to return.'
            : 'The arena checks for an updated player between rounds.')
      : data.phase
        ? 'The trainer runs separately. After the opening round, the arena checks for a selected checkpoint between rounds. Watching and submitting challenges do not update the neural network.'
        : 'This preview plays new rounds in your browser with a saved PPO network. The learning curve is a snapshot of its training history. Watching does not train the network.',
  )
}
function showGlass(id, env) {
  const tank = $(id)
  if (id === 'arena-tank') {
    caps = mountShell(
      tank,
      env,
      $('arena').dataset.tier,
      round.spec.type === 'Demo' ? 0 : round.spec.seed,
    )
  } else mountShell(tank, env, 'plastic', env.layout?.seed ?? 0)
}

const scores = collection(async (tier, online) => {
  if (online !== shared || !round)
    return { message: 'Please reopen this tier after the arena connects.' }
  if (!shared) {
    next(makeBoss(seed()), tier.id)
    if (paused) $('arena-pause').click()
    return { played: true }
  }
  try {
    const response = await fetch('challenges', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: 'tier', tier: tier.id, seed: seed() }),
      signal: AbortSignal.timeout(8000),
    })
    if (response.status === 429)
      return {
        message: 'Try again in ' + (response.headers.get('Retry-After') || 10) + ' seconds.',
      }
    const data = await response.json()
    if (response.status === 402)
      return { tickets: data.tickets, message: 'Watch another round for more tickets.' }
    if (!response.ok) throw Error()
    return {
      tickets: data.tickets,
      message: tier.name + ' boss #' + data.id + ' queued. Watch for your number.',
    }
  } catch {
    return { message: 'Could not confirm the request. Check your balance in a moment.' }
  }
})

const jets = { left: {}, right: {} }
function powerDisplays() {
  for (const [side, jet] of Object.entries(jets)) {
    const el = $('a-' + side)
    const age = (round.env.tick - jet.tick) / HZ
    const visible = age < 1.65 && !round.done
    const cap = caps[side === 'left' ? 0 : 1]
    cap?.classList.toggle('pushed', visible && age < 0.19)
    el.classList.toggle('fired', visible)
    el.classList.toggle('latest', visible && jet.tick === round.lastPress && age < 0.42)
    el.classList.toggle('full', jet.power === 1)
    if (visible && jet.shown !== jet.tick) {
      jet.shown = jet.tick
      el.style.setProperty('--fill', jet.power * 100 + '%')
      el.querySelector('strong').textContent = Math.round(100 * jet.power) + '%'
      el.querySelector('span').textContent = jet.power === 1 ? 'Blast!' : 'Boost!'
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches)
        el.animate(
          [
            { transform: 'scale(.87)' },
            { transform: 'scale(1.06)', offset: 0.42 },
            { transform: 'scale(1)' },
          ],
          { duration: 270, easing: 'ease-out' },
        )
    }
  }
}

function begin(spec, n, actor, tier, onAir = false) {
  round = makeRound(actor.net, spec)
  const { env } = round
  afterStep = resetCheers(env, () => elapsed * HZ - env.tick <= HZ / 4)
  scores.begin(tier, onAir)
  jets.left = {}
  jets.right = {}
  $('arena').toggleAttribute('data-boss', spec.type === 'Boss')
  sequence = n
  watched = elapsed = lastCount = 0
  lastTime = null
  rewardSeries = [0]
  eventUntil = 0
  write('arena-number', 'Round ' + String(n).padStart(2, '0') + '  /  ' + spec.type)
  write('arena-name', spec.title)
  write('a-version', 'PPO + physics · ' + fmt(actor.episode || packaged.games))
  write(
    'a-mode',
    (spec.variable === false ? 'Fixed' : 'Variable') +
      ' · ' +
      Math.round((env.tilt * 180) / Math.PI) +
      '° tilt',
  )
  $('arena-result').hidden = true
  $('ring-strip').replaceChildren(...env.rings.map(() => document.createElement('span')))
  showGlass('arena-tank', env)
  reward()
  feedback(false)
  render(0)
}

function detach() {
  if (!publicFeed || !schedule) return
  detached = true
  if (following && $('arena').hasAttribute('data-joining')) {
    // Pausing during a late join must freeze a visible frame, not the cover.
    elapsed = round.env.tick / HZ
    $('arena').removeAttribute('data-joining')
    render(0)
  }
  following = false
  $('rejoin').hidden = false
  feed('Exhibition')
}
function next(spec, tier) {
  if (spec) detach()
  if (!sequence && !spec && sample) {
    const [family, material, title, start] = sample
    return begin(
      { seed: start, family, pegs: 2, title, type: 'Demo', variable: true },
      1,
      player,
      material,
    )
  }
  const picked =
    spec ?? director(['Viewer', 'Boss', 'Demo'].includes(round?.spec.type) ? null : round)
  begin(picked, sequence + 1, player, tier)
}

function reward() {
  const positive = round.reward >= 0
  write('a-reward', signed(round.reward))
  const color = positive ? 'var(--mint)' : 'var(--sun)'
  $('a-reward').style.color = color
  $('reward-spark').style.color = color
  const min = Math.min(-0.15, ...rewardSeries),
    max = Math.max(0.15, ...rewardSeries)
  const y = (v) => (4 + ((max - v) * 48) / (max - min)).toFixed(1)
  plot('zero-line', 'M0 ' + y(0) + 'H300')
  plot(
    'reward-spark',
    'M' +
      rewardSeries.map((r, i) => 300 - 10 * (rewardSeries.length - 1 - i) + ' ' + y(r)).join('L'),
  )
}

// The graph samples the policy at 400 ms intervals. The caption and ring
// counter must agree on every displayed frame, even between those decisions.
function feedback(visible, previousTick = 0) {
  const { env } = round
  const gain = visible ? env.count - lastCount : 0
  if (!visible) eventUntil = 0
  celebrate(env, gain, visible)
  if (gain) eventUntil = env.tick + 1.6 * HZ
  if (env.won) write('reward-event', 'All rings landed!')
  else if (gain)
    write(
      'reward-event',
      gain > 0 ? '+' + gain + (gain === 1 ? ' ring' : ' rings') : 'Ring slipped off',
    )
  else if (round.recovery && visible && round.lastPress >= previousTick) {
    eventUntil = env.tick + 1.15 * HZ
    write('reward-event', 'Breaking a stall')
  } else if (env.count === env.rings.length) write('reward-event', 'Hold steady…')
  else if (env.tick >= eventUntil)
    write(
      'reward-event',
      env.count === 0
        ? 'Looking for a first ring'
        : env.count === env.rings.length - 1
          ? 'One ring to go!'
          : env.rings.length - env.count + ' rings to go',
    )
  lastCount = env.count
}

function render(dt) {
  const { env } = round
  paint(env, dt)
  const left = Math.max(0, 45 - env.tick / HZ)
  write('arena-time', left.toFixed(1))
  $('arena-clock').classList.toggle('urgent', left < 6)
  write('a-landed', env.count + ' / ' + env.rings.length)
  write('a-presses', round.presses + (round.presses === 1 ? ' press' : ' presses'))
  const dots = $('ring-strip').children
  for (let i = 0; i < dots.length; i++) dots[i].classList.toggle('landed', i < env.count)
  powerDisplays()
  if (round.done && $('arena-result').hidden) {
    const message = document.createElement('small')
    message.textContent = env.won
      ? (env.tick / HZ).toFixed(1) + 's · ' + round.presses + ' presses'
      : env.count + ' of ' + env.rings.length + ' landed'
    $('arena-result').classList.toggle('win', env.won)
    $('arena-result').replaceChildren(env.won ? 'Tank cleared! +5' : 'Time’s up', message)
    if (!shared && round.spec.type !== 'Demo') {
      scores.finished(
        {
          won: env.won,
          reward: round.reward,
          seconds: env.tick / HZ,
          presses: round.presses,
          landed: env.count,
          rings: env.rings.length,
        },
        following ? watched : env.tick / HZ,
      )
      localResults = [
        ...localResults.slice(-19),
        { round: sequence, type: round.spec.type, won: env.won, reward: round.reward },
      ]
      showResults(localResults)
    }
    $('arena-result').hidden = false
  }
}

function frame(now) {
  if (!active || paused || document.hidden) {
    lastTime = null
    return
  }
  frameId = requestAnimationFrame(frame)
  if (now - lastFrame < (lite ? 49 : 32)) return
  lastFrame = now
  if (
    now >= nextRetry &&
    !pending &&
    (!round || (!staticSite && now - lastPoll > (shared ? 1800 : 10000)))
  )
    update()
  if (!round) return
  const dt = lastTime === null ? 0 : Math.min(0.25, (now - lastTime) / 1000)
  lastTime = now
  watched += dt
  elapsed = following
    ? Math.max(0, (Date.now() - delay - startedAt) / 1000)
    : shared
      ? Math.max(0, (now + offset - startedAt) / 1000)
      : elapsed + dt
  const target = Math.floor(elapsed * HZ)
  // Late arrivals catch up in short batches. Rendering never decides a stroke.
  const previousTick = round.env.tick
  const budget = performance.now() + 12
  while (!round.done && round.env.tick < target) {
    const previous = round.decisions
    round.step()
    afterStep()
    if (round.lastPress === round.env.tick - 1) {
      jets[round.action] = { tick: round.lastPress, power: round.power }
    }
    if (round.decisions !== previous) {
      rewardSeries.push(round.reward)
      if (rewardSeries.length > 31) rewardSeries.shift()
      reward()
    }
    if (round.env.tick % 30 === 0 && performance.now() > budget) break
  }
  // Never show a fast-forward sequence when joining a match in progress.
  const joining = !round.done && target - round.env.tick > HZ / 4
  $('arena').toggleAttribute('data-joining', joining)
  if (round.env.tick !== previousTick) feedback(target - round.env.tick < HZ / 4, previousTick)
  if (joining) return
  render(dt)
  if (round.done && elapsed - round.env.tick / HZ > 3) {
    if (following) return
    if (!shared) next()
    else if (now - lastPoll > 450) lastPoll = -Infinity
  }
}
function wake() {
  cancelAnimationFrame(frameId)
  lastTime = null
  if (active && !paused && !document.hidden) frameId = requestAnimationFrame(frame)
}
function feed(message) {
  write('feed-status', message)
  $('feed-status').toggleAttribute('data-shared', (shared && message === 'On air') || following)
  $('arena-skip').hidden = shared
  $('arena-pause').hidden = shared
  $('boss-request').disabled = !round || message === 'Reconnecting'
  write(
    'channel-footer',
    following
      ? 'WaterRingZero · 2 min delay'
      : shared
        ? 'Request a boss tank in Watch'
        : 'WaterRingZero · Simulated play',
  )
  write('boss-request-label', shared ? 'Request boss' : 'Boss tank')
  $('boss-request').title = shared
    ? 'Request an extra difficult tank in the shared queue'
    : 'Watch the AI play an extra difficult tank now'
}
const fetchData = async (path) => {
  const r = await fetch(path, { cache: 'no-store', signal: AbortSignal.timeout(8000) })
  if (!r.ok) throw Error('Arena unavailable')
  return r
}
async function loadPlayer(file, episode) {
  const buffer = await (await fetchData(file)).arrayBuffer()
  if (buffer.byteLength !== 424980) throw Error('Incomplete checkpoint')
  const weights = new Float32Array(buffer)
  if (!weights.every(Number.isFinite)) throw Error('Invalid weights')
  return { episode, net: loadActor(weights) }
}
const liveActors = new Map()
async function publicPlayer(version) {
  if (!version) return packaged
  if (!Number.isSafeInteger(version) || version < 0) throw Error('Invalid player')
  if (liveActors.has(version)) return liveActors.get(version)
  const actor = await loadPlayer(source + 'actor-' + version + '.bin', version)
  liveActors.set(version, actor)
  if (liveActors.size > 3) liveActors.delete(liveActors.keys().next().value)
  return actor
}
async function tune() {
  if (joining || !schedule || !active || document.hidden) return
  joining = true
  try {
    const { round: item, stats: view, time } = liveView(schedule, Date.now())
    if (currentView?.updated !== view.updated || currentView?.phase !== view.phase)
      learning(view, time)
    else if (displayedTime !== Math.floor(time / 1000)) progress(view, time)
    displayedTime = Math.floor(time / 1000)
    if (detached || paused) return
    if (!item) {
      following = false
      feed('Exhibition')
      if (!round || (!player.episode && view.best)) {
        player = await publicPlayer(view.initialEpisode + view.best.episodes)
        if (!round) next()
      }
      return
    }
    if (!following || startedAt !== item.startedAt) {
      const actor = await publicPlayer(item.episode)
      if (detached || paused) return
      player = actor
      startedAt = item.startedAt
      following = true
      begin(item.spec, item.round, actor, item.tier)
      feed('Live · 2m delay')
    }
  } catch {
    // A GitHub edge can receive feed.json before the corresponding actor.
    following = false
    feed('Reconnecting')
    if (!round) next()
    await new Promise((resolve) => setTimeout(resolve, 4000))
  } finally {
    joining = false
  }
}
async function pullPublic() {
  const target = Date.now() - 30000
  nextPublicPoll = performance.now() + 60000 - (target % 60000)
  try {
    let data = await (await fetchData(source + slotName(target))).json()
    if (Date.now() - data.published > delay && !['paused', 'finished'].includes(data.phase)) {
      const latest = await (await fetchData(source + 'feed.json')).json()
      if (latest.published > data.published) data = latest
    }
    liveView(data, Date.now())
    if (!schedule || data.published >= schedule.published) schedule = data
  } catch {
    nextPublicPoll = performance.now() + 10000
    if (!schedule) {
      if (!round) next()
      feed('Preview')
    }
  }
  await tune()
}
// Refresh progress even when the viewer pauses their personal exhibition.
if (publicFeed)
  setInterval(() => {
    if (!active || document.hidden || !packaged) return
    if (!pending && performance.now() >= nextPublicPoll) update()
    else tune()
  }, 250)
$('rejoin').onclick = () => {
  if (paused) $('arena-pause').click()
  detached = false
  $('rejoin').hidden = true
  $('arena').scrollIntoView({ block: 'start', behavior: 'instant' })
  tune()
}
async function update() {
  pending = true
  lastPoll = performance.now()
  try {
    if (!packaged) {
      const [data, actor] = await Promise.all([
        fetchData('validation.json?v=13').then((r) => r.json()),
        loadPlayer('ppo.bin?v=10', 0),
      ])
      packaged = { ...actor, data, games: data.validation.at(-1).episodes }
      player = packaged
      learning(data)
    }
    if (publicFeed) return await pullPublic()
    if (staticSite) {
      if (!round) next()
      feed('Preview')
      return
    }
    const before = performance.now()
    const channel = await (await fetchData('channel.json')).json()
    if (channel.enabled) {
      offset = channel.serverTime - (before + performance.now()) / 2
      if (!shared || sequence !== channel.round || startedAt !== channel.startedAt) {
        const ep = channel.episode
        const actor =
          ep === 0
            ? packaged
            : ep === player.episode
              ? player
              : await loadPlayer('channel.bin?episode=' + ep, ep)
        begin(channel.spec, channel.round, actor, channel.tier, true)
        player = actor
        startedAt = channel.startedAt
      }
      shared = true
      scores.sync(channel)
      showResults(channel.recent ?? [])
      feed('On air')
    } else {
      if (shared) {
        shared = false
        round = null
        sequence = 0
      }
      feed('Exhibition')
    }
    if (before - lastStats > 10000) {
      lastStats = before
      try {
        stats = await (await fetchData('arena.json')).json()
        learning(stats)
        const version = (stats.initialEpisode ?? 0) + stats.best.episodes
        if (!shared && version && version !== player.episode) {
          player = await loadPlayer('arena.bin?episode=' + stats.best.episodes, version)
        }
      } catch {
        if (stats) learning({ ...stats, phase: 'offline' })
      }
      if (!broadcast) {
        const { supportUrl } = channel
        if (supportUrl && new URL(supportUrl).protocol === 'https:') {
          $('support-link').href = supportUrl
          $('support-link').hidden = false
        }
      }
    }
    if (!round) next()
    $('boss-request').disabled = false
  } catch {
    nextRetry = performance.now() + 4000
    if (stats) learning({ ...stats, phase: 'offline' })
    if (!round && packaged) next()
    feed(!round ? 'Retrying' : shared ? 'Reconnecting' : 'Preview')
  } finally {
    pending = false
  }
}
$('arena-skip').onclick = () => {
  if (round && !shared) {
    detach()
    next()
  }
}
$('arena-pause').onclick = () => {
  if (shared) return
  detach()
  paused = !paused
  const label = paused ? 'Resume exhibition' : 'Pause exhibition'
  $('arena-pause').title = label
  setAttribute('arena-pause', 'aria-label', label)
  $('arena-pause')
    .querySelector('path')
    .setAttribute('d', paused ? 'M7 5v14l11-7Z' : 'M8 5v14M16 5v14')
  wake()
}
document.addEventListener('visibilitychange', wake)
new IntersectionObserver(([entry]) => {
  active = entry.isIntersecting
  wake()
}).observe($('arena'))

const dialog = $('design')
const family = $('design-family'),
  pegs = $('design-pegs'),
  rings = $('design-rings'),
  tilt = $('design-tilt')
let layoutSeed = seed(),
  preview,
  design,
  sharing
for (const shape of shapes) family.add(new Option(shape, shape))
family.value = 'Dome'
function rebuild() {
  const cfg = shuffle(layoutSeed, family.value, +pegs.value)
  rings.max = Math.min(12, capacity(cfg.pegs, cfg.scale))
  for (const el of [pegs, rings, tilt])
    el.nextElementSibling.textContent = el.value + (el === tilt ? '°' : '')
  design = {
    seed: layoutSeed,
    family: family.value,
    pegs: +pegs.value,
    rings: +rings.value,
    tilt: +tilt.value,
  }
  try {
    const env = create(design.seed, challengeConfig(design))
    showGlass('design-tank', env)
    preview ??= renderer($('design-water'), $('design-objects'))
    preview(env, 0)
    $('design-go').disabled = false
    write('design-status', '')
  } catch {
    $('design-go').disabled = true
    write('design-status', 'Try fewer rings or remix the layout.')
  }
}
$('design-open').onclick = () => {
  sharing = shared
  write('design-go', sharing ? 'Submit to the arena' : 'Watch AI try my tank')
  write(
    'design-note',
    sharing
      ? 'Your layout will be public. The queue keeps the newest 32 entries. No name or photo is sent.'
      : 'The AI will try your tank now, on this device only.',
  )
  rebuild()
  dialog.showModal()
}
$('design-close').onclick = () => dialog.close()
$('design-reroll').onclick = () => {
  layoutSeed = seed()
  rebuild()
}
dialog.oninput = rebuild
$('design-go').onclick = async () => {
  if (!sharing) {
    if (shared || !player) {
      write('design-status', 'Reopen the builder once the arena connects.')
      return
    }
    next({
      seed: design.seed,
      config: challengeConfig(design),
      type: 'Viewer',
      title: 'Your ' + design.family,
      variable: true,
    })
    if (paused) $('arena-pause').click()
    dialog.close()
    $('arena').scrollIntoView()
    return
  }
  $('design-go').disabled = true
  write('design-status', await submit(design))
  $('design-go').disabled = false
}

async function submit(body) {
  try {
    const r = await fetch('challenges', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(8000),
    })
    if (r.status === 429)
      return 'Busy queue. Try again in ' + (r.headers.get('Retry-After') || 10) + ' seconds.'
    if (!r.ok) throw Error()
    const id = (await r.json()).id
    return body.kind === 'boss'
      ? 'Boss #' + id + ' requested. Watch for your number in the arena.'
      : 'Queued as Viewer #' + id + '. Look for your round in the arena.'
  } catch {
    return 'Could not confirm submission. Please try again later.'
  }
}

let messageTimer,
  requesting = false
$('boss-request').onclick = async () => {
  if (!round || requesting) return
  clearTimeout(messageTimer)
  if (shared) {
    requesting = true
    write('request-message', 'Requesting a boss tank…')
    write('request-message', await submit({ kind: 'boss', seed: seed() }))
    requesting = false
    messageTimer = setTimeout(() => write('request-message', ''), 18000)
  } else {
    next(makeBoss(seed()))
    if (paused) $('arena-pause').click()
    $('arena').scrollIntoView()
  }
}
