import { packager } from '@electron/packager'
import { cpSync, writeFileSync, readFileSync, mkdirSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { execFileSync } from 'node:child_process'
const stage = resolve('desktop-stage')
const platform = process.argv[2] || process.platform
const arch = process.argv[3] || process.arch
rmSync(stage, { recursive: true, force: true })
mkdirSync(stage)
for (const name of [
  'dist',
  'server',
  'shared',
  'mcp',
  'teams',
  'package-lock.json',
  'desktop/main.js',
  'desktop/teams-cli/session.js',
  'desktop/teams-cli/worker.js',
  'desktop/teams-cli/package.json',
  'desktop/teams-cli/package-lock.json',
])
  cpSync(name, join(stage, name), { recursive: true })
const manifest = JSON.parse(readFileSync('package.json'))
manifest.main = 'desktop/main.js'
manifest.productName = 'Relay'
writeFileSync(join(stage, 'package.json'), JSON.stringify(manifest))
execFileSync(
  process.execPath,
  [process.env.npm_execpath, 'ci', '--omit=dev', '--ignore-scripts', '--no-fund', '--no-audit'],
  { cwd: stage, stdio: 'inherit' },
)
// The Teams CLI supports an in-memory MSAL session when its optional native
// persistence layer is absent. Exclude it and its OS-specific dependencies so
// login for setup never persists Microsoft user credentials in the app.
const tools = join(stage, 'desktop/teams-cli')
execFileSync(
  process.execPath,
  [process.env.npm_execpath, 'ci', '--ignore-scripts', '--no-fund', '--no-audit'],
  { cwd: tools, stdio: 'inherit' },
)
for (const module of ['@azure/msal-node-extensions', '@azure/msal-node-runtime', 'keytar'])
  rmSync(join(tools, 'node_modules', module), { recursive: true, force: true })
const paths = await packager({
  dir: stage,
  out: 'out/desktop',
  appBundleId: 'dev.sockulags.relay',
  name: 'Relay',
  electronVersion: '44.13.1',
  overwrite: true,
  platform,
  arch,
  prune: false,
  asar: false,
  ...(process.env.RELAY_ELECTRON_ZIPS ? { electronZipDir: process.env.RELAY_ELECTRON_ZIPS } : {}),
})
console.log(paths)
