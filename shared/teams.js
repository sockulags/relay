export const guid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i

// Accept the channel's deep link, never a team group ID or a thread message ID.
export function channelId(value) {
  let id = String(value || '').trim()
  try {
    if (/^https:/i.test(id)) {
      const link = new URL(id)
      if (
        !['teams.microsoft.com', 'teams.cloud.microsoft', 'teams.microsoft.us'].includes(
          link.hostname,
        )
      )
        return ''
      id = link.pathname.match(/\/l\/channel\/([^/]+)/i)?.[1] || ''
    }
    id = decodeURIComponent(id)
    return /^19:[\w.+-]{1,200}@thread\.(?:tacv2|skype)$/.test(id) ? id : ''
  } catch {
    return ''
  }
}

export function audience(channel, users) {
  const list = [
    ...new Set(
      String(users || '')
        .trim()
        .toLowerCase()
        .split(/[\s,;]+/),
    ),
  ]
  if (!channelId(channel))
    throw Error('Klistra in en kanallänk eller ett kanal-ID som börjar med 19:.')
  if (list.length > 50 || list.some((id) => !guid.test(id)))
    throw Error('Ange 1–50 objekt-ID:n från Entra. Skilj dem med kommatecken.')
  return { channel: channelId(channel), users: list }
}

export function agentIssue(agent, snow, ai, count) {
  if (!agent?.teams) return 'Välj en agent med Omnämnande i Teams.'
  if (!agent.active) return 'Agenten är pausad. Aktivera den i arbetsytan.'
  if (!agent.reply) return 'Slå på Svara i samma Teams-tråd i agentens inställningar.'
  if (agent.snow && !snow) return 'Agenten kräver ServiceNow. Välj Support eller stäng av ServiceNow.'
  if (agent.provider !== 'rules') {
    if (!ai) return 'Tillåt AI för den här agenten för att få svar.'
    if (agent.provider !== 'ollama' && count !== 1)
      return 'Använd ett personligt abonnemang enbart för dig själv. Välj en lokal modell eller regler för flera användare.'
    if (agent.provider === 'antigravity' && (agent.tools.length || agent.mcp.length))
      return 'Välj en annan svarsmotor för verktyg som styrs av Relay.'
  }
  return ''
}
