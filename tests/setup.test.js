import test from 'node:test'
import assert from 'node:assert/strict'
import { unzipSync, strFromU8 } from 'fflate'
import { verify, createSetup } from '../server/setup.js'
import { channelId, audience, agentIssue } from '../shared/teams.js'
import { store } from '../server/store.js'
import { runner } from '../server/runner.js'
import { parseMention, connectTeams } from '../server/connectors.js'
import { createServer } from 'node:net'
import { once } from 'node:events'
import { randomUUID } from 'node:crypto'
import { account } from '../server/login.js'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'

const tenant = randomUUID(),
  client = randomUUID(),
  user = randomUUID()
const channel = '19:test@thread.tacv2'
const deep = 'https://teams.microsoft.com/l/channel/19%3Atest%40thread.tacv2/Team?groupId=other'
const credentials = { client, tenant, secret: 'synthetic-test-secret' }
const config = {
  agent: 'support',
  provider: 'rules',
  users: user,
  channel: deep,
  transport: 'socket',
}
test('Teams accepts a real channel link and restricts audience and subscriptions', () => {
  assert.equal(channelId(deep), channel)
  assert.equal(channelId('https://example.org/l/channel/19:fake@thread.tacv2/x'), '')
  assert.throws(() => audience(channel, 'name@company.invalid'))
  assert.deepEqual(audience(channel, user + ',' + user), { channel, users: [user] })
  assert.ok(agentIssue({ teams: true, reply: true, active: true, provider: 'codex' }, false, true, 2))
  const report = []
  assert.equal(
    parseMention(
      { channelId: 'msteams', id: '1', channelData: { tenant: { id: tenant } } },
      { tenant, channel },
      (m) => report.push(m),
    ),
    null,
  )
  assert.match(report[0], /Fel kanal/)
})
test('Microsoft verification uses tenant-scoped client credentials, never returns a token or echoes the OAuth response', async () => {
  let called = false
  const verifyRequest = async (url, opts) => {
    called = true
    assert.equal(url, 'https://login.microsoftonline.com/' + tenant + '/oauth2/v2.0/token')
    assert.equal(opts.redirect, 'error')
    assert.equal(opts.body.get('scope'), 'https://api.botframework.com/.default')
    assert.equal(opts.body.get('client_secret'), credentials.secret)
    return Response.json({ access_token: 'never-return' })
  }
  await assert.rejects(verify({ ...credentials, tenant: 'evil/..' }, verifyRequest), /GUID/)
  assert.equal(called, false)
  assert.equal(await verify(credentials, verifyRequest), undefined)
  await assert.rejects(
    verify(credentials, async () =>
      Response.json(
        { error_codes: [7000215], error_description: credentials.secret },
        { status: 401 },
      ),
    ),
    (e) => e.message.includes('Fel klienthemlighet') && !e.message.includes(credentials.secret),
  )
})
function setup(t, options = {}) {
  const db = store(':memory:')
  t.after(() => db.close())
  const allowed = [],
    background = [],
    state = { stops: 0 }
  const host = {
    verify: async () => {},
    connect: async (env, fn, report, discover) => {
      state.discover = discover
      state.env = env
      state.handle = fn
      state.report = report
      return {
        stop: () => {
          state.stops++
        },
        status: () => 'ready',
      }
    },
    ...options,
  }
  function fresh() {
    const settings = {
      env: {},
      db,
      host,
      allowed,
      background,
      models: { adapters: new Map() },
      daemon: runner({ db, allowed, defaultAgent: 'incidentvakt' }),
    }
    return createSetup(settings)
  }
  return { state, allowed, background, fresh, ...fresh() }
}
test('verified wizard packages, activates the Support agent, diagnoses and disconnects without leaking data', async (t) => {
  const { actions, state, status, allowed } = setup(t)
  await assert.rejects(actions('start', config), /Verifiera/)
  const { key } = await actions('verify', credentials)
  const info = {
    key,
    web: 'https://example.org',
    terms: 'https://example.org/terms',
    privacy: 'https://example.org/privacy',
    developer: 'Test',
  }
  await assert.rejects(actions('package', { ...info, web: 'http://example.org' }))
  const files = unzipSync(await actions('package', info))
  assert.equal(Object.keys(files).length, 3)
  const manifest = strFromU8(files['manifest.json'])
  assert.deepEqual(JSON.parse(manifest).bots[0].scopes, ['team'])
  assert.equal(JSON.parse(manifest).id, client)
  assert.ok(!manifest.includes(credentials.secret))
  await assert.rejects(actions('start', { key, ...config, agent: 'incidentvakt' }), /ServiceNow/)
  const out = await actions('start', { key, ...config })
  assert.ok(!JSON.stringify(out).includes(credentials.secret))
  assert.equal(out.busy, false)
  assert.equal(out.active.status, 'ready')
  assert.equal(state.env.TEAMS_CHANNEL_ID, channel)
  assert.deepEqual(allowed, ['support'])
  const replies = []
  const event = { id: 'mock-post', text: 'Hej' }
  await state.handle(event, (s) => replies.push(s))
  assert.match(replies[0], /Beskriv problemet/)
  state.report('sent', 'Klart')
  assert.equal(status().event.kind, 'sent')
  await actions('stop')
  assert.equal(state.stops, 1)
  assert.deepEqual(allowed, [])
  await assert.rejects(actions('start', { key, ...config }), /Verifiera/)
  await state.handle({ ...event, id: 'stale' }, (s) => replies.push(s))
  assert.equal(replies.length, 1)
})
test('desktop restores only explicitly saved settings and forgets the encrypted profile on disconnect', async (t) => {
  let saved = null
  const vault = {
    write: (c) => {
      saved = c
    },
    read: () => saved,
    clear: () => {
      saved = null
    },
  }
  const { actions, fresh, allowed } = setup(t, { vault })
  const { key } = await actions('verify', credentials)
  await actions('start', { key, ...config, remember: true })
  assert.ok(saved)
  allowed.length = 0
  const restart = fresh()
  await restart.restore()
  assert.equal(restart.status().active.agent, 'support')
  await restart.actions('stop')
  assert.equal(saved, null)
})
test('failed socket connection leaves live privileges unchanged and its error private', async (t) => {
  const { actions, allowed, background, status } = setup(t, {
    connect: async () => {
      throw Error(credentials.secret)
    },
  })
  const { key } = await actions('verify', credentials)
  await assert.rejects(
    actions('start', { key, ...config }),
    (e) => e.message.includes('WebSocket') && !e.message.includes(credentials.secret),
  )
  assert.deepEqual([allowed, background], [[], []])
  assert.equal(status().active, null)
})
test('installed login clients run only predefined commands and their output remains private', async (t) => {
  const dir = mkdtempSync(process.cwd() + '/tests/.lab-')
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const cli = dir + '/client'
  writeFileSync(
    cli,
    `#!/usr/bin/env node
if(process.env.TEAMS_CLIENT_SECRET) process.exit(1)
if(!['login','login status','auth login --claudeai','auth status --json','login --status'].includes(process.argv.slice(2).join(' ')))process.exit(2)
console.log(JSON.stringify({loggedIn:true,secret:'not-public'}))
`,
    { mode: 0o700 },
  )
  for (const id of ['codex', 'claude', 'antigravity']) {
    const result = await account(id, true, {
      PATH: process.env.PATH,
      TEAMS_CLIENT_SECRET: 'hidden',
      ['RELAY_' + id.toUpperCase() + '_BIN']: cli,
    })
    assert.equal(result.ok, true)
    assert.ok(!JSON.stringify(result).includes('not-public'))
  }
})
test('real Microsoft SDK starts an authenticated HTTP listener and cleans it up', async () => {
  const server = createServer().listen(0, '127.0.0.1')
  await once(server, 'listening')
  const { port } = server.address()
  server.close()
  await once(server, 'close')
  const env = {
    TEAMS_CLIENT_ID: client,
    TEAMS_CLIENT_SECRET: credentials.secret,
    TEAMS_TENANT_ID: tenant,
    TEAMS_CHANNEL_ID: channel,
    TEAMS_USERS: user,
    TEAMS_PORT: port,
  }
  let count = 0
  const link = await connectTeams(env, () => {
    count++
  })
  try {
    assert.equal(link.status(), 'listening')
    const r = await fetch('http://127.0.0.1:' + port + '/api/messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"type":"message"}',
    })
    assert.equal(r.status, 401)
    assert.equal(count, 0)
  } finally {
    await link.stop()
  }
  assert.equal(link.status(), 'stopped')
})

const me = { user, tenant, username: 'test@example.invalid' }
const bot = { ...credentials, app: randomUUID(), socket: true }
test('desktop creates once after explicit consent, discovers only owner teams, then limits the reply to the selected channel', async (t) => {
  let creates = 0,
    closes = 0
  const { actions, status, state, allowed } = setup(t, {
    microsoft: () => ({
      login: async () => me,
      create: async () => {
        creates++
        return bot
      },
      close: () => {
        closes++
      },
    }),
  })
  const { attempt } = (await actions('quick-login')).quick.account
  await assert.rejects(actions('quick-create', { attempt, consent: false }), /bekräfta/)
  await assert.rejects(actions('quick-create', { attempt: randomUUID(), consent: true }), /bekräfta/)
  await assert.rejects(
    actions('quick-create', { attempt, consent: true, remember: true }),
    /Nyckelskydd/,
  )
  assert.equal(creates, 0)
  const created = await actions('quick-create', { attempt, consent: true })
  await assert.rejects(actions('quick-create', { attempt, consent: true }), /bekräfta/)
  assert.equal(creates, 1)
  assert.equal(closes, 1)
  assert.equal(created.quick.app.id, bot.app)
  assert.equal(created.quick.account, null)
  assert.ok(!JSON.stringify(created).includes(bot.secret))
  assert.equal(state.handle, null)
  assert.deepEqual(allowed, [])
  const team = '19:myteam@thread.tacv2'
  const activity = {
    channelId: 'msteams',
    type: 'installationUpdate',
    from: { aadObjectId: user },
    channelData: { tenant: { id: tenant }, team: { id: team } },
  }
  let reads = 0
  const api = {
    teams: {
      getById: async (id) => {
        reads++
        assert.equal(id, team)
        return { name: 'Utveckling' }
      },
      getConversations: async () => [
        { id: channel, name: 'Test' },
        { type: 'private', id: '19:limited@thread.tacv2' },
        { id: 'invalid' },
      ],
    },
  }
  for (const patch of [
    { from: { aadObjectId: randomUUID() } },
    { channelData: { tenant: { id: randomUUID() }, team: { id: team } } },
    { type: 'message', entities: [] },
  ]) {
    await state.discover({ api, activity: { ...activity, ...patch } })
  }
  assert.equal(reads, 0)
  await state.discover({ api, activity })
  assert.deepEqual(status().quick.teams[0].channels, [{ id: channel, name: 'Test' }])
  await assert.rejects(
    actions('quick-bind', { ...config, channel: '19:other@thread.tacv2', team }),
    /Välj en kanal/,
  )
  assert.equal(state.stops, 0)
  const active = await actions('quick-bind', { ...config, team, users: randomUUID() })
  assert.equal(state.stops, 1)
  assert.equal(active.active.status, 'ready')
  assert.equal(state.env.TEAMS_CHANNEL_ID, channel)
  assert.equal(state.env.TEAMS_USERS, user)
  assert.deepEqual(allowed, ['support'])
  assert.ok(!JSON.stringify(active).includes(bot.secret))
  const replies = []
  await state.handle({ id: 'owner-message', text: 'Hej' }, (s) => replies.push(s))
  assert.match(replies[0], /Beskriv problemet/)
  await actions('stop')
  assert.equal(state.stops, 2)
})
test('unbound bot resumes after restart and network failure without creating a duplicate', async (t) => {
  let record
  const vault = {
    write: (data) => {
      record = data
    },
    read: () => record,
    clear: () => {
      record = null
    },
  }
  const { actions } = setup(t, {
    vault,
    microsoft: () => ({ login: () => me, create: () => bot, close() {} }),
    connect: () => {
      throw Error(bot.secret)
    },
  })
  const { attempt } = (await actions('quick-login')).quick.account
  const created = await actions('quick-create', { attempt, consent: true, remember: true })
  assert.match(created.quick.issue, /Anslut|anslut/)
  assert.ok(!JSON.stringify(created).includes(bot.secret))
  assert.equal(record.app, bot.app)
  const restart = setup(t, { vault, microsoft: () => assert.fail('second login') })
  await restart.restore()
  assert.equal(restart.status().quick.ready, true)
  await restart.actions('quick-bind', config)
  assert.equal(record.channel, channel)
  await restart.actions('stop')
  assert.equal(record, null)
})
test('personal accounts, cancelled login and mismatched organization never activate a bot', async (t) => {
  let login = () => ({ ...me, tenant: '9188040d-6c67-4c5b-b112-36a304b66dad' }),
    cancel
  const { actions, status } = setup(t, {
    microsoft: () => ({
      login,
      create: () => ({ ...bot, tenant: randomUUID() }),
      close() {
        cancel?.(Error('abort'))
      },
    }),
  })
  await assert.rejects(actions('quick-login'), /skolkonto/)
  login = () =>
    new Promise((resolve, reject) => {
      cancel = reject
    })
  const pending = actions('quick-login')
  await new Promise((resolve) => setImmediate(resolve))
  await actions('quick-cancel')
  await pending
  assert.equal(status().quick.account, null)
  login = () => me
  const { attempt } = (await actions('quick-login')).quick.account
  await assert.rejects(actions('quick-create', { attempt, consent: true }), /Registreringen/)
  assert.equal(status().quick.app, null)
  assert.equal(status().active, null)
})
