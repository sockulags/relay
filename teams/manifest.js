import { zipSync, strToU8 } from 'fflate'
import { readFileSync } from 'node:fs'

export function teamsPackage(env) {
  const required = (key) => {
    const s = env[key]?.trim()
    if (!s) throw Error('Ange ' + key)
    return s
  }
  const https = (key) => {
    const url = new URL(required(key))
    if (url.protocol !== 'https:') throw Error('Ange HTTPS i ' + key)
    if (url.username || url.password || url.href.length > 2048) throw Error('Ogiltig adress')
    return url.href
  }
  const id = required('TEAMS_CLIENT_ID')
  if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id)) throw Error('Ogiltigt klient-id')
  if (required('RELAY_DEVELOPER').length > 32) throw Error('Ange högst 32 tecken för namn')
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

  return zipSync({
    'manifest.json': strToU8(JSON.stringify(manifest, null, 2)),
    'color.png': readFileSync(new URL('./color.png', import.meta.url)),
    'outline.png': readFileSync(new URL('./outline.png', import.meta.url)),
  })
}
