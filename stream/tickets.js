import { randomBytes } from 'node:crypto'

const capacity = 4096
const idleTimeout = 24 * 60 * 60 * 1000

// Each queue has its own in-memory sessions. Nothing identifying a viewer
// goes into a saved design or the public challenge feed.
export function createTickets(now, secure) {
  const sessions = new Map()

  function lookup(req) {
    const time = now()
    // Insertion order is the order of last use.
    for (const [id, session] of sessions) {
      if (time - session.touched < idleTimeout) break
      sessions.delete(id)
    }
    const token = req.headers.cookie?.match(/(?:^|;\s*)wrz_watch=([\w-]{32})(?:;|$)/)?.[1]
    const session = sessions.get(token)
    if (session) {
      sessions.delete(token)
      session.touched = time
      sessions.set(token, session)
    }
    return session
  }

  function watchTickets(req, res, channel) {
    if (!channel.enabled || !Number.isSafeInteger(channel.round) || channel.round < 1) return null
    const time = now()
    let session = lookup(req)
    if (!session) {
      if (sessions.size >= capacity) sessions.delete(sessions.keys().next().value)
      const token = randomBytes(24).toString('base64url')
      session = { tickets: 5, touched: time, credited: 0 }
      sessions.set(token, session)
      res.setHeader(
        'Set-Cookie',
        `wrz_watch=${token}; Path=/; HttpOnly; SameSite=Strict${secure ? '; Secure' : ''}`,
      )
    }

    // Completion can be visible during the results pause or at the next poll.
    // Time on a different round never qualifies a viewer for the previous one.
    const completed = channel.recent?.at(-1)?.round
    if (session.round === channel.round && session.first !== null && time - session.first >= 5000)
      session.eligible = true
    if (session.eligible && completed === session.round && session.credited < completed) {
      session.tickets++
      session.credited = completed
    }
    if (session.round !== channel.round) {
      session.round = channel.round
      session.first = completed === channel.round ? null : time
      session.eligible = false
    }
    return session.tickets
  }

  return { lookup, watchTickets }
}
