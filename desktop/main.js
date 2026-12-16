import {
  app,
  BrowserWindow,
  Tray,
  Menu,
  shell,
  dialog,
  safeStorage,
  nativeImage,
  session,
} from 'electron'
import { randomBytes } from 'node:crypto'
import { readFileSync, writeFileSync, renameSync, rmSync, existsSync } from 'node:fs'
import { join, delimiter } from 'node:path'
import { microsoftSession } from './teams-cli/session.js'
import { host } from '../server/host.js'

let win,
  tray,
  exiting = false
const reveal = () => {
  win?.show()
  win?.focus()
}
app.setName('Relay')
if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', reveal)
  app.on('activate', reveal)
  app.on('before-quit', () => {
    exiting = true
  })
  app
    .whenReady()
    .then(start)
    .catch(() => {
      dialog.showErrorBox(
        'Relay',
        'Det gick inte att starta Relay. Kontrollera att hela appen är uppackad och att din användarmapp är skrivbar.',
      )
      app.quit()
    })
}

// The pinned CLI falls back to a plain file on WSL. Use the same detection
// as its cache plugin, and expose only manual setup there.
function supportsTemporaryLogin() {
  if (process.platform !== 'linux') return true
  try {
    return !readFileSync('/proc/version', 'utf8').toLowerCase().includes('microsoft')
  } catch {
    return false
  }
}

async function start() {
  const root = app.getAppPath()
  process.chdir(root)
  const data = app.getPath('userData'),
    home = app.getPath('home')
  process.env.RELAY_DATA = data
  // GUI launches on macOS and Windows often have a shorter PATH than a login shell.
  const paths =
    process.platform === 'win32'
      ? [join(home, '.local', 'bin'), join(home, '.antigravity', 'bin')]
      : [
          join(home, '.local', 'bin'),
          join(home, '.antigravity', 'bin'),
          '/opt/homebrew/bin',
          '/usr/local/bin',
        ]
  process.env.PATH = [process.env.PATH, ...paths].join(delimiter)
  const bg = join(data, 'background'),
    vault = join(data, 'bot.enc')
  const canLaunch = ['win32', 'darwin'].includes(process.platform) && app.isPackaged
  const canStore =
    safeStorage.isEncryptionAvailable() &&
    (process.platform !== 'linux' || safeStorage.getSelectedStorageBackend() !== 'basic_text')
  const launch = { path: process.execPath, args: ['--relay-background'] }
  if (supportsTemporaryLogin()) host.microsoft = microsoftSession
  host.token = randomBytes(32).toString('hex')
  host.settings = () => ({
    background: existsSync(bg),
    canLaunch,
    autostart: canLaunch && app.getLoginItemSettings(launch).openAtLogin,
  })
  host.configure = (background, autostart) => {
    if (canLaunch) app.setLoginItemSettings({ ...launch, openAtLogin: background && autostart })
    if (background) writeFileSync(bg, '1', { mode: 0o600 })
    else rmSync(bg, { force: true })
  }
  if (canStore)
    host.vault = {
      write(data) {
        writeFileSync(vault + '.new', safeStorage.encryptString(JSON.stringify(data)), {
          mode: 0o600,
        })
        renameSync(vault + '.new', vault)
      },
      read: () =>
        existsSync(vault) ? JSON.parse(safeStorage.decryptString(readFileSync(vault))) : null,
      clear: () => rmSync(vault, { force: true }),
    }
  const { url } = await import('../server/main.js')
  const local = session.fromPartition('relay')
  local.setPermissionRequestHandler((_contents, _permission, callback) => callback(false))
  local.webRequest.onBeforeSendHeaders((details, callback) => {
    if (new URL(details.url).origin !== url) return callback({ cancel: true })
    details.requestHeaders['X-Relay-Desktop'] = host.token
    callback({ requestHeaders: details.requestHeaders })
  })
  const logo = nativeImage.createFromPath(join(root, 'teams', 'color.png'))
  win = new BrowserWindow({
    title: 'Relay',
    icon: logo,
    width: 1380,
    height: 910,
    minWidth: 380,
    minHeight: 580,
    show: false,
    autoHideMenuBar: true,
    webPreferences: { session: local, sandbox: true, nodeIntegration: false, contextIsolation: true },
  })
  win.webContents.setWindowOpenHandler(({ url: address }) => {
    const u = new URL(address)
    if (
      u.protocol === 'https:' &&
      [
        'portal.azure.com',
        'entra.microsoft.com',
        'dev.teams.microsoft.com',
        'learn.microsoft.com',
        'teams.microsoft.com',
        'github.com',
        'developers.openai.com',
        'code.claude.com',
        'antigravity.google',
        'ollama.com',
      ].includes(u.hostname)
    )
      void shell.openExternal(address)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (e) => e.preventDefault())
  win.on('close', (e) => {
    if (!exiting && host.settings().background) {
      e.preventDefault()
      win.hide()
    } else if (!exiting) app.quit()
  })
  tray = new Tray(logo.resize({ width: 18, height: 18 }))
  tray.setToolTip('Relay')
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: 'Öppna Relay', click: reveal },
      { label: 'Avsluta Relay', click: () => app.quit() },
    ]),
  )
  tray.on('click', reveal)
  await win.loadURL(url)
  if (!process.argv.includes('--relay-background') || !host.settings().background) reveal()
}
