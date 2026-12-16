import test from 'node:test'
import assert from 'node:assert/strict'
import { starter, seeds, normalizeAll, examples, decide, simulate } from '../shared/engine.js'
import { runner } from '../server/runner.js'
import { store } from '../server/store.js'
import { lab } from '../server/lab.js'
import { serviceNow, parseMention } from '../server/connectors.js'
import { mkdirSync, writeFileSync, rmSync } from 'node:fs'

test('configuration prevents duplicate names, missing triggers and unsafe template fields', () => {
  assert.throws(() => normalizeAll([starter, { ...starter, id: 'bot' }]))
  assert.throws(() => normalizeAll([{ ...starter, snow: false, teams: false }]))
  assert.throws(() => normalizeAll([{ ...starter, template: '{env}' }]))
  assert.equal(normalizeAll(seeds).length, 3)
})
test('mention uses configured scope even for explicit incident ids', () => {
  const run = (text, a = starter) => decide(a, { type: 'teams', text }, examples)
  assert.equal(run('Status?').items.length, 1)
  assert.equal(run('INC001043').items.length, 0)
  assert.equal(run('P2', { ...starter, priority: 3 }).items[0].id, 'INC001043')
  assert.equal(run('Hej', { ...starter, keyword: 'status' }).action, 'none')
  assert.equal(run('hej', { ...starter, active: false }).state, 'ignored')
  assert.equal(run('inc001042', { ...starter, reply: false }).action, 'log')
  assert.equal(
    run('Hej', { ...starter, template: '{agent} {antal} {id} {rubrik} {grupp}' }).message,
    'Incidentvakt 1 INC001042 Inloggning ligger nere Driftteamet',
  )
  assert.equal(simulate(starter, { type: 'snow', item: examples[1] }, examples).state, 'ignored')
})
const policy = { tenant: 'org', users: ['alice'], channel: 'helpdesk' }
const activity = {
  id: '123',
  channelId: 'msteams',
  channelData: { tenant: { id: 'org' }, channel: { id: 'helpdesk' } },
  recipient: { id: 'bot' },
  from: { aadObjectId: 'alice', id: 'user' },
  entities: [{ type: 'mention', mentioned: { id: 'bot' }, text: '<at>Relay</at>' }],
  text: '<at>Relay</at> Pågår incidenter?',
}
test('only actual mentions by approved users in the selected tenant and channel are accepted', () => {
  assert.equal(parseMention(activity, policy).text, 'Pågår incidenter?')
  for (const modified of [{ channel: 'other' }, { tenant: 'other' }, { users: ['bob'] }])
    assert.equal(parseMention(activity, { ...policy, ...modified }), null)
  for (const modified of [{ entities: [] }, { channelId: 'other' }, { recipient: { id: 'user' } }])
    assert.equal(parseMention({ ...activity, ...modified }, policy), null)
})
test('Table API is GET-only, follows pagination and rejects empty credentials and invalid hosts', async () => {
  const urls = []
  const read = serviceNow(
    { SNOW_INSTANCE: 'test-only', SNOW_TOKEN: 'test-only' },
    async (url, options) => {
      assert.equal(url.origin, 'https://test-only.service-now.com')
      assert.equal(url.pathname, '/api/now/table/incident')
      assert.equal(options.method || 'GET', 'GET')
      assert.equal(options.redirect, 'error')
      urls.push(url.searchParams.get('sysparm_offset'))
      const records = urls.length === 1 ? examples : examples.slice(1)
      return Response.json(
        {
          result: records.map((i) => ({
            number: { value: i.id },
            priority: { value: String(i.priority) },
            short_description: { value: i.title },
            assignment_group: { display_value: i.group },
          })),
        },
        { headers: urls.length === 1 ? { link: '<page2>;rel="next"' } : {} },
      )
    },
  )
  assert.deepEqual((await read())[0], examples[0])
  assert.deepEqual(urls, ['0', '100'])
  assert.throws(() => serviceNow({ SNOW_INSTANCE: 'elsewhere.org' }))
  assert.throws(() => serviceNow({ SNOW_INSTANCE: 'sandbox' }))
  await assert.rejects(
    serviceNow(
      { SNOW_INSTANCE: 'sandbox', SNOW_TOKEN: 'test-only' },
      async () => new Response('', { status: 401 }),
    )(),
  )
})
test('same message retried during the first request produces a single reply and routes by name', async (t) => {
  const db = store(':memory:')
  t.after(() => db.close())
  let answers = [],
    reads = 0
  const daemon = runner({
    db,
    allowed: ['incidentvakt', 'support'],
    defaultAgent: starter.id,
    read: async () => {
      reads++
      return examples
    },
  })
  const send = (message) => answers.push(message)
  const e = parseMention(activity, policy)
  await Promise.all([daemon.mention(e, send), daemon.mention(e, send)])
  assert.equal(answers.length, 1)
  assert.match(answers[0], /INC001042/)
  await daemon.mention({ id: '2', text: 'Support: hej' }, send)
  assert.match(answers[1], /lösenord/)
  assert.equal(reads, 1)
  assert.equal(db.recent()[0].agent, 'support')
})
test('polling baselines first, survives restart, dedupes, reports changes and respects pause', async (t) => {
  const path = 'tests/.db-' + crypto.randomUUID()
  mkdirSync(path)
  const read = lab(path)
  let now = 0,
    sent = []
  const open = () => store(path + '/test.sqlite')
  let db = open()
  t.after(() => {
    db.close()
    rmSync(path, { recursive: true })
  })
  const agent = { ...starter, notify: true, every: 1 }
  db.put([agent], 1)
  assert.throws(() => db.put(seeds, 1))
  const begin = () =>
    runner({ db, allowed: [agent.id], now: () => now, read, notify: async (txt) => sent.push(txt) })
  let daemon = begin()
  await daemon.tick()
  assert.equal(sent.length, 0)
  db.close()
  db = open()
  daemon = begin()
  await daemon.tick()
  assert.equal(sent.length, 0)
  writeFileSync(
    path + '/incidenter.json',
    JSON.stringify([{ ...examples[0], title: 'Ny rubrik' }, examples[1]]),
  )
  now = 59999
  await daemon.tick()
  assert.equal(sent.length, 0)
  now = 60000
  await Promise.all([daemon.tick(), daemon.tick()])
  assert.equal(sent.length, 1)
  assert.match(sent[0], /Ny rubrik/)
  now += 60000
  await daemon.tick()
  assert.equal(sent.length, 1)
  db.put([{ ...agent, active: false }], db.get().revision)
  writeFileSync(path + '/incidenter.json', JSON.stringify(examples))
  now += 60000
  await daemon.tick()
  assert.equal(sent.length, 1)
})
test('pause during an in-flight read cancels delivery', async (t) => {
  const db = store(':memory:')
  t.after(() => db.close())
  let done
  const lookup = new Promise((r) => (done = r))
  const daemon = runner({ db, read: () => lookup, allowed: [starter.id], defaultAgent: starter.id })
  let count = 0
  const task = daemon.mention({ id: '1', text: 'P1' }, () => count++)
  db.put([{ ...starter, active: false }], 1)
  done(examples)
  await task
  assert.equal(count, 0)
})
test('connector errors are logged without leaking details or returning a false all-clear', async (t) => {
  const db = store(':memory:')
  t.after(() => db.close())
  const daemon = runner({
    db,
    read: async () => {
      throw Error('sensitive')
    },
    allowed: [starter.id],
    defaultAgent: starter.id,
  })
  let sent = 0
  await daemon.mention({ id: '2', text: 'P1' }, () => sent++)
  assert.equal(sent, 0)
  assert.equal(db.recent()[0].state, 'error')
  assert.doesNotMatch(JSON.stringify(db.recent()), /sensitive/)
})
