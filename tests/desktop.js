import { _electron as electron } from 'playwright-core'
import { resolve, join } from 'node:path'
import { mkdtempSync, rmSync } from 'node:fs'
import assert from 'node:assert/strict'
import { tmpdir } from 'node:os'
const folder = resolve('out/desktop/Relay-' + process.platform + '-' + process.arch)
const executablePath = join(
  folder,
  { linux: 'Relay', win32: 'Relay.exe', darwin: 'Relay.app/Contents/MacOS/Relay' }[process.platform],
)
const profile = mkdtempSync(join(tmpdir(), 'relay-qa-'))
const app = await electron.launch({
  executablePath,
  args: ['--disable-gpu', '--user-data-dir=' + profile],
  timeout: 30000,
})
try {
  const page = await app.firstWindow({ timeout: 20000 })
  const errors = []
  page.setDefaultTimeout(7500)
  page.on('pageerror', (m) => errors.push(m.message))
  const click = (name) => page.getByRole('button', { name, exact: true }).click()
  await click('Teams-bot')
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
