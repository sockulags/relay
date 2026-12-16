import test from 'node:test'
import assert from 'node:assert/strict'
import { writeFileSync, mkdtempSync, rmSync } from 'node:fs'
import { resolve } from 'node:path'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import { agentAI, defaultInstructions, sampleTool } from '../shared/agents.js'
import { validate, starter, examples, decide } from '../shared/engine.js'
import { makeProviders, invocation } from '../server/providers.js'
import { intelligence } from '../server/agent.js'
import { catalog } from '../server/mcp.js'
import { store } from '../server/store.js'
import { runner } from '../server/runner.js'

const a = { ...starter, provider: 'codex', instructions: defaultInstructions, tools: [sampleTool] }
const message = { type: 'teams', text: 'Vilket nummer har Driftteamet?' }
const request = { event: message, pool: examples }
function mock(complete, options = {}) {
  return intelligence({
    catalog: {
      resolve() {
        throw Error()
      },
    },
    adapters: new Map([['codex', { complete }]]),
    ...options,
  })
}

test('portable agent definitions are backward-compatible and cannot define executable commands', () => {
  assert.equal(agentAI({}).provider, 'rules')
  assert.throws(() => validate({ ...a, instructions: ' ' }))
  assert.throws(() => validate({ ...a, model: '-m abc' }))
  assert.throws(() => validate({ ...a, provider: 'shell' }))
  assert.throws(() => validate({ ...a, mcp: ['../../bin'] }))
  assert.throws(() => validate({ ...a, tools: [sampleTool, sampleTool] }))
  const agent = validate({
    ...a,
    command: 'other',
    token: 'hidden',
    tools: [{ ...sampleTool, fn: 'other' }],
  })
  assert.equal(agent.command, undefined)
  assert.equal(agent.token, undefined)
  assert.equal(agent.tools[0].fn, undefined)
})
test('real stdio MCP handshake, discovery, validation and call; no client permissions are implicit', async () => {
  const cat = await catalog({}, true)
  assert.equal(cat.status[0].online, true)
  assert.throws(() => cat.resolve('demo__other', true))
  const tool = cat.resolve('demo__jour', true)
  await assert.rejects(tool.call({ wrong: true }))
  assert.match(await tool.call({ system: 'Inloggning' }), /7312/)
  const ai = mock(
    async ({ prompt }) =>
      prompt.includes('7312')
        ? '{"answer":"7312"}'
        : '{"tool":"demo__jour","arguments":{"system":"Inloggning"}}',
    { catalog: cat },
  )
  const run = await ai.preview({ ...a, mcp: ['demo__jour'] }, request)
  assert.equal(run.message, '7312')
  assert.deepEqual(run.calls, ['demo__jour'])
  assert.equal((await ai.preview(a, request)).state, 'error')
})
test('Streamable HTTP discovers only approved read tools and keeps bearer tokens out of workspace status', async (t) => {
  const dir = mkdtempSync('tests/.lab-')
  const host = createServer(async (req, res) => {
    if (req.method !== 'POST' || req.headers.authorization !== 'Bearer only-for-test') {
      res.writeHead(405).end()
      return
    }
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    })
    const api = new McpServer({ name: 'test', version: '1' })
    for (const name of ['lookup', 'other', 'change'])
      api.registerTool(
        name,
        { inputSchema: {}, annotations: { readOnlyHint: name !== 'change', destructiveHint: false } },
        async () => ({ content: [{ type: 'text', text: 'result' }] }),
      )
    await api.connect(transport)
    await transport.handleRequest(req, res)
  })
  host.listen(0, '127.0.0.1')
  await once(host, 'listening')
  t.after(() => {
    host.close()
    rmSync(dir, { recursive: true })
  })
  const file = dir + '/config.json'
  writeFileSync(
    file,
    JSON.stringify({
      servers: [
        {
          id: 'http',
          url: 'http://127.0.0.1:' + host.address().port + '/mcp',
          allow: ['change', 'lookup'],
          tokenEnv: 'SERVICE',
        },
      ],
    }),
  )
  const cat = await catalog({ RELAY_MCP_CONFIG: file, SERVICE: 'only-for-test' })
  assert.doesNotMatch(JSON.stringify(cat.status), /only-for-test/)
  assert.deepEqual(
    cat.status[1].tools.map((x) => x.name),
    ['http__lookup'],
  )
  assert.throws(() => cat.resolve('http__lookup', true))
  assert.equal(await cat.resolve('http__lookup', false).call({}), 'result')
})
test('model sees filtered event and only the requested lookup result, not the table', async () => {
  const history = []
  const ai = mock(async ({ prompt }) => {
    history.push(prompt)
    return history.length === 1
      ? '{"tool":"kontakt","arguments":{"key":"Driftteamet"}}'
      : '{"answer":"Jourtelefon 7100"}'
  })
  const result = await ai.preview(a, request)
  assert.equal(result.message, 'Jourtelefon 7100')
  assert.equal(history.length, 2)
  assert.match(history[0], /Svara kort/)
  assert.doesNotMatch(history[0], /7100|6200|INC001043/)
  assert.match(history[1], /7100/)
  assert.doesNotMatch(history[1], /6200/)
})
test('filters, pause, revoked tools, repeated calls, malformed output and opt-in protect delivery', async () => {
  let count = 0
  const ai = mock(async () => {
    count++
    return '{"tool":"kontakt","arguments":{"key":"Support"}}'
  })
  assert.equal((await ai.preview({ ...a, active: false }, request)).state, 'ignored')
  assert.equal((await ai.preview({ ...a, keyword: 'natt' }, request)).state, 'ignored')
  assert.equal((await ai.enrich(a, decide(a, message, examples))).state, 'error')
  assert.equal(count, 0)
  const r = await ai.preview(a, request)
  assert.equal(count, 2)
  assert.equal(r.action, 'none')
  assert.match(r.message, /Identiskt/)
  assert.equal((await mock(async () => 'not JSON').preview(a, request)).state, 'error')
  assert.equal(
    (await mock(async () => '{"tool":"shell","arguments":{}}').preview(a, request)).state,
    'error',
  )
})
test('AI is used for authorized service events, silenced by pause during generation', async (t) => {
  const db = store(':memory:')
  t.after(() => db.close())
  db.put([{ ...a, notify: true, every: 1 }], 1)
  let now = 0
  const deliveries = []
  const ai = mock(async () => '{"answer":"AI-svar"}', { background: [a.id] })
  const bot = runner({
    db,
    ai,
    allowed: [a.id],
    defaultAgent: a.id,
    now: () => now,
    read: async () => (now ? examples : []),
    notify: async (txt) => deliveries.push(txt),
  })
  await bot.tick()
  now = 60000
  await bot.tick()
  await bot.mention({ id: 'msg-1', text: 'status' }, async (text) => deliveries.push(text))
  assert.equal(deliveries.length, 2)
  for (const d of deliveries) assert.match(d, /AI-svar/)
  const slow = mock(
    async () => {
      db.put([{ ...a, active: false }], db.get().revision)
      return '{"answer":"sent"}'
    },
    { background: [a.id] },
  )
  await runner({
    db,
    ai: slow,
    allowed: [a.id],
    defaultAgent: a.id,
    read: async () => examples,
  }).mention({ id: 'msg-2', text: 'status' }, async (text) => deliveries.push(text))
  assert.equal(deliveries.length, 2)
})
test(
  'Codex, Claude and Antigravity adapters send stdin and normalize results without subscription credentials in Relay',
  { skip: process.platform === 'win32' },
  async (t) => {
    const dir = resolve(mkdtempSync('tests/.lab-'))
    t.after(() => rmSync(dir, { recursive: true, force: true }))
    const binary = dir + '/provider.cjs'
    writeFileSync(
      binary,
      '#!' +
        process.execPath +
        '\n' +
        `
 const fs=require('node:fs')
 const input=fs.readFileSync(0,'utf8')
 const args=process.argv.slice(2)
 if(!input.includes('private input') || JSON.stringify(args).includes('private input')||process.env.TEAMS_CLIENT_SECRET||process.env.ANTHROPIC_API_KEY||process.env.OPENAI_API_KEY) process.exit(3)
 const result=JSON.stringify({answer:'ok'})
 if(args.includes('exec'))fs.writeFileSync(args[args.indexOf('--output-last-message')+1],result)
 else if(args.includes('--strict-mcp-config'))console.log(JSON.stringify({type:'result',is_error:false,result}))
 else if(JSON.parse(input).event==='user')console.log(JSON.stringify({event:'result',result:{status:'SUCCESS',response:result}}))
 `,
      { mode: 0o700 },
    )
    const { adapters } = await makeProviders({
      TEAMS_CLIENT_SECRET: 'fixture',
      RELAY_CODEX_BIN: binary,
      RELAY_CLAUDE_BIN: binary,
      RELAY_ANTIGRAVITY_BIN: binary,
    })
    for (const id of ['codex', 'claude', 'antigravity']) {
      const out = await adapters
        .get(id)
        .complete({ prompt: 'private input', signal: AbortSignal.timeout(6000) })
      assert.equal(JSON.parse(out).answer, 'ok')
      assert.ok(!invocation(id, '', 'x', dir).args.some((a) => a.includes('dangerously')))
    }
  },
)
