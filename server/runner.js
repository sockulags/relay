import { decide, matches, renderText } from '../shared/engine.js'

const fingerprint = (i) => JSON.stringify([i.priority, i.title, i.group])
const failure = (a, type, message, input = '') => ({
  agent: a.id,
  name: a.name,
  action: 'none',
  type,
  state: 'error',
  input,
  message,
  items: [],
  trace: [message],
})
export function runner({
  db,
  ai,
  practice = false,
  allowed,
  read,
  notify,
  defaultAgent,
  now = Date.now,
  canRun = () => true,
}) {
  const due = new Map(),
    busy = new Set()
  const enabled = () =>
    db.get().agents.filter((a) => (practice || allowed.includes(a.id)) && a.active && canRun(a))
  const current = (a) => enabled().some((x) => JSON.stringify(a) === JSON.stringify(x))
  const status = { lastPoll: 0, lastError: null }
  let cached = null,
    pending
  async function lookup() {
    if (!read) throw Error('ServiceNow saknas')
    if (cached && now() - cached.when < (practice ? 1000 : 15000)) return cached.list
    if (!pending)
      pending = read()
        .then((list) => {
          cached = { list, when: now() }
          status.lastPoll = Date.now()
          status.lastError = null
          return list
        })
        .catch((err) => {
          status.lastError = 'Läsning från ServiceNow misslyckades.'
          throw err
        })
        .finally(() => (pending = null))
    return pending
  }
  async function mention(event, reply, fallback = defaultAgent) {
    const agents = enabled()
      .filter((a) => a.teams)
      .sort((a, b) => b.name.length - a.name.length)
    const txt = event.text.toLowerCase()
    const named = agents.find(
      (a) =>
        txt === a.name.toLowerCase() ||
        [' ', ':', ','].some((sep) => txt.startsWith(a.name.toLowerCase() + sep)),
    )
    const agent = named || agents.find((a) => a.id === fallback)
    if (!agent || !db.claim('teams:' + event.id)) return
    const text = named ? event.text.slice(named.name.length).replace(/^[\s,:]+/, '') : event.text
    try {
      const expected = decide(agent, { type: 'teams', text })
      let list = []
      if (agent.snow && expected.state === 'ok') {
        try {
          list = await lookup()
        } catch {
          return db.record(
            failure(
              agent,
              'teams',
              'ServiceNow kunde inte läsas. Kontrollera anslutning och behörigheter.',
            ),
          )
        }
      }
      if (!current(agent)) return
      const facts = decide(agent, { type: 'teams', text }, list)
      const result = ai ? await ai.enrich(agent, facts, { current: () => current(agent) }) : facts
      if (!current(agent)) return
      if (result.action === 'reply') await reply(renderText(result))
      return db.record(result)
    } catch {
      return db.record(
        failure(
          agent,
          'teams',
          'Kunde inte skicka svaret. Kontrollera att boten finns i teamet och har rätt att svara.',
        ),
      )
    }
  }
  async function poll(a) {
    if (busy.has(a.id)) return
    busy.add(a.id)
    try {
      const rows = (await lookup()).filter((row) => matches(a, row))
      if (!current(a)) return
      const filter = JSON.stringify([a.group, a.priority])
      const prev = db.baseline(a.id)
      const snapshot = Object.fromEntries(rows.map((row) => [row.id, fingerprint(row)]))
      const initial = !prev || prev.filter !== filter
      const updates = initial ? [] : rows.filter((row) => prev.snapshot[row.id] !== snapshot[row.id])
      // Checkpoint before notifications. Never replay a batch after a crash.
      db.checkpoint(a.id, { snapshot, filter })
      if (!updates.length) {
        const message = initial
          ? 'Baslinje sparad · ' + rows.length + ' matchningar. Inga aviseringar.'
          : 'Inga nya eller ändrade incidenter.'
        db.record({
          type: 'snow',
          agent: a.id,
          name: a.name,
          state: 'ok',
          input: 'Schemalagd kontroll',
          action: 'log',
          items: [],
          message,
          trace: [message],
        })
      }
      const alerts = []
      for (const [index, item] of updates.entries()) {
        if (!current(a)) return
        const facts = decide(a, { type: 'snow', item })
        let result = facts
        if (ai && a.provider !== 'rules') {
          const response = index < 5 ? await ai.enrich(a, facts, { current: () => current(a) }) : null
          if (!current(a)) return
          // Keep the factual incident alert even if generation is unavailable or the batch is large.
          if (response?.state === 'ok') result = response
          else
            result = {
              ...facts,
              message: 'Incident registrerad utan AI-sammanfattning.',
              trace: [
                ...facts.trace,
                response?.message || 'Max fem AI-sammanfattningar per kontroll.',
              ],
            }
        }
        if (result.action === 'alert') alerts.push(result)
        else db.record(result)
      }
      if (alerts.length && current(a)) {
        try {
          if (!notify) throw Error('Ingen godkänd kanal')
          const summary = alerts.slice(0, 5).map(renderText).join('\n\n')
          await notify(
            a.name +
              ' · ' +
              alerts.length +
              ' ändringar\n' +
              summary.slice(0, 3500) +
              (alerts.length > 5 ? '\nFler i Relay.' : ''),
          )
          for (const entry of alerts)
            db.record({
              ...entry,
              trace: [...entry.trace, practice ? 'Simulerad avisering' : 'Samlad avisering skickad'],
            })
        } catch {
          for (const entry of alerts)
            db.record({
              ...entry,
              state: 'error',
              action: 'log',
              message: 'Avisering uteblev. Granska kanalens inställningar.',
              trace: [...entry.trace, 'Ingen bekräftad leverans'],
            })
        }
      }
    } catch {
      db.record(
        failure(
          a,
          'snow',
          'Kontrollen eller aviseringen misslyckades. Granska ServiceNow och Teams.',
        ),
      )
    } finally {
      busy.delete(a.id)
    }
  }
  async function tick() {
    if (!read) return
    const tasks = []
    for (const a of enabled().filter((a) => a.snow)) {
      const prev = due.get(a.id)
      if (prev?.time > now() && prev.config === JSON.stringify(a)) continue
      due.set(a.id, { time: now() + a.every * (practice ? 2000 : 60000), config: JSON.stringify(a) })
      tasks.push(poll(a))
    }
    await Promise.all(tasks)
  }
  return { tick, mention, status }
}
