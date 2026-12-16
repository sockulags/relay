import { readFileSync } from 'node:fs'
import { openInBrowser } from '@microsoft/teams.cli/dist/utils/browser.js'
import { getMsalClient, loginScopes, getAccount } from '@microsoft/teams.cli/dist/auth/index.js'
import { createManifestZip } from '@microsoft/teams.cli/dist/apps/manifest.js'
import { unzipSync, strFromU8 } from 'fflate'
import { randomUUID } from 'node:crypto'
import { createApp } from '@microsoft/teams.cli/dist/commands/app/create-action.js'

// The CLI's login command uses device codes without an interactive terminal.
// Use its exported MSAL client and browser flow explicitly on every desktop.
// The CLI's token cache stays in this process and is reused by createApp.
process.on('disconnect', () => process.exit(0))
const send = (result) => process.send(result)

async function login() {
  const client = await getMsalClient()
  const result = await client.acquireTokenInteractive({
    scopes: loginScopes,
    responseMode: 'form_post',
    prompt: 'select_account',
    openBrowser: openInBrowser,
    successTemplate:
      '<!doctype html><html lang="sv"><meta charset="utf-8"><title>Relay</title><h1>Du är inloggad</h1><p>Stäng fliken och gå tillbaka till Relay för att godkänna registreringen.</p></html>',
    errorTemplate:
      '<!doctype html><html lang="sv"><meta charset="utf-8"><title>Relay</title><h1>Inloggningen avbröts</h1><p>Gå tillbaka till Relay och försök igen.</p></html>',
  })
  if (!result?.account) throw Error()
  return result.account
}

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
process.on('message', async (action) => {
  try {
    if (action === 'probe') {
      const zip = unzipSync(
        createManifestZip({ ...definition, botName: definition.name, botId: randomUUID() }),
      )
      const manifest = JSON.parse(strFromU8(zip['manifest.json']))
      send({
        ready:
          typeof (await getMsalClient()).acquireTokenInteractive === 'function' &&
          typeof openInBrowser === 'function' &&
          typeof createApp === 'function' &&
          manifest.bots[0].scopes.join(',') === 'team' &&
          manifest.name.short === 'Relay' &&
          !!zip['color.png']?.length &&
          !!zip['outline.png']?.length,
      })
      return
    }
    if (action === 'login' && !signedIn) {
      signedIn = await login()
      send({ user: signedIn.localAccountId, tenant: signedIn.tenantId, username: signedIn.username })
      return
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
})
