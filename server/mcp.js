import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { fileURLToPath } from 'node:url'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import Ajv from 'ajv'
const sample = {
  id: 'demo',
  command: process.execPath,
  args: [fileURLToPath(new URL('../mcp/demo.js', import.meta.url))],
  allow: ['jour'],
  test: true,
}
const ajv = new Ajv({ strict: false, ownProperties: true, addUsedSchema: false })
const digest = (tool) =>
  createHash('sha256')
    .update(JSON.stringify([tool.description, tool.inputSchema]))
    .digest('hex')

function config(env, lab) {
  const extra =
    lab || !env.RELAY_MCP_CONFIG ? [] : JSON.parse(readFileSync(env.RELAY_MCP_CONFIG, 'utf8')).servers
  if (!Array.isArray(extra) || extra.length > 10) throw Error('Ogiltig MCP-konfiguration.')
  const all = [sample, ...extra]
  if (new Set(all.map((s) => s.id)).size !== all.length)
    throw Error('Varje MCP-server behöver ett unikt id.')
  for (const s of all) {
    if (
      !/^[a-z][a-z0-9_]{0,16}$/.test(s.id) ||
      typeof s.id !== 'string' ||
      s.id.includes('__') ||
      !Array.isArray(s.allow) ||
      s.allow.length > 50 ||
      !s.allow.every((n) => /^[\w.-]{1,44}$/.test(n))
    )
      throw Error('Kontrollera servernamn och tillåtna MCP-verktyg.')
    if (Boolean(s.url) === Boolean(s.command)) throw Error('Välj antingen stdio eller HTTP.')
  }
  return all
}
function transport(s, env) {
  if (!s.url)
    return new StdioClientTransport({
      command: s.command,
      args: s.args || [],
      stderr: 'ignore',
      env: {
        ...Object.fromEntries((s.passEnv || []).filter((k) => env[k]).map((k) => [k, env[k]])),
        ...(s === sample && process.versions.electron ? { ELECTRON_RUN_AS_NODE: '1' } : {}),
      },
    })
  const url = new URL(s.url)
  if (
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    !(
      url.protocol === 'https:' ||
      (url.protocol === 'http:' && ['127.0.0.1', '[::1]', 'localhost'].includes(url.hostname))
    )
  )
    throw Error('Ogiltig MCP-adress')
  if (s.tokenEnv && !env[s.tokenEnv]) throw Error('Inloggning saknas')
  const headers = s.tokenEnv ? { authorization: 'Bearer ' + env[s.tokenEnv] } : {}
  return new StreamableHTTPClientTransport(url, {
    requestInit: { headers, redirect: 'error' },
    fetch: (dest, init) => {
      if (new URL(dest).origin !== url.origin) throw Error('Oväntad MCP-adress')
      return fetch(dest, { ...init, redirect: 'error' })
    },
  })
}
async function inspect(s, env, fn, outer) {
  const client = new Client({ name: 'relay', version: '0.2.0' })
  const signal = AbortSignal.any([AbortSignal.timeout(10000), ...(outer ? [outer] : [])])
  const opt = { signal, timeout: 8500 }
  const t = transport(s, env)
  try {
    await client.connect(t, opt)
    const tools = []
    let cursor
    for (let page = 0; page < 6; page++) {
      const res = await client.listTools({ cursor }, opt)
      tools.push(
        ...res.tools.filter(
          (v) =>
            s.allow.includes(v.name) &&
            v.annotations?.readOnlyHint === true &&
            v.annotations?.destructiveHint !== true,
        ),
      )
      cursor = res.nextCursor
      if (!cursor) break
    }
    return await fn(tools, client, opt)
  } finally {
    if (s.url && t.sessionId)
      await Promise.race([
        t.terminateSession().catch(() => {}),
        new Promise((resolve) => {
          const t = setTimeout(resolve, 1000)
          t.unref()
        }),
      ])
    await client.close().catch(() => {})
  }
}
export async function catalog(env, lab = false) {
  const servers = config(env, lab)
  const approved = new Map()
  const status = await Promise.all(
    servers.map(async (s) => {
      try {
        return await inspect(s, env, (tools) => {
          const accepted = []
          for (const tool of tools) {
            const name = s.id + '__' + tool.name
            if (approved.has(name) || JSON.stringify(tool.inputSchema).length > 4096) continue
            const validate = ajv.compile(tool.inputSchema)
            const fingerprint = digest(tool)
            const description = (tool.description || tool.name).slice(0, 300)
            const entry = { name, description, server: s.id, test: s.test === true }
            approved.set(name, {
              ...entry,
              schema: tool.inputSchema,
              async call(args, signal) {
                if (!validate(args)) throw Error('Ogiltiga MCP-argument')
                return inspect(
                  s,
                  env,
                  async (latest, client, opt) => {
                    const current = latest.find((t) => t.name === tool.name)
                    if (!current || digest(current) !== fingerprint) throw Error('Ändrat MCP-verktyg')
                    const res = await client.callTool(
                      { name: tool.name, arguments: args },
                      undefined,
                      opt,
                    )
                    if (res.isError) throw Error('MCP-fel')
                    const value =
                      res.content
                        .filter((c) => c.type === 'text')
                        .map((c) => c.text)
                        .join('\n') || JSON.stringify(res.structuredContent)
                    if (!value) throw Error('Inget textresultat')
                    return value.slice(0, 1800)
                  },
                  signal,
                )
              },
            })
            accepted.push(entry)
          }
          return { id: s.id, online: true, tools: accepted }
        })
      } catch {
        return { id: s.id, online: false, tools: [] }
      }
    }),
  )
  return {
    status,
    resolve(name, test) {
      const tool = approved.get(name)
      if (!tool || (test && !tool.test)) throw Error('MCP-verktyget är inte godkänt för körningen.')
      return tool
    },
  }
}
