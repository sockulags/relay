import { connect } from 'node:net'
import { readFileSync } from 'node:fs'
import { createInterface } from 'node:readline'
import { login, getAccount } from '@microsoft/teams.cli/dist/auth/index.js'
import { createManifestZip } from '@microsoft/teams.cli/dist/apps/manifest.js'
import { unzipSync, strFromU8 } from 'fflate'
import { randomUUID } from 'node:crypto'
import { createApp } from '@microsoft/teams.cli/dist/commands/app/create-action.js'

// A short-lived Teams Developer CLI session. Use the vendor login and app
// creation actions together. No user access token leaves the CLI or goes to Relay.
const pipe = connect(Number(process.env.RELAY_PIPE_PORT), '127.0.0.1')
pipe.write(process.env.RELAY_PIPE_KEY + '\n')
delete process.env.RELAY_PIPE_KEY
delete process.env.RELAY_PIPE_PORT
pipe.on('close', () => process.exit(0))
const send = (result) => pipe.write(JSON.stringify(result) + '\n')
const base = 'https://github.com/sockulags/relay'
const definition = {
  name: 'Relay',
  botLocation: 'tm',
  socketMode: true,
  signInAudience: 'AzureADMyOrg',
  generateSecret: true,
  scopes: ['team'],
  description: {
    short: 'Fråga din lokala Relay-agent i Teams.',
    full: 'Omnämn Relay i en ansluten kanal. Din lokala agent svarar i samma tråd utifrån sina inställningar.',
  },
  developer: {
    name: 'sockulags',
    websiteUrl: base,
    privacyUrl: base + '/blob/main/PRIVACY.md',
    termsOfUseUrl: base + '/blob/main/TERMS.md',
  },
  colorIconBuffer: readFileSync(new URL('../../teams/color.png', import.meta.url)),
  outlineIconBuffer: readFileSync(new URL('../../teams/outline.png', import.meta.url)),
}
let signedIn
for await (const action of createInterface({ input: pipe })) {
  try {
    if (!process.stdin.isTTY) throw Error()
    if (action === 'probe') {
      const zip = unzipSync(
        createManifestZip({ ...definition, botName: definition.name, botId: randomUUID() }),
      )
      const manifest = JSON.parse(strFromU8(zip['manifest.json']))
      send({
        ready:
          typeof login === 'function' &&
          typeof createApp === 'function' &&
          manifest.bots[0].scopes.join(',') === 'team' &&
          manifest.name.short === 'Relay' &&
          !!zip['color.png']?.length &&
          !!zip['outline.png']?.length,
      })
      continue
    }
    if (action === 'login' && !signedIn) {
      signedIn = await login()
      send({ user: signedIn.localAccountId, tenant: signedIn.tenantId, username: signedIn.username })
      continue
    }
    if (action !== 'create' || !signedIn) throw Error()
    const current = await getAccount()
    if (
      !current ||
      current.localAccountId !== signedIn.localAccountId ||
      current.tenantId !== signedIn.tenantId
    )
      throw Error()
    signedIn = null
    const out = await createApp(definition)
    send({
      client: out.botId,
      tenant: out.credentials.TENANT_ID,
      secret: out.credentials.CLIENT_SECRET,
      app: out.teamsAppId,
      socket: out.socketMode,
    })
  } catch (error) {
    send({ error: error?.code === 'AUTH_TOKEN_FAILED' ? 'permission' : 'failed' })
  }
}
