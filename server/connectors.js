import { incident } from '../shared/engine.js'

// A read-only adapter for the ServiceNow Table API. Require a dedicated ACL-scoped user.
export function serviceNow(env, request = fetch) {
  if (!env.SNOW_INSTANCE) return null
  if (!/^[a-z0-9][a-z0-9-]{0,62}$/i.test(env.SNOW_INSTANCE))
    throw Error('SNOW_INSTANCE ska vara instansnamnet.')
  if (!env.SNOW_TOKEN && !(env.SNOW_USER && env.SNOW_PASSWORD))
    throw Error('Autentisering saknas för ServiceNow.')
  const authorization = env.SNOW_TOKEN
    ? 'Bearer ' + env.SNOW_TOKEN
    : 'Basic ' + Buffer.from(env.SNOW_USER + ':' + env.SNOW_PASSWORD).toString('base64')
  return async function read() {
    const out = []
    for (let page = 0; page < 20; page++) {
      const url = new URL('https://' + env.SNOW_INSTANCE + '.service-now.com/api/now/table/incident')
      url.search = new URLSearchParams({
        sysparm_query: 'active=true^ORDERBYsys_id',
        sysparm_fields: 'number,priority,short_description,assignment_group',
        sysparm_display_value: 'all',
        sysparm_limit: '100',
        sysparm_offset: String(page * 100),
        sysparm_exclude_reference_link: 'true',
      })
      const res = await request(url, {
        headers: { authorization, accept: 'application/json' },
        redirect: 'error',
        signal: AbortSignal.timeout(12000),
      })
      if (!res.ok) throw Error('ServiceNow HTTP ' + res.status)
      const { result } = await res.json()
      if (!Array.isArray(result)) throw Error('Ogiltigt svar från ServiceNow')
      for (const row of result)
        out.push(
          incident({
            id: row.number?.value,
            priority: Number(row.priority?.value),
            title: row.short_description?.value || 'Rubrik saknas',
            group: row.assignment_group?.display_value,
          }),
        )
      if (!res.headers.get('link')?.includes('rel="next"') && result.length < 100) return out
      if (
        Number(res.headers.get('x-total-count')) > 0 &&
        (page + 1) * 100 >= Number(res.headers.get('x-total-count'))
      )
        return out
    }
    throw Error('Avgränsa behörigheten till färre än 2 000 incidenter.')
  }
}

export function parseMention(activity, policy) {
  if (
    activity.channelId !== 'msteams' ||
    !activity.id ||
    activity.channelData?.tenant?.id !== policy.tenant ||
    activity.channelData?.channel?.id !== policy.channel
  )
    return null
  const bot = activity.recipient?.id
  if (
    !bot ||
    bot === activity.from?.id ||
    !activity.from?.aadObjectId ||
    !policy.users.includes(activity.from.aadObjectId)
  )
    return null
  const mention = activity.entities?.find((e) => e.type === 'mention' && e.mentioned?.id === bot)
  if (!mention) return null
  const text = (activity.text || '')
    .replace(mention.text || '', '')
    .replace(/<at>[^<]*<\/at>/gi, '')
    .replace(/&nbsp;/g, ' ')
    .trim()
    .slice(0, 2000)
  return { id: activity.id, text }
}
export const asPlain = (text) => ({ type: 'message', textFormat: 'plain', text })
export async function connectTeams(env, handle) {
  if (!env.TEAMS_CLIENT_ID) return null
  const policy = {
    tenant: env.TEAMS_TENANT_ID,
    channel: env.TEAMS_CHANNEL_ID,
    users: (env.TEAMS_USERS || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
  }
  if (!env.TEAMS_CLIENT_SECRET || !policy.tenant || !policy.channel || !policy.users.length)
    throw Error('Teams kräver klienthemlighet, organisation, kanal och användarlista.')
  if (env.DANGEROUSLY_ALLOW_UNAUTHENTICATED_REQUESTS === 'true' || env.SKIP_AUTH === 'true')
    throw Error('Teams kräver autentisering.')
  const { App } = await import('@microsoft/teams.apps')
  const app = new App({
    tenantId: policy.tenant,
    clientId: env.TEAMS_CLIENT_ID,
    clientSecret: env.TEAMS_CLIENT_SECRET,
    dangerouslyAllowUnauthenticatedRequests: false,
    skipAuth: false,
  })
  app.on('message', async ({ activity, reply }) => {
    const event = parseMention(activity, policy)
    if (event) await handle(event, (text) => reply(asPlain(text)))
  })
  await app.start(Number(env.TEAMS_PORT || 3978))
  return (text) => app.send(policy.channel, asPlain(text))
}
