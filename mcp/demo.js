// Can also be used from another MCP client with 'node mcp/demo.js'.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { z } from 'zod'
import { demoMcp } from '../shared/agents.js'
const server = new McpServer({ name: 'relay-demo', version: '1.0.0' })
server.registerTool(
  'jour',
  {
    description: demoMcp.description,
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    inputSchema: { system: z.string().min(1).max(100).describe('Tjänstens namn, t.ex. Inloggning') },
  },
  async ({ system }) => ({
    content: [
      {
        type: 'text',
        text: /inlogg|login/i.test(system)
          ? 'Inloggning · Driftteamet · journummer 7312 (testdata)'
          : 'Övriga tjänster · Servicecenter · journummer 7000 (testdata)',
      },
    ],
  }),
)
await server.connect(new StdioServerTransport())
