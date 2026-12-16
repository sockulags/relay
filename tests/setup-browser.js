import { chromium } from 'playwright-core'
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, existsSync, rmSync, readFileSync } from 'node:fs'
import { once } from 'node:events'
import { unzipSync, strFromU8 } from 'fflate'
import assert from 'node:assert/strict'
import { createServer } from 'node:net'
const port = async () => {
  const s = createServer().listen(0, '127.0.0.1')
  await once(s, 'listening')
  const { port } = s.address()
  s.close()
  await once(s, 'close')
  return port
}
const data = mkdtempSync('tests/.lab-')
const admin = await port()
const bot = await port()
const server = spawn(
  process.execPath,
  [
    '--input-type=module',
    '-e',
    `
import {host} from './server/host.js'
import {verify} from './server/setup.js'
host.verify=c=>verify(c,async()=>Response.json({access_token:'test-only'}))
await import('./server/main.js')`,
  ],
  {
    env: {
      PATH: process.env.PATH,
      HOME: process.env.HOME,
      RELAY_PORT: String(admin),
      TEAMS_PORT: String(bot),
      RELAY_DATA: data,
    },
  },
)
const ready = once(server.stdout, 'data')
const executablePath =
  process.env.CHROME_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined)
const browser = await chromium.launch(executablePath ? { executablePath } : { channel: 'chrome' })
try {
  await ready
  const page = await browser.newPage({ viewport: { width: 1487, height: 1058 } })
  const issues = []
  page.setDefaultTimeout(5000)
  page.on('pageerror', (e) => issues.push(e.message))
  page.on('console', (m) => {
    if (['warning', 'error'].includes(m.type()) && !m.text().includes('400 (Bad Request)'))
      issues.push(m.text())
  })
  const click = (name) => page.getByRole('button', { name, exact: true }).click()
  const field = (name) => page.getByLabel(name)
  const screenshot = async (name) => {
    if (process.env.RELAY_SHOTS)
      await page.screenshot({ path: process.env.RELAY_SHOTS + '/' + name + '.png' })
    assert.ok(await page.locator('dialog').evaluate((el) => el.scrollWidth <= el.clientWidth))
  }
  await page.goto('http://127.0.0.1:' + admin)
  assert.match(await page.title(), /Relay/)
  await click('Teams-bot')
  await screenshot('wizard')
  await page.setViewportSize({ width: 390, height: 844 })
  await screenshot('mobile')
  const client = randomUUID()
  await field('Klient-ID').fill('bad')
  await field('Klienthemlighet').fill('test-credential')
  await field('Organisations-ID').fill(randomUUID())
  await click('Verifiera och fortsätt')
  await page.getByText(/Båda ska vara GUID/).waitFor()
  await field('Klient-ID').fill(client)
  await click('Verifiera och fortsätt')
  await field('Kanallänk eller kanal-ID').fill(
    'https://teams.microsoft.com/l/channel/19%3Aexample%40thread.tacv2/Team',
  )
  await field('Tillåtna användare').fill(randomUUID())
  await page.getByRole('combobox', { name: 'Anslutning', exact: true }).selectOption('https')
  await screenshot('channel')
  await click('Fortsätt')
  await page.setViewportSize({ width: 1280, height: 800 })
  await field('Utvecklare eller organisation').fill('Test')
  await field('Webbplats').fill('https://example.org')
  await field('Integritetspolicy').fill('https://example.org/privacy')
  await field('Användarvillkor').fill('https://example.org/terms')
  await screenshot('package')
  const download = page.waitForEvent('download')
  await click('Hämta Teams-app')
  const file = await download
  assert.equal(file.suggestedFilename(), 'Relay-Teams.zip')
  const manifest = strFromU8(unzipSync(readFileSync(await file.path()))['manifest.json'])
  assert.equal(JSON.parse(manifest).id, client)
  assert.ok(!manifest.includes('test-credential'))
  await click('Starta boten')
  await page.getByText('Botens status').waitFor()
  await screenshot('running')
  const current = await page.evaluate(
    async () => await (await fetch('/api/workspace', { headers: { 'X-Relay': 'studio' } })).json(),
  )
  assert.deepEqual(current.connections.allowed, ['support'])
  assert.equal(current.connections.teams, true)
  assert.ok(!JSON.stringify(current).includes('test-credential'))
  assert.ok(await page.evaluate(() => !JSON.stringify(localStorage).includes('test-credential')))
  await page.reload()
  await click('Anslutningar')
  await click('Hantera Teams-bot →')
  await page.getByText('Botens status').waitFor()
  page.once('dialog', (d) => d.accept())
  await click('Koppla från och glöm boten')
  await page.getByText('Verifiera din bot').waitFor()
  await click('AI-leverantörer')
  await page.getByText('OpenAI · Codex', { exact: true }).first().waitFor()
  assert.deepEqual(issues, [])
  console.log(
    'PASS · Teams guide, mocked Entra, validation, channel URL, real download and SDK, status, disconnect and account UI',
  )
} finally {
  await browser.close()
  server.kill()
  await once(server, 'exit')
  rmSync(data, { recursive: true, force: true })
}
