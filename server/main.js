import { catalog } from './mcp.js'
import { intelligence } from './agent.js'
import { makeProviders } from './providers.js'
import { lab } from './lab.js'
import http from 'node:http'
import { mkdirSync, readFileSync } from 'node:fs'
import { extname } from 'node:path'
import { store } from './store.js'
import { runner } from './runner.js'
import { serviceNow, connectTeams } from './connectors.js'

process.umask(0o077)
const env = process.env
const port = Number(env.RELAY_PORT || 3410)
const dir = env.RELAY_DATA || 'data'
mkdirSync(dir, { recursive: true })
const db = store(dir + '/relay.sqlite')
const practice = env.RELAY_LAB === '1'
const allowed = practice
  ? db.get().agents.map((a) => a.id)
  : (env.RELAY_LIVE_IDS || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
const read = practice ? lab(dir) : allowed.length ? serviceNow(env) : null
const background = (env.RELAY_AI_IDS || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean)
const [registry, models] = await Promise.all([catalog(env, practice), makeProviders(env)])
const ai = intelligence({ catalog: registry, adapters: models.adapters, background })
async function body(req) {
  const chunks = []
  let size = 0
  for await (const buf of req) {
    size += buf.length
    if (size > 2000000) throw Error('Begäran är för stor.')
    chunks.push(buf)
  }
  return JSON.parse(Buffer.concat(chunks).toString())
}
let notify
const daemon = runner({
  db,
  ai,
  practice,
  allowed,
  read,
  defaultAgent: env.RELAY_DEFAULT_ID || 'incidentvakt',
  notify: async (text) => {
    if (practice) return
    if (!notify || env.RELAY_ALLOW_ALERTS !== 'yes') throw Error('Aviseringar avstängda')
    await notify(text)
  },
})
if (allowed.length && !practice) notify = await connectTeams(env, daemon.mention)
const admin = http.createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  )
  function json(data, code = 200) {
    res.writeHead(code, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify(data))
  }
  if (
    !['127.0.0.1:' + port, 'localhost:' + port].includes(req.headers.host) ||
    (req.headers.origin && req.headers.origin !== 'http://' + req.headers.host)
  )
    return json({}, 403)
  const path = req.url.split('?')[0]
  if (path === '/api/test' && req.headers['x-relay'] === 'studio' && req.method === 'POST') {
    const controller = new AbortController()
    res.on('close', () => controller.abort())
    try {
      const input = await body(req)
      const { agents, revision } = db.get()
      const a = agents.find((a) => a.id === input.id)
      if (!a || revision !== input.revision)
        return json({ error: 'Ladda om agenten. Konfigurationen har ändrats.' }, 409)
      return json(await ai.preview(a, input, controller.signal))
    } catch {
      return json({ error: 'Kontrollera testdata och serverns inställningar.' }, 400)
    }
  }
  if (path === '/api/workspace' && req.headers['x-relay'] === 'studio') {
    if (req.method === 'GET')
      return json({
        ...db.get(),
        runs: db.recent(),
        connections: {
          allowed: practice ? [] : allowed,
          practice,
          providers: models.status,
          mcp: registry.status,
          background,
          teams: !!notify,
          snow: !!read && !practice,
          alerts: !!notify && env.RELAY_ALLOW_ALERTS === 'yes',
          ...daemon.status,
        },
      })
    if (req.method === 'PUT') {
      try {
        const doc = await body(req)
        return json(db.put(doc.agents, doc.revision))
      } catch (err) {
        return json({ error: err instanceof SyntaxError ? 'Ogiltig JSON' : err.message }, 400)
      }
    }
  }
  const file = path === '/' ? '/index.html' : path
  if (
    req.method === 'GET' &&
    /^\/(?:assets\/)?[a-zA-Z0-9._-]+\.(?:html|css|js|woff2|svg)$/.test(file)
  ) {
    try {
      const content = readFileSync('dist' + file)
      res.writeHead(200, {
        'Content-Type': {
          '.html': 'text/html; charset=utf-8',
          '.css': 'text/css',
          '.js': 'text/javascript',
          '.woff2': 'font/woff2',
          '.svg': 'image/svg+xml',
        }[extname(file)],
      })
      return res.end(content)
    } catch {}
  }
  json({}, 404)
})
admin.listen(port, '127.0.0.1', () => console.log('Relay · http://127.0.0.1:' + port))
const tick = () => daemon.tick().catch(() => console.error('Kontroll misslyckades.'))
const loop = setInterval(tick, practice ? 2000 : 10000)
void tick()
for (const sig of ['SIGINT', 'SIGTERM'])
  process.on(sig, () => {
    clearInterval(loop)
    admin.close()
    db.close()
    process.exit(0)
  })
