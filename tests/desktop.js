import { _electron as electron } from 'playwright-core'
import { resolve, join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import assert from 'node:assert/strict'
import { tmpdir } from 'node:os'
const folder = resolve('out/desktop/Relay-' + process.platform + '-' + process.arch)
const executablePath = join(
  folder,
  { linux: 'Relay', win32: 'Relay.exe', darwin: 'Relay.app/Contents/MacOS/Relay' }[process.platform],
)
// Exercise the packaged CLI, its browser login client and app manifest builder without
// opening a browser, logging in or creating any remote resources.
execFileSync(
  executablePath,
  [
    '--input-type=module',
    '-e',
    `
import {microsoftSession} from './desktop/teams-cli/session.js'
const s=await microsoftSession()
try{if(!(await s.probe()).ready)throw Error('CLI unavailable')}finally{s.close()}
`,
  ],
  {
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
    cwd: join(
      folder,
      process.platform === 'darwin' ? 'Relay.app/Contents/Resources/app' : 'resources/app',
    ),
    timeout: 30000,
    stdio: 'inherit',
  },
)
console.log('PASS · bundled Teams CLI session')
const profile = mkdtempSync(join(tmpdir(), 'relay-qa-'))
const app = await electron.launch({
  executablePath,
  args: ['--disable-gpu', '--user-data-dir=' + profile],
  timeout: 30000,
})
try {
  const page = await app.firstWindow({ timeout: 20000 })
  const errors = []
  page.setDefaultTimeout(15000)
  page.on('pageerror', (m) => errors.push(m.message))
  const click = (name) => page.getByRole('button', { name, exact: true }).click()
  await page
    .locator('h1')
    .waitFor()
    .catch(async (err) => {
      console.error(
        'Desktop startup failed:',
        await page.title(),
        await page.locator('body').innerText(),
        errors,
      )
      throw err
    })
  console.log('Desktop viewport', await page.evaluate(() => [innerWidth, innerHeight]))
  const menu = page.getByRole('button', { name: 'Meny', exact: true })
  if (await menu.isVisible()) await menu.click()
  await click('Teams-bot')
  await page.getByText('Anslut ditt arbetskonto').waitFor()
  await click('Jag har redan en bot')
  await page.getByText('Verifiera din bot').waitFor()
  assert.equal((await fetch(page.url())).status, 403)
  await click('Bakgrundsdrift')
  await page.getByRole('checkbox').first().check()
  await click('Spara inställningar')
  await page.getByText('Inställningarna är sparade.').waitFor()
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close())
  assert.equal(
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isVisible()),
    false,
  )
  await app.evaluate(({ app }) => app.emit('second-instance'))
  assert.equal(
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isVisible()),
    true,
  )
  await page.getByRole('checkbox').first().uncheck()
  await click('Spara inställningar')
  await page.getByText('Inställningarna är sparade.').waitFor()
  assert.deepEqual(errors, [])
  console.log('PASS · desktop wizard, private loopback, background and reopen')
} finally {
  await app.close()
  rmSync(profile, { force: true, recursive: true, maxRetries: 5 })
}
