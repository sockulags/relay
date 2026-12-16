import { zipSync, strToU8 } from 'fflate'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'

const required = (key) => {
  const s = process.env[key]?.trim()
  if (!s) throw Error('Ange ' + key)
  return s
}
const https = (key) => {
  const url = new URL(required(key))
  if (url.protocol !== 'https:') throw Error('Ange HTTPS i ' + key)
  return url.href
}
const id = required('TEAMS_CLIENT_ID')
if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id)) throw Error('Ogiltigt klient-id')
const manifest = {
  $schema:
    'https://developer.microsoft.com/en-us/json-schemas/teams/v1.19/MicrosoftTeams.schema.json',
  manifestVersion: '1.19',
  version: '1.0.0',
  id,
  developer: {
    name: required('RELAY_DEVELOPER'),
    websiteUrl: https('RELAY_WEB'),
    privacyUrl: https('RELAY_PRIVACY'),
    termsOfUseUrl: https('RELAY_TERMS'),
  },
  icons: { color: 'color.png', outline: 'outline.png' },
  accentColor: '#3932FF',
  name: { short: 'Relay', full: 'Relay – agentverkstad' },
  description: {
    short: 'Fråga Relay om incidenter i en godkänd Teams-kanal.',
    full: 'Omnämn Relay i en godkänd kanal för att fråga en agent om aktuella incidenter. Agenten använder förinställda regler och svarar i samma tråd. Administratören kan även aktivera kanalaviseringar.',
  },
  bots: [{ botId: id, scopes: ['team'], isNotificationOnly: false, supportsFiles: false }],
  permissions: [],
  validDomains: [],
}
mkdirSync('out', { recursive: true })
writeFileSync(
  'out/Relay-Teams.zip',
  zipSync({
    'manifest.json': strToU8(JSON.stringify(manifest, null, 2)),
    'color.png': readFileSync('teams/color.png'),
    'outline.png': readFileSync('teams/outline.png'),
  }),
)
console.log('out/Relay-Teams.zip')
