import { randomUUID } from 'node:crypto'
import { guid, channelId } from '../shared/teams.js'
import { PublicError } from './providers.js'

function fail(message) {
  throw new PublicError(message)
}
const personal = '9188040d-6c67-4c5b-b112-36a304b66dad'

// An install activity or an explicit mention from the signed-in owner identifies
// a team. Never enumerate the user's other teams or request chat history.
export async function inspectTeam({ activity, api }, tenant, user) {
  const data = activity.channelData
  if (
    activity.channelId !== 'msteams' ||
    data?.tenant?.id?.toLowerCase() !== tenant ||
    activity.from?.aadObjectId?.toLowerCase() !== user ||
    !data.team?.id
  )
    return
  if (
    activity.type === 'message' &&
    (!activity.recipient?.id ||
      !activity.entities?.some(
        (e) => e.type === 'mention' && e.mentioned?.id === activity.recipient.id,
      ))
  )
    return
  const id = data.team.id
  if (!channelId(id) && !guid.test(id)) return
  const [detail, list] = await Promise.all([
    api.teams.getById(id).catch(() => null),
    api.teams.getConversations(id).catch(() => []),
  ])
  const channels = (list || [])
    .filter((c) => (!c.type || c.type === 'standard') && channelId(c.id))
    .map((c) => ({ id: c.id, name: c.name || 'Allmänt' }))
  const selected = channelId(data.channel?.id)
  if (!channels.length && selected && (!data.channel.type || data.channel.type === 'standard'))
    channels.push({ id: selected, name: data.channel.name || 'Vald kanal' })
  return { id, name: detail?.name || data.team.name || 'Mitt team', channels, selected }
}

export function registration({ host, connect, activate, validate }) {
  let session,
    identity,
    profile,
    remember = false,
    listener,
    issue = '',
    phase = ''
  let cancelled = false
  const teams = new Map()
  function cancel() {
    if (phase !== 'login') return
    cancelled = true
    logout()
  }
  function status() {
    if (!host.microsoft) return null
    return {
      phase,
      issue,
      remember,
      account: identity
        ? { username: identity.username, tenant: identity.tenant, attempt: identity.attempt }
        : null,
      app: profile ? { id: profile.app, tenant: profile.tenant, socket: profile.socket } : null,
      ready: listener?.status() === 'ready',
      teams: [...teams.values()],
    }
  }
  function logout() {
    session?.close()
    session = null
    identity = null
  }
  async function reset() {
    logout()
    profile = null
    remember = false
    issue = ''
    teams.clear()
    const old = listener
    listener = null
    await old?.stop()
  }
  async function login() {
    if (profile) fail('Det finns redan en registrering på datorn.')
    logout()
    phase = 'login'
    cancelled = false
    try {
      session = await host.microsoft()
      if (cancelled) return logout()
      const account = await session.login()
      if (cancelled) return logout()
      if (
        !guid.test(account.user) ||
        !guid.test(account.tenant) ||
        account.tenant.toLowerCase() === personal
      )
        fail('Använd ett arbets- eller skolkonto med Teams.')
      identity = { ...account, attempt: randomUUID() }
    } catch (error) {
      logout()
      if (cancelled) return
      if (error instanceof PublicError) throw error
      fail(
        'Inloggningen avbröts eller blockerades. Öppna Microsofts inloggning igen eller använd manuell anslutning.',
      )
    } finally {
      phase = ''
    }
  }
  async function discover() {
    if (!profile) fail('Ingen bot att ansluta till.')
    if (listener?.status() === 'ready') return
    const bot = profile
    issue = ''
    phase = 'connect'
    try {
      await listener?.stop()
      listener = null
      listener = await connect(
        {
          TEAMS_CLIENT_ID: bot.client,
          TEAMS_CLIENT_SECRET: bot.secret,
          TEAMS_TENANT_ID: bot.tenant,
          TEAMS_USERS: bot.users[0],
          RELAY_TEAMS_TRANSPORT: 'socket',
        },
        null,
        () => {},
        async (context) => {
          const team = await inspectTeam(context, bot.tenant, bot.users[0])
          if (team && profile === bot && teams.size < 50) teams.set(team.id, team)
        },
      )
    } catch {
      issue = !bot.socket
        ? 'Microsoft kunde inte aktivera Socket Mode. Kontrollera botens inställningar i Teams Developer Portal och försök ansluta igen.'
        : 'Boten är registrerad. Kontrollera Socket Mode för boten i Teams Developer Portal. Vänta någon minut och försök ansluta igen.'
    } finally {
      phase = ''
    }
  }
  async function create(input) {
    if (
      !identity ||
      !session ||
      input.attempt !== identity.attempt ||
      input.consent !== true ||
      profile
    )
      fail('Logga in och bekräfta rätt organisation först.')
    if (input.remember && !host.vault) fail('Nyckelskydd är inte tillgängligt.')
    phase = 'create'
    try {
      const data = await session.create()
      if (
        !guid.test(data.client) ||
        !guid.test(data.app) ||
        !data.secret ||
        data.tenant?.toLowerCase() !== identity.tenant.toLowerCase()
      )
        throw Error()
      profile = {
        client: data.client,
        app: data.app,
        tenant: data.tenant.toLowerCase(),
        secret: data.secret,
        users: [identity.user.toLowerCase()],
        transport: 'socket',
        socket: !!data.socket,
      }
    } catch (error) {
      if (error?.message === 'Session unavailable')
        fail('Microsoft-sessionen har gått ut. Logga in på nytt.')
      if (error?.message === 'permission')
        fail(
          'Microsoft nekade Teams Developer CLI åtkomst till Graph eller Developer Portal. Be IT kontrollera behörigheterna Application.ReadWrite.All och AppDefinitions.ReadWrite. Ingen registrering påbörjades.',
        )
      fail(
        'Registreringen kunde inte slutföras. Kontrollera med IT att appregistrering och Teams Developer CLI är tillåtna. Kontrollera även Entra och Developer Portal före ett nytt försök. Delar av appen kan redan finnas.',
      )
    } finally {
      logout()
      phase = ''
    }
    if (input.remember) {
      try {
        host.vault.write(profile)
        remember = true
      } catch {
        fail(
          'Boten skapades men kunde inte sparas. Håll Relay öppet medan du slutför installationen.',
        )
      }
    }
    await discover()
  }
  async function restore(data) {
    profile = data
    remember = true
    await discover()
  }
  async function bind(input) {
    const channel = channelId(input.channel)
    if (!profile || !channel) fail('Välj en kanal eller klistra in kanallänken från Teams.')
    if (input.team && !teams.get(input.team)?.channels.some((c) => c.id === channel))
      fail('Välj en kanal i det installerade teamet.')
    const config = {
      ...profile,
      channel,
      agent: input.agent,
      provider: input.provider,
      ai: input.ai === true && input.provider !== 'rules',
    }
    validate(config)
    phase = 'bind'
    try {
      await listener?.stop()
      listener = null
      await activate(config, remember)
      await reset()
    } catch (e) {
      issue = 'Det gick inte att starta. Försök ansluta igen utan att skapa en ny app.'
      throw e
    } finally {
      phase = ''
    }
  }
  return { status, login, cancel, create, reset, restore, discover, bind }
}
