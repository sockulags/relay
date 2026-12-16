import { agentAI } from './agents.js'
// The same deterministic rules power simulations, schedules and the Teams handler.
// The engine never talks to a network, executes user input or interpolates secrets.
export const examples = [
  { id: 'INC001042', priority: 1, title: 'Inloggning ligger nere', group: 'Driftteamet' },
  { id: 'INC001043', priority: 2, title: 'Försenad leverans av rapporter', group: 'Plattform' },
  { id: 'INC001044', priority: 3, title: 'Skrivare saknas efter omstart', group: 'Support' },
]
export const starter = {
  ...agentAI({}),
  id: 'incidentvakt',
  name: 'Incidentvakt',
  icon: 'radio',
  active: true,
  description: 'Bevaka kritiska incidenter och svara på frågor i Teams.',
  teams: true,
  snow: true,
  every: 5,
  priority: 1,
  keyword: '',
  group: '',
  template: '',
  reply: true,
  notify: false,
}
export const seeds = [
  starter,
  {
    ...starter,
    id: 'releasekoll',
    name: 'Releasekoll',
    icon: 'rocket',
    description: 'Visa öppna incidenter för Plattform inför en release.',
    priority: 2,
    group: 'Plattform',
    every: 15,
    template: 'Plattform har {antal} öppna incidenter inför nästa release.',
  },
  {
    ...starter,
    id: 'support',
    name: 'Support',
    icon: 'support',
    snow: false,
    description: 'Hjälp kollegor som har frågor om support.',
    template:
      'Hej! Beskriv problemet, när det började och vilket system du använder. Undvik att skriva lösenord här.',
  },
]
export function validate(a) {
  const check = (v, m) => {
    if (!v) throw Error(m)
  }
  check(a && /^[a-z0-9-]{1,60}$/.test(a.id) && typeof a.id === 'string', 'Ogiltigt id.')
  const clean = { id: a.id, ...agentAI(a) }
  for (const [key, len] of Object.entries({
    name: 32,
    description: 180,
    keyword: 80,
    group: 90,
    template: 800,
  })) {
    check(typeof a[key] === 'string' && a[key].length <= len, 'Kontrollera fältet ' + key + '.')
    clean[key] = a[key].trim()
  }
  check(
    /^[\p{L}\p{N}][\p{L}\p{N} ._-]*$/u.test(clean.name),
    'Ange ett agentnamn med bokstäver eller siffror.',
  )
  check(['radio', 'rocket', 'support'].includes(a.icon), 'Välj en ikon.')
  clean.icon = a.icon
  for (const key of ['teams', 'snow', 'active', 'notify', 'reply']) {
    check(typeof a[key] === 'boolean', 'Ogiltig inställning.')
    clean[key] = a[key]
  }
  check(clean.teams || clean.snow, 'Välj minst en händelsekälla.')
  check(
    clean.provider !== 'rules' || clean.snow || clean.template,
    'Skriv en svarsmall för en agent utan ServiceNow.',
  )
  check(
    [1, 5, 10, 15, 30, 60].includes(a.every) && [1, 2, 3, 4, 5].includes(a.priority),
    'Fel intervall eller prioritet.',
  )
  check(
    !/\{[^{}]*\}/.test(
      clean.template.replace(/\{(agent|antal|fråga|källa|id|rubrik|grupp|prioritet)\}/g, ''),
    ),
    'Okänt fält i svarsmallen.',
  )
  return { ...clean, every: a.every, priority: a.priority }
}
export function normalizeAll(list) {
  if (!Array.isArray(list) || !list.length || list.length > 50) throw Error('Ange 1–50 agenter.')
  const result = list.map(validate)
  for (const key of ['id', 'name'])
    if (new Set(result.map((a) => a[key].toLowerCase())).size !== result.length)
      throw Error('Två agenter kan inte ha samma namn eller id.')
  return result
}
export const matches = (a, i) =>
  i.priority <= a.priority && (!a.group || i.group.toLowerCase() === a.group.toLowerCase())
export function incident(raw) {
  if (
    !raw ||
    !/^INC\d{3,15}$/.test(raw.id) ||
    ![1, 2, 3, 4, 5].includes(raw.priority) ||
    !raw.title?.trim()
  )
    throw Error('Fyll i ett INC-nummer, en prioritet och en rubrik.')
  return {
    id: String(raw.id),
    priority: raw.priority,
    title: raw.title.trim().slice(0, 200),
    group: String(raw.group || 'Ej tilldelad')
      .trim()
      .slice(0, 100),
  }
}
export const defaultQuestion = 'Har vi några kritiska incidenter?'
export function decide(agent, event, pool = []) {
  const isMsg = event.type === 'teams'
  const trace = [isMsg ? 'Teams · omnämnande mottaget' : 'ServiceNow · incident läst']
  const text = isMsg ? event.text.trim().slice(0, 2000) : event.item.title
  const base = {
    name: agent.name,
    agent: agent.id,
    type: event.type,
    input: isMsg ? text : event.item.id + ' · ' + text,
    trace,
  }
  function skip(reason) {
    trace.push(reason)
    return { ...base, state: 'ignored', message: reason, items: [], action: 'none' }
  }
  if (!agent.active) return skip('Agenten är pausad.')
  if (isMsg ? !agent.teams : !agent.snow) return skip('Händelsekällan är avstängd.')
  if (isMsg && agent.keyword && !text.toLowerCase().includes(agent.keyword.toLowerCase()))
    return skip('Meddelandet saknar nyckelordet ”' + agent.keyword + '”.')
  if (!isMsg && !matches(agent, event.item))
    return skip('Prioritet eller grupp matchar inte filtret.')
  let items = []
  if (agent.snow) {
    items = (isMsg ? pool : [event.item]).filter((i) => matches(agent, i))
    if (isMsg) {
      const id = text.match(/\bINC\d+\b/i)?.[0]
      const level = text.match(/\bP([1-5])\b/i)?.[1] || (/kritisk/i.test(text) ? '1' : null)
      if (id) items = items.filter((i) => i.id === id.toUpperCase())
      if (level) items = items.filter((i) => i.priority === Number(level))
    }
    items.sort((a, b) => a.priority - b.priority)
    trace.push(
      'ServiceNow · ' +
        items.length +
        (items.length === 1 ? ' träff' : ' träffar') +
        ' efter filtrering',
    )
  }
  const first = items[0]
  const fields = {
    agent: agent.name,
    fråga: isMsg ? text : '',
    antal: String(items.length),
    källa: isMsg ? 'Teams' : 'ServiceNow',
    id: first?.id || '–',
    rubrik: first?.title || '–',
    grupp: first?.group || '–',
    prioritet: first ? 'P' + first.priority : '–',
  }
  let message = agent.template.replace(/\{([^{}]+)\}/g, (_, key) => fields[key] ?? '')
  if (!message.trim())
    message = !first
      ? 'Inga aktiva incidenter matchar filtret.'
      : !isMsg
        ? 'Incident som kräver uppmärksamhet.'
        : items.length === 1
          ? 'Ja, en aktiv P' + first.priority + '-incident.'
          : items.length + ' aktiva incidenter matchar filtret.'
  if (items.length > 5) message += ' Visar de första fem.'
  const action = isMsg ? (agent.reply ? 'reply' : 'log') : agent.notify ? 'alert' : 'log'
  trace.push(
    agent.template ? 'Svarsmall använd' : 'Standardsvar skapat',
    {
      reply: 'Svar i samma Teams-tråd',
      alert: 'Avisering till Teams-kanalen',
      log: 'Spara i körningsloggen',
    }[action],
  )
  return { ...base, state: 'ok', message, action, count: items.length, items: items.slice(0, 5) }
}
export function renderText(result) {
  return [
    result.message,
    ...result.items.map((i) => 'P' + i.priority + ' · ' + i.id + ' · ' + i.title + ' · ' + i.group),
  ]
    .join('\n')
    .slice(0, 3500)
}
export function simulate(agent, event, pool) {
  const test =
    event.type === 'snow'
      ? { type: 'snow', item: incident(event.item) }
      : { type: 'teams', text: event.text }
  return { ...decide(agent, test, pool), id: crypto.randomUUID(), time: Date.now(), mode: 'test' }
}
