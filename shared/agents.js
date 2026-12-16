// Configuration is portable. No path, command, credential or endpoint belongs in an agent.
export const providers = [
  { id: 'rules', name: 'Regler och svarsmallar' },
  { id: 'codex', name: 'OpenAI · Codex', command: 'codex', login: 'codex login' },
  { id: 'claude', name: 'Anthropic · Claude Code', command: 'claude', login: 'claude auth login' },
  { id: 'antigravity', name: 'Google · Antigravity', command: 'agy', login: 'agy login' },
  { id: 'ollama', name: 'Ollama · lokal modell', login: 'ollama pull qwen3:1.7b' },
]
export const providerName = (id) => providers.find((p) => p.id === id)?.name || 'Regler'
export const defaultInstructions =
  'Svara kort på svenska. Utgå från tillgängliga uppgifter och verktyg. Säg vad som saknas om du inte vet. Föreslå ett nästa steg vid en incident.'
export const sampleTool = {
  name: 'kontakt',
  description: 'Hämta kontaktväg för en grupp, exempelvis Driftteamet.',
  rows: 'Driftteamet = Jourtelefon 7100\nSupport = Anknytning 6200',
}
export const demoMcp = {
  name: 'demo__jour',
  description: 'Hämta aktuell jour för en tjänst. Testserver med fiktiva uppgifter.',
  server: 'demo',
}
export function lookupRows(tool) {
  const rows = new Map()
  for (const line of tool.rows.split('\n').filter((l) => l.trim())) {
    const i = line.indexOf('='),
      k = line.slice(0, i).trim().toLowerCase(),
      v = line.slice(i + 1).trim()
    if (i < 1 || !k || !v || rows.has(k))
      throw Error('Skriv en unik nyckel och ett värde per rad, exempelvis Drift = 7100.')
    rows.set(k, v)
  }
  if (!rows.size || rows.size > 80) throw Error('Ange mellan 1 och 80 rader.')
  return rows
}
export function lookup(tool, key) {
  return lookupRows(tool).get(key.trim().toLowerCase()) ?? 'Ingen träff.'
}
export function agentAI(a) {
  const { provider = 'rules', instructions = '', model = '', tools = [], mcp = [] } = a
  if (!providers.some((p) => p.id === provider)) throw Error('Välj en leverantör.')
  if (
    typeof instructions !== 'string' ||
    instructions.length > 4000 ||
    (provider !== 'rules' && !instructions.trim())
  )
    throw Error('Skriv en instruktion på högst 4 000 tecken.')
  if (typeof model !== 'string' || !/^([a-zA-Z0-9][a-zA-Z0-9_.:/-]{0,90})?$/.test(model))
    throw Error('Ogiltigt modellnamn.')
  if (
    !Array.isArray(mcp) ||
    mcp.length > 8 ||
    new Set(mcp).size !== mcp.length ||
    !mcp.every((n) => typeof n === 'string' && /^[a-z][a-z0-9_]{0,16}__[\w.-]{1,44}$/.test(n))
  )
    throw Error('Välj högst åtta godkända MCP-verktyg.')
  if (
    !Array.isArray(tools) ||
    tools.length > 5 ||
    new Set(tools.map((t) => t.name)).size !== tools.length
  )
    throw Error('Ange högst fem verktyg med unika namn.')
  const custom = tools.map(({ name, description, rows }) => {
    if (typeof name !== 'string' || !/^[a-z][a-z0-9_]{0,39}$/.test(name) || name.includes('__'))
      throw Error('Ge varje verktyg ett kort namn med a–z, siffror eller enkla understreck.')
    if (
      typeof description !== 'string' ||
      !description.trim() ||
      description.length > 260 ||
      typeof rows !== 'string' ||
      rows.length > 3200
    )
      throw Error('Ange en beskrivning och högst 3 200 tecken med uppgifter.')
    lookupRows({ rows })
    return { name, description: description.trim(), rows: rows.trim() }
  })
  return { provider, instructions: instructions.trim(), model, tools: custom, mcp }
}
