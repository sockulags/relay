import { registration } from './registration.js'
import { randomUUID } from 'node:crypto'
import { teamsPackage } from '../teams/manifest.js'
import { audience, agentIssue, guid } from '../shared/teams.js'
import { connectTeams } from './connectors.js'
import { account } from './login.js'
import { PublicError } from './providers.js'

const fail = (message) => {
  throw new PublicError(message)
}
const required = (value) => (typeof value === 'string' ? value.trim() : '')
const describe = (e, fallback) => (e instanceof PublicError ? e.message : fallback)

// Verify application credentials against Entra. A token alone cannot prove Teams delivery.
export async function verify({ client, tenant, secret }, request = fetch) {
  if (!guid.test(client) || !guid.test(tenant))
    fail('Kontrollera klient-ID och organisations-ID. Båda ska vara GUID.')
  if (!secret || secret.length > 1024) fail('Ange klienthemlighetens värde.')
  let response, data
  try {
    response = await request('https://login.microsoftonline.com/' + tenant + '/oauth2/v2.0/token', {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(12000),
      body: new URLSearchParams({
        client_id: client,
        client_secret: secret,
        grant_type: 'client_credentials',
        scope: 'https://api.botframework.com/.default',
      }),
    })
    data = await response.json()
  } catch {
    fail('Det gick inte att nå Microsoft Entra. Kontrollera nätverket.')
  }
  if (!response.ok || !data?.access_token) {
    const code = data?.error_codes?.[0]
    fail(
      {
        700016: 'Appen hittades inte i organisationen. Kontrollera båda ID-värdena.',
        7000215: 'Fel klienthemlighet. Kopiera Värde i Entra, inte hemlighetens ID.',
        7000222: 'Klienthemligheten har gått ut. Skapa en ny i Entra.',
        90002: 'Organisationen hittades inte. Kontrollera organisations-ID.',
      }[code] ||
        'Microsoft nekade inloggningen. Kontrollera registreringen och organisationens regler.',
    )
  }
}

export function createSetup({
  env,
  db,
  host = {},
  practice,
  allowed,
  background,
  daemon,
  models,
  refresh,
  hasSnow,
}) {
  const locked = practice || !!allowed.length || !!env.TEAMS_CLIENT_ID
  const verifyBot = host.verify || verify
  let pending = null,
    running = null,
    saved = null,
    busy = false,
    event = null,
    opening = false
  const report = (kind, message) => {
    event = { kind, message, time: Date.now() }
  }
  const quick = registration({ host, connect: host.connect || connectTeams, activate, validate })
  const status = () => ({
    quick: locked ? null : quick.status(),
    locked,
    desktop: host.settings?.() || null,
    secure: !!host.vault,
    event,
    saved: !!saved,
    busy,
    active: running
      ? {
          agent: running.agent,
          transport: running.transport,
          status: running.link.status(),
          issue:
            agent(running.agent)?.provider !== running.provider
              ? 'Svarsmotorn ändrades. Koppla från och välj agenten igen.'
              : agentIssue(agent(running.agent), hasSnow, running.ai, running.users.length),
        }
      : null,
  })
  const agent = (id) => db.get().agents.find((x) => x.id === id)
  function canRun(a) {
    return (
      !running ||
      (a.id === running.agent &&
        a.provider === running.provider &&
        !agentIssue(a, hasSnow, running.ai, running.users.length))
    )
  }
  function validate(c) {
    const a = agent(c.agent)
    const issue = agentIssue(a, hasSnow, c.ai, c.users.length)
    if (issue) fail(issue)
    if (c.provider !== a.provider) fail('Svarsmotorn ändrades. Bekräfta agenten på nytt.')
    if (a.provider !== 'rules' && !models.adapters.has(a.provider))
      fail('Installera svarsmotorn först. Se AI-leverantörer.')
  }
  async function activate(c, remember) {
    validate(c)
    const socket = c.transport === 'socket'
    let link
    try {
      link = await (host.connect || connectTeams)(
        {
          TEAMS_CLIENT_ID: c.client,
          TEAMS_CLIENT_SECRET: c.secret,
          TEAMS_TENANT_ID: c.tenant,
          TEAMS_CHANNEL_ID: c.channel,
          TEAMS_USERS: c.users.join(','),
          TEAMS_PORT: env.TEAMS_PORT,
          RELAY_TEAMS_TRANSPORT: c.transport,
        },
        (event, reply) =>
          running?.link === link && link ? daemon.mention(event, reply, c.agent) : undefined,
        report,
      )
      validate(c)
      if (remember) host.vault.write(c)
    } catch (e) {
      await link?.stop()
      fail(
        describe(
          e,
          link
            ? 'Kunde inte spara med datorns nyckelskydd. Försök utan att komma ihåg boten.'
            : socket
              ? 'WebSocket kunde inte ansluta. Kontrollera att den nya boten stöder Socket Mode eller välj HTTPS.'
              : 'Lyssnaren kunde inte starta. Kontrollera botporten och Microsoft-uppgifterna.',
        ),
      )
    }
    running = { ...c, link }
    saved = remember ? c : null
    allowed.splice(0, allowed.length, c.agent)
    if (c.ai && c.provider !== 'rules') background.push(c.agent)
    pending = null
    event = null
  }
  async function restoreSaved() {
    if (saved.app && !saved.channel && host.microsoft) {
      const profile = saved
      saved = null
      await quick.restore(profile)
    } else {
      await verifyBot(saved)
      await activate(saved, true)
    }
  }
  async function restore() {
    if (locked || !host.vault) return
    busy = true
    try {
      saved = host.vault.read()
      if (saved) {
        if (!guid.test(saved.tenant) || !guid.test(saved.client)) fail('Ogiltig sparad profil.')
        await restoreSaved()
      }
    } catch (e) {
      report('error', describe(e, 'Det gick inte att läsa den sparade anslutningen. Anslut på nytt.'))
    } finally {
      busy = false
    }
  }
  const actions = async (action, input = {}) => {
    if (action === 'status') return status()
    if (action === 'desktop' && host.configure && !practice) {
      host.configure(input.background === true, input.autostart === true)
      return status()
    }
    if (action === 'account' && !practice) {
      if (opening) fail('En inloggning pågår redan.')
      opening = true
      try {
        const result = await account(input.provider, input.login === true, env)
        await refresh()
        return result
      } finally {
        opening = false
      }
    }
    if (locked) fail('Den här installationen styrs av serverns miljö eller kör övningsläget.')
    if (action === 'quick-cancel' && host.microsoft) {
      quick.cancel()
      return status()
    }
    if (busy) fail('En ändring pågår redan.')
    busy = true
    try {
      if (action === 'stop') {
        const old = running
        running = null
        pending = null
        allowed.length = 0
        background.length = 0
        await old?.link.stop()
        await quick.reset()
        host.vault?.clear()
        saved = null
        event = null
        return { ...status(), busy: false }
      }
      if (running) fail('Koppla från den aktiva boten först.')
      if (action.startsWith('quick-')) {
        if (!host.microsoft || saved) fail('Använd skrivbordsappen utan en annan sparad anslutning.')
        const operation = {
          'quick-login': quick.login,
          'quick-create': quick.create,
          'quick-discover': quick.discover,
          'quick-bind': quick.bind,
        }[action]
        if (!operation) fail('Ogiltigt val.')
        pending = null
        await operation(input)
        return { ...status(), busy: false }
      }
      if (quick.status()?.app) fail('Slutför eller glöm den pågående installationen.')
      if (action === 'verify') {
        await quick.reset()
        const client = required(input.client).toLowerCase(),
          tenant = required(input.tenant).toLowerCase()
        const credentials = { client, tenant, secret: required(input.secret) }
        await verifyBot(credentials)
        pending = { key: randomUUID(), until: Date.now() + 30 * 60000, credentials }
        const key = pending.key
        setTimeout(() => {
          if (pending?.key === key) pending = null
        }, 30 * 60000).unref()
        return { key }
      }
      if (action === 'retry' && saved) {
        await restoreSaved()
        return { ...status(), busy: false }
      }
      if (!pending || pending.key !== input.key || Date.now() > pending.until)
        fail('Verifiera Microsoft-uppgifterna igen i steg 1.')
      const { credentials } = pending
      if (action === 'package') {
        try {
          return teamsPackage({
            TEAMS_CLIENT_ID: credentials.client,
            RELAY_DEVELOPER: required(input.developer),
            RELAY_WEB: required(input.web),
            RELAY_TERMS: required(input.terms),
            RELAY_PRIVACY: required(input.privacy),
          })
        } catch {
          fail('Ange utvecklarens namn och tre giltiga HTTPS-adresser.')
        }
      }
      if (action === 'start') {
        if (!['socket', 'https'].includes(input.transport)) fail('Välj en anslutning.')
        if (input.remember && !host.vault) fail('Säker lagring saknas.')
        let scope
        try {
          scope = audience(input.channel, input.users)
        } catch (e) {
          fail(e.message)
        }
        const a = agent(input.agent)
        if (!a || a.provider !== input.provider)
          fail('Agenten har ändrats. Ladda om och välj agent igen.')
        if (saved) fail('Glöm den tidigare anslutningen först.')
        await activate(
          {
            ...credentials,
            ...scope,
            agent: a.id,
            provider: a.provider,
            transport: input.transport,
            ai: input.ai === true && a.provider !== 'rules',
          },
          input.remember === true,
        )
        return { ...status(), busy: false }
      }
      fail('Ogiltigt val.')
    } finally {
      busy = false
    }
  }
  return { status, restore, actions, canRun, report }
}
