import { chromium } from 'playwright-core'
import { spawn } from 'node:child_process'
import { mkdtempSync, existsSync, rmSync } from 'node:fs'
import { once } from 'node:events'
import assert from 'node:assert/strict'

// Use the real server, UI, setup and team inspection. Only the Microsoft
// account, resource creation and delivery of the install event are synthetic.
const data = mkdtempSync('tests/.lab-')
const server = spawn(
  process.execPath,
  [
    '--input-type=module',
    '-e',
    `
import {host} from './server/host.js'
import {randomUUID} from 'node:crypto'
const tenant=randomUUID(),user=randomUUID()
const channel='19:support@thread.tacv2'
host.microsoft=()=>({
  login:()=>({tenant,user,username:'alex@example.org'}),
  create:()=>({tenant,app:randomUUID(),client:randomUUID(),socket:true,secret:'synthetic-secret'}),
  close(){}
})
host.vault={read(){},write(){},clear(){}}
host.connect=async (env,fn,report,discover)=>{
  if(discover)setTimeout(()=>discover({
    activity:{channelId:'msteams',type:'installationUpdate',from:{aadObjectId:user},channelData:{tenant:{id:tenant},team:{id:'19:tech@thread.tacv2'}}},
    api:{teams:{getById:async()=>({name:'Plattform'}),getConversations:async()=>[{name:'Allmänt',id:'19:general@thread.tacv2'},{name:'Support',id:channel}]}}
  }),100)
  else if(env.TEAMS_CHANNEL_ID!==channel||env.TEAMS_USERS!==user)throw Error('wrong audience')
  return {status:()=>'ready',stop(){}}
}
await import('./server/main.js')`,
  ],
  { env: { PATH: process.env.PATH, HOME: process.env.HOME, RELAY_PORT: '0', RELAY_DATA: data } },
)
const ready = once(server.stdout, 'data')
const executablePath =
  process.env.CHROME_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined)
const browser = await chromium.launch(executablePath ? { executablePath } : { channel: 'chrome' })
try {
  const [line] = await ready
  const page = await browser.newPage({ viewport: { width: 1380, height: 910 } })
  page.setDefaultTimeout(7500)
  const errors = []
  page.on('pageerror', (m) => errors.push(m.message))
  page.on('console', (m) => {
    if (['warning', 'error'].includes(m.type())) errors.push(m.text())
  })
  const button = (name) => page.getByRole('button', { name, exact: true })
  const screenshot = async (name) => {
    if (process.env.RELAY_SHOTS)
      await page.screenshot({ path: process.env.RELAY_SHOTS + '/' + name + '.png' })
    assert.ok(await page.locator('dialog').evaluate((el) => el.scrollWidth <= el.clientWidth))
  }
  await page.goto(line.toString().match(/http:\/\/127\.0\.0\.1:\d+/)[0])
  await button('Teams-bot').click()
  await button('Logga in med Microsoft').waitFor()
  await screenshot('microsoft')
  await button('Logga in med Microsoft').click()
  await page.getByText('alex@example.org').waitFor()
  assert.equal(await button('Skapa Relay-bot').isDisabled(), true)
  await page.getByLabel(/Jag får skapa/).check()
  await screenshot('registration')
  await button('Skapa Relay-bot').click()
  const link = page.getByRole('link', { name: 'Lägg till i Teams' })
  assert.match(
    await link.getAttribute('href'),
    /^https:\/\/teams\.microsoft\.com\/l\/app\/[\da-f-]{36}\?installAppPackage=true&appTenantId=[\da-f-]{36}$/,
  )
  await page.getByRole('combobox', { name: 'Kanal', exact: true }).selectOption({ label: 'Support' })
  await screenshot('select')
  await page.setViewportSize({ width: 390, height: 844 })
  await screenshot('select-mobile')
  await button('Starta boten').click()
  await page.getByText('Botens status').waitFor()
  await page.reload()
  const workspace = await page.evaluate(
    async () => await (await fetch('/api/workspace', { headers: { 'X-Relay': 'studio' } })).json(),
  )
  assert.deepEqual(workspace.connections.allowed, ['support'])
  assert.ok(!JSON.stringify(workspace).includes('synthetic-secret'))
  assert.deepEqual(errors, [])
  console.log(
    'PASS · desktop registration wizard, consent, install, channel selection, activation and reload (simulated Microsoft)',
  )
} finally {
  await browser.close()
  server.kill()
  await once(server, 'exit')
  rmSync(data, { recursive: true, force: true })
}
