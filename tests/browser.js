import { chromium } from 'playwright-core'
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, rmSync, readFileSync, writeFileSync } from 'node:fs'
import { once } from 'node:events'
import { setTimeout as delay } from 'node:timers/promises'
import assert from 'node:assert/strict'
import { examples } from '../shared/engine.js'

const executablePath =
  process.env.CHROME_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined)
const browser = await chromium.launch(executablePath ? { executablePath } : { channel: 'chrome' })
const err = []
const dir = 'tests/.lab-' + crypto.randomUUID()
const port = process.env.TEST_PORT || '3672'
const base = 'http://127.0.0.1:' + port
const server = spawn(process.execPath, ['server/main.js'], {
  env: { ...process.env, RELAY_PORT: port, RELAY_DATA: dir, RELAY_LAB: '1' },
})
try {
  await once(server.stdout, 'data')
  const page = await browser.newPage({ viewport: { width: 1487, height: 1058 } })
  page.on('pageerror', (e) => err.push(e.message))
  page.on('console', (e) => {
    if (['warning', 'error'].includes(e.type())) err.push(e.text())
  })
  page.setDefaultTimeout(5000)
  const loc = (s) => page.locator(s)
  const click = (s) => page.getByRole('button', { name: s, exact: true }).click()
  const latest = () => loc('.turn').last().innerText()
  await page.route('https://sandbox.invalid/**', (r) => {
    let path = new URL(r.request().url()).pathname
    return r.fulfill({ path: 'sandbox' + (path === '/' ? '/index.html' : path) })
  })
  await page.goto('https://sandbox.invalid/')
  assert.match(await page.title(), /Relay/)
  await loc('.core').waitFor()
  assert.match(await latest(), /INC001042/)
  await click('AI och verktyg')
  await page.getByLabel('Svarsmotor').selectOption('codex')
  await click('Lägg till verktyg')
  await click('Slå upp')
  assert.match(await loc('output').innerText(), /7100/)
  await page.getByLabel('demo__jour', { exact: false }).check()
  await click('Spara ändringar')
  await click('Testkör')
  assert.match(await latest(), /Webbdemon kör ingen modell/)
  await page.reload()
  await click('AI och verktyg')
  assert.equal(await page.getByLabel('Svarsmotor').inputValue(), 'codex')
  assert.ok(await page.getByLabel('demo__jour', { exact: false }).isChecked())
  await page.getByLabel('Svarsmotor').selectOption('rules')
  await click('Spara ändringar')
  await click('ServiceNow')
  await click('Testa incident')
  assert.match(await latest(), /Betalningar stoppade/)
  await click('Testa incident')
  assert.match(await latest(), /Oförändrad/)
  await click('Teams')
  await loc('.entry input').fill('P1')
  await click('Skicka testmeddelande')
  assert.match(await latest(), /2 aktiva/)
  await loc('.turn').last().locator('summary').click()
  assert.match(await latest(), /Svar i samma Teams-tråd/)
  await click('Ny agent')
  await page.getByLabel('Agentnamn').fill('Jour')
  await click('Skapa agent')
  await page.getByLabel('Nyckelord i meddelandet').fill('status')
  await loc('textarea').last().fill('Jouren har {antal} incidenter')
  await click('Spara ändringar')
  await page.getByRole('switch').click()
  await loc('.entry input').fill('hej')
  await click('Skicka testmeddelande')
  assert.match(await latest(), /nyckelordet/)
  await click('Testkör')
  assert.match(await latest(), /Jouren har 1 incidenter/)
  await page.reload()
  await loc('.agents button').last().click()
  assert.equal(await loc('h1').innerText(), 'Jour')
  await click('Historik')
  await click('Flöde')
  await click('Zooma in')
  assert.match(await loc('.zoom').innerText(), /110%/)
  await click('Centrera')
  for (const [w, h] of [
    [1280, 800],
    [1024, 768],
    [390, 844],
    [360, 720],
  ]) {
    await page.setViewportSize({ width: w, height: h })
    await delay(120)
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    assert.ok(await loc('.core').isVisible())
  }
  await click('Testkör')
  assert.match(await latest(), /Jouren har 1 incidenter/)
  await click('Stäng testpanel')
  await click('Meny')
  await click('Anslutningar')
  assert.match(await loc('.modal').innerText(), /Simulerad/)
  await page.keyboard.press('Escape')
  await page.goto(base)
  assert.match(await loc('h1').innerText(), /Incidentvakt/)
  await click('Inställningar')
  await loc('textarea').first().fill('Testar lokal lagring')
  await click('Spara ändringar')
  await loc('.core').waitFor()
  await page.reload()
  assert.match(await loc('.core').innerText(), /Testar lokal lagring/)
  await page.close()
  const get = async () =>
    await (await fetch(base + '/api/workspace', { headers: { 'X-Relay': 'studio' } })).json()
  assert.equal((await fetch(base + '/api/workspace')).status, 404)
  assert.equal((await get()).connections.practice, true)
  await delay(2500)
  writeFileSync(
    dir + '/incidenter.json',
    JSON.stringify([...examples, { ...examples[0], id: 'INC009900', title: 'Kör utan webbläsare' }]),
  )
  let runs = []
  for (let i = 0; i < 16; i++) {
    await delay(1000)
    runs = (await get()).runs.filter((r) => r.input?.includes('INC009900'))
    if (runs.length) break
  }
  assert.equal(runs.length, 1)
  assert.equal(runs[0].agent, 'incidentvakt')
  assert.deepEqual(err, [])
  console.log(
    'PASS · creation, persistence, filter, duplicate, test chat, 4 layouts, admin API, background scan with page closed.',
  )
} finally {
  server.kill()
  await browser.close()
  rmSync(dir, { force: true, recursive: true })
}
