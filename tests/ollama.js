// Explicit opt-in local inference check. No subscription CLI, external MCP server or work data.
import { strict as assert } from 'node:assert'
import { catalog } from '../server/mcp.js'
import { makeProviders } from '../server/providers.js'
import { intelligence } from '../server/agent.js'
import { starter, examples } from '../shared/engine.js'
import { defaultInstructions, sampleTool } from '../shared/agents.js'

const tools = await catalog({}, true)
const { adapters } = await makeProviders({})
const ai = intelligence({ catalog: tools, adapters })
for (const [toolset, text, tool, expected] of [
  [
    { mcp: ['demo__jour'] },
    'Använd demo__jour med system Inloggning. Vilket är journumret?',
    'demo__jour',
    '7312',
  ],
  [{ tools: [sampleTool] }, 'Slå upp Driftteamet med kontakt. Vilket nummer?', 'kontakt', '7100'],
]) {
  const result = await ai.preview(
    { ...starter, provider: 'ollama', instructions: defaultInstructions, ...toolset },
    { event: { type: 'teams', text }, pool: examples },
  )
  console.log(result.message, result.trace)
  assert.equal(result.state, 'ok')
  assert.ok(result.calls.includes(tool))
  assert.ok(result.message.includes(expected))
}
